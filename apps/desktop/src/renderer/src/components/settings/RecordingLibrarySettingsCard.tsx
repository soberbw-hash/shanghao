import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import { motionTransition } from "../../features/motion/motionSystem";
import {
  Check,
  ChevronDown,
  FolderOpen,
  FolderSearch,
  Gauge,
  ListChecks,
  MapPin,
  Pause,
  Pencil,
  Play,
  SkipBack,
  SkipForward,
  Star,
  TestTube2,
  Trash2,
} from "lucide-react";

import {
  AI_ASR_MODEL_NAMES,
  hasInvalidVoiceMemoryResult,
  RecordingState,
  type AppSettings,
  type RecordingLibraryItem,
  type RecordingLibrarySnapshot,
  type VoiceMemoryRecord,
  type VoiceMemorySummary,
} from "@private-voice/shared";

import { Button } from "../base/Button";
import { VoiceReplayLibraryButton } from "../audio/VoiceReplayLibraryButton";
import { RecordingRecycleBinButton } from "./RecordingRecycleBinButton";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { Switch } from "../base/Switch";
import { VoiceMemoryDetail } from "./VoiceMemoryDetail";
import { ModelTestPanel } from "./ModelTestPanel";
import { RecordingMarkerBar } from "./RecordingMarkerBar";
import { RecordingRangeClip, type ClipRange } from "./RecordingRangeClip";
import { RecordingRenameDialog } from "./RecordingRenameDialog";
import { RecordingCardMeta } from "./RecordingCardMeta";
import { RecordingLibraryFiltersControl } from "./RecordingLibraryFilters";
import {
  EMPTY_RECORDING_FILTERS,
  filterRecordingLibrary,
  type RecordingLibraryFilters,
} from "../../features/recording/recordingLibrarySearch";
import { useRecordingDurations } from "../../hooks/useRecordingDurations";
import { useRecordingClipPreview } from "../../hooks/useRecordingClipPreview";
import { useRecordingStore } from "../../store/recordingStore";
import { createRecordingLibraryCache } from "../../features/recording/recordingLibraryCache";
import { subscribeSharedRecordingRefresh } from "../../features/recording/sharedRecordingRefresh";
import { formatRecordingBytes } from "../../features/recording/recordingSize";
import { recordingDisplayTitle } from "../../features/recording/recordingDisplayTitle";
import { recordingTimePeriod } from "../../features/recording/recordingTimePeriod";
import { isVoiceMemoryTranscriptionComplete } from "../../features/ai/voiceMemoryPresentation";

interface RecordingLibrarySettingsCardProps {
  isActive?: boolean;
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => Promise<void> | void;
  pushToast: (toast: {
    tone: "neutral" | "success" | "danger";
    title: string;
    description?: string;
  }) => void;
  openTarget?: { filePath: string; startMs: number; requestId: number };
  onContentReady?: () => void;
}

const recordingLibraryCache = createRecordingLibraryCache(() => window.desktopApi.recording.list());
export const preloadRecordingLibrary = (): Promise<RecordingLibrarySnapshot> =>
  recordingLibraryCache.read();

type RecordingFilter = "all" | "favorites";
const RECORDING_RENDER_BATCH = 24;

const DATE_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" });
const TIME_FORMAT = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const formatBytes = formatRecordingBytes;

