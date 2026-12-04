import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { TranscriptParagraphList } from "./TranscriptParagraphList";
import { reuseVoiceMemoryReferences } from "../../features/ai/voiceMemoryReferences";
import { subscribeSharedRecordingRefresh } from "../../features/recording/sharedRecordingRefresh";
import { BrainCircuit, FileText, Pause, Play, RotateCcw, Sparkles } from "lucide-react";

import {
  AI_ASR_MODEL_NAMES,
  buildReadableTranscriptParagraphs,
  hasInvalidVoiceMemoryResult,
  type AiAsrModelId,
  type RecordingLibraryItem,
  type VoiceMemoryRecord,
  type VoiceMemoryTranscriptSegment,
} from "@private-voice/shared";

import { voiceMemoryTranscriptionPercent } from "../../features/ai/voiceMemoryPresentation";
import { playUiSound } from "../../features/audio/uiSound";
import { TranscriptionTimingNotice } from "./TranscriptionTimingNotice";
import { transcriptionProviderError } from "../../features/ai/transcriptionProviderError";
import { useSettingsStore } from "../../store/settingsStore";
import { RecordingTranscriptionModelSelect } from "./RecordingTranscriptionModelSelect";
import { TranscriptSourceControl } from "./TranscriptSourceControl";
import { RecordingOverview } from "./RecordingOverview";
import {
  resolveTranscriptView,
  transcriptViewOptions,
  type TranscriptViewChoice,
} from "../../features/ai/transcriptView";

export interface VoiceMemoryTranscriptPreview {
  recordingId: string;
  transcript: readonly VoiceMemoryTranscriptSegment[];
  speakerNames: ReadonlyMap<string, string>;
}

interface VoiceMemoryDetailProps {
  recording: RecordingLibraryItem;
  roomName: string;
  selectedAsrModel: AiAsrModelId;
  onSeek: (offsetMs: number) => void;
  toolbarTarget?: HTMLDivElement | null;
  onContentReady?: (recordingId: string) => void;
  onTranscriptPreview?: (preview: VoiceMemoryTranscriptPreview) => void;
}

const clock = (offsetMs: number): string => {
  const seconds = Math.max(0, Math.floor(offsetMs / 1_000));
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const rest = seconds % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
};

const DEFAULT_ASR_MODEL_ID: AiAsrModelId = "qwen3-asr-0.6b-force";

const isKnownAsrModelId = (value: string): value is AiAsrModelId =>
  Object.prototype.hasOwnProperty.call(AI_ASR_MODEL_NAMES, value);

