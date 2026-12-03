import {
  MAX_ROOM_COLLECTION_IMAGE_LENGTH,
  MAX_ROOM_COLLECTION_TEXT_LENGTH,
  type RoomCollectionItem,
  type RoomGameLibraryEntry,
  type RoomGameLibraryPage,
  type SceneReaction,
} from "@private-voice/shared";
import type { SignalEnvelope } from "@private-voice/signaling";
import { serverBuildSupportsDailyRoomReports } from "./serverCapabilities";

interface RoomSocialTransportOptions {
  roomId: string;
  peerId: string;
  getNickname: () => string;
  canSend: () => boolean;
  getServerBuildNumber?: () => string | undefined;
  send: (payload: SignalEnvelope) => Promise<void>;
}

/** Sends collection, knock and scene-reaction commands that accompany room chat. */
export class RoomSocialTransport {
  private libraryRequest?: Promise<RoomGameLibraryEntry[] | undefined>;
  private receiveLibraryPage?: (page: RoomGameLibraryPage) => void;

  constructor(private readonly options: RoomSocialTransportOptions) {}

  async requestDailyRoomReports(targetRoomId: string, gameLibraryAfter?: string): Promise<boolean> {
    this.assertConnected();
    if (!serverBuildSupportsDailyRoomReports(this.options.getServerBuildNumber?.())) return false;
    await this.options.send({
      type: "request_daily_room_reports",
      roomId: this.options.roomId,
      peerId: this.options.peerId,
      targetRoomId,
      gameLibraryAfter,
    });
    return true;
  }

  requestGameLibrary(): Promise<RoomGameLibraryEntry[] | undefined> {
    this.libraryRequest ??= this.readGameLibrary().finally(() => {
      this.libraryRequest = undefined;
    });
    return this.libraryRequest;
  }

  acceptGameLibraryPage(targetRoomId: string, page: RoomGameLibraryPage): void {
    if (targetRoomId === this.options.roomId) this.receiveLibraryPage?.(page);
  }

  private async readGameLibrary(): Promise<RoomGameLibraryEntry[] | undefined> {
    const games: RoomGameLibraryEntry[] = [];
    let after = "";
    while (true) {
      let timer: number | undefined;
      let page: RoomGameLibraryPage | undefined;
      try {
        page = await new Promise<RoomGameLibraryPage | undefined>((resolve) => {
          this.receiveLibraryPage = resolve;
          timer = window.setTimeout(() => resolve(undefined), 4_000);
          void this.requestDailyRoomReports(this.options.roomId, after).then(
            (sent) => {
              if (!sent) resolve(undefined);
            },
            () => resolve(undefined),
          );
        });
      } finally {
        window.clearTimeout(timer);
        this.receiveLibraryPage = undefined;
      }
      if (!page) return undefined;
      games.push(...page.games);
      if (page.nextAfter === undefined) return games;
      if (page.nextAfter <= after || page.nextAfter !== page.games.at(-1)?.name) return undefined;
      after = page.nextAfter;
    }
  }

  async recall(messageId: string): Promise<void> {
    this.assertConnected();
    await this.options.send({ type: "chat_recall", roomId: this.options.roomId, messageId });
  }

  async addCollection(
    kind: RoomCollectionItem["kind"],
    title: string,
    content: string,
  ): Promise<void> {
    this.assertConnected();
    await this.options.send({
      type: "room_collection_add",
      roomId: this.options.roomId,
      kind,
      title: title.trim().slice(0, 80),
      content: content
        .trim()
        .slice(
          0,
          kind === "image" ? MAX_ROOM_COLLECTION_IMAGE_LENGTH : MAX_ROOM_COLLECTION_TEXT_LENGTH,
        ),
    });
  }

  async removeCollection(itemId: string): Promise<void> {
    this.assertConnected();
    await this.options.send({
      type: "room_collection_remove",
      roomId: this.options.roomId,
      itemId,
    });
  }

  async knock(): Promise<void> {
    this.assertConnected();
    await this.options.send({
      type: "knock_event",
      roomId: this.options.roomId,
      peerId: this.options.peerId,
      nickname: this.options.getNickname(),
      createdAt: new Date().toISOString(),
    });
  }

  async react(targetPeerId: string, emoji: SceneReaction["emoji"]): Promise<void> {
    this.assertConnected();
    await this.options.send({
      type: "scene_reaction",
      roomId: this.options.roomId,
      peerId: this.options.peerId,
      targetPeerId,
      emoji,
      createdAt: new Date().toISOString(),
    });
  }

  private assertConnected(): void {
    if (!this.options.canSend()) throw new Error("signaling_not_connected");
  }
}
