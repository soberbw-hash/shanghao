import { copy, normalizeServerUrl, normalizeRoomError } from "../features/room/roomStateMessages";
import { useCallback, useEffect, useRef } from "react";
import { roomLiveStateCallbacks } from "../features/room/roomLiveStateCallbacks";

import {
  isStoredRoomId,
  isTemporaryRoomSessionId,
  type TemporaryRoomDescriptor,
  isPrivateRoomId,
  APP_BUILD_NUMBER,
  APP_PROTOCOL_VERSION,
  getQuickMessageShortcutSlots,
  findQuickMessagePreset,
  MemberSpeakingState,
  RecordingState,
  RoomConnectionState,
  RoomLifecycleState,
  type MemberActivity,
  type ChatImageAttachment,
  type DetectedGameSessionActivity,
  type RoomCollectionItem,
  type RoomMember,
  type RealtimeFaultCommand,
  type SceneZoneId,
} from "@private-voice/shared";
import { createSpeakingDetector, type ScreenShareEncodingProfile } from "@private-voice/webrtc";
import { randomRoomAvatar } from "../features/room/randomRoomAvatar";
import { decodeMemberAvailability } from "../features/room/memberAvailability";
import { readGreetingTarget, readTossTarget } from "../features/voice-scene/roomGestures";
import { rememberRoomDirectory } from "../features/room/usePrivateRoomDirectory";

import type { ProcessedMicrophoneStream } from "../features/audio/microphoneProcessor";
import type { MicrophoneProcessingPatch } from "../features/audio/microphoneSettingsTransaction";
import { createRoomMicrophoneProcessor } from "../features/audio/roomMicrophoneProcessor";
import { acquireAudioSource, releaseAcquiredAudioSource } from "../features/audio/audioSource";
import { createListenOnlyMicrophone } from "../features/audio/listenOnlyMicrophone";
import { RoomInputSwitchQueue } from "../features/audio/RoomInputSwitchQueue";
import { createAudioRuntimeSnapshot } from "../features/audio/audioRuntimeSnapshot";
import { getRemoteAudioMixer, REMOTE_AUDIO_LEVEL_EVENT } from "../features/audio/RemoteAudioMixer";
import { setAudioSendEnabled } from "../features/audio/audioSendGate";
import { clampMemberVolume } from "../features/audio/memberVolume";
import { cancelDelayedRoomEntryCue, playUiSound } from "../features/audio/uiSound";
import {
  getQuickMessageAudioSnapshot,
  muteQuickMessagePlayback,
  playQuickMessageSound,
  stopQuickMessageMusic,
  toggleQuickMessageMusic,
} from "../features/audio/quickMessageAudio";
import { RoomClient } from "../features/room/roomClient";
import { MemberPresenceTracker } from "../features/room/memberPresenceTracker";
import { finishOwnedRoomCleanup, RoomSessionOwnership } from "../features/room/sessionOwnership";
import {
  encodeQuickMessageControlTarget,
  encodeQuickMessageTarget,
  encodeQuickReplyTarget,
  presetForQuickReplyContent,
  QUICK_REPLY_COOLDOWN_MS,
  quickMessageCooldownMs,
} from "../features/chat/quickReplies";
import { persistChatHistory, type ChannelId } from "../features/chat/chatPersistence";
import {
  applyDefaultMemberVolumes,
  registerMemberVolumeReset,
  runtimeMemberVolumes,
  scheduleMemberVolumeSave,
} from "../features/room/memberVolumePersistence";
import {
  describeChatNotification,
  playSceneReactionSound,
  presentRoomGreeting,
  sendSystemNotification,
  showRoomKnockNotice,
} from "../features/room/roomNotifications";
import { messageLinkCard } from "../features/chat/linkPreview";
import { useAppStore } from "../store/appStore";
import { useAccountStore } from "../store/accountStore";
import { projectRoomMembers } from "../features/room/memberProjection";
import { useAudioStore } from "../store/audioStore";
import { useRoomStore } from "../store/roomStore";
import { useSettingsStore } from "../store/settingsStore";
import { useDailyRoomReportStore } from "../store/dailyRoomReportStore";
import { useRecordingStore } from "../store/recordingStore";
import { writeRendererLog } from "../utils/logger";
import { shanghaoCore } from "../core/shanghaoCore";
import { privateRoomErrorMessage } from "../features/room/privateRoomMessages";
import { loadCurrentRoomReports } from "../features/room/roomDailyReports";
import {
  buildChannelInviteText,
  summarizeSignalingEvent,
} from "../features/room/roomSessionPresentation";
export { buildChannelInviteText } from "../features/room/roomSessionPresentation";
import {
  finishRoomRecording,
  type RoomRecordingDisposition,
} from "../features/recording/roomRecordingOwnership";
import {
  retainRoomRuntime,
  restoreRoomClientRef,
  type RoomRuntimeHotState,
} from "../features/room/roomRuntimeHotState";
import { publishRoomScreenShare } from "../features/screen-share/publishRoomScreenShare";

const previousRuntime = import.meta.hot?.data.roomRuntime as RoomRuntimeHotState | undefined;
const activeClientRef = restoreRoomClientRef(previousRuntime);
registerMemberVolumeReset(() => {
  const { room, updateMemberVolume } = useRoomStore.getState();
  applyDefaultMemberVolumes(room.members, (peerId, volume) => {
    updateMemberVolume(peerId, volume);
    activeClientRef.current?.setPeerVolume(peerId, volume);
  });
});
let activePeerId = previousRuntime?.activePeerId;
let activeJoinPromise: Promise<void> | null = previousRuntime?.activeJoinPromise ?? null;
let activeSpeakingDetector = previousRuntime?.activeSpeakingDetector ?? null;
let activeProcessedMicrophone: ProcessedMicrophoneStream | null =
  previousRuntime?.activeProcessedMicrophone ?? null;
let activeInputSourceId = previousRuntime?.activeInputSourceId;
const previousInputQueue = previousRuntime?.inputDeviceSwitchQueue;
const inputDeviceSwitchQueue =
  previousInputQueue && typeof previousInputQueue.enqueue === "function"
    ? previousInputQueue
    : new RoomInputSwitchQueue();
let activeLeavePromise = previousRuntime?.activeLeavePromise;
let accountLossLeave: (() => Promise<void>) | undefined;
const closeRoomAudio = (): void => {
  for (const track of useRoomStore.getState().localStream?.getAudioTracks() ?? [])
    setAudioSendEnabled(track, false);
  getRemoteAudioMixer().setRoomPlaybackAllowed(false);
};

export function leaveRoomOnAccountLoss(): void {
  roomSessionOwnership.advance();
  closeRoomAudio();
  void activeClientRef.current?.disconnect().catch(() => undefined);
  void accountLossLeave?.().catch(() => undefined);
}
const roomSessionOwnership = previousRuntime?.roomSessionOwnership ?? new RoomSessionOwnership();
let lastQuickMessageSentAt = previousRuntime?.lastQuickMessageSentAt ?? 0;
let lastQuickMessageCooldownMs = previousRuntime?.lastQuickMessageCooldownMs ?? 3_000;
retainRoomRuntime(import.meta.hot, () => ({
  activeClient: activeClientRef.current,
  activeClientRef,
  activePeerId,
  activeJoinPromise,
  activeSpeakingDetector,
  activeProcessedMicrophone,
  activeInputSourceId,
  inputDeviceSwitchQueue,
  activeLeavePromise,
  roomSessionOwnership,
  lastQuickMessageSentAt,
  lastQuickMessageCooldownMs,
}));
type QuickMessageShortcutHandler = (slotIndex: number) => void;
let activeQuickMessageShortcutHandler: QuickMessageShortcutHandler | undefined;
const ROUTINE_SIGNAL_MESSAGE_TYPES = new Set([
  "audio_chunk",
  "member_state",
  "pong",
  "screen_frame",
]);

