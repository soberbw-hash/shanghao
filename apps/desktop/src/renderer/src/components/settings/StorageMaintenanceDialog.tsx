import { useCallback, useEffect, useRef, useState } from "react";
import type { StorageCleanupMode, StorageInspection, StorageUsage } from "@private-voice/shared";
import {
  STORAGE_AUTOMATIC_IDLE_DAYS,
  STORAGE_MANUAL_IDLE_DAYS,
} from "@private-voice/shared/constants/storage-maintenance";
import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { shanghaoCore } from "../../core/shanghaoCore";
import {
  cleanStorageChoices,
  readStorageChoices,
  type StorageChoiceGroup,
  type StorageChoiceList,
} from "../../features/settings/storageCleanupChoices";

const labels: Record<StorageUsage["category"], string> = {
  models: "AI 模型",
  runtimes: "AI 运行环境",
  recordings: "录音库",
  updates: "更新缓存",
  temporary: "转录临时文件",
  assetStudio: "上号素材",
};
const size = (bytes: number) =>
  bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
    : `${(bytes / 1024 ** 2).toFixed(1)} MB`;

const manualGroups = {
  files: "素材与临时文件",
  models: "选择模型",
  recordings: "选择录音",
} satisfies Record<StorageChoiceGroup, string>;

