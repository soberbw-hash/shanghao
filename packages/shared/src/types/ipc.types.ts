import type { PersonalAlmanacRequest, PersonalAlmanacState } from "../personal-almanac";

export type RecordingNotice = {
  title: string;
  body: string;
} & ({ kind: "voice-replay"; clipId: string } | { kind: "transcription"; filePath: string });

import type { AppSettings, UpdateCheckResult, UpdateStatus } from "./settings.types";
import type {
  DiagnosticsSnapshot,
  LogCategory,
  LogEntry,
  RendererDiagnosticsSummary,
  RendererRuntimeHealthInput,
  RealtimeFaultCommand,
  RuntimeHealthSnapshot,
} from "./diagnostics.types";
import type { RoomMember } from "./room.types";
import type { CloudAiAdminSnapshot, CloudAiAdminMutation } from "./cloud-ai-admin.types";
import type { RecordingClipRequest, RecordingClipResult } from "../recording-clips";
import type {
  RecordingExportPayload,
  RecordingExportResponse,
  RecordingStreamFinalizePayload,
  RecordingStreamStartPayload,
  RecordingStreamStartResponse,
  RecordingAutomaticCleanupResult,
  RecordingBatchDeleteResult,
  RecordingCleanupProgress,
  RecordingCleanupScan,
  RecordingLibrarySnapshot,
  RecordingLibraryItem,
  RecordingMarker,
  RecordingSpeakerSegmentFinalizePayload,
  RecordingSpeakerSegmentPayload,
  RecordingSpeakerSegmentResponse,
  RecordingParticipantTrackPayload,
  RecordingParticipantTrackResponse,
  RecordingParticipantTracksFinalizePayload,
} from "./recording.types";
import type {
  AiCustomProviderInput,
  AiCustomProviderStatus,
  AiTranscriptionProviderInput,
  AiTranscriptionProviderStatus,
  AiHuggingFaceAccessInput,
  AiHuggingFaceAccessStatus,
  AiAsrModelId,
  AiModelAction,
  AiModelId,
  AiRuntimePressure,
  AiRuntimeStatus,
  AiVoiceMemorySnapshot,
  VoiceMemoryAnswer,
  VoiceMemoryGlobalQuestionRequest,
  VoiceMemoryProcessRequest,
  VoiceMemoryQuestionRequest,
  VoiceMemoryRecord,
  VoiceMemorySummary,
  VoiceMemorySearchRequest,
  VoiceMemorySearchResult,
} from "./ai.types";
import type { LocalWeatherRequest, LocalWeatherSnapshot } from "./weather.types";
import type {
  AccountAvatarUpdateRequest,
  AccountLoginRequest,
  SavedAccount,
  AccountPasswordResetRequest,
  AccountProfileUpdateRequest,
  AccountRegisterRequest,
  AccountSnapshot,
  CloudBaseClientConfig,
} from "./account.types";

export interface RuntimeInfo {
  appName: string;
  version: string;
  platform: string;
  protocolVersion: string;
  buildNumber: string;
  isElevated?: boolean;
  requestedExecutionLevel?: "asInvoker" | "requireAdministrator";
}

export interface DeepLinkInvite {
  channelId: string;
  serverUrl?: string;
  channelCode?: string;
  autoJoin?: boolean;
}

export interface WindowsIntegrationStatus {
  platform: string;
  isPackaged: boolean;
  elevation: {
    isElevated: boolean;
    identity?: string;
    method: "windows-token" | "not-windows" | "unavailable";
  };
  firewall: {
    supported: boolean;
    healthy: boolean;
    ruleCount: number;
    expectedRuleCount: number;
    executablePath?: string;
    message: string;
    repairState?: "idle" | "repairing" | "authorization_required" | "failed" | "unavailable";
  };
  iconOverlays: {
    externallyManaged?: boolean;
    supported: boolean;
    hidden: boolean;
    arrowHidden: boolean;
    shieldHidden: boolean;
    message: string;
  };
}

export interface RendererLogPayload {
  category: LogCategory;
  level: LogEntry["level"];
  message: string;
  context?: Record<string, unknown>;
}

export interface DeepFilterAssets {
  wasm: ArrayBuffer;
  model: ArrayBuffer;
}