const formatTime = (seconds: number): string => {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  const hours = Math.floor(safe / 3_600);
  const minutes = Math.floor((safe % 3_600) / 60);
  const secondsPart = String(safe % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${secondsPart}`
    : `${minutes}:${secondsPart}`;
};

const compactTranscriptionModelNames = {
  "qwen3-asr-1.7b-force": "Qwen3-ASR-1.7B + Force",
  "qwen3-asr-0.6b-force": "Qwen3-ASR-0.6B + Force",
  "fun-asr-nano-2512": "Fun-ASR-Nano",
  "glm-asr-nano-2512": "GLM-ASR-Nano",
  "fireredasr2-aed": "FireRedASR2-AED",
  "paraformer-zh": "Paraformer 中文套件",
  "moss-transcribe-diarize-0.9b-q8_0": "MOSS 0.9B（Q8）",
  "ark-asr-3b-q8_0": "ARK-ASR-3B Q8_0",
} as const satisfies Record<keyof typeof AI_ASR_MODEL_NAMES, string>;

const toVoiceMemorySummary = (record: VoiceMemoryRecord): VoiceMemorySummary => ({
  recordingId: record.recordingId,
  filePath: record.filePath,
  roomId: record.roomId,
  roomName: record.roomName,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
  phase: record.phase,
  progress: record.progress,
  taskStatus: record.taskStatus,
  processingStage: record.processingStage,
  errorMessage: record.errorMessage,
  transcriptionModel: record.transcriptionModel,
  transcriptCount: record.transcript.length,
  speakerCount: record.speakers.length,
  chapterCount: record.chapters.length,
  highlightCount: record.highlights.length,
  markerCount: record.markerTitles.length,
  transcriptionComplete: isVoiceMemoryTranscriptionComplete(record),
  invalidResult: hasInvalidVoiceMemoryResult(record),
});

const voiceMemoryStatus = (
  record: VoiceMemorySummary | undefined,
):
  | {
      label: string;
      modelLabel?: string;
      modelTitle?: string;
      progress?: number;
      tone: string;
    }
  | undefined => {
  if (!record) return undefined;
  const progress = record.progress;
  const builtinCloud = record.transcriptionModel?.id === "siliconflow-sensevoice-small";
  const modelLabel = builtinCloud
    ? "内置云端转录"
    : record.transcriptionModel
      ? (compactTranscriptionModelNames[
          record.transcriptionModel.id as keyof typeof compactTranscriptionModelNames
        ] ?? record.transcriptionModel.name)
      : record.transcriptCount > 0
        ? "模型未知"
        : undefined;
  const modelTitle = builtinCloud
    ? "转录模型：内置云端转录"
    : record.transcriptionModel
      ? `转录模型：${record.transcriptionModel.name}${record.transcriptionModel.version ? `\n版本：${record.transcriptionModel.version}` : ""}`
      : record.transcriptCount > 0
        ? "这条历史转录没有保存模型信息"
        : undefined;
  if (record.phase === "transcribing") {
    return { label: `转录中 ${progress}%`, modelLabel, modelTitle, progress, tone: "is-working" };
  }
  if (record.phase === "organizing") {
    return {
      label: "转录完成 · 正在整理",
      modelLabel,
      modelTitle,
      progress: 100,
      tone: "is-working",
    };
  }
  if (record.phase === "ready") {
    if (record.errorMessage === "no_reliable_speech") {
      return { label: "未检测到可用人声", tone: "is-paused" };
    }
    if (record.invalidResult) {
      return { label: "旧结果需重新转录", tone: "is-error" };
    }
    if (!record.transcriptionComplete) {
      return {
        label: record.transcriptCount ? `部分转录 ${progress}%` : "转录未完成",
        modelLabel,
        modelTitle,
        progress: progress || undefined,
        tone: "is-paused",
      };
    }
    if (record.errorMessage?.startsWith("organize_failed:")) {
      return {
        label: "转录完成 · 整理未完成",
        modelLabel,
        modelTitle,
        tone: "is-muted",
        progress: 100,
      };
    }
    return { label: "转录完成", modelLabel, modelTitle, progress: 100, tone: "is-ready" };
  }
  if (record.phase === "paused") {
    return {
      label: record.errorMessage?.startsWith("manual_required:long_recording")
        ? "长录音需手动转录"
        : record.errorMessage === "deferred:automatic_transcription_disabled"
          ? "自动转录已关闭"
          : record.errorMessage?.startsWith("deferred:")
            ? /^deferred:(?:cloud|custom)_asr_(?:http_|network_error|timeout)/.test(
                record.errorMessage,
              )
              ? "等待云端重试"
              : "等待后台处理"
            : `已暂停 ${progress}%`,
      progress: progress || undefined,
      modelLabel,
      modelTitle,
      tone: "is-paused",
    };
  }
  if (record.phase === "error") {
    const organizationFailed = record.processingStage === "organize" && record.transcriptCount;
    return {
      label: organizationFailed
        ? "转录完成 · 整理失败"
        : record.transcriptCount
          ? `已保留当前文字 ${progress}%`
          : "转录失败",
      modelLabel,
      modelTitle,
      progress: organizationFailed ? 100 : progress || undefined,
      tone: "is-error",
    };
  }
  return { label: "排队中", tone: "is-queued" };
};

const recordingDate = (item: RecordingLibraryItem): Date =>
  new Date(item.createdAt || item.modifiedAt);

const dateLabel = (dateKey: string): string => {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (dateKey === DATE_FORMAT.format(today)) return "今天";
  if (dateKey === DATE_FORMAT.format(yesterday)) return "昨天";
  const [year, month, day] = dateKey.split("-");
  return `${year} 年 ${Number(month)} 月 ${Number(day)} 日`;
};

export const RecordingLibrarySettingsCard = ({
  isActive = true,
  settings,
  onChange,
  pushToast,
  openTarget,
  onContentReady,
}: RecordingLibrarySettingsCardProps) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const recordingPanelRef = useRef<HTMLElement>(null);
  const storageSettingsRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const panel = storageSettingsRef.current;
      if (panel?.open && event.target instanceof Node && !panel.contains(event.target))
        panel.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  const [library, setLibrary] = useState<RecordingLibrarySnapshot | undefined>(
    recordingLibraryCache.peek(),
  );
  const [selectedId, setSelectedId] = useState<string>();
  const [clipRange, setClipRange] = useState<ClipRange>();
  const clipPreview = useRecordingClipPreview(audioRef, selectedId);
  const [recordingFilter, setRecordingFilter] = useState<RecordingFilter>("all");
  const [contentFilters, setContentFilters] =
    useState<RecordingLibraryFilters>(EMPTY_RECORDING_FILTERS);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const resetClipPreview = clipPreview.reset;
  const seekTranscript = useCallback(
    (offsetMs: number) => {
      resetClipPreview();
      if (audioRef.current) audioRef.current.currentTime = offsetMs / 1_000;
      setCurrentTime(offsetMs / 1_000);
    },
    [resetClipPreview],
  );
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [playbackError, setPlaybackError] = useState<string>();
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedRecordingIds, setSelectedRecordingIds] = useState<Set<string>>(() => new Set());
  const [pendingBatchDelete, setPendingBatchDelete] = useState<RecordingLibraryItem[]>();
  const [isDeletingBatch, setIsDeletingBatch] = useState(false);
  const [renamingItem, setRenamingItem] = useState<RecordingLibraryItem>();
  const [renderLimit, setRenderLimit] = useState(RECORDING_RENDER_BATCH);
  const [isLibraryLoading, setIsLibraryLoading] = useState(!recordingLibraryCache.peek());
  const [hasReadLibrary, setHasReadLibrary] = useState(false);
  const [libraryReadFailed, setLibraryReadFailed] = useState(false);
  const [libraryReadAttempt, setLibraryReadAttempt] = useState(0);
  const [hasReadVoiceMemories, setHasReadVoiceMemories] = useState(false);
  const [readyTranscriptId, setReadyTranscriptId] = useState<string>();
  const [readyAudioId, setReadyAudioId] = useState<string>();
  const recordingState = useRecordingStore((state) => state.status.state);
  const recordingBusy = [
    RecordingState.Preparing,
    RecordingState.Recording,
    RecordingState.Stopping,
    RecordingState.Saving,
  ].includes(recordingState);
  const [pendingSeekMs, setPendingSeekMs] = useState<number>();
  const [voiceMemories, setVoiceMemories] = useState<Record<string, VoiceMemorySummary>>({});
  const [isModelComparisonOpen, setIsModelComparisonOpen] = useState(false);
  const [transcriptionToolbar, setTranscriptionToolbar] = useState<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const reloadGeneration = useRef(0);

  const reload = useCallback(async (refresh = true) => {
    if (typeof window.desktopApi.recording.list !== "function") {
      throw new Error("recording_library_restart_required");
    }
    const generation = ++reloadGeneration.current;
    const next = await recordingLibraryCache.read(refresh);
    if (generation !== reloadGeneration.current) return;
    setLibrary(next);
    setSelectedRecordingIds((current) => {
      const existingIds = new Set(next.items.map((item) => item.id));
      return new Set([...current].filter((id) => existingIds.has(id)));
    });
    setSelectedId((current) =>
      current && next.items.some((item) => item.id === current) ? current : next.items[0]?.id,
    );
  }, []);

  useEffect(() => {
    if (!isActive) return;
    return subscribeSharedRecordingRefresh(reload);
  }, [isActive, reload]);

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    setLibraryReadFailed(false);
    if (!recordingLibraryCache.peek()) setIsLibraryLoading(true);
    // A cold section can share an in-flight prefetch. A warm entry still checks for disk changes.
    void reload(Boolean(recordingLibraryCache.peek()))
      .catch((error) => {
        if (!active) return;
        setLibraryReadFailed(true);
        pushToast({
          tone: "danger",
          title: "录音库读取失败",
          description:
            error instanceof Error && error.message === "recording_library_restart_required"
              ? "请完全退出并重新打开上号，让主进程加载新版录音库。"
              : error instanceof Error &&
                  error.message.includes("recording_library_metadata_invalid")
                ? "录音目录中的记录文件无法读取，原文件已保留。请先备份录音目录，修复前不要清理录音。"
                : "请检查保存目录和标记文件。录音原文件已保留。",
        });
      })
      .finally(() => {
        if (active) {
          setIsLibraryLoading(false);
          setHasReadLibrary(true);
        }
      });
    return () => {
      active = false;
    };
  }, [
    isActive,
    libraryReadAttempt,
    pushToast,
    reload,
    settings.recordingLibraryQuotaGb,
    settings.recordingSaveDirectory,
  ]);

  useEffect(() => {
    if (!isActive) return;
    let active = true;
    const unsubscribe = window.desktopApi.ai.onVoiceMemoryStatus?.((record) => {
      if (!active) return;
      setVoiceMemories((current) => ({
        ...current,
        [record.recordingId]: toVoiceMemorySummary(record),
      }));
    });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [isActive]);

  useEffect(() => {
    if (!isActive) return undefined;
    let active = true;
    const loadVoiceMemoryStatuses = () => {
      return Promise.resolve()
        .then(() => window.desktopApi.ai.listVoiceMemories())
        .then((records) => {
          if (!active) return;
          setVoiceMemories((current) => {
            const next = { ...current };
            for (const record of records) {
              const existing = next[record.recordingId];
              if (!existing || existing.updatedAt <= record.updatedAt) {
                next[record.recordingId] = record;
              }
            }
            return next;
          });
        })
        .catch(() => undefined)
        .finally(() => {
          if (active) setHasReadVoiceMemories(true);
        });
    };
    void loadVoiceMemoryStatuses();
    const stopRefresh = subscribeSharedRecordingRefresh(loadVoiceMemoryStatuses);
    return () => {
      active = false;
      stopRefresh();
    };
  }, [isActive]);

  useEffect(() => {
    if (isActive) return;
    audioRef.current?.pause();
    setIsPlaying(false);
    setRenamingItem(undefined);
  }, [isActive]);

  const selected = useMemo(
    () => library?.items.find((item) => item.id === selectedId),
    [library?.items, selectedId],
  );

  useEffect(() => {
    setIsModelComparisonOpen(false);
    setClipRange(undefined);
  }, [selectedId]);

  useEffect(() => {
    if (!openTarget || !library) return;
    const item = library.items.find((candidate) => candidate.filePath === openTarget.filePath);
    if (!item) {
      pushToast({
        tone: "danger",
        title: "没有找到这条录音",
        description: "录音文件可能已被移动或删除。",
      });
      return;
    }
    setRecordingFilter("all");
    setContentFilters(EMPTY_RECORDING_FILTERS);
    setSelectedId(item.id);
    setPendingSeekMs(openTarget.startMs);
  }, [library, openTarget, pushToast]);

  const visibleItems = useMemo(
    () =>
      filterRecordingLibrary(library?.items ?? [], voiceMemories, contentFilters).filter((item) => {
        if (recordingFilter === "favorites") return item.isFavorite;
        return true;
      }),
    [library?.items, recordingFilter, voiceMemories, contentFilters],
  );
  const targetedItem =
    openTarget && library?.items.find((item) => item.filePath === openTarget.filePath);
  const selectedIdForMetadata = selected?.id;
  useEffect(() => {
    if (!onContentReady || !selectedIdForMetadata || readyAudioId === selectedIdForMetadata) return;
    // Allow the page to open even if an individual media file cannot provide metadata promptly.
    const timer = window.setTimeout(() => setReadyAudioId(selectedIdForMetadata), 800);
    return () => window.clearTimeout(timer);
  }, [onContentReady, readyAudioId, selectedIdForMetadata]);

  useLayoutEffect(() => {
    if (!isActive || !hasReadLibrary || isLibraryLoading) return;
    if (!selected && !visibleItems.length) {
      onContentReady?.();
      return;
    }
    if (
      selected &&
      hasReadVoiceMemories &&
      readyTranscriptId === selected.recordingId &&
      readyAudioId === selected.id &&
      (!targetedItem || selected.id === targetedItem.id)
    ) {
      onContentReady?.();
    }
  }, [
    hasReadLibrary,
    hasReadVoiceMemories,
    isActive,
    isLibraryLoading,
    onContentReady,
    readyAudioId,
    readyTranscriptId,
    selected,
    targetedItem,
    visibleItems.length,
  ]);
  useEffect(() => {
    if (!isLibraryLoading && !visibleItems.some((item) => item.id === selectedId))
      setSelectedId(visibleItems[0]?.id);
  }, [visibleItems, selectedId, isLibraryLoading]);

  const groupedItems = useMemo(() => {
    const groups = new Map<string, RecordingLibraryItem[]>();
    for (const item of visibleItems) {
      const key = DATE_FORMAT.format(recordingDate(item));
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()];
  }, [visibleItems]);

  const renderedGroups = useMemo(() => {
    let remaining = renderLimit;
    return groupedItems.flatMap(([dateKey, items]) => {
      if (remaining <= 0) return [];
      const visible = items.slice(0, remaining);
      remaining -= visible.length;
      return [[dateKey, visible] as const];
    });
  }, [groupedItems, renderLimit]);
  const durationItems = useMemo(
    () => renderedGroups.flatMap(([, items]) => items),
    [renderedGroups],
  );
  const recordingDuration = useRecordingDurations(durationItems, isActive);

  useEffect(() => {
    setRenderLimit(RECORDING_RENDER_BATCH);
  }, [recordingFilter, contentFilters, library?.directory]);

  useEffect(() => {
    if (!selectedId) return;
    const index = visibleItems.findIndex((item) => item.id === selectedId);
    if (index >= renderLimit) {
      setRenderLimit(Math.ceil((index + 1) / RECORDING_RENDER_BATCH) * RECORDING_RENDER_BATCH);
    }
  }, [renderLimit, selectedId, visibleItems]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || renderLimit >= visibleItems.length) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRenderLimit((current) =>
            Math.min(visibleItems.length, current + RECORDING_RENDER_BATCH),
          );
        }
      },
      { rootMargin: "320px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [renderLimit, visibleItems.length]);

  const recordingCounts = useMemo(
    () => ({
      all: library?.items.length ?? 0,
      favorites: library?.items.filter((item) => item.isFavorite).length ?? 0,
    }),
    [library?.items],
  );

  const recordingNumbers = useMemo(() => {
    const numbered = new Map<string, number>();
    const buckets = new Map<string, RecordingLibraryItem[]>();
    for (const item of library?.items ?? []) {
      const key = DATE_FORMAT.format(recordingDate(item));
      buckets.set(key, [...(buckets.get(key) ?? []), item]);
    }
    for (const items of buckets.values()) {
      [...items]
        .sort(
          (left, right) =>
            recordingDate(left).getTime() - recordingDate(right).getTime() ||
            left.fileName.localeCompare(right.fileName, "zh-CN"),
        )
        .forEach((item, index) => numbered.set(item.id, index + 1));
    }
    return numbered;
  }, [library?.items]);

  const recordingTitle = (item: RecordingLibraryItem): string =>
    recordingDisplayTitle(item, recordingNumbers.get(item.id) ?? 1);

  const commitRename = async (item: RecordingLibraryItem, title: string) => {
    audioRef.current?.pause();
    const renamed = await window.desktopApi.recording.rename(item.recordingId, title);
    setLibrary((current) =>
      current
        ? {
            ...current,
            items: current.items.map((entry) =>
              entry.recordingId === renamed.recordingId ? renamed : entry,
            ),
          }
        : current,
    );
    pushToast({ tone: "success", title: "录音名称已更新" });
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.load();
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(undefined);
  }, [selected?.mediaUrl]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    if (!pendingBatchDelete || isDeletingBatch) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPendingBatchDelete(undefined);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isDeletingBatch, pendingBatchDelete]);

  const chooseDirectory = async () => {
    const directory = await window.desktopApi.recording.chooseDirectory();
    if (!directory) return;
    await onChange({ recordingSaveDirectory: directory });
    pushToast({ tone: "success", title: "录音库位置已更新" });
  };

  const togglePlayback = async () => {
    clipPreview.reset();
    const audio = audioRef.current;
    if (!audio || !selected) return;
    if (audio.paused) await audio.play();
    else audio.pause();
  };

  const moveSelection = (offset: -1 | 1) => {
    if (!visibleItems.length || !selected) return;
    const currentIndex = visibleItems.findIndex((item) => item.id === selected.id);
    const startIndex = currentIndex < 0 ? 0 : currentIndex;
    const nextIndex = (startIndex + offset + visibleItems.length) % visibleItems.length;
    setSelectedId(visibleItems[nextIndex]?.id);
  };

  const selectRecordingFilter = (nextFilter: RecordingFilter) => {
    setRecordingFilter(nextFilter);
    setSelectedRecordingIds(new Set());
    const nextItem = filterRecordingLibrary(
      library?.items ?? [],
      voiceMemories,
      contentFilters,
    ).find((item) => {
      if (nextFilter === "favorites") return item.isFavorite;
      return true;
    });
    setSelectedId(nextItem?.id);
  };

  const toggleFavorite = async (item: RecordingLibraryItem) => {
    const nextFavorite = !item.isFavorite;
    try {
      await window.desktopApi.recording.setFavorite(item.filePath, nextFavorite);
      setLibrary((current) =>
        current
          ? {
              ...current,
              items: current.items.map((entry) =>
                entry.id === item.id ? { ...entry, isFavorite: nextFavorite } : entry,
              ),
            }
          : current,
      );
      if (recordingFilter === "favorites" && !nextFavorite) {
        const nextItem = visibleItems.find((entry) => entry.id !== item.id);
        setSelectedId(nextItem?.id);
      }
      pushToast({
        tone: "success",
        title: nextFavorite ? "已收藏录音" : "已取消收藏",
      });
    } catch {
      pushToast({
        tone: "danger",
        title: "收藏状态保存失败",
        description: "录音文件可能已被移动。",
      });
    }
  };

  const showItemInFolder = async (item: RecordingLibraryItem) => {
    try {
      await window.desktopApi.recording.showItemInFolder(item.filePath);
    } catch (error) {
      pushToast({
        tone: "danger",
        title: "无法定位录音文件",
        description:
          error instanceof Error && error.message === "recording_not_found"
            ? "这条录音可能已经被移动或删除，请先刷新录音库。"
            : "请确认录音文件仍然存在，然后重试。",
      });
    }
  };

  const cyclePlaybackRate = () => {
    setPlaybackRate((current) => (current === 1 ? 1.5 : current === 1.5 ? 2 : 1));
  };

  const toggleRecordingSelection = (itemId: string) => {
    setSelectedRecordingIds((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const selectedRecordings = useMemo(
    () => (library?.items ?? []).filter((item) => selectedRecordingIds.has(item.id)),
    [library?.items, selectedRecordingIds],
  );

  const allVisibleSelected =
    visibleItems.length > 0 && visibleItems.every((item) => selectedRecordingIds.has(item.id));

  const toggleSelectAllVisible = () => {
    setSelectedRecordingIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleItems.forEach((item) => next.delete(item.id));
      else visibleItems.forEach((item) => next.add(item.id));
      return next;
    });
  };

  const confirmBatchDelete = async () => {
    if (!pendingBatchDelete?.length || isDeletingBatch) return;
    const requested = pendingBatchDelete;
    setIsDeletingBatch(true);
    if (selected && requested.some((item) => item.id === selected.id)) audioRef.current?.pause();
    try {
      if (
        typeof window.desktopApi.recording.deleteMany !== "function" ||
        !window.desktopApi.recordingRecycle
      ) {
        throw new Error("recording_library_restart_required");
      }
      await window.desktopApi.recordingRecycle.list();
      const result = await window.desktopApi.recording.deleteMany(
        requested.map((item) => item.filePath),
      );
      const deletedPaths = new Set(result.deletedFilePaths);
      const deletedIds = new Set(
        requested.filter((item) => deletedPaths.has(item.filePath)).map((item) => item.id),
      );
      setSelectedRecordingIds(
        (current) => new Set([...current].filter((id) => !deletedIds.has(id))),
      );
      setVoiceMemories((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([recordingId]) => !deletedIds.has(recordingId)),
        ),
      );
      setPendingBatchDelete(undefined);
      setLibrary((current) =>
        current
          ? {
              ...current,
              items: current.items.filter((item) => !deletedPaths.has(item.filePath)),
            }
          : current,
      );
      await reload();
      if (!selectedRecordingIds.size || result.failed.length === 0) setIsSelectionMode(false);
      pushToast({
        tone: result.failed.length ? "danger" : "success",
        title:
          requested.length === 1
            ? result.failed.length
              ? "录音删除失败"
              : "录音已移入回收站"
            : `已将 ${result.deletedFilePaths.length} 条录音移入回收站`,
        description: result.failed.length
          ? `${result.failed.length} 条没有删除，文件仍保留在录音库。`
          : undefined,
      });
    } catch (error) {
      pushToast({
        tone: "danger",
        title: "录音删除失败",
        description:
          error instanceof Error &&
          (error.message.includes("No handler registered") ||
            error.message.includes("recording_library_restart_required"))
            ? "请完全退出并重新打开上号后再试。"
            : "文件可能正在被其他程序占用。",
      });
    } finally {
      setIsDeletingBatch(false);
    }
  };

  const toolbar = (
    <header
      className="recording-library-toolbar quick-message-settings-tabs"
      aria-label="录音库导航"
    >
      <h2 className="recording-library-current" aria-current="page">
        录音库
      </h2>
      <VoiceReplayLibraryButton />
      <RecordingRecycleBinButton onRestored={reload} />
      <details ref={storageSettingsRef} className="recording-storage-settings">
        <summary>
          <FolderOpen aria-hidden="true" />
          <span>存储设置</span>
          <span>{formatBytes(library?.totalBytes ?? 0)}</span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className="recording-library-utility-bar">
          <div className="recording-library-location-tools">
            <FolderOpen className="size-4 shrink-0" aria-hidden="true" />
            <span className="recording-library-utility-label">存放位置</span>
            <strong
              className="recording-library-location-path"
              title={library?.directory ?? "正在读取…"}
            >
              {library?.directory ?? "正在读取…"}
            </strong>
            <Button
              variant="secondary"
              className="h-9 shrink-0 px-3"
              onClick={() => void chooseDirectory()}
            >
              <MapPin className="size-4" aria-hidden="true" /> 更改
            </Button>
            <Button
              variant="secondary"
              className="h-9 shrink-0 px-3"
              onClick={() => void window.desktopApi.recording.openDirectory()}
            >
              打开
            </Button>
          </div>
          <div
            className="recording-library-cleanup-tools"
            title="自动移入回收站，七天内可恢复；收藏、带标记及无法读取的录音保留。"
          >
            <span className="recording-library-usage">
              录音占用 <strong>{formatBytes(library?.totalBytes ?? 0)}</strong>
            </span>
            <label
              className="recording-library-auto-cleanup"
              title="静音录音移入回收站，七天后删除；收藏和带标记录音保留"
            >
              <span>自动清理</span>
              <Switch
                isChecked={settings.isRecordingWasteAutoCleanupEnabled}
                ariaLabel="自动将可清理的录音移入回收站"
                onChange={(checked) =>
                  void onChange({ isRecordingWasteAutoCleanupEnabled: checked })
                }
              />
            </label>
            {window.desktopApi.recordingRecycle && (
              <label
                className="recording-library-auto-cleanup"
                title="五分钟以内的录音移入回收站，七天可恢复；收藏和带标记的录音保留"
              >
                <span>含五分钟内录音</span>
                <Switch
                  isChecked={settings.isRecordingShortAutoCleanupEnabled !== false}
                  isDisabled={!settings.isRecordingWasteAutoCleanupEnabled}
                  ariaLabel="自动清理五分钟以内的录音"
                  onChange={(checked) =>
                    void onChange({ isRecordingShortAutoCleanupEnabled: checked })
                  }
                />
              </label>
            )}
            <label
              className="settings-quota-control"
              title="接近容量时提醒，收藏和带标记录音不会自动清理"
            >
              <span className="recording-library-quota-label">容量提醒</span>
              <input
                type="number"
                min={1}
                max={100}
                step={1}
                aria-label="录音库自动清理容量上限"
                value={settings.recordingLibraryQuotaGb}
                onChange={(event) =>
                  void onChange({
                    recordingLibraryQuotaGb: Math.max(
                      1,
                      Math.min(100, Number(event.target.value) || 20),
                    ),
                  })
                }
              />
              <span>GB</span>
            </label>
          </div>
        </div>
      </details>
    </header>
  );
  return (
    <div className="recording-library-page">
      {toolbar}
      <div className="recording-library-workspace">
        <aside className="recording-library-browser" aria-label="录音列表">
          <div className="recording-browser-head">
            <div>
              <h3>录音</h3>
              <p>
                {recordingCounts.all} 条 · {formatBytes(library?.totalBytes ?? 0)}
              </p>
            </div>
            <div className="recording-browser-actions">
              <button
                type="button"
                className={`recording-selection-toggle ${isSelectionMode ? "is-active" : ""}`}
                disabled={!recordingCounts.all}
                onClick={() => {
                  setIsSelectionMode((current) => !current);
                  setSelectedRecordingIds(new Set());
                }}
              >
                <ListChecks aria-hidden="true" />
                {isSelectionMode ? "取消" : "选择"}
              </button>
            </div>
          </div>
          <div className="recording-library-filters" role="group" aria-label="筛选录音">
            {(
              [
                ["all", "全部"],
                ["favorites", "收藏"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={recordingFilter === value ? "is-active" : ""}
                onClick={() => selectRecordingFilter(value)}
              >
                <span>{label}</span>
                <small>{recordingCounts[value]}</small>
              </button>
            ))}
          </div>
          <RecordingLibraryFiltersControl
            items={library?.items ?? []}
            filters={contentFilters}
            onChange={(filters) => {
              setContentFilters(filters);
              setSelectedRecordingIds(new Set());
            }}
          />
          {isSelectionMode ? (
            <div className="recording-bulk-toolbar" role="group" aria-label="批量管理录音">
              <span>已选 {selectedRecordings.length} 条</span>
              <button type="button" onClick={toggleSelectAllVisible}>
                {allVisibleSelected ? "取消全选" : "全选"}
              </button>
              <button
                type="button"
                className="is-danger"
                disabled={!selectedRecordings.length}
                onClick={() => setPendingBatchDelete(selectedRecordings)}
              >
                删除
              </button>
            </div>
          ) : null}
          {isLibraryLoading ? (
            <div className="recording-library-loading" role="status" aria-label="正在读取录音">
              <span>正在读取录音…</span>
              <div className="recording-date-items" aria-hidden="true">
                {Array.from({ length: 6 }, (_, index) => (
                  <div className="recording-date-item recording-item-skeleton" key={index}>
                    <i />
                    <i />
                    <i />
                  </div>
                ))}
              </div>
            </div>
          ) : libraryReadFailed && !library ? (
            <div className="recording-library-empty">
              <p role="alert">暂时无法读取录音库。</p>
              <button type="button" onClick={() => setLibraryReadAttempt((attempt) => attempt + 1)}>
                重试
              </button>
            </div>
          ) : groupedItems.length ? (
            <div className="recording-library-list">
              {renderedGroups.map(([dateKey, items]) => (
                <section className="recording-date-group" key={dateKey}>
                  <div className="recording-date-heading">
                    <strong>{dateLabel(dateKey)}</strong>
                    <span>{items.length} 条</span>
                  </div>
                  <div className="recording-date-items">
                    {items.map((item) => {
                      const memoryStatus = voiceMemoryStatus(voiceMemories[item.recordingId]);
                      return (
                        <div
                          key={item.id}
                          className={`recording-date-item ${item.id === selectedId ? "is-active" : ""} ${isSelectionMode ? "is-selecting" : ""} ${selectedRecordingIds.has(item.id) ? "is-selected" : ""}`}
                        >
                          {isSelectionMode ? (
                            <button
                              type="button"
                              className="recording-item-check"
                              aria-pressed={selectedRecordingIds.has(item.id)}
                              aria-label={
                                selectedRecordingIds.has(item.id)
                                  ? `取消选择${recordingTitle(item)}`
                                  : `选择${recordingTitle(item)}`
                              }
                              onClick={() => toggleRecordingSelection(item.id)}
                            >
                              {selectedRecordingIds.has(item.id) ? (
                                <Check aria-hidden="true" />
                              ) : null}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="recording-item-select"
                            onClick={() => {
                              if (isSelectionMode) toggleRecordingSelection(item.id);
                              else {
                                setSelectedId(item.id);
                                setIsModelComparisonOpen(false);
                              }
                            }}
                            title={item.fileName}
                          >
                            <span className="recording-item-title">{recordingTitle(item)}</span>
                            <RecordingCardMeta
                              dateTime={recordingDate(item).toISOString()}
                              recordedAt={TIME_FORMAT.format(recordingDate(item))}
                              bytes={item.fileSize}
                              duration={
                                item.id === selected?.id && duration > 0
                                  ? duration
                                  : recordingDuration(item)
                              }
                            />
                            {memoryStatus && memoryStatus.tone !== "is-ready" ? (
                              <span className={`recording-item-ai-status ${memoryStatus.tone}`}>
                                <span title={memoryStatus.label}>{memoryStatus.label}</span>
                                {memoryStatus.progress !== undefined ? (
                                  <span
                                    className="recording-item-ai-progress"
                                    role="progressbar"
                                    aria-label={`${recordingTitle(item)}转录进度`}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-valuenow={memoryStatus.progress}
                                  >
                                    <span
                                      style={{
                                        transform: `scaleX(${memoryStatus.progress / 100})`,
                                      }}
                                    />
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                          </button>
                          <button
                            type="button"
                            className={`recording-item-favorite ${item.isFavorite ? "is-active" : ""}`}
                            aria-label={item.isFavorite ? "取消收藏这条录音" : "收藏这条录音"}
                            title={item.isFavorite ? "取消收藏" : "收藏"}
                            onClick={() => void toggleFavorite(item)}
                          >
                            <Star
                              aria-hidden="true"
                              fill={item.isFavorite ? "currentColor" : "none"}
                            />
                          </button>
                          <button
                            type="button"
                            className="recording-item-show-in-folder"
                            aria-label={`打开${recordingTitle(item)}所在文件夹`}
                            title="在文件夹中定位"
                            onClick={() => void showItemInFolder(item)}
                          >
                            <FolderSearch aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="recording-item-delete"
                            aria-label={`删除${recordingTitle(item)}`}
                            title="移入回收站"
                            onClick={() => setPendingBatchDelete([item])}
                          >
                            <Trash2 aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
              {renderLimit < visibleItems.length ? (
                <div ref={loadMoreRef} className="h-2" aria-hidden="true" />
              ) : null}
            </div>
          ) : (
            <div className="recording-library-empty">
              {recordingFilter === "favorites"
                ? "还没有收藏录音，可以点录音卡片右上角的星标。"
                : "这个分类里还没有录音。"}
            </div>
          )}
        </aside>

        <section ref={recordingPanelRef} className="recording-library-panel">
          {isLibraryLoading ? (
            <div className="recording-library-empty">正在准备录音详情…</div>
          ) : selected ? (
            <div key={selected.id} className="recording-detail-swap">
              <audio
                ref={audioRef}
                src={selected.mediaUrl}
                preload="metadata"
                onLoadedMetadata={(event) => {
                  setDuration(event.currentTarget.duration || 0);
                  setReadyAudioId(selected.id);
                  if (pendingSeekMs !== undefined) {
                    event.currentTarget.currentTime = pendingSeekMs / 1_000;
                    setCurrentTime(pendingSeekMs / 1_000);
                    setPendingSeekMs(undefined);
                  }
                }}
                onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                onPlay={() => {
                  setIsPlaying(true);
                  void window.desktopApi.recording
                    .markPlayed?.(selected.recordingId)
                    .catch(() => undefined);
                }}
                onPause={() => setIsPlaying(false)}
                onEnded={() => {
                  setIsPlaying(false);
                  if (!clipPreview.wasPreview.current && !playbackError && duration > 0)
                    moveSelection(1);
                }}
                onError={(event) => {
                  const mediaError = event.currentTarget.error;
                  setIsPlaying(false);
                  setReadyAudioId(selected.id);
                  setPlaybackError(
                    `录音无法播放，文件可能已被移动、删除或损坏。${mediaError?.code ? `（错误 ${mediaError.code}）` : ""}`,
                  );
                  void reload().catch(() => undefined);
                }}
              />
              <div className="recording-player-sticky">
                <div className="recording-player-head">
                  <div className="recording-player-heading min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="recording-player-title">
                        <time
                          className="recording-player-datetime"
                          title={`${dateLabel(DATE_FORMAT.format(recordingDate(selected)))} ${TIME_FORMAT.format(recordingDate(selected))}`}
                          dateTime={recordingDate(selected).toISOString()}
                        >
                          {dateLabel(DATE_FORMAT.format(recordingDate(selected)))}{" "}
                          <span className="recording-player-clock">
                            {recordingTimePeriod(recordingDate(selected).toISOString())}{" "}
                            {TIME_FORMAT.format(recordingDate(selected))}
                          </span>
                        </time>
                        <span aria-hidden="true">·</span>
                        <span className="recording-player-name" title={recordingTitle(selected)}>
                          {selected.isCustomTitle
                            ? recordingTitle(selected)
                            : recordingTitle(selected).replace(
                                /^(凌晨|早上|上午|中午|下午|晚上) · (?=语音 \d+$)/,
                                "",
                              )}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="recording-icon-button h-8 w-8 shrink-0"
                        aria-label="重命名录音"
                        title="重命名"
                        onClick={() => setRenamingItem(selected)}
                      >
                        <Pencil />
                      </button>
                    </div>
                  </div>
                  <div className="recording-player-actions">
                    <button
                      className={`recording-icon-button ${selected.isFavorite ? "is-favorite" : ""}`}
                      type="button"
                      aria-label={selected.isFavorite ? "取消收藏这条录音" : "收藏这条录音"}
                      onClick={() => void toggleFavorite(selected)}
                      title={selected.isFavorite ? "取消收藏" : "收藏"}
                    >
                      <Star fill={selected.isFavorite ? "currentColor" : "none"} />
                    </button>
                    <button
                      className="recording-icon-button"
                      type="button"
                      aria-label="播放上一条录音"
                      onClick={() => moveSelection(-1)}
                      title="上一条"
                    >
                      <SkipBack />
                    </button>
                    <button
                      className="recording-icon-button is-primary"
                      type="button"
                      aria-label={isPlaying ? "暂停录音" : "播放录音"}
                      onClick={() => void togglePlayback()}
                    >
                      {isPlaying ? <Pause /> : <Play />}
                    </button>
                    <button
                      className="recording-icon-button"
                      type="button"
                      aria-label="播放下一条录音"
                      onClick={() => moveSelection(1)}
                      title="下一条"
                    >
                      <SkipForward />
                    </button>
                    <button
                      className="recording-icon-button"
                      type="button"
                      aria-label="删除录音"
                      onClick={() => setPendingBatchDelete([selected])}
                      title="删除"
                    >
                      <Trash2 />
                    </button>
                    {!isModelComparisonOpen ? <div ref={setTranscriptionToolbar} /> : null}
                  </div>
                </div>
                <div className="recording-player-controls-row">
                  <span className="recording-player-time">
                    已播 {formatTime(currentTime)} / 总时长 {formatTime(duration)}
                  </span>
                  <div className="recording-timeline-wrap">
                    <input
                      className="recording-timeline"
                      type="range"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.1}
                      value={Math.min(currentTime, Math.max(1, duration))}
                      aria-label="录音播放进度"
                      style={
                        {
                          "--recording-progress": `${duration ? Math.min(100, (currentTime / duration) * 100) : 0}%`,
                        } as CSSProperties
                      }
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        resetClipPreview();
                        if (audioRef.current) audioRef.current.currentTime = next;
                        setCurrentTime(next);
                      }}
                    />
                    {clipRange && duration > 0 && (
                      <>
                        <div
                          className="recording-clip-selection"
                          style={{
                            left: `calc(8px + (100% - 16px) * ${clipRange.startMs / (duration * 1000)})`,
                            right: `calc(8px + (100% - 16px) * ${1 - clipRange.endMs / (duration * 1000)})`,
                          }}
                        />
                        {(["startMs", "endMs"] as const).map((edge) => (
                          <input
                            key={edge}
                            className="recording-clip-handle"
                            type="range"
                            min={0}
                            max={Math.round(duration * 1000)}
                            step={100}
                            value={clipRange[edge]}
                            aria-label={edge === "startMs" ? "截取起点" : "截取终点"}
                            aria-valuetext={`${(clipRange[edge] / 1000).toFixed(1)} 秒`}
                            onChange={(event) => {
                              const value = Number(event.target.value);
                              setClipRange(
                                (current) =>
                                  current &&
                                  (edge === "startMs"
                                    ? {
                                        ...current,
                                        startMs: Math.max(
                                          0,
                                          current.endMs - 120000,
                                          Math.min(value, current.endMs - 3000),
                                        ),
                                      }
                                    : {
                                        ...current,
                                        endMs: Math.min(
                                          Math.round(duration * 1000),
                                          current.startMs + 120000,
                                          Math.max(value, current.startMs + 3000),
                                        ),
                                      }),
                              );
                            }}
                          />
                        ))}
                      </>
                    )}
                    {selected.markers.map((marker) => (
                      <button
                        key={marker.id}
                        type="button"
                        className="recording-marker-dot"
                        style={{
                          left: `calc(8px + (100% - 16px) * ${duration ? Math.max(0, Math.min(1, marker.offsetMs / 1_000 / duration)) : 0})`,
                        }}
                        onClick={() => {
                          if (audioRef.current) resetClipPreview();
                          if (audioRef.current)
                            audioRef.current.currentTime = marker.offsetMs / 1_000;
                          setCurrentTime(marker.offsetMs / 1_000);
                        }}
                        title={`${marker.label ?? "手动标记"} · ${formatTime(marker.offsetMs / 1_000)}`}
                        aria-label={`跳到${marker.label ?? "手动标记"} ${formatTime(marker.offsetMs / 1_000)}`}
                      />
                    ))}
                  </div>
                  <div className="recording-player-meta-actions">
                    <button
                      type="button"
                      className="recording-rate-button recording-playback-rate-button"
                      onClick={cyclePlaybackRate}
                      aria-label={`当前 ${playbackRate} 倍速，点击切换`}
                      title="切换播放速度"
                    >
                      <Gauge className="h-3.5 w-3.5" />
                      <span>{playbackRate}×</span>
                    </button>
                    <button
                      type="button"
                      className={`recording-rate-button ${isModelComparisonOpen ? "is-active" : ""}`}
                      onClick={() => setIsModelComparisonOpen((current) => !current)}
                      aria-pressed={isModelComparisonOpen}
                      aria-label={isModelComparisonOpen ? "返回录音详情" : "对比这条录音的转录模型"}
                      title={isModelComparisonOpen ? "返回录音详情" : "模型对比"}
                    >
                      <TestTube2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>对比</span>
                    </button>
                  </div>
                </div>
                <RecordingMarkerBar
                  recording={selected}
                  currentTimeMs={currentTime * 1_000}
                  onSeek={seekTranscript}
                  editing={!!clipRange}
                  onToggle={() => {
                    if (clipRange) {
                      setClipRange(undefined);
                      resetClipPreview();
                      return;
                    }
                    const total = Math.round(duration * 1000);
                    if (total < 3000) return;
                    const start = Math.max(
                      0,
                      Math.min(Math.round(currentTime * 1000) - 20000, total - 3000),
                    );
                    setClipRange({ startMs: start, endMs: Math.min(total, start + 28000) });
                  }}
                />
                {clipRange && (
                  <RecordingRangeClip
                    key={selected.id}
                    recording={selected}
                    range={clipRange}
                    settings={settings}
                    onChange={onChange}
                    onPreview={clipPreview.play}
                  />
                )}
              </div>
              {playbackError ? (
                <div className="recording-player-error" role="alert">
                  {playbackError}
                </div>
              ) : null}
              <motion.div
                key={`${selected.recordingId}:${isModelComparisonOpen ? "comparison" : "recording"}`}
                className="recording-analysis-transition"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={reducedMotion ? motionTransition.reduced : motionTransition.panel}
              >
                {isModelComparisonOpen ? (
                  <ModelTestPanel
                    key={`comparison:${selected.recordingId}`}
                    recording={selected}
                    recordingTitle={recordingTitle(selected)}
                    audioDurationMs={duration > 0 ? Math.round(duration * 1_000) : undefined}
                    onClose={() => setIsModelComparisonOpen(false)}
                    onSeek={(offsetMs) => {
                      resetClipPreview();
                      if (audioRef.current) audioRef.current.currentTime = offsetMs / 1_000;
                      setCurrentTime(offsetMs / 1_000);
                    }}
                  />
                ) : (
                  <VoiceMemoryDetail
                    recording={selected}
                    roomName="好友语音"
                    selectedAsrModel={settings.aiAsrModel}
                    onSeek={seekTranscript}
                    toolbarTarget={transcriptionToolbar}
                    onContentReady={setReadyTranscriptId}
                  />
                )}
              </motion.div>
            </div>
          ) : (
            <div className="recording-library-empty">录音会按房间和日期自动整理在这里。</div>
          )}
        </section>
      </div>
      {isActive && renamingItem && (
        <RecordingRenameDialog
          title={recordingTitle(renamingItem)}
          blocked={recordingBusy}
          onSave={(title) => commitRename(renamingItem, title)}
          onClose={() => setRenamingItem(undefined)}
        />
      )}
      {pendingBatchDelete?.length
        ? createPortal(
            <div className="modal-scrim fixed inset-0 z-50 flex items-center justify-center px-6">
              <section
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="delete-recordings-title"
                aria-describedby="delete-recordings-description"
                className="modal-surface relative w-full max-w-[430px] rounded-[26px] p-6"
              >
                <DialogCloseButton
                  className="absolute right-4 top-4"
                  label="取消删除录音"
                  disabled={isDeletingBatch}
                  onClick={() => setPendingBatchDelete(undefined)}
                />
                <h2
                  id="delete-recordings-title"
                  className="pr-12 text-balance text-[22px] font-bold text-[#172235]"
                >
                  {pendingBatchDelete.length === 1
                    ? "移入回收站？"
                    : `将 ${pendingBatchDelete.length} 条录音移入回收站？`}
                </h2>
                <p
                  id="delete-recordings-description"
                  className="mt-2 text-pretty text-sm leading-6 text-[#66778d]"
                >
                  录音、转录和独立音轨保留七天，可从回收站恢复。到期后自动永久清除。
                </p>
                <div className="mt-6 flex justify-end gap-2">
                  <Button
                    variant="secondary"
                    disabled={isDeletingBatch}
                    onClick={() => setPendingBatchDelete(undefined)}
                  >
                    取消
                  </Button>
                  <Button
                    variant="danger"
                    disabled={isDeletingBatch}
                    onClick={() => void confirmBatchDelete()}
                  >
                    {isDeletingBatch ? "正在移入…" : "移入回收站"}
                  </Button>
                </div>
              </section>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};
