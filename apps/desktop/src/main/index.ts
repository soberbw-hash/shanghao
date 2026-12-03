import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { app, BrowserWindow, Tray, dialog, net, protocol } from "electron";

import {
  IPC_CHANNELS,
  type AiAsrModelId,
  type DeepLinkInvite,
  type RecordingNotice,
} from "@private-voice/shared";
import { ASSISTANT_DICTATION } from "@private-voice/shared/constants/assistant-dictation";
import { savedReplayNotice, transcriptNotice } from "./recording-notices";
import { canShowDesktopNotification, showDesktopNotification } from "./desktop-notifications";
import { systemNotificationDelivery } from "./notification-delivery";

import { DiagnosticsService } from "./diagnostics";
import { AccountDesktopService } from "./account-service";
import { AccountSessionStore } from "./account-session-store";
import { registerIpcHandlers } from "./ipc";
import { registerAssistantDictationIpc } from "./assistant-dictation-ipc";
import { registerAssistantStreamingIpc } from "./assistant-streaming-ipc";
import { registerAssetStudioIpc } from "./asset-studio-ipc";
import { SettingsStore } from "./settings-store";
import { ShortcutController } from "./shortcuts";
import { registerPhoneMode } from "./phone-mode-service";
import { SignalingClientBridge } from "./signaling-client";
import { createTrayController } from "./tray";
import { UpdateService } from "./updates";
import { createMainWindow } from "./window";
import {
  isVisualCapture,
  repairDevelopmentShortcuts,
  watchDevelopmentShortcuts,
  windowsAppUserModelId,
} from "./development-shortcuts";
import { OverlayWindowController } from "./overlay-window";
import { GameDetectionController } from "./game-detection";
import { platformService } from "./platform/PlatformService";
import { AiModelManager, QWEN36_NVFP4_MODEL_REVISION } from "./ai-model-manager";
import { AiRuntimeManager } from "./ai-runtime-manager";
import { FreeTokenLocalLlmProvider } from "./freetoken-local-llm-provider";
import { FreeTokenManagedRuntime } from "./freetoken-managed-runtime";
import { AiVoiceMemoryService } from "./ai-voice-memory-service";
import { createAutomaticRecordingBacklog } from "./automatic-recording-backlog";
import { baselineAsrStatus, createDefaultAsrProvisioner } from "./default-asr-provisioner";
import { AiTextGateway } from "./ai-text-gateway";
import { registerRoomMemoryIpc } from "./room-memory-ipc";
import { CustomAiProviderStore } from "./custom-ai-provider-store";
import { AiTranscriptionProviderStore } from "./ai-transcription-provider-store";
import { BuiltInAiClient } from "./built-in-ai-client";
import { registerCloudAiAdminIpc } from "./cloud-ai-admin-ipc";
import { registerVoiceReplayIpc } from "./voice-replay-ipc";
import { registerBackgroundAudioIpc } from "./background-audio-ipc";
import { HuggingFaceAccessStore } from "./hugging-face-access-store";
import { preparePersistentAiStorage, resolveVoiceMemoryStoragePath } from "./ai-storage";
import { registerStorageIpc } from "./storage-ipc";
import { registerRecordingClipIpc } from "./recording-clip-ipc";
import { registerBackgroundDesktop } from "./background-desktop";
import { prepareBundledAiRuntime } from "./ai-runtime-package";
import { SharedVoiceMemoryStore } from "./shared-voice-memory-store";
import { LifecycleRecoveryService } from "./lifecycle-recovery-service";
import { reconcileResetShortcuts } from "./settings-shortcut-reconciliation";
import { ensurePre30DataSnapshot } from "./user-data-migration";
import { removeWindowsStartupTask } from "./windows-startup-task";
import { rustCoreClient } from "./rust-core-client";
import { BootstrapMigrationRegistry } from "./bootstrap-migration-registry";
import { mainResourceScheduler } from "./main-resource-scheduler";
import { awaitTask } from "./task-cancellation";
import { inspectAndRecoverWindowsFirewall } from "./windows-integration";
import {
  findDeepLinkAuth,
  findDeepLinkInvite,
  parseDeepLinkInvite,
  SHANGHAO_PROTOCOL,
} from "./deep-link";
import { sendToWindow } from "./safe-web-contents";
import {
  createRecordingMediaResponse,
  decodeRecordingMediaUrl,
  isAllowedRecordingMediaPath,
  readRecordingLibrary,
  RECORDING_MEDIA_PROTOCOL,
} from "./recording-library";
import {
  createQuickMessageMediaResponse,
  QUICK_MESSAGE_MEDIA_PROTOCOL,
} from "./quick-message-assets";

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let diagnostics: DiagnosticsService | null = null;
let settingsStore: SettingsStore | null = null;
const canUseSystemWeatherLocation = () =>
  settingsStore?.getSnapshot().isSystemWeatherLocationEnabled === true;