export interface SignalingEventPayload {
  sessionId: string;
  generation?: number;
  type: "open" | "message" | "close" | "error";
  data?: string;
  code?: number;
  reason?: string;
  wasClean?: boolean;
  message?: string;
}

export interface OverlayState {
  members: RoomMember[];
  isMuted: boolean;
  isDeafened: boolean;
  connectionState: string;
  isRecording?: boolean;
  isScreenSharing?: boolean;
  hasSystemAudio?: boolean;
  activeQuickMusic?: ActiveQuickMusic;
}

export interface ActiveQuickMusic {
  peerId: string;
  messageId: string;
  presetId: string;
  nickname: string;
  title: string;
}

export interface OverlayQuickMusicMuteRequest {
  peerId: string;
  messageId: string;
}

export interface ScreenCaptureSourceDescriptor {
  id: string;
  name: string;
  kind: "screen" | "window";
  displayId?: string;
  displayLabel?: string;
  thumbnailDataUrl: string;
  appIconDataUrl?: string;
}

export interface ScreenShareViewerOpenRequest {
  title: string;
  sessionId: string;
  peerId?: string;
}

export interface ScreenShareViewerSignal {
  sessionId: string;
  sender: "host" | "viewer";
  type: "ready" | "offer" | "answer" | "ice" | "fallback-frame" | "closed";
  title?: string;
  sdp?: string;
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  frameDataUrl?: string;
}

export interface ScreenShareViewerApi {
  control?: import("./remote-control-api.types").DetachedRemoteControlApi;
  sendSignal: (signal: ScreenShareViewerSignal) => Promise<boolean>;
  close: () => Promise<void>;
  onSignal: (listener: (signal: ScreenShareViewerSignal) => void) => () => void;
}

export interface GameDetectionSnapshot {
  gameName?:
    | "我的世界"
    | "王国保卫战"
    | "杀戮尖塔"
    | "星露谷物语"
    | "英雄联盟"
    | "无畏契约"
    | "三角洲行动"
    | "KK 对战平台"
    | "穿越火线"
    | "地下城与勇士"
    | "魔兽世界"
    | "炉石传说"
    | "燕云十六声"
    | "鸣潮"
    | "绝区零"
    | "暗区突围：无限"
    | "逃离塔科夫"
    | "极限竞速：地平线 5"
    | "极限竞速：地平线 4"
    | "极限竞速：地平线 6"
    | "崩坏3"
    | "七日杀"
    | "造梦西游：无双"
    | "Aimlabs"
    | "禁闭求生"
    | "禁闭求生 2"
    | "空洞骑士"
    | "空洞骑士：丝之歌"
    | "求生之路"
    | "求生之路 2"
    | "PEAK"
    | "光·遇"
    | "007 初露锋芒"
    | "生化危机：安魂曲"
    | "影之刃零"
    | "赛博朋克 2077"
    | "巫师 3"
    | "战地风云"
    | "CS2"
    | "Dota 2"
    | "Apex 英雄"
    | "绝地求生"
    | "和平精英"
    | "守望先锋"
    | "永劫无间"
    | "原神"
    | "崩坏：星穹铁道"
    | "Fortnite"
    | "GTA V"
    | "彩虹六号：围攻"
    | "怪物猎人"
    | "失控进化"
    | "逆战：未来"
    | "王者荣耀世界"
    | "异人之下"
    | "命运方舟"
    | "塔瑞斯世界"
    | "剑灵 2"
    | "终极角逐"
    | "洛克王国：世界"
    | "粒粒的小人国"
    | "黑神话：悟空"
    | "失落城堡 2"
    | "艾尔登法环"
    | "双人成行"
    | "幻兽帕鲁"
    | "胡闹厨房"
    | "荒野大镖客 2"
    | "火箭联盟"
    | "泰拉瑞亚"
    | "哈迪斯"
    | "Warframe"
    | "命运 2"
    | "绝地潜兵 2"
    | "漫威争锋"
    | "黎明杀机"
    | "致命公司"
    | "R.E.P.O.";
  gameIconDataUrl?: string;
  detectedAt?: string;
  gameSession?: import("./game-session.types").DetectedGameSessionActivity;
  musicActivity?: import("./room.types").MusicActivity;
  checkedAt: string;
}