const describeError = (message: string, transcriptionFinished: boolean): string => {
  if (/speaker_segment_audio_missing|participant_track_audio_missing/.test(message))
    return "部分成员音轨文件缺失，无法确认转录完整性；原录音已保留。请恢复缺失文件后重试。";
  if (/speaker_segment_path_invalid|participant_track_path_invalid/.test(message))
    return "成员音轨路径无法验证；原录音已保留，请检查录音资料后重试。";
  if (/speaker_segment_room_mismatch|participant_track_room_mismatch/.test(message))
    return "成员音轨与此录音的房间不一致，已停止转录并保留原文件。";
  if (/transcription_source_(?:missing|invalid|changed)/.test(message))
    return "成员音轨缺失或已更改，无法安全继续旧任务；原录音和文字稿已保留。";
  if (message.includes("invalid_asr_context"))
    return "游戏名称或词汇格式不支持，请检查词数与字符。";
  if (message.includes("asr_game_lexicon_limit"))
    return "个人词典最多保存 50 款游戏，请先在 AI 设置中删除不再使用的词典。";
  if (message.includes("transcription_checkpoint_incompatible"))
    return "无法确认旧断点对应的音轨，原稿已保留。可重新转录以完整检查。";
  if (message.includes("voice_memory_shared_result_changed"))
    return "另一个版本已更新这条录音，旧任务没有覆盖新结果。请重新打开查看。";
  const providerError = transcriptionProviderError(message);
  if (providerError) return providerError;
  if (message.includes("organization_retry_exhausted"))
    return "多次尝试后仍无法整理，请点重新整理。";
  if (message.includes("no_reliable_speech")) {
    return "没有检测到可靠的中文语音；模型返回的其他语言结果已被拦截，请重新转录。";
  }
  if (message.includes("quiet_audio_uncertain"))
    return "低音量区间无法确认是否有讲话，请回听原录音。";
  if (message.includes("_not_installed")) return "当前选择的转录模型还没有下载。";
  if (
    message.includes("qwen3_asr_cuda_required") ||
    message.includes("qwen3_asr_cuda_bf16_required")
  )
    return "Qwen GPU运行环境异常，请检查AI Runtime。";
  if (
    message.includes("fun_asr_cuda_required") ||
    message.includes("fun_asr_nano_2512_cuda_required") ||
    message.includes("fun_asr_nano_2512_cuda_bf16_required")
  )
    return "Fun-ASR GPU运行环境异常，请检查AI Runtime。";
  if (
    message.includes("glm_asr_cuda_required") ||
    message.includes("glm_asr_nano_2512_cuda_required") ||
    message.includes("glm_asr_nano_2512_cuda_bf16_required")
  )
    return "GLM-ASR GPU运行环境异常，请检查AI Runtime。";
  if (
    message.includes("firered_asr_cuda_required") ||
    message.includes("fireredasr2_aed_cuda_required")
  )
    return "FireRedASR GPU运行环境异常，请检查AI Runtime。";
  if (message.includes("cuda_runtime_unavailable") || message.includes("bf16_runtime_unavailable"))
    return "GPU运行环境异常，请检查AI Runtime。";
  if (message.includes("_runtime_not_ready") || message.includes("_runtime_unavailable"))
    return "当前转录模型的运行组件还没有准备好，请到“AI 功能”中修复组件。";
  if (message.includes("No module named 'torchaudio'") || message.includes("torchaudio"))
    return "Paraformer 的语音运行组件不完整，请到“AI 功能”中点击“修复组件”后再继续转录。";
  if (message.includes("ffmpeg_missing"))
    return "录音格式转换组件尚未载入。请完全退出上号（包括托盘）后重新打开；若仍出现，再重新安装当前版本。";
  if (message.includes("ffmpeg_failed"))
    return "录音格式转换没有完成，请确认录音文件仍可播放后重新转录。";
  if (message.includes("wav_invalid") || message.includes("unsupported_transcription_wav")) {
    return "这条录音暂时无法转换为转录格式，请重新录制或更换可播放的音频文件。";
  }
  if (message.includes("dll_missing") || message.includes("0xc0000135")) {
    return "语音运行组件不完整，请到“AI 功能”中点击“修复组件”。";
  }
  if (message.includes("ai_runtime_spawn_failed"))
    return "语音运行组件没有启动，请到“AI 功能”中点击“修复组件”。";
  if (message.includes("vibevoice_runtime_unavailable")) return "转录运行环境还没有准备好。";
  if (message.includes("ai_runtime_exit")) {
    return transcriptionFinished
      ? "文字已经转好，自动整理没有完成，可以重新整理。"
      : "上次转录没有完成，可以直接重试。";
  }
  if (message.includes("qwen_worker_timeout")) {
    return "本地千问整理耗时较长，已超过本次等待时间；转录文字已经保留，请稍后重新整理。";
  }
  if (message.includes("cloud_ai_join_required")) {
    return "转录文字已经保留。请先进入这条录音所属的房间，再使用云端模型整理。";
  }
  if (message.includes("cloud_ai_join_matching_room"))
    return "请先进入这条录音所属的房间，再使用房间云端整理。";
  if (message.includes("cloud_ai_not_configured")) {
    return "转录文字已经保留，但房间服务器还没有配置好云端 AI。";
  }
  if (message.includes("cloud_ai_unsupported")) {
    return "转录文字已经保留，但当前房间服务器版本较旧，暂不支持云端整理。";
  }
  if (message.includes("cloud_ai_busy") || message.includes("cloud_ai_request_in_progress")) {
    return "转录文字已经保留。云端 AI 正在处理另一项任务，请稍后重新整理。";
  }
  if (message.includes("custom_ai_not_configured")) {
    return "转录文字已经保留。请先到“AI 功能”中保存自定义 API。";
  }
  if (message.includes("custom_ai_content_rejected"))
    return "整理服务没有处理这段内容，原始文字已保留。可在 AI 功能中选择其他已配置的整理模型后重试。";
  if (message.includes("custom_ai_account_unavailable"))
    return "整理服务的账户暂不可用，请检查服务商账户状态，或选择其他已配置的模型。";
  if (message.includes("custom_ai_rate_limited"))
    return "整理服务请求较多，已有结果已保存，可以稍后继续。";
  if (message.includes("custom_ai_request_failed")) {
    return "转录文字已经保留。自定义 API 暂时无法连接，请检查地址、模型和密钥。";
  }
  if (message.includes("gpu_memory_pressure"))
    return "可用显存不足，释放显存后可继续，也可切换到云端。";
  if (message.includes("manual_required:long_recording")) {
    return "这条录音超过 30 分钟，为避免无人操作时长期占用电脑，已停止自动转录。需要时请点“继续”。";
  }
  if (message.includes("transcription_checkpoint_incompatible")) {
    return "上次转录使用的模型或处理版本已变化，现有文字已保留。可以切回原模型继续，或点“重新转录”从头识别。";
  }
  if (message.includes("transcription_checkpoint_missing")) {
    return "上次转录的续传断点已丢失，现有文字已保留。如需继续，请点“重新转录”从头识别。";
  }
  if (message.includes("ai_task_paused")) return "任务已暂停，需要时可以继续处理。";
  if (message.includes("voice_memory_transcript_required")) return "请先完成转录，再整理内容。";
  if (message.includes("fusion_unreviewed"))
    return "两份原稿存在差异或校对未完成，原稿与保留稿均已保留，请回听核对。";
  if (message.includes("fusion_")) return "融合校对未完成，两份原稿已保留，可以继续重试。";
  if (
    message.includes("custom_ai_invalid_json") ||
    message.includes("custom_ai_response_truncated") ||
    message.includes("ai_invalid_json_response")
  )
    return "整理服务返回的结果暂时无法读取，文字稿和已完成部分已保留。可点“重试摘要”继续。";
  if (message.includes("organize_failed") || message.includes("ai_runtime_timeout")) {
    return "文字稿和已完成部分已保留，摘要还没有完成。可点“重试摘要”继续。";
  }
  if (message.includes("recording_file_unavailable")) return "录音文件已被移动或无法读取。";
  return message
    ? "转录没有完成，可以直接重试；详细原因已写入诊断日志。"
    : "转录没有完成，可以直接重试。";
};

