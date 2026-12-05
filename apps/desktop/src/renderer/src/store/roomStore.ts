import { create } from "zustand";
import type { ReplayStateMessage } from "@private-voice/signaling";
import type { RoomChronicleViewState } from "../features/room/RoomChronicleClient";

import {
  DEFAULT_ROOM_NAME,
  MAX_ROOM_MEMBERS,
  MemberJoinState,
  MemberPresenceState,
  MemberSpeakingState,
  RoomConnectionState,
  RoomLifecycleState,
  type BuiltInAvatarId,
  type ChatMessage,
  type ConnectionHealth,
  type MemberActivity,
  type MusicActivity,
  type RoomEvent,
  type RoomCollectionItem,
  type RoomMember,
  type RoomQuickMessage,
  type RoomSummary,
  type SceneZoneId,
  type SceneReaction,
} from "@private-voice/shared";

interface LocalProfilePayload {
  userId?: string;
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  isGuest?: boolean;
  nickname?: string;
  avatarPath?: string;
  avatarDataUrl?: string;
  avatarId?: BuiltInAvatarId;
}

type LocalPresencePatch = {
  isMuted?: boolean;
  isDeafened?: boolean;
  callModeActive?: boolean;
  speakingState?: MemberSpeakingState;
  activity?: MemberActivity;
  sceneZone?: SceneZoneId;
  gameName?: string;
  gameIconDataUrl?: string;
  gameSession?: RoomMember["gameSession"];
  gameChampionName?: string;
  musicActivity?: MusicActivity;
};

export interface RemoteScreenFrame {
  data: string;
  width: number;
  height: number;
  sequence: number;
  receivedAt: string;
}

interface RoomStoreState {
  chronicle?: RoomChronicleViewState;
  replay?: ReplayStateMessage;
  setReplay: (message: ReplayStateMessage) => void;
  setChronicle: (message: RoomChronicleViewState) => void;
  room: RoomSummary;
  localStream?: MediaStream;
  remoteStreams: Record<string, MediaStream>;
  remoteScreenFrames: Record<string, RemoteScreenFrame>;
  remoteScreenSharing: Record<string, true>;
  localScreenShareViewerPeerIds: string[];
  connectionHealth: ConnectionHealth;
  chatMessages: ChatMessage[];
  collectionItems: RoomCollectionItem[];
  sceneReactions: SceneReaction[];
  quickMessages: RoomQuickMessage[];
  setConnectionState: (state: RoomConnectionState, reason?: string) => void;
  setLifecycleState: (state: RoomLifecycleState) => void;
  setRoom: (room: Partial<RoomSummary>) => void;
  setMembers: (members: RoomMember[]) => void;
  localAvailability?: { roomId: string; status: RoomMember["availabilityStatus"] };
  setLocalAvailability: (status: RoomMember["availabilityStatus"]) => void;
  setLocalStream: (stream?: MediaStream) => void;
  setRemoteStream: (peerId: string, stream?: MediaStream) => void;
  setRemoteScreenFrame: (peerId: string, frame?: RemoteScreenFrame) => void;
  setRemoteScreenSharing: (peerId: string, isSharing: boolean) => void;
  setLocalScreenShareViewerPeerIds: (peerIds: string[]) => void;
  setConnectionHealth: (health: Partial<ConnectionHealth>) => void;
  addChatMessage: (message: ChatMessage) => void;
  updateChatDelivery: (
    clientMessageId: string,
    patch: Partial<
      Pick<ChatMessage, "id" | "createdAt" | "deliveryState" | "failureReason" | "retryCount">
    >,
  ) => void;
  removeChatMessage: (messageId: string) => void;
  mergeChatHistory: (messages: ChatMessage[]) => void;
  setCollectionItems: (items: RoomCollectionItem[]) => void;
  mergeCollectionItems: (items: RoomCollectionItem[]) => void;
  addSceneReaction: (reaction: SceneReaction) => void;
  addQuickMessage: (message: RoomQuickMessage) => void;
  clearChannelContent: () => void;
  syncLocalProfile: (profile: LocalProfilePayload) => void;
  updateMemberVolume: (memberId: string, volume: number) => void;
  updatePeerLatency: (memberId: string, latencyMs?: number) => void;
  updateLocalPresence: (presence: LocalPresencePatch) => void;
  pushRoomEvent: (event: Omit<RoomEvent, "id" | "createdAt">) => void;
  clearRoomEvents: () => void;
  resetRoom: () => void;
}

