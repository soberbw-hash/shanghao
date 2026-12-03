import type { VoiceMemoryRecord } from "@private-voice/shared";
import { RotateCcw } from "lucide-react";
import { recordingOverviewSummary } from "./recordingOverviewSummary";

interface RecordingOverviewProps {
  record: VoiceMemoryRecord;
  busy: boolean;
  onRetry: () => void;
}
export function RecordingOverview({ record, busy, onRetry }: RecordingOverviewProps) {
  if (!record.transcript.length) return null;
  const organization = record.organization;
  const complete = organization ? organization.status === "completed" : !!record.organizedAt;
  const summary = recordingOverviewSummary(record, complete);
  const failed =
    record.errorMessage?.startsWith("organize_failed:") ||
    ["failed", "unrecoverable"].includes(organization?.status ?? "");
  const paused = record.phase === "paused" && record.processingStage === "organize";
  const missing = (!organization || complete) && record.phase === "ready" && !summary;
  const canRefresh = paused || record.phase === "ready";
  if (summary)
    return (
      <section className="recording-overview" aria-label="录音概览">
        <div className="recording-overview-heading">
          <h4 className="recording-reading-heading">摘要</h4>
          {canRefresh ? (
            <button
              className="recording-overview-refresh"
              type="button"
              disabled={busy}
              onClick={onRetry}
            >
              {paused ? "继续生成" : failed ? "重试摘要" : "重新生成摘要"}
            </button>
          ) : null}
        </div>
        {summary.split(/\n\s*\n/).map((paragraph, index) => (
          <p key={index} className="recording-overview-copy">
            {paragraph.replace(/\s+/g, " ").trim()}
          </p>
        ))}
      </section>
    );
  return (
    <div className="recording-overview recording-overview-pending" aria-label="录音概览">
      <h4 className="recording-reading-heading">摘要</h4>
      <span className="recording-overview-status" role="status">
        {failed
          ? "生成失败，文字稿已保留"
          : missing
            ? "还没有摘要"
            : paused
              ? "已暂停"
              : record.phase === "transcribing"
                ? "转录完成后生成"
                : record.transcriptionFusion?.status === "running"
                  ? "校对完成后生成"
                  : "云端生成中…"}
      </span>
      {failed || paused || missing ? (
        <button type="button" disabled={busy} onClick={onRetry}>
          <RotateCcw aria-hidden="true" />
          {paused ? "继续生成" : missing ? "补生成摘要" : "重试摘要"}
        </button>
      ) : null}
    </div>
  );
}
