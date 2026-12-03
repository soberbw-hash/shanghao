import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useShallow } from "zustand/react/shallow";
import { selectAppProfileSettings } from "../features/settings/settingsProjection";

import {
  APPLE_MOTION_DURATION,
  APPLE_MOTION_EASE,
  isTemporaryRoomSessionId,
  RoomLifecycleState,
} from "@private-voice/shared";

import { AppErrorBoundary } from "../components/layout/AppErrorBoundary";
import { AppShell } from "../components/layout/AppShell";
import { InteractionPerformanceHud } from "../components/diagnostics/InteractionPerformanceHud";
import { runtimeHealthCollector } from "../features/diagnostics/runtimeHealthCollector";
import { RemoteAudioRenderer } from "../features/audio/RemoteAudioRenderer";
import { visualRuntimeController } from "../features/visual-runtime/VisualRuntimeController";
import {
  updateVisualWarmupActivity,
  waitForVisualIdle,
} from "../features/visual-runtime/waitForVisualIdle";
import { displayRefreshRateService } from "../features/visual-runtime/DisplayRefreshRateService";
import { useAppBootstrap } from "../hooks/useAppBootstrap";
import { useGlobalMuteSync } from "../hooks/useGlobalMuteSync";
import { usePhoneModeSync } from "../hooks/usePhoneModeSync";
import { useLocalAudioTransport } from "../hooks/useLocalAudioTransport";
import { useBackgroundAudioBalance } from "../features/audio/backgroundAudioBalance";
import { useMutedSpeechReminder } from "../hooks/useMutedSpeechReminder";
import { useUiFeedbackSounds } from "../hooks/useUiFeedbackSounds";
import { useWeatherPreload } from "../hooks/useWeatherPreload";
import { useTrayBackground } from "../hooks/useTrayBackground";
import { useAppRoomInvites } from "../hooks/useAppRoomInvites";
import { useGameRecordingMarkers } from "../features/room/useGameRecordingMarkers";
import { dispatchQuickMessageShortcut, leaveRoomOnAccountLoss } from "../hooks/useRoomState";
import { AccountPage } from "../pages/AccountPage";
import { RegistrationAlmanacIntro } from "../components/account/PersonalAlmanac";
import { SharedOverlays } from "../pages/SharedOverlays";
import { useAppStore } from "../store/appStore";
import { useRoomStore } from "../store/roomStore";
import { useSettingsStore } from "../store/settingsStore";
import { useAccountStore } from "../store/accountStore";
import { accountProfileAvatarSource } from "../features/account/accountAvatarPresets";
import { writeRendererLog } from "../utils/logger";
import { StartupRecoveryPage } from "../components/status/StartupRecoveryPage";
import { StartupSplashPage } from "../components/status/StartupSplashPage";
import { UpdateGatePage } from "../components/status/UpdateGatePage";
import { cloudBaseClientConfig } from "../config/cloudbase";

let roomPagePromise: Promise<typeof import("../pages/RoomPage")> | undefined;
const loadRoomPage = () => (roomPagePromise ??= import("../pages/RoomPage"));
const loadSettingsPage = () => import("../pages/SettingsPage");
const RoomPage = lazy(() => loadRoomPage().then(({ RoomPage: Page }) => ({ default: Page })));
const SettingsPage = lazy(() =>
  loadSettingsPage().then(({ SettingsPage: Page }) => ({ default: Page })),
);