const localMemberLabel = "我";
const emptySlotLabel = "空位";
const MAX_LOCAL_CHAT_MESSAGES = 500;

let latestConnectionHealthTelemetry: ConnectionHealth | undefined;

export const getLatestConnectionHealthTelemetry = (): ConnectionHealth | undefined =>
  latestConnectionHealthTelemetry;

const hasSameVisibleConnectionHealth = (left: ConnectionHealth, right: ConnectionHealth): boolean =>
  left.latencyMs === right.latencyMs &&
  left.jitterMs === right.jitterMs &&
  left.packetLossPercent === right.packetLossPercent &&
  left.availableOutgoingBitrateKbps === right.availableOutgoingBitrateKbps &&
  left.reconnectAttempt === right.reconnectAttempt &&
  left.voicePath === right.voicePath &&
  left.turnConfigured === right.turnConfigured &&
  left.relayFallbackActive === right.relayFallbackActive;

export const stabilizePeerLatency = (
  previousLatencyMs: number | undefined,
  measuredLatencyMs: number | undefined,
): number | undefined => {
  if (typeof measuredLatencyMs !== "number" || !Number.isFinite(measuredLatencyMs)) {
    return previousLatencyMs;
  }

  const measured = Math.max(0, Math.round(measuredLatencyMs));
  if (typeof previousLatencyMs !== "number" || !Number.isFinite(previousLatencyMs)) {
    return measured;
  }
  if (Math.abs(measured - previousLatencyMs) <= 4) return previousLatencyMs;
  return Math.round(previousLatencyMs * 0.72 + measured * 0.28);
};

const createEmptySlot = (index: number): RoomMember => ({
  id: `empty-slot-${index}`,
  nickname: emptySlotLabel,
  isHost: false,
  isLocal: false,
  isEmptySlot: true,
  isMuted: false,
  isDeafened: false,
  activity: "idle",
  sceneZone: "gameDesk1",
  presenceState: MemberPresenceState.Offline,
  speakingState: MemberSpeakingState.Silent,
  joinState: MemberJoinState.Waiting,
  volume: 1,
  joinedAt: new Date(0).toISOString(),
  connectionQuality: "good",
});

const createLocalPreviewMember = (profile?: LocalProfilePayload): RoomMember => ({
  id: "local-preview",
  userId: profile?.userId,
  username: profile?.username,
  displayName: profile?.displayName,
  avatarUrl: profile?.avatarUrl,
  isGuest: profile?.isGuest,
  nickname: profile?.nickname?.trim() || localMemberLabel,
  avatarPath: profile?.avatarPath,
  avatarDataUrl: profile?.avatarDataUrl,
  avatarId: profile?.avatarId,
  isHost: false,
  isLocal: true,
  isMuted: false,
  isDeafened: false,
  activity: "idle",
  sceneZone: "gameDesk1",
  presenceState: MemberPresenceState.Online,
  speakingState: MemberSpeakingState.Silent,
  joinState: MemberJoinState.Joined,
  volume: 1,
  joinedAt: new Date().toISOString(),
  connectionQuality: "excellent",
});

const sortMembers = (members: RoomMember[]): RoomMember[] =>
  [...members].sort((left, right) => {
    if (left.isLocal !== right.isLocal) {
      return left.isLocal ? -1 : 1;
    }

    return left.joinedAt.localeCompare(right.joinedAt);
  });

const normalizeMembers = (members: RoomMember[]): RoomMember[] => {
  const actualMembers = sortMembers(
    members.filter((member) => !member.isEmptySlot).slice(0, MAX_ROOM_MEMBERS),
  );
  const paddedMembers = [...actualMembers];

  while (paddedMembers.length < MAX_ROOM_MEMBERS) {
    paddedMembers.push(createEmptySlot(paddedMembers.length));
  }

  return paddedMembers;
};

const countActualMembers = (members: RoomMember[]): number =>
  members.filter((member) => !member.isEmptySlot).length;

const areMusicActivitiesEqual = (
  left: MusicActivity | undefined,
  right: MusicActivity | undefined,
): boolean =>
  left === right ||
  (left?.provider === right?.provider &&
    left?.providerName === right?.providerName &&
    left?.trackTitle === right?.trackTitle &&
    left?.artist === right?.artist);

