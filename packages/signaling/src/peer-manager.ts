import {
  MemberJoinState,
  MemberPresenceState,
  MemberSpeakingState,
  type BuiltInAvatarId,
  type MemberActivity,
  type MusicActivity,
  type RoomMember,
  type SceneZoneId,
} from "@private-voice/shared";
import type { WebSocket } from "ws";

export interface PeerSession {
  memberSessionId?: string;
  memberGeneration?: number;
  applicationAudioName?: string;
  id: string;
  userId: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  accountAvatarPresetId?: RoomMember["accountAvatarPresetId"];
  isGuest: boolean;
  profileId?: string;
  nickname: string;
  avatarDataUrl?: string;
  avatarHash?: string;
  avatarId?: BuiltInAvatarId;
  socket: WebSocket;
  isHost: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  isDeafened: boolean;
  callModeActive?: boolean;
  activity: MemberActivity;
  sceneZone?: SceneZoneId;
  gameName?: string;
  gameIconDataUrl?: string;
  gameSession?: RoomMember["gameSession"];
  gameChampionName?: string;
  musicActivity?: MusicActivity;
  joinedAt: string;
  lastHeartbeatAt: number;
  disconnectedAt?: number;
  disconnectedFor?: "reconnecting" | "updating";
}

export class PeerManager {
  private readonly peers = new Map<string, PeerSession>();

  addPeer(session: PeerSession): void {
    this.peers.set(session.id, session);
  }

  removePeer(peerId: string): void {
    this.peers.delete(peerId);
  }

  getPeer(peerId: string): PeerSession | undefined {
    return this.peers.get(peerId);
  }

  listPeers(): PeerSession[] {
    return [...this.peers.values()];
  }

  listConnectedPeers(): PeerSession[] {
    return this.listPeers().filter((peer) => !peer.disconnectedAt);
  }

  updateAccountProfile(
    userId: string,
    profile: {
      username: string;
      displayName: string;
      avatarUrl?: string;
      accountAvatarPresetId?: RoomMember["accountAvatarPresetId"];
    },
  ): boolean {
    let changed = false;
    for (const peer of this.peers.values()) {
      if (peer.userId !== userId) continue;
      if (
        peer.username === profile.username &&
        peer.displayName === profile.displayName &&
        peer.nickname === profile.displayName &&
        peer.avatarUrl === profile.avatarUrl &&
        peer.accountAvatarPresetId === profile.accountAvatarPresetId
      ) {
        continue;
      }
      peer.username = profile.username;
      peer.displayName = profile.displayName;
      peer.nickname = profile.displayName;
      peer.avatarUrl = profile.avatarUrl;
      peer.accountAvatarPresetId = profile.accountAvatarPresetId;
      changed = true;
    }
    return changed;
  }

  markDisconnected(
    peerId: string,
    socket: WebSocket,
    disconnectedFor: PeerSession["disconnectedFor"] = "reconnecting",
  ): boolean {
    const peer = this.peers.get(peerId);
    if (!peer || peer.socket !== socket) {
      return false;
    }

    peer.disconnectedAt = Date.now();
    peer.disconnectedFor = disconnectedFor;
    return true;
  }

  updateHeartbeat(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (peer) {
      peer.lastHeartbeatAt = Date.now();
    }
  }

  updateMemberState(
    peerId: string,
    nextState: Partial<
      Pick<
        PeerSession,
        | "isMuted"
        | "isSpeaking"
        | "isDeafened"
        | "callModeActive"
        | "applicationAudioName"
        | "activity"
        | "sceneZone"
        | "gameName"
        | "nickname"
        | "avatarDataUrl"
        | "avatarHash"
        | "avatarId"
      >
    > & {
      gameIconDataUrl?: string | null;
      gameSession?: RoomMember["gameSession"] | null;
      gameChampionName?: string | null;
      musicActivity?: MusicActivity | null;
    },
  ): void {
    const peer = this.peers.get(peerId);
    if (peer) {
      for (const [key, value] of Object.entries(nextState)) {
        if (key === "gameName" && value === "") {
          peer.gameName = undefined;
          peer.gameSession = undefined;
          peer.gameChampionName = undefined;
          continue;
        }
        if (key === "musicActivity" && value === null) {
          peer.musicActivity = undefined;
          continue;
        }
        if (key === "gameIconDataUrl" && value === null) {
          peer.gameIconDataUrl = undefined;
          continue;
        }
        if (key === "gameSession" && value === null) {
          peer.gameSession = undefined;
          continue;
        }
        if (key === "gameChampionName" && value === null) {
          peer.gameChampionName = undefined;
          continue;
        }
        if (value !== undefined) {
          Object.assign(peer, { [key]: value });
        }
      }
    }
  }

  toRoomMembers(localPeerId?: string): RoomMember[] {
    return this.listPeers().map((peer) => ({
      id: peer.id,
      memberSessionId: peer.memberSessionId,
      memberGeneration: peer.memberGeneration,
      userId: peer.userId,
      username: peer.username,
      displayName: peer.displayName,
      avatarUrl: peer.avatarUrl,
      accountAvatarPresetId: peer.accountAvatarPresetId,
      isGuest: peer.isGuest,
      profileId: peer.profileId,
      nickname: peer.nickname,
      avatarHash: peer.avatarHash,
      avatarId: peer.avatarId,
      isHost: peer.isHost,
      isLocal: peer.id === localPeerId,
      isMuted: peer.isMuted,
      isDeafened: peer.isDeafened,
      callModeActive: peer.callModeActive ?? false,
      applicationAudioName: peer.applicationAudioName || undefined,
      activity: peer.activity,
      sceneZone: peer.sceneZone,
      gameName: peer.gameName,
      gameIconDataUrl: peer.gameIconDataUrl,
      gameSession: peer.gameSession,
      gameChampionName: peer.gameChampionName,
      musicActivity: peer.musicActivity,
      presenceState: peer.disconnectedAt
        ? peer.disconnectedFor === "updating"
          ? MemberPresenceState.Updating
          : MemberPresenceState.Reconnecting
        : MemberPresenceState.Online,
      speakingState: peer.isMuted
        ? MemberSpeakingState.Muted
        : peer.isSpeaking
          ? MemberSpeakingState.Speaking
          : MemberSpeakingState.Silent,
      joinState: peer.disconnectedAt ? MemberJoinState.Connecting : MemberJoinState.Joined,
      volume: 1,
      joinedAt: peer.joinedAt,
      connectionQuality: "good",
    }));
  }
}