export const App = () => {
  useAppBootstrap();
  useGlobalMuteSync();
  usePhoneModeSync();
  useLocalAudioTransport();
  useBackgroundAudioBalance();
  useMutedSpeechReminder();
  useWeatherPreload();
  useTrayBackground();
  useAppRoomInvites();
  useGameRecordingMarkers();

  useEffect(
    () => window.desktopApi.shortcuts.onQuickMessageTriggered(dispatchQuickMessageShortcut),
    [],
  );

  useEffect(() => {
    const stopVisualRuntime = visualRuntimeController.start();
    const handleDisplayLifecycle = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: string }>).detail?.reason ?? "";
      if (reason.startsWith("display-") || reason === "resume") {
        displayRefreshRateService.reset();
      }
    };
    window.addEventListener("shanghao:lifecycle-recovery", handleDisplayLifecycle);
    return () => {
      window.removeEventListener("shanghao:lifecycle-recovery", handleDisplayLifecycle);
      stopVisualRuntime();
    };
  }, []);

  const currentPage = useAppStore((state) => state.currentPage);
  const reduceMotion = useReducedMotion();
  const temporaryRoomId = useRoomStore((state) => state.room.temporaryRoom?.roomId);
  const roomLifecycle = useRoomStore((state) => state.room.lifecycleState);
  useEffect(() => {
    const sync = () => {
      const state = useAppStore.getState();
      updateVisualWarmupActivity(state.roomAction !== "idle", state.currentPage);
    };
    sync();
    return useAppStore.subscribe((state, previous) => {
      sync();
      if (
        previous.roomAction === "idle" &&
        (state.roomAction === "starting" || state.roomAction === "joining")
      )
        void loadRoomPage().catch(() => undefined);
    });
  }, []);
  const [hasOpenedSettings, setHasOpenedSettings] = useState(currentPage === "settings");
  const settingsReturnTo = useAppStore((state) => state.settingsReturnTo);
  const bootstrapPhase = useAppStore((state) => state.bootstrapPhase);
  const bootstrapMessage = useAppStore((state) => state.bootstrapMessage);
  const startupIssue = useAppStore((state) => state.startupIssue);
  const retryBootstrap = useAppStore((state) => state.retryBootstrap);
  const completeBootstrap = useAppStore((state) => state.completeBootstrap);
  const navigate = useAppStore((state) => state.navigate);
  const setSettingsReturnTo = useAppStore((state) => state.setSettingsReturnTo);
  const isHydrating = useSettingsStore((state) => state.isHydrating);
  const settings = useSettingsStore(useShallow(selectAppProfileSettings));
  const saveSettings = useSettingsStore((state) => state.saveSettings);
  const avatarDataUrl = useSettingsStore((state) => state.avatarDataUrl);
  const accountSnapshot = useAccountStore((state) => state.snapshot);
  const isAccountHydrating = useAccountStore((state) => state.isHydrating);
  useLayoutEffect(() => {
    const inRoom =
      currentPage === "room" ||
      (currentPage === "settings" && settingsReturnTo === "room") ||
      roomLifecycle === RoomLifecycleState.Opening ||
      roomLifecycle === RoomLifecycleState.Open;
    if (
      inRoom &&
      !isTemporaryRoomSessionId(temporaryRoomId) &&
      !isAccountHydrating &&
      ["signed_out", "verification_required", "unavailable"].includes(accountSnapshot.status)
    ) {
      leaveRoomOnAccountLoss();
    }
  }, [
    accountSnapshot.status,
    currentPage,
    settingsReturnTo,
    temporaryRoomId,
    isAccountHydrating,
    roomLifecycle,
  ]);
  const [accountConfigReady, setAccountConfigReady] = useState(!cloudBaseClientConfig);
  const startupSettled =
    accountConfigReady &&
    !isHydrating &&
    !isAccountHydrating &&
    accountSnapshot.status !== "loading" &&
    bootstrapPhase !== "booting" &&
    bootstrapPhase !== "checking-update";
  useUiFeedbackSounds(startupSettled && bootstrapPhase === "ready");
  useEffect(() => {
    if (!startupSettled) return;
    const cover = document.getElementById("app-preboot-cover");
    if (!cover) return;
    cover.classList.add("is-ready");
    const timer = window.setTimeout(() => {
      cover.remove();
      const view = document.querySelector("#root .entry-page button")
        ? "home"
        : document.querySelector("#root .account-page form")
          ? "account"
          : "other";
      void writeRendererLog("app", "info", "Startup cover dismissed", { view });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [startupSettled]);
  const hydrateAccount = useAccountStore((state) => state.hydrate);
  const syncLocalProfile = useRoomStore((state) => state.syncLocalProfile);

  useEffect(() => {
    if (bootstrapPhase !== "ready") return;
    return runtimeHealthCollector.start();
  }, [bootstrapPhase]);

  useEffect(() => {
    if (currentPage === "settings") setHasOpenedSettings(true);
  }, [currentPage]);

  useEffect(() => {
    if (!cloudBaseClientConfig) return;
    let active = true;
    void window.desktopApi.account
      .configureCloudBase(cloudBaseClientConfig)
      .catch((error) => {
        void writeRendererLog("app", "warn", "CloudBase local configuration failed", {
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        if (active) setAccountConfigReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!accountConfigReady) return;
    void hydrateAccount();
  }, [accountConfigReady, hydrateAccount]);

  useEffect(() => {
    const profile = accountSnapshot.profile;
    if (!settings || accountSnapshot.status !== "signed_in" || !profile) return;
    if (
      settings.profileId === profile.userId &&
      settings.nickname === profile.displayName &&
      settings.hasCompletedProfileSetup
    ) {
      return;
    }
    void saveSettings({
      profileId: profile.userId,
      nickname: profile.displayName,
      hasCompletedProfileSetup: true,
    });
  }, [accountSnapshot.profile, accountSnapshot.status, saveSettings, settings]);

  useEffect(() => {
    const root = document.documentElement;
    const syncFocus = () => root.classList.toggle("is-app-window-focused", document.hasFocus());
    syncFocus();
    window.addEventListener("focus", syncFocus);
    window.addEventListener("blur", syncFocus);
    return () => {
      window.removeEventListener("focus", syncFocus);
      window.removeEventListener("blur", syncFocus);
      root.classList.remove("is-app-window-focused");
    };
  }, []);

  useEffect(() => {
    if (!settings || bootstrapPhase !== "ready" || useRoomStore.getState().room.temporaryRoom) {
      return;
    }

    syncLocalProfile({
      userId: accountSnapshot.profile?.userId ?? accountSnapshot.guestId,
      username: accountSnapshot.profile?.username,
      displayName: accountSnapshot.profile?.displayName,
      avatarUrl:
        accountSnapshot.profile?.accountAvatarPresetId &&
        !accountSnapshot.profile.accountAvatarPresetId.startsWith("ip-")
          ? accountProfileAvatarSource(accountSnapshot.profile)
          : (accountSnapshot.profile?.avatarUrl ??
            accountProfileAvatarSource(accountSnapshot.profile)),
      isGuest: accountSnapshot.status === "guest",
      nickname: accountSnapshot.profile?.displayName ?? settings.nickname,
      avatarPath: settings.avatarPath,
      avatarDataUrl,
      avatarId: settings.avatarId,
    });
  }, [accountSnapshot, avatarDataUrl, bootstrapPhase, settings, syncLocalProfile]);

  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      void writeRendererLog("app", "error", "Unhandled renderer error", {
        message: event.message,
        filename: event.filename,
        line: event.lineno,
        column: event.colno,
        stack: event.error instanceof Error ? event.error.stack : undefined,
      });
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error
          ? { message: event.reason.message, stack: event.reason.stack }
          : { reason: String(event.reason) };

      void writeRendererLog("app", "error", "Unhandled promise rejection", reason);
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);

    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  useEffect(() => {
    if (bootstrapPhase !== "ready" || !startupSettled) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      // Let the home entrance finish, then warm one optional resource at a time.
      await waitForVisualIdle(signal, 1_200);
      await loadRoomPage();
      await waitForVisualIdle(signal);
      await visualRuntimeController.preloadAsset("room-scene", () =>
        import("../features/visual-runtime/sceneAssetWarmup").then(({ warmRoomSceneAssets }) =>
          warmRoomSceneAssets(signal),
        ),
      );
      await waitForVisualIdle(signal);
      await visualRuntimeController.preloadAsset("character-sprites", () =>
        import("../components/room/DeskAnimalSprite").then(({ preloadCharacterSpriteAssets }) =>
          preloadCharacterSpriteAssets(signal),
        ),
      );
      await waitForVisualIdle(signal);
      await loadSettingsPage();
    })().catch(() => undefined);
    return () => controller.abort();
  }, [bootstrapPhase, startupSettled]);

  useEffect(() => {
    if (!import.meta.env.DEV || bootstrapPhase !== "ready") {
      return;
    }

    const visualCapturePage = new URLSearchParams(window.location.search).get("visualCapture");
    if (visualCapturePage === "settings") {
      setSettingsReturnTo("home");
      navigate("settings");
    }
  }, [bootstrapPhase, navigate, setSettingsReturnTo]);

  const renderPage = () => {
    if (bootstrapPhase === "booting" || bootstrapPhase === "checking-update" || isHydrating) {
      return <StartupSplashPage message={bootstrapMessage} />;
    }

    if (isAccountHydrating || accountSnapshot.status === "loading") {
      return <StartupSplashPage message="正在检查登录状态..." />;
    }

    if (
      !(
        isTemporaryRoomSessionId(temporaryRoomId) &&
        (currentPage === "room" || (currentPage === "settings" && settingsReturnTo === "room"))
      ) &&
      (accountSnapshot.status === "signed_out" ||
        accountSnapshot.status === "verification_required" ||
        accountSnapshot.status === "unavailable")
    ) {
      return <AccountPage />;
    }

    if (bootstrapPhase === "update-gate") {
      return <UpdateGatePage />;
    }

    if (bootstrapPhase === "recovery") {
      return (
        <StartupRecoveryPage
          issue={startupIssue}
          onRetry={retryBootstrap}
          onContinue={completeBootstrap}
        />
      );
    }

    const isSettingsOpen = currentPage === "settings";
    const basePage = isSettingsOpen ? settingsReturnTo : currentPage;
    const shouldRenderSettings = hasOpenedSettings || isSettingsOpen;

    return (
      <Suspense fallback={<StartupSplashPage message="正在打开页面..." />}>
        <div className="app-page-stack">
          <div
            className={`app-page-layer app-page-base ${isSettingsOpen ? "is-obscured" : ""}`}
            aria-hidden={isSettingsOpen || undefined}
            inert={isSettingsOpen}
          >
            <motion.div
              key={basePage}
              className="app-route-motion"
              initial={reduceMotion ? false : { opacity: 0.9 }}
              animate={{ opacity: 1 }}
              transition={{
                duration: APPLE_MOTION_DURATION.panel,
                ease: APPLE_MOTION_EASE,
              }}
            >
              {basePage === "room" ? <RoomPage /> : <AccountPage />}
            </motion.div>
          </div>
          {shouldRenderSettings ? (
            <div
              className={`app-page-layer app-page-settings ${
                isSettingsOpen ? "is-active" : "is-inactive"
              }`}
              aria-hidden={!isSettingsOpen || undefined}
              inert={!isSettingsOpen}
            >
              <Suspense fallback={<StartupSplashPage message="正在打开设置…" />}>
                <SettingsPage isActive={isSettingsOpen} />
              </Suspense>
            </div>
          ) : null}
        </div>
      </Suspense>
    );
  };

  return (
    <AppShell>
      <AppErrorBoundary>
        {renderPage()}
        {bootstrapPhase === "ready" ? <RemoteAudioRenderer /> : null}
      </AppErrorBoundary>
      <SharedOverlays />
      <RegistrationAlmanacIntro />
      {import.meta.env.DEV ? <InteractionPerformanceHud route={currentPage} /> : null}
    </AppShell>
  );
};
