import { useRecordingSpeakingTimeline } from "../hooks/useRecordingSpeakingTimeline";
import { RemoteControlStatus } from "../components/room/RemoteControlStatus";
import { MemberAvailabilityControls } from "../components/chat/MemberAvailabilityControls";
import { useSceneAvailability } from "../features/voice-scene/useSceneAvailability";
import { useAvailabilityArtWarmup } from "../features/voice-scene/roomAvailabilityArt";
import { useVisualVisibility } from "../hooks/useVisualVisibility";
import { useAutomaticRoomRecording } from "../features/recording/useAutomaticRoomRecording";
import type { AwaySession } from "../features/room/autoAway";
import { writeRendererLog } from "../utils/logger";
import { useLocalInputRecovery } from "../features/audio/useLocalInputRecovery";
import { useListenOnlyRecovery } from "../features/audio/useListenOnlyRecovery";
import { useMicrophoneProcessingUpdate } from "../features/audio/useMicrophoneProcessingUpdate";
import { finishSavedRoomRecording } from "../features/recording/finishSavedRoomRecording";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  RecordingState,
  isStoredRoomId,
  RoomConnectionState,
  type AppSettings,
  type DailyRoomReport,
  type GameDetectionSnapshot,
  type MemberActivity,
  type SceneZoneId,
} from "@private-voice/shared";
import { RoomChatPanel } from "../components/chat/RoomChatPanel";
import { TopStatusBar } from "../components/layout/TopStatusBar";
import { RoomSwitchDialog } from "../components/room/RoomSwitchDialog";
import {
  registerRoomRecordingFinalizer,
  type RoomRecordingDisposition,
} from "../features/recording/roomRecordingOwnership";
import { RoomDock } from "../components/room/RoomDock";
import { RoomAskDialog } from "../components/room/RoomAskDialog";
import { CollectionDialog, ScreenSourcePicker } from "../components/room/RoomOverlays";
import { useScreenSourcePicker } from "../features/screen-share/useScreenSourcePicker";
import { ScreenSharePanelContainer } from "../components/room/ScreenSharePanelContainer";
import { TeamIsland } from "../components/room/TeamIsland";
import { RecordingStopDialog } from "../components/status/RecordingStopDialog";
import { DailyRoomReportModal } from "../components/status/DailyRoomReportModal";
import { PhoneMicDialog } from "../components/audio/PhoneMicDialog";
import { PHONE_MIC_DEVICE_ID, phoneMicSource } from "../features/audio/phoneMicSource";
import { playUiSound } from "../features/audio/uiSound";
import { muteQuickMessagePlayback } from "../features/audio/quickMessageAudio";
import { getRemoteAudioMixer } from "../features/audio/RemoteAudioMixer";
import { summarizeConnectionHealth } from "../features/network/networkDiagnostics";
import type {
  ScreenShareQuality,
  ScreenShareTransitionOrigin,
} from "../features/screen-share/types";
import { useScreenShare } from "../features/screen-share/useScreenShare";
import { useScreenShareAudience } from "../features/screen-share/useScreenShareAudience";
import {
  decideAutoAway,
  IDLE_POLL_INTERVAL_MS,
  shouldMuteAfterAwayReturn,
} from "../features/room/autoAway";
import { useRoomActivityDetection } from "../features/room/useRoomActivityDetection";
import { useRoomLifecycleEffects } from "../features/room/useRoomLifecycleEffects";
import { isSeatZone } from "../features/voice-scene/sceneZones";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { useMicTest } from "../hooks/useMicTest";
import { useActiveQuickMessageMusic } from "../hooks/useQuickMessageMusicPresence";
import { useRoomPageSettings } from "../hooks/useRoomPageSettings";
import { useRecordingController } from "../hooks/useRecordingController";
import { useRoomCollection } from "../hooks/useRoomCollection";
import { useRoomState } from "../hooks/useRoomState";
import { useTemporaryRoomState } from "../hooks/useTemporaryRoomState";
import { useTrayRoomCommands } from "../hooks/useTrayBackground";
import { useAppStore } from "../store/appStore";
import { useAudioStore } from "../store/audioStore";
import { useRecordingStore } from "../store/recordingStore";
import { getLatestConnectionHealthTelemetry, useRoomStore } from "../store/roomStore";
import { useSettingsStore } from "../store/settingsStore";
import { useDailyRoomReportStore } from "../store/dailyRoomReportStore";
import { useAssistantBotState } from "../features/ai/useAssistantBotState";
import { toUserFacingError } from "../utils/userFacingError";
import { screenShareErrorMessage } from "../features/screen-share/screenShareErrorMessage";
import roomEnvironmentUrl from "../assets/scenes/shanghao-room/environment-v3-extended.png";
import {
  KNOCK_COOLDOWN_MS,
  readGreetingTarget,
  readTossTarget,
} from "../features/voice-scene/roomGestures";
export const RoomPage = () => {
  const [roomPickerOpen, setRoomPickerOpen] = useState(false);
  const [screenShareWatchRequest, setScreenShareWatchRequest] = useState<{ peerId: string }>();
  const pendingInvite = useAppStore((state) => state.pendingRoomInvite);
  const switchAfterRecordingRef = useRef<string | undefined>(undefined);
  const {
    chronicle,
    room,
    leaveRoom,
    switchChannel,
    sendChatMessage,
    recallChatMessage,
    sendKnock,
    sendSceneReaction,
    sendQuickMessage,
    sendConfiguredQuickMessage,
    stopSharedQuickMessageMusic,
    replaceInputDevice,
    setMicrophoneSendVolume,
    localStream,
    copyInviteLink,
    moveLocalMember,
    setMemberVolume,
    startScreenShare,
    stopScreenShare,
    setApplicationAudioTrack,
    setScreenShareViewingActive,
    addRoomCollectionItem,
    removeRoomCollectionItem,
    requestRoomGameLibrary,
  } = useRoomState();
  useRoomLifecycleEffects(pendingInvite, setRoomPickerOpen, leaveRoom);
  useTemporaryRoomState(leaveRoom);
  useTrayRoomCommands(leaveRoom, () => setRoomPickerOpen(true));
  const pushToast = useAppStore((state) => state.pushToast);
  const navigate = useAppStore((state) => state.navigate);
  const setSettingsReturnTo = useAppStore((state) => state.setSettingsReturnTo);
  const setVoiceMemoryOpenTarget = useAppStore((state) => state.setVoiceMemoryOpenTarget);
  const roomAction = useAppStore((state) => state.roomAction);
  const {
    localStream: localScreenShareStream,
    status: screenShareStatus,
    requestedQuality: screenShareQuality,
    transitionOrigin: screenShareTransitionOrigin,
    detachedItemId: detachedViewerId,
    openSourcePicker: prepareScreenSourcePicker,
    cancelSourcePicker,
    startShare: startManagedScreenShare,
    stopShare: stopManagedScreenShare,
    shutdown: shutdownScreenShare,
    openDetachedViewer,
    syncDetachedItem,
  } = useScreenShare({
    startPublishing: startScreenShare,
    stopPublishing: stopScreenShare,
    onSourceEnded: () => {
      playUiSound("popup-open");
      pushToast({
        tone: "neutral",
        title: "屏幕分享已停止",
        description: "共享来源已经关闭。",
      });
    },
  });
  const {
    isAiAutoOrganizeEnabled,
    isAutoRecordOnJoinEnabled,
    isNoiseSuppressionEnabled,
    preferredInputDeviceId,
    recordingSaveDirectory,
    roomDockSettings,
  } = useRoomPageSettings();
  const saveSettings = useSettingsStore((state) => state.saveSettings);
  const relayServerUrl = useSettingsStore((state) => state.settings?.relayServerUrl);
  const [isPhoneMicDialogOpen, setIsPhoneMicDialogOpen] = useState(false);
  const [phoneMicSelected, setPhoneMicSelected] = useState(false);
  const { applyProcessingPatch, isProcessingBusy } = useMicrophoneProcessingUpdate(() =>
    replaceInputDevice(phoneMicSelected ? PHONE_MIC_DEVICE_ID : preferredInputDeviceId, {
      reuseCapture: true,
    }),
  );
  useLocalInputRecovery(localStream, replaceInputDevice, !phoneMicSelected);
  const knockMessageCount = useRoomStore(
    (state) => state.chatMessages.filter((message) => message.id.startsWith("knock-")).length,
  );
  const activeQuickMusic = useActiveQuickMessageMusic();
  const remoteScreenSharing = useRoomStore((state) => state.remoteScreenSharing);
  const connectionQualityLevel = useRoomStore(
    (state) => summarizeConnectionHealth(state.connectionHealth).level,
  );
  const sceneReactions = useRoomStore((state) => state.sceneReactions);
  const inputDevices = useAudioStore((state) => state.inputDevices);
  const outputDevices = useAudioStore((state) => state.outputDevices);
  const isMuted = useAudioStore((state) => state.isMuted);
  const isDeafened = useAudioStore((state) => state.isDeafened);
  const { toggleMicrophone: handleToggleMicrophone, notice: microphoneRecoveryNotice } =
    useListenOnlyRecovery(
      replaceInputDevice,
      phoneMicSelected ? PHONE_MIC_DEVICE_ID : preferredInputDeviceId,
    );
  const toggleDeafen = useAudioStore((state) => state.toggleDeafen);
  const setMuted = useAudioStore((state) => state.setMuted);
  const recordingStatus = useRecordingStore((state) => state.status);
  const recordingMarkers = useRecordingStore((state) => state.markers);
  const addRecordingMarker = useRecordingStore((state) => state.addMarker);
  const clearRecordingMarkers = useRecordingStore((state) => state.clearMarkers);
  const resetRecordingStatus = useRecordingStore((state) => state.resetStatus);
  const { capability, startRecording, stopRecording, discardRecording, recordingSource } =
    useRecordingController();
  const micTest = useMicTest({
    inputDeviceId: roomDockSettings?.preferredInputDeviceId,
    outputDeviceId: roomDockSettings?.preferredOutputDeviceId,
    echoCancellation: roomDockSettings?.isEchoCancellationEnabled,
    noiseSuppression: roomDockSettings?.isNoiseSuppressionEnabled,
    autoGainControl: roomDockSettings?.isAutoGainControlEnabled,
    voiceEnhancement: roomDockSettings?.isVoiceEnhancementEnabled,
    equalizerGains: roomDockSettings?.micEqualizerGains,
    lowCutFrequency: roomDockSettings?.lowCutFrequency,
  });
  const pageRef = useRef<HTMLDivElement>(null);
  const {
    pendingIncludeSystemAudio,
    setPendingIncludeSystemAudio,
    isScreenSourcePickerOpen,
    screenSourcePickerSources,
    screenSourcePickerStatus,
    closeScreenSourcePicker,
    openScreenSourcePicker,
  } = useScreenSourcePicker(prepareScreenSourcePicker, cancelSourcePicker);
  const [isOverlayOpen, setIsOverlayOpen] = useState(false);
  const [isNoiseSuppressionSwitching, setIsNoiseSuppressionSwitching] = useState(false);
  const [isAutoGainSwitching, setIsAutoGainSwitching] = useState(false);
  const [isRoomAskOpen, setIsRoomAskOpen] = useState(false);
  const isRoomObscured = useAppStore((state) => state.currentPage !== "room");
  useEffect(() => {
    if (isRoomObscured) setIsRoomAskOpen(false);
  }, [isRoomObscured]);
  const assistantBot = useAssistantBotState(room.roomId, setIsRoomAskOpen);
  const [localKnockPulse, setLocalKnockPulse] = useState(0);
  const [recordingMarkerPulse, setRecordingMarkerPulse] = useState(0);
  const [isLeaving, setIsLeaving] = useState(false);
  const [recordingStopIntent, setRecordingStopIntent] = useState<"stop" | "leave" | "switch">();
  const [isFinalizingRecording, setIsFinalizingRecording] = useState(false);
  const [isChoosingRecordingDirectory, setIsChoosingRecordingDirectory] = useState(false);
  const [isSwitchingChannelLocally, setIsSwitchingChannelLocally] = useState(false);
  const lastSeatZoneRef = useRef<SceneZoneId>("gameDesk1");
  const awaySessionRef = useRef<AwaySession | undefined>(undefined);
  const lastKnockAt = useRef(0);
  const detectedGameRef = useRef<string | undefined>(undefined);
  const detectedGameIconRef = useRef<string | undefined>(undefined);
  const detectedMusicRef = useRef<GameDetectionSnapshot["musicActivity"] | undefined>(undefined);
  const hasDetectionSnapshotRef = useRef(false);
  const moveLocalMemberRef = useRef(moveLocalMember);
  const channelSwitchInFlightRef = useRef(false);
  const recordingSpeakingTimelineRef = useRecordingSpeakingTimeline();
  moveLocalMemberRef.current = moveLocalMember;
  const reduceMotion = usePrefersReducedMotion();
  const isScreenShareStarting =
    screenShareStatus === "enumerating" ||
    screenShareStatus === "starting" ||
    screenShareStatus === "stopping";
  const canSend =
    room.connectionState === RoomConnectionState.Connected ||
    room.connectionState === RoomConnectionState.WaitingPeer ||
    room.connectionState === RoomConnectionState.WaitingSnapshot;
  const dictationDeviceId = phoneMicSelected ? PHONE_MIC_DEVICE_ID : preferredInputDeviceId;
  const dictationMicrophone = useMemo(
    () => ({ roomStream: localStream, muted: isMuted || isDeafened, deviceId: dictationDeviceId }),
    [dictationDeviceId, isDeafened, isMuted, localStream],
  );

  const openQuickMessageSettings = () => {
    window.sessionStorage.setItem("shanghao.settings-section", "quickMessages");
    setSettingsReturnTo("room");
    navigate("settings");
  };
  const localMember = room.members.find((member) => member.isLocal);
  const isSceneVisible = useVisualVisibility();
  useAvailabilityArtWarmup(localMember, isSceneVisible && !isRoomObscured);
  const availabilityPresentation = useSceneAvailability(
    room.members,
    true,
    isSceneVisible && !isRoomObscured,
  );
  const displayedLocal =
    localMember && (availabilityPresentation.get(localMember.id) ?? localMember);
  const {
    viewerNames: localScreenShareViewerNames,
    autoStopRemainingSeconds: screenShareAutoStopSeconds,
  } = useScreenShareAudience({
    members: room.members,
    localStream: localScreenShareStream,
    detachedViewerId,
    setViewingActive: setScreenShareViewingActive,
    stopShare: stopManagedScreenShare,
  });
  const roomCollection = useRoomCollection({
    roomId: room.roomId,
    localMemberId: localMember?.id,
    localProfileId: localMember?.profileId,
    addItem: addRoomCollectionItem,
  });
  const roomReports = useDailyRoomReportStore((state) => state.reports[room.roomId]);
  const [openMemory, setOpenMemory] = useState<DailyRoomReport>();
  const [gameLibraryRoomId, setGameLibraryRoomId] = useState<string>();
  const closeMemory = useCallback(() => {
    setOpenMemory(undefined);
    setGameLibraryRoomId(undefined);
  }, []);
  useEffect(closeMemory, [room.roomId, closeMemory]);
  const canUseRoomGestures =
    room.connectionState === RoomConnectionState.Connected ||
    room.connectionState === RoomConnectionState.WaitingPeer;
  const localMemberId = localMember?.id;
  const localSceneZone = localMember?.sceneZone;
  const localActivity = localMember?.activity;
  const localMusicActivityKey = localMember?.musicActivity
    ? [
        localMember.musicActivity.provider,
        localMember.musicActivity.providerName,
        localMember.musicActivity.trackTitle,
        localMember.musicActivity.artist ?? "",
      ].join("|")
    : "";
  const localGameIconKey = localMember?.gameIconDataUrl ?? "";
  const claimKnock = useCallback(() => {
    const now = Date.now();
    const remaining = KNOCK_COOLDOWN_MS - (now - lastKnockAt.current);
    if (remaining > 0) {
      pushToast({
        tone: "neutral",
        title: "刚刚已经敲过啦",
        dedupeKey: "knock-cooldown",
        description: `${Math.ceil(remaining / 1000)} 秒后可以再敲一次。`,
      });
      return false;
    }
    lastKnockAt.current = now;
    return true;
  }, [pushToast]);
  const handleSceneReaction = useCallback(
    (targetPeerId: string, emoji: Parameters<typeof sendSceneReaction>[1]) => {
      if (!canUseRoomGestures || (readTossTarget(targetPeerId) && !claimKnock())) return false;
      void sendSceneReaction(targetPeerId, emoji).catch(() => {
        if (readGreetingTarget(targetPeerId))
          pushToast({
            tone: "warning",
            title: "打招呼发送失败",
            description: "请等房间连接恢复后再试。",
            dedupeKey: "greeting-send-failed",
          });
      });
    },
    [canUseRoomGestures, claimKnock, pushToast, sendSceneReaction],
  );
  const handleMemberVolumeChange = useCallback(
    (memberId: string, volume: number) => setMemberVolume(memberId, volume),
    [setMemberVolume],
  );
  const finishSavedRecording = async (
    result: { filePath: string; recordingId?: string; hadMultipleParticipants?: boolean },
    markers = recordingMarkers,
  ) => {
    const speakingTimeline = recordingSpeakingTimelineRef.current;
    await finishSavedRoomRecording({
      result,
      markers,
      roomId: room.roomId,
      roomName: room.roomName,
      speakingTimeline,
      hadMultipleParticipants: result.hadMultipleParticipants,
      autoOrganize: isAiAutoOrganizeEnabled,
      api: window.desktopApi,
      toast: pushToast,
    });
    if (recordingSpeakingTimelineRef.current === speakingTimeline)
      recordingSpeakingTimelineRef.current = [];
  };
  const finishOwnedRecordingRef = useRef<(disposition: RoomRecordingDisposition) => Promise<void>>(
    async () => {},
  );
  finishOwnedRecordingRef.current = async (disposition) => {
    const status = useRecordingStore.getState().status;
    if (
      ![RecordingState.Recording, RecordingState.Stopping, RecordingState.Saving].includes(
        status.state,
      )
    )
      return;
    if (disposition === "discard" && status.state === RecordingState.Recording) {
      await discardRecording();
    } else {
      const markers = useRecordingStore.getState().markers;
      const result = await stopRecording();
      await finishSavedRecording(result, markers);
    }
    clearRecordingMarkers();
    resetRecordingStatus();
  };
  useEffect(
    () =>
      registerRoomRecordingFinalizer((disposition) => finishOwnedRecordingRef.current(disposition)),
    [room.roomId],
  );
  const screenSharingPeerIds = useMemo(
    () =>
      [
        ...(localScreenShareStream && localMember ? [localMember.id] : []),
        ...Object.keys(remoteScreenSharing),
      ].filter((peerId, index, peers) => peers.indexOf(peerId) === index),
    [localMember, localScreenShareStream, remoteScreenSharing],
  );
  const runtimePressureRef = useRef({
    connectionState: room.connectionState,
    recordingActive: recordingStatus.state === RecordingState.Recording,
    screenSharing: Boolean(localScreenShareStream || screenSharingPeerIds.length),
  });
  runtimePressureRef.current = {
    connectionState: room.connectionState,
    recordingActive: recordingStatus.state === RecordingState.Recording,
    screenSharing: Boolean(localScreenShareStream || screenSharingPeerIds.length),
  };

  useEffect(() => {
    const publishPressure = () => {
      const pressure = runtimePressureRef.current;
      const telemetry =
        getLatestConnectionHealthTelemetry() ?? useRoomStore.getState().connectionHealth;
      const memory = (
        performance as Performance & {
          memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
        }
      ).memory;
      void window.desktopApi.ai?.updateRuntimePressure?.({
        inVoiceRoom: pressure.connectionState === RoomConnectionState.Connected,
        recordingActive: pressure.recordingActive,
        screenSharing: pressure.screenSharing,
        peerRecovering: telemetry.reconnectAttempt > 0,
        latencyMs: telemetry.latencyMs,
        packetLossPercent: telemetry.packetLossPercent,
        rendererMemoryPressure: Boolean(
          memory && memory.usedJSHeapSize / Math.max(1, memory.jsHeapSizeLimit) > 0.82,
        ),
        updatedAt: Date.now(),
      });
    };
    publishPressure();
    if (room.connectionState !== RoomConnectionState.Connected) return;
    const interval = window.setInterval(publishPressure, 3_000);
    return () => window.clearInterval(interval);
  }, [room.connectionState, recordingStatus.state]);

  useEffect(() => {
    const overlayState = {
      members: room.members,
      isMuted,
      isDeafened,
      connectionState: room.connectionState,
      isRecording: recordingStatus.state === RecordingState.Recording,
      isScreenSharing: Boolean(localScreenShareStream),
      hasSystemAudio: Boolean(
        localScreenShareStream?.getAudioTracks().some((track) => track.readyState === "live"),
      ),
      activeQuickMusic,
    };
    void window.desktopApi.overlay.update(overlayState);
  }, [
    isDeafened,
    isMuted,
    localScreenShareStream,
    recordingStatus.state,
    room.connectionState,
    room.members,
    activeQuickMusic,
  ]);

  const automaticRecording = useAutomaticRoomRecording({
    roomId: room.roomId,
    members: room.members,
    connectionState: room.connectionState,
    canSend,
    localStream,
    isAutoRecordOnJoinEnabled,
    state: recordingStatus.state,
    encoderState: capability.encoderState,
    source: recordingSource,
    startRecording,
    clearRecordingMarkers,
    finish: () => finishOwnedRecordingRef.current("save"),
  });

  useEffect(() => {
    void window.desktopApi.overlay.show().then(setIsOverlayOpen);
  }, []);

  useEffect(
    () =>
      window.desktopApi.shortcuts.onRecordingMarkerTriggered(() => {
        if (useRecordingStore.getState().status.state !== RecordingState.Recording) {
          return;
        }
        const startedAt = useRecordingStore.getState().status.startedAt ?? Date.now();
        addRecordingMarker({
          id: crypto.randomUUID(),
          offsetMs: Math.max(0, Date.now() - startedAt),
          createdAt: new Date().toISOString(),
        });
        setRecordingMarkerPulse((current) => current + 1);
        playUiSound("record-marker");
        pushToast({
          tone: "neutral",
          title: "已标记精彩时刻",
          description: "停止录音后会在录音旁保存时间点。",
        });
      }),
    [addRecordingMarker, pushToast],
  );

  useEffect(() => {
    if (localSceneZone && isSeatZone(localSceneZone)) {
      lastSeatZoneRef.current = localSceneZone;
    }
  }, [localSceneZone]);

  useEffect(() => {
    let disposed = false;
    const checkIdleState = async () => {
      const idleSeconds = await window.desktopApi.app.getSystemIdleSeconds().catch(() => undefined);
      if (disposed || idleSeconds === undefined) return;
      const currentLocalMember = useRoomStore
        .getState()
        .room.members.find((member) => member.isLocal);
      if (!currentLocalMember || currentLocalMember.availabilityStatus) return;
      const currentConnectionState = useRoomStore.getState().room.connectionState;
      const isConnectionValid =
        currentConnectionState === RoomConnectionState.Connected ||
        currentConnectionState === RoomConnectionState.WaitingPeer ||
        currentConnectionState === RoomConnectionState.WaitingSnapshot;

      const decision = decideAutoAway({
        idleSeconds,
        isInAwayZone:
          awaySessionRef.current?.method === "auto" ||
          currentLocalMember.sceneZone === "restroomZone",
        awayMethod: awaySessionRef.current?.method,
        isConnectionValid,
      });

      if (decision === "auto_away") {
        const currentZone = currentLocalMember.sceneZone ?? lastSeatZoneRef.current;
        const seat = isSeatZone(currentZone) ? currentZone : lastSeatZoneRef.current;
        awaySessionRef.current = {
          method: "auto",
          wasMuted: useAudioStore.getState().isMuted,
          seat,
          activity: currentLocalMember.activity ?? "idle",
          gameName: currentLocalMember.gameName,
          gameIconDataUrl: currentLocalMember.gameIconDataUrl,
          musicActivity: currentLocalMember.musicActivity,
          enteredAt: new Date().toISOString(),
        };
        setMuted(true);
        moveLocalMemberRef.current(
          seat,
          "restroom",
          currentLocalMember.gameName,
          currentLocalMember.musicActivity,
          currentLocalMember.gameIconDataUrl,
        );
        void window.desktopApi.app.writeLog({
          category: "app",
          level: "info",
          message: "auto_away",
          context: { idleSeconds, seat, gameName: currentLocalMember.gameName },
        });
        pushToast({
          tone: "neutral",
          title: "30 分钟没有操作，已切到离开。",
          description: "重新操作电脑后会自动恢复。",
        });
        return;
      }

      const awaySession = awaySessionRef.current;
      if (decision === "auto_return" && awaySession?.method === "auto") {
        awaySessionRef.current = undefined;
        const shouldRemainMuted = shouldMuteAfterAwayReturn({
          isDeafened: useAudioStore.getState().isDeafened,
          wasMuted: awaySession.wasMuted,
        });
        setMuted(shouldRemainMuted);
        moveLocalMemberRef.current(
          awaySession.seat,
          awaySession.gameName ? "gaming" : awaySession.activity,
          awaySession.gameName,
          awaySession.musicActivity,
          awaySession.gameIconDataUrl,
        );
        void window.desktopApi.app.writeLog({
          category: "app",
          level: "info",
          message: "auto_return",
          context: { seat: awaySession.seat, awaySince: awaySession.enteredAt },
        });
        pushToast({
          tone: "success",
          title: "欢迎回来。",
          description: shouldRemainMuted ? "麦克风保持静音。" : "已恢复离开前的麦克风状态。",
        });
      }
    };

    void checkIdleState();
    const timer = window.setInterval(() => void checkIdleState(), IDLE_POLL_INTERVAL_MS);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [pushToast, setMuted]);

  useRoomActivityDetection({
    hasSnapshot: hasDetectionSnapshotRef,
    gameName: detectedGameRef,
    gameIcon: detectedGameIconRef,
    music: detectedMusicRef,
    moveLocalMember: moveLocalMemberRef,
  });

  useEffect(() => {
    if (!hasDetectionSnapshotRef.current || !localMemberId) return;

    const detectedMusicActivityKey = JSON.stringify(detectedMusicRef.current ?? null);
    const detectedGameIconKey = detectedGameIconRef.current ?? "";
    if (
      detectedMusicActivityKey === localMusicActivityKey &&
      detectedGameIconKey === localGameIconKey
    )
      return;

    const sceneZone = localSceneZone ?? "gameDesk1";
    moveLocalMemberRef.current(
      sceneZone,
      sceneZone === "restroomZone"
        ? "restroom"
        : detectedGameRef.current
          ? "gaming"
          : (localActivity ?? "idle"),
      detectedGameRef.current,
      detectedMusicRef.current,
      detectedGameIconRef.current,
    );
  }, [localGameIconKey, localActivity, localMemberId, localSceneZone, localMusicActivityKey]);

  const knock = async () => {
    if (!claimKnock()) return;
    setLocalKnockPulse((current) => current + 1);
    await sendKnock();
  };

  const toggleRecording = async () => {
    try {
      if (recordingStatus.state === RecordingState.Recording) {
        setRecordingStopIntent("stop");
        playUiSound("popup-open");
        return;
      }

      clearRecordingMarkers();
      const status = startRecording();
      if (status.state !== RecordingState.Recording) {
        throw new Error(status.message || "recording_start_failed");
      }
      automaticRecording.suppress();
      playUiSound("record-start");
    } catch {
      pushToast({ tone: "danger", title: "录音失败", description: "请稍后再试。" });
    }
  };

  const performLeave = async (recordingDisposition?: RoomRecordingDisposition) => {
    if (isLeaving) return;
    setIsLeaving(true);
    const leaving = leaveRoom(recordingDisposition);
    closeScreenSourcePicker();

    void Promise.allSettled([shutdownScreenShare(), window.desktopApi.overlay.close()]).then(
      (cleanupResults) => {
        const cleanupErrors = cleanupResults
          .filter((result): result is PromiseRejectedResult => result.status === "rejected")
          .map((result) =>
            result.reason instanceof Error ? result.reason.message : String(result.reason),
          );
        if (cleanupErrors.length) {
          void window.desktopApi.app
            .writeLog({
              category: "app",
              level: "warn",
              message: "room_leave_background_cleanup_failed",
              context: { errors: cleanupErrors },
            })
            .catch(() => undefined);
        }
      },
    );

    try {
      await leaving;
    } catch (error) {
      setIsLeaving(false);
      pushToast({
        tone: "danger",
        title: "暂时无法退出",
        description: "房间连接还没有完全断开，请再试一次。",
      });
      void window.desktopApi.app
        .writeLog({
          category: "app",
          level: "error",
          message: "room_leave_failed",
          context: { error: error instanceof Error ? error.message : String(error) },
        })
        .catch(() => undefined);
    }
  };

  const leave = async () => {
    if (isLeaving) return;
    if (recordingStatus.state === RecordingState.Recording && recordingSource !== "automatic") {
      setRecordingStopIntent("leave");
      playUiSound("popup-open");
      return;
    }
    await performLeave();
  };

  const finalizeRecording = async (shouldSave: boolean) => {
    if (!recordingStopIntent || isFinalizingRecording) return;
    const intent = recordingStopIntent;
    if (intent === "leave") {
      setRecordingStopIntent(undefined);
      await performLeave(shouldSave ? "save" : "discard");
      return;
    }
    if (intent === "stop") {
      automaticRecording.suppress();
    }
    setIsFinalizingRecording(true);
    try {
      if (shouldSave) {
        const result = await stopRecording();
        await finishSavedRecording(result, recordingMarkers);
        resetRecordingStatus();
      } else {
        await discardRecording();
      }
      clearRecordingMarkers();
      setRecordingStopIntent(undefined);
      playUiSound("record-stop");
      if (intent === "switch" && switchAfterRecordingRef.current) {
        const target = switchAfterRecordingRef.current;
        switchAfterRecordingRef.current = undefined;
        await handleSwitchChannel(target);
      }
    } catch (error) {
      pushToast({
        tone: "danger",
        ...toUserFacingError(error, "recording"),
      });
    } finally {
      setIsFinalizingRecording(false);
    }
  };

  const changeRecordingDirectory = async () => {
    if (isChoosingRecordingDirectory || isFinalizingRecording) return;
    setIsChoosingRecordingDirectory(true);
    try {
      const directory = await window.desktopApi.recording.chooseDirectory();
      if (!directory) return;
      await saveSettings({ recordingSaveDirectory: directory });
    } catch (error) {
      pushToast({
        tone: "danger",
        ...toUserFacingError(error, "recording"),
      });
    } finally {
      setIsChoosingRecordingDirectory(false);
    }
  };

  const startSharingScreen = async (
    sourceId: string,
    quality: ScreenShareQuality,
    transitionOrigin: ScreenShareTransitionOrigin,
  ) => {
    try {
      closeScreenSourcePicker(false);
      await new Promise<void>((resolve) => {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
      });
      const stream = await startManagedScreenShare({
        sourceId,
        includeSystemAudio: pendingIncludeSystemAudio,
        quality,
        transitionOrigin,
      });
      playUiSound("screen-share-start");
      pushToast({
        tone: "success",
        title: "屏幕分享已开启",
        description: stream.getAudioTracks().length
          ? "好友现在可以看到画面并听到系统声音。"
          : "好友现在可以看到画面；本次未捕获到系统声音。",
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        pushToast({
          tone: "neutral",
          title: "已取消屏幕分享",
          description: "没有选择要分享的窗口。",
        });
        return;
      }

      pushToast({
        tone: "danger",
        title: "屏幕分享失败",
        description: screenShareErrorMessage(error),
      });
    }
  };

  const handleSwitchChannel = async (channelId: string) => {
    const currentChannelId = room.roomId;
    if (channelSwitchInFlightRef.current || currentChannelId === channelId) return;

    if (recordingStatus.state === RecordingState.Recording && recordingSource !== "automatic") {
      switchAfterRecordingRef.current = channelId;
      setRoomPickerOpen(false);
      setRecordingStopIntent("switch");
      return;
    }

    channelSwitchInFlightRef.current = true;
    setIsSwitchingChannelLocally(true);
    closeScreenSourcePicker();
    try {
      await shutdownScreenShare().catch((error: unknown) => {
        void window.desktopApi.app
          .writeLog({
            category: "webrtc",
            level: "warn",
            message: "channel_switch_screen_share_cleanup_failed",
            context: { error: error instanceof Error ? error.message : String(error) },
          })
          .catch(() => undefined);
      });
      await switchChannel(channelId);
      setRoomPickerOpen(false);
    } catch (error) {
      pushToast({
        tone: "danger",
        title: "暂时无法切换房间",
        description: "当前连接还在收尾，请稍后再试。",
      });
      void window.desktopApi.app
        .writeLog({
          category: "signaling",
          level: "error",
          message: "channel_switch_failed",
          context: {
            channelId,
            error: error instanceof Error ? error.message : String(error),
          },
        })
        .catch(() => undefined);
    } finally {
      channelSwitchInFlightRef.current = false;
      setIsSwitchingChannelLocally(false);
    }
  };

  const stopSharingScreen = async () => {
    await stopManagedScreenShare("user");
    playUiSound("screen-share-stop");
  };

  const switchInputDevice = async (preferredInputDeviceId?: string) => {
    if (preferredInputDeviceId === PHONE_MIC_DEVICE_ID) {
      setIsPhoneMicDialogOpen(true);
      return;
    }
    if (await replaceInputDevice(preferredInputDeviceId)) {
      await saveSettings({ preferredInputDeviceId });
      setPhoneMicSelected(false);
      await phoneMicSource.stop();
      playUiSound("device-switch");
    }
  };

  const toggleNoiseSuppression = async () => {
    if (isNoiseSuppressionEnabled === undefined || isProcessingBusy()) return;
    const nextNoiseSuppressionEnabled = !isNoiseSuppressionEnabled;
    setIsNoiseSuppressionSwitching(true);
    try {
      if (!(await applyProcessingPatch({ isNoiseSuppressionEnabled: nextNoiseSuppressionEnabled })))
        return;
      playUiSound("button-click");
      await window.desktopApi.app.writeLog({
        category: "audio",
        level: "info",
        message: "deepfilter_user_toggle",
        context: { enabled: nextNoiseSuppressionEnabled },
      });
    } catch (error) {
      pushToast({
        tone: "danger",
        title: "降噪切换失败",
        description: "麦克风仍保持可用，请稍后重试。",
      });
      await window.desktopApi.app.writeLog({
        category: "audio",
        level: "error",
        message: "deepfilter_user_toggle_failed",
        context: { error: error instanceof Error ? error.message : String(error) },
      });
    } finally {
      setIsNoiseSuppressionSwitching(false);
    }
  };

  const updateMicrophoneProcessing = async (
    patch: Partial<Pick<AppSettings, "isEchoCancellationEnabled" | "isVoiceEnhancementEnabled">>,
  ) => {
    if (isNoiseSuppressionEnabled === undefined || isProcessingBusy()) return;
    setIsNoiseSuppressionSwitching(true);
    try {
      if (!(await applyProcessingPatch(patch))) return;
      playUiSound("button-click");
    } catch (error) {
      pushToast({
        tone: "danger",
        title: "麦克风设置切换失败",
        description: "麦克风仍保持可用，请稍后重试。",
      });
      await window.desktopApi.app.writeLog({
        category: "audio",
        level: "error",
        message: "microphone_processing_user_toggle_failed",
        context: { error: error instanceof Error ? error.message : String(error) },
      });
    } finally {
      setIsNoiseSuppressionSwitching(false);
    }
  };

  const toggleAutoGain = async (isAutoGainControlEnabled: boolean) => {
    if (isProcessingBusy()) return;
    setIsAutoGainSwitching(true);
    try {
      if (!(await applyProcessingPatch({ isAutoGainControlEnabled }))) return;
      playUiSound("button-click");
    } catch (error) {
      pushToast({
        tone: "danger",
        title: "自动增益切换失败",
        description: "麦克风仍保持可用，请稍后重试。",
      });
      await window.desktopApi.app.writeLog({
        category: "audio",
        level: "error",
        message: "auto_gain_user_toggle_failed",
        context: { error: error instanceof Error ? error.message : String(error) },
      });
    } finally {
      setIsAutoGainSwitching(false);
    }
  };

  const switchOutputDevice = async (preferredOutputDeviceId?: string) => {
    try {
      await getRemoteAudioMixer().setOutputDevice(preferredOutputDeviceId);
      await saveSettings({ preferredOutputDeviceId });
      playUiSound("device-switch");
    } catch (error) {
      pushToast({
        tone: "danger",
        title: "扬声器切换失败",
        description: "请确认设备仍然连接后重试。",
      });
      await window.desktopApi.app.writeLog({
        category: "audio",
        level: "error",
        message: "output_device_switch_failed",
        context: { error: error instanceof Error ? error.message : String(error) },
      });
    }
  };

  const clearAwaySceneOnAudioResume = () => {
    const member = useRoomStore.getState().room.members.find((entry) => entry.isLocal);
    if (!member || (member.sceneZone !== "restroomZone" && member.activity !== "restroom"))
      return false;
    const away = awaySessionRef.current;
    awaySessionRef.current = undefined;
    moveLocalMember(
      away?.seat ?? lastSeatZoneRef.current,
      member.gameName ? "gaming" : (away?.activity ?? "idle"),
      member.gameName,
      member.musicActivity,
      member.gameIconDataUrl,
    );
    return true;
  };

  const handleZoneSelect = (zone: SceneZoneId, activity: MemberActivity) => {
    if (isSeatZone(zone)) {
      lastSeatZoneRef.current = zone;
      const awaySession = awaySessionRef.current;
      const wasAway = Boolean(awaySession || localMember?.sceneZone === "restroomZone");
      awaySessionRef.current = undefined;
      if (wasAway) {
        setMuted(
          shouldMuteAfterAwayReturn({
            isDeafened: useAudioStore.getState().isDeafened,
            wasMuted: awaySession?.wasMuted,
          }),
        );
      }
      if (wasAway) {
        void writeRendererLog("app", "info", "manual_return", { seat: zone });
      }
    } else if (zone === "restroomZone") {
      awaySessionRef.current = {
        method: "manual",
        wasMuted: awaySessionRef.current?.wasMuted ?? useAudioStore.getState().isMuted,
        seat: lastSeatZoneRef.current,
        activity: localMember?.activity ?? "idle",
        gameName: localMember?.gameName,
        gameIconDataUrl: localMember?.gameIconDataUrl,
        musicActivity: localMember?.musicActivity,
        enteredAt: new Date().toISOString(),
      };
      setMuted(true);
      void writeRendererLog("app", "info", "manual_away", { seat: lastSeatZoneRef.current });
    }
    moveLocalMember(
      zone,
      activity,
      detectedGameRef.current,
      detectedMusicRef.current ?? localMember?.musicActivity,
      detectedGameIconRef.current ?? localMember?.gameIconDataUrl,
    );
  };

  return (
    <div
      ref={pageRef}
      className={`room-page relative flex h-full flex-col gap-2.5 overflow-hidden px-3.5 pb-3.5 pt-2 ${
        isDeafened ? "is-speaker-closed" : ""
      }`}
    >
      {microphoneRecoveryNotice}
      <div>
        <RoomSwitchDialog
          open={roomPickerOpen}
          currentRoom={room.privateRoom}
          busy={isSwitchingChannelLocally || roomAction === "joining"}
          onClose={() => setRoomPickerOpen(false)}
          onJoin={(target) => handleSwitchChannel(target.roomId)}
        />
        <TopStatusBar
          isSwitchingChannel={isSwitchingChannelLocally || roomAction === "joining"}
          isRecording={recordingStatus.state === RecordingState.Recording}
          recordingMarkerPulse={recordingMarkerPulse}
          onChooseRoom={() => setRoomPickerOpen(true)}
          onKnock={() => void knock()}
          onInvite={() => void copyInviteLink()}
        />
      </div>

      <main
        className="room-main-grid grid min-h-0 flex-1 gap-2.5 lg:grid-cols-[minmax(0,1.44fr)_minmax(280px,.56fr)]"
        style={{ "--room-wallpaper": `url(${roomEnvironmentUrl})` } as CSSProperties}
      >
        <section className="room-scene-column island-panel min-h-0 overflow-hidden">
          <TeamIsland
            members={room.members}
            availabilityPresentation={availabilityPresentation}
            chronicle={chronicle}
            onZoneSelect={handleZoneSelect}
            onReact={canUseRoomGestures ? handleSceneReaction : undefined}
            onVolumeChange={handleMemberVolumeChange}
            screenSharingPeerIds={screenSharingPeerIds}
            onWatchScreenShare={(peerId) => setScreenShareWatchRequest({ peerId })}
            networkQuality={connectionQualityLevel}
            reactions={sceneReactions}
            activeQuickMusic={activeQuickMusic}
            onMuteQuickMusic={(playback) => {
              if (playback.peerId === room.members.find((member) => member.isLocal)?.id) {
                void stopSharedQuickMessageMusic(playback);
                return;
              }
              muteQuickMessagePlayback(playback);
            }}
            collectionItems={roomCollection.items}
            isCollectionOpen={roomCollection.isOpen}
            isCollectionDragOver={roomCollection.isDragOver}
            hasUnreadCollectionItems={roomCollection.hasUnreadItems}
            onOpenCollection={roomCollection.open}
            onCollectionDragOverChange={roomCollection.setIsDragOver}
            onSaveDraggedCollection={(payload) => void roomCollection.saveDragged(payload)}
            pauseVisualMotion={roomCollection.isOpen}
            knockPulse={localKnockPulse + knockMessageCount}
            reduceMotion={reduceMotion}
          />
          <ScreenSharePanelContainer
            localStream={localScreenShareStream}
            localQuality={screenShareQuality}
            transitionOrigin={screenShareTransitionOrigin}
            watchRequest={screenShareWatchRequest}
            localViewerNames={localScreenShareViewerNames}
            autoStopRemainingSeconds={screenShareAutoStopSeconds}
            detachedItemId={detachedViewerId}
            onStopLocalShare={() => void stopSharingScreen()}
            onOpenDetached={async (item) => {
              try {
                await openDetachedViewer({
                  ...item,
                  title: `上号 · ${item.title}`,
                });
              } catch {
                pushToast({
                  tone: "danger",
                  title: "无法打开独立观看窗口",
                  description: "共享仍在继续，可以稍后重试。",
                });
              }
            }}
            syncDetachedItem={syncDetachedItem}
          />
        </section>
        <div className="room-chat-column min-h-0">
          <RoomChatPanel
            key={room.roomId}
            chronicle={chronicle}
            sendChatMessage={sendChatMessage}
            recallChatMessage={recallChatMessage}
            sendQuickMessage={sendQuickMessage}
            sendConfiguredQuickMessage={sendConfiguredQuickMessage}
            onOpenQuickMessageSettings={openQuickMessageSettings}
            onOpenRoomAi={() => setIsRoomAskOpen(true)}
            onCloseRoomAi={() => setIsRoomAskOpen(false)}
            isRoomAskOpen={isRoomAskOpen}
            roomAiPanel={
              <RoomAskDialog
                key={room.roomId}
                roomId={room.roomId}
                canSend={canSend}
                onSendToChat={(content, messageId) =>
                  sendChatMessage(content, undefined, messageId)
                }
                isOpen={isRoomAskOpen}
                inline
                reduceMotion={reduceMotion}
                microphone={dictationMicrophone}
                onClose={() => {
                  setIsRoomAskOpen(false);
                  assistantBot.transition("idle");
                }}
                onAssistantMoodChange={assistantBot.transition}
                onOpenResult={(target) => {
                  setIsRoomAskOpen(false);
                  setVoiceMemoryOpenTarget(target);
                  setSettingsReturnTo("room");
                  navigate("settings");
                }}
              />
            }
            assistantMood={assistantBot.mood}
            onAssistantMoodChange={assistantBot.transition}
            canSend={canSend}
            microphone={dictationMicrophone}
            reduceMotion={reduceMotion}
          />
        </div>
      </main>

      <ScreenSourcePicker
        isOpen={isScreenSourcePickerOpen}
        reduceMotion={reduceMotion}
        sources={screenSourcePickerSources}
        status={screenSourcePickerStatus}
        includeSystemAudio={pendingIncludeSystemAudio}
        onIncludeSystemAudioChange={setPendingIncludeSystemAudio}
        onSelect={(sourceId, quality, origin) => void startSharingScreen(sourceId, quality, origin)}
        onRetry={() => void openScreenSourcePicker()}
        onInvite={() => void copyInviteLink()}
        onClose={() => closeScreenSourcePicker()}
      />

      <CollectionDialog
        isOpen={roomCollection.isOpen}
        reduceMotion={reduceMotion}
        draft={roomCollection.draft}
        isSaving={roomCollection.isSaving}
        items={roomCollection.items}
        reports={roomReports}
        onOpenGameLibrary={
          isStoredRoomId(room.roomId) ? () => setGameLibraryRoomId(room.roomId) : undefined
        }
        gameLibrary={
          gameLibraryRoomId === room.roomId
            ? {
                roomName: room.roomName,
                loadGames: requestRoomGameLibrary,
                onBack: () => setGameLibraryRoomId(undefined),
              }
            : undefined
        }
        onOpenReport={(report) => {
          roomCollection.setIsOpen(false);
          setOpenMemory(report);
        }}
        onDraftChange={roomCollection.setDraft}
        onSave={() => void roomCollection.saveDraft()}
        onOpenItem={(content) => void roomCollection.openItem(content)}
        onCopyItem={(content, kind) => void roomCollection.copyItem(content, kind)}
        onRemoveItem={(itemId) => void removeRoomCollectionItem(itemId)}
        onClose={() => roomCollection.setIsOpen(false)}
      />
      {openMemory?.roomId === room.roomId ? (
        <DailyRoomReportModal
          report={openMemory}
          roomName={room.roomName}
          title="房间回顾"
          onClose={closeMemory}
        />
      ) : null}

      <RecordingStopDialog
        isOpen={Boolean(recordingStopIntent)}
        leaving={recordingStopIntent === "leave"}
        isWorking={isFinalizingRecording}
        isChoosingDirectory={isChoosingRecordingDirectory}
        saveDirectory={recordingSaveDirectory ?? "文档 / 上号录音"}
        onChangeDirectory={() => void changeRecordingDirectory()}
        onContinue={() => setRecordingStopIntent(undefined)}
        onDiscard={() => void finalizeRecording(false)}
        onSave={() => void finalizeRecording(true)}
      />
      <PhoneMicDialog
        open={isPhoneMicDialogOpen}
        relayUrl={room?.signalingUrl || relayServerUrl}
        onClose={() => setIsPhoneMicDialogOpen(false)}
        onStream={() => {
          void replaceInputDevice(PHONE_MIC_DEVICE_ID).then((switched) => {
            if (switched) setPhoneMicSelected(true);
          });
        }}
        onDisconnect={() =>
          phoneMicSelected ? switchInputDevice(preferredInputDeviceId) : phoneMicSource.stop()
        }
      />

      <RemoteControlStatus />
      <RoomDock
        presenceControls={
          <MemberAvailabilityControls
            canSend={canSend}
            send={sendSceneReaction}
            clearAwayScene={clearAwaySceneOnAudioResume}
            displayedChoice={
              displayedLocal?.callModeActive ? "phone" : displayedLocal?.availabilityStatus
            }
          />
        }
        isAudioProcessingBusy={isProcessingBusy}
        onApplyAudioPresetInput={(id) =>
          isProcessingBusy()
            ? Promise.resolve(false)
            : replaceInputDevice(id, { reuseCapture: true })
        }
        onAudioPresetApplied={(id) => {
          setPhoneMicSelected(id === PHONE_MIC_DEVICE_ID);
          if (id !== PHONE_MIC_DEVICE_ID) void phoneMicSource.stop();
        }}
        onApplicationAudioTrack={setApplicationAudioTrack}
        settings={roomDockSettings}
        selectedInputDeviceId={phoneMicSelected ? PHONE_MIC_DEVICE_ID : preferredInputDeviceId}
        inputDevices={inputDevices}
        outputDevices={outputDevices}
        isMuted={isMuted}
        isDeafened={isDeafened}
        isNoiseSuppressionSwitching={isNoiseSuppressionSwitching || isAutoGainSwitching}
        microphoneTest={{
          phase: micTest.phase,
          level: micTest.level,
          isClipping: micTest.isClipping,
          remainingSeconds: micTest.remainingSeconds,
          error: micTest.error,
          onToggle: () => void micTest.toggle(),
          onPlaySystemCapture: () => void micTest.playSystemCapture(),
          onPlayProcessed: () => void micTest.playProcessed(),
        }}
        recordingState={recordingStatus.state}
        recordingSource={recordingSource}
        autoStopAt={automaticRecording.deadline}
        recordingEncoderState={capability.encoderState}
        localScreenShareActive={Boolean(localScreenShareStream)}
        isScreenShareStarting={isScreenShareStarting}
        isOverlayOpen={isOverlayOpen}
        isLeaving={isLeaving}
        onToggleMicrophone={handleToggleMicrophone}
        onToggleDeafen={toggleDeafen}
        onSwitchInputDevice={(deviceId) => void switchInputDevice(deviceId)}
        onMicrophoneVolumePreview={setMicrophoneSendVolume}
        onMicrophoneVolumeCommit={(microphoneSendVolume) =>
          void saveSettings({ microphoneSendVolume })
        }
        onNoiseSuppressionChange={() => void toggleNoiseSuppression()}
        onEchoCancellationChange={(isEchoCancellationEnabled) =>
          void updateMicrophoneProcessing({ isEchoCancellationEnabled })
        }
        onVoiceEnhancementChange={(isVoiceEnhancementEnabled) =>
          void updateMicrophoneProcessing({ isVoiceEnhancementEnabled })
        }
        onAutoGainChange={(isAutoGainControlEnabled) =>
          void toggleAutoGain(isAutoGainControlEnabled)
        }
        onPushToTalkEnabledChange={(isPushToTalkEnabled) => {
          void saveSettings({ isPushToTalkEnabled }).catch(() =>
            pushToast({
              tone: "danger",
              title: "按住说话设置未保存",
              description: "已保留原来的语音模式，请稍后重试。",
            }),
          );
        }}
        onPushToTalkShortcutChange={(pushToTalkShortcut) =>
          void saveSettings({ pushToTalkShortcut })
        }
        onResetMicrophoneVolume={() => {
          setMicrophoneSendVolume(1);
          void saveSettings({ microphoneSendVolume: 1 });
        }}
        onSwitchOutputDevice={(deviceId) => void switchOutputDevice(deviceId)}
        onSpeakerVolumePreview={(volume) => getRemoteAudioMixer().setMasterVolume(volume)}
        onSpeakerVolumeCommit={(speakerMasterVolume) => void saveSettings({ speakerMasterVolume })}
        onLoudnessBalanceChange={(isFriendLoudnessBalanceEnabled) => {
          getRemoteAudioMixer().setLoudnessBalanceEnabled(isFriendLoudnessBalanceEnabled);
          void saveSettings({ isFriendLoudnessBalanceEnabled });
        }}
        onTestSpeaker={() => void getRemoteAudioMixer().playTestTone()}
        onResetSpeakerVolume={() => {
          getRemoteAudioMixer().setMasterVolume(1);
          void saveSettings({ speakerMasterVolume: 1 });
        }}
        onToggleRecording={() => void toggleRecording()}
        onToggleScreenShare={() => {
          if (localScreenShareStream) {
            void stopSharingScreen();
            return;
          }
          void openScreenSourcePicker();
        }}
        onToggleOverlay={() => {
          playUiSound("popup-open");
          void window.desktopApi.overlay.toggle().then(setIsOverlayOpen);
        }}
        onLeave={() => void leave()}
      />
    </div>
  );
};
