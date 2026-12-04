import {
  MemberPresenceState,
  MemberSpeakingState,
  type ChatMessage,
  type RoomCollectionItem,
  type RoomMember,
  type RoomQuickMessage,
  type SceneReaction,
} from "@private-voice/shared";
import type {
  AvatarUpdateMessage,
  KnockEventMessage,
  MemberStateMessage,
  RoomCollectionSnapshotMessage,
  SceneReactionMessage,
} from "@private-voice/signaling";

import {
  decodeQuickMessageControlTarget,
  decodeQuickMessageTarget,
  decodeQuickReplyTarget,
  presetForQuickReplyContent,
  type QuickMessageControlEvent,
} from "../chat/quickReplies";
import {
  normalizePresenceGameIconDataUrl,
  normalizePresenceGameName,
  resolvePresenceGameNameUpdate,
} from "./presenceSignal";
import { decodeMemberAvailability, type MemberAvailability } from "./memberAvailability";
import {
  KNOCK_COOLDOWN_MS,
  readGreetingTarget,
  readTossTarget,
  ROOM_BALL_IMPACT_MS,
} from "../voice-scene/roomGestures";

interface RoomMemberEventCoordinatorOptions {
  localPeerId: string;
  onMembers: (members: RoomMember[]) => void;
  onCollection: (items: RoomCollectionItem[], replace: boolean) => void;
  onKnock: (message: ChatMessage, impactDelayMs?: number) => void;
  onReaction: (reaction: SceneReaction) => void;
  onGreeting?: (author: RoomMember) => void;
  onQuickMessage: (message: RoomQuickMessage) => void;
  onQuickMessageControl?: (control: QuickMessageControlEvent) => void;
}

/** Applies member-facing signaling events to the single current-members snapshot. */
export class RoomMemberEventCoordinator {
  private members: RoomMember[] = [];
  private localScene?: Pick<RoomMember, "sceneZone" | "activity">;
  private localGame?: Pick<
    RoomMember,
    "gameName" | "gameSession" | "gameChampionName" | "gameIconDataUrl"
  >;
  private readonly avatars = new Map<string, { avatarHash?: string; avatarDataUrl?: string }>();
  private readonly availability = new Map<string, MemberAvailability>();
  private readonly lastKnockByPeer = new Map<string, number>();
  private readonly lastGreetingByPeer = new Map<string, string>();
  private localAvailabilitySelected = false;

  constructor(private readonly options: RoomMemberEventCoordinatorOptions) {}

  get currentMembers(): RoomMember[] {
    return this.members;
  }

  updateLocalAvailability(status?: MemberAvailability): void {
    this.localAvailabilitySelected = true;
    const id = this.options.localPeerId;
    if (status) this.availability.set(id, status);
    else this.availability.delete(id);
    this.members = this.members.map((member) =>
      member.id === id ? { ...member, availabilityStatus: status } : member,
    );
    this.options.onMembers(this.members);
  }

  setMembers(members: RoomMember[]): void {
    const ids = new Set(members.map((member) => member.id));
    for (const id of this.availability.keys()) if (!ids.has(id)) this.availability.delete(id);
    for (const id of this.lastKnockByPeer.keys()) if (!ids.has(id)) this.lastKnockByPeer.delete(id);
    for (const id of this.lastGreetingByPeer.keys())
      if (!ids.has(id)) this.lastGreetingByPeer.delete(id);
    members = members.map((member) => ({
      ...member,
      availabilityStatus: this.availability.get(member.id),
    }));
    this.members = members.map((member) =>
      member.id === this.options.localPeerId && this.localScene
        ? { ...member, ...this.localScene, ...this.localGame }
        : member,
    );
  }

  updateLocalPresence(
    isDeafened: boolean,
    activity: RoomMember["activity"],
    sceneZone?: RoomMember["sceneZone"],
    gameName?: string,
    musicActivity?: RoomMember["musicActivity"],
    gameIconDataUrl?: string,
    callModeActive?: boolean,
    gameSession?: RoomMember["gameSession"],
    gameChampionName?: string,
  ): void {
    this.localScene = { sceneZone, activity };
    const normalizedGameName = normalizePresenceGameName(gameName);
    this.localGame = {
      gameName: normalizedGameName,
      gameSession: normalizedGameName === "英雄联盟" ? gameSession : undefined,
      gameChampionName: normalizedGameName === "英雄联盟" ? gameChampionName : undefined,
      gameIconDataUrl: normalizePresenceGameIconDataUrl(normalizedGameName, gameIconDataUrl),
    };
    this.members = this.members.map((member) => {
      if (member.id !== this.options.localPeerId) return member;
      return {
        ...member,
        isDeafened,
        callModeActive: callModeActive ?? member.callModeActive,
        activity,
        sceneZone,
        ...this.localGame,
        musicActivity,
      };
    });
  }