export interface DesktopApi {
  toolbox?: import("./toolbox.types").ToolboxApi;
  backgroundAudio?: import("./background-audio.types").BackgroundAudioApi;
  recordingRecycle?: {
    list: () => Promise<import("./recording.types").RecordingRecycleItem[]>;
    restore: (id: string) => Promise<void>;
  };
  voiceReplay?: import("./voice-replay.types").VoiceReplayApi;
  remoteControl: import("./remote-control-api.types").RemoteControlApi;
  applicationAudio: import("./application-audio.types").ApplicationAudioApi;
  temporaryRooms: {
    getProfile: () => Promise<
      import("./temporary-room-client.types").TemporaryProfileSelection | undefined
    >;
    saveProfile: (
      profile: import("./temporary-room-client.types").TemporaryProfileSelection,
    ) => Promise<import("./temporary-room-client.types").TemporaryPublicIdentity>;
    create: (
      mode?: "direct" | "server",
    ) => Promise<import("./temporary-room-client.types").TemporaryRoomDescriptor>;
    join: (
      code: string,
      mode?: "direct" | "server",
    ) => Promise<import("./temporary-room-client.types").TemporaryRoomDescriptor>;
    manage: (
      request: import("./temporary-room-client.types").TemporaryRoomManageRequest,
    ) => Promise<import("./temporary-room.types").TemporaryRoomSnapshot>;
    release: (contextId: string) => Promise<void>;
    onChanged: (
      listener: (state: import("./temporary-room-client.types").TemporaryRoomClientState) => void,
    ) => () => void;
  };
  storage: import("./storage.types").StorageApi;
  rooms: import("./private-room.types").PrivateRoomsApi;
  roomMemory: import("./room-memory.types").RoomMemoryApi;
  chronicleArchive?: import("./chronicle.types").ChronicleArchiveApi;
  phoneMode: {
    get: () => Promise<{ active: boolean; busy: boolean; error?: string; entryCue?: number }>;
    set: (active: boolean) => Promise<void>;
    devices: (devices: { inputDeviceId: string; outputDeviceId: string }) => Promise<void>;
    configure: (shortcut: string, trigger: "hold" | "toggle") => Promise<void>;
    onChanged: (
      listener: (state: {
        active: boolean;
        busy: boolean;
        error?: string;
        entryCue?: number;
      }) => void,
    ) => () => void;
  };
  app: {
    setBackgroundActivity: (activity: { inRoom: boolean; isRecording: boolean }) => Promise<void>;
    completeBackgroundClose: (requestId: string, leftRoom: boolean) => Promise<void>;
    onBackgroundCommand: (
      listener: (
        command:
          | { kind: "leave-and-hide"; requestId: string }
          | { kind: "preview-room"; roomId: string }
          | { kind: "enter-room"; roomId: string; chat: boolean; messageId?: string },
      ) => void,
    ) => () => void;
    getRuntimeInfo: () => Promise<RuntimeInfo>;
    openAssetStudio: () => Promise<void>;
    createAssetStudioShortcut: () => Promise<void>;
    getSystemIdleSeconds: () => Promise<number>;
    writeLog: (payload: RendererLogPayload) => Promise<void>;
    notify: (payload: {
      title: string;
      body: string;
      attention?: boolean;
      shakeWindow?: boolean;
      showNotification?: boolean;
      silent?: boolean;
      room?: {
        kind: "knock" | "chat" | "presence";
        id: string;
        link?: string;
        imageDataUrl?: string;
        messageId?: string;
      };
    }) => Promise<void>;
    onLifecycleRecovery: (listener: (notice: { reason: string; at: string }) => void) => () => void;
    onNotificationFailed: (listener: (reason: "blocked" | "failed") => void) => () => void;
    onRecordingNotice?: (listener: (notice: RecordingNotice, open: boolean) => void) => () => void;
    readChatHistory: (payload: {
      serverUrl: string;
      channelId: string;
    }) => Promise<import("./room.types").ChatMessage[]>;
    saveChatHistory: (payload: {
      serverUrl: string;
      channelId: string;
      messages: import("./room.types").ChatMessage[];
    }) => Promise<void>;
    readDailyRoomReports: () => Promise<Record<string, import("./room.types").DailyRoomReport[]>>;
    saveDailyRoomReports: (
      reports: Record<string, import("./room.types").DailyRoomReport[]>,
    ) => Promise<void>;
    openExternal: (url: string) => Promise<void>;
    getChatLinkPreview: (
      url: string,
      image?: "icon",
    ) => Promise<{
      title?: string;
      description?: string;
      siteName?: string;
      imageDataUrl?: string;
      imageKind?: "cover" | "icon";
    }>;
    openSystemSettings: (
      page: "microphone" | "sound" | "display" | "notifications",
    ) => Promise<void>;
    consumeDeepLink: () => Promise<DeepLinkInvite | undefined>;
    onDeepLink: (listener: (invite: DeepLinkInvite) => void) => () => void;
  };
  clipboard: {
    writeText: (text: string) => Promise<void>;
    writeImage: (dataUrl: string) => Promise<void>;
  };
  audio: {
    getDeepFilterAssets: () => Promise<DeepFilterAssets>;
    getPhoneMicHostTicket: (relayUrl: string) => Promise<string>;
    listPhoneMicUsbDevices: () => Promise<{ serial: string; label: string }[]>;
    startPhoneMicUsb: (
      serial?: string,
    ) => Promise<{ url: string; receiverUrl: string; serial: string }>;
    stopPhoneMicUsb: () => Promise<void>;
  };
  quickMessages: {
    export: () => Promise<string | undefined>;
  };
  screenCapture: {
    listSources: (withPreviews?: boolean) => Promise<ScreenCaptureSourceDescriptor[]>;
    selectSource: (sourceId: string) => Promise<void>;
    setContentProtection: (enabled: boolean) => Promise<void>;
  };
  screenShareViewer: ScreenShareViewerApi & {
    open: (request: ScreenShareViewerOpenRequest) => Promise<void>;
  };
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    hide: () => Promise<void>;
    close: () => Promise<void>;
    show: () => Promise<void>;
  };
  overlay: {
    show: () => Promise<boolean>;
    toggle: () => Promise<boolean>;
    close: () => Promise<void>;
    update: (state: OverlayState) => Promise<void>;
    setInteractive: (interactive: boolean) => Promise<void>;
    moveTo: (screenY: number) => Promise<void>;
    resetPosition: () => Promise<void>;
    requestMuteQuickMessage: (request: OverlayQuickMusicMuteRequest) => Promise<void>;
    onState: (listener: (state: OverlayState) => void) => () => void;
    onQuickMessageMute: (listener: (request: OverlayQuickMusicMuteRequest) => void) => () => void;
    onHoverState: (listener: (inside: boolean) => void) => () => void;
  };
  games: {
    getSnapshot: () => Promise<GameDetectionSnapshot>;
    onDetected: (listener: (snapshot: GameDetectionSnapshot) => void) => () => void;
  };
  weather: {
    getSnapshot: (request: LocalWeatherRequest) => Promise<LocalWeatherSnapshot>;
  };
  cloudAiAdmin: {
    get: () => Promise<CloudAiAdminSnapshot | undefined>;
    change: (mutation: CloudAiAdminMutation) => Promise<CloudAiAdminSnapshot>;
    importKey: () => Promise<boolean>;
  };
  ai: {
    getSnapshot: () => Promise<AiVoiceMemorySnapshot>;
    controlModel: (modelId: AiModelId, action: AiModelAction) => Promise<AiVoiceMemorySnapshot>;
    getRuntimeStatus: () => Promise<AiRuntimeStatus>;
    getVoiceMemory: (recordingId: string) => Promise<VoiceMemoryRecord | undefined>;
    listVoiceMemories: () => Promise<VoiceMemorySummary[]>;
    processRecording: (request: VoiceMemoryProcessRequest) => Promise<VoiceMemoryRecord>;
    selectTranscription: (recordingId: string, modelId: AiAsrModelId) => Promise<VoiceMemoryRecord>;
    clearTranscriptionResults: (recordingId: string) => Promise<VoiceMemoryRecord>;
    pauseTask: (recordingId: string) => Promise<void>;
    resumeTask: (recordingId: string) => Promise<VoiceMemoryRecord>;
    assignSpeaker: (
      recordingId: string,
      speakerId: string,
      memberId: string,
      nickname: string,
    ) => Promise<VoiceMemoryRecord>;
    updateMarkerTitle: (
      recordingId: string,
      markerId: string,
      title: string,
    ) => Promise<VoiceMemoryRecord>;
    askRecording: (request: VoiceMemoryQuestionRequest) => Promise<VoiceMemoryAnswer>;
    askMemory: (request: VoiceMemoryGlobalQuestionRequest) => Promise<VoiceMemoryAnswer>;
    cancelQuestion: () => Promise<boolean>;
    transcribeAssistantInput: (request: {
      id: string;
      audio: Uint8Array;
      durationMs: number;
    }) => Promise<string>;
    cancelAssistantInput: (id: string) => Promise<void>;
    getAssistantStreamingStatus: () => Promise<
      import("../constants/assistant-streaming").AssistantStreamingModelStatus
    >;
    installAssistantStreamingModel: (
      id: import("../constants/assistant-streaming").AssistantStreamingModelId,
    ) => Promise<void>;
    startAssistantStreaming: (id: string) => Promise<boolean>;
    pushAssistantStreaming: (
      chunk: import("../constants/assistant-streaming").AssistantStreamingChunk,
    ) => Promise<string | undefined>;
    finishAssistantStreaming: (id: string) => Promise<string | undefined>;
    searchMemory: (request: VoiceMemorySearchRequest) => Promise<VoiceMemorySearchResult[]>;
    getCustomProvider: () => Promise<AiCustomProviderStatus>;
    saveCustomProvider: (input: AiCustomProviderInput) => Promise<AiCustomProviderStatus>;
    clearCustomProvider: () => Promise<void>;
    getTranscriptionProvider: () => Promise<AiTranscriptionProviderStatus>;
    saveTranscriptionProvider: (
      input: AiTranscriptionProviderInput,
    ) => Promise<AiTranscriptionProviderStatus>;
    clearTranscriptionProvider: (
      provider: "cloud" | "custom",
    ) => Promise<AiTranscriptionProviderStatus>;
    getHuggingFaceAccess: () => Promise<AiHuggingFaceAccessStatus>;
    saveHuggingFaceAccess: (input: AiHuggingFaceAccessInput) => Promise<AiHuggingFaceAccessStatus>;
    clearHuggingFaceAccess: () => Promise<void>;
    updateRuntimePressure: (pressure: AiRuntimePressure) => Promise<void>;
    onStatus: (listener: (snapshot: AiVoiceMemorySnapshot) => void) => () => void;
    onVoiceMemoryStatus: (listener: (record: VoiceMemoryRecord) => void) => () => void;
  };
  settings: {
    get: () => Promise<AppSettings>;
    save: (settings: Partial<AppSettings>) => Promise<AppSettings>;
    reset: () => Promise<AppSettings>;
  };
  account: {
    getSnapshot: () => Promise<AccountSnapshot>;
    listSavedAccounts: () => Promise<SavedAccount[]>;
    loginSavedAccount: (id: string, rememberMe: boolean) => Promise<AccountSnapshot>;
    forgetSavedAccount: (id: string) => Promise<void>;
    configureCloudBase: (config?: CloudBaseClientConfig) => Promise<void>;
    login: (request: AccountLoginRequest) => Promise<AccountSnapshot>;
    register: (request: AccountRegisterRequest) => Promise<AccountSnapshot>;
    requestVerificationCode: (phone: string) => Promise<void>;
    requestPasswordReset: (request: AccountPasswordResetRequest) => Promise<void>;
    updateProfile: (request: AccountProfileUpdateRequest) => Promise<AccountSnapshot>;
    updateAvatar: (request: AccountAvatarUpdateRequest) => Promise<AccountSnapshot>;
    personalAlmanac: (request: PersonalAlmanacRequest) => Promise<PersonalAlmanacState>;
    logout: () => Promise<AccountSnapshot>;
    continueAsGuest: () => Promise<AccountSnapshot>;
    onChanged: (listener: (snapshot: AccountSnapshot) => void) => () => void;
  };
  diagnostics: {
    snapshot: () => Promise<DiagnosticsSnapshot>;
    runtimeHealth: (renderer?: RendererRuntimeHealthInput) => Promise<RuntimeHealthSnapshot>;
    testServer: (serverUrl: string) => Promise<import("./settings.types").RelayStatusSnapshot>;
    exportLogs: () => Promise<DiagnosticsSnapshot>;
    exportBundle: (rendererState?: RendererDiagnosticsSummary) => Promise<DiagnosticsSnapshot>;
    openLogsDirectory: () => Promise<void>;
  };
  windows: {
    getStatus: () => Promise<WindowsIntegrationStatus>;
    repairFirewall: () => Promise<WindowsIntegrationStatus["firewall"]>;
    removeFirewall: () => Promise<WindowsIntegrationStatus["firewall"]>;
    setIconOverlaysHidden: (hidden: boolean) => Promise<WindowsIntegrationStatus["iconOverlays"]>;
  };
  shortcuts: {
    onMuteTriggered: (listener: () => void) => () => void;
    onRecordingMarkerTriggered: (listener: () => void) => () => void;
    onAudioDevicePresetTriggered?: (listener: () => void) => () => void;
    onPushToTalkState: (listener: (pressed: boolean) => void) => () => void;
    onQuickMessageTriggered: (listener: (slot: number) => void) => () => void;
  };
  updates: {
    check: () => Promise<UpdateCheckResult>;
    download: () => Promise<void>;
    install: () => Promise<void>;
    onStatus: (listener: (status: UpdateStatus) => void) => () => void;
    openReleases: () => Promise<void>;
  };
  signaling: {
    connect: (signalingUrl: string, sessionId: string) => Promise<void>;
    send: (payload: string, sessionId: string) => Promise<void>;
    close: (sessionId: string) => Promise<void>;
    injectFault: (sessionId: string, command: RealtimeFaultCommand) => Promise<void>;
    onEvent: (listener: (payload: SignalingEventPayload) => void) => () => void;
  };
  recording: {
    exportClip: (request: RecordingClipRequest) => Promise<RecordingClipResult>;
    showClipInFolder: (filePath: string) => Promise<void>;
    dragClip: (filePath: string) => void;
    export: (payload: RecordingExportPayload) => Promise<RecordingExportResponse>;
    startSession: (payload: RecordingStreamStartPayload) => Promise<RecordingStreamStartResponse>;
    appendChunk: (sessionId: string, buffer: ArrayBuffer) => Promise<void>;
    finalizeSession: (payload: RecordingStreamFinalizePayload) => Promise<RecordingExportResponse>;
    sealSession: (sessionId: string) => Promise<void>;
    abortSession: (sessionId: string) => Promise<void>;
    saveSpeakerSegment: (
      payload: RecordingSpeakerSegmentPayload,
    ) => Promise<RecordingSpeakerSegmentResponse>;
    finalizeSpeakerSegments: (payload: RecordingSpeakerSegmentFinalizePayload) => Promise<void>;
    saveParticipantTrack: (
      payload: RecordingParticipantTrackPayload,
    ) => Promise<RecordingParticipantTrackResponse>;
    finalizeParticipantTracks: (
      payload: RecordingParticipantTracksFinalizePayload,
    ) => Promise<void>;
    chooseDirectory: () => Promise<string | undefined>;
    saveMarkers: (filePath: string, markers: RecordingMarker[]) => Promise<string>;
    saveOrigin: (
      filePath: string,
      roomId: string,
      roomName: string,
      hadMultipleParticipants?: boolean,
    ) => Promise<void>;
    applyAutomaticCleanup: (filePath: string) => Promise<RecordingAutomaticCleanupResult>;
    markPlayed?: (recordingId: string) => Promise<void>;
    list: () => Promise<RecordingLibrarySnapshot>;
    scanWaste: () => Promise<RecordingCleanupScan>;
    cleanWaste: (filePaths: string[]) => Promise<RecordingBatchDeleteResult>;
    onScanWasteProgress: (listener: (progress: RecordingCleanupProgress) => void) => () => void;
    setFavorite: (filePath: string, isFavorite: boolean) => Promise<void>;
    rename: (recordingId: string, title: string) => Promise<RecordingLibraryItem>;
    openDirectory: () => Promise<void>;
    showItemInFolder: (filePath: string) => Promise<void>;
    delete: (filePath: string) => Promise<void>;
    deleteMany: (filePaths: string[]) => Promise<RecordingBatchDeleteResult>;
  };
}
