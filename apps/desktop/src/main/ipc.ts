import { validatePasswordResetRequest } from "./password-reset-validation";
import { writeClipboardImage } from "./clipboard-image";
import * as electronRuntime from "electron";
import { registerScreenShareViewerIpc } from "./screen-share-viewer-ipc";
import { registerChronicleArchiveIpc } from "./chronicle-archive-ipc";
import { aiModelConfigurationUsage } from "./ai-model-configuration-usage";
import { registerAiTextProviderIpc } from "./ai-model-configuration-ipc";
import { registerRoomCapabilitiesIpc } from "./room-capabilities-ipc";
import { registerToolboxIpc } from "./toolbox-ipc";
import { reconcileRecordingMemories } from "./recording-memory-recovery";
import {
  app,
  clipboard,
  dialog,
  ipcMain,
  nativeImage,
  powerMonitor,
  screen,
  session,
  shell,
  type BrowserWindow,
  type IpcMainInvokeEvent,
  type OpenDialogOptions,
} from "electron";
import path from "node:path";
import {
  APP_BUILD_NUMBER,
  APP_NAME,
  APP_PROTOCOL_VERSION,
  IPC_CHANNELS,
  getQuickMessageShortcutSlots,
  isAccountAvatarPresetId,
  isStoredRoomId,
  isTemporaryRoomSessionId,
  type AccountAvatarUpdateRequest,
  type AccountLoginRequest,
  type AccountPasswordResetRequest,
  type AccountProfileUpdateRequest,
  type AccountRegisterRequest,
  type AccountSnapshot,
  type CloudBaseClientConfig,
  type AppSettings,
  type AiHuggingFaceAccessInput,
  type AiHuggingFaceAccessStatus,
  type AiAsrModelId,
  type AiModelAction,
  type AiModelId,
  type AiRuntimePressure,
  type AiRuntimeStatus,
  type AiVoiceMemorySnapshot,
  type ChatMessage,
  type DeepFilterAssets,
  type DeepLinkInvite,
  type DailyRoomReport,
  type DiagnosticsSnapshot,
  type GameDetectionSnapshot,
  type OverlayState,
  type RelayStatusSnapshot,
  type RealtimeFaultCommand,
  type RecordingLibrarySnapshot,
  type RecordingLibraryItem,
  type RendererLogPayload,
  type RendererRuntimeHealthInput,
  type RuntimeInfo,
  type DesktopApi,
  type RuntimeHealthSnapshot,
  type SignalingEventPayload,
  type UpdateCheckResult,
  type UpdateStatus,
  type VoiceMemoryAnswer,
  type VoiceMemoryGlobalQuestionRequest,
  type VoiceMemoryProcessRequest,
  type VoiceMemoryQuestionRequest,
  type VoiceMemoryRecord,
  type VoiceMemorySummary,
  type VoiceMemorySearchRequest,
  type VoiceMemorySearchResult,
  type LocalWeatherRequest,
  type LocalWeatherSnapshot,
} from "@private-voice/shared";

import { DiagnosticsService } from "./diagnostics";
import { AccountDesktopService } from "./account-service";
import { captureRuntimeHealth } from "./runtime-health";
import { readDeepFilterAssets } from "./deepfilter-assets";
import { registerPhoneMicUsbIpc } from "./phone-mic-usb-ipc";
import { registerTranscriptionProviderIpc } from "./transcription-provider-ipc";
import { exportQuickMessagePack } from "./quick-message-export";
import { registerRecordingStreamIpcHandlers } from "./recording-stream-ipc";
import { registerRecordingTrackIpcHandlers } from "./recording-tracks-ipc";
import { registerRecordingRecycleIpc } from "./recording-recycle-ipc";
import { resolveRecordingDirectory, resolveUsableRecordingDirectory } from "./recording-path";
import { requireVoiceMemoryProcessRequest } from "./voice-memory-ipc-validation";
import { registerPrivateRoomsIpc } from "./private-rooms-ipc";
import { readRecordingLibrary, renameRecording, setRecordingFavorite } from "./recording-library";
import { readRelayStatus } from "./relay-status";
import { buildRuntimeEventTimeline } from "./runtime-event-timeline";
import { sendToWindow } from "./safe-web-contents";
import { showDesktopNotification } from "./desktop-notifications";
import { notificationWebLink } from "./notification-web-link";
import { registerOverlayQuickMusicMuteHandler } from "./overlay-quick-music-ipc";
import { registerRecordingLocationIpcHandlers } from "./recording-location-ipc";
import { registerRecordingMarkerIpcHandler } from "./recording-marker-ipc";
import { registerRecordingCleanupIpc } from "./recording-cleanup-ipc";
import { SettingsStore } from "./settings-store";
import { ShortcutController } from "./shortcuts";
import {
  applyShortcutSettingsPatch,
  reconcileResetShortcuts,
} from "./settings-shortcut-reconciliation";
import { SignalingClientBridge } from "./signaling-client";
import { UpdateService } from "./updates";
import { OverlayWindowController } from "./overlay-window";
import { GameDetectionController } from "./game-detection";
import { AiModelManager } from "./ai-model-manager";
import { AiVoiceMemoryService } from "./ai-voice-memory-service";
import { bindRecordingProcessOrigin } from "./recording-process-origin";
import { CustomAiProviderStore } from "./custom-ai-provider-store";
import { AiTranscriptionProviderStore } from "./ai-transcription-provider-store";
import { HuggingFaceAccessStore } from "./hugging-face-access-store";
import { ChatHistoryStore } from "./chat-history-store";
import { DailyRoomReportCache } from "./daily-room-report-cache";
import { LocalWeatherService } from "./weather-service";
import { platformService } from "./platform/PlatformService";
import { readWindowsElevationStatus } from "./windows-elevation";
import { getChatLinkPreview } from "./chat-link-preview";
import { readWindowsIntegrationStatus } from "./windows-integration";
import { registerWindowsIntegrationIpc } from "./windows-integration-ipc";
import {
  listScreenCaptureSources,
  setScreenCaptureContentProtection,
  selectScreenCaptureSource,
} from "./window";

const AI_ASR_MODEL_IDS = new Set<AiAsrModelId>([
  "qwen3-asr-1.7b-force",
  "qwen3-asr-0.6b-force",
  "fun-asr-nano-2512",
  "glm-asr-nano-2512",
  "fireredasr2-aed",
  "paraformer-zh",
  "moss-transcribe-diarize-0.9b-q8_0",
  "ark-asr-3b-q8_0",
]);