  getAvatar(peerId: string): { avatarHash?: string; avatarDataUrl?: string } | undefined {
    return this.avatars.get(peerId);
  }

  handleCollection(payload: RoomCollectionSnapshotMessage): void {
    this.options.onCollection(payload.items, payload.replace !== false);
  }

  handleKnock(payload: KnockEventMessage): void {
    this.lastKnockByPeer.set(payload.peerId, Date.parse(payload.createdAt));
    this.options.onKnock({
      id: `knock-${payload.peerId}-${payload.createdAt}`,
      peerId: payload.peerId,
      nickname: payload.nickname,
      content:
        payload.peerId === this.options.localPeerId ? "你敲了一下" : `${payload.nickname} 敲了一下`,
      createdAt: payload.createdAt,
      isLocal: payload.peerId === this.options.localPeerId,
      kind: "system",
    });
  }

  previewGreeting(targetPeerId: string, emoji: SceneReaction["emoji"]): void {
    const target = readGreetingTarget(targetPeerId);
    if (!target || emoji !== "👍") return;
    this.displayGreeting(crypto.randomUUID(), this.options.localPeerId, targetPeerId, target);
  }

  private onlineMember(id: string): RoomMember | undefined {
    return this.members.find(
      (member) =>
        member.id === id &&
        !member.isEmptySlot &&
        member.presenceState === MemberPresenceState.Online,
    );
  }

  private displayGreeting(id: string, peerId: string, targetPeerId: string, target: string): void {
    const author = this.onlineMember(peerId);
    if (!author || target === peerId || !this.onlineMember(target)) return;
    if (this.lastGreetingByPeer.get(peerId) === id) return;
    this.lastGreetingByPeer.set(peerId, id);
    // The event ID uses the server stamp, but the short visual runs on this device's clock.
    this.options.onReaction({
      id,
      peerId,
      targetPeerId,
      emoji: "👍",
      createdAt: new Date().toISOString(),
    });
    if (target === this.options.localPeerId) this.options.onGreeting?.(author);
  }

  handleReaction(payload: SceneReactionMessage): void {
    const greeting = readGreetingTarget(payload.targetPeerId);
    if (greeting !== undefined) {
      if (greeting && payload.emoji === "👍" && payload.peerId !== this.options.localPeerId) {
        this.displayGreeting(
          `${payload.peerId}-${payload.targetPeerId}-${payload.createdAt}`,
          payload.peerId,
          payload.targetPeerId,
          greeting,
        );
      }
      return;
    }
    const status = decodeMemberAvailability(payload.targetPeerId);
    if (status) {
      if (!this.members.some((member) => member.id === payload.peerId)) return;
      if (payload.peerId === this.options.localPeerId && this.localAvailabilitySelected) return;
      if (status === "available") this.availability.delete(payload.peerId);
      else this.availability.set(payload.peerId, status);
      this.members = this.members.map((member) =>
        member.id === payload.peerId
          ? { ...member, availabilityStatus: status === "available" ? undefined : status }
          : member,
      );
      this.options.onMembers(this.members);
      return;
    }
    const quickMessageControl = decodeQuickMessageControlTarget(payload.targetPeerId);
    if (quickMessageControl) {
      if (payload.peerId === this.options.localPeerId) return;
      this.options.onQuickMessageControl?.({
        ...quickMessageControl,
        peerId: payload.peerId,
        createdAt: payload.createdAt,
      });
      return;
    }
    const configuredPreset = decodeQuickMessageTarget(payload.targetPeerId);
    const legacyContent = decodeQuickReplyTarget(payload.targetPeerId);
    const preset =
      configuredPreset ?? (legacyContent ? presetForQuickReplyContent(legacyContent) : undefined);
    const quickContent = preset?.content ?? legacyContent;
    if (quickContent) {
      const author = this.members.find((member) => member.id === payload.peerId);
      this.options.onQuickMessage({
        id: `quick-${payload.peerId}-${payload.createdAt}`,
        peerId: payload.peerId,
        nickname: author?.nickname ?? "朋友",
        avatarId: author?.avatarId,
        content: quickContent,
        presetId: preset?.id,
        soundId: preset?.soundId,
        mediaType: preset?.mediaType,
        createdAt: payload.createdAt,
        isLocal: payload.peerId === this.options.localPeerId,
      });
      return;
    }
    const reaction: SceneReaction = {
      id: `${payload.peerId}-${payload.targetPeerId}-${payload.createdAt}`,
      peerId: payload.peerId,
      targetPeerId: payload.targetPeerId,
      emoji: payload.emoji,
      createdAt: payload.createdAt,
    };
    this.options.onReaction(reaction);
    const targetPeerId = readTossTarget(payload.targetPeerId);
    const { localPeerId } = this.options;
    const isLocal = payload.peerId === localPeerId;
    if (
      !targetPeerId ||
      payload.emoji !== "👍" ||
      targetPeerId === payload.peerId ||
      (!isLocal && localPeerId !== targetPeerId)
    )
      return;
    const author = this.onlineMember(payload.peerId);
    const target = this.onlineMember(targetPeerId);
    const createdAt = Date.parse(payload.createdAt);
    const previous = this.lastKnockByPeer.get(payload.peerId) ?? -Infinity;
    if (
      !author ||
      !target ||
      !Number.isFinite(createdAt) ||
      createdAt - previous < KNOCK_COOLDOWN_MS
    )
      return;
    this.lastKnockByPeer.set(payload.peerId, createdAt);
    this.options.onKnock(
      {
        id: `knock-${reaction.id}`,
        peerId: author.id,
        nickname: author.nickname,
        content: isLocal ? `你敲了敲 ${target.nickname}` : `${author.nickname} 敲了敲你`,
        createdAt: payload.createdAt,
        isLocal,
        kind: "system",
      },
      ROOM_BALL_IMPACT_MS,
    );
  }

