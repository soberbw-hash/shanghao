import { useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { selectOverlaySettings } from "../features/settings/settingsProjection";
import {
  getRoomChronicleDate,
  RoomConnectionState,
  type DailyRoomReport,
} from "@private-voice/shared";

import { ModalHost } from "../components/layout/ModalHost";
import { ToastRegion } from "../components/layout/ToastRegion";
import { OnboardingModal } from "../components/status/OnboardingModal";
import { ReconnectOverlay } from "../components/status/ReconnectOverlay";
import { SafeModeBanner } from "../components/status/SafeModeBanner";
import { UpdateModal } from "../components/status/UpdateModal";
import { ReleaseNotesModal } from "../components/status/ReleaseNotesModal";
import { DailyRoomReportModal } from "../components/status/DailyRoomReportModal";
import { VoiceReplayLibraryOverlay } from "../components/audio/VoiceReplayLibraryOverlay";
import { useAppStore } from "../store/appStore";
import { useRoomStore } from "../store/roomStore";
import { useSettingsStore } from "../store/settingsStore";
import { useDailyRoomReportStore } from "../store/dailyRoomReportStore";
import { retryActiveRoomConnection } from "../hooks/useRoomState";

const EMPTY_REPORTS: DailyRoomReport[] = [];
const getYesterdayDate = (): string => getRoomChronicleDate(Date.now() - 86_400_000);

export const SharedOverlays = () => {
  const isOnboardingOpen = useAppStore((state) => state.isOnboardingOpen);
  const setOnboardingOpen = useAppStore((state) => state.setOnboardingOpen);
  const roomState = useRoomStore((state) => state.room.connectionState);
  const isSafeMode = useAppStore((state) => state.isSafeMode);
  const startupIssue = useAppStore((state) => state.startupIssue);
  const dismissStartupIssue = useAppStore((state) => state.dismissStartupIssue);
  const retryBootstrap = useAppStore((state) => state.retryBootstrap);
  const bootstrapPhase = useAppStore((state) => state.bootstrapPhase);
  const currentPage = useAppStore((state) => state.currentPage);
  const settings = useSettingsStore(useShallow(selectOverlaySettings));
  const runtimeInfo = useSettingsStore((state) => state.runtimeInfo);
  const updatePhase = useSettingsStore((state) => state.updateStatus.phase);
  const saveSettings = useSettingsStore((state) => state.saveSettings);
  const roomId = useRoomStore((state) => state.room.roomId);
  const roomName = useRoomStore((state) => state.room.roomName);
  const reports = useDailyRoomReportStore((state) => state.reports[roomId] ?? EMPTY_REPORTS);
  const reportsLoaded = useDailyRoomReportStore((state) => state.loaded[roomId]);
  const [welcomeQueueReady, setWelcomeQueueReady] = useState(false);
  const roomEntryRef = useRef<string | undefined>(undefined);
  const [roomEntry, setRoomEntry] = useState<{ roomId: string; yesterdayDate: string }>();
  const recapShownFor = useRef<typeof roomEntry>(undefined);
  const [presentedRecap, setPresentedRecap] = useState<{
    entry: NonNullable<typeof roomEntry>;
    report: DailyRoomReport;
  }>();
  useEffect(
    () =>
      window.desktopApi.app.onRecordingNotice?.((notice, openImmediately) => {
        const open = () => {
          if (notice.kind === "voice-replay") {
            window.dispatchEvent(
              new CustomEvent("shanghao:open-voice-replay-library", { detail: notice.clipId }),
            );
            return;
          }
          const state = useAppStore.getState();
          if (state.currentPage !== "settings") state.setSettingsReturnTo(state.currentPage);
          state.setVoiceMemoryOpenTarget({ filePath: notice.filePath, startMs: 0 });
          state.navigate("settings");
        };
        if (openImmediately) open();
        else
          useAppStore.getState().pushToast({
            tone: "success",
            cardKind: notice.kind,
            title: notice.title,
            description: notice.body,
            actionLabel: notice.kind === "voice-replay" ? "查看片段" : "查看文字稿",
            onAction: open,
          });
      }),
    [],
  );
  const version = runtimeInfo?.version ?? "";
  const releasePending = Boolean(
    settings?.hasCompletedProfileSetup &&
    version &&
    version !== "0.0.0" &&
    settings.lastReleaseNotesVersionSeen !== version,
  );
  const updatePending =
    updatePhase === "downloaded" ||
    updatePhase === "ready_to_restart" ||
    updatePhase === "installing";

  useEffect(() => {
    if (releasePending) {
      setWelcomeQueueReady(false);
      return;
    }
    const timer = window.setTimeout(() => setWelcomeQueueReady(true), 420);
    return () => window.clearTimeout(timer);
  }, [releasePending]);

  // Arm the report once per room entry. A later transition from waiting for a
  // peer to connected must not be interpreted as a new room entry.
  useEffect(() => {
    if (currentPage !== "room") {
      roomEntryRef.current = undefined;
      setRoomEntry(undefined);
      setPresentedRecap(undefined);
      return;
    }
    if (roomEntryRef.current === roomId) return;
    roomEntryRef.current = roomId;
    setRoomEntry({ roomId, yesterdayDate: getYesterdayDate() });
  }, [currentPage, roomId]);

  const yesterdayDate = roomEntry?.yesterdayDate ?? getYesterdayDate();
  const yesterdayReport = reports.find((report) => report.date === yesterdayDate);
  const showDailyReport = Boolean(
    bootstrapPhase === "ready" &&
    welcomeQueueReady &&
    !releasePending &&
    !updatePending &&
    currentPage === "room" &&
    roomEntry?.roomId === roomId &&
    reportsLoaded &&
    yesterdayReport?.hadActivity &&
    settings?.lastDailyRoomReportSeen?.[roomId] !== yesterdayDate &&
    (roomState === RoomConnectionState.WaitingPeer ||
      roomState === RoomConnectionState.Connected ||
      roomState === RoomConnectionState.Degraded),
  );

  useEffect(() => {
    if (!showDailyReport || !roomEntry || !yesterdayReport || recapShownFor.current === roomEntry)
      return;
    recapShownFor.current = roomEntry;
    setPresentedRecap({ entry: roomEntry, report: yesterdayReport });
  }, [roomEntry, showDailyReport, yesterdayReport]);

  const activeRecap =
    currentPage === "room" && presentedRecap?.entry === roomEntry && roomEntry?.roomId === roomId
      ? presentedRecap
      : undefined;

  return (
    <>
      <ToastRegion />
      <VoiceReplayLibraryOverlay />
      {bootstrapPhase === "ready" && !updatePending ? <ReleaseNotesModal /> : null}
      {activeRecap ? (
        <DailyRoomReportModal
          key={`${roomId}-${yesterdayDate}`}
          report={yesterdayReport ?? activeRecap.report}
          roomName={roomName}
          onClose={() => {
            setPresentedRecap(undefined);
            void saveSettings({
              lastDailyRoomReportSeen: {
                ...settings?.lastDailyRoomReportSeen,
                [roomId]: yesterdayDate,
              },
            });
          }}
        />
      ) : null}
      {bootstrapPhase === "ready" ? <UpdateModal /> : null}
      {isSafeMode && bootstrapPhase === "ready" ? (
        <SafeModeBanner
          issue={startupIssue}
          onRetry={retryBootstrap}
          onDismiss={dismissStartupIssue}
        />
      ) : null}
      <ModalHost>
        <OnboardingModal isOpen={isOnboardingOpen} onClose={() => setOnboardingOpen(false)} />
      </ModalHost>
      <ReconnectOverlay
        isVisible={roomState === RoomConnectionState.Reconnecting}
        onRetry={() => retryActiveRoomConnection()}
        onLeave={() => window.dispatchEvent(new Event("shanghao:leave-reconnecting-room"))}
      />
    </>
  );
};