let shortcutsController: ShortcutController | null = null;
let overlayController: OverlayWindowController | null = null;
let gameDetectionController: GameDetectionController | null = null;
let aiModelManager: AiModelManager | null = null;
let aiRuntimeManager: AiRuntimeManager | null = null;
let freeTokenLocalLlmProvider: FreeTokenLocalLlmProvider | null = null;
let lifecycleRecoveryService: LifecycleRecoveryService | null = null;
let accountService: AccountDesktopService | null = null;
let pendingDeepLink = findDeepLinkInvite(process.argv);
let pendingAuthDeepLink = findDeepLinkAuth(process.argv);

const QUIT_FOR_INSTALL_ARG = "--shanghao-quit-for-install";
const shouldQuitForInstall = process.argv.includes(QUIT_FOR_INSTALL_ARG);

if (!app.isPackaged && process.env.SHANGHAO_CAPTURE_PATH) {
  const capturePath = process.env.SHANGHAO_CAPTURE_PATH;
  const captureName = path.basename(capturePath, path.extname(capturePath));
  app.setPath("userData", path.join(path.dirname(capturePath), `.user-data-${captureName}`));
  // Recording fallback must not reach the real Documents folder during capture QA.
  const captureDocuments = path.join(path.dirname(capturePath), `.documents-${captureName}`);
  mkdirSync(captureDocuments, { recursive: true });
  app.setPath("documents", captureDocuments);
}

const showWindow = () => {
  if (!mainWindow) {
    // The primary instance can outlive its window after the user closes it to
    // the tray. A second launch then needs the same recreation path as the OS
    // activate event instead of silently returning without showing anything.
    app.emit("activate");
    return;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }

  if (!app.isPackaged && mainWindow.webContents.getURL().startsWith("data:")) {
    void mainWindow
      .loadURL(process.env.VITE_DEV_SERVER_URL?.trim() || "http://127.0.0.1:5173")
      .catch(() => undefined);
  }

  mainWindow.focus();
};

const showNetworkPermissionNotice = (title: string, body: string): void => {
  if (!settingsStore?.getSnapshot().isSystemNotificationEnabled || !canShowDesktopNotification()) {
    return;
  }
  showDesktopNotification(
    { title, body, actions: [{ label: "打开上号", run: showWindow }] },
    showWindow,
    (reason) => sendToWindow(mainWindow, IPC_CHANNELS.app.notificationFailed, reason),
  );
};

function deliverRecordingNotice(notice: RecordingNotice): void {
  try {
    if (mainWindow?.isFocused() && mainWindow.isVisible()) {
      sendToWindow(mainWindow, IPC_CHANNELS.app.recordingNotice, notice, false);
      return;
    }
    if (!settingsStore?.getSnapshot().isSystemNotificationEnabled || !canShowDesktopNotification())
      return;
    const open = () => {
      showWindow();
      sendToWindow(mainWindow, IPC_CHANNELS.app.recordingNotice, notice, true);
    };
    showDesktopNotification(
      {
        title: notice.title,
        body: notice.body,
        silent: true,
        artwork: notice.kind,
        actions: [{ label: notice.kind === "voice-replay" ? "查看片段" : "查看文字稿", run: open }],
      },
      open,
      (reason) => sendToWindow(mainWindow, IPC_CHANNELS.app.notificationFailed, reason),
    );
  } catch {
    // Notification failures must never turn a durable save into a failed recording job.
    sendToWindow(mainWindow, IPC_CHANNELS.app.notificationFailed, "failed");
  }
}

const inspectWindowsNetworkPermissions = async (): Promise<void> => {
  if (!app.isPackaged || !platformService.isWindows || !diagnostics) return;
  try {
    const status = await inspectAndRecoverWindowsFirewall();
    await diagnostics.writeLog({
      category: "app",
      level: status.healthy ? "info" : "warn",
      message: "Windows network permission recovery status",
      context: { ...status },
    });
    if (status.healthy || status.repairState !== "repairing") return;
    showNetworkPermissionNotice(
      "正在自动修复网络权限",
      "上号会补齐自己的网络规则。如 Windows 请求授权，请在系统授权框确认。",
    );
  } catch (error) {
    await diagnostics.writeLog({
      category: "app",
      level: "warn",
      message: "Windows network permission inspection failed",
      context: { error: error instanceof Error ? error.message : String(error) },
    });
    showNetworkPermissionNotice("网络权限暂时无法检查", "可在设置的诊断页面重新检查网络权限。");
  }
};

const consumePendingDeepLink = (): DeepLinkInvite | undefined => {
  const invite = pendingDeepLink;
  pendingDeepLink = undefined;
  return invite;
};

const dispatchDeepLink = (invite: DeepLinkInvite): void => {
  pendingDeepLink = invite;
  showWindow();
  if (!mainWindow || mainWindow.webContents.isLoadingMainFrame()) return;
  sendToWindow(mainWindow, IPC_CHANNELS.app.deepLink, invite);
};

const dispatchAuthDeepLink = (rawUrl: string): void => {
  pendingAuthDeepLink = undefined;
  showWindow();
  if (!accountService) {
    pendingAuthDeepLink = rawUrl;
    return;
  }
  void accountService.handleAuthDeepLink(rawUrl).catch((error) =>
    diagnostics?.writeLog({
      category: "app",
      level: "warn",
      message: "Auth callback could not be handled",
      context: { error: error instanceof Error ? error.message : String(error) },
    }),
  );
};