const requireAiAsrModelId = (value: unknown): AiAsrModelId => {
  if (typeof value !== "string" || !AI_ASR_MODEL_IDS.has(value as AiAsrModelId)) {
    throw new Error("invalid_ai_asr_model");
  }
  return value as AiAsrModelId;
};

interface MainProcessServices {
  getMainWindow: () => BrowserWindow | null;
  settingsStore: SettingsStore;
  diagnostics: DiagnosticsService;
  shortcuts: ShortcutController;
  signalingClient: SignalingClientBridge;
  accounts: AccountDesktopService;
  updates: UpdateService;
  overlay: OverlayWindowController;
  gameDetection: GameDetectionController;
  aiModels: AiModelManager;
  voiceMemory: AiVoiceMemoryService;
  onAutomaticTranscriptionChange?: () => void;
  customAiProvider: CustomAiProviderStore;
  transcriptionProvider: AiTranscriptionProviderStore;
  huggingFaceAccess: HuggingFaceAccessStore;
  consumePendingDeepLink: () => DeepLinkInvite | undefined;
}

const requireString = (value: unknown, maximumLength: number, label: string): string => {
  if (typeof value !== "string" || value.length > maximumLength) {
    throw new Error(`invalid_${label}`);
  }
  return value;
};

let attentionResetTimer: NodeJS.Timeout | undefined;
let restoreAlwaysOnTop = false;
let windowShakeTimer: NodeJS.Timeout | undefined;
const bringWindowToFront = (mainWindow: BrowserWindow | null, attention = false): void => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.moveTop();
  mainWindow.focus();
  if (!attention) return;

  if (!attentionResetTimer) restoreAlwaysOnTop = mainWindow.isAlwaysOnTop();
  mainWindow.setAlwaysOnTop(true, "floating");
  mainWindow.flashFrame(true);
  if (attentionResetTimer) clearTimeout(attentionResetTimer);
  attentionResetTimer = setTimeout(() => {
    if (!mainWindow.isDestroyed()) {
      mainWindow.flashFrame(false);
      if (!restoreAlwaysOnTop) mainWindow.setAlwaysOnTop(false);
    }
    attentionResetTimer = undefined;
    restoreAlwaysOnTop = false;
  }, 1_800);
  attentionResetTimer.unref?.();
};

const shakeMainWindow = (mainWindow: BrowserWindow | null): void => {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    mainWindow.isMaximized() ||
    mainWindow.isFullScreen()
  )
    return;
  if (windowShakeTimer) clearInterval(windowShakeTimer);
  const original = mainWindow.getBounds();
  const display = screen.getDisplayMatching(original).workArea;
  const offsets = [-14, 14, -12, 12, -9, 9, -5, 5, 0];
  let index = 0;
  windowShakeTimer = setInterval(() => {
    if (mainWindow.isDestroyed()) {
      if (windowShakeTimer) clearInterval(windowShakeTimer);
      windowShakeTimer = undefined;
      return;
    }
    const offset = offsets[index] ?? 0;
    const x = Math.max(
      display.x,
      Math.min(original.x + offset, display.x + display.width - original.width),
    );
    mainWindow.setPosition(x, original.y, false);
    index += 1;
    if (index >= offsets.length) {
      if (windowShakeTimer) clearInterval(windowShakeTimer);
      windowShakeTimer = undefined;
      mainWindow.setPosition(original.x, original.y, false);
    }
  }, 42);
  windowShakeTimer.unref?.();
};

const sanitizeServerUrl = (value?: string): string | undefined => {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return undefined;
  }
};

const createChatHistoryRoomKey = (serverUrl: unknown, channelId: unknown): string => {
  const rawServerUrl = requireString(serverUrl, 2_048, "chat_history_server_url");
  const safeChannelId = requireString(channelId, 64, "chat_history_channel_id");
  const url = new URL(rawServerUrl);
  if (url.protocol !== "ws:" && url.protocol !== "wss:") {
    throw new Error("invalid_chat_history_server_protocol");
  }
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return `${url.toString()}|${safeChannelId}`;
};

