import type {
  DetectedGameSessionActivity,
  GameSessionActivity,
  LeagueMatchResult,
  MemberActivity,
  MusicActivity,
  SceneZoneId,
} from "@private-voice/shared";
import type { MemberStateMessage } from "@private-voice/signaling";

import { normalizePresenceGameIconDataUrl, normalizePresenceGameName } from "./presenceSignal";

interface DesiredPresenceState {
  isDeafened: boolean;
  callModeActive: boolean;
  activity: MemberActivity;
  sceneZone?: SceneZoneId;
  gameName?: string;
  gameIconDataUrl?: string;
  gameSession?: GameSessionActivity;
  gameMatchKey?: string;
  gameMatchResult?: LeagueMatchResult;
  gameChampionName?: string;
  musicActivity?: MusicActivity;
  key: string;
}

interface PresenceCoordinatorOptions {
  roomId: string;
  peerId: string;
  canPublish: () => boolean;
  send: (payload: MemberStateMessage) => Promise<boolean>;
}

/** Coalesces local activity changes and publishes only the newest presence snapshot. */
export class PresenceCoordinator {
  private applicationAudioName = "";
  setApplicationAudioName(name = ""): void {
    this.applicationAudioName = name.trim().slice(0, 64);
    this.lastPublishedKey = undefined;
    this.pendingKey = undefined;
    this.generation++;
    void this.publish();
  }
  private desired?: DesiredPresenceState;
  private lastPublishedKey?: string;
  private pendingKey?: string;
  private generation = 0;

  constructor(private readonly options: PresenceCoordinatorOptions) {}

  resetPublication(): void {
    this.generation += 1;
    this.lastPublishedKey = undefined;
    this.pendingKey = undefined;
  }

  update(
    isDeafened: boolean,
    activity: MemberActivity,
    sceneZone?: SceneZoneId,
    gameName?: string,
    musicActivity?: MusicActivity,
    gameIconDataUrl?: string,
    callModeActive = this.desired?.callModeActive ?? false,
    gameSession?: DetectedGameSessionActivity,
    gameChampionName?: string,
  ): void {
    const normalizedGameName = normalizePresenceGameName(gameName);
    const normalizedGameIconDataUrl = normalizePresenceGameIconDataUrl(
      normalizedGameName,
      gameIconDataUrl,
    );
    const key = JSON.stringify([
      callModeActive,
      isDeafened,
      activity,
      sceneZone ?? null,
      normalizedGameName ?? null,
      normalizedGameIconDataUrl ?? null,
      musicActivity ?? null,
      gameSession ?? null,
      gameChampionName ?? null,
    ]);
    // Keep the nested presence payload compatible with older relays and room clients.
    const publicSession =
      normalizedGameName === "英雄联盟" && gameSession ? { ...gameSession } : undefined;
    const gameMatchKey = publicSession?.matchKey;
    const gameMatchResult = publicSession?.matchResult;
    delete publicSession?.matchKey;
    delete publicSession?.championName;
    delete publicSession?.matchResult;
    this.desired = {
      callModeActive,
      isDeafened,
      activity,
      sceneZone,
      gameName: normalizedGameName,
      gameIconDataUrl: normalizedGameIconDataUrl,
      gameSession: publicSession,
      gameMatchKey,
      gameMatchResult,
      gameChampionName: publicSession?.phase === "in-game" ? gameChampionName : undefined,
      musicActivity,
      key,
    };
    void this.publish();
  }

  /**
   * Older relays treated an omitted gameName as an explicit clear. Preserve
   * the latest complete presence snapshot when sending mute/profile patches so
   * those patches cannot truncate game timing before the relay is upgraded.
   */
  enrichPartialMessage(message: MemberStateMessage): MemberStateMessage {
    const desired = this.desired;
    if (!desired) return { ...message, applicationAudioName: this.applicationAudioName };
    return {
      applicationAudioName: this.applicationAudioName,
      ...message,
      isDeafened: message.isDeafened ?? desired.isDeafened,
      callModeActive: message.callModeActive ?? desired.callModeActive,
      activity: message.activity ?? desired.activity,
      sceneZone: message.sceneZone ?? desired.sceneZone,
      gameName: message.gameName ?? desired.gameName ?? "",
      gameIconDataUrl: message.gameIconDataUrl ?? desired.gameIconDataUrl ?? null,
      gameSession:
        message.gameSession === undefined ? (desired.gameSession ?? null) : message.gameSession,
      gameMatchKey: message.gameSession === undefined ? desired.gameMatchKey : message.gameMatchKey,
      gameMatchResult:
        message.gameSession === undefined ? desired.gameMatchResult : message.gameMatchResult,
      gameChampionName:
        message.gameSession === undefined
          ? (desired.gameChampionName ?? null)
          : message.gameChampionName,
      musicActivity: message.musicActivity ?? desired.musicActivity ?? null,
    };
  }

  async publish(): Promise<void> {
    const desired = this.desired;
    if (
      !desired ||
      !this.options.canPublish() ||
      this.lastPublishedKey === desired.key ||
      this.pendingKey
    ) {
      return;
    }

    const publicationGeneration = this.generation;
    this.pendingKey = desired.key;
    const sent = await this.options.send({
      applicationAudioName: this.applicationAudioName,
      type: "member_state",
      roomId: this.options.roomId,
      peerId: this.options.peerId,
      isDeafened: desired.isDeafened,
      callModeActive: desired.callModeActive,
      activity: desired.activity,
      sceneZone: desired.sceneZone,
      gameName: desired.gameName ?? "",
      gameIconDataUrl: desired.gameIconDataUrl ?? null,
      gameSession: desired.gameSession ?? null,
      gameMatchKey: desired.gameMatchKey,
      gameMatchResult: desired.gameMatchResult,
      gameChampionName: desired.gameChampionName ?? null,
      musicActivity: desired.musicActivity ?? null,
    });

    if (publicationGeneration !== this.generation) return;
    if (this.pendingKey === desired.key) this.pendingKey = undefined;
    if (sent) this.lastPublishedKey = desired.key;
    if (this.desired?.key !== desired.key) void this.publish();
  }
}
