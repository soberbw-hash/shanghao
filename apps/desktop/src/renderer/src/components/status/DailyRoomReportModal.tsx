import { CalendarDays, MessageCircle, NotebookPen } from "lucide-react";
import { useId, useState } from "react";

import type { DailyRoomReport } from "@private-voice/shared";

import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import {
  buildDailyRoomReportHighlights,
  buildDailyRoomReportFacts,
} from "../../features/daily-report/dailyRoomReportHighlights";
import { AppDialog } from "../base/AppDialog";

export function DailyRoomReportContent({
  report,
  roomName = "房间",
  title = "昨日回顾",
  titleId,
  onClose,
  onBack = onClose,
}: {
  report: DailyRoomReport;
  roomName?: string;
  title?: string;
  titleId: string;
  onClose: () => void;
  onBack?: () => void;
}) {
  const overviewId = useId();
  const highlights = buildDailyRoomReportHighlights(report);
  const facts = buildDailyRoomReportFacts(report);

  return (
    <section className="daily-report-layout" aria-labelledby={titleId}>
      <header className="daily-report-header">
        <div className="absolute right-0 top-0">
          <DialogCloseButton onClick={onClose} autoFocus />
        </div>
        <div className="daily-report-meta app-dialog-accent inline-flex items-center gap-2 text-xs font-semibold">
          <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="truncate" title={roomName}>
            {report.date} · {roomName}
          </span>
        </div>
        <h2
          id={titleId}
          className="daily-report-title mt-3 pr-12 text-balance text-[28px] font-bold"
        >
          {title}
        </h2>
      </header>
      <div className="daily-report-body">
        {highlights.length ? (
          <section className="daily-report-moments" aria-labelledby={overviewId}>
            <h3 id={overviewId}>
              <MessageCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
              房间概况
            </h3>
            <ul>
              {highlights.map(({ id, value, detail }) => (
                <li key={id}>
                  {detail ? (
                    <>
                      <strong>{value}</strong>
                      <p>{detail}</p>
                    </>
                  ) : (
                    <p>{value}</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="daily-report-empty app-dialog-section">
            <span className="daily-report-empty-icon" aria-hidden="true">
              <NotebookPen size={17} />
            </span>
            <div>
              <p>这页没收录花絮，下次开黑再续上。</p>
              {facts.length > 0 && (
                <ul className="daily-report-facts" aria-label="房间活动">
                  {facts.map((fact) => (
                    <li key={fact}>{fact}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
      <footer className="mt-4 flex justify-end">
        <Button onClick={onBack}>返回</Button>
      </footer>
    </section>
  );
}

export function DailyRoomReportModal({
  onClose,
  ...content
}: Omit<Parameters<typeof DailyRoomReportContent>[0], "titleId" | "onBack">) {
  const [open, setOpen] = useState(true);
  // A late overview can fill the dialog without resizing it during this visit.
  const [compact] = useState(() => buildDailyRoomReportHighlights(content.report).length === 0);
  const dismiss = () => setOpen(false);
  return (
    <AppDialog
      open={open}
      onDismiss={dismiss}
      onAfterDismiss={onClose}
      aria-labelledby="daily-room-report-title"
      className={`daily-report-dialog p-6 sm:p-7${compact ? " daily-report-dialog-compact" : ""}`}
    >
      <DailyRoomReportContent {...content} titleId="daily-room-report-title" onClose={dismiss} />
    </AppDialog>
  );
}