export const getRoomRuntimeDiagnostics = () => activeClientRef.current?.getDiagnostics();
export const getRoomSessionTimeline = () => roomSessionOwnership.snapshot();
export const getAudioRuntimeSnapshot = () => {
  const output = getRemoteAudioMixer().getDiagnostics();
  return createAudioRuntimeSnapshot({
    settings: useSettingsStore.getState().settings,
    appliedSourceId: activeInputSourceId,
    processorPresent: Boolean(activeProcessedMicrophone),
    processorDiagnostics: activeProcessedMicrophone?.processorDiagnostics,
    outputTrack: activeProcessedMicrophone?.stream.getAudioTracks()[0],
    roomClientPresent: Boolean(activeClientRef.current),
    appliedOutputDeviceId: output.appliedOutputDeviceId,
    outputRouteStatus: output.outputRouteStatus,
  });
};

export const retryActiveRoomConnection = (): boolean =>
  activeClientRef.current?.retryReconnect() ?? false;

export const dispatchQuickMessageShortcut = (slotIndex: number): void => {
  activeQuickMessageShortcutHandler?.(slotIndex);
};

export const injectRealtimeFault = async (command: RealtimeFaultCommand): Promise<void> => {
  if (!activeClientRef.current) throw new Error("fault_lab_room_client_unavailable");
  await activeClientRef.current.injectFault(command);
};