export const registerIpcHandlers = ({
  getMainWindow,
  settingsStore,
  diagnostics,
  shortcuts,
  signalingClient,
  accounts,
  updates,
  overlay,
  gameDetection,
  aiModels,
  voiceMemory,
  onAutomaticTranscriptionChange,
  customAiProvider,
  transcriptionProvider,
  huggingFaceAccess,
  consumePendingDeepLink,
}: MainProcessServices) => {
  const toolbox = registerToolboxIpc(getMainWindow, () => aiModels.shouldDeferBackgroundDownload());
  const syncToolbox = () =>
    toolbox.sync(
      accounts.getSnapshot(),
      gameDetection.getSnapshot(),
      settingsStore.getSnapshot().isRiftKitAutoLaunchEnabled === true,
    );
  void syncToolbox();
  registerRoomCapabilitiesIpc(
    getMainWindow,
    signalingClient,
    () => settingsStore.getSnapshot().relayServerUrl ?? "",
  );
  let settingsMutation: Promise<unknown> = Promise.resolve();
  const serializeSettingsMutation = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = settingsMutation.then(operation, operation);
    settingsMutation = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };
  const chatHistoryStore = new ChatHistoryStore(app.getPath("userData"));
  const rooms = registerPrivateRoomsIpc(accounts, settingsStore, app.getPath("userData"));
  registerChronicleArchiveIpc(accounts, settingsStore);
  const dailyRoomReportCache = new DailyRoomReportCache(app.getPath("userData"));
  const weatherSession = session.fromPartition("shanghao-weather-direct", { cache: false });
  const weatherNetworkReady = weatherSession.setProxy({ mode: "direct" });
  const localWeather = new LocalWeatherService(app.getPath("userData"), {
    fetcher: async (input, init) => {
      await weatherNetworkReady;
      return weatherSession.fetch(input instanceof URL ? input.toString() : input, init);
    },
  });
  registerRecordingLocationIpcHandlers(settingsStore);
  registerPhoneMicUsbIpc(accounts, settingsStore);
  signalingClient.on("event", (payload: SignalingEventPayload) => {
    sendToWindow(getMainWindow(), IPC_CHANNELS.signaling.event, payload);
  });
  accounts.on("change", (snapshot: AccountSnapshot) => {
    void syncToolbox();
    sendToWindow(getMainWindow(), IPC_CHANNELS.account.changed, snapshot);
  });
  updates.onStatus((status: UpdateStatus) => {
    sendToWindow(getMainWindow(), IPC_CHANNELS.updates.status, status);
  });
  app.once("will-quit", updates.startBackgroundChecks());
  gameDetection.onDetected((snapshot) => {
    void syncToolbox();
    sendToWindow(getMainWindow(), IPC_CHANNELS.games.detected, snapshot);
  });
  aiModels.onStatus((snapshot) => {
    sendToWindow(getMainWindow(), IPC_CHANNELS.ai.status, snapshot);
  });
  aiModelConfigurationUsage.onChange(() => {
    sendToWindow(getMainWindow(), IPC_CHANNELS.ai.status, aiModels.getSnapshot());
  });
  voiceMemory.onStatus((record) => {
    sendToWindow(getMainWindow(), IPC_CHANNELS.ai.voiceMemoryStatus, record);
  });

  ipcMain.handle(IPC_CHANNELS.app.getRuntimeInfo, async (): Promise<RuntimeInfo> => {
    const elevation = await readWindowsElevationStatus();
    return {
      appName: APP_NAME,
      version: app.getVersion(),
      platform: platformService.capabilities.nodePlatform,
      protocolVersion: APP_PROTOCOL_VERSION,
      buildNumber: APP_BUILD_NUMBER,
      isElevated: elevation.isElevated,
      requestedExecutionLevel: "asInvoker",
    };
  });

  ipcMain.handle(IPC_CHANNELS.app.getSystemIdleSeconds, async (): Promise<number> => {
    // Deterministic visual captures should exercise the seated room state even
    // when the development machine itself has been idle for over 30 minutes.
    if (process.env.SHANGHAO_CAPTURE_PATH) return 0;
    return Math.max(0, powerMonitor.getSystemIdleTime());
  });
  ipcMain.handle(IPC_CHANNELS.app.consumeDeepLink, async (): Promise<DeepLinkInvite | undefined> =>
    consumePendingDeepLink(),
  );

  ipcMain.handle(
    IPC_CHANNELS.app.writeLog,
    async (_event, payload: RendererLogPayload): Promise<void> => {
      if (!payload || typeof payload !== "object") throw new Error("invalid_log_payload");
      requireString(payload.message, 500, "log_message");
      await diagnostics.writeLog(payload);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.app.notify,
    async (event, payload: Parameters<DesktopApi["app"]["notify"]>[0]): Promise<void> => {
      const title = requireString(payload?.title, 80, "notification_title");
      const body = requireString(payload?.body, 180, "notification_body");
      const mainWindow = getMainWindow();
      const room = payload.room;
      const foreground = mainWindow?.isFocused() && mainWindow.isVisible();
      if (
        room &&
        (event.sender !== mainWindow?.webContents ||
          event.senderFrame !== event.sender.mainFrame ||
          (!isStoredRoomId(room.id) && !isTemporaryRoomSessionId(room.id)) ||
          !["knock", "chat", "presence"].includes(room.kind))
      )
        return;
      if (payload.attention === true && (!room || foreground)) bringWindowToFront(mainWindow, true);
      if (payload.shakeWindow === true && (!room || foreground)) shakeMainWindow(mainWindow);
      if (payload.showNotification === false) return;
      if (!settingsStore.getSnapshot().isSystemNotificationEnabled) return;
      if (room && room.kind !== "chat" && foreground) return;
      const link = notificationWebLink(room?.link);
      const accountId = accounts.getSnapshot().profile?.userId;
      const server = settingsStore.getSnapshot().relayServerUrl;
      const sameSession = () =>
        accountId === accounts.getSnapshot().profile?.userId &&
        server === settingsStore.getSnapshot().relayServerUrl;
      const openRoom = () => {
        bringWindowToFront(getMainWindow());
        if (room && sameSession())
          sendToWindow(getMainWindow(), IPC_CHANNELS.app.backgroundCommand, {
            kind: "enter-room",
            roomId: room.id,
            chat: room.kind === "chat",
            messageId:
              typeof room.messageId === "string" && room.messageId.length <= 160
                ? room.messageId
                : undefined,
          });
      };
      const actions = [
        {
          label: room ? (room.kind === "chat" ? "查看消息" : "进入房间") : "打开上号",
          run: openRoom,
        },
      ];
      if (link)
        actions.push({
          label: "打开链接",
          run: () => {
            if (sameSession()) void shell.openExternal(link).catch(() => undefined);
          },
        });
      showDesktopNotification(
        { title, body, silent: payload.silent === true, actions, imageDataUrl: room?.imageDataUrl },
        openRoom,
        (reason) => {
          sendToWindow(getMainWindow(), IPC_CHANNELS.app.notificationFailed, reason);
          void diagnostics
            .writeLog({
              category: "app",
              level: "warn",
              message: "system_notification_delivery_failed",
              context: { reason },
            })
            .catch(() => undefined);
        },
      );
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.app.readChatHistory,
    async (_event, payload: { serverUrl?: unknown; channelId?: unknown }): Promise<ChatMessage[]> =>
      chatHistoryStore.read(createChatHistoryRoomKey(payload?.serverUrl, payload?.channelId)),
  );
  ipcMain.handle(
    IPC_CHANNELS.app.saveChatHistory,
    async (
      _event,
      payload: { serverUrl?: unknown; channelId?: unknown; messages?: unknown },
    ): Promise<void> => {
      if (!Array.isArray(payload?.messages)) throw new Error("invalid_chat_history_messages");
      if (JSON.stringify(payload.messages).length > 28 * 1024 * 1024) {
        throw new Error("chat_history_payload_too_large");
      }
      await chatHistoryStore.save(
        createChatHistoryRoomKey(payload.serverUrl, payload.channelId),
        payload.messages as ChatMessage[],
      );
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.app.readDailyRoomReports,
    async (): Promise<Record<string, DailyRoomReport[]>> => dailyRoomReportCache.read(),
  );
  ipcMain.handle(
    IPC_CHANNELS.app.saveDailyRoomReports,
    async (_event, reports: Record<string, DailyRoomReport[]>): Promise<void> => {
      if (!reports || typeof reports !== "object") {
        throw new Error("invalid_daily_room_reports");
      }
      if (JSON.stringify(reports).length > 2 * 1024 * 1024) {
        throw new Error("daily_room_reports_payload_too_large");
      }
      await dailyRoomReportCache.save(reports);
    },
  );
  ipcMain.handle(IPC_CHANNELS.app.openExternal, async (_event, rawUrl: string): Promise<void> => {
    requireString(rawUrl, 2_048, "external_url");
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("external_url_protocol_not_allowed");
    }
    if (url.username || url.password) throw new Error("external_url_credentials_not_allowed");
    await shell.openExternal(url.toString());
  });
  ipcMain.handle(
    IPC_CHANNELS.app.getChatLinkPreview,
    async (_event, rawUrl: string, image: unknown) =>
      typeof rawUrl === "string"
        ? getChatLinkPreview(rawUrl, image === "icon" ? image : undefined)
        : {},
  );
  ipcMain.handle(
    IPC_CHANNELS.app.openSystemSettings,
    async (_event, page: "microphone" | "sound" | "display" | "notifications"): Promise<void> => {
      const pages = {
        microphone: "ms-settings:privacy-microphone",
        sound: "ms-settings:sound",
        display: "ms-settings:display",
        notifications: "ms-settings:notifications",
      } as const;
      const target = pages[page];
      if (!target) throw new Error("invalid_system_settings_page");
      await shell.openExternal(target);
    },
  );

  ipcMain.handle(IPC_CHANNELS.clipboard.writeText, async (_event, text: string): Promise<void> => {
    requireString(text, 4_096, "clipboard_text");
    await clipboard.writeText(text);
    await diagnostics.writeLog({
      category: "app",
      level: "info",
      message: "Copied text through native clipboard",
      context: { length: text.length },
    });
  });
  ipcMain.handle(
    IPC_CHANNELS.clipboard.writeImage,
    async (_event, dataUrl: string): Promise<void> => {
      requireString(dataUrl, 12 * 1024 * 1024, "clipboard_image");
      if (!/^data:image\/(?:png|jpeg|webp);base64,/.test(dataUrl)) {
        throw new Error("invalid_clipboard_image");
      }
      const image = nativeImage.createFromDataURL(dataUrl);
      if (image.isEmpty()) throw new Error("invalid_clipboard_image");
      await writeClipboardImage(electronRuntime, image);
    },
  );

  ipcMain.handle(IPC_CHANNELS.audio.getDeepFilterAssets, async (): Promise<DeepFilterAssets> => {
    try {
      const assets = await readDeepFilterAssets();
      await diagnostics.writeLog({
        category: "audio",
        level: "info",
        message: "Loaded local DeepFilterNet assets",
        context: {
          wasmBytes: assets.wasm.byteLength,
          modelBytes: assets.model.byteLength,
        },
      });
      return assets;
    } catch (error) {
      await diagnostics.writeLog({
        category: "audio",
        level: "error",
        message: "Failed to load local DeepFilterNet assets",
        context: {
          error: error instanceof Error ? error.message : String(error),
        },
      });
      throw error;
    }
  });

  ipcMain.handle(IPC_CHANNELS.quickMessages.export, async (): Promise<string | undefined> =>
    exportQuickMessagePack(getMainWindow()),
  );

  ipcMain.handle(IPC_CHANNELS.screenCapture.listSources, async (_event, withPreviews: unknown) =>
    listScreenCaptureSources(withPreviews !== false),
  );
  ipcMain.handle(
    IPC_CHANNELS.screenCapture.selectSource,
    async (_event, sourceId: unknown): Promise<void> => {
      selectScreenCaptureSource(requireString(sourceId, 256, "screen_source_id"));
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.screenCapture.setContentProtection,
    async (_event, enabled: unknown): Promise<void> => {
      if (typeof enabled !== "boolean") throw new Error("invalid_content_protection_state");
      setScreenCaptureContentProtection(enabled);
    },
  );
  registerScreenShareViewerIpc(getMainWindow, requireString);

  ipcMain.handle(IPC_CHANNELS.window.minimize, async (): Promise<void> => {
    getMainWindow()?.minimize();
  });

  ipcMain.handle(IPC_CHANNELS.window.toggleMaximize, async (): Promise<boolean> => {
    const window = getMainWindow();
    if (!window) return false;
    if (window.isMaximized()) {
      window.unmaximize();
      return false;
    }
    window.maximize();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.window.hide, async (): Promise<void> => {
    getMainWindow()?.hide();
  });

  ipcMain.handle(IPC_CHANNELS.window.close, async (): Promise<void> => {
    getMainWindow()?.close();
  });

  ipcMain.handle(IPC_CHANNELS.window.show, async (): Promise<void> => {
    const window = getMainWindow();
    if (!window) {
      return;
    }

    if (window.isMinimized()) {
      window.restore();
    }

    window.show();
    window.focus();
  });

  ipcMain.handle(IPC_CHANNELS.settings.get, async (): Promise<AppSettings> =>
    settingsStore.getSnapshot(),
  );

  ipcMain.handle(IPC_CHANNELS.account.getSnapshot, async (): Promise<AccountSnapshot> =>
    accounts.getSnapshot(),
  );
  const requireAccountPickerSender = (event: IpcMainInvokeEvent) => {
    if (
      event.sender !== getMainWindow()?.webContents ||
      event.senderFrame !== event.sender.mainFrame
    )
      throw new Error("account_invalid_request");
  };
  ipcMain.handle(IPC_CHANNELS.account.listSavedAccounts, async (event) => {
    requireAccountPickerSender(event);
    return accounts.listSavedAccounts();
  });
  ipcMain.handle(
    IPC_CHANNELS.account.loginSavedAccount,
    async (event, id: string, rememberMe: boolean) => {
      requireAccountPickerSender(event);
      return accounts.loginSavedAccount(
        requireString(id, 64, "saved_account_id"),
        rememberMe !== false,
      );
    },
  );
  ipcMain.handle(IPC_CHANNELS.account.forgetSavedAccount, async (event, id: string) => {
    requireAccountPickerSender(event);
    await accounts.forgetSavedAccount(requireString(id, 64, "saved_account_id"));
  });
  ipcMain.handle(
    IPC_CHANNELS.account.configureCloudBase,
    async (_event, config?: CloudBaseClientConfig): Promise<void> => {
      if (!config) return;
      await accounts.configureCloudBase({
        envId: requireString(config.envId, 128, "cloudbase_env_id"),
        region: requireString(config.region, 64, "cloudbase_region"),
        publishableKey: requireString(config.publishableKey, 16_384, "cloudbase_publishable_key"),
      });
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.account.login,
    async (_event, request: AccountLoginRequest): Promise<AccountSnapshot> =>
      accounts.login({
        identifier: requireString(request?.identifier, 254, "account_identifier"),
        password: requireString(request?.password, 128, "account_password"),
        rememberMe: request?.rememberMe !== false,
      }),
  );
  ipcMain.handle(
    IPC_CHANNELS.account.register,
    async (_event, request: AccountRegisterRequest): Promise<AccountSnapshot> =>
      accounts.register({
        username: requireString(request?.username, 20, "account_username"),
        phone:
          typeof request?.phone === "string"
            ? requireString(request.phone, 32, "account_phone")
            : undefined,
        verificationCode:
          typeof request?.verificationCode === "string"
            ? requireString(request.verificationCode, 6, "account_verification_code")
            : undefined,
        email:
          typeof request?.email === "string"
            ? requireString(request.email, 254, "account_email")
            : undefined,
        password: requireString(request?.password, 128, "account_password"),
        displayName:
          typeof request?.displayName === "string"
            ? requireString(request.displayName, 32, "account_display_name")
            : undefined,
        accountAvatarPresetId: isAccountAvatarPresetId(request?.accountAvatarPresetId)
          ? request.accountAvatarPresetId
          : undefined,
      }),
  );
  ipcMain.handle(
    IPC_CHANNELS.account.requestVerificationCode,
    async (_event, phone: string): Promise<void> =>
      accounts.requestVerificationCode(requireString(phone, 32, "account_phone")),
  );
  ipcMain.handle(
    IPC_CHANNELS.account.requestPasswordReset,
    async (_event, request: AccountPasswordResetRequest): Promise<void> =>
      accounts.requestPasswordReset(validatePasswordResetRequest(request)),
  );
  ipcMain.handle(
    IPC_CHANNELS.account.updateProfile,
    async (_event, request: AccountProfileUpdateRequest): Promise<AccountSnapshot> =>
      accounts.updateProfile({
        displayName: requireString(request?.displayName, 32, "account_display_name"),
      }),
  );
  ipcMain.handle(
    IPC_CHANNELS.account.updateAvatar,
    async (_event, request: AccountAvatarUpdateRequest): Promise<AccountSnapshot> => {
      if (!isAccountAvatarPresetId(request?.accountAvatarPresetId)) {
        throw Error("account_avatar_invalid");
      }
      return accounts.updateAvatar({ accountAvatarPresetId: request.accountAvatarPresetId });
    },
  );
  ipcMain.handle(IPC_CHANNELS.account.logout, async (): Promise<AccountSnapshot> => {
    const snapshot = await accounts.logout();
    await syncToolbox();
    return snapshot;
  });
  ipcMain.handle(IPC_CHANNELS.account.personalAlmanac, (_event, request) =>
    accounts.personalAlmanac(request),
  );
  ipcMain.handle(IPC_CHANNELS.account.continueAsGuest, async (): Promise<AccountSnapshot> =>
    accounts.continueAsGuest(),
  );

  ipcMain.handle(
    IPC_CHANNELS.settings.save,
    async (_event, partial: Partial<AppSettings>): Promise<AppSettings> =>
      serializeSettingsMutation(async () => {
        if (
          !partial ||
          typeof partial !== "object" ||
          Array.isArray(partial) ||
          JSON.stringify(partial).length > 32_768
        ) {
          throw new Error("invalid_settings_patch");
        }
        return aiModelConfigurationUsage.changeSettings(partial, async () => {
          const previousSettings = settingsStore.getSnapshot();
          const settings = await settingsStore.save(partial);
          if (Object.hasOwn(partial, "isRiftKitAutoLaunchEnabled")) void syncToolbox();
          if (partial.aiProcessingMode) aiModels.setProcessingMode(settings.aiProcessingMode);
          if (partial.aiAsrModel) aiModels.setActiveAsrModel(settings.aiAsrModel);
          if (typeof partial.isGameDetectionEnabled === "boolean") {
            await gameDetection.setEnabled(settings.isGameDetectionEnabled);
          }
          const rollback = await applyShortcutSettingsPatch(
            previousSettings,
            settings,
            partial,
            shortcuts,
          );
          if (
            [
              "isAiAutoOrganizeEnabled",
              "recordingSaveDirectory",
              "aiTranscriptionProvider",
              "isAiCloudLocalAssistEnabled",
              "aiCloudLocalAsrModel",
              "aiOrganizerProvider",
            ].some((key) => Object.hasOwn(partial, key))
          )
            onAutomaticTranscriptionChange?.();
          return Object.keys(rollback).length > 0 ? settingsStore.save(rollback) : settings;
        });
      }),
  );

  ipcMain.handle(IPC_CHANNELS.settings.reset, async (): Promise<AppSettings> =>
    serializeSettingsMutation(() =>
      aiModelConfigurationUsage.change(async () => {
        const settings = await settingsStore.reset();
        void syncToolbox();
        aiModels.setProcessingMode(settings.aiProcessingMode);
        aiModels.setActiveAsrModel(settings.aiAsrModel);
        await gameDetection.setEnabled(settings.isGameDetectionEnabled);
        const failed = await reconcileResetShortcuts(settings, shortcuts);
        onAutomaticTranscriptionChange?.();
        if (failed.length) {
          await diagnostics.writeLog({
            category: "app",
            level: "warn",
            message: "Default shortcuts could not be registered after settings reset",
            context: { failed },
          });
        }
        return settings;
      }),
    ),
  );

  ipcMain.handle(IPC_CHANNELS.diagnostics.snapshot, async (): Promise<DiagnosticsSnapshot> =>
    diagnostics.getSnapshot(),
  );
  ipcMain.handle(
    IPC_CHANNELS.diagnostics.runtimeHealth,
    async (_event, renderer?: RendererRuntimeHealthInput): Promise<RuntimeHealthSnapshot> => {
      const snapshot = await captureRuntimeHealth({
        getMainWindow,
        renderer,
        flightRecorder: diagnostics.flightRecorder,
      });
      diagnostics.setRuntimeHealthSnapshot(snapshot);
      return snapshot;
    },
  );
  registerWindowsIntegrationIpc(getMainWindow, (payload) => diagnostics.writeLog(payload));
  ipcMain.handle(
    IPC_CHANNELS.diagnostics.testServer,
    async (_event, serverUrl: unknown): Promise<RelayStatusSnapshot> => {
      if (typeof serverUrl !== "string" || serverUrl.length > 2_048) {
        throw new Error("invalid_server_url");
      }
      return readRelayStatus({
        relayServerUrl: serverUrl,
        writeLog: (payload) => diagnostics.writeLog(payload),
      });
    },
  );
  ipcMain.handle(IPC_CHANNELS.diagnostics.exportLogs, async (): Promise<DiagnosticsSnapshot> =>
    diagnostics.exportLogs(),
  );

  ipcMain.handle(
    IPC_CHANNELS.diagnostics.exportBundle,
    async (_event, rendererState): Promise<DiagnosticsSnapshot> => {
      const settings = settingsStore.getSnapshot();
      const relay = await readRelayStatus({
        relayServerUrl: settings.relayServerUrl,
        writeLog: (payload) => diagnostics.writeLog(payload),
      });
      const safeServerUrl = sanitizeServerUrl(settings.relayServerUrl);
      const safeRelay = { ...relay, serverUrl: sanitizeServerUrl(relay.serverUrl) };
      const settingsSummary = {
        settingsSchemaVersion: settings.settingsSchemaVersion,
        profileSchemaVersion: settings.profileSchemaVersion,
        profileReady: settings.hasCompletedProfileSetup,
        microphoneProcessingSampleRate: 48_000,
        lowCutFrequency: settings.lowCutFrequency,
        micEqualizerGains: settings.micEqualizerGains,
        isVoiceEnhancementEnabled: settings.isVoiceEnhancementEnabled,
        isNoiseSuppressionEnabled: settings.isNoiseSuppressionEnabled,
        noiseSuppressionStrength: settings.noiseSuppressionStrength,
        isEchoCancellationEnabled: settings.isEchoCancellationEnabled,
        isAutoGainControlEnabled: settings.isAutoGainControlEnabled,
        isPushToTalkEnabled: settings.isPushToTalkEnabled,
        isOverlayEnabled: settings.isOverlayEnabled,
        serverUrl: safeServerUrl,
      };
      const safeRendererState = rendererState
        ? { ...rendererState, serverUrl: sanitizeServerUrl(rendererState.serverUrl) }
        : null;
      const summary = {
        appVersion: app.getVersion(),
        protocolVersion: APP_PROTOCOL_VERSION,
        buildNumber: APP_BUILD_NUMBER,
        serverUrl: safeServerUrl,
        currentRoomId: rendererState?.currentRoomId,
        currentPeerId: rendererState?.currentPeerId,
        relay: safeRelay,
        exportedAt: new Date().toISOString(),
      };
      const windowsIntegration = await readWindowsIntegrationStatus();
      const runtimeHealth =
        diagnostics.getRuntimeHealthSnapshot() ??
        (await captureRuntimeHealth({
          getMainWindow,
          flightRecorder: diagnostics.flightRecorder,
        }));

      return diagnostics.exportBundle([
        { name: "settings-summary.json", content: JSON.stringify(settingsSummary, null, 2) },
        { name: "relay.json", content: JSON.stringify(safeRelay, null, 2) },
        { name: "summary.json", content: JSON.stringify(summary, null, 2) },
        {
          name: "windows-integration.json",
          content: JSON.stringify(windowsIntegration, null, 2),
        },
        {
          name: "renderer-session.json",
          content: JSON.stringify(safeRendererState, null, 2),
        },
        {
          name: "audio-timeline.json",
          content: JSON.stringify(rendererState?.audioTimeline ?? [], null, 2),
        },
        {
          name: "room-session-timeline.json",
          content: JSON.stringify(rendererState?.roomSessionTimeline ?? null, null, 2),
        },
        {
          name: "audio-runtime.json",
          content: JSON.stringify(rendererState?.audioRuntime ?? null, null, 2),
        },
        {
          name: "ai-scheduler.json",
          content: JSON.stringify(aiModels.getSnapshot().scheduler, null, 2),
        },
        {
          name: "ai-compute-timeline.json",
          content: JSON.stringify(aiModels.getComputeTimeline(), null, 2),
        },
        {
          name: "runtime-event-timeline.json",
          content: JSON.stringify(
            buildRuntimeEventTimeline({
              room: rendererState?.roomSessionTimeline,
              audio: rendererState?.audioTimeline,
              ai: aiModels.getComputeTimeline(),
            }),
            null,
            2,
          ),
        },
        {
          name: "runtime-health.json",
          content: JSON.stringify(runtimeHealth, null, 2),
        },
        {
          name: "runtime-health-history.json",
          content: JSON.stringify(diagnostics.getRuntimeHealthHistory(), null, 2),
        },
        {
          name: "shortcut-runtime.json",
          content: JSON.stringify(
            {
              desired: {
                mute: settings.globalMuteShortcut,
                recordingMarker: settings.recordingMarkerShortcut,
                pushToTalk: settings.isPushToTalkEnabled ? settings.pushToTalkShortcut : null,
                phone: settings.phoneModeShortcut ?? null,
                quickMessages: getQuickMessageShortcutSlots(settings.quickMessages).map(
                  (slot, index) => ({
                    slot: index,
                    shortcut: slot.enabled ? slot.shortcut : null,
                  }),
                ),
              },
              runtime: shortcuts.getRuntimeSnapshot(),
            },
            null,
            2,
          ),
        },
        {
          name: "flight-recorder.json",
          content: JSON.stringify(diagnostics.flightRecorder.snapshot(), null, 2),
        },
      ]);
    },
  );

  ipcMain.handle(IPC_CHANNELS.diagnostics.openLogsDirectory, async (): Promise<void> => {
    await diagnostics.openLogsDirectory();
  });

  ipcMain.handle(IPC_CHANNELS.updates.check, async (): Promise<UpdateCheckResult> => {
    const result = await updates.check();
    diagnostics.setLastUpdateCheckMessage(result.message);
    return result;
  });
  ipcMain.handle(IPC_CHANNELS.updates.openReleases, async (): Promise<void> => {
    await updates.openReleases();
  });

  ipcMain.handle(IPC_CHANNELS.overlay.show, async (): Promise<boolean> => overlay.show());
  ipcMain.handle(IPC_CHANNELS.overlay.toggle, async (): Promise<boolean> => overlay.toggle());
  ipcMain.handle(IPC_CHANNELS.overlay.close, async (): Promise<void> => overlay.close());
  ipcMain.handle(
    IPC_CHANNELS.overlay.setInteractive,
    async (_event, interactive: boolean): Promise<void> => overlay.setInteractive(interactive),
  );
  ipcMain.handle(IPC_CHANNELS.overlay.moveTo, async (_event, screenY: number): Promise<void> =>
    overlay.moveTo(screenY),
  );
  ipcMain.handle(IPC_CHANNELS.overlay.resetPosition, () => overlay.resetPosition());
  ipcMain.handle(
    IPC_CHANNELS.overlay.update,
    async (_event, state: OverlayState): Promise<void> => {
      if (!state || !Array.isArray(state.members) || state.members.length > 5)
        throw new Error("invalid_overlay_state");
      overlay.update(state);
    },
  );
  registerOverlayQuickMusicMuteHandler(getMainWindow);
  ipcMain.handle(IPC_CHANNELS.games.getSnapshot, async (): Promise<GameDetectionSnapshot> =>
    gameDetection.getSnapshot(),
  );
  ipcMain.handle(
    IPC_CHANNELS.weather.getSnapshot,
    async (_event, request: LocalWeatherRequest): Promise<LocalWeatherSnapshot> =>
      localWeather.getSnapshot(request),
  );
  ipcMain.handle(IPC_CHANNELS.ai.getSnapshot, async (): Promise<AiVoiceMemorySnapshot> =>
    aiModels.refreshHardwareSnapshot(),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.controlModel,
    async (_event, modelId: AiModelId, action: AiModelAction): Promise<AiVoiceMemorySnapshot> => {
      if (
        !AI_ASR_MODEL_IDS.has(modelId as AiAsrModelId) &&
        modelId !== "qwen3-forced-aligner-0.6b" &&
        modelId !== "qwen35-4b" &&
        modelId !== "qwen36-35b-a3b-nvfp4"
      ) {
        throw new Error("invalid_ai_model");
      }
      if (!["download", "repair", "pause", "resume", "delete"].includes(action)) {
        throw new Error("invalid_ai_model_action");
      }
      if (action === "delete") {
        await aiModelConfigurationUsage.change(() => aiModels.controlModel(modelId, action));
        return aiModels.getSnapshot();
      }
      return aiModels.controlModel(modelId, action);
    },
  );
  ipcMain.handle(IPC_CHANNELS.ai.runtimeStatus, async (): Promise<AiRuntimeStatus> =>
    voiceMemory.getRuntimeStatus(),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.getVoiceMemory,
    async (_event, recordingId: string): Promise<VoiceMemoryRecord | undefined> =>
      voiceMemory.get(requireString(recordingId, 2_048, "recording_id")),
  );
  ipcMain.handle(IPC_CHANNELS.ai.listVoiceMemories, async (): Promise<VoiceMemorySummary[]> =>
    voiceMemory.listSummaries(),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.processRecording,
    async (_event, input: VoiceMemoryProcessRequest): Promise<VoiceMemoryRecord> => {
      const request = requireVoiceMemoryProcessRequest(input);
      const settings = settingsStore.getSnapshot();
      const directory = await resolveUsableRecordingDirectory(
        settings.recordingSaveDirectory,
        app.getPath("documents"),
      );
      return voiceMemory.start(
        await bindRecordingProcessOrigin(request, directory, settings.recordingLibraryQuotaGb),
      );
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.selectTranscription,
    async (_event, recordingId: string, modelId: AiAsrModelId): Promise<VoiceMemoryRecord> =>
      voiceMemory.selectTranscriptionVariant(
        requireString(recordingId, 2_048, "recording_id"),
        requireAiAsrModelId(modelId),
      ),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.clearTranscriptionResults,
    async (_event, recordingId: string): Promise<VoiceMemoryRecord> =>
      voiceMemory.clearTranscriptionResults(requireString(recordingId, 2_048, "recording_id")),
  );
  ipcMain.handle(IPC_CHANNELS.ai.pauseTask, async (_event, recordingId: string): Promise<void> => {
    await voiceMemory.pause(requireString(recordingId, 2_048, "recording_id"));
  });
  ipcMain.handle(
    IPC_CHANNELS.ai.resumeTask,
    async (_event, recordingId: string): Promise<VoiceMemoryRecord> =>
      voiceMemory.resume(requireString(recordingId, 2_048, "recording_id")),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.assignSpeaker,
    async (
      _event,
      recordingId: string,
      speakerId: string,
      memberId: string,
      nickname: string,
    ): Promise<VoiceMemoryRecord> =>
      voiceMemory.assignSpeaker(
        requireString(recordingId, 2_048, "recording_id"),
        requireString(speakerId, 100, "speaker_id"),
        requireString(memberId, 180, "member_id"),
        requireString(nickname, 80, "nickname"),
      ),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.updateMarkerTitle,
    async (
      _event,
      recordingId: string,
      markerId: string,
      title: string,
    ): Promise<VoiceMemoryRecord> =>
      voiceMemory.updateMarkerTitle(
        requireString(recordingId, 2_048, "recording_id"),
        requireString(markerId, 180, "marker_id"),
        requireString(title, 120, "marker_title"),
      ),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.askRecording,
    async (_event, request: VoiceMemoryQuestionRequest): Promise<VoiceMemoryAnswer> =>
      voiceMemory.ask({
        recordingId: requireString(request.recordingId, 2_048, "recording_id"),
        question: requireString(request.question, 500, "recording_question"),
      }),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.askMemory,
    async (_event, request: VoiceMemoryGlobalQuestionRequest): Promise<VoiceMemoryAnswer> =>
      voiceMemory.askMemory({
        question: requireString(request.question, 500, "memory_question"),
        roomId:
          request.roomId === undefined ? undefined : requireString(request.roomId, 64, "room_id"),
      }),
  );
  ipcMain.handle(IPC_CHANNELS.ai.cancelQuestion, async (): Promise<boolean> =>
    voiceMemory.cancelQuestion(),
  );
  registerAiTextProviderIpc(customAiProvider);
  registerTranscriptionProviderIpc(transcriptionProvider);
  ipcMain.handle(
    IPC_CHANNELS.ai.getHuggingFaceAccess,
    async (): Promise<AiHuggingFaceAccessStatus> => huggingFaceAccess.status(),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.saveHuggingFaceAccess,
    async (_event, input: AiHuggingFaceAccessInput): Promise<AiHuggingFaceAccessStatus> =>
      huggingFaceAccess.save(requireString(input?.token, 256, "hugging_face_token")),
  );
  ipcMain.handle(IPC_CHANNELS.ai.clearHuggingFaceAccess, async (): Promise<void> => {
    await huggingFaceAccess.clear();
  });
  ipcMain.handle(
    IPC_CHANNELS.ai.searchMemory,
    async (_event, request: VoiceMemorySearchRequest): Promise<VoiceMemorySearchResult[]> =>
      voiceMemory.search({
        ...request,
        query: requireString(request.query, 500, "voice_memory_search"),
      }),
  );
  ipcMain.handle(
    IPC_CHANNELS.ai.updateRuntimePressure,
    async (_event, pressure: AiRuntimePressure): Promise<void> => {
      if (!pressure || typeof pressure !== "object") throw new Error("invalid_ai_runtime_pressure");
      aiModels.updateRuntimePressure({
        inVoiceRoom: Boolean(pressure.inVoiceRoom),
        recordingActive: Boolean(pressure.recordingActive),
        screenSharing: Boolean(pressure.screenSharing),
        peerRecovering: Boolean(pressure.peerRecovering),
        latencyMs: Math.max(0, Math.min(60_000, Number(pressure.latencyMs) || 0)),
        packetLossPercent: Math.max(0, Math.min(100, Number(pressure.packetLossPercent) || 0)),
        rendererMemoryPressure: Boolean(pressure.rendererMemoryPressure),
        updatedAt: Math.max(0, Number(pressure.updatedAt) || Date.now()),
      });
    },
  );
  ipcMain.handle(IPC_CHANNELS.updates.download, async (): Promise<void> => {
    await updates.download();
  });
  ipcMain.handle(IPC_CHANNELS.updates.install, async (): Promise<void> => {
    await updates.install();
  });

  ipcMain.handle(
    IPC_CHANNELS.signaling.connect,
    async (_event, signalingUrl: string, sessionId: string) => {
      const url = new URL(requireString(signalingUrl, 2_048, "signaling_url"));
      if (url.protocol !== "ws:" && url.protocol !== "wss:")
        throw new Error("invalid_signaling_protocol");
      await signalingClient.connect(
        url.toString(),
        requireString(sessionId, 128, "signaling_session_id"),
      );
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.signaling.send,
    async (_event, payload: string, sessionId: string) => {
      const serialized = requireString(payload, 256 * 1024, "signaling_payload");
      const parsed = JSON.parse(serialized) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("invalid_signaling_payload");
      await signalingClient.send(serialized, requireString(sessionId, 128, "signaling_session_id"));
    },
  );
  ipcMain.handle(IPC_CHANNELS.signaling.close, async (_event, sessionId: string) => {
    await signalingClient.close(requireString(sessionId, 128, "signaling_session_id"));
  });
  ipcMain.handle(
    IPC_CHANNELS.signaling.injectFault,
    async (_event, sessionId: string, command: RealtimeFaultCommand): Promise<void> => {
      if (app.isPackaged) throw new Error("fault_lab_unavailable_in_packaged_app");
      if (!command || typeof command.kind !== "string") throw new Error("invalid_fault_command");
      signalingClient.injectFault(requireString(sessionId, 128, "signaling_session_id"), command);
      diagnostics.flightRecorder.record({
        source: "realtime",
        level: "warn",
        event: `fault_lab:${command.kind}`,
      });
    },
  );

  registerRecordingStreamIpcHandlers({
    getSettings: () => settingsStore.getSnapshot(),
    writeLog: (logPayload) => diagnostics.writeLog(logPayload),
  });
  registerRecordingTrackIpcHandlers();
  ipcMain.handle(IPC_CHANNELS.recording.chooseDirectory, async (): Promise<string | undefined> => {
    const currentDirectory = resolveRecordingDirectory(
      settingsStore.getSnapshot().recordingSaveDirectory,
      app.getPath("documents"),
    );
    const options: OpenDialogOptions = {
      title: "选择录音保存位置",
      buttonLabel: "使用这个文件夹",
      defaultPath: currentDirectory,
      properties: ["openDirectory", "createDirectory"],
    };
    const mainWindow = getMainWindow();
    const result = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    return result.canceled ? undefined : result.filePaths[0];
  });
  registerRecordingMarkerIpcHandler(settingsStore);
  const recycle = registerRecordingRecycleIpc(
    () => settingsStore.getSnapshot(),
    getMainWindow,
    voiceMemory,
    (error) => {
      void diagnostics.writeLog({
        category: "recording",
        level: "warn",
        message: "Recording recycle maintenance deferred",
        context: { error: error instanceof Error ? error.message : "recording_recycle_failed" },
      });
    },
    (id) => aiModels.clearTaskCheckpointsForRecording(id),
  );
  ipcMain.handle(IPC_CHANNELS.recording.list, async (): Promise<RecordingLibrarySnapshot> => {
    const settings = settingsStore.getSnapshot();
    const snapshot = await readRecordingLibrary(
      settings.recordingSaveDirectory,
      settings.recordingLibraryQuotaGb,
    );
    return reconcileRecordingMemories(snapshot, voiceMemory);
  });
  registerRecordingCleanupIpc(
    () => settingsStore.getSnapshot(),
    getMainWindow,
    recycle.recycleScanned,
  );
  ipcMain.handle(
    IPC_CHANNELS.recording.setFavorite,
    async (_event, filePath: string, isFavorite: boolean): Promise<void> => {
      if (typeof isFavorite !== "boolean") throw new Error("invalid_recording_favorite");
      await setRecordingFavorite(
        settingsStore.getSnapshot().recordingSaveDirectory,
        requireString(filePath, 2_048, "recording_file_path"),
        isFavorite,
      );
    },
  );
  ipcMain.handle(
    IPC_CHANNELS.recording.rename,
    async (_event, recordingId: string, title: string): Promise<RecordingLibraryItem> => {
      const { recordingSaveDirectory: directory, recordingLibraryQuotaGb: quotaGb } =
        settingsStore.getSnapshot();
      const stableId = requireString(recordingId, 180, "recording_id");
      const nextTitle = requireString(title, 124, "recording_title");
      const before = await readRecordingLibrary(directory, quotaGb);
      const previous = before.items.find((item) => item.recordingId === stableId);
      if (!previous) throw new Error("recording_not_found");
      const renamed = await renameRecording(directory, stableId, nextTitle);
      try {
        await voiceMemory.reconcileRecordingIdentity(
          previous.filePath,
          renamed.recordingId,
          renamed.filePath,
          renamed.markers,
        );
        await voiceMemory.reconcileRecordingIdentity(
          renamed.recordingId,
          renamed.recordingId,
          renamed.filePath,
          renamed.markers,
        );
        return renamed;
      } catch (error) {
        await renameRecording(
          directory,
          stableId,
          path.parse(previous.fileName).name,
          previous,
        ).catch(() => undefined);
        throw error;
      }
    },
  );
  return Object.assign(rooms, { storageRecordingMaintenance: recycle.storageMaintenance });
};