const areMembersEqual = (left: RoomMember[], right: RoomMember[]): boolean => {
  if (left.length !== right.length) return false;
  return left.every((member, index) => {
    const candidate = right[index];
    if (!candidate) return false;
    return (
      member.id === candidate.id &&
      member.userId === candidate.userId &&
      member.username === candidate.username &&
      member.displayName === candidate.displayName &&
      member.avatarUrl === candidate.avatarUrl &&
      member.isGuest === candidate.isGuest &&
      member.profileId === candidate.profileId &&
      member.nickname === candidate.nickname &&
      member.avatarPath === candidate.avatarPath &&
      member.avatarDataUrl === candidate.avatarDataUrl &&
      member.avatarId === candidate.avatarId &&
      member.avatarHash === candidate.avatarHash &&
      member.isHost === candidate.isHost &&
      member.isLocal === candidate.isLocal &&
      member.isEmptySlot === candidate.isEmptySlot &&
      member.isMuted === candidate.isMuted &&
      member.isDeafened === candidate.isDeafened &&
      member.callModeActive === candidate.callModeActive &&
      member.availabilityStatus === candidate.availabilityStatus &&
      member.activity === candidate.activity &&
      member.sceneZone === candidate.sceneZone &&
      member.gameName === candidate.gameName &&
      member.gameIconDataUrl === candidate.gameIconDataUrl &&
      areMusicActivitiesEqual(member.musicActivity, candidate.musicActivity) &&
      member.latencyMs === candidate.latencyMs &&
      member.presenceState === candidate.presenceState &&
      member.speakingState === candidate.speakingState &&
      member.joinState === candidate.joinState &&
      member.volume === candidate.volume &&
      member.joinedAt === candidate.joinedAt &&
      member.connectionQuality === candidate.connectionQuality
    );
  });
};

const reuseStableMembers = (previous: RoomMember[], next: RoomMember[]): RoomMember[] =>
  next.map((member, index) => {
    const previousAtIndex = previous[index];
    return previousAtIndex && areMembersEqual([previousAtIndex], [member])
      ? previousAtIndex
      : member;
  });

const initialRoomEvents = (): RoomEvent[] => [
  {
    id: "waiting-seed",
    level: "info",
    message: "选择私人房间后即可上号",
    createdAt: new Date().toISOString(),
  },
];

const initialRoomState = (): RoomSummary => {
  const members = normalizeMembers([createLocalPreviewMember()]);
  return {
    roomId: "main",
    roomName: DEFAULT_ROOM_NAME,
    memberCount: countActualMembers(members),
    members,
    connectionState: RoomConnectionState.Idle,
    lifecycleState: RoomLifecycleState.Closed,
    recentRoomEvents: initialRoomEvents(),
  };
};