  handleMemberState(payload: MemberStateMessage): void {
    if (payload.peerId === this.options.localPeerId && this.localScene) {
      // A delayed away echo must not undo a manual return. Seat conflicts can
      // still resolve to another desk chosen by the server.
      if (
        (payload.sceneZone === "restroomZone") !==
        (this.localScene.sceneZone === "restroomZone")
      ) {
        payload = {
          ...payload,
          sceneZone: this.localScene.sceneZone,
          activity: this.localScene.activity,
        };
      }
      this.localScene = {
        sceneZone: payload.sceneZone ?? this.localScene.sceneZone,
        activity: payload.activity ?? this.localScene.activity,
      };
    }
    let changed = false;
    this.members = this.members.map((member) => {
      if (member.id !== payload.peerId) return member;
      changed = true;
      const isMuted = payload.isMuted ?? member.isMuted;
      const isSpeaking =
        payload.isSpeaking ?? member.speakingState === MemberSpeakingState.Speaking;
      const gameName = resolvePresenceGameNameUpdate(
        member.gameName,
        payload.gameName,
        payload.activity,
      );
      const incomingGameIconDataUrl =
        payload.gameIconDataUrl === null
          ? undefined
          : (payload.gameIconDataUrl ?? member.gameIconDataUrl);
      return {
        ...member,
        nickname: payload.nickname ?? member.nickname,
        applicationAudioName:
          payload.applicationAudioName === undefined
            ? member.applicationAudioName
            : payload.applicationAudioName || undefined,
        avatarId: payload.avatarId ?? member.avatarId,
        isDeafened: payload.isDeafened ?? member.isDeafened,
        callModeActive: payload.callModeActive ?? member.callModeActive,
        // Our scene destination is local intent. Delayed server echoes and
        // unrelated full snapshots must not replay the previous away position.
        activity:
          member.id === this.options.localPeerId && this.localScene
            ? this.localScene.activity
            : (payload.activity ?? member.activity),
        sceneZone:
          member.id === this.options.localPeerId && this.localScene
            ? this.localScene.sceneZone
            : (payload.sceneZone ?? member.sceneZone),
        gameName,
        gameSession:
          gameName === "英雄联盟"
            ? payload.gameSession === undefined
              ? member.gameSession
              : (payload.gameSession ?? undefined)
            : undefined,
        gameChampionName:
          gameName === "英雄联盟" &&
          (payload.gameSession === undefined || payload.gameSession?.phase === "in-game")
            ? payload.gameChampionName === undefined
              ? member.gameChampionName
              : (payload.gameChampionName ?? undefined)
            : undefined,
        gameIconDataUrl: normalizePresenceGameIconDataUrl(gameName, incomingGameIconDataUrl),
        ...(member.id === this.options.localPeerId ? this.localGame : undefined),
        musicActivity:
          payload.musicActivity === null
            ? undefined
            : (payload.musicActivity ?? member.musicActivity),
        isMuted,
        speakingState: isMuted
          ? MemberSpeakingState.Muted
          : isSpeaking
            ? MemberSpeakingState.Speaking
            : MemberSpeakingState.Silent,
      };
    });
    if (changed) this.options.onMembers(this.members);
  }

  handleAvatar(payload: AvatarUpdateMessage): void {
    if (!payload.avatarDataUrl) return;
    this.avatars.set(payload.peerId, {
      avatarHash: payload.avatarHash,
      avatarDataUrl: payload.avatarDataUrl,
    });
    let changed = false;
    this.members = this.members.map((member) => {
      if (member.id !== payload.peerId) return member;
      changed = true;
      return {
        ...member,
        avatarHash: payload.avatarHash,
        avatarDataUrl: payload.avatarDataUrl,
      };
    });
    if (changed) this.options.onMembers(this.members);
  }
}
