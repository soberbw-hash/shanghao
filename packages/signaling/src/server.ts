import { RATE_LIMITS, signalRateLimitKey } from "./signaling-rate-limits";
import { IceConfigHttpController } from "./ice-config-http-controller";
import { normalizeMemberActivity } from "./member-activity-update";
import { TemporaryRoomRuntime } from "./temporary-room-runtime";
import { RoomChronicleController } from "./room-chronicle-controller";
import { RoomReplayController } from "./room-replay-controller";
import { temporaryRuntimeOptions } from "./temporary-runtime-options";
import { createRoomSnapshot, createChannelCounts } from "./room-snapshot";
import { createSignalingStorage } from "./signaling-storage";
import { PersonalAlmanacStore } from "./personal-almanac-store";
import { personalAlmanacLine, roomChronicleAdvice } from "./room-chronicle-almanac";
import { sendSignalingHealth } from "./signaling-health";
import { isTemporaryRoomSessionId } from "../../shared/src/types/temporary-room.types";
import { buildRoomCollectionSnapshots } from "./room-collection-snapshots";
import { buildIceServersForPeer } from "./signaling-ice-config";
import { EventEmitter } from "node:events";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server as HttpServer } from "node:http";

import {
  APP_BUILD_NUMBER,
  APP_PROTOCOL_VERSION,
  CLASSIC_ROOM_AVATAR_IDS,
  DEFAULT_CHANNEL_ID,
  HEARTBEAT_INTERVAL_MS,
  LEGACY_ROOM_AVATAR_IDS,
  MAX_ROOM_COLLECTION_IMAGE_LENGTH,
  MAX_ROOM_COLLECTION_TEXT_LENGTH,
  type RoomCollectionItem,
} from "@private-voice/shared";
import { WebSocket, WebSocketServer, type RawData } from "ws";

import { handleRecordingRecap } from "./recording-recap-handler";
import { RoomMemoryRuntime } from "./room-memory-runtime";
import type {
  AudioChunkMessage,
  AudioPathStateMessage,
  AudioResyncAckMessage,
  AudioResyncRequestMessage,
  AvatarUpdateMessage,
  ChatMessage,
  ChatAckMessage,
  ChatRejectedMessage,
  ChatRecallMessage,
  ChatHistoryMessage,
  RoomCollectionAddMessage,
  RoomCollectionRemoveMessage,
  ErrorMessage,
  IceCandidateMessage,
  JoinChannelMessage,
  JoinAckMessage,
  LeaveChannelMessage,
  MemberStateMessage,
  KnockEventMessage,
  PeerAnswerMessage,
  PeerOfferMessage,
  PeerRestartRequestMessage,
  RequestSnapshotMessage,
  RequestDailyRoomReportsMessage,
  PublishRecordingRecapMessage,
  ScreenFrameMessage,
  ScreenPathStateMessage,
  ScreenShareStateMessage,
  SceneReactionMessage,
  ServerChatMessage,
  SignalEnvelope,
} from "./protocol";
import { isSignalEnvelope } from "./protocol";
import { ChatHistoryStore } from "./chat-history-store";
import { RoomCollectionStore } from "./room-collection-store";
import { RoomManager } from "./room-manager";
import {
  assignRoomAvatar,
  getOccupiedAvatarIds,
  getAvailableAvatarIds,
  resolveSceneZone,
  normalizeAvatar,
} from "./room-member-placement";
import { SessionTokenStore } from "./session-token-store";
import type { DailyRoomReportStore } from "./daily-room-report-store";
import { sendDailyRoomReports } from "./daily-room-commentary-service";
import { createSignalingSender } from "./signaling-send";
import { CloudAiRuntime } from "./cloud-ai-runtime";
import { AccountHttpController } from "./account-http-controller";
import { PhoneMicBridge } from "./phone-mic-bridge";
import { mediaClientCompatibilityError } from "./media-client-compatibility";
import { PrivateRoomDirectory, PrivateRoomError } from "./private-room-directory";
import { PrivateRoomHttpController } from "./private-room-http-controller";
import { syncAccountProfileAcrossRooms } from "./account-room-profile-sync";
import {
  CloudBaseAccountService,
  SupabaseAccountService,
  type AccountBackend,
  type VerifiedAccountIdentity,
} from "./account-service";

export interface SignalingServerOptions {
  chronicleServices?: Pick<CloudAiRuntime, "speechService" | "textService">;
  temporaryReplicaRequest?: ConstructorParameters<typeof TemporaryRoomRuntime>[0]["replicaRequest"];
  temporaryCommit?: (sessionId: string) => Promise<void>;
  temporaryIceServers?: () => import("./protocol").IceServerConfig[];
  temporaryOnly?: boolean;
  temporaryAuthorityId?: string;
  httpServer?: HttpServer;
  host?: string;
  port?: number;
  roomName: string;
  packageVersion?: string;
  logger?: (message: string, context?: Record<string, unknown>) => void;
  requiredClientVersion?: string;
  accountBackend?: AccountBackend;
  dailyRoomReportFile?: string;
  privateRoomFile?: string;
}
const MAX_SIGNALING_PAYLOAD_BYTES = 256 * 1024;
const MAX_PENDING_AUTH_MESSAGES = 4;
const MAX_PENDING_AUTH_PAYLOAD_BYTES = MAX_SIGNALING_PAYLOAD_BYTES;
const CHAT_HISTORY_PAYLOAD_BUDGET_BYTES = MAX_SIGNALING_PAYLOAD_BYTES - 8 * 1024;
const MAX_AUDIO_CHUNK_BYTES = 96 * 1024;
const MAX_SCREEN_FRAME_BYTES = 220 * 1024;
const MAX_INVALID_MESSAGES = 3;
const MAX_GLOBAL_CONNECTIONS = Math.max(5, Number(process.env.MAX_CONNECTIONS ?? 100) || 100);
const SERVER_ONLY_MESSAGE_TYPES = new Set([
  "pong",
  "join_ack",
  "room_snapshot",
  "channel_snapshot",
  "chat_history",
  "chat_ack",
  "chat_rejected",
  "channel_counts",
  "daily_room_reports",
  "recording_recap_published",
  "room_collection_snapshot",
  "chronicle_history",
  "chronicle_archive",
  "avatar_update",
  "cloud_ai_response",
  "error",
]);

interface SocketSession {
  roomId: string;
  peerId: string;
  invalidMessages: number;
  rateWindows: Map<string, { startedAt: number; count: number }>;
}

type SocketIdentity = ({ kind: "account" } & VerifiedAccountIdentity) | { kind: "guest" };