export const useRoomState = () => {
  const runtimeInfo = useSettingsStore((state) => state.runtimeInfo);
  const avatarDataUrl = useSettingsStore((state) => state.avatarDataUrl);
  const accountDisplayName = useAccountStore((state) => state.snapshot.profile?.displayName);
  const room = useRoomStore((state) => state.room);
  const localStream = useRoomStore((state) => state.localStream);
  const setRoom = useRoomStore((state) => state.setRoom);
  const setMembers = useRoomStore((state) => state.setMembers);
  const setConnectionState = useRoomStore((state) => state.setConnectionState);
  const setLifecycleState = useRoomStore((state) => state.setLifecycleState);
  const setLocalStream = useRoomStore((state) => state.setLocalStream);
  const setRemoteStream = useRoomStore((state) => state.setRemoteStream);
  const setRemoteScreenFrame = useRoomStore((state) => state.setRemoteScreenFrame);
  const setRemoteScreenSharing = useRoomStore((state) => state.setRemoteScreenSharing);
  const setLocalScreenShareViewerPeerIds = useRoomStore(
    (state) => state.setLocalScreenShareViewerPeerIds,
  );
  const pushRoomEvent = useRoomStore((state) => state.pushRoomEvent);
  const clearRoomEvents = useRoomStore((state) => state.clearRoomEvents);
  const addChatMessage = useRoomStore((state) => state.addChatMessage);
  const updateChatDelivery = useRoomStore((state) => state.updateChatDelivery);
  const removeChatMessage = useRoomStore((state) => state.removeChatMessage);
  const mergeChatHistory = useRoomStore((state) => state.mergeChatHistory);
  const setCollectionItems = useRoomStore((state) => state.setCollectionItems);
  const mergeCollectionItems = useRoomStore((state) => state.mergeCollectionItems);
  const addSceneReaction = useRoomStore((state) => state.addSceneReaction);
  const addQuickMessage = useRoomStore((state) => state.addQuickMessage);
  const clearChannelContent = useRoomStore((state) => state.clearChannelContent);
  const setConnectionHealth = useRoomStore((state) => state.setConnectionHealth);
  const updatePeerLatency = useRoomStore((state) => state.updatePeerLatency);
  const updateMemberVolume = useRoomStore((state) => state.updateMemberVolume);
  const updateLocalPresence = useRoomStore((state) => state.updateLocalPresence);
  const setLocalDiagnostics = useAudioStore((state) => state.setLocalDiagnostics);
  const isMuted = useAudioStore((state) => state.isMuted);
  const isDeafened = useAudioStore((state) => state.isDeafened);
  const callModeActive = useAudioStore((state) => state.phoneModeActive);
  const pushToast = useAppStore((state) => state.pushToast);
  const setRoomAction = useAppStore((state) => state.setRoomAction);

  useEffect(() => {
    const localSpeakingState = useRoomStore
      .getState()
      .room.members.find((member) => member.isLocal)?.speakingState;
    const isSpeaking = !isMuted && localSpeakingState === MemberSpeakingState.Speaking;
    updateLocalPresence({
      callModeActive,
      isMuted,
      isDeafened,
      speakingState: isMuted
        ? MemberSpeakingState.Muted
        : isSpeaking
          ? MemberSpeakingState.Speaking
          : MemberSpeakingState.Silent,
    });
    const localMember = useRoomStore.getState().room.members.find((member) => member.isLocal);
    activeClientRef.current?.updateMuteState(isMuted, isSpeaking);
    activeClientRef.current?.updatePresenceState(
      isDeafened,
      localMember?.activity ?? "idle",
      localMember?.sceneZone,
      localMember?.gameName,
      localMember?.musicActivity,
      localMember?.gameIconDataUrl,
      callModeActive,
      localMember?.gameSession,
      localMember?.gameChampionName,
    );
  }, [isDeafened, isMuted, callModeActive, updateLocalPresence]);

  const profileNickname = useSettingsStore(
    (state) => accountDisplayName || state.settings?.nickname,
  );
  useEffect(() => {
    if (!profileNickname || useRoomStore.getState().room.temporaryRoom) return;

    activeClientRef.current?.updateProfile(profileNickname, avatarDataUrl);
  }, [avatarDataUrl, profileNickname]);

  const startSpeakingDetector = (stream: MediaStream) => {
    const previousDetector = activeSpeakingDetector;
    activeSpeakingDetector = null;
    previousDetector?.destroy();
    const generation = roomSessionOwnership.current();
    // The detector may invoke a callback during construction; keep it unset
    // until construction finishes so that callback cannot acquire ownership.
    // eslint-disable-next-line prefer-const
    let detector: ReturnType<typeof createSpeakingDetector> | undefined;
    const ownsDetector = () =>
      roomSessionOwnership.owns(generation) && activeSpeakingDetector === detector;
    detector = createSpeakingDetector(
      stream,
      (isSpeaking) => {
        if (!ownsDetector()) return;
        const muted = useAudioStore.getState().isMuted;
        updateLocalPresence({
          speakingState: muted
            ? MemberSpeakingState.Muted
            : isSpeaking
              ? MemberSpeakingState.Speaking
              : MemberSpeakingState.Silent,
        });
        activeClientRef.current?.updateMuteState(muted, !muted && isSpeaking);
      },
      (level) => {
        if (!ownsDetector()) return;
        window.dispatchEvent(
          new CustomEvent(REMOTE_AUDIO_LEVEL_EVENT, {
            detail: { peerId: "local-member", level },
          }),
        );
      },
    );
    activeSpeakingDetector = detector;
  };

  const stopLocalMedia = () => {
    const detector = activeSpeakingDetector;
    activeSpeakingDetector = null;
    detector?.destroy();
    activeProcessedMicrophone?.dispose();
    activeProcessedMicrophone = null;
    useRoomStore
      .getState()
      .localStream?.getTracks()
      .forEach((track) => track.stop());
    setLocalStream(undefined);
    activeInputSourceId = undefined;
    useAudioStore.getState().setListenOnly(false);
  };

  const cleanupPreviousSession = async ({
    resetStore = false,
    onMediaReleased,
    recordingDisposition = "save",
  }: {
    resetStore?: boolean;
    onMediaReleased?: () => void;
    recordingDisposition?: RoomRecordingDisposition;
  } = {}) => {
    const generation = roomSessionOwnership.current();
    if (useRoomStore.getState().room.lifecycleState === RoomLifecycleState.Open)
      setLifecycleState(RoomLifecycleState.Closing);
    closeRoomAudio();
    cancelDelayedRoomEntryCue();
    stopQuickMessageMusic();
    const client = activeClientRef.current;
    const temporaryContextId = useRoomStore.getState().room.temporaryRoom?.contextId;
    activeClientRef.current = null;
    activePeerId = undefined;
    stopLocalMedia();
    if (client) roomSessionOwnership.record("disconnect_started", generation);
    const releasing = finishOwnedRoomCleanup(
      roomSessionOwnership,
      generation,
      async () => {
        if (client) await client.disconnect().catch(() => undefined);
        if (temporaryContextId)
          await window.desktopApi.temporaryRooms.release(temporaryContextId).catch(() => undefined);
        if (client) {
          roomSessionOwnership.record(
            roomSessionOwnership.owns(generation)
              ? "disconnect_completed"
              : "disconnect_superseded",
            generation,
          );
        }
      },
      () => {
        stopQuickMessageMusic();
        setConnectionHealth({ reconnectAttempt: 0 });
        if (resetStore) useRoomStore.getState().resetRoom();
      },
    );
    // Capture the recording owner before returning home can unmount the room.
    const recording = finishRoomRecording(recordingDisposition).catch((error) => {
      pushToast({
        tone: "warning",
        title: "录音收尾失败",
        description: "请在录音库检查恢复结果。",
      });
      void writeRendererLog("recording", "error", "room_recording_finalize_failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    });
    onMediaReleased?.();
    await Promise.all([releasing, recording]);
  };

  const connectToRoom = async (
    serverUrl: string,
    channelId: ChannelId,
    temporary?: TemporaryRoomDescriptor,
  ) => {
    const generation = roomSessionOwnership.current();
    const assertCurrentSession = () => {
      if (!roomSessionOwnership.owns(generation)) throw new Error("room_session_superseded");
    };
    const currentSettings = useSettingsStore.getState().settings;
    // Negotiate with a disabled silent track. Only an admitted room can request the microphone.
    const placeholder = await createListenOnlyMicrophone();
    if (!roomSessionOwnership.owns(generation)) {
      placeholder.dispose();
      assertCurrentSession();
    }
    activeProcessedMicrophone = placeholder;
    const peerId = temporary?.peerId ?? crypto.randomUUID();
    activePeerId = peerId;
    const isCurrentSession = () => roomSessionOwnership.ownsPeer(generation, peerId, activePeerId);
    const localProfileId = currentSettings?.profileId || crypto.randomUUID();
    if (!temporary && currentSettings && !currentSettings.profileId) {
      await useSettingsStore.getState().saveSettings({ profileId: localProfileId });
      assertCurrentSession();
    }
    const accountSnapshot = useAccountStore.getState().snapshot;
    // Signed-in identity is derived from the verified access token. Omitting the
    // provider-specific id keeps current clients compatible with older relays
    // that only accepted UUID-shaped profile ids. Guests still send the stable
    // local profile id because they have no authenticated server identity.
    const signalingProfileId =
      temporary || accountSnapshot.status === "signed_in" ? undefined : localProfileId;
    const roomName = useRoomStore.getState().room.roomName;
    const memberPresence = new MemberPresenceTracker();

    activeClientRef.current = new RoomClient({
      signalingUrl: serverUrl,
      roomId: channelId,
      peerId,
      profileId: signalingProfileId,
      nickname:
        temporary?.nickname ||
        accountSnapshot.profile?.displayName ||
        currentSettings?.nickname ||
        "访客",
      avatarDataUrl: temporary?.avatarDataUrl,
      avatarId: randomRoomAvatar(),
      localStream: placeholder.stream,
      appVersion: runtimeInfo?.version ?? "0.0.0",
      protocolVersion: runtimeInfo?.protocolVersion ?? APP_PROTOCOL_VERSION,
      buildNumber: runtimeInfo?.buildNumber ?? APP_BUILD_NUMBER,
      onMembers: (members) => {
        if (!isCurrentSession()) return;
        const { joined, left } = memberPresence.collect(members);
        const previousMembers = useRoomStore.getState().room.members;
        const savedVolumes = useSettingsStore.getState().settings?.memberVolumes ?? {};
        const audioState = useAudioStore.getState();
        const membersWithVolume = projectRoomMembers(members, {
          savedVolumes,
          audioState,
          profile: temporary ? undefined : useAccountStore.getState().snapshot.profile,
          settings: useSettingsStore.getState().settings,
          runtimeMemberVolumes,
          saveLegacyVolume: scheduleMemberVolumeSave,
        });
        for (const member of membersWithVolume) {
          if (!member.isLocal) activeClientRef.current?.setPeerVolume(member.id, member.volume);
        }
        setMembers(membersWithVolume);

        joined.forEach((member) => {
          pushRoomEvent({
            level: "success",
            memberName: member.nickname,
            message: `${member.nickname} 加入频道`,
          });
          if (
            !member.isLocal &&
            useSettingsStore.getState().settings?.isSystemNotificationEnabled !== false
          ) {
            sendSystemNotification({
              title: "好友上线",
              body: `${member.nickname} 进入了开黑频道`,
              room: { kind: "presence", id: channelId },
            });
          }
        });

        left.forEach((memberId) => {
          const leftMember = previousMembers.find((member) => member.id === memberId);
          pushRoomEvent({
            level: "warning",
            memberName: leftMember?.nickname,
            message: `${leftMember?.nickname ?? "有成员"} 离开频道`,
          });
        });
      },
      onRoomName: (nextRoomName, privateRoom) => {
        if (isCurrentSession()) setRoom({ roomName: nextRoomName, privateRoom });
      },
      onConnectionState: (state) => {
        if (!isCurrentSession()) return;
        setConnectionState(state);
        if (state === RoomConnectionState.WaitingSnapshot) {
          pushRoomEvent({ level: "info", message: "已连接，正在同步成员…" });
        }
        if (state === RoomConnectionState.WaitingPeer) {
          pushRoomEvent({ level: "info", message: "等待好友加入" });
        }
      },
      onReconnectAttempt: (attempt) => {
        if (!isCurrentSession()) return;
        roomSessionOwnership.record("reconnect_attempt", generation);
        setConnectionHealth({ reconnectAttempt: attempt, lastUpdatedAt: new Date().toISOString() });
        pushRoomEvent({ level: "warning", message: `连接有波动，正在第 ${attempt} 次重连…` });
      },
      onReconnectExhausted: (error) => {
        if (!isCurrentSession()) return;
        roomSessionOwnership.record("reconnect_exhausted", generation);
        const protocolRejected = error.message === "signaling_protocol_rejected";
        void writeRendererLog("signaling", "error", "Signaling reconnect exhausted", {
          roomId: channelId,
          peerId,
          error: error.message,
        });
        void (async () => {
          if (!isCurrentSession()) return;
          await cleanupPreviousSession({ resetStore: true });
          if (!roomSessionOwnership.owns(generation)) return;
          setConnectionState(RoomConnectionState.Failed, "连接已断开，请重新进入频道。");
          setLifecycleState(RoomLifecycleState.Failed);
          pushToast({
            tone: "danger",
            title: protocolRejected ? "连接数据被服务器拒绝" : "连接已断开",
            description: protocolRejected
              ? "客户端与服务器的数据格式不一致，已停止反复重连。请导出诊断包后再试。"
              : isPrivateRoomId(channelId)
                ? privateRoomErrorMessage(error)
                : "自动重连未成功，音频已经安全停止，请重新进入频道。",
          });
          useAppStore.getState().navigate("home");
        })();
      },
      onUpdateRequired: (requiredVersion, currentVersion) => {
        if (!isCurrentSession()) return;
        useAppStore.getState().requireUpdate(requiredVersion, currentVersion);
      },
      onSnapshotRevision: (revision) => {
        if (!isCurrentSession()) return;
        setConnectionHealth({ lastUpdatedAt: new Date().toISOString() });
        void writeRendererLog("signaling", "info", "Applied fixed channel snapshot", {
          roomId: channelId,
          peerId,
          revision,
        });
      },
      onRtt: (latencyMs) => {
        if (!isCurrentSession()) return;
        setConnectionHealth({ latencyMs, lastUpdatedAt: new Date().toISOString() });
        updatePeerLatency(peerId, latencyMs);
      },
      onPeerLatency: (remotePeerId, latencyMs) => {
        if (isCurrentSession()) updatePeerLatency(remotePeerId, latencyMs);
      },
      onPeerStats: (statsByPeer) => {
        if (!isCurrentSession()) return;
        const snapshots = Object.values(statsByPeer);
        const jitterMs = snapshots.reduce(
          (highest, snapshot) => Math.max(highest, snapshot.jitterMs ?? 0),
          0,
        );
        const packetLossPercent = snapshots.reduce(
          (highest, snapshot) => Math.max(highest, snapshot.packetLossPercent ?? 0),
          0,
        );
        const availableOutgoingBitrateKbps = snapshots.reduce<number | undefined>(
          (lowest, snapshot) => {
            const bitrate = snapshot.availableOutgoingBitrateBps;
            if (typeof bitrate !== "number" || bitrate <= 0) return lowest;
            const kbps = Math.round(bitrate / 1_000);
            return lowest === undefined ? kbps : Math.min(lowest, kbps);
          },
          undefined,
        );
        const usesTurn = snapshots.some((snapshot) => snapshot.connectionType === "relay");
        setConnectionHealth({
          jitterMs,
          packetLossPercent,
          availableOutgoingBitrateKbps,
          voicePath:
            snapshots.length === 0 ? "unknown" : usesTurn ? "webrtc_turn" : "webrtc_direct",
          turnConfigured: getRoomRuntimeDiagnostics()?.turnConfigured ?? false,
          relayFallbackActive: false,
          lastUpdatedAt: new Date().toISOString(),
        });
      },
      canPlayRoomAudio: () =>
        isCurrentSession() &&
        useRoomStore.getState().room.lifecycleState === RoomLifecycleState.Open,
      onRemoteStream: (remotePeerId, remoteStream) => {
        if (isCurrentSession()) setRemoteStream(remotePeerId, remoteStream);
      },
      onRemoteScreenFrame: (remotePeerId, frame) => {
        if (isCurrentSession()) setRemoteScreenFrame(remotePeerId, frame);
      },
      onRemoteScreenShareState: (remotePeerId, sharing) => {
        if (isCurrentSession()) setRemoteScreenSharing(remotePeerId, sharing);
      },
      onLocalScreenShareViewers: (viewerPeerIds) => {
        if (isCurrentSession()) setLocalScreenShareViewerPeerIds(viewerPeerIds);
      },
      onSceneReaction: (reaction) => {
        if (!isCurrentSession()) return;
        addSceneReaction(reaction);
        if (reaction.targetPeerId === peerId && reaction.peerId !== peerId) {
          playSceneReactionSound("receive-message");
        }
      },
      onGreeting: (author) => {
        if (isCurrentSession()) presentRoomGreeting(author, channelId, roomName);
      },
      onQuickMessage: (message) => {
        if (!isCurrentSession() || activeLeavePromise) return;
        addQuickMessage(message);
        const currentSettings = useSettingsStore.getState().settings;
        if (
          !message.isLocal &&
          currentSettings?.quickMessages.soundEnabled !== false &&
          currentSettings?.quickMessages
        ) {
          playQuickMessageSound(
            message.soundId,
            message.avatarId,
            currentSettings.quickMessages.soundVolume,
            message.content,
            message.mediaType,
            {
              peerId: message.peerId,
              nickname: message.nickname,
              messageId: message.id,
              presetId: message.presetId,
            },
          );
        }
        if (!message.isLocal && currentSettings?.isSystemNotificationEnabled !== false) {
          sendSystemNotification({
            title: `${message.nickname} 提醒你`,
            body: message.content,
            room: { kind: "chat", id: channelId },
          });
        }
      },
      onQuickMessageControl: ({ presetId }) => {
        if (!isCurrentSession()) return;
        const preset = findQuickMessagePreset(presetId);
        if (preset?.mediaType === "music") {
          toggleQuickMessageMusic(preset.soundId);
        }
      },
      onChatMessage: (message) => {
        if (!isCurrentSession()) return;
        addChatMessage(message);
        persistChatHistory(serverUrl, channelId);
        if (!message.isLocal) {
          playUiSound("receive-message");
          if (useSettingsStore.getState().settings?.isSystemNotificationEnabled !== false) {
            sendSystemNotification({
              title: `${message.nickname} 发来消息`,
              body: describeChatNotification(message),
              room: {
                kind: "chat",
                id: channelId,
                link: messageLinkCard(message.content)?.url,
                messageId: message.id,
                imageDataUrl: message.image?.dataUrl,
              },
            });
          }
        }
      },
      onChatRecall: ({ messageId }) => {
        if (!isCurrentSession()) return;
        removeChatMessage(messageId);
        persistChatHistory(serverUrl, channelId);
      },
      onChatHistory: (messages) => {
        if (!isCurrentSession()) return;
        mergeChatHistory(messages);
        persistChatHistory(serverUrl, channelId);
      },
      onDailyRoomReports: (targetRoomId, reports) => {
        if (isCurrentSession())
          useDailyRoomReportStore.getState().setReports(targetRoomId, reports);
      },
      ...roomLiveStateCallbacks(isCurrentSession, () => {
        const client = activeClientRef.current;
        if (client && !temporary)
          loadCurrentRoomReports(client, channelId, () => activeClientRef.current);
      }),
      onRoomCollection: (items, replace) => {
        if (!isCurrentSession()) return;
        if (replace) setCollectionItems(items);
        else mergeCollectionItems(items);
      },
      onKnock: (message, impactDelayMs) => {
        const presentKnock = () => {
          if (!isCurrentSession()) return;
          addChatMessage(message);
          persistChatHistory(serverUrl, channelId);
          playUiSound("knock-bell");
          window.setTimeout(() => {
            if (isCurrentSession()) playUiSound("knock-bell");
          }, 190);
          if (message.isLocal) {
            if (impactDelayMs) pushToast({ tone: "neutral", title: message.content });
            return;
          }
          const title = `${message.nickname} 敲了敲你`;
          showRoomKnockNotice(title, channelId, roomName);
          sendSystemNotification({
            title,
            body: roomName || "朋友在房间里等你。",
            room: { kind: "knock", id: channelId },
            attention: true,
            shakeWindow: true,
            showNotification:
              useSettingsStore.getState().settings?.isSystemNotificationEnabled !== false,
          });
        };
        if (impactDelayMs && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
          window.setTimeout(presentKnock, impactDelayMs);
        else presentKnock();
      },
      onDiagnosticEvent: (payload) => {
        if (!isCurrentSession()) return;
        const summary = summarizeSignalingEvent(payload);
        if (
          payload.type === "message" &&
          typeof summary.messageType === "string" &&
          ROUTINE_SIGNAL_MESSAGE_TYPES.has(summary.messageType)
        ) {
          return;
        }
        const isError = payload.type === "error" || summary.messageType === "error";
        void writeRendererLog(
          "signaling",
          isError ? "warn" : "info",
          "Signaling bridge event",
          summary,
        );
      },
    });

    setRoom({
      roomId: channelId,
      roomName,
      lifecycleState: RoomLifecycleState.Opening,
      signalingUrl: serverUrl,
      latestFailureReason: undefined,
    });

    roomSessionOwnership.record("connect_started", generation);
    await activeClientRef.current.connect();
    assertCurrentSession();
    roomSessionOwnership.record("connected", generation);
    if (!temporary)
      loadCurrentRoomReports(activeClientRef.current, channelId, () => activeClientRef.current);
    const localMember = useRoomStore.getState().room.members.find((member) => member.isLocal);
    activeClientRef.current.updateMuteState(useAudioStore.getState().isMuted, false);
    activeClientRef.current.updatePresenceState(
      useAudioStore.getState().isDeafened,
      localMember?.activity ?? "idle",
      localMember?.sceneZone,
      localMember?.gameName,
      localMember?.musicActivity,
      localMember?.gameIconDataUrl,
      useAudioStore.getState().phoneModeActive,
      localMember?.gameSession,
      localMember?.gameChampionName,
    );
  };

  const joinChannel = (
    serverUrlOverride: string | undefined,
    requestedChannelId: ChannelId,
    temporary?: TemporaryRoomDescriptor,
  ): Promise<void> => {
    // A fast rejoin waits for the preceding leave to release its own client and
    // media before the next room begins acquiring them.
    if (activeLeavePromise) {
      if (
        [RecordingState.Stopping, RecordingState.Saving].includes(
          useRecordingStore.getState().status.state,
        )
      ) {
        pushToast({
          title: "正在保存上一段录音，完成后会自动进入房间",
          dedupeKey: "join-after-recording",
        });
      }
      return activeLeavePromise.then(() =>
        joinChannel(serverUrlOverride, requestedChannelId, temporary),
      );
    }
    if (activeJoinPromise) {
      void writeRendererLog("signaling", "info", "Ignored duplicate fixed channel join request");
      return activeJoinPromise;
    }
    const joinPromise = (async () => {
      const currentSettings = useSettingsStore.getState().settings;
      if (!currentSettings) return;
      const joiningUserId = useAccountStore.getState().snapshot.profile?.userId;
      if (useAppStore.getState().requiredUpdate) {
        useAppStore.getState().enterUpdateGate();
        return;
      }
      if (
        !isStoredRoomId(requestedChannelId) &&
        !(temporary?.roomId === requestedChannelId && isTemporaryRoomSessionId(requestedChannelId))
      )
        throw new Error("room_not_found");
      const channelId = requestedChannelId;

      let serverUrl: string;
      try {
        serverUrl =
          temporary?.signalingUrl ??
          normalizeServerUrl(serverUrlOverride || currentSettings.relayServerUrl);
      } catch (error) {
        const description = normalizeRoomError(error, copy.joinTitle);
        pushToast({ tone: "warning", title: copy.joinTitle, description });
        return;
      }

      const generation = roomSessionOwnership.advance();
      roomSessionOwnership.record("join_requested", generation);

      setRoomAction("joining");
      setLifecycleState(RoomLifecycleState.Opening);
      setConnectionState(RoomConnectionState.Joining);
      clearRoomEvents();
      pushRoomEvent({
        level: "info",
        message: "正在进入房间",
      });
      try {
        await cleanupPreviousSession();
        if (!roomSessionOwnership.owns(generation)) throw new Error("room_session_superseded");
        clearChannelContent();
        setRoom({
          roomId: channelId,
          roomName: temporary?.roomName ?? "私人房间",
          privateRoom: undefined,
          temporaryRoom: temporary,
          lifecycleState: RoomLifecycleState.Opening,
          signalingUrl: serverUrl,
        });
        if (isPrivateRoomId(channelId)) {
          const metadata = await shanghaoCore.rooms.get(channelId);
          if (!roomSessionOwnership.owns(generation)) throw new Error("room_session_superseded");
          if (metadata.onlineCount >= metadata.capacity) throw new Error("room_full");
          setRoom({ privateRoom: metadata, roomName: metadata.name });
        }
        const readChatHistory = window.desktopApi?.app?.readChatHistory;
        const chatHistoryPromise =
          !temporary && typeof readChatHistory === "function"
            ? readChatHistory({ serverUrl, channelId }).catch((error) => {
                void writeRendererLog("app", "warn", "Failed to restore local chat history", {
                  channelId,
                  error: error instanceof Error ? error.message : String(error),
                });
                return [];
              })
            : Promise.resolve([]);
        void writeRendererLog("signaling", "info", "Joining fixed channel", {
          serverUrl,
          channelId,
        });
        await connectToRoom(serverUrl, channelId, temporary);
        if (!roomSessionOwnership.owns(generation) || activeLeavePromise) return;
        const joinedRoom = useRoomStore.getState().room.privateRoom;
        if (joinedRoom && joiningUserId === useAccountStore.getState().snapshot.profile?.userId)
          rememberRoomDirectory(joiningUserId, serverUrl, joinedRoom);
        // The relay has admitted this session and delivered the first member snapshot.
        useAppStore.getState().navigate("room");
        getRemoteAudioMixer().setRoomPlaybackAllowed(true);
        setLifecycleState(RoomLifecycleState.Open);
        playUiSound("enter-room");
        void replaceInputDevice(currentSettings.preferredInputDeviceId, { initial: true });
        if (isPrivateRoomId(channelId))
          void shanghaoCore.rooms.rememberJoined(channelId).catch(() => {
            pushToast({
              tone: "warning",
              title: "房间已进入，最近记录未保存",
              description: "本地记录无法写入。可在「关于上号」导出日志。",
            });
          });
        void chatHistoryPromise.then((cachedMessages) => {
          if (roomSessionOwnership.owns(generation)) mergeChatHistory(cachedMessages);
        });
      } catch (error) {
        roomSessionOwnership.record("join_failed", generation);
        if (!roomSessionOwnership.owns(generation)) return;
        if (error instanceof Error && error.message === "CLIENT_UPDATE_REQUIRED") {
          await cleanupPreviousSession();
          return;
        }
        const description = isPrivateRoomId(channelId)
          ? privateRoomErrorMessage(error)
          : normalizeRoomError(error, copy.networkFailed);
        await writeRendererLog("signaling", "error", "Failed to join fixed channel", {
          serverUrl,
          channelId,
          error: error instanceof Error ? error.message : String(error),
          ...activeClientRef.current?.getDiagnostics(),
        });
        await cleanupPreviousSession();
        useAppStore.getState().navigate("home");
        setConnectionState(RoomConnectionState.Failed, description);
        setRoom({
          lifecycleState: RoomLifecycleState.Failed,
          signalingUrl: serverUrl,
        });
        pushRoomEvent({ level: "error", message: description });
        pushToast({ tone: "danger", title: copy.joinTitle, description });
      } finally {
        setRoomAction("idle");
      }
    })();

    activeJoinPromise = joinPromise;
    void joinPromise.then(
      () => {
        if (activeJoinPromise === joinPromise) activeJoinPromise = null;
      },
      () => {
        if (activeJoinPromise === joinPromise) activeJoinPromise = null;
      },
    );
    return joinPromise;
  };

  const switchChannel = (channelId: ChannelId): Promise<void> => {
    if (channelId === room.roomId && activeClientRef.current) return Promise.resolve();
    return joinChannel(
      room.signalingUrl || useSettingsStore.getState().settings?.relayServerUrl,
      channelId,
    );
  };

  const replaceInputDevice = (
    preferredInputDeviceId?: string,
    {
      reuseCapture = false,
      initial = false,
      processingPatch,
    }: {
      reuseCapture?: boolean;
      initial?: boolean;
      processingPatch?: MicrophoneProcessingPatch;
    } = {},
  ) => {
    const client = activeClientRef.current;
    const generation = roomSessionOwnership.current();
    const ownsSwitch = () =>
      activeClientRef.current === client &&
      roomSessionOwnership.owns(generation) &&
      useRoomStore.getState().room.lifecycleState === RoomLifecycleState.Open;
    const operation = inputDeviceSwitchQueue.enqueue(generation, async () => {
      const currentSettings = useSettingsStore.getState().settings;
      if (!client || !ownsSwitch() || !currentSettings) {
        return false;
      }
      const sameInput =
        (preferredInputDeviceId || "default") === (activeInputSourceId || "default");
      const processor = activeProcessedMicrophone;
      if (
        sameInput &&
        processor &&
        processingPatch &&
        Object.keys(processingPatch).length === 1 &&
        processor.inputStream?.getAudioTracks().some((track) => track.readyState === "live") &&
        processor.stream.getAudioTracks().some((track) => track.readyState === "live")
      ) {
        if (processingPatch.isVoiceEnhancementEnabled !== undefined) {
          const applied = await processor.setVoiceEnhancement(
            currentSettings.isVoiceEnhancementEnabled,
          );
          return applied && ownsSwitch() && activeProcessedMicrophone === processor;
        }
        if (processingPatch.noiseSuppressionStrength !== undefined) {
          return processor.setNoiseSuppressionStrength(currentSettings.noiseSuppressionStrength);
        }
      }
      roomSessionOwnership.record(
        initial ? "microphone_acquire_started" : "device_switch_started",
        generation,
      );

      let pendingSource: Awaited<ReturnType<typeof acquireAudioSource>> | undefined;
      let pendingProcessor: ProcessedMicrophoneStream | undefined;
      try {
        const selectedInputId = preferredInputDeviceId;
        const acquiredSource = await acquireAudioSource(
          selectedInputId,
          {
            echoCancellation: currentSettings.isEchoCancellationEnabled,
            autoGainControl: currentSettings.isAutoGainControlEnabled,
          },
          reuseCapture && sameInput ? activeProcessedMicrophone?.inputStream : undefined,
        );
        pendingSource = acquiredSource;
        if (!ownsSwitch()) {
          roomSessionOwnership.record("device_switch_discarded", generation);
          return false;
        }
        const { diagnostics } = acquiredSource;
        const processedMicrophone = await createRoomMicrophoneProcessor(
          acquiredSource,
          currentSettings,
        );
        pendingProcessor = processedMicrophone;
        const stream = processedMicrophone.stream;
        const [nextTrack] = stream.getAudioTracks();
        if (!nextTrack) {
          throw new Error(copy.microphoneMissing);
        }

        if (!ownsSwitch()) {
          roomSessionOwnership.record("device_switch_discarded", generation);
          return false;
        }
        // Keep the gate closed until the owning transport applies the current mute/PTT state.
        nextTrack.enabled = false;
        await client.replaceInputTrack(nextTrack);
        if (!ownsSwitch()) {
          roomSessionOwnership.record("device_switch_discarded", generation);
          return false;
        }
        const previousProcessor = activeProcessedMicrophone;
        activeProcessedMicrophone = processedMicrophone;
        useAudioStore.getState().setListenOnly(false);
        activeInputSourceId = selectedInputId;
        pendingSource = undefined;
        pendingProcessor = undefined;
        try {
          previousProcessor?.dispose();
        } catch (cleanupError) {
          void writeRendererLog("audio", "warn", "Previous microphone cleanup failed", {
            error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError),
          });
        }
        setLocalDiagnostics({ ...diagnostics, ...processedMicrophone.processorDiagnostics });
        processedMicrophone.onDiagnostics((processorDiagnostics) => {
          if (activeProcessedMicrophone !== processedMicrophone) return;
          setLocalDiagnostics({ ...diagnostics, ...processorDiagnostics });
        });
        void processedMicrophone.ready.then((processorDiagnostics) => {
          if (activeProcessedMicrophone !== processedMicrophone) return;
          setLocalDiagnostics({ ...diagnostics, ...processorDiagnostics });
        });
        setLocalStream(stream);
        try {
          startSpeakingDetector(stream);
        } catch (detectorError) {
          void writeRendererLog(
            "audio",
            "warn",
            "Speaking detector unavailable after input switch",
            {
              error: detectorError instanceof Error ? detectorError.message : String(detectorError),
            },
          );
          pushToast({
            tone: "warning",
            title: "麦克风已切换",
            description: "说话状态检测暂不可用，请重新进入房间。",
          });
        }
        await writeRendererLog("devices", "info", "Switched input device", {
          preferredInputDeviceId,
          ...diagnostics,
        });
        roomSessionOwnership.record(
          initial ? "microphone_acquired" : "device_switch_applied",
          generation,
        );
        return true;
      } catch (error) {
        if (!ownsSwitch()) {
          roomSessionOwnership.record("device_switch_discarded", generation);
          return false;
        }
        roomSessionOwnership.record("device_switch_failed", generation);
        const description = normalizeRoomError(error, copy.microphoneUnavailable);
        void writeRendererLog("devices", "error", "Failed to open input device", {
          preferredInputDeviceId,
          error: error instanceof Error ? error.message : String(error),
        });
        if (initial) useAudioStore.getState().setListenOnly(true);
        pushToast(
          initial
            ? {
                tone: "warning",
                title: "已以静音状态进入",
                description: "麦克风暂时不可用。可以先听和聊天，恢复设备后点击麦克风重试。",
              }
            : { tone: "danger", title: copy.inputDeviceFailed, description },
        );
        playUiSound("mic-error");
        return false;
      } finally {
        if (pendingProcessor) pendingProcessor.dispose();
        else if (pendingSource) releaseAcquiredAudioSource(pendingSource);
      }
    });
    return operation;
  };

  const setMicrophoneSendVolume = (volume: number) => {
    activeProcessedMicrophone?.setSendVolume(volume);
  };

  const leaveRoom = (recordingDisposition: RoomRecordingDisposition = "save") => {
    if (activeLeavePromise) return activeLeavePromise;
    roomSessionOwnership.record("leave_requested");
    closeRoomAudio();
    const pendingJoin = activeJoinPromise;
    roomSessionOwnership.advance();
    activeLeavePromise = (async () => {
      try {
        setRoomAction("leaving");
        setLifecycleState(RoomLifecycleState.Closing);
        playUiSound("leave-room");
        const settings = useSettingsStore.getState().settings;
        if (settings) {
          useRoomStore.getState().syncLocalProfile({
            nickname: settings.nickname,
            avatarPath: settings.avatarPath,
            avatarDataUrl,
            avatarId: settings.avatarId,
          });
        }
        const leaving = cleanupPreviousSession({
          resetStore: true,
          recordingDisposition,
          onMediaReleased: () => {
            useAppStore.getState().navigate("home");
            setRoomAction("idle");
            if (
              recordingDisposition === "save" &&
              [RecordingState.Recording, RecordingState.Stopping, RecordingState.Saving].includes(
                useRecordingStore.getState().status.state,
              )
            ) {
              pushToast({ title: "语音已断开，录音正在后台保存" });
            }
          },
        });
        await Promise.all([leaving, pendingJoin?.catch(() => undefined)]);
        roomSessionOwnership.record("leave_completed");
      } catch (error) {
        await writeRendererLog("signaling", "error", "Failed to leave room cleanly", {
          error: error instanceof Error ? error.message : String(error),
        });
        throw error;
      } finally {
        if (useAppStore.getState().roomAction === "leaving") setRoomAction("idle");
        activeLeavePromise = undefined;
      }
    })();
    return activeLeavePromise;
  };
  accountLossLeave = leaveRoom;

  const copyInviteLink = async () => {
    try {
      if (room.temporaryRoom) {
        await window.desktopApi.clipboard.writeText(
          `来上号临时联机\n房间码：${room.temporaryRoom.room.code}\n在上号中选择「临时联机」，输入八位房间码。`,
        );
        pushToast({ tone: "success", title: "临时房间码已复制" });
        return;
      }
      if (!room.privateRoom) throw new Error("room_not_found");
      const inviteText = buildChannelInviteText({
        channelId: room.roomId,
        channelCode: room.privateRoom.channelCode,
        roomName: room.privateRoom.name,
        serverUrl: useSettingsStore.getState().settings?.relayServerUrl,
      });
      await window.desktopApi.clipboard.writeText(inviteText);
      playUiSound("copy-success");
      void writeRendererLog("app", "info", "Copied room invite", {
        channelId: room.roomId,
      }).catch(() => undefined);
      pushToast({
        tone: "success",
        title: "邀请链接已复制",
        description: copy.copiedInviteDescription,
      });
    } catch {
      pushToast({
        tone: "warning",
        title: "复制失败",
        description: "请手动复制当前地址。",
      });
    }
  };

  const sendChatMessage = async (
    content: string,
    image?: ChatImageAttachment,
    existingClientMessageId?: string,
  ) => {
    const trimmed = content.trim();
    const settings = useSettingsStore.getState().settings;
    if ((!trimmed && !image) || !settings) return;

    if (!activeClientRef.current) {
      pushToast({
        tone: "warning",
        title: "还没进入频道",
        description: "进入频道后就能和朋友轻轻说一句。",
      });
      return;
    }

    if (!activeClientRef.current.canSendChat()) {
      pushToast({
        tone: "warning",
        title: "正在重连",
        description: "连接恢复后再发送消息。",
      });
      throw new Error("signaling_not_connected");
    }

    const clientMessageId = existingClientMessageId ?? crypto.randomUUID();
    const localPeer = useRoomStore.getState().room.members.find((member) => member.isLocal);
    const existing = useRoomStore
      .getState()
      .chatMessages.find((message) => message.clientMessageId === clientMessageId);
    if (!existing) {
      addChatMessage({
        id: `local:${clientMessageId}`,
        clientMessageId,
        peerId: localPeer?.id ?? "local-member",
        nickname: localPeer?.nickname ?? settings.nickname,
        avatarUrl: localPeer?.avatarUrl,
        avatarDataUrl: localPeer?.avatarDataUrl,
        avatarId: localPeer?.avatarId,
        content: trimmed,
        image,
        createdAt: new Date().toISOString(),
        isLocal: true,
        kind: "chat",
        deliveryState: "sending",
        retryCount: 0,
      });
    } else {
      updateChatDelivery(clientMessageId, {
        deliveryState: "sending",
        failureReason: undefined,
        retryCount: (existing.retryCount ?? 0) + 1,
      });
    }

    try {
      const ack = await activeClientRef.current.sendChatMessage(trimmed, image, clientMessageId);
      updateChatDelivery(clientMessageId, {
        id: ack.messageId,
        createdAt: ack.acceptedAt,
        deliveryState: "sent",
        failureReason: undefined,
      });
      const activeRoom = useRoomStore.getState().room;
      const historyServerUrl = activeRoom.signalingUrl ?? settings.relayServerUrl;
      if (historyServerUrl) {
        persistChatHistory(historyServerUrl, activeRoom.roomId);
      }
    } catch (error) {
      updateChatDelivery(clientMessageId, {
        deliveryState: "failed",
        failureReason: error instanceof Error ? error.message : "chat_send_failed",
      });
      await writeRendererLog("signaling", "warn", "Chat message send failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      pushToast({
        tone: "danger",
        title: "消息发送失败",
        description: "消息已保留，点击消息旁的“重新发送”即可重试。",
      });
      throw error;
    }
  };

  const sendKnock = async () => {
    if (!activeClientRef.current || !activeClientRef.current.canSendChat()) {
      pushToast({
        tone: "warning",
        title: "还没进入频道",
        description: "进入频道后才能敲一敲大家。",
      });
      return;
    }

    await activeClientRef.current.sendKnock();
  };

  const recallChatMessage = async (messageId: string) => {
    if (!activeClientRef.current?.canSendChat()) {
      throw new Error("signaling_not_connected");
    }
    await activeClientRef.current.recallChatMessage(messageId);
  };

  const sendSceneReaction = async (
    targetPeerId: string,
    emoji: import("@private-voice/shared").SceneReaction["emoji"],
  ) => {
    if (!activeClientRef.current?.canSendChat()) {
      if (decodeMemberAvailability(targetPeerId) || readGreetingTarget(targetPeerId))
        throw new Error("signaling_not_connected");
      return;
    }
    await activeClientRef.current.sendSceneReaction(targetPeerId, emoji);
    if (!readTossTarget(targetPeerId) && !decodeMemberAvailability(targetPeerId))
      playSceneReactionSound("send-message");
  };

  const sendConfiguredQuickMessage = async (presetId: string) => {
    const preset = findQuickMessagePreset(presetId);
    const targetPeerId = preset ? encodeQuickMessageTarget(preset.id) : undefined;
    if (!preset || !targetPeerId) throw new Error("quick_message_preset_unavailable");
    if (!activeClientRef.current?.canSendChat()) {
      throw new Error("signaling_not_connected");
    }
    if (preset.mediaType === "music" && toggleQuickMessageMusic(preset.soundId)) {
      await activeClientRef.current.sendSceneReaction(
        encodeQuickMessageControlTarget(preset.id),
        "👍",
      );
      return;
    }
    const now = Date.now();
    if (now - lastQuickMessageSentAt < lastQuickMessageCooldownMs) return;
    lastQuickMessageSentAt = now;
    lastQuickMessageCooldownMs = quickMessageCooldownMs(preset);

    const currentSettings = useSettingsStore.getState().settings;
    if (currentSettings?.quickMessages.soundEnabled !== false && currentSettings?.quickMessages) {
      const localMember = useRoomStore.getState().room.members.find((member) => member.isLocal);
      playQuickMessageSound(
        preset.soundId,
        currentSettings.avatarId,
        currentSettings.quickMessages.soundVolume,
        preset.content,
        preset.mediaType,
        {
          peerId: activePeerId ?? localMember?.id,
          nickname: currentSettings.nickname ?? localMember?.nickname,
          messageId: `quick-${activePeerId ?? localMember?.id ?? "local"}-${now}`,
          presetId: preset.id,
        },
      );
    }
    try {
      await activeClientRef.current.sendSceneReaction(targetPeerId, "👍");
    } catch (error) {
      if (lastQuickMessageSentAt === now) lastQuickMessageSentAt = 0;
      throw error;
    }
  };

  const stopSharedQuickMessageMusic = async (source: {
    peerId: string;
    messageId: string;
  }): Promise<boolean> => {
    const audio = getQuickMessageAudioSnapshot();
    if (
      !activeClientRef.current?.canSendChat() ||
      source.peerId !== activePeerId ||
      audio.status !== "playing" ||
      audio.mediaType !== "music" ||
      audio.sourcePeerId !== source.peerId ||
      audio.quickMessageId !== source.messageId ||
      !audio.presetId
    ) {
      return false;
    }
    if (!stopQuickMessageMusic(audio.soundId)) return false;
    await activeClientRef.current.sendSceneReaction(
      encodeQuickMessageControlTarget(audio.presetId),
      "👍",
    );
    return true;
  };

  const sendQuickMessage = async (content: string) => {
    const preset = presetForQuickReplyContent(content);
    if (preset) {
      await sendConfiguredQuickMessage(preset.id);
      return;
    }
    const targetPeerId = encodeQuickReplyTarget(content);
    if (!targetPeerId || !activeClientRef.current?.canSendChat()) {
      throw new Error("signaling_not_connected");
    }
    const now = Date.now();
    if (now - lastQuickMessageSentAt < QUICK_REPLY_COOLDOWN_MS) return;
    lastQuickMessageSentAt = now;
    lastQuickMessageCooldownMs = QUICK_REPLY_COOLDOWN_MS;
    try {
      await activeClientRef.current.sendSceneReaction(targetPeerId, "👍");
    } catch (error) {
      if (lastQuickMessageSentAt === now) lastQuickMessageSentAt = 0;
      throw error;
    }
  };

  const quickMessageShortcutHandlerRef = useRef<QuickMessageShortcutHandler>(() => undefined);
  quickMessageShortcutHandlerRef.current = (slotIndex) => {
    const currentSettings = useSettingsStore.getState().settings;
    if (!currentSettings) return;
    const slot = getQuickMessageShortcutSlots(currentSettings.quickMessages)[slotIndex];
    if (!slot?.enabled || !slot.presetId) return;
    void sendConfiguredQuickMessage(slot.presetId).catch(() => {
      pushToast({
        tone: "warning",
        title: "快捷消息没有发出去",
        description: "进入房间后才能使用快捷键发送。",
      });
    });
  };

  useEffect(() => {
    const handler: QuickMessageShortcutHandler = (slotIndex) => {
      quickMessageShortcutHandlerRef.current(slotIndex);
    };
    activeQuickMessageShortcutHandler = handler;
    return () => {
      if (activeQuickMessageShortcutHandler === handler) {
        activeQuickMessageShortcutHandler = undefined;
      }
    };
  }, []);

  useEffect(
    () =>
      window.desktopApi.overlay.onQuickMessageMute(({ peerId, messageId }) => {
        if (peerId === activePeerId) {
          void stopSharedQuickMessageMusic({ peerId, messageId });
          return;
        }
        muteQuickMessagePlayback({ peerId, messageId });
      }),
    [],
  );

  const startScreenShare = async (stream: MediaStream, profile?: ScreenShareEncodingProfile) => {
    await publishRoomScreenShare(activeClientRef, stream, profile);
    await writeRendererLog("webrtc", "info", "Screen share started from room state", {
      videoTracks: stream.getVideoTracks().length,
    });
  };

  const stopScreenShare = async () => {
    await activeClientRef.current?.stopScreenShare();
    await writeRendererLog("webrtc", "info", "Screen share stopped from room state");
  };

  const setScreenShareViewingActive = useCallback((active: boolean) => {
    activeClientRef.current?.setScreenShareViewingActive(active);
  }, []);

  const moveLocalMember = (
    sceneZone: SceneZoneId,
    activity: MemberActivity,
    gameName?: string,
    musicActivity?: RoomMember["musicActivity"],
    gameIconDataUrl?: string,
    gameSession?: DetectedGameSessionActivity | null,
  ) => {
    const currentLocalMember = useRoomStore
      .getState()
      .room.members.find((member) => member.isLocal);
    const sameMusicActivity =
      currentLocalMember?.musicActivity?.provider === musicActivity?.provider &&
      currentLocalMember?.musicActivity?.providerName === musicActivity?.providerName &&
      currentLocalMember?.musicActivity?.trackTitle === musicActivity?.trackTitle &&
      currentLocalMember?.musicActivity?.artist === musicActivity?.artist;
    const session =
      gameName === "英雄联盟"
        ? gameSession === null
          ? undefined
          : (gameSession ?? currentLocalMember?.gameSession)
        : undefined;
    const gameChampionName =
      session?.phase === "in-game"
        ? gameSession === undefined
          ? currentLocalMember?.gameChampionName
          : gameSession?.championName
        : undefined;
    if (
      currentLocalMember &&
      currentLocalMember.sceneZone === sceneZone &&
      currentLocalMember.activity === activity &&
      currentLocalMember.gameName === gameName &&
      currentLocalMember.gameIconDataUrl === gameIconDataUrl &&
      JSON.stringify(currentLocalMember.gameSession) === JSON.stringify(session) &&
      currentLocalMember.gameChampionName === gameChampionName &&
      sameMusicActivity
    ) {
      return;
    }
    if (sceneZone === "restroomZone") {
      useAudioStore.getState().setMuted(true);
      activeClientRef.current?.updateMuteState(true, false);
    }
    updateLocalPresence({
      sceneZone,
      activity,
      gameName,
      gameIconDataUrl,
      musicActivity,
      gameSession: session,
      gameChampionName,
    });
    activeClientRef.current?.updatePresenceState(
      isDeafened,
      activity,
      sceneZone,
      gameName,
      musicActivity,
      gameIconDataUrl,
      useAudioStore.getState().phoneModeActive,
      session,
      gameChampionName,
    );
    void writeRendererLog("app", "info", "Local member moved in scene", {
      sceneZone,
      activity,
      gameName,
      musicProvider: musicActivity?.provider,
    });
  };

  const setMemberVolume = (memberId: string, volume: number) => {
    const normalizedVolume = clampMemberVolume(volume);
    const member = useRoomStore
      .getState()
      .room.members.find((candidate) => candidate.id === memberId);
    if (!member || member.isLocal || member.isEmptySlot) return;
    const storageKey = member.profileId || member.nickname;
    runtimeMemberVolumes.set(storageKey, normalizedVolume);
    updateMemberVolume(memberId, normalizedVolume);
    activeClientRef.current?.setPeerVolume(memberId, normalizedVolume);
    scheduleMemberVolumeSave(storageKey, normalizedVolume);
  };

  const addRoomCollectionItem = async (
    kind: RoomCollectionItem["kind"],
    title: string,
    content: string,
  ) => {
    if (!activeClientRef.current) throw new Error("signaling_not_connected");
    await activeClientRef.current.addRoomCollectionItem(kind, title, content);
    await writeRendererLog("signaling", "info", "Room collection item requested", {
      kind,
      title: title.slice(0, 80),
    });
  };

  const requestRoomGameLibrary = useCallback(async () => {
    const client = activeClientRef.current;
    const games = await client?.requestRoomGameLibrary();
    return activeClientRef.current === client ? games : undefined;
  }, []);

  const removeRoomCollectionItem = async (itemId: string) => {
    if (!activeClientRef.current) throw new Error("signaling_not_connected");
    await activeClientRef.current.removeRoomCollectionItem(itemId);
    await writeRendererLog("signaling", "info", "Room collection item removal requested", {
      itemId,
    });
  };

  return {
    chronicle: activeClientRef.current?.chronicle,
    room,
    localStream,
    joinChannel,
    switchChannel,
    leaveRoom,
    replaceInputDevice,
    setMicrophoneSendVolume,
    copyInviteLink,
    sendChatMessage,
    recallChatMessage,
    sendKnock,
    sendSceneReaction,
    sendQuickMessage,
    sendConfiguredQuickMessage,
    stopSharedQuickMessageMusic,
    startScreenShare,
    stopScreenShare,
    setApplicationAudioTrack: async (track?: MediaStreamTrack, sourceName?: string) => {
      if (!activeClientRef.current) throw Error("room_not_connected");
      await activeClientRef.current.setApplicationAudioTrack(track, sourceName);
    },
    setScreenShareViewingActive,
    moveLocalMember,
    setMemberVolume,
    addRoomCollectionItem,
    removeRoomCollectionItem,
    requestRoomGameLibrary,
  };
};