const consumePendingAuthDeepLink = (): string | undefined => {
  const rawUrl = pendingAuthDeepLink;
  pendingAuthDeepLink = undefined;
  return rawUrl;
};

const prepareForQuit = (reason: string) => {
  isQuitting = true;
  void diagnostics?.writeLog({
    category: "app",
    level: "info",
    message: "Preparing to quit",
    context: { reason },
  });

  overlayController?.close();
  gameDetectionController?.stop();
  rustCoreClient.close();
  lifecycleRecoveryService?.stop();
  accountService?.dispose();
  aiRuntimeManager?.stop();
  mainResourceScheduler.close();
  freeTokenLocalLlmProvider?.stop();
  shortcutsController?.dispose();
  diagnostics?.stop();

  if (tray && !tray.isDestroyed()) {
    tray.destroy();
  }
  tray = null;
};

const quitForInstall = (reason: string) => {
  prepareForQuit(reason);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.removeAllListeners("close");
    mainWindow.close();
  }
  app.quit();
  // Keep the timer referenced so a native hook or hidden surface cannot stall an update forever.
  setTimeout(() => app.exit(0), 1_500);
};

const showBootstrapError = async (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const logsDirectory = diagnostics?.getSnapshot().logsDirectory ?? app.getPath("userData");

  await diagnostics?.writeLog({
    category: "app",
    level: "error",
    message: "Software bootstrap failed",
    context: { error: message, logsDirectory },
  });

  dialog.showErrorBox(
    "\u8F6F\u4EF6\u542F\u52A8\u5931\u8D25",
    `${"\u4E0A\u53F7\u6CA1\u6709\u6B63\u5E38\u542F\u52A8\u3002"}\n\n${"\u65E5\u5FD7\u76EE\u5F55\uFF1A"}${logsDirectory}\n\n${"\u9519\u8BEF\uFF1A"}${message}\n\n${"\u8BF7\u91CD\u8BD5\uFF1B\u5982\u679C\u95EE\u9898\u6301\u7EED\uFF0C\u8BF7\u4FDD\u7559\u4E0A\u8FF0\u65E5\u5FD7\u7528\u4E8E\u6392\u67E5\u3002"}`,
  );

  if (!mainWindow) {
    mainWindow = createMainWindow({
      canUseSystemWeatherLocation,
      log: (level, entry, context) => {
        void diagnostics?.writeLog({
          category: "app",
          level,
          message: entry,
          context,
        });
      },
      logsDirectory,
    });
  }

  showWindow();
};

const maybeRunVisualCapture = async (window: BrowserWindow | null): Promise<void> => {
  const outputPath = process.env.SHANGHAO_CAPTURE_PATH;
  if (app.isPackaged || !window || !outputPath) {
    return;
  }

  const visualCapture = (await import(
    pathToFileURL(path.join(__dirname, "../tests/visual/capture-ui.cjs")).href
  )) as typeof import("../../tests/visual/capture-ui");
  await visualCapture.captureUi(window, {
    mode: (process.env.SHANGHAO_CAPTURE_MODE ?? "home") as
      | "home"
      | "home-mic"
      | "room"
      | "room-mic"
      | "room-ai"
      | "member-volume"
      | "recording-stop"
      | "room-seat"
      | "room-away"
      | "screen-share"
      | "screen-share-expanded"
      | "settings"
      | "settings-recording"
      | "settings-ai"
      | "settings-detail"
      | "profile-settings",
    outputPath,
    exitAfterCapture: process.env.SHANGHAO_CAPTURE_EXIT !== "0",
    onExit: () => {
      isQuitting = true;
      app.quit();
    },
  });
};

