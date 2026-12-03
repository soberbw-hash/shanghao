import { GeneralSettingsCard } from "../components/settings/GeneralSettingsCard";
import { lazy, memo, Suspense, useCallback, useEffect, useLayoutEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";

import type { AppSettings, WindowsIntegrationStatus } from "@private-voice/shared";
import { cn } from "@private-voice/ui";

import { playUiSound } from "../features/audio/uiSound";
import { interactionPerformanceMonitor } from "../features/diagnostics/interactionPerformanceMonitor";
import { rendererPerformanceMonitor } from "../features/diagnostics/rendererPerformanceMonitor";
import { useRenderProfiler } from "../features/diagnostics/renderProfiler";
import { observeWindowsIntegration } from "../features/diagnostics/observeWindowsIntegration";
import {
  cacheSettingsSection,
  getInitialSettingsSection,
  readRequestedSettingsSection,
  settingsSectionSignature,
  type SettingsSectionId,
} from "../features/settings/settingsSectionState";
import { useSettingsContentTransition } from "../features/settings/useSettingsContentTransition";
import { PageContainer } from "../components/layout/PageContainer";
import { AudioSettingsCard } from "../components/settings/AudioSettingsCard";
import { AboutSettingsCard } from "../components/settings/AboutSettingsCard";
import { AccountSettingsCard } from "../components/settings/AccountSettingsCard";
import { SettingsPageHeader } from "../components/settings/SettingsPageHeader";
import {
  SettingsNavigation,
  settingsSections as sections,
} from "../components/settings/SettingsNavigation";
import { QuickMessageSettingsCard } from "../components/settings/QuickMessageSettingsCard";
import { StartupSplashPage } from "../components/status/StartupSplashPage";
import { useAppStore } from "../store/appStore";
import { useAudioStore } from "../store/audioStore";
import { useSettingsStore } from "../store/settingsStore";
import { toUserFacingError } from "../utils/userFacingError";

const loadRecordingLibrarySettings = () =>
  import("../components/settings/RecordingLibrarySettingsCard");
const loadAiSettings = () => import("../components/settings/AiVoiceMemorySettingsCard");
const RecordingLibrarySettingsCard = lazy(() =>
  loadRecordingLibrarySettings().then(({ RecordingLibrarySettingsCard: Card }) => ({
    default: memo(Card),
  })),
);
const AiVoiceMemorySettingsCard = lazy(() =>
  loadAiSettings().then(({ AiVoiceMemorySettingsCard: Card }) => ({ default: memo(Card) })),
);
let cachedWindowsDiagnostics: WindowsIntegrationStatus | undefined;

export const SettingsPage = ({ isActive = true }: { isActive?: boolean }) => {
  const navigate = useAppStore((state) => state.navigate);
  const settingsReturnTo = useAppStore((state) => state.settingsReturnTo);
  const pushToast = useAppStore((state) => state.pushToast);
  const voiceMemoryOpenTarget = useAppStore((state) => state.voiceMemoryOpenTarget);
  const [settingsView, setSettingsView] = useState(() => {
    const initialSection = getInitialSettingsSection();
    return {
      activeSection: initialSection,
      visitedSections: new Set<SettingsSectionId>([initialSection]),
      revision: 0,
      ready: false,
    };
  });
  const { activeSection } = settingsView;
  useSettingsStore((state) => settingsSectionSignature(state.settings, activeSection));
  const settings = useSettingsStore.getState().settings;
  const runtimeInfo = useSettingsStore((state) => state.runtimeInfo);
  const updateInfo = useSettingsStore((state) => state.updateInfo);
  const updateStatus = useSettingsStore((state) => state.updateStatus);
  const saveSettings = useSettingsStore((state) => state.saveSettings);
  const checkUpdates = useSettingsStore((state) => state.checkUpdates);
  const inputDevices = useAudioStore((state) => state.inputDevices);
  const outputDevices = useAudioStore((state) => state.outputDevices);
  const [windowsDiagnostics, setWindowsDiagnostics] = useState<
    WindowsIntegrationStatus | undefined
  >(cachedWindowsDiagnostics);
  const [isWindowsDiagnosticsLoading, setIsWindowsDiagnosticsLoading] =
    useState(!cachedWindowsDiagnostics);
  const [hasReadWindowsDiagnostics, setHasReadWindowsDiagnostics] = useState(
    Boolean(cachedWindowsDiagnostics),
  );
  const [isChangingIconOverlays, setIsChangingIconOverlays] = useState(false);
  const [saveNotice, setSaveNotice] = useState("设置会自动保存");
  const isSectionPending =
    activeSection === "general"
      ? !hasReadWindowsDiagnostics
      : (activeSection === "account" || activeSection === "ai" || activeSection === "recordings") &&
        !settingsView.ready;
  const sectionScrollRef = useSettingsContentTransition(
    isSectionPending ? "" : activeSection,
    ":scope > .settings-section-motion:not([hidden]):not([inert])",
    isActive,
  );
  const isSettingsReady = Boolean(settings);
  const revision = settingsView.revision;
  const markContentReady = useCallback(() => {
    setSettingsView((view) =>
      view.revision === revision && !view.ready ? { ...view, ready: true } : view,
    );
  }, [revision]);
  const openSection = useCallback((next: SettingsSectionId) => {
    setSettingsView((view) => {
      if (next === view.activeSection) return view;
      return {
        activeSection: next,
        visitedSections: cacheSettingsSection(view.visitedSections, next),
        revision: view.revision + 1,
        ready: false,
      };
    });
  }, []);

  useRenderProfiler("SettingsPage", {
    activeSection,
    cachedSections: settingsView.visitedSections.size,
    isActive,
  });

  useEffect(() => {
    if (!import.meta.env.DEV || !isActive) return;
    return rendererPerformanceMonitor.start();
  }, [isActive]);

  useEffect(() => {
    if (!isActive || !isSettingsReady) return;
    const idleIds: number[] = [];
    let active = true;
    const scheduleIdle = (task: () => void, timeout: number, fallbackDelay: number) => {
      return window.setTimeout(() => {
        if (typeof window.requestIdleCallback === "function") {
          idleIds.push(window.requestIdleCallback(task, { timeout }));
        } else {
          task();
        }
      }, fallbackDelay);
    };

    const timerIds = [
      scheduleIdle(
        () => {
          void loadAiSettings()
            .then(({ preloadAiVoiceMemorySnapshot }) => {
              if (active) return preloadAiVoiceMemorySnapshot();
            })
            .catch(() => undefined);
        },
        900,
        350,
      ),
      scheduleIdle(
        () => {
          void loadRecordingLibrarySettings()
            .then(({ preloadRecordingLibrary }) => {
              if (active) return preloadRecordingLibrary();
            })
            .catch(() => undefined);
        },
        2_800,
        1_100,
      ),
    ];

    return () => {
      active = false;
      idleIds.forEach((id) => window.cancelIdleCallback?.(id));
      timerIds.forEach((id) => window.clearTimeout(id));
    };
  }, [isActive, isSettingsReady]);

  const handleSaveSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      setSaveNotice("正在保存...");
      try {
        await saveSettings(patch);
        setSaveNotice("已保存");
      } catch (error) {
        setSaveNotice("保存失败");
        pushToast({
          tone: "danger",
          ...toUserFacingError(error, "settings"),
        });
        throw error;
      }
    },
    [pushToast, saveSettings],
  );

  useEffect(() => {
    if (!isActive) return;
    const requestedSection = readRequestedSettingsSection();
    if (!requestedSection) return;
    openSection(requestedSection);
  }, [isActive, openSection]);

  useEffect(() => {
    if (voiceMemoryOpenTarget) openSection("recordings");
  }, [openSection, voiceMemoryOpenTarget]);

  useEffect(() => {
    if (!isActive || activeSection !== "general") return;
    setIsWindowsDiagnosticsLoading(!cachedWindowsDiagnostics);
    return observeWindowsIntegration(
      (snapshot) => {
        cachedWindowsDiagnostics = snapshot;
        setWindowsDiagnostics(snapshot);
      },
      () => {
        setIsWindowsDiagnosticsLoading(false);
        setHasReadWindowsDiagnostics(true);
      },
      () => {
        if (!cachedWindowsDiagnostics) setWindowsDiagnostics(undefined);
      },
    );
  }, [activeSection, isActive]);

  useLayoutEffect(() => {
    sectionScrollRef.current?.scrollTo(0, 0);
  }, [activeSection, sectionScrollRef]);

  if (!settings) {
    return <StartupSplashPage message="正在准备设置..." />;
  }

  const selectSection = (nextSection: SettingsSectionId) => {
    if (nextSection === activeSection) return;
    const interactionId = interactionPerformanceMonitor.begin(
      `settings:${activeSection}->${nextSection}`,
      "settings",
    );
    interactionPerformanceMonitor.mark(interactionId, "visual-feedback-start");
    playUiSound("settings-section");
    interactionPerformanceMonitor.mark(interactionId, "route-transition-start");
    openSection(nextSection);
    interactionPerformanceMonitor.afterNextPaint(interactionId);
  };

  const handleIconOverlayChange = (hidden: boolean) => {
    if (isChangingIconOverlays) return;
    setIsChangingIconOverlays(true);
    void window.desktopApi.windows
      .setIconOverlaysHidden(hidden)
      .then((iconOverlays) => {
        setWindowsDiagnostics((current) => {
          if (!current) return current;
          const next = { ...current, iconOverlays };
          cachedWindowsDiagnostics = next;
          return next;
        });
        pushToast({
          tone: hidden && !iconOverlays.hidden ? "warning" : "success",
          title: iconOverlays.externallyManaged
            ? "已更新上号的图标设置"
            : hidden
              ? iconOverlays.hidden
                ? "已设置隐藏图标标记"
                : "图标标记设置未完成"
              : "已撤销上号的图标设置",
          description: iconOverlays.externallyManaged
            ? iconOverlays.message
            : hidden
              ? "Windows 图标显示可能需要重新登录；管理员授权仍会正常弹出。"
              : "已撤销上号写入的标记设置，其他软件的更改会保留。",
        });
      })
      .catch((error) =>
        pushToast({
          tone: "danger",
          ...toUserFacingError(error, "settings"),
        }),
      )
      .finally(() => setIsChangingIconOverlays(false));
  };
  const content: Record<SettingsSectionId, React.ReactNode> = {
    account: (
      <AccountSettingsCard
        onContentReady={
          isActive && activeSection === "account" && isSectionPending ? markContentReady : undefined
        }
      />
    ),
    general: (
      <GeneralSettingsCard
        settings={settings}
        onChange={(patch) => void handleSaveSettings(patch)}
        windowsStatus={windowsDiagnostics}
        loadingWindows={isWindowsDiagnosticsLoading || isChangingIconOverlays}
        onIconOverlayChange={handleIconOverlayChange}
      />
    ),
    audio: (
      <div className="space-y-4">
        <AudioSettingsCard
          settings={settings}
          inputDevices={inputDevices}
          outputDevices={outputDevices}
          onChange={(patch) => void handleSaveSettings(patch)}
        />
      </div>
    ),
    quickMessages: (
      <QuickMessageSettingsCard
        settings={settings}
        onChange={(patch) => void handleSaveSettings(patch)}
        onExport={async () => {
          try {
            const directory = await window.desktopApi.quickMessages.export();
            if (directory) {
              pushToast({
                tone: "success",
                title: "语音包已导出",
                description: `已保存到：${directory}`,
              });
            }
          } catch {
            pushToast({ tone: "danger", title: "导出失败", description: "请重试。" });
          }
        }}
      />
    ),
    recordings: (
      <Suspense fallback={null}>
        <RecordingLibrarySettingsCard
          isActive={isActive && activeSection === "recordings"}
          settings={settings}
          onChange={handleSaveSettings}
          pushToast={pushToast}
          openTarget={voiceMemoryOpenTarget}
          onContentReady={isSectionPending ? markContentReady : undefined}
        />
      </Suspense>
    ),
    ai: (
      <Suspense fallback={null}>
        <AiVoiceMemorySettingsCard
          isActive={isActive && activeSection === "ai"}
          settings={settings}
          onChange={handleSaveSettings}
          pushToast={pushToast}
          onContentReady={isSectionPending ? markContentReady : undefined}
        />
      </Suspense>
    ),
    about: (
      <AboutSettingsCard
        isActive={isActive && activeSection === "about"}
        runtimeInfo={runtimeInfo}
        updateInfo={updateInfo}
        updateStatus={updateStatus}
        onCheckUpdates={checkUpdates}
      />
    ),
  };

  return (
    <>
      <PageContainer
        className={`settings-page ${
          activeSection === "recordings"
            ? "settings-page--recording-library overflow-hidden"
            : "overflow-hidden"
        }`}
      >
        <div
          className={cn(
            "settings-page-shell",
            activeSection === "recordings" && "settings-recording-shell",
          )}
        >
          <SettingsPageHeader saveNotice={saveNotice} onBack={() => navigate(settingsReturnTo)} />
          <div
            className={`mt-2 grid gap-5 lg:grid-cols-[168px_minmax(0,1fr)] ${
              activeSection === "recordings" ? "settings-recording-layout" : "settings-fixed-layout"
            }`}
          >
            <SettingsNavigation activeSection={activeSection} onSelect={selectSection} />
            <div
              ref={sectionScrollRef}
              className={cn(
                "settings-section-viewport min-w-0",
                isSectionPending && "is-preparing",
              )}
              data-settings-content-scroll={activeSection !== "recordings" ? "" : undefined}
            >
              {isSectionPending && (
                <div className="settings-section-loading" role="status">
                  <LoaderCircle aria-hidden="true" />
                  <span>正在加载{sections.find(({ id }) => id === activeSection)?.label}…</span>
                </div>
              )}
              {sections.map(({ id }) => {
                if (!settingsView.visitedSections.has(id)) return null;
                const isCurrentSection = id === activeSection;
                return (
                  <div
                    key={id}
                    hidden={!isCurrentSection}
                    inert={isCurrentSection && isSectionPending}
                    aria-hidden={!isCurrentSection || isSectionPending}
                    className={cn(
                      "settings-section-motion min-w-0",
                      id === "recordings" && "settings-recording-content",
                    )}
                  >
                    {content[id]}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </PageContainer>
    </>
  );
};