export class SignalingServer extends EventEmitter {
  private readonly chronicle = new RoomChronicleController();
  private readonly replay = new RoomReplayController();
  private readonly socketAddresses = new WeakMap<WebSocket, string>();
  private readonly temporary: TemporaryRoomRuntime;
  private readonly roomManager = new RoomManager();
  private readonly httpServer: HttpServer;
  private readonly wss: WebSocketServer;
  private readonly phoneMicBridge: PhoneMicBridge;
  private readonly roomName: string;
  private readonly logger?: SignalingServerOptions["logger"];
  private heartbeatTimer?: NodeJS.Timeout;
  private audioServerSequence = 0;
  private readonly sender: ReturnType<typeof createSignalingSender>;
  private readonly sessions = new WeakMap<WebSocket, SocketSession>();
  private readonly invalidMessages = new WeakMap<WebSocket, number>();
  private readonly chatHistory: Promise<ChatHistoryStore>;
  private readonly roomCollection: Promise<RoomCollectionStore>;
  private readonly dailyRoomReports: Promise<DailyRoomReportStore>;
  private readonly sessionTokens = new SessionTokenStore();
  private readonly iceConfigHttp = new IceConfigHttpController((request) =>
    this.isAuthorizedHttpRequest(request),
  );
  private readonly cloudAi: CloudAiRuntime;
  private readonly accountBackend: AccountBackend;
  private readonly accountHttp: AccountHttpController;
  private readonly socketIdentities = new WeakMap<WebSocket, SocketIdentity>();
  private readonly roomDirectory: Promise<PrivateRoomDirectory>;
  private directory?: PrivateRoomDirectory;
  private readonly privateRoomHttp: PrivateRoomHttpController;
  private readonly roomMemories: RoomMemoryRuntime;
  constructor(private readonly options: SignalingServerOptions) {
    super();
    this.roomName = options.roomName;
    this.logger = options.logger;
    this.sender = createSignalingSender(MAX_SIGNALING_PAYLOAD_BYTES, this.logger);
    this.temporary = new TemporaryRoomRuntime({
      ...temporaryRuntimeOptions(options),
      evict: (roomId, peerId) => this.evictPeer(roomId, peerId, "temporary_room_ended"),
      changed: (roomId, room) => {
        this.temporary.synchronizeMedia(this.roomManager, roomId);
        this.broadcastSnapshot(roomId);
        this.emit("temporaryRoom", roomId, room);
      },
    });
    const stores = createSignalingStorage(options, this.logger);
    this.chatHistory = stores.chatHistory;
    this.roomCollection = stores.roomCollection;
    this.dailyRoomReports = stores.dailyRoomReports;
    const accountProvider = (process.env.SHANGHAO_ACCOUNT_PROVIDER ?? process.env.ACCOUNT_PROVIDER)
      ?.trim()
      .toLowerCase();
    this.accountBackend =
      options.accountBackend ??
      (accountProvider === "cloudbase"
        ? CloudBaseAccountService.fromEnvironment(this.logger)
        : SupabaseAccountService.fromEnvironment(this.logger));
    const privateRoomFile = stores.privateRoomFile;
    const almanacDirectory = options.temporaryOnly
      ? undefined
      : process.env.PERSONAL_ALMANAC_DIRECTORY?.trim() ||
        (privateRoomFile ? `${privateRoomFile}.almanac` : undefined);
    this.accountHttp = new AccountHttpController(
      this.accountBackend,
      this.logger,
      (profile) =>
        syncAccountProfileAcrossRooms(this.roomManager, profile, (roomId) =>
          this.broadcastSnapshot(roomId),
        ),
      almanacDirectory
        ? {
            store: new PersonalAlmanacStore(almanacDirectory),
            line: async (userId, date, profile, roll, roomId) => {
              const reports = await this.dailyRoomReports;
              const now = Date.parse(`${date}T20:00:00+08:00`);
              const games = reports.getFamiliarAccountGames(userId, now);
              const peers = roomId
                ? this.roomManager.getRoom(roomId)?.peers.listConnectedPeers()
                : undefined;
              const isInRoom = peers?.some((peer) => peer.userId === userId);
              const recent =
                roomId && isInRoom
                  ? reports
                      .getChronicleDates(roomId, now)
                      .slice(0, 7)
                      .map(({ date }) => reports.getChronicleDay(roomId, now, date))
                  : [];
              return personalAlmanacLine(
                profile,
                roll,
                games,
                roomChronicleAdvice(date, recent, {}),
              );
            },
          }
        : undefined,
    );
    const isSecureRequest = (request: IncomingMessage) =>
      this.accountHttp.isSecure(request) || this.accountHttp.insecureDevelopmentConnection;
    this.roomDirectory = PrivateRoomDirectory.open(privateRoomFile).then((directory) => {
      this.directory = directory;
      return directory;
    });
    // Startup propagates the error; attach a handler immediately to avoid an unhandled rejection.
    void this.roomDirectory.catch(() => undefined);
    this.roomMemories = new RoomMemoryRuntime(
      this.roomDirectory,
      this.accountBackend,
      (roomId, userId) =>
        this.roomManager
          .getRoom(roomId)
          ?.peers.listConnectedPeers()
          .some((peer) => peer.userId === userId) ?? false,
      isSecureRequest,
      privateRoomFile ? `${privateRoomFile}.memory.json` : undefined,
      {
        isConfigured: () => this.cloudAi?.textService.isConfigured() ?? false,
        execute: (request, signal) => this.cloudAi.textService.execute(request, signal),
      },
      options.temporaryOnly ? undefined : this.dailyRoomReports,
    );
    this.cloudAi = new CloudAiRuntime(
      this.dailyRoomReports,
      this.logger,
      (roomId) => this.roomMemories.context(roomId),
      options.temporaryOnly
        ? undefined
        : process.env.CLOUD_AI_CONFIG_FILE ||
            (privateRoomFile ? `${privateRoomFile}.ai-providers.json` : undefined),
    );
    this.cloudAi.configureHttp(this.accountBackend, isSecureRequest);
    this.chronicle.configure(
      options.chronicleServices ?? this.cloudAi,
      (roomId, chronicleStopped) => this.broadcastSnapshot(roomId, chronicleStopped),
      this.dailyRoomReports,
      (roomId) => this.roomMemories.speakerNames(roomId),
    );
    this.privateRoomHttp = new PrivateRoomHttpController(
      this.roomDirectory,
      this.accountBackend,
      {
        count: (roomId) => this.roomManager.getConnectedPeerCount(roomId),
        changed: (metadata) => {
          const room = this.roomManager.getRoom(metadata.roomId);
          if (room) {
            room.roomName = metadata.name;
            room.privateRoom = metadata;
            this.broadcastSnapshot(room.roomId);
          }
        },
        deleted: (roomId) => {
          for (const peer of this.roomManager.getRoom(roomId)?.peers.listPeers() ?? [])
            this.evictPeer(roomId, peer.id, "room_not_found");
        },
        kick: (roomId, peerId, ownerId) => {
          const peer = this.roomManager.getRoom(roomId)?.peers.getPeer(peerId);
          if (!peer || peer.userId === ownerId) throw new PrivateRoomError("room_invalid_request");
          this.evictPeer(roomId, peerId, "room_removed");
        },
        banned: (roomId, userId) => {
          for (const peer of this.roomManager.getRoom(roomId)?.peers.listPeers() ?? [])
            if (peer.userId === userId) this.evictPeer(roomId, peer.id, "room_banned");
        },
      },
      isSecureRequest,
    );
    this.httpServer = options.httpServer ?? createServer();
    this.httpServer.on(
      "request",
      (request, response) => void this.handleHttpRequest(request, response),
    );
    this.phoneMicBridge = new PhoneMicBridge(
      (id) => buildIceServersForPeer(id) ?? [],
      async (token) =>
        !!(this.accountBackend.configured && (await this.accountBackend.verifyAccessToken(token))),
    );
    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: options.temporaryOnly ? 2 * 1024 * 1024 : MAX_SIGNALING_PAYLOAD_BYTES,
    });
    this.phoneMicBridge.attachToServer(this.httpServer, this.wss, !options.temporaryOnly);
    this.wss.on("connection", (socket, request) => {
      if (!this.isAuthorizedRequest(request.url)) {
        socket.close(4401, "unauthorized");
        return;
      }
      if (this.wss.clients.size > MAX_GLOBAL_CONNECTIONS) {
        socket.close(4429, "server_busy");
        return;
      }
      void this.authorizeSocket(socket, request);
    });
  }
  private async handleHttpRequest(
    request: IncomingMessage,
    response: import("node:http").ServerResponse,
  ): Promise<void> {
    if (this.options.temporaryOnly) {
      this.temporary.serveHttp(request, response);
      return;
    }
    if (await this.phoneMicBridge.serveHttpRequest(request, response)) return;
    if (await this.accountHttp.handle(request, response)) return;
    if (await this.cloudAi.handleHttp(request, response)) return;
    if (await this.roomMemories.handle(request, response)) return;
    if (await this.privateRoomHttp.handle(request, response)) return;

    const contentLength = Number(request.headers["content-length"] ?? 0);
    if (Number.isFinite(contentLength) && contentLength > 8 * 1024) {
      response.writeHead(413, { "content-type": "text/plain; charset=utf-8" });
      response.end("Payload too large");
      request.destroy();
      return;
    }
    if (request.url?.startsWith("/health")) {
      const stats = this.roomManager.getStats();
      sendSignalingHealth(response, {
        roomName: this.roomName,
        packageVersion: this.options.packageVersion,
        activeRooms: stats.activeRooms,
        connectedPeers: stats.connectedPeers,
        phoneMicSessions: this.phoneMicBridge.activeSessions,
        maxRoomMembers: this.roomManager.getMaxRoomMembers(),
        occupiedAvatarIds: [...getOccupiedAvatarIds(this.roomManager.getRoom(DEFAULT_CHANNEL_ID))],
        droppedRealtimeMessages: this.sender.droppedRealtimeMessages,
        cloudAiConfigured: this.cloudAi.isConfigured(),
        accountConfigured: this.accountBackend.configured,
        guestAllowed: this.accountHttp.guestAllowed,
      });
      return;
    }

    if (this.iceConfigHttp.handle(request, response)) return;

    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("ShangHao signaling server");
  }

  /** Trusted host-only seam; never a socket command or renderer capability. */
  get temporaryCoordinator() {
    return this.temporary.coordinator;
  }
  refreshTemporaryRoom = (id: string): void => this.temporary.changed(id);

  private async authorizeSocket(socket: WebSocket, request: IncomingMessage): Promise<void> {
    this.socketAddresses.set(socket, request.socket.remoteAddress ?? "unknown");
    const connectionUrl = new URL(request.url ?? "/", "http://localhost");
    const temporaryEndpoint = this.temporary.acceptsUrl(connectionUrl);
    if (this.options.temporaryOnly && !temporaryEndpoint) {
      socket.close(4403, "temporary_endpoint_required");
      return;
    }
    if (temporaryEndpoint) {
      if (!this.accountHttp.isSecure(request) && !this.accountHttp.insecureDevelopmentConnection) {
        socket.close(4403, "temporary_secure_connection_required");
        return;
      }
      this.temporary.markEndpoint(socket, connectionUrl, request.socket.remoteAddress);
      this.socketIdentities.set(socket, { kind: "guest" });
      this.handleConnection(socket);
      return;
    }
    const pendingMessages: RawData[] = [];
    let pendingPayloadBytes = 0;
    const queuePendingMessage = (raw: RawData): void => {
      pendingPayloadBytes += Buffer.byteLength(raw.toString(), "utf8");
      if (
        pendingMessages.length >= MAX_PENDING_AUTH_MESSAGES ||
        pendingPayloadBytes > MAX_PENDING_AUTH_PAYLOAD_BYTES
      ) {
        socket.off("message", queuePendingMessage);
        socket.close(4400, "auth_message_overflow");
        return;
      }
      pendingMessages.push(raw);
    };
    const stopQueueing = (): void => {
      socket.off("message", queuePendingMessage);
    };

    // CloudBase token verification requires network requests. The renderer sends its join
    // request as soon as WebSocket.open fires, so listen immediately and replay that request
    // after the account identity has been verified instead of silently dropping it.
    socket.on("message", queuePendingMessage);
    const authorization = request.headers.authorization?.trim() ?? "";
    const accessToken = authorization.toLowerCase().startsWith("bearer ")
      ? authorization.slice(7).trim()
      : "";
    if (accessToken && this.accountBackend.configured) {
      const startedAt = Date.now();
      try {
        const identity = await this.accountBackend.verifyAccessToken(accessToken);
        stopQueueing();
        if (socket.readyState !== WebSocket.OPEN) return;
        this.socketIdentities.set(socket, { kind: "account", ...identity });
        this.handleConnection(socket);
        for (const raw of pendingMessages) this.handleSocketMessage(socket, raw);
        this.logger?.("account websocket authorized", {
          userId: identity.userId,
          durationMs: Date.now() - startedAt,
          replayedMessages: pendingMessages.length,
        });
        return;
      } catch (error) {
        stopQueueing();
        this.logger?.("account websocket authorization failed", {
          durationMs: Date.now() - startedAt,
          error: error instanceof Error ? error.message : "unknown_error",
        });
        socket.close(4401, "invalid_access_token");
        return;
      }
    }
    stopQueueing();
    if (this.accountHttp.guestAllowed) {
      this.socketIdentities.set(socket, { kind: "guest" });
      this.handleConnection(socket);
      return;
    }
    socket.close(4401, "account_required");
  }

  async listen(): Promise<number> {
    await this.roomDirectory;
    const send = this.safeSend.bind(this);
    if (!this.options.temporaryOnly)
      await this.chronicle.startHistory(this.roomManager, this.dailyRoomReports, send);
    const preferredPort = this.options.port ?? 0;
    try {
      await this.listenOnPort(preferredPort);
    } catch (error) {
      if (
        preferredPort !== 0 &&
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "EADDRINUSE"
      ) {
        this.logger?.("preferred signaling port occupied, falling back", {
          preferredPort,
        });
        await this.listenOnPort(0);
      } else {
        throw error;
      }
    }

    this.roomMemories.startChronicleMemory();
    this.heartbeatTimer = setInterval(() => {
      this.temporary.sweep();
      for (const stale of this.roomManager.collectStalePeers()) {
        const peer = this.roomManager.getRoom(stale.roomId)?.peers.getPeer(stale.peerId);
        this.sessionTokens.invalidate(stale.roomId, stale.peerId);
        this.roomManager.removePeer(stale.roomId, stale.peerId);
        if (peer && !isTemporaryRoomSessionId(stale.roomId)) {
          void this.dailyRoomReports.then((store) =>
            store.recordLeave(
              stale.roomId,
              peer.profileId || stale.peerId,
              peer.nickname,
              this.roomManager.getConnectedPeerCount(stale.roomId),
            ),
          );
        }
        this.broadcastSnapshot(stale.roomId);
      }
    }, HEARTBEAT_INTERVAL_MS);

    const address = this.httpServer.address();
    const listeningPort = address && typeof address === "object" ? address.port : preferredPort;

    this.logger?.("signaling server listening", { port: listeningPort });
    return listeningPort;
  }
  async close(): Promise<void> {
    this.chronicle.dispose();
    this.replay.consent.clear();
    clearInterval(this.heartbeatTimer);

    for (const client of this.wss.clients) {
      client.close();
    }
    this.phoneMicBridge.close();

    await (await this.chatHistory).flush();
    await (await this.roomCollection).flush();
    await (await this.dailyRoomReports).flush();
    await (await this.roomDirectory).flush();
    await this.temporary.flush();
    await this.roomMemories.close();
    this.sessionTokens.clear();

    await new Promise<void>((resolve, reject) => {
      this.httpServer.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  private async listenOnPort(port: number): Promise<void> {
    if (this.options.host) return this.listenOnHost(port, this.options.host);
    try {
      await this.listenOnHost(port, "::");
      this.logger?.("signaling server bound on dual-stack host", { host: "::", port });
    } catch (error) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? (error as { code?: string }).code
          : undefined;

      if (code !== "EAFNOSUPPORT" && code !== "EADDRNOTAVAIL") {
        throw error;
      }

      this.logger?.("ipv6 dual-stack bind unavailable, falling back to ipv4", {
        port,
        code,
      });
      await this.listenOnHost(port, "0.0.0.0");
    }
  }

  private async listenOnHost(port: number, host: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const handleError = (error: Error) => {
        this.httpServer.off("listening", handleListening);
        reject(error);
      };

      const handleListening = () => {
        this.httpServer.off("error", handleError);
        resolve();
      };

      this.httpServer.once("error", handleError);
      this.httpServer.once("listening", handleListening);
      this.httpServer.listen({
        port,
        host,
        ipv6Only: false,
      });
    });
  }

  private isAuthorizedRequest(requestUrl?: string): boolean {
    if (this.options.temporaryOnly) return true;
    const expectedToken = process.env.RELAY_ACCESS_TOKEN?.trim();
    if (!expectedToken) return true;

    try {
      const suppliedToken =
        new URL(requestUrl ?? "/", "ws://localhost").searchParams.get("token") ?? "";
      const expected = Buffer.from(expectedToken, "utf8");
      const supplied = Buffer.from(suppliedToken, "utf8");
      return expected.length === supplied.length && timingSafeEqual(expected, supplied);
    } catch {
      return false;
    }
  }

  private isAuthorizedHttpRequest(request: IncomingMessage): boolean {
    const expectedToken = process.env.RELAY_ACCESS_TOKEN?.trim();
    if (!expectedToken) return true;

    try {
      const authorization = request.headers.authorization?.trim() ?? "";
      const bearerToken = authorization.toLowerCase().startsWith("bearer ")
        ? authorization.slice(7).trim()
        : "";
      const queryToken = new URL(request.url ?? "/", "http://localhost").searchParams.get("token");
      const suppliedToken = bearerToken || queryToken || "";
      const expected = Buffer.from(expectedToken, "utf8");
      const supplied = Buffer.from(suppliedToken, "utf8");
      return expected.length === supplied.length && timingSafeEqual(expected, supplied);
    } catch {
      return false;
    }
  }

  private rejectInvalid(socket: WebSocket, code: string, message: string): void {
    const nextCount = (this.invalidMessages.get(socket) ?? 0) + 1;
    this.invalidMessages.set(socket, nextCount);
    const session = this.sessions.get(socket);
    if (session) session.invalidMessages = nextCount;
    this.logger?.("invalid signaling message", {
      code,
      invalidMessageCount: nextCount,
      roomId: session?.roomId,
      peerId: session?.peerId,
    });
    this.safeSend(socket, { type: "error", code, message });
    if (nextCount >= MAX_INVALID_MESSAGES) socket.close(4400, "too_many_invalid_messages");
  }

  private consumeRateLimit(socket: WebSocket, session: SocketSession, type: string): boolean {
    const limit = RATE_LIMITS[type];
    if (!limit) return true;

    const now = Date.now();
    const current = session.rateWindows.get(type);
    if (!current || now - current.startedAt >= limit.windowMs) {
      session.rateWindows.set(type, { startedAt: now, count: 1 });
      return true;
    }
    current.count += 1;
    if (current.count <= limit.limit) return true;

    if (type !== "chat_message") {
      this.safeSend(socket, {
        type: "error",
        code: "rate_limited",
        message: "Too many messages. Please slow down.",
      });
    }
    if (current.count > limit.limit * 2) socket.close(4429, "rate_limited");
    return false;
  }

  private handleConnection(socket: WebSocket): void {
    socket.on("message", (raw) => this.handleSocketMessage(socket, raw));

    socket.on("close", (code, reason) => {
      this.temporary.disconnect(socket);
      this.cloudAi.cancelSocket(socket);
      const session = this.sessions.get(socket);
      const roomId = session?.roomId;
      const peerId = session?.peerId;

      if (roomId && peerId) {
        const marked = this.roomManager.markSocketClosed(roomId, peerId, socket, code, reason);
        this.logger?.("peer socket closed", {
          roomId,
          peerId,
          code,
          reason: reason.toString(),
          reconnectGraceActive: marked,
        });
        if (marked) {
          this.sessionTokens.markDisconnected(roomId, peerId);
          this.broadcastSnapshot(roomId);
        }
      }
    });
  }

  private handleSocketMessage(socket: WebSocket, raw: RawData): void {
    if (this.temporary.isBridge(socket)) return;
    try {
      const payloadText = raw.toString();
      if (
        this.options.temporaryOnly &&
        this.temporary.handlePrivateReplica(
          socket,
          payloadText,
          this.socketAddresses.get(socket) ?? "unknown",
        )
      )
        return;
      if (Buffer.byteLength(payloadText, "utf8") > MAX_SIGNALING_PAYLOAD_BYTES) {
        this.rejectInvalid(
          socket,
          "payload_too_large",
          "Signaling message exceeds the 256KB limit.",
        );
        return;
      }
      const payload = JSON.parse(payloadText) as unknown;
      if (this.temporary.handle(socket, payload, this.socketAddresses.get(socket) ?? "unknown"))
        return;
      if (!isSignalEnvelope(payload)) {
        this.rejectInvalid(socket, "invalid_payload", "Invalid signaling message.");
        return;
      }
      this.handleSignal(socket, payload);
    } catch (error) {
      const message: ErrorMessage = {
        type: "error",
        code: "invalid_payload",
        message: error instanceof Error ? error.message : "Unknown signaling error",
      };
      this.rejectInvalid(socket, message.code, message.message);
    }
  }

  private handleSignal(socket: WebSocket, message: SignalEnvelope): void {
    if (message.type === "join_channel") {
      if (this.sessions.has(socket)) {
        this.rejectInvalid(socket, "already_joined", "Socket has already joined a channel.");
        return;
      }
      this.handleJoin(socket, message);
      return;
    }

    if (SERVER_ONLY_MESSAGE_TYPES.has(message.type)) {
      this.rejectInvalid(
        socket,
        "server_message_not_allowed",
        "Client cannot send this message type.",
      );
      return;
    }

    const session = this.sessions.get(socket);
    if (!session) {
      this.rejectInvalid(socket, "join_required", "Join the channel before sending messages.");
      return;
    }
    if (message.roomId && message.roomId !== session.roomId) {
      this.rejectInvalid(
        socket,
        "room_mismatch",
        "Message room does not match the socket session.",
      );
      return;
    }
    const withdrawingReplay =
      message.type === "replay_control" &&
      (message.action === "revoke" || message.action === "stop");
    if (
      !this.consumeRateLimit(socket, session, signalRateLimitKey(message)) &&
      !withdrawingReplay
    ) {
      if (message.type === "chronicle_audio") {
        this.safeSend(socket, {
          type: "chronicle_state",
          roomId: session.roomId,
          chunkId: message.chunkId,
          error: "chronicle_busy",
          state: this.chronicle.sessions.snapshot(session.roomId, session.peerId),
        });
      }
      if (message.type === "chronicle_archive_request") {
        this.safeSend(socket, {
          type: "chronicle_archive",
          roomId: session.roomId,
          requestId: message.requestId,
          complete: true,
          error: "chronicle_busy",
        });
      }
      if (message.type === "chat_message") {
        this.safeSend(socket, {
          type: "chat_rejected",
          roomId: session.roomId,
          peerId: session.peerId,
          clientMessageId: message.clientMessageId || `legacy:${randomUUID()}`,
          code: "rate_limited",
          message: "发送太快，请稍后重试。",
        });
      }
      return;
    }

    const authoritative = {
      ...message,
      roomId: session.roomId,
      peerId: session.peerId,
      ...(message.type === "audio_chunk" || message.type === "screen_frame"
        ? { sourcePeerId: session.peerId }
        : {}),
    } as SignalEnvelope;
    if (
      !this.temporary.authorizeMediaSignal(socket, session, message, (value) =>
        this.safeSend(socket, value),
      )
    )
      return;
    this.roomManager.getRoom(session.roomId)?.peers.updateHeartbeat(session.peerId);
    if (authoritative.type === "cloud_ai_request" || authoritative.type === "cloud_ai_cancel") {
      const identity = this.socketIdentities.get(socket);
      const budget =
        identity?.kind === "account"
          ? `account:${identity.userId}`
          : `guest:${this.socketAddresses.get(socket) ?? "unknown"}`;
      return void this.cloudAi.handleSignal(
        socket,
        authoritative,
        this.safeSend.bind(this, socket),
        budget,
      );
    }

    if (authoritative.type === "replay_control") {
      const room = this.roomManager.getRoom(session.roomId);
      this.replay.handle(
        session.roomId,
        session.peerId,
        room?.peers.listConnectedPeers().map((peer) => peer.id),
        authoritative,
        (target, response) => {
          const recipient = room?.peers.getPeer(target);
          if (recipient) this.safeSend(recipient.socket, response);
        },
      );
      return;
    }
    if (this.chronicle.dispatch(socket, authoritative, this.roomManager, this.safeSend.bind(this)))
      return;

    switch (authoritative.type) {
      case "leave_channel":
        this.handleLeave(socket, authoritative);
        return;
      case "heartbeat":
        this.roomManager.getRoom(authoritative.roomId)?.peers.updateHeartbeat(authoritative.peerId);
        this.safeSend(socket, {
          type: "pong",
          roomId: authoritative.roomId,
          peerId: authoritative.peerId,
          sentAt: authoritative.sentAt ?? Date.now(),
          serverTime: Date.now(),
        });
        return;
      case "request_snapshot":
        this.handleSnapshotRequest(socket, authoritative);
        return;
      case "request_daily_room_reports":
        void this.sendDailyRoomReports(socket, authoritative);
        return;
      case "publish_recording_recap":
        void this.publishRecordingRecap(socket, authoritative);
        return;
      case "peer_offer":
      case "peer_answer":
      case "peer_restart_request":
      case "ice_candidate":
      case "audio_path_state":
      case "screen_path_state":
        this.forwardPeerSignal(authoritative);
        return;
      case "member_state":
        this.handleMemberState(authoritative);
        return;
      case "chat_message":
        void this.acceptChatMessage(socket, authoritative);
        return;
      case "chat_recall":
        this.recallChatMessage(authoritative);
        return;
      case "room_collection_add":
        this.addRoomCollectionItem(authoritative);
        return;
      case "room_collection_remove":
        this.removeRoomCollectionItem(authoritative);
        return;
      case "knock_event":
        this.broadcastKnockEvent(authoritative);
        return;
      case "audio_chunk":
        this.broadcastAudioChunk(authoritative);
        return;
      case "audio_resync_request":
      case "audio_resync_ack":
        this.forwardAudioResync(authoritative);
        return;
      case "screen_frame":
        this.broadcastScreenFrame(authoritative);
        return;
      case "screen_share_state":
        this.broadcastScreenShareState(authoritative);
        return;
      case "scene_reaction":
        this.broadcastSceneReaction(authoritative);
        return;
      default:
        return;
    }
  }

  private handleJoin(socket: WebSocket, message: JoinChannelMessage): void {
    const temporaryRoom = isTemporaryRoomSessionId(message.roomId);
    let temporaryAdmission;
    try {
      temporaryAdmission = this.temporary.authorizeMediaJoin(socket, message);
    } catch {
      this.rejectInvalid(socket, "temporary_membership_required", "请先验证临时房间身份。");
      return;
    }
    const socketIdentity = this.socketIdentities.get(socket);
    if (!socketIdentity) {
      socket.close(4401, "identity_required");
      return;
    }
    const accountIdentity = socketIdentity.kind === "account" ? socketIdentity : undefined;
    const guestIdentity =
      temporaryAdmission?.member.deviceId ?? `guest:${message.profileId?.trim() || message.peerId}`;
    const authoritativeUserId = accountIdentity?.userId ?? guestIdentity;
    const authoritativeProfileId = accountIdentity?.userId ?? guestIdentity;
    const authoritativeNickname =
      temporaryAdmission?.member.profile.nickname ??
      accountIdentity?.displayName ??
      message.nickname;
    const compatibilityError = mediaClientCompatibilityError(
      message,
      this.options.requiredClientVersion?.trim() || process.env.REQUIRED_CLIENT_VERSION?.trim(),
    );
    if (compatibilityError) {
      this.safeSend(socket, compatibilityError);
      return;
    }
    let metadata: import("@private-voice/shared").PrivateRoomInfo | undefined;
    if (
      !temporaryRoom &&
      (message.roomId.startsWith("room_") || process.env.NODE_ENV === "production")
    ) {
      try {
        if (!accountIdentity) {
          socket.close(4401, "account_required");
          return;
        }
        metadata = this.directory!.assertCanJoin(message.roomId, accountIdentity.userId);
      } catch (error) {
        this.safeSend(socket, {
          type: "error",
          roomId: message.roomId,
          peerId: message.peerId,
          code: error instanceof PrivateRoomError ? error.code : "room_service_unavailable",
          message:
            error instanceof PrivateRoomError && error.code === "room_banned"
              ? "房主已禁止你加入。"
              : "房间已不存在。",
        });
        return;
      }
    }

    let existingRoom = this.roomManager.getRoom(message.roomId);
    const supersededProfilePeer = authoritativeProfileId
      ? existingRoom?.peers
          .listPeers()
          .find((peer) => peer.userId === authoritativeProfileId && peer.id !== message.peerId)
      : undefined;

    // A desktop restart creates a new peer id while retaining the stable profile id.
    // Replace the old grace-period session immediately so it cannot occupy a seat,
    // reserve an avatar, or participate in the next mesh negotiation as a ghost peer.
    if (supersededProfilePeer) {
      this.sessions.delete(supersededProfilePeer.socket);
      this.roomManager.removePeer(message.roomId, supersededProfilePeer.id);
      this.sessionTokens.invalidate(message.roomId, supersededProfilePeer.id);
      try {
        supersededProfilePeer.socket.close(4001, "profile_session_replaced");
      } catch {
        // The new profile session remains authoritative if the old socket already closed.
      }
      this.logger?.("superseded stale profile session", {
        roomId: message.roomId,
        profileId: authoritativeProfileId,
        previousPeerId: supersededProfilePeer.id,
        peerId: message.peerId,
      });
      existingRoom = this.roomManager.getRoom(message.roomId);
    }

    if (
      metadata &&
      !existingRoom?.peers.getPeer(message.peerId) &&
      !this.roomManager.canJoin(message.roomId)
    ) {
      // Reconnect grace preserves identity only while no new online member needs its seat.
      for (const peer of existingRoom?.peers.listPeers() ?? []) {
        if (peer.disconnectedAt) this.evictPeer(message.roomId, peer.id, "room_removed");
        if (this.roomManager.canJoin(message.roomId)) break;
      }
      existingRoom = this.roomManager.getRoom(message.roomId);
    }
    const existingPeer = existingRoom?.peers.getPeer(message.peerId);
    let sessionToken: string;
    if (existingPeer && !temporaryAdmission) {
      const tokenValidation = this.sessionTokens.resume(
        message.roomId,
        message.peerId,
        message.sessionToken,
      );
      if (tokenValidation.status !== "valid") {
        this.safeSend(socket, {
          type: "error",
          code:
            tokenValidation.status === "expired"
              ? "reconnect_session_expired"
              : "reconnect_session_invalid",
          roomId: message.roomId,
          peerId: message.peerId,
          message:
            tokenValidation.status === "expired"
              ? "重连凭证已过期，请重新进入频道。"
              : "无法验证本次重连，请稍后重新进入频道。",
        });
        return;
      }
      sessionToken = tokenValidation.sessionToken;
    } else {
      sessionToken = this.sessionTokens.issue(message.roomId, message.peerId);
    }
    if (!existingPeer && !this.roomManager.canJoin(message.roomId)) {
      this.sessionTokens.invalidate(message.roomId, message.peerId);
      const roomFullMessage: ErrorMessage = {
        type: "error",
        code: "room_full",
        roomId: message.roomId,
        peerId: message.peerId,
        message: "频道满了，最多 5 人同时语音。",
      };
      this.safeSend(socket, roomFullMessage);
      return;
    }

    const assignedAvatarId = assignRoomAvatar(
      existingRoom,
      message.peerId,
      message.avatarId,
      message.randomizeAvatar === true,
    );
    if (!assignedAvatarId) {
      if (!existingPeer) this.sessionTokens.invalidate(message.roomId, message.peerId);
      this.safeSend(socket, {
        type: "error",
        code: "room_full",
        roomId: message.roomId,
        peerId: message.peerId,
        message: "频道里的角色都在使用，请稍后再试。",
      });
      return;
    }
    if (!message.randomizeAvatar && !existingPeer && assignedAvatarId !== message.avatarId) {
      this.logger?.("avatar assigned automatically", {
        roomId: message.roomId,
        peerId: message.peerId,
        requestedAvatarId: message.avatarId,
        assignedAvatarId,
      });
    }

    this.sessions.set(socket, {
      roomId: message.roomId,
      peerId: message.peerId,
      invalidMessages: 0,
      rateWindows: new Map(),
    });
    if (existingPeer && existingPeer.socket !== socket) {
      try {
        existingPeer.socket.close(4001, "peer_reconnected");
      } catch {
        // The replacement socket remains authoritative even if the old socket is already gone.
      }
    }

    const assignedSceneZone = resolveSceneZone(
      existingRoom?.peers.listPeers().map((peer) => ({
        peerId: peer.id,
        sceneZone: peer.sceneZone,
        disconnectedAt: peer.disconnectedAt,
      })) ?? [],
      message.peerId,
      existingPeer?.sceneZone,
    );
    const room = this.roomManager.addPeer(message.roomId, metadata?.name ?? this.roomName, {
      id: message.peerId,
      userId: authoritativeUserId,
      username: accountIdentity?.username,
      displayName: authoritativeNickname,
      avatarUrl: accountIdentity?.avatarUrl,
      accountAvatarPresetId: accountIdentity?.accountAvatarPresetId,
      isGuest: !accountIdentity,
      profileId: existingPeer?.profileId ?? authoritativeProfileId,
      nickname: authoritativeNickname,
      ...normalizeAvatar(temporaryAdmission?.member.profile.avatarDataUrl),
      avatarId: assignedAvatarId,
      socket,
      isHost: temporaryAdmission?.room.adminMemberId === message.peerId,
      isMuted: existingPeer?.isMuted ?? false,
      isSpeaking: existingPeer?.isSpeaking ?? false,
      isDeafened: existingPeer?.isDeafened ?? false,
      callModeActive: existingPeer?.callModeActive ?? false,
      activity:
        assignedSceneZone === "restroomZone" ? "restroom" : (existingPeer?.activity ?? "idle"),
      sceneZone: assignedSceneZone,
      gameName: existingPeer?.gameName,
      gameIconDataUrl: existingPeer?.gameIconDataUrl,
      gameSession: existingPeer?.gameSession,
      gameChampionName: existingPeer?.gameChampionName,
      musicActivity: existingPeer?.musicActivity,
      applicationAudioName: existingPeer?.applicationAudioName,
      memberSessionId: randomUUID(),
      memberGeneration: (existingPeer?.memberGeneration ?? 0) + 1,
      joinedAt: existingPeer?.joinedAt ?? new Date().toISOString(),
      lastHeartbeatAt: Date.now(),
      disconnectedAt: undefined,
    });

    room.appVersion = message.appVersion;
    room.privateRoom = metadata;
    room.protocolVersion = APP_PROTOCOL_VERSION;
    room.buildNumber = APP_BUILD_NUMBER;
    this.logger?.(existingPeer ? "peer reconnected" : "peer joined", {
      roomId: message.roomId,
      peerId: message.peerId,
      memberCount: room.peers.listPeers().length,
    });
    if (!existingPeer && !temporaryRoom) {
      void this.dailyRoomReports.then((store) =>
        store.recordJoin(
          message.roomId,
          authoritativeUserId,
          authoritativeNickname,
          room.peers.listConnectedPeers().length,
        ),
      );
    }

    const joinAck: JoinAckMessage = {
      chronicleSupported: !temporaryRoom && !this.options.temporaryOnly,
      chronicleDay: temporaryRoom ? undefined : this.chronicle.day(),
      chronicleArchiveSupported:
        !temporaryRoom && !this.options.temporaryOnly && Boolean(this.chronicle.day()),
      replaySupported: !this.options.temporaryOnly,
      type: "join_ack",
      roomId: room.roomId,
      peerId: message.peerId,
      serverTime: Date.now(),
      revision: room.revision + 1,
      memberCount: room.peers.listPeers().length,
      sessionToken,
      appVersion: room.appVersion,
      protocolVersion: room.protocolVersion,
      buildNumber: room.buildNumber,
      iceServers: this.options.temporaryOnly
        ? (this.options.temporaryIceServers?.() ?? [])
        : buildIceServersForPeer(message.peerId),
    };
    this.safeSend(socket, joinAck);
    void this.sendChatHistory(socket, room.roomId);
    void this.sendRoomCollection(socket, room.roomId);
    this.broadcastSnapshot(message.roomId);
    if (temporaryAdmission) {
      this.sendAvatarsToPeer(socket, message.roomId);
      this.broadcastAvatarUpdate(message.roomId, message.peerId);
    }
    if (joinAck.chronicleDay) this.chronicle.sendHistory(socket, room.roomId);
  }

  private handleLeave(socket: WebSocket, message: LeaveChannelMessage): void {
    this.temporary.leave(socket, false);
    this.cloudAi.cancelSocket(socket);
    this.logger?.("peer left", { roomId: message.roomId, peerId: message.peerId });
    const peer = this.roomManager.getRoom(message.roomId)?.peers.getPeer(message.peerId);
    this.roomManager.removePeer(message.roomId, message.peerId);
    if (peer && !isTemporaryRoomSessionId(message.roomId)) {
      void this.dailyRoomReports.then((store) =>
        store.recordLeave(
          message.roomId,
          peer.profileId || message.peerId,
          peer.nickname,
          this.roomManager.getConnectedPeerCount(message.roomId),
        ),
      );
    }
    this.sessionTokens.invalidate(message.roomId, message.peerId);
    this.sessions.delete(socket);
    this.broadcastSnapshot(message.roomId);
  }

  private evictPeer(roomId: string, peerId: string, code: string): void {
    const peer = this.roomManager.getRoom(roomId)?.peers.getPeer(peerId);
    if (!peer) return;
    this.safeSend(peer.socket, {
      type: "error",
      roomId,
      peerId,
      code,
      message:
        code === "room_banned"
          ? "房主已禁止你加入。"
          : code === "room_removed"
            ? "你已被移出房间，可以稍后重新加入。"
            : "房间已不存在。",
    });
    this.handleLeave(peer.socket, { type: "leave_channel", roomId, peerId });
    peer.socket.close(4003, code);
  }

  private handleMemberState(message: MemberStateMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    if (!room) {
      return;
    }
    if (message.avatarId && getOccupiedAvatarIds(room, message.peerId).has(message.avatarId)) {
      const author = room.peers.getPeer(message.peerId);
      const availableAvatarIds = getAvailableAvatarIds(
        room,
        message.peerId,
        LEGACY_ROOM_AVATAR_IDS,
      ).slice(0, 5);
      this.logger?.("avatar update rejected", {
        roomId: message.roomId,
        peerId: message.peerId,
        avatarId: message.avatarId,
        availableAvatarIds,
      });
      if (author) {
        this.safeSend(author.socket, {
          type: "error",
          code: "avatar_taken",
          roomId: message.roomId,
          peerId: message.peerId,
          avatarId: message.avatarId,
          availableAvatarIds,
          message: "这个角色已经被朋友使用，请换一个角色。",
        });
      }
      return;
    }
    const normalizedSceneZone = message.sceneZone
      ? resolveSceneZone(
          room.peers.listPeers().map((peer) => ({
            peerId: peer.id,
            sceneZone: peer.sceneZone,
            disconnectedAt: peer.disconnectedAt,
          })),
          message.peerId,
          message.sceneZone,
        )
      : undefined;
    const activity = normalizedSceneZone === "restroomZone" ? "restroom" : message.activity;
    const {
      gameName: normalizedGameName,
      gameIconDataUrl: normalizedGameIconDataUrl,
      gameSession,
      gameChampionName,
      musicActivity: normalizedMusicActivity,
    } = normalizeMemberActivity(message, room.peers.getPeer(message.peerId)?.gameName);
    const author = room.peers.getPeer(message.peerId);
    const authoritativeNickname = author?.isGuest ? message.nickname : author?.displayName;
    room.peers.updateMemberState(message.peerId, {
      applicationAudioName: message.applicationAudioName?.trim().slice(0, 64),
      isMuted: message.isMuted,
      isSpeaking: message.isSpeaking,
      isDeafened: message.isDeafened,
      callModeActive: message.callModeActive,
      activity,
      sceneZone: normalizedSceneZone,
      gameName: message.gameName === undefined ? undefined : (normalizedGameName ?? ""),
      gameIconDataUrl: normalizedGameIconDataUrl,
      gameSession,
      gameChampionName,
      musicActivity: normalizedMusicActivity,
      nickname: authoritativeNickname,
      avatarId: message.avatarId,
    });
    // member_state is a partial update. Speaking, mute and profile updates do
    // not carry gameName, so only an explicitly supplied gameName is allowed
    // to start, change or clear the persisted game session.
    if (
      !isTemporaryRoomSessionId(message.roomId) &&
      (message.gameName !== undefined || gameSession?.phase === "in-game")
    ) {
      const member = room.peers.getPeer(message.peerId);
      const identity = member?.profileId || message.peerId;
      const nickname = member?.nickname || "朋友";
      const now = Date.now();
      void this.dailyRoomReports.then((store) => {
        if (message.gameName !== undefined)
          store.recordGame(message.roomId, identity, nickname, normalizedGameName, now);
        if (gameSession?.phase === "in-game")
          store.recordLeagueMatch(
            message.roomId,
            identity,
            nickname,
            gameSession,
            message.gameMatchKey,
            now,
          );
      });
    }
    const needsAvatarSnapshot =
      message.avatarId !== undefined && !CLASSIC_ROOM_AVATAR_IDS.includes(message.avatarId);
    const payload: MemberStateMessage = {
      applicationAudioName: message.applicationAudioName?.trim().slice(0, 64),
      type: "member_state",
      roomId: message.roomId,
      peerId: message.peerId,
      isMuted: message.isMuted,
      isSpeaking: message.isSpeaking,
      isDeafened: message.isDeafened,
      callModeActive: message.callModeActive,
      activity,
      sceneZone: normalizedSceneZone,
      gameName: message.gameName === undefined ? undefined : (normalizedGameName ?? ""),
      gameIconDataUrl: normalizedGameIconDataUrl,
      gameSession,
      gameChampionName,
      musicActivity: normalizedMusicActivity,
      nickname: authoritativeNickname,
      // Old clients reject a member_state containing an unfamiliar avatar ID.
      avatarId: needsAvatarSnapshot ? undefined : message.avatarId,
    };
    for (const peer of room.peers.listConnectedPeers()) {
      this.safeSend(peer.socket, payload);
    }
    if (needsAvatarSnapshot) this.broadcastSnapshot(room.roomId);
  }

  private async acceptChatMessage(socket: WebSocket, message: ChatMessage): Promise<void> {
    const room = this.roomManager.getRoom(message.roomId);
    const author = message.peerId ? room?.peers.getPeer(message.peerId) : undefined;
    const content = message.content.trim().slice(0, 500);
    const clientMessageId = message.clientMessageId || `legacy:${randomUUID()}`;
    if (!room || !author || (!content && !message.image)) {
      const rejected: ChatRejectedMessage = {
        type: "chat_rejected",
        roomId: message.roomId,
        peerId: message.peerId,
        clientMessageId,
        code: room && author ? "invalid_chat" : "room_unavailable",
        message: room && author ? "消息内容无效。" : "当前房间不可用，请重连后重试。",
      };
      this.safeSend(socket, rejected);
      return;
    }

    const history = await this.temporary.history(message.roomId, this.chatHistory);
    const senderIdentity = author.profileId || author.id;
    const existing = history.findByClientMessageId(message.roomId, senderIdentity, clientMessageId);
    if (existing) {
      const ack: ChatAckMessage = {
        type: "chat_ack",
        roomId: message.roomId,
        peerId: author.id,
        clientMessageId: existing.clientMessageId,
        messageId: existing.id,
        acceptedAt: existing.createdAt,
        duplicate: true,
      };
      this.safeSend(socket, ack);
      return;
    }

    const storedMessage: ServerChatMessage = {
      id: randomUUID(),
      clientMessageId,
      peerId: author.id,
      senderProfileId: author.profileId,
      nickname: author.nickname,
      avatarId: author.avatarId,
      accountAvatarPresetId: author.accountAvatarPresetId,
      content,
      image: message.image,
      createdAt: new Date().toISOString(),
    };
    const payload: ChatMessage = {
      type: "chat_message",
      roomId: message.roomId,
      ...storedMessage,
    };

    history.append(message.roomId, storedMessage);
    if (!isTemporaryRoomSessionId(message.roomId))
      void this.dailyRoomReports.then((store) =>
        store.recordMessage(message.roomId, author.profileId || author.id, author.nickname),
      );

    for (const peer of room.peers.listConnectedPeers()) {
      this.safeSend(peer.socket, payload);
    }
    const ack: ChatAckMessage = {
      type: "chat_ack",
      roomId: message.roomId,
      peerId: author.id,
      clientMessageId: storedMessage.clientMessageId,
      messageId: storedMessage.id,
      acceptedAt: storedMessage.createdAt,
      duplicate: false,
    };
    this.safeSend(socket, ack);
    this.logger?.("chat accepted", {
      roomId: message.roomId,
      peerId: author.id,
      clientMessageId: storedMessage.clientMessageId,
      messageId: storedMessage.id,
      kind: storedMessage.image ? "image" : "text",
      payloadBytes: Buffer.byteLength(JSON.stringify(message), "utf8"),
    });
  }

  private async sendChatHistory(socket: WebSocket, roomId: string): Promise<void> {
    const storedMessages = (await this.temporary.history(roomId, this.chatHistory)).get(roomId);
    const messages: ServerChatMessage[] = [];
    for (let index = storedMessages.length - 1; index >= 0; index -= 1) {
      const storedMessage = storedMessages[index];
      if (!storedMessage) continue;
      const candidate = [storedMessage, ...messages];
      const candidateBytes = Buffer.byteLength(
        JSON.stringify({ type: "chat_history", roomId, messages: candidate }),
        "utf8",
      );
      if (candidateBytes > CHAT_HISTORY_PAYLOAD_BUDGET_BYTES) break;
      messages.unshift(storedMessage);
    }
    const payload: ChatHistoryMessage = {
      type: "chat_history",
      roomId,
      messages,
    };
    if (messages.length < storedMessages.length) {
      this.logger?.("chat history trimmed to signaling payload budget", {
        roomId,
        sent: messages.length,
        omitted: storedMessages.length - messages.length,
      });
    }
    this.safeSend(socket, payload);
  }

  private recallChatMessage(message: ChatRecallMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    const author = message.peerId ? room?.peers.getPeer(message.peerId) : undefined;
    if (!room || !author) return;

    void this.temporary.history(message.roomId, this.chatHistory).then((store) => {
      if (!store.remove(message.roomId, message.messageId, author.id)) return;
      const payload: ChatRecallMessage = {
        type: "chat_recall",
        roomId: message.roomId,
        peerId: author.id,
        messageId: message.messageId,
        recalledAt: new Date().toISOString(),
      };
      for (const peer of room.peers.listConnectedPeers()) {
        this.safeSend(peer.socket, payload);
      }
    });
  }

  private addRoomCollectionItem(message: RoomCollectionAddMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    const author = message.peerId ? room?.peers.getPeer(message.peerId) : undefined;
    const title = message.title?.trim().slice(0, 80);
    const content = message.content
      ?.trim()
      .slice(
        0,
        message.kind === "image"
          ? MAX_ROOM_COLLECTION_IMAGE_LENGTH
          : MAX_ROOM_COLLECTION_TEXT_LENGTH,
      );
    if (!room || !author || !message.kind || !title || !content) return;
    const item: RoomCollectionItem = {
      id: randomUUID(),
      kind: message.kind,
      title,
      content,
      createdByPeerId: author.id,
      createdByProfileId: author.profileId,
      createdByNickname: author.nickname,
      createdAt: new Date().toISOString(),
    };
    void this.temporary.collection(message.roomId, this.roomCollection).then((store) => {
      store.add(message.roomId, item);
      this.broadcastRoomCollection(message.roomId, store.get(message.roomId));
    });
  }

  private removeRoomCollectionItem(message: RoomCollectionRemoveMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    if (!room?.peers.getPeer(message.peerId ?? "")) return;
    void this.temporary.collection(message.roomId, this.roomCollection).then(async (store) => {
      store.remove(message.roomId, message.itemId);
      this.broadcastRoomCollection(message.roomId, store.get(message.roomId));
    });
  }

  private async sendRoomCollection(socket: WebSocket, roomId: string): Promise<void> {
    const items = (await this.temporary.collection(roomId, this.roomCollection)).get(roomId);
    for (const payload of buildRoomCollectionSnapshots(roomId, items)) {
      this.safeSend(socket, payload);
    }
  }

  private broadcastRoomCollection(roomId: string, items: RoomCollectionItem[]): void {
    const room = this.roomManager.getRoom(roomId);
    if (!room) return;
    const payloads = buildRoomCollectionSnapshots(roomId, items);
    for (const peer of room.peers.listConnectedPeers()) {
      for (const payload of payloads) this.safeSend(peer.socket, payload);
    }
  }

  private broadcastKnockEvent(message: KnockEventMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    const author = room?.peers.getPeer(message.peerId);
    if (!room || !author) {
      return;
    }

    const payload: KnockEventMessage = {
      type: "knock_event",
      roomId: message.roomId,
      peerId: author.id,
      nickname: author.nickname,
      createdAt: new Date().toISOString(),
    };

    for (const peer of room.peers.listConnectedPeers()) {
      this.safeSend(peer.socket, payload);
    }
  }

  private broadcastAudioChunk(message: AudioChunkMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    if (!room || Buffer.byteLength(message.data, "utf8") > MAX_AUDIO_CHUNK_BYTES) {
      return;
    }

    const payload: AudioChunkMessage = {
      type: "audio_chunk",
      roomId: message.roomId,
      peerId: message.peerId,
      sourcePeerId: message.sourcePeerId || message.peerId,
      audioSessionId: message.audioSessionId,
      audioStreamEpoch: message.audioStreamEpoch,
      audioPath: "relay",
      sequence: message.sequence,
      sentAt: message.sentAt,
      capturedAtMonotonic: message.capturedAtMonotonic,
      serverReceivedAt: Date.now(),
      serverForwardedAt: Date.now(),
      serverSequence: ++this.audioServerSequence,
      durationMs: message.durationMs,
      sampleRate: message.sampleRate,
      channelCount: 1,
      codec: message.codec ?? "pcm_s16le",
      targetPeerIds: message.targetPeerIds,
      data: message.data,
    };

    const targetPeerIds = message.targetPeerIds?.length
      ? new Set(message.targetPeerIds.slice(0, 5))
      : undefined;
    for (const peer of room.peers.listConnectedPeers()) {
      if (peer.id !== message.peerId && (!targetPeerIds || targetPeerIds.has(peer.id))) {
        this.safeSend(peer.socket, payload);
      }
    }
  }

  private forwardAudioResync(message: AudioResyncRequestMessage | AudioResyncAckMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    const targetPeer = room?.peers.getPeer(message.targetPeerId);
    if (targetPeer && !targetPeer.disconnectedAt) {
      this.safeSend(targetPeer.socket, message);
      this.logger?.("audio resync forwarded", {
        roomId: message.roomId,
        type: message.type,
        peerId: message.peerId,
        targetPeerId: message.targetPeerId,
      });
    }
  }

  private broadcastScreenFrame(message: ScreenFrameMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    if (!room || Buffer.byteLength(message.data, "utf8") > MAX_SCREEN_FRAME_BYTES) {
      return;
    }

    const payload: ScreenFrameMessage = {
      type: "screen_frame",
      roomId: message.roomId,
      peerId: message.peerId,
      sourcePeerId: message.sourcePeerId || message.peerId,
      sequence: message.sequence,
      sentAt: message.sentAt,
      width: message.width,
      height: message.height,
      data: message.data,
      targetPeerIds: message.targetPeerIds,
    };

    const targetPeerIds = message.targetPeerIds ? new Set(message.targetPeerIds) : undefined;
    for (const peer of room.peers.listConnectedPeers()) {
      if (peer.id !== message.peerId && (!targetPeerIds || targetPeerIds.has(peer.id))) {
        this.safeSend(peer.socket, payload);
      }
    }
  }

  private broadcastScreenShareState(message: ScreenShareStateMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    if (!room) {
      return;
    }

    const payload: ScreenShareStateMessage = {
      type: "screen_share_state",
      roomId: message.roomId,
      peerId: message.peerId,
      isSharing: message.isSharing,
    };
    const sharingPeer = room.peers.getPeer(message.peerId);
    if (!isTemporaryRoomSessionId(message.roomId))
      void this.dailyRoomReports.then((store) =>
        store.recordScreenShare(
          message.roomId,
          sharingPeer?.profileId || message.peerId,
          message.isSharing,
          sharingPeer?.nickname || "朋友",
        ),
      );

    for (const peer of room.peers.listConnectedPeers()) {
      if (peer.id !== message.peerId) {
        this.safeSend(peer.socket, payload);
      }
    }
  }
  private sendDailyRoomReports(socket: WebSocket, message: RequestDailyRoomReportsMessage) {
    return sendDailyRoomReports(message, {
      send: (payload) => this.safeSend(socket, payload),
      isCurrent: () =>
        this.roomManager.getRoom(message.roomId)?.peers.getPeer(message.peerId)?.socket === socket,
      roomName: () => this.roomManager.getRoom(message.targetRoomId)?.roomName,
      getReports: (onUpdate) => this.cloudAi.getDailyReports(message.targetRoomId, onUpdate),
      getGameLibrary: async (after) =>
        (await this.dailyRoomReports).getGameLibrary(message.roomId, after),
    });
  }
  private async publishRecordingRecap(
    socket: WebSocket,
    message: PublishRecordingRecapMessage,
  ): Promise<void> {
    if (!this.roomManager.getRoom(message.roomId)?.peers.getPeer(message.peerId)) {
      this.rejectInvalid(socket, "room_unavailable", "The room session is unavailable.");
      return;
    }
    await handleRecordingRecap(
      await this.dailyRoomReports,
      message,
      (payload) => this.safeSend(socket, payload),
      (code, reason) => this.rejectInvalid(socket, code, reason),
      () => this.roomMemories.observeRecap(message),
    );
  }
  private broadcastSceneReaction(message: SceneReactionMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    const allowedEmoji = new Set(["👍", "🔥", "😂", "❤️"]);
    if (!room || !allowedEmoji.has(message.emoji)) {
      return;
    }
    const payload: SceneReactionMessage = {
      ...message,
      createdAt: new Date().toISOString(),
    };
    for (const peer of room.peers.listConnectedPeers()) {
      this.safeSend(peer.socket, payload);
    }
  }

  private forwardPeerSignal(
    message:
      | PeerOfferMessage
      | PeerAnswerMessage
      | PeerRestartRequestMessage
      | IceCandidateMessage
      | AudioPathStateMessage
      | ScreenPathStateMessage,
  ): void {
    const room = this.roomManager.getRoom(message.roomId);
    const targetPeer = room?.peers.getPeer(message.targetPeerId);
    if (targetPeer && !targetPeer.disconnectedAt) {
      this.safeSend(targetPeer.socket, message);
    }
  }

  private broadcastSnapshot(roomId: string, chronicleStopped = false): void {
    const room = this.roomManager.getRoom(roomId);
    this.chronicle.sync(roomId, room?.peers.listConnectedPeers().map((peer) => peer.id) ?? []);
    this.replay.consent.sync(roomId, room?.peers.listConnectedPeers().map((peer) => peer.id) ?? []);
    if (!room) {
      this.broadcastChannelCounts();
      return;
    }

    room.revision += 1;
    const serverTime = Date.now();
    for (const peer of room.peers.listConnectedPeers()) {
      const payload = createRoomSnapshot(room, peer.id, serverTime);
      this.safeSend(peer.socket, payload);
      const chronicle = this.chronicle.sessions.snapshot(roomId, peer.id);
      if (chronicle || chronicleStopped)
        this.safeSend(peer.socket, { type: "chronicle_state", roomId, state: chronicle });
      const replay = this.replay.consent.snapshot(roomId);
      if (replay) this.safeSend(peer.socket, { type: "replay_state", roomId, state: replay });
      this.emit("snapshot", payload);
    }
    this.logger?.("room snapshot broadcast", {
      roomId,
      revision: room.revision,
      memberCount: room.peers.listPeers().length,
      connectedPeerCount: room.peers.listConnectedPeers().length,
    });
    this.broadcastChannelCounts();
  }

  private broadcastChannelCounts(): void {
    const payload = createChannelCounts(this.roomManager);

    for (const socket of this.wss.clients) {
      const id = this.sessions.get(socket)?.roomId;
      if (socket.readyState === WebSocket.OPEN && (id === "main" || id === "side")) {
        this.safeSend(socket, payload);
      }
    }
  }

  private handleSnapshotRequest(socket: WebSocket, message: RequestSnapshotMessage): void {
    const room = this.roomManager.getRoom(message.roomId);
    const peer = room?.peers.getPeer(message.peerId);
    if (!room || !peer || peer.socket !== socket) {
      return;
    }

    this.sendSnapshotToPeer(socket, message.roomId, message.peerId);
    this.sendAvatarsToPeer(socket, message.roomId);
    this.logger?.("room snapshot requested", {
      roomId: message.roomId,
      peerId: message.peerId,
      revision: room.revision,
    });
  }

  private sendSnapshotToPeer(socket: WebSocket, roomId: string, localPeerId: string): void {
    const room = this.roomManager.getRoom(roomId);
    if (!room) {
      return;
    }

    const payload = createRoomSnapshot(room, localPeerId);
    this.safeSend(socket, payload);
    this.emit("snapshot", payload);
  }

  private sendAvatarsToPeer(socket: WebSocket, roomId: string): void {
    if (roomId === "main") return;
    const room = this.roomManager.getRoom(roomId);
    if (!room) return;

    for (const peer of room.peers.listPeers()) {
      if (!peer.avatarDataUrl) continue;
      this.safeSend(socket, {
        type: "avatar_update",
        roomId,
        peerId: peer.id,
        avatarHash: peer.avatarHash,
        avatarDataUrl: peer.avatarDataUrl,
      });
    }
  }

  private broadcastAvatarUpdate(roomId: string, peerId: string): void {
    const room = this.roomManager.getRoom(roomId);
    const member = room?.peers.getPeer(peerId);
    if (!room || !member?.avatarDataUrl) return;

    const payload: AvatarUpdateMessage = {
      type: "avatar_update",
      roomId,
      peerId,
      avatarHash: member.avatarHash,
      avatarDataUrl: member.avatarDataUrl,
    };
    for (const peer of room.peers.listConnectedPeers()) {
      if (peer.id !== peerId) this.safeSend(peer.socket, payload);
    }
  }

  private safeSend(socket: WebSocket, payload: SignalEnvelope): boolean {
    return this.sender.send(socket, payload);
  }
}