/** Presents one recording as a linked transcript, timeline and summary. */
export const VoiceMemoryDetail = ({
  recording,
  roomName,
  selectedAsrModel,
  onSeek,
  toolbarTarget,
  onContentReady,
  onTranscriptPreview,
}: VoiceMemoryDetailProps) => {
  const autoOrganize = useSettingsStore((state) => state.settings?.isAiAutoOrganizeEnabled ?? true);
  const transcriptionProvider = useSettingsStore(
    (state) => state.settings?.aiTranscriptionProvider ?? "cloud",
  );
  const [record, setRecordState] = useState<VoiceMemoryRecord>();
  const [initialRead, setInitialRead] = useState<{ recordingId: string; failed: boolean }>();
  const isInitialReadReady = initialRead?.recordingId === recording.recordingId;
  const [viewChoice, setViewChoice] = useState<{ id: string; choice: TranscriptViewChoice }>();
  const activeViewChoice = viewChoice?.id === recording.recordingId ? viewChoice.choice : "auto";
  const textView = useMemo(
    () => resolveTranscriptView(record, activeViewChoice),
    [record, activeViewChoice],
  );
  const setRecord = useCallback(
    (value: VoiceMemoryRecord | undefined) =>
      setRecordState((previous) => reuseVoiceMemoryReferences(previous, value)),
    [],
  );
  const [busy, setBusy] = useState(false);
  const [queuedAction, setQueuedAction] = useState<"transcribe" | "organize" | "fuse">();
  const [error, setError] = useState<string>();
  const [speakerNames, setSpeakerNames] = useState<Record<string, string>>({});
  const previousPhaseRef = useRef<VoiceMemoryRecord["phase"] | undefined>(undefined);

  useEffect(() => {
    let active = true;
    const recordingId = recording.recordingId;
    setRecord(undefined);
    setQueuedAction(undefined);
    previousPhaseRef.current = undefined;
    const markRead = (failed: boolean) => {
      setInitialRead((current) => {
        if (current?.recordingId === recordingId && (failed || !current.failed)) return current;
        return { recordingId, failed };
      });
    };
    const refresh = async () => {
      const value = await window.desktopApi.ai.getVoiceMemory(recordingId);
      if (!active) return;
      setRecordState((previous) => {
        if (previous && value && previous.updatedAt > value.updatedAt) return previous;
        previousPhaseRef.current = value?.phase;
        return reuseVoiceMemoryReferences(previous, value);
      });
      markRead(false);
    };
    void refresh().catch(() => {
      if (active) markRead(true);
    });
    const stopRefresh = subscribeSharedRecordingRefresh(refresh);
    const unsubscribe = window.desktopApi.ai.onVoiceMemoryStatus((value) => {
      if (active && value.recordingId === recordingId) {
        const previousPhase = previousPhaseRef.current;
        if (previousPhase !== value.phase) {
          if (value.phase === "transcribing") playUiSound("transcription-start");
          else if (value.phase === "ready") playUiSound("transcription-complete");
          else if (value.phase === "error") playUiSound("process-error");
        }
        previousPhaseRef.current = value.phase;
        setRecord(value);
        markRead(false);
        if (
          value.phase === "transcribing" ||
          value.phase === "organizing" ||
          value.phase === "ready" ||
          value.phase === "error" ||
          value.phase === "paused"
        ) {
          setQueuedAction(undefined);
        }
      }
    });
    return () => {
      active = false;
      stopRefresh();
      unsubscribe();
    };
  }, [recording.filePath, recording.recordingId, setRecord]);

  useLayoutEffect(() => {
    if (isInitialReadReady) onContentReady?.(recording.recordingId);
  }, [isInitialReadReady, onContentReady, recording.recordingId]);

  const effectiveSelectedAsrModel = isKnownAsrModelId(selectedAsrModel)
    ? selectedAsrModel
    : DEFAULT_ASR_MODEL_ID;

  const process = async (action: "transcribe" | "organize" | "fuse") => {
    setBusy(true);
    setQueuedAction(action);
    setError(undefined);
    try {
      const accepted = await window.desktopApi.ai.processRecording({
        recordingId: recording.recordingId,
        filePath: recording.filePath,
        roomId: recording.roomId,
        roomName,
        manual: true,
        transcribe: action === "transcribe",
        organize: action !== "transcribe" || autoOrganize,
        fuse: action === "fuse",
        restartTranscription: action === "transcribe",
        restartOrganization: action === "organize" && record?.organization?.status === "completed",
        localAsrContext: action === "transcribe" ? record?.localAsrContext : undefined,
        localAsrAutoGameContext: action === "transcribe" ? true : undefined,
        asrModelId:
          action === "transcribe" && transcriptionProvider === "local"
            ? effectiveSelectedAsrModel
            : undefined,
        markers: recording.markers.map((marker) => ({
          id: marker.id,
          offsetMs: marker.offsetMs,
          label: marker.label,
        })),
      });
      setRecord(accepted);
      if (action === "fuse") setViewChoice({ id: recording.recordingId, choice: "auto" });
      if (accepted.phase !== "idle" || accepted.taskStatus !== "pending")
        setQueuedAction(undefined);
    } catch (cause) {
      setQueuedAction(undefined);
      setError(cause instanceof Error ? cause.message : "AI 处理失败");
    } finally {
      setBusy(false);
    }
  };

  const resume = async () => {
    setBusy(true);
    setQueuedAction(record?.processingStage === "organize" ? "organize" : "transcribe");
    setError(undefined);
    try {
      setRecord(await window.desktopApi.ai.resumeTask(recording.recordingId));
    } catch (cause) {
      setQueuedAction(undefined);
      setError(cause instanceof Error ? cause.message : "AI 处理失败");
    } finally {
      setBusy(false);
    }
  };

  const confirmSpeaker = async (speakerId: string) => {
    const nickname = speakerNames[speakerId]?.trim();
    if (!nickname) return;
    setBusy(true);
    setError(undefined);
    try {
      setRecord(
        await window.desktopApi.ai.assignSpeaker(recording.filePath, speakerId, nickname, nickname),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "说话人确认失败");
    } finally {
      setBusy(false);
    }
  };

  const invalidTranscript = useMemo(
    () =>
      Boolean(
        record &&
        hasInvalidVoiceMemoryResult({
          ...record,
          transcript: textView?.transcript ?? record.transcript,
          errorMessage:
            textView && textView.transcript !== record.transcript ? undefined : record.errorMessage,
        }),
      ),
    [record, textView],
  );
  const displayParagraphs = useMemo(
    () => buildReadableTranscriptParagraphs(textView?.transcript ?? record?.transcript ?? []),
    [textView?.transcript, record?.transcript],
  );
  const knownSpeakerNames = useMemo(
    () =>
      new Map(
        (textView?.speakers ?? record?.speakers ?? []).flatMap((speaker) => {
          const name = speaker.nickname?.trim() || speaker.displayNameSnapshot?.trim();
          return name ? [[speaker.speakerId, name] as const] : [];
        }),
      ),
    [textView?.speakers, record?.speakers],
  );
  useEffect(() => {
    if (!isInitialReadReady) return;
    onTranscriptPreview?.({
      recordingId: recording.recordingId,
      transcript: invalidTranscript ? [] : (textView?.transcript ?? record?.transcript ?? []),
      speakerNames: knownSpeakerNames,
    });
  }, [
    isInitialReadReady,
    onTranscriptPreview,
    recording.recordingId,
    invalidTranscript,
    textView?.transcript,
    record?.transcript,
    knownSpeakerNames,
  ]);
  const transcriptionSettings = (disabled: boolean, actions?: ReactNode) => {
    const menu = (
      <RecordingTranscriptionModelSelect disabled={disabled} onError={setError}>
        {actions}
      </RecordingTranscriptionModelSelect>
    );
    return toolbarTarget ? createPortal(menu, toolbarTarget) : toolbarTarget === null ? null : menu;
  };

  if (!isInitialReadReady) {
    return (
      <p className="voice-memory-empty" role="status">
        正在读取文字稿…
      </p>
    );
  }
  if (!record) {
    if (initialRead.failed) {
      return (
        <p className="voice-memory-empty" role="alert">
          暂时无法读取文字稿，录音仍可播放。
        </p>
      );
    }
    if (recording.voiceMemoryRecovery === "legacy_unverified")
      return (
        <section className="voice-memory-empty" role="status">
          <BrainCircuit aria-hidden="true" />
          <div>
            <strong>旧稿待核验</strong>
            <span>找到旧稿，但录音身份无法确认，未自动套用</span>
          </div>
        </section>
      );
    return (
      <section className="voice-memory-empty">
        <BrainCircuit aria-hidden="true" />
        <div>
          <strong>还没有文字稿</strong>
          <span>转录完成后，自动生成录音摘要。</span>
        </div>
        <div className="voice-memory-header-actions">
          <button type="button" disabled={busy} onClick={() => void process("transcribe")}>
            <FileText aria-hidden="true" />
            {queuedAction === "transcribe" ? "排队中" : "开始转录"}
          </button>
        </div>
        {transcriptionSettings(busy || Boolean(queuedAction))}
        {error ? <p role="alert">{describeError(error, false)}</p> : null}
      </section>
    );
  }

  const processing = record.phase === "transcribing" || record.phase === "organizing";
  const isModelComparisonTask = record.taskId?.startsWith("model-comparison:") === true;
  const comparisonOwnsTask =
    isModelComparisonTask &&
    (record.phase === "transcribing" ||
      record.phase === "paused" ||
      record.taskStatus === "processing" ||
      record.taskStatus === "pending");
  const working = processing && !comparisonOwnsTask;
  const transcriptionFinished = record.transcript.length > 0 && !invalidTranscript;
  const pausedOrganization = record.phase === "paused" && record.processingStage === "organize";
  const resumableTranscription =
    !comparisonOwnsTask &&
    record.processingStage !== "organize" &&
    (record.phase === "paused" || (record.phase === "error" && transcriptionFinished));
  const hasMultipleSpeakers = record.speakers.length > 1;
  const pendingSpeakers = hasMultipleSpeakers
    ? record.speakers.filter((speaker) => speaker.confidence === "pending")
    : [];
  const displayProgress =
    record.processingStage !== "organize" &&
    (record.transcriptionStats || record.phase === "transcribing" || record.phase === "paused")
      ? voiceMemoryTranscriptionPercent(record)
      : record.progress;
  const readyToRead = record.phase === "ready" && transcriptionFinished && !comparisonOwnsTask;
  const waitingForRetry =
    record.remoteTranscriptionRetry?.nextAttemptAt &&
    /^deferred:(?:cloud|custom)_asr_(?:http_|network_error|timeout)/.test(
      record.errorMessage ?? "",
    );
  const processingActions = comparisonOwnsTask ? (
    <div className="voice-memory-header-actions">
      <button type="button" className="voice-memory-quiet-action" disabled>
        <Play />
        请在模型对比页面继续
      </button>
    </div>
  ) : working ? (
    <div className="voice-memory-header-actions">
      <button type="button" onClick={() => void window.desktopApi.ai.pauseTask(record.recordingId)}>
        <Pause />
        暂停
      </button>
    </div>
  ) : (
    <div className="voice-memory-header-actions">
      <button
        type="button"
        className="voice-memory-quiet-action"
        disabled={busy || Boolean(queuedAction)}
        onClick={() => void (resumableTranscription ? resume() : process("transcribe"))}
      >
        {resumableTranscription ? <Play /> : <RotateCcw />}
        {queuedAction === "transcribe"
          ? "排队中"
          : resumableTranscription
            ? "继续转录"
            : transcriptionFinished
              ? "重新转录"
              : "开始转录"}
      </button>
      {record.transcriptionAssist?.status === "completed" &&
      (record.transcriptionFusion?.status !== "completed" ||
        record.transcriptionFusion.verificationPolicy !== "agreement-v1" ||
        record.transcriptionFusion.transcript.some((s) => s.fusionUncertain)) ? (
        <button
          type="button"
          className="voice-memory-quiet-action"
          disabled={busy || Boolean(queuedAction)}
          onClick={() => void process("fuse")}
        >
          <Sparkles />
          {queuedAction === "fuse"
            ? "排队中"
            : record.transcriptionFusion?.status === "completed"
              ? "重试未校对"
              : "融合校对"}
        </button>
      ) : null}
    </div>
  );
  const sourceOptions = transcriptViewOptions(record);
  const showSourceControl = textView && (!invalidTranscript || sourceOptions.length > 1);
  const fusionFailed =
    record.transcriptionFusion?.status === "failed" &&
    !(
      record.errorMessage?.startsWith("deferred:") && record.remoteTranscriptionRetry?.nextAttemptAt
    );
  const fusionCode = fusionFailed
    ? (record.transcriptionFusion?.errorCode ?? "fusion_failed")
    : undefined;
  const transcriptNote = fusionCode
    ? describeError(fusionCode, true)
    : record.transcriptionFusion && record.transcriptionFusion.verificationPolicy !== "agreement-v1"
      ? "历史融合稿已保留，建议与原稿及录音核对。"
      : undefined;
  const sourceDetails = showSourceControl ? (
    <TranscriptSourceControl
      view={textView}
      options={sourceOptions}
      choice={activeViewChoice}
      note={transcriptNote}
      onChange={(choice) => setViewChoice({ id: recording.recordingId, choice })}
    />
  ) : transcriptNote ? (
    <p className="transcript-review-note" role="status">
      {transcriptNote}
    </p>
  ) : null;
  const settingsMenu = transcriptionSettings(
    busy || Boolean(queuedAction) || processing || comparisonOwnsTask,
    sourceDetails || readyToRead ? (
      <>
        {sourceDetails}
        {readyToRead ? processingActions : null}
      </>
    ) : undefined,
  );
  return (
    <section className="voice-memory-detail" aria-label="AI 语音记忆">
      {toolbarTarget ? settingsMenu : null}
      {record.errorMessage?.startsWith("deferred:") &&
      /(?:_key_required|_not_configured|_not_installed|_runtime_not_ready)$/.test(
        record.errorMessage,
      ) ? (
        <p role="status" className="text-sm text-[#718096]">
          录音已保存，等待在“AI 功能”中配置转录或整理服务、准备所选本地模型，然后自动继续。
        </p>
      ) : null}
      {record.errorMessage === "deferred:waiting_for_game_to_finish" && (
        <p role="status">录音已保存，游戏结束后自动转录。</p>
      )}
      {record.errorMessage === "deferred:gpu_memory_pressure" && (
        <p role="status">正在等显存释放，也可以改用云端转录。</p>
      )}
      {record.organizationSinglePassRetry?.status === "unrecoverable" ? (
        <p role="status">多次尝试后仍无法整理，请点重新整理。</p>
      ) : null}
      {toolbarTarget === undefined || waitingForRetry || !readyToRead ? (
        <header>
          {toolbarTarget === undefined ? settingsMenu : null}
          {waitingForRetry ? <span role="status">等待后台重试</span> : null}
          {!readyToRead ? processingActions : null}
        </header>
      ) : null}
      <RecordingOverview
        record={record}
        busy={busy || Boolean(queuedAction) || working}
        onRetry={() => void (pausedOrganization ? resume() : process("organize"))}
      />
      {processing ? (
        <div className={`voice-memory-working is-${record.phase}`}>
          {record.phase === "transcribing" || record.transcriptionFusion?.status === "running" ? (
            <p className="text-xs leading-relaxed text-[#526b87]" role="status">
              {record.transcriptionFusion?.status === "running"
                ? `正在融合校对 ${record.transcriptionFusion.completedBatches}/${record.transcriptionFusion.totalBatches} 段`
                : (record.diagnostic?.runtimeMessage ?? "正在准备音频并转录，请稍候…")}
            </p>
          ) : null}
          <div
            className="voice-memory-progress"
            role="progressbar"
            aria-label={record.phase === "transcribing" ? "转录进度" : "AI 整理进度"}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={displayProgress}
          >
            <span style={{ transform: `scaleX(${displayProgress / 100})` }} />
          </div>
        </div>
      ) : null}
      {!working &&
      (invalidTranscript ||
        (record.errorMessage &&
          record.errorMessage !== fusionCode &&
          !record.errorMessage.startsWith("deferred:")) ||
        error) ? (
        <p className="voice-memory-error" role="alert">
          {record.errorMessage === "voice_memory_shared_result_changed"
            ? describeError(record.errorMessage, transcriptionFinished)
            : invalidTranscript
              ? record.errorMessage === "no_reliable_speech" ||
                record.errorMessage === "quiet_audio_uncertain"
                ? describeError(record.errorMessage, transcriptionFinished)
                : record.errorMessage === "partial_transcription"
                  ? "部分音频片段尚未完成，已保留当前文字。可以继续转录。"
                  : "本次结果中有无法可靠识别的内容，暂未展示。可以重试或切换转录模型。"
              : describeError(error ?? record.errorMessage ?? "", transcriptionFinished)}
        </p>
      ) : null}

      {!invalidTranscript && displayParagraphs.length ? (
        <>
          <h4 className="recording-reading-heading recording-transcript-heading">文字稿</h4>
          <TranscriptParagraphList
            key={`${record.recordingId}:${textView?.kind ?? "current"}`}
            paragraphs={displayParagraphs}
            names={knownSpeakerNames}
            multipleSpeakers={(textView?.speakers.length ?? record.speakers.length) > 1}
            onSeek={onSeek}
          />
        </>
      ) : null}
      <TranscriptionTimingNotice record={record} />
      {!invalidTranscript && pendingSpeakers.length ? (
        <div className="voice-memory-speakers">
          <h4>确认说话人</h4>
          {pendingSpeakers.map((speaker) => (
            <div key={speaker.speakerId}>
              <span>{speaker.speakerId}</span>
              <input
                value={speakerNames[speaker.speakerId] ?? ""}
                placeholder="输入好友昵称"
                onChange={(event) =>
                  setSpeakerNames((current) => ({
                    ...current,
                    [speaker.speakerId]: event.target.value,
                  }))
                }
                onKeyDown={(event) =>
                  event.key === "Enter" && void confirmSpeaker(speaker.speakerId)
                }
              />
              <button
                type="button"
                disabled={busy || !speakerNames[speaker.speakerId]?.trim()}
                onClick={() => void confirmSpeaker(speaker.speakerId)}
              >
                确认
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {!invalidTranscript && record.highlights.length ? (
        <div className="voice-memory-highlights">
          <h4>精彩片段</h4>
          {record.highlights.map((item) => (
            <button type="button" key={item.id} onClick={() => onSeek(item.startMs)}>
              <strong>{item.title}</strong>
              <span>
                {clock(item.startMs)} · {item.description}
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
};
