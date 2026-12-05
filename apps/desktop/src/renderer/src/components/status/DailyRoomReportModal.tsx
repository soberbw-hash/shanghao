import { CalendarDays, MessageCircle } from "lucide-react";
import { useState } from "react";

import type { DailyRoomReport } from "@private-voice/shared";

import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import {
  buildDailyRoomReportHighlights,
  buildDailyRoomReportFacts,
} from "../../features/daily-report/dailyRoomReportHighlights";
import { AppDialog } from "../base/AppDialog";

export const DailyRoomReportModal = ({
  report,
  roomName = "房间",
  title = "昨日回顾",
  onClose,
}: {
  report: DailyRoomReport;
  roomName?: string;
  title?: string;
  onClose: () => void;
}) => {
  const [open, setOpen] = useState(true);
  const dismiss = () => setOpen(false);
  const highlights = buildDailyRoomReportHighlights(report);
  const facts = buildDailyRoomReportFacts(report);

  return (
    <AppDialog
      open={open}
      onDismiss={dismiss}
      onAfterDismiss={onClose}
      aria-labelledby="daily-room-report-title"
      className="daily-report-dialog p-6 [--dialog-width:640px] sm:p-7"
    >
      <div className="absolute right-5 top-5">
        <DialogCloseButton onClick={dismiss} />
      </div>
      <div className="daily-report-meta app-dialog-accent inline-flex items-center gap-2 text-xs font-semibold">
        <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
        <span className="truncate" title={roomName}>
          {report.date} · {roomName}
        </span>
      </div>
      <h2
        id="daily-room-report-title"
        className="daily-report-title mt-3 pr-12 text-balance text-[28px] font-bold"
      >
        {title}
      </h2>
      {highlights.length ? (
        <section className="daily-report-moments" aria-labelledby="daily-room-moments-title">
          <h3 id="daily-room-moments-title">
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
        <>
          <p className="app-dialog-muted mt-4 text-sm">这一天的房间概况暂未生成。</p>
          {facts.length > 0 && (
            <ul className="daily-report-facts" aria-label="房间活动">
              {facts.map((fact) => (
                <li key={fact}>{fact}</li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="mt-5 flex justify-end">
        <Button onClick={dismiss}>返回</Button>
      </div>
    </AppDialog>
  );
};