export const useRoomStore = create<RoomStoreState>((set) => ({
  setChronicle: (message) =>
    set((state) => (message.roomId === state.room.roomId ? { chronicle: message } : {})),
  setReplay: (message) =>
    set((state) => (message.roomId === state.room.roomId ? { replay: message } : {})),
  room: initialRoomState(),
  localStream: undefined,
  remoteStreams: {},
  remoteScreenFrames: {},
  remoteScreenSharing: {},
  localScreenShareViewerPeerIds: [],
  connectionHealth: {
    latencyMs: 0,
    jitterMs: 0,
    packetLossPercent: 0,
    reconnectAttempt: 0,
  },
  chatMessages: [],
  collectionItems: [],
  sceneReactions: [],
  quickMessages: [],
  setConnectionState: (connectionState, reason) =>
    set((state) => ({
      room: {
        ...state.room,
        connectionState,
        latestFailureReason:
          typeof reason === "string"
            ? reason
            : connectionState === RoomConnectionState.Failed
              ? state.room.latestFailureReason
              : undefined,
      },
    })),
  setLifecycleState: (lifecycleState) =>
    set((state) => ({
      room: {
        ...state.room,
        lifecycleState,
      },
    })),
  setRoom: (roomPatch) =>
    set((state) => ({
      ...(roomPatch.roomId !== undefined && roomPatch.roomId !== state.room.roomId
        ? { localAvailability: undefined }
        : {}),
      room: {
        ...state.room,
        ...roomPatch,
      },
    })),
  setMembers: (members) =>
    set((state) => {
      const previousById = new Map(
        state.room.members
          .filter((member) => !member.isEmptySlot)
          .map((member) => [member.id, member]),
      );
      const normalizedMembers = normalizeMembers(
        members.map((member) => {
          const previous = previousById.get(member.id);
          return {
            ...member,
            latencyMs: member.latencyMs ?? previous?.latencyMs,
            availabilityStatus:
              member.isLocal && state.localAvailability?.roomId === state.room.roomId
                ? state.localAvailability.status
                : member.availabilityStatus,
          };
        }),
      );
      if (areMembersEqual(state.room.members, normalizedMembers)) {
        return state;
      }

      const stableMembers = reuseStableMembers(state.room.members, normalizedMembers);

      return {
        room: {
          ...state.room,
          members: stableMembers,
          memberCount: countActualMembers(stableMembers),
        },
      };
    }),
  setLocalAvailability: (status) =>
    set((state) => ({
      localAvailability: { roomId: state.room.roomId, status },
      room: {
        ...state.room,
        members: state.room.members.map((member) =>
          member.isLocal && member.availabilityStatus !== status
            ? { ...member, availabilityStatus: status }
            : member,
        ),
      },
    })),
  setLocalStream: (localStream) =>
    set((state) => (state.localStream === localStream ? state : { localStream })),
  setRemoteStream: (peerId, stream) =>
    set((state) => {
      const previousStream = state.remoteStreams[peerId];
      if (stream === previousStream || (!stream && !(peerId in state.remoteStreams))) {
        return state;
      }
      const nextRemoteStreams = { ...state.remoteStreams };
      if (stream) {
        nextRemoteStreams[peerId] = stream;
      } else {
        delete nextRemoteStreams[peerId];
      }
      return { remoteStreams: nextRemoteStreams };
    }),
  setRemoteScreenFrame: (peerId, frame) =>
    set((state) => {
      const previousFrame = state.remoteScreenFrames[peerId];
      if (
        frame &&
        previousFrame &&
        frame.sequence === previousFrame.sequence &&
        frame.data === previousFrame.data &&
        frame.width === previousFrame.width &&
        frame.height === previousFrame.height
      ) {
        return state;
      }
      if (!frame && !previousFrame) return state;
      const nextRemoteScreenFrames = { ...state.remoteScreenFrames };
      if (frame) {
        nextRemoteScreenFrames[peerId] = frame;
      } else {
        delete nextRemoteScreenFrames[peerId];
      }
      return { remoteScreenFrames: nextRemoteScreenFrames };
    }),
  setRemoteScreenSharing: (peerId, isSharing) =>
    set((state) => {
      const wasSharing = state.remoteScreenSharing[peerId] === true;
      if (wasSharing === isSharing) return state;
      const remoteScreenSharing = { ...state.remoteScreenSharing };
      if (isSharing) remoteScreenSharing[peerId] = true;
      else delete remoteScreenSharing[peerId];
      return { remoteScreenSharing };
    }),
  setLocalScreenShareViewerPeerIds: (peerIds) =>
    set((state) => {
      const nextPeerIds = [...new Set(peerIds)].sort();
      return nextPeerIds.every(
        (peerId, index) => peerId === state.localScreenShareViewerPeerIds[index],
      ) && nextPeerIds.length === state.localScreenShareViewerPeerIds.length
        ? state
        : { localScreenShareViewerPeerIds: nextPeerIds };
    }),
  setConnectionHealth: (healthPatch) =>
    set((state) => {
      const connectionHealth = {
        ...state.connectionHealth,
        ...healthPatch,
      };
      latestConnectionHealthTelemetry = connectionHealth;
      if (
        hasSameVisibleConnectionHealth(state.connectionHealth, connectionHealth) &&
        (state.connectionHealth.lastUpdatedAt || !connectionHealth.lastUpdatedAt)
      ) {
        return state;
      }
      return { connectionHealth };
    }),
  addChatMessage: (message) =>
    set((state) => {
      const member = state.room.members.find((candidate) => candidate.id === message.peerId);
      const previousMessage = state.chatMessages.at(-1);
      const canAppend =
        !state.chatMessages.some(
          (item) =>
            item.id === message.id ||
            (message.clientMessageId && item.clientMessageId === message.clientMessageId),
        ) &&
        (!previousMessage || previousMessage.createdAt.localeCompare(message.createdAt) <= 0);
      if (canAppend) {
        return {
          chatMessages: [
            ...state.chatMessages,
            {
              ...message,
              avatarUrl: member?.avatarUrl || message.avatarUrl,
              accountAvatarPresetId: member?.accountAvatarPresetId || message.accountAvatarPresetId,
              avatarDataUrl: member?.avatarDataUrl || message.avatarDataUrl,
            },
          ].slice(-MAX_LOCAL_CHAT_MESSAGES),
        };
      }
      const existingByClientId = message.clientMessageId
        ? state.chatMessages.find((item) => item.clientMessageId === message.clientMessageId)
        : undefined;
      const byId = new Map(state.chatMessages.map((item) => [item.id, item]));
      if (existingByClientId && existingByClientId.id !== message.id) {
        byId.delete(existingByClientId.id);
      }
      const avatarUrl =
        member?.avatarUrl ||
        message.avatarUrl ||
        existingByClientId?.avatarUrl ||
        byId.get(message.id)?.avatarUrl;
      const accountAvatarPresetId =
        member?.accountAvatarPresetId ||
        message.accountAvatarPresetId ||
        existingByClientId?.accountAvatarPresetId ||
        byId.get(message.id)?.accountAvatarPresetId;
      const avatarDataUrl =
        member?.avatarDataUrl ||
        message.avatarDataUrl ||
        existingByClientId?.avatarDataUrl ||
        byId.get(message.id)?.avatarDataUrl;
      byId.set(message.id, {
        ...existingByClientId,
        ...message,
        avatarUrl,
        accountAvatarPresetId,
        avatarDataUrl,
      });
      return {
        chatMessages: [...byId.values()]
          .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
          .slice(-MAX_LOCAL_CHAT_MESSAGES),
      };
    }),
  updateChatDelivery: (clientMessageId, patch) =>
    set((state) => ({
      chatMessages: state.chatMessages.map((message) =>
        message.clientMessageId === clientMessageId ? { ...message, ...patch } : message,
      ),
    })),
  removeChatMessage: (messageId) =>
    set((state) => ({
      chatMessages: state.chatMessages.filter((message) => message.id !== messageId),
    })),
  mergeChatHistory: (messages) =>
    set((state) => {
      const byId = new Map(state.chatMessages.map((item) => [item.id, item]));
      for (const message of messages) {
        if (message.clientMessageId) {
          const optimistic = [...byId.values()].find(
            (candidate) => candidate.clientMessageId === message.clientMessageId,
          );
          if (optimistic && optimistic.id !== message.id) byId.delete(optimistic.id);
        }
        const member = state.room.members.find((member) => member.id === message.peerId);
        const avatarUrl = member?.avatarUrl || message.avatarUrl || byId.get(message.id)?.avatarUrl;
        const accountAvatarPresetId =
          member?.accountAvatarPresetId ||
          message.accountAvatarPresetId ||
          byId.get(message.id)?.accountAvatarPresetId;
        byId.set(message.id, {
          ...message,
          avatarUrl,
          accountAvatarPresetId,
          deliveryState: "sent",
        });
      }
      return {
        chatMessages: [...byId.values()]
          .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
          .slice(-MAX_LOCAL_CHAT_MESSAGES),
      };
    }),
  setCollectionItems: (collectionItems) =>
    set({
      collectionItems: [...collectionItems].sort((left, right) =>
        left.createdAt.localeCompare(right.createdAt),
      ),
    }),
  mergeCollectionItems: (items) =>
    set((state) => ({
      collectionItems: [
        ...new Map([...state.collectionItems, ...items].map((item) => [item.id, item])).values(),
      ].sort((left, right) => left.createdAt.localeCompare(right.createdAt)),
    })),
  addSceneReaction: (reaction) =>
    set((state) => ({
      sceneReactions: [...state.sceneReactions, reaction].slice(-20),
    })),
  addQuickMessage: (message) =>
    set((state) => ({
      quickMessages: [
        ...state.quickMessages.filter((item) => item.id !== message.id),
        message,
      ].slice(-20),
    })),
  clearChannelContent: () =>
    set({
      remoteStreams: {},
      remoteScreenFrames: {},
      remoteScreenSharing: {},
      localScreenShareViewerPeerIds: [],
      chatMessages: [],
      chronicle: undefined,
      replay: undefined,
      collectionItems: [],
      sceneReactions: [],
      quickMessages: [],
    }),
  syncLocalProfile: (profile) =>
    set((state) => {
      const members = state.room.members.filter((member) => !member.isEmptySlot);
      const localMemberIndex = members.findIndex((member) => member.isLocal);
      const existingLocalMember = localMemberIndex >= 0 ? members[localMemberIndex] : undefined;
      const baseMember = existingLocalMember ?? createLocalPreviewMember(profile);
      const nextLocalMember: RoomMember = {
        ...baseMember,
        userId: profile.userId ?? baseMember.userId,
        username: profile.username ?? baseMember.username,
        displayName: profile.displayName ?? baseMember.displayName,
        avatarUrl: profile.avatarUrl ?? baseMember.avatarUrl,
        isGuest: profile.isGuest ?? baseMember.isGuest,
        nickname: profile.nickname?.trim() || baseMember.nickname || localMemberLabel,
        avatarPath: profile.avatarPath,
        avatarDataUrl: profile.avatarDataUrl,
        avatarId: profile.avatarId,
      };

      if (localMemberIndex >= 0) {
        members.splice(localMemberIndex, 1, nextLocalMember);
      } else {
        members.unshift(nextLocalMember);
      }

      const normalizedMembers = normalizeMembers(members);
      if (areMembersEqual(state.room.members, normalizedMembers)) {
        return state;
      }

      return {
        room: {
          ...state.room,
          members: normalizedMembers,
          memberCount: countActualMembers(normalizedMembers),
        },
      };
    }),
  updateMemberVolume: (memberId, volume) =>
    set((state) => {
      const member = state.room.members.find((candidate) => candidate.id === memberId);
      if (!member || member.volume === volume) return state;
      return {
        room: {
          ...state.room,
          members: state.room.members.map((candidate) =>
            candidate.id === memberId ? { ...candidate, volume } : candidate,
          ),
        },
      };
    }),
  updatePeerLatency: (memberId, latencyMs) =>
    set((state) => {
      const member = state.room.members.find((candidate) => candidate.id === memberId);
      if (!member) return state;
      const nextLatency = stabilizePeerLatency(member.latencyMs, latencyMs);
      if (nextLatency === member.latencyMs) return state;
      return {
        room: {
          ...state.room,
          members: state.room.members.map((candidate) =>
            candidate.id === memberId ? { ...candidate, latencyMs: nextLatency } : candidate,
          ),
        },
      };
    }),
  updateLocalPresence: (presence) =>
    set((state) => {
      const localMember = state.room.members.find((member) => member.isLocal);
      if (!localMember) return state;
      const changed = (Object.keys(presence) as Array<keyof LocalPresencePatch>).some(
        (key) => localMember[key] !== presence[key],
      );
      if (!changed) return state;
      return {
        room: {
          ...state.room,
          members: state.room.members.map((member) =>
            member.isLocal ? { ...member, ...presence } : member,
          ),
        },
      };
    }),
  pushRoomEvent: (event) =>
    set((state) => ({
      room: {
        ...state.room,
        recentRoomEvents: [
          {
            id: crypto.randomUUID(),
            createdAt: new Date().toISOString(),
            ...event,
          },
          ...(state.room.recentRoomEvents ?? []),
        ].slice(0, 8),
      },
    })),
  clearRoomEvents: () =>
    set((state) => ({
      room: {
        ...state.room,
        recentRoomEvents: [],
      },
    })),
  resetRoom: () =>
    set({
      room: initialRoomState(),
      localAvailability: undefined,
      localStream: undefined,
      remoteStreams: {},
      remoteScreenFrames: {},
      remoteScreenSharing: {},
      localScreenShareViewerPeerIds: [],
      chatMessages: [],
      chronicle: undefined,
      replay: undefined,
      collectionItems: [],
      sceneReactions: [],
      quickMessages: [],
      connectionHealth: {
        latencyMs: 0,
        jitterMs: 0,
        packetLossPercent: 0,
        reconnectAttempt: 0,
      },
    }),
}));