export function StorageMaintenanceDialog({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<StorageCleanupMode>("manual");
  const [group, setGroup] = useState<StorageChoiceGroup>("files");
  const [manualChoices, setManualChoices] = useState<StorageChoiceList>();
  const [inspection, setInspection] = useState<StorageInspection>();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState("");
  const running = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  const scan = useCallback(
    async (mode: StorageCleanupMode, group: StorageChoiceGroup, refreshUsage = true) => {
      setSelected([]);
      setConfirming(false);
      setManualChoices(undefined);
      const [usage, choices] = await Promise.allSettled([
        refreshUsage ? shanghaoCore.storage.inspect(mode) : undefined,
        mode === "manual" ? readStorageChoices(group) : undefined,
      ]);
      if (refreshUsage) setInspection(usage.status === "fulfilled" ? usage.value : undefined);
      if (choices.status === "fulfilled") setManualChoices(choices.value);
      if (usage.status === "rejected" || choices.status === "rejected") {
        throw Error("storage_scan_failed");
      }
    },
    [],
  );
  const run = useCallback(async (action: () => Promise<void>, error: string) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFeedback("");
    try {
      await action();
    } catch {
      setFeedback(error);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void run(() => scan("manual", "files"), "存储检查未完成，请重试。");
  }, [run, scan]);
  const reload = () => void run(() => scan(mode, group), "存储检查未完成，请重试。");
  const listingFiles = mode === "idle" || group === "files";
  const cleanupRows = listingFiles
    ? (inspection?.candidates ?? []).map((entry) => ({
        id: entry.id,
        title:
          entry.id === "recordings"
            ? `符合录音库清理规则的录音 · ${entry.files} 条`
            : labels[entry.id],
        bytes: entry.bytes,
        estimated: false,
        detail: entry.lastUsedAt
          ? `最近打开于 ${new Date(entry.lastUsedAt).toLocaleDateString("zh-CN")}`
          : undefined,
      }))
    : (manualChoices?.items ?? []);
  const pickedRows = cleanupRows.filter((entry) => selected.includes(entry.id));
  const blocked = listingFiles ? undefined : manualChoices?.blocked;
  const recordingCleanup = listingFiles ? selected.includes("recordings") : group === "recordings";
  const modelCleanup = !listingFiles && group === "models";

  const cleanSelected = async () => {
    if (listingFiles) {
      const items =
        inspection?.candidates.filter(({ id }) => selected.includes(id)).map(({ id }) => id) ?? [];
      const result = await shanghaoCore.storage.clean(items, mode);
      if (items.includes("assetStudio")) {
        window.dispatchEvent(new Event("asset-studio-install-changed"));
      }
      const removed = result.removedItems ? `释放 ${size(result.removedBytes)}。` : "";
      const recycled = result.recycledRecordings
        ? `${result.recycledRecordings} 条录音已移入回收站。`
        : "";
      const skipped = result.skipped.length
        ? `未能清理 ${result.skipped.map((id) => labels[id]).join("、")}。`
        : "";
      return [removed, recycled, skipped].join("");
    }
    const items = manualChoices?.items.filter(({ id }) => selected.includes(id)) ?? [];
    return cleanStorageChoices(items);
  };
  const clean = () =>
    void run(async () => {
      const result = await cleanSelected();
      try {
        await scan(mode, group);
        setFeedback(result || "选中的项目已无可清理内容。");
      } catch {
        setFeedback(`${result}占用刷新未完成，请重新检查。`);
      }
    }, "清理未完成，请重试。");

  return (
    <dialog
      ref={dialog}
      aria-labelledby="storage-dialog-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else onClose();
      }}
      className="room-dialog-motion island-panel m-auto max-h-[85vh] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl bg-[#f7fbff] p-6 text-slate-800 backdrop:bg-slate-900/25"
    >
      <header className="flex items-center justify-between gap-3">
        <h2 id="storage-dialog-title" className="text-lg font-semibold">
          存储管理
        </h2>
        <DialogCloseButton label="关闭存储管理" disabled={busy} onClick={() => onClose()} />
      </header>
      {!inspection && busy && (
        <p className="mt-4 text-sm" role="status">
          正在检查占用和可清理项目…
        </p>
      )}
      {inspection && (
        <div className="mt-4 space-y-4">
          <dl className="rounded-xl border border-slate-200 bg-white/65 px-3 text-sm">
            {inspection.usage.map((item) => (
              <div
                className="flex justify-between gap-3 border-b border-slate-100 py-2 last:border-b-0"
                key={item.category}
              >
                <dt>{labels[item.category]}</dt>
                <dd className="flex flex-wrap items-center justify-end gap-x-3 tabular-nums">
                  {item.complete ? "" : "至少 "}
                  {size(item.bytes)}
                </dd>
              </div>
            ))}
          </dl>
          {!inspection.assetStudioInstalled && !inspection.unavailable.includes("assetStudio") && (
            <p className="text-sm text-slate-600">上号素材尚未安装，可在「关于上号」手动安装。</p>
          )}
          <section aria-labelledby="storage-candidates-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="storage-candidates-title" className="text-sm font-semibold">
                手动清理
              </h3>
              <div className="flex gap-1" role="group" aria-label="清理范围">
                {(["manual", "idle"] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={mode === choice}
                    disabled={busy || confirming}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs aria-pressed:border-blue-200 aria-pressed:bg-blue-50 aria-pressed:font-semibold"
                    onClick={() => {
                      if (mode === choice) return;
                      setSelected([]);
                      setInspection(undefined);
                      setMode(choice);
                      void run(() => scan(choice, group), "存储检查未完成，请重试。");
                    }}
                  >
                    {choice === "manual" ? "手动选择" : `${STORAGE_MANUAL_IDLE_DAYS} 天闲置`}
                  </button>
                ))}
              </div>
            </div>
            {mode === "manual" && (
              <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="清理项目类型">
                {(["files", "models", "recordings"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={group === value}
                    disabled={busy || confirming}
                    className="rounded-lg px-2.5 py-1 text-sm text-slate-600 hover:bg-slate-100 aria-pressed:bg-blue-50 aria-pressed:font-semibold aria-pressed:text-blue-800"
                    onClick={() => {
                      if (group === value) return;
                      setGroup(value);
                      void run(() => scan("manual", value, false), "项目列表未能读取，请重试。");
                    }}
                  >
                    {manualGroups[value]}
                  </button>
                ))}
              </div>
            )}
            {cleanupRows.length ? (
              <div className="mt-2 max-h-56 space-y-2 overflow-y-auto overscroll-contain">
                {cleanupRows.map((entry) => (
                  <label
                    className="flex items-start gap-2 rounded-lg bg-slate-100/75 p-2 text-sm"
                    key={entry.id}
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      disabled={busy || confirming || Boolean(blocked)}
                      checked={selected.includes(entry.id)}
                      onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setSelected((previous) =>
                          checked
                            ? [...previous, entry.id]
                            : previous.filter((id) => id !== entry.id),
                        );
                      }}
                    />
                    <span className="min-w-0 flex-1 break-words">
                      {entry.title}
                      {entry.detail && (
                        <small className="block text-slate-600">{entry.detail}</small>
                      )}
                    </span>
                    {entry.bytes !== undefined && (
                      <span className="shrink-0 tabular-nums">
                        {entry.estimated && "约 "}
                        {size(entry.bytes)}
                      </span>
                    )}
                  </label>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">
                {busy
                  ? "正在检查可清理项目…"
                  : mode === "idle"
                    ? `这批检查未发现闲置满 ${STORAGE_MANUAL_IDLE_DAYS} 天的可清理项目。`
                    : listingFiles || manualChoices
                      ? "此处暂无可清理项目。"
                      : "未能读取列表，请重新检查。"}
              </p>
            )}
            {blocked && (
              <p className="mt-2 text-sm text-amber-800" role="status">
                {blocked}
              </p>
            )}
            {inspection.unavailable.length > 0 && (
              <p className="mt-2 text-sm text-slate-600">
                {inspection.unavailable.map((id) => labels[id]).join("、")}暂未完成检查。
              </p>
            )}
            <p className="mt-2 text-xs text-slate-600">
              {mode === "idle"
                ? "录音分批检查，只列出符合规则的静音或短录音。收藏、带标记或近期播放的录音会保留。"
                : group === "models"
                  ? "清理后如需使用该本地模型，可以重新下载。共享运行环境会保留。"
                  : group === "recordings"
                    ? "手动选中的录音会先移入回收站。"
                    : "待安装更新会保留。"}
            </p>
          </section>
          <label className="flex items-start gap-2 border-t border-slate-200 pt-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              disabled={busy || confirming}
              checked={inspection.autoCleanupEnabled}
              onChange={(event) => {
                const enabled = event.currentTarget.checked;
                void run(async () => {
                  const saved = await shanghaoCore.storage.setAutomaticCleanup(enabled);
                  setInspection(
                    (previous) => previous && { ...previous, autoCleanupEnabled: saved },
                  );
                }, "自动清理设置未能保存。");
              }}
            />
            <span>
              <strong>自动清理</strong>
              <small className="block text-slate-600">
                清理闲置满 {STORAGE_AUTOMATIC_IDLE_DAYS}{" "}
                天的可重装项目和临时文件，同时覆盖符合规则的旧录音。
              </small>
              <small className="block text-slate-600">录音库自己的自动清理开关仍可单独使用。</small>
            </span>
          </label>
        </div>
      )}
      {confirming && (
        <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm">
          确认清理
          {pickedRows
            .slice(0, 3)
            .map((row) => row.title)
            .join("、")}
          {pickedRows.length > 3 && `等 ${pickedRows.length} 项`}？
          {recordingCleanup && "录音先移入回收站。"}
          {modelCleanup && "清理后，对应的本地 AI 功能需要重新下载模型。"}
          {listingFiles && selected.includes("assetStudio") && "上号素材可以重新安装。"}
        </p>
      )}
      {feedback && (
        <p role="status" className="mt-3 text-sm">
          {feedback}
        </p>
      )}
      <footer className="mt-4 flex flex-wrap justify-end gap-2">
        {confirming ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirming(false)}>
              取消
            </Button>
            <Button disabled={busy} onClick={clean}>
              {busy ? "正在清理…" : "确认清理"}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" disabled={busy} onClick={reload}>
              重新检查
            </Button>
            <Button
              disabled={busy || !pickedRows.length || Boolean(blocked)}
              onClick={() => setConfirming(true)}
            >
              清理所选
            </Button>
          </>
        )}
      </footer>
    </dialog>
  );
}
