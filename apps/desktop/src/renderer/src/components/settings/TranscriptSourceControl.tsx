import type { TranscriptView, TranscriptViewChoice } from "../../features/ai/transcriptView";

export function TranscriptSourceControl({
  view,
  options,
  choice,
  note,
  onChange,
}: {
  view: TranscriptView;
  options: TranscriptView[];
  choice: TranscriptViewChoice;
  note?: string;
  onChange: (choice: TranscriptViewChoice) => void;
}) {
  const details = [
    view.memberCoverage,
    view.reviewedCount
      ? `已校对 ${view.reviewedCount} 句${view.textUnchanged ? " · 无文字修改" : ""}`
      : null,
    view.estimated ? (view.timingLabel ?? "时间估算，回听可能存在偏差") : null,
  ].filter(Boolean);
  return (
    <div className="transcript-source-control">
      {options.length > 1 ? (
        <label className="transcript-source-picker">
          稿件版本
          <select
            aria-label="转录文字版本"
            value={choice}
            onChange={(event) => onChange(event.target.value as TranscriptViewChoice)}
            className="rounded-lg border border-[#c7daf1] bg-white px-2 py-1"
          >
            <option value="auto">自动选稿</option>
            {options.map((option) => (
              <option key={option.kind} value={option.kind}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <p title={view.model?.name}>当前稿件 · {view.label}</p>
      {details.length ? <p>{details.join(" · ")}</p> : null}
      {note ? (
        <p className="transcript-review-note" role="status">
          {note}
        </p>
      ) : null}
    </div>
  );
}
