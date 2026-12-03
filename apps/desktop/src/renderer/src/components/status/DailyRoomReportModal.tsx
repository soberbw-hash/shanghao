import { CalendarDays, Gamepad2, MessageCircle } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect } from "react";
import { createPortal } from "react-dom";

import type { DailyRoomGameMatch, DailyRoomReport } from "@private-voice/shared";

import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import {
  buildDailyRoomReportHighlights,
  buildDailyRoomReportFacts,
} from "../../features/daily-report/dailyRoomReportHighlights";
import {
  dialogSurfaceVariants,
  overlayScrimVariants,
  reducedFadeVariants,
} from "../../features/motion/motionPresets";
import { usePrefersReducedMotion as useReducedMotion } from "../../hooks/usePrefersReducedMotion";

const matchTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const validTime = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value < 1e14;

function validMatch(row: DailyRoomGameMatch): boolean {
  return Boolean(
    row &&
    row.gameName === "英雄联盟" &&
    validTime(row.observedAt) &&
    (row.mode === undefined || typeof row.mode === "string") &&
    (row.startedAt === undefined || validTime(row.startedAt)) &&
    Array.isArray(row.participantNicknames) &&
    row.participantNicknames.every((name) => typeof name === "string") &&
    typeof row.sameMatch === "boolean",
  );
}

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
  const reduceMotion = useReducedMotion();
  const highlights = buildDailyRoomReportHighlights(report);
  const facts = buildDailyRoomReportFacts(report);
  const gameMatches = Array.isArray(report.gameMatches)
    ? report.gameMatches.filter(validMatch)
    : [];

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return createPortal(
    <motion.div
      variants={reduceMotion ? reducedFadeVariants : overlayScrimVariants}
      initial="initial"
      animate="open"
      exit="closed"
      className="modal-scrim fixed inset-0 z-[87] flex items-start justify-center overflow-y-auto p-4 sm:p-6"
    >
      <motion.section
        variants={reduceMotion ? reducedFadeVariants : dialogSurfaceVariants}
        initial="initial"
        animate="open"
        exit="closed"
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-room-report-title"
        className="modal-surface daily-report-dialog relative my-auto max-h-[calc(100dvh-32px)] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-[30px] p-6 sm:max-h-[calc(100dvh-48px)] sm:p-7"
      >
        <div className="absolute right-5 top-5">
          <DialogCloseButton onClick={onClose} />
        </div>
        <div className="daily-report-meta inline-flex items-center gap-2 text-xs font-semibold text-[#4779b8]">
          <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="truncate" title={roomName}>
            {report.date} · {roomName}
          </span>
        </div>
        <h2
          id="daily-room-report-title"
          className="daily-report-title mt-3 pr-12 text-balance text-[28px] font-bold text-[#172235]"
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
        ) : report.chronicleRecaps?.length || report.recordingRecaps?.length ? (
          <p className="mt-4 text-sm text-[#516985]">已有部分时段的对话记录，全天概述暂未生成。</p>
        ) : gameMatches.length === 0 ? (
          <p className="mt-4 text-sm text-[#516985]">这天的房间活动可在下方查看。</p>
        ) : null}
        {gameMatches.length > 0 && (
          <section className="daily-report-moments" aria-labelledby="daily-room-matches-title">
            <h3 id="daily-room-matches-title">
              <Gamepad2 aria-hidden="true" className="h-4 w-4 shrink-0" />
              对局记录
              <small className="font-normal opacity-75">北京时间</small>
            </h3>
            <ul>
              {gameMatches.map((match, index) => (
                <li key={`${match.observedAt}:${index}`}>
                  <strong>
                    {match.startedAt === undefined
                      ? `${matchTime.format(match.observedAt)} 检测到对局`
                      : `${matchTime.format(match.startedAt)} 开打`}
                    {` · ${match.gameName}${match.mode ? ` · ${match.mode}` : ""}`}
                  </strong>
                  <p>
                    {match.participantNicknames.join("、")}
                    {match.sameMatch && " · 同一局"}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
        {facts.length ? (
          <ul className="daily-report-facts" aria-label="房间活动">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        ) : null}
        <div className="mt-5 flex justify-end">
          <Button onClick={onClose}>返回</Button>
        </div>
      </motion.section>
    </motion.div>,
    document.body,
  );
};
