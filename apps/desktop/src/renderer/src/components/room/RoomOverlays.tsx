import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderHeart,
  Gamepad2,
  Plus,
  Trash2,
} from "lucide-react";

import type {
  DailyRoomReport,
  RoomCollectionItem,
  RoomGameLibraryEntry,
} from "@private-voice/shared";
import { cn } from "@private-voice/ui";

import { AppDialog } from "../base/AppDialog";
import { Button } from "../base/Button";
import { DailyRoomReportContent } from "../status/DailyRoomReportModal";
import { CollectionLinkPreview } from "./CollectionLinkPreview";
import { RoomGameLibrary } from "./RoomGameLibraryDialog";
export { ScreenSourcePicker } from "./ScreenSourcePicker";

interface CollectionDialogProps {
  isOpen: boolean;
  reduceMotion: boolean;
  draft: string;
  isSaving: boolean;
  items: RoomCollectionItem[];
  roomName?: string;
  reports?: DailyRoomReport[];
  onOpenGameLibrary?: () => void;
  gameLibrary?: {
    roomName: string;
    loadGames: () => Promise<RoomGameLibraryEntry[] | undefined>;
    onBack: () => void;
  };
  onDraftChange: (value: string) => void;
  onSave: () => void;
  onOpenItem: (content: string) => void;
  onCopyItem: (content: string, kind: RoomCollectionItem["kind"]) => void;
  onRemoveItem: (itemId: string) => void;
  onClose: () => void;
}

const COLLECTION_RENDER_BATCH_SIZE = 24;

export const CollectionDialog = ({
  isOpen,
  reduceMotion,
  draft,
  isSaving,
  items,
  roomName,
  reports,
  onOpenGameLibrary,
  gameLibrary,
  onDraftChange,
  onSave,
  onOpenItem,
  onCopyItem,
  onRemoveItem,
  onClose,
}: CollectionDialogProps) => {
  const orderedItems = useMemo(() => [...items].reverse(), [items]);
  const [visibleItemCount, setVisibleItemCount] = useState(COLLECTION_RENDER_BATCH_SIZE);
  const visibleItems = orderedItems.slice(0, visibleItemCount);
  const recentReports = reports?.slice(0, 3);
  const [selectedReport, setSelectedReport] = useState<DailyRoomReport>();
  const report =
    selectedReport && (reports?.find(({ date }) => date === selectedReport.date) ?? selectedReport);
  const backFromReport = () => setSelectedReport(undefined);

  useEffect(() => {
    if (isOpen) setVisibleItemCount(COLLECTION_RENDER_BATCH_SIZE);
    else setSelectedReport(undefined);
  }, [isOpen]);

  return (
    <AppDialog
      open={isOpen}
      onDismiss={gameLibrary?.onBack ?? (report ? backFromReport : onClose)}
      reduceMotion={reduceMotion}
      className={cn("collection-modal-panel", gameLibrary && "room-game-library")}
      aria-labelledby={
        gameLibrary
          ? "room-game-library-title"
          : report
            ? "collection-report-title"
            : "collection-modal-title"
      }
    >
      {gameLibrary ? (
        <RoomGameLibrary {...gameLibrary} reports={reports ?? []} />
      ) : report ? (
        <DailyRoomReportContent
          report={report}
          roomName={roomName}
          title="房间回顾"
          titleId="collection-report-title"
          onBack={backFromReport}
          onClose={onClose}
        />
      ) : (
        <>
          <header className="collection-modal-header">
            <h2 id="collection-modal-title">回忆柜</h2>
            <Button variant="ghost" onClick={onClose}>
              收起
            </Button>
          </header>
          <div className="collection-composer">
            <textarea
              value={draft}
              maxLength={2_000}
              placeholder="输入一句话或粘贴链接…"
              onChange={(event) => onDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  onSave();
                }
              }}
            />
            <Button variant="primary" disabled={!draft.trim() || isSaving} onClick={onSave}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {isSaving ? "保存中" : "添加收藏"}
            </Button>
          </div>
          <div
            className="collection-list"
            onScroll={(event) => {
              const list = event.currentTarget;
              if (list.scrollHeight - list.scrollTop - list.clientHeight > 240) return;
              setVisibleItemCount((current) =>
                Math.min(orderedItems.length, current + COLLECTION_RENDER_BATCH_SIZE),
              );
            }}
          >
            {onOpenGameLibrary ? (
              <div className="room-memory-reports">
                <button
                  type="button"
                  className="room-game-library-entry"
                  onClick={onOpenGameLibrary}
                >
                  <Gamepad2 size={16} aria-hidden="true" />
                  <strong>房间玩过的游戏</strong>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </div>
            ) : null}
            {recentReports?.length ? (
              <section className="room-memory-reports" aria-label="最近回顾">
                <h3>最近回顾</h3>
                {recentReports.map((report) => (
                  <button key={report.date} type="button" onClick={() => setSelectedReport(report)}>
                    <CalendarDays size={16} aria-hidden="true" />
                    <time dateTime={report.date}>{report.date}</time>
                    <span>
                      {[...new Set(report.games.map((game) => game.name))]
                        .slice(0, 2)
                        .join(" · ") || "房间活动"}
                    </span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                ))}
              </section>
            ) : null}
            {orderedItems.length ? (
              visibleItems.map((item) => (
                <article
                  key={item.id}
                  className={cn(
                    "collection-item",
                    item.kind === "image" && "is-image",
                    item.kind === "link" && "is-link",
                  )}
                >
                  <div className="collection-item-copy">
                    {item.kind === "link" ? (
                      <CollectionLinkPreview
                        url={item.content}
                        title={item.title}
                        onOpen={onOpenItem}
                      />
                    ) : (
                      <>
                        <span>
                          {item.kind === "text"
                            ? "便笺"
                            : item.kind === "game"
                              ? "游戏"
                              : item.kind === "image"
                                ? "图片"
                                : "链接"}
                        </span>
                        <strong>{item.title}</strong>
                        {item.kind === "image" ? (
                          <img
                            className="collection-item-image"
                            src={item.content}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            fetchPriority="low"
                            draggable={false}
                          />
                        ) : (
                          <p>{item.content}</p>
                        )}
                      </>
                    )}
                    <small>由 {item.createdByNickname} 留下</small>
                  </div>
                  <div className="collection-item-actions">
                    {item.kind === "link" ? (
                      <button
                        type="button"
                        title="在浏览器中打开"
                        aria-label={`打开 ${item.title}`}
                        onClick={() => onOpenItem(item.content)}
                      >
                        <ExternalLink aria-hidden="true" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      title="复制"
                      aria-label={`复制 ${item.title}`}
                      onClick={() => onCopyItem(item.content, item.kind)}
                    >
                      <Copy aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      title="删除"
                      aria-label={`删除 ${item.title}`}
                      onClick={() => onRemoveItem(item.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="collection-empty">
                <FolderHeart aria-hidden="true" />
                <strong>还没有收藏</strong>
                <span>在上方添加第一条</span>
              </div>
            )}
          </div>
        </>
      )}
    </AppDialog>
  );
};