const bootstrap = async (): Promise<void> => {
  diagnostics = new DiagnosticsService();
  await diagnostics.init();
  await diagnostics.writeLog({
    category: "app",
    level: "info",
    message: "Main process bootstrap started",
  });

  settingsStore = new SettingsStore(
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  );
  const settings = await settingsStore.load();
  const migrations = new BootstrapMigrationRegistry(
    path.join(app.getPath("userData"), "bootstrap-migrations.json"),
  );
  const ensureSnapshot = () =>
    ensurePre30DataSnapshot({
      userDataDirectory: app.getPath("userData"),
      recordingDirectory:
        settings.recordingSaveDirectory?.trim() || path.join(app.getPath("documents"), "上号录音"),
      log: (message, context) =>
        void diagnostics?.writeLog({ category: "app", level: "info", message, context }),
    });
  await migrations
    .runOnce("pre30_snapshot_completed_v1", ensureSnapshot)
    .catch(async () => ensureSnapshot().catch(() => undefined));
  protocol.handle(RECORDING_MEDIA_PROTOCOL, async (request) => {
    const filePath = decodeRecordingMediaUrl(request.url);
    if (
      !filePath ||
      !isAllowedRecordingMediaPath(settingsStore?.getSnapshot().recordingSaveDirectory, filePath)
    ) {
      return new Response("Not found", { status: 404 });
    }
    try {
      return await createRecordingMediaResponse(filePath, request.headers.get("range"));
    } catch (error) {
      void diagnostics?.writeLog({
        category: "app",
        level: "warn",
        message: "Recording media request failed",
        context: {
          fileName: path.basename(filePath),
          range: request.headers.get("range") ?? undefined,
          error: error instanceof Error ? error.message : String(error),
        },
      });
      return new Response("Not found", { status: 404 });
    }
  });
  protocol.handle(QUICK_MESSAGE_MEDIA_PROTOCOL, (request) =>
    createQuickMessageMediaResponse(request.url, request.headers.get("range")),
  );
  const accounts = new AccountDesktopService(
    new AccountSessionStore(app.getPath("userData")),
    () =>
      (!app.isPackaged ? process.env.SHANGHAO_CAPTURE_SERVER_URL?.trim() : undefined) ||
      settingsStore?.getSnapshot().relayServerUrl,
    (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init),
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
    !app.isPackaged,
  );
  accountService = accounts;
  await accounts.initialize();
  const signalingClient = new SignalingClientBridge(
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
    () => accounts.getFreshAccessToken(),
  );
  const customAiProvider = new CustomAiProviderStore(
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  );
  const builtInAi = new BuiltInAiClient(
    () => settingsStore?.getSnapshot().relayServerUrl,
    (forceRefresh) => accounts.getFreshAccessToken(forceRefresh),
    (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init),
    () => accounts.getSnapshot().profile?.userId,
    path.join(app.getPath("userData"), "managed-ai-prompts.json"),
  );
  const transcriptionProvider = new AiTranscriptionProviderStore(
    undefined,
    undefined,
    undefined,
    builtInAi,
  );
  registerCloudAiAdminIpc(
    () => mainWindow,
    builtInAi,
    () => settingsStore?.getSnapshot(),
  );
  registerBackgroundAudioIpc(() => mainWindow, settingsStore, {
    onFault: (stage, reason) => {
      void diagnostics
        ?.writeLog({
          category: "audio",
          level: "warn",
          message: "Background audio balance operation failed",
          context: { stage, reason },
        })
        .catch(() => undefined);
    },
  });
  const huggingFaceAccess = new HuggingFaceAccessStore(
    app.getPath("userData"),
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  );
  const updates = new UpdateService(
    app.getVersion(),
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
    async () => {
      const acknowledged = await signalingClient.prepareForUpdate();
      await diagnostics?.writeLog({
        category: "signaling",
        level: acknowledged ? "info" : "warn",
        message: acknowledged
          ? "Update presence acknowledged before installer handoff"
          : "No active room acknowledged update presence before installer handoff",
      });
      prepareForQuit("auto-update");
    },
  );
  const shortcuts = new ShortcutController(
    () => mainWindow,
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  );
  registerPhoneMode(
    () => mainWindow,
    settingsStore,
    shortcuts,
    (stage, context) => {
      void diagnostics?.writeLog({
        category: "app",
        level: "info",
        message: `phone mode ${stage}`,
        context,
      });
    },
  );
  const failedStartupShortcuts = await reconcileResetShortcuts(settings, shortcuts);
  if (failedStartupShortcuts.length) {
    await diagnostics.writeLog({
      category: "app",
      level: "warn",
      message: "Saved shortcuts could not be registered at startup",
      context: { failed: failedStartupShortcuts },
    });
  }
  const overlay = new OverlayWindowController();
  const gameDetection = new GameDetectionController(
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  );
  gameDetection.onDetected((snapshot) => {
    overlay.setGameActive(Boolean(snapshot.gameName));
    shortcuts.setMouseHookSuppressed(Boolean(snapshot.gameName));
  });
  const usesInjectedCapturePresence =
    !app.isPackaged &&
    Boolean(process.env.SHANGHAO_CAPTURE_PATH) &&
    Boolean(process.env.SHANGHAO_CAPTURE_GAME_NAME || process.env.SHANGHAO_CAPTURE_WORK_NAME);
  await gameDetection.setEnabled(
    usesInjectedCapturePresence ? false : settings.isGameDetectionEnabled,
  );
  const lifecycleRecovery = new LifecycleRecoveryService(
    async (reason) => {
      overlay.reconcileDisplayBounds();
      await gameDetection.reconcile(reason);
      if (mainWindow && !mainWindow.isDestroyed()) {
        sendToWindow(mainWindow, IPC_CHANNELS.app.lifecycleRecovery, {
          reason,
          at: new Date().toISOString(),
        });
      }
    },
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  );
  lifecycleRecovery.start();
  lifecycleRecoveryService = lifecycleRecovery;
  const aiStorage = await preparePersistentAiStorage({
    userDataDirectory: app.getPath("userData"),
    appDataDirectory: app.getPath("appData"),
    localAppDataDirectory: process.env.LOCALAPPDATA,
    isolateDirectory:
      !app.isPackaged && process.env.SHANGHAO_CAPTURE_PATH
        ? path.dirname(process.env.SHANGHAO_CAPTURE_PATH)
        : undefined,
    writeLog: (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  });
  const aiModels = new AiModelManager(
    aiStorage.models,
    gameDetection,
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
    (input, init) => net.fetch(input, init),
    () => huggingFaceAccess.accessToken(),
    !app.isPackaged && process.env.SHANGHAO_CAPTURE_PATH
      ? []
      : [
          path.join(app.getPath("userData"), "ai-models"),
          path.join(app.getPath("appData"), "shanghao-desktop", "ai-models"),
          path.join(app.getPath("appData"), "ShangHao", "ai-models"),
          path.join(app.getPath("appData"), "上号", "ai-models"),
        ],
    undefined,
    mainResourceScheduler,
  );
  updates.setBackgroundDownloadGuard(() => aiModels.shouldDeferBackgroundDownload());
  const aiRuntimeDirectory = aiStorage.runtimes;
  const bundledAiRuntimeRoot = app.isPackaged
    ? path.join(process.resourcesPath, "ai")
    : path.join(app.getAppPath(), "resources", "ai");
  const prepareRuntime = async () => {
    try {
      await mainResourceScheduler.runWork("runtime-preparation", () =>
        prepareBundledAiRuntime({
          runtimeRoot: aiRuntimeDirectory,
          bundledRoot: bundledAiRuntimeRoot,
          developmentScriptRoot: app.isPackaged
            ? undefined
            : path.join(app.getAppPath(), "scripts"),
        }),
      );
    } catch (error) {
      await diagnostics?.writeLog({
        category: "app",
        level: "error",
        message: "Bundled AI runtime could not be prepared; continuing without replacing it",
        context: { reason: error instanceof Error ? error.message : String(error) },
      });
    }
  };
  const aiRuntime = new AiRuntimeManager(
    aiRuntimeDirectory,
    {
      model: (id) => aiModels.getActiveModelDirectory(id),
      qwen: () => aiModels.getActiveModelDirectory("qwen35-4b"),
      activeAsr: () => aiModels.getActiveAsrModel(),
    },
    {
      writeLog: (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
      acquireComputeSlot: (kind, manualRequest, signal) =>
        aiModels.acquireComputeSlot(kind, manualRequest, signal),
      fetcher: (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init),
      consumeBytes: (bytes, signal) => aiModels.consumeBackgroundDownloadBytes(bytes, signal),
    },
  );
  registerVoiceReplayIpc(
    () => mainWindow,
    async (filePath, durationMs) => {
      const result = await aiRuntime.transcribeChunk({
        recordingId: `replay-${randomUUID()}`,
        filePath,
        offsetMs: 0,
        durationMs,
        modelId: "qwen3-asr-0.6b-force",
        manual: true,
        resourceMode: "low",
        signal: AbortSignal.timeout(600_000),
      });
      if (result.outputStatus !== "normal" && result.outputStatus !== "vad_silence")
        throw Error("voice_replay_transcription_unavailable");
      const text =
        result.outputStatus === "vad_silence"
          ? ""
          : (
              result.segments
                .map((segment) => segment.text.trim())
                .filter(Boolean)
                .join(" ") || result.rawText.trim()
            ).slice(0, 20_000);
      return {
        text,
        sourceModel: "qwen3-asr-0.6b-force",
        segments: result.segments
          .filter((segment) => segment.text.trim())
          .map((segment) => ({
            text: segment.text.trim(),
            startMs: segment.startMs,
            endMs: segment.endMs,
            timestampPrecision:
              segment.timestampPrecision === "chunk" || !segment.words?.length
                ? ("chunk" as const)
                : ("aligned" as const),
          })),
      };
    },
    (clip) => deliverRecordingNotice(savedReplayNotice(clip)),
  );
  const freeTokenRuntime = new FreeTokenManagedRuntime(aiRuntimeDirectory, {
    fetcher: (input, init) => net.fetch(input instanceof URL ? input.toString() : input, init),
    writeLog: (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
  });
  const freeTokenProvider = new FreeTokenLocalLlmProvider(
    () => aiModels.getActiveModelDirectory("qwen36-35b-a3b-nvfp4"),
    QWEN36_NVFP4_MODEL_REVISION,
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
    undefined,
    () => freeTokenRuntime.executablePath(),
    async () => {
      const status = await freeTokenRuntime.prepare();
      if (!status.ready || !status.executable) {
        throw new Error(status.message ?? "local_organizer_runtime_unavailable");
      }
      return status.executable;
    },
  );
  aiModels.setRuntimePreparer(async (id, signal) => {
    if (id === "qwen36-35b-a3b-nvfp4") {
      const runtime = await freeTokenRuntime.prepare(signal);
      if (!runtime.ready) {
        return { ready: false, message: runtime.message };
      }
      const status = await freeTokenProvider.prepare();
      aiModels.setLocalLlmRuntimeStatus(id, status);
      return status;
    }
    const prepared = await aiRuntime.prepareModelRuntime(id, signal);
    const statuses = await aiRuntime.modelRuntimeStatuses();
    aiModels.setRuntimeStatuses(statuses);
    return statuses[id] ?? prepared;
  });
  aiRuntime.onQwenState((health) => {
    aiModels.setQwenRuntimeState(health.loaded, health.queuedJobs);
  });
  freeTokenProvider.onStatus((status) => {
    aiModels.setLocalLlmRuntimeStatus("qwen36-35b-a3b-nvfp4", status);
  });
  aiModels.onQwenReleaseRequested((reason) => {
    aiRuntime.releaseQwen(reason);
    freeTokenProvider.release(reason);
  });
  const roomMemories = registerRoomMemoryIpc(accounts, settingsStore);
  const aiTextGateway = new AiTextGateway(
    settingsStore,
    aiModels,
    aiRuntime,
    signalingClient,
    customAiProvider,
    freeTokenProvider,
    (roomId, signal) => roomMemories.context(roomId, signal),
    builtInAi,
  );
  const voiceMemory = new AiVoiceMemoryService(
    aiModels,
    aiRuntime,
    aiTextGateway,
    new SharedVoiceMemoryStore(
      resolveVoiceMemoryStoragePath(
        app.getPath("userData"),
        app.getPath("appData"),
        !app.isPackaged && process.env.SHANGHAO_CAPTURE_PATH
          ? path.dirname(process.env.SHANGHAO_CAPTURE_PATH)
          : undefined,
      ),
    ),
    (payload) => diagnostics?.writeLog(payload) ?? Promise.resolve(),
    () => true,
    transcriptionProvider,
    () => settingsStore?.getSnapshot().aiTranscriptionProvider ?? "cloud",
    () => settingsStore?.getSnapshot().isAiAutoOrganizeEnabled ?? true,
    () => settingsStore?.getSnapshot().isAiCloudLocalAssistEnabled === true,
    () => settingsStore?.getSnapshot().aiCloudLocalAsrModel ?? "qwen3-asr-0.6b-force",
    () => settingsStore?.getSnapshot().aiAsrGameLexicon ?? [],
    (record) => deliverRecordingNotice(transcriptNotice(record)),
  );
  const automaticBacklog = createAutomaticRecordingBacklog({
    settings: () => settingsStore!.getSnapshot(),
    read: (config) =>
      readRecordingLibrary(config.recordingSaveDirectory, config.recordingLibraryQuotaGb),
    queue: (items, organize) => voiceMemory.queueRecordings(items, organize),
    onError: () => {
      void diagnostics?.writeLog({
        category: "app",
        level: "warn",
        message: "Historical recording queue could not refresh; original files preserved",
      });
    },
  });
  const baselineAsr = createDefaultAsrProvisioner({
    enabled: () =>
      settingsStore!.getSnapshot().aiTranscriptionProvider === "cloud" &&
      settingsStore!.getSnapshot().isAiCloudLocalAssistEnabled === true,
    model: () => baselineAsrStatus(aiModels.getSnapshot().models),
    optIn: () => aiModels.requestBaselineAsr(),
    control: (action) => aiModels.controlModel("qwen3-asr-0.6b-force", action),
    canPrepare: () => !aiModels.shouldDeferBackgroundDownload(),
    canAssist: () => aiModels.canRunTask("transcription", false, "qwen3-asr-0.6b-force").runnable,
    onReady: automaticBacklog.refreshCached,
  });
  const offBaseline = aiModels.onStatus(() => baselineAsr.refresh());
  let followupTimer: NodeJS.Timeout | undefined;
  const offAutomaticFollowup = voiceMemory.onStatus((record) => {
    if (
      record.phase !== "ready" ||
      record.taskStatus !== "success" ||
      record.processingStage !== "storage" ||
      followupTimer
    )
      return;
    followupTimer = setTimeout(() => {
      followupTimer = undefined;
      automaticBacklog.refreshCached();
    }, 150);
    followupTimer.unref();
  });
  app.once("will-quit", () => {
    baselineAsr.stop();
    offBaseline();
    offAutomaticFollowup();
    if (followupTimer) clearTimeout(followupTimer);
  });
  shortcutsController = shortcuts;
  overlayController = overlay;
  gameDetectionController = gameDetection;
  aiModelManager = aiModels;
  aiRuntimeManager = aiRuntime;
  freeTokenLocalLlmProvider = freeTokenProvider;

  registerRecordingClipIpc(settingsStore, () => mainWindow);
  const transcribeAssistantLocally = async (
    filePath: string,
    durationMs: number,
    signal: AbortSignal,
    warmModel?: AiAsrModelId,
  ) => {
    const result = await aiRuntime.transcribeChunk({
      recordingId: `assistant-${randomUUID()}`,
      filePath,
      offsetMs: 0,
      durationMs,
      manual: true,
      resourceMode: "low",
      textOnly: true,
      warmOnly: Boolean(warmModel),
      modelId: warmModel,
      signal,
    });
    if (result.outputStatus === "vad_silence") return "";
    if (result.outputStatus !== "normal") throw Error("assistant_dictation_unavailable");
    return (
      result.segments
        .map((segment) => segment.text.trim())
        .filter(Boolean)
        .join(" ") || result.rawText
    );
  };
  const transcribeAssistantRemotely = async <T>(
    durationMs: number,
    signal: AbortSignal,
    transcribe: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> => {
    const deadline = AbortSignal.timeout(Math.max(ASSISTANT_DICTATION.cloudBudgetMs, durationMs));
    const requestSignal = AbortSignal.any([signal, deadline]);
    requestSignal.throwIfAborted();
    try {
      return await awaitTask(transcribe(requestSignal), requestSignal);
    } catch (error) {
      if (deadline.aborted && !signal.aborted)
        throw Error("assistant_dictation_timeout", { cause: error });
      throw error;
    }
  };
  const transcribeAssistantInCloud = async (
    audio: Uint8Array,
    durationMs: number,
    signal: AbortSignal,
    prepareAudioFile: () => Promise<string>,
    warmModel?: AiAsrModelId,
  ) => {
    if (warmModel) {
      const budget = AbortSignal.timeout(ASSISTANT_DICTATION.warmLocalBudgetMs);
      try {
        const text = await transcribeAssistantLocally(
          await prepareAudioFile(),
          durationMs,
          AbortSignal.any([signal, budget]),
          warmModel,
        );
        signal.throwIfAborted();
        if (!budget.aborted && text.trim()) return text;
      } catch {
        signal.throwIfAborted();
      }
    }
    return transcribeAssistantRemotely(durationMs, signal, (requestSignal) =>
      builtInAi.transcribeAssistantInput(audio, durationMs, requestSignal),
    );
  };
  const cancelAssistantStreaming = registerAssistantStreamingIpc(
    () => mainWindow,
    () => settingsStore?.getSnapshot().assistantStreamingModel,
  );
  registerAssistantDictationIpc(
    () => mainWindow,
    async (filePath, durationMs, signal) => {
      const provider = settingsStore?.getSnapshot().aiTranscriptionProvider ?? "cloud";
      if (provider === "local") return transcribeAssistantLocally(filePath, durationMs, signal);
      const result = await transcribeAssistantRemotely(durationMs, signal, (requestSignal) =>
        transcriptionProvider.transcribe(filePath, durationMs, provider, requestSignal),
      );
      return result.text;
    },
    ({ audio, durationMs }, signal, prepareAudioFile) => {
      const settings = settingsStore?.getSnapshot();
      if ((settings?.aiTranscriptionProvider ?? "cloud") !== "cloud") return undefined;
      const model = settings?.isAiCloudLocalAssistEnabled && settings.aiCloudLocalAsrModel;
      const warmModel =
        model && durationMs <= 5_000 && aiRuntime.isAsrWarmAndIdle(model) ? model : undefined;
      return transcribeAssistantInCloud(audio, durationMs, signal, prepareAudioFile, warmModel);
    },
    cancelAssistantStreaming,
  );
  const rooms = registerIpcHandlers({
    getMainWindow: () => mainWindow,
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
    onAutomaticTranscriptionChange: () => {
      automaticBacklog.refresh();
      baselineAsr.refresh();
    },
    customAiProvider,
    transcriptionProvider,
    huggingFaceAccess,
    consumePendingDeepLink,
  });

  registerAssetStudioIpc(() => mainWindow);
  registerStorageIpc(settingsStore, aiStorage, () => mainWindow, rooms.storageRecordingMaintenance);
  try {
    repairDevelopmentShortcuts();
    app.once("will-quit", watchDevelopmentShortcuts());
  } catch (error) {
    void diagnostics.writeLog({
      category: "app",
      level: "warn",
      message: "Development shortcuts could not be repaired",
      context: { error: error instanceof Error ? error.message : String(error) },
    });
  }
  mainWindow = createMainWindow({
    canUseSystemWeatherLocation,
    log: (level, message, context) => {
      void diagnostics?.writeLog({
        category: "app",
        level,
        message,
        context,
      });
    },
    logsDirectory: diagnostics.getSnapshot().logsDirectory,
  });

  // This one-time PowerShell cleanup is unrelated to first paint.
  void migrations.runOnce("legacy_startup_task_removed_v1", removeWindowsStartupTask).catch(
    (error) =>
      diagnostics?.writeLog({
        category: "app",
        level: "warn",
        message: "legacy startup task cleanup failed",
        context: { error: error instanceof Error ? error.message : String(error) },
      }) ?? Promise.resolve(),
  );

  // Model discovery and the voice-memory index are not required to paint or use
  // the room shell. Start them only after the window exists so a large local
  // model library cannot hold the entire application behind a blank startup.
  void prepareRuntime()
    .then(() =>
      Promise.all([
        aiModels.initialize(settings.aiProcessingMode, settings.aiAsrModel),
        voiceMemory.initialize(),
      ]),
    )
    .then(() => {
      automaticBacklog.initialize();
      baselineAsr.refresh();
    })
    .then(
      () =>
        diagnostics?.writeLog({
          category: "app",
          level: "info",
          message: "Deferred AI services initialized",
        }) ?? Promise.resolve(),
    )
    .catch(
      (error) =>
        diagnostics?.writeLog({
          category: "app",
          level: "error",
          message: "Deferred AI services failed to initialize",
          context: { error: error instanceof Error ? error.message : String(error) },
        }) ?? Promise.resolve(),
    );

  const initialAuthDeepLink = consumePendingAuthDeepLink();
  if (initialAuthDeepLink) dispatchAuthDeepLink(initialAuthDeepLink);

  await diagnostics.writeLog({
    category: "app",
    level: "info",
    message: "Main window created",
  });
  // Recovery stays off the startup critical path and coalesces explicit retries.
  void inspectWindowsNetworkPermissions();
  const firewallRecoveryTimer = setInterval(() => void inspectWindowsNetworkPermissions(), 300_000);
  firewallRecoveryTimer.unref();
  app.once("will-quit", () => clearInterval(firewallRecoveryTimer));
  void maybeRunVisualCapture(mainWindow).catch(async (error) => {
    await diagnostics?.writeLog({
      category: "app",
      level: "error",
      message: "Visual capture failed",
      context: {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
    });
    isQuitting = true;
    app.quit();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  let background: ReturnType<typeof registerBackgroundDesktop> | undefined;
  tray = createTrayController(
    () => mainWindow,
    async () => {
      if (voiceMemory.hasActiveTask()) {
        showWindow();
        const options = {
          type: "warning" as const,
          title: "转录仍在进行",
          message: "当前转录或整理还没有完成。",
          detail: "继续留在上号会保持任务运行；退出会暂停，下次可以接着处理。",
          buttons: ["继续处理", "退出并暂停"],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        };
        const result = mainWindow
          ? await dialog.showMessageBox(mainWindow, options)
          : await dialog.showMessageBox(options);
        if (result.response !== 1) return false;
        voiceMemory.pauseAll();
      }
      prepareForQuit("tray");
      return true;
    },
    () => {
      void background?.hide().catch(() => {
        diagnostics?.flightRecorder.record({
          source: "main",
          level: "warn",
          event: "background_hide_failed",
        });
      });
    },
  );
  const backgroundSettings = settingsStore;
  const attachBackgroundDesktop = (window: BrowserWindow) =>
    registerBackgroundDesktop({
      window,
      getTray: () => tray,
      settings: backgroundSettings,
      accounts,
      rooms,
      isQuitting: () => isQuitting,
      trace: (reason) =>
        diagnostics?.flightRecorder.record({ source: "main", level: "info", event: reason }),
    });
  background = attachBackgroundDesktop(mainWindow);

  app.on("before-quit", () => {
    voiceMemory.stop();
    aiModelManager?.stop();
    systemNotificationDelivery.closeAll();
    prepareForQuit("before-quit");
  });

  app.on("activate", () => {
    if (!mainWindow) {
      mainWindow = createMainWindow({
        canUseSystemWeatherLocation,
        log: (level, message, context) => {
          void diagnostics?.writeLog({
            category: "app",
            level,
            message,
            context,
          });
        },
        logsDirectory: diagnostics?.getSnapshot().logsDirectory,
      });
      mainWindow.on("closed", () => {
        mainWindow = null;
      });
      background = attachBackgroundDesktop(mainWindow);
      return;
    }

    showWindow();
  });
};

if (platformService.isWindows && !isVisualCapture()) app.setAppUserModelId(windowsAppUserModelId());
protocol.registerSchemesAsPrivileged([
  {
    scheme: RECORDING_MEDIA_PROTOCOL,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
  {
    scheme: QUICK_MESSAGE_MEDIA_PROTOCOL,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);
if (!isVisualCapture()) {
  if (process.defaultApp) {
    app.removeAsDefaultProtocolClient(SHANGHAO_PROTOCOL);
    app.setAsDefaultProtocolClient(SHANGHAO_PROTOCOL, process.execPath, [app.getAppPath()]);
  } else {
    app.setAsDefaultProtocolClient(SHANGHAO_PROTOCOL);
  }
}
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch(
  "proxy-bypass-list",
  ".ts.net;100.64.0.0/10;<local>;localhost;127.0.0.1;10.*;172.16.*;172.17.*;172.18.*;172.19.*;172.20.*;172.21.*;172.22.*;172.23.*;172.24.*;172.25.*;172.26.*;172.27.*;172.28.*;172.29.*;172.30.*;172.31.*;192.168.*",
);

app.on("second-instance", (_event, commandLine) => {
  if (commandLine.includes(QUIT_FOR_INSTALL_ARG)) {
    quitForInstall("installer-second-instance");
    return;
  }

  const invite = findDeepLinkInvite(commandLine);
  if (invite) {
    dispatchDeepLink(invite);
    return;
  }

  const authDeepLink = findDeepLinkAuth(commandLine);
  if (authDeepLink) {
    dispatchAuthDeepLink(authDeepLink);
    return;
  }

  showWindow();
});

app.on("open-url", (event, rawUrl) => {
  event.preventDefault();
  const invite = parseDeepLinkInvite(rawUrl);
  if (invite) dispatchDeepLink(invite);
  else if (findDeepLinkAuth([rawUrl])) dispatchAuthDeepLink(rawUrl);
});

// Visual capture uses its own userData and Documents paths, so it can coexist
// with a running development client without taking over that client's window.
const hasSingleInstanceLock =
  (!app.isPackaged && Boolean(process.env.SHANGHAO_CAPTURE_PATH)) ||
  app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  if (shouldQuitForInstall) {
    setTimeout(() => app.exit(0), 500).unref();
  }
  app.quit();
} else if (shouldQuitForInstall) {
  app.exit(0);
} else {
  void app
    .whenReady()
    .then(bootstrap)
    .catch(async (error) => {
      await showBootstrapError(error);
    });
}

app.on("window-all-closed", () => {
  app.quit();
});
