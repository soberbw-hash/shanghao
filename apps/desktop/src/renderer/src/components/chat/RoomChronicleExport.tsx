import { useId, useRef, useState } from "react";
import { Download } from "lucide-react";
import { getRoomChronicleDate, type ChronicleExportDestination } from "@private-voice/shared";
import { useAppStore } from "../../store/appStore";
import { AppDialog } from "../base/AppDialog";
import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";

export function RoomChronicleExport({
  date,
  enabled,
  exportStories,
}: {
  date?: string;
  enabled: boolean;
  exportStories: (destination: ChronicleExportDestination) => Promise<{ filePath: string }>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [folder, setFolder] = useState<ChronicleExportDestination["folder"]>("documents");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const save = async () => {
    if (pending.current || !enabled || !fileName.trim()) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const { filePath } = await exportStories({ folder, fileName: fileName.trim() });
      setOpen(false);
      useAppStore
        .getState()
        .pushToast({ tone: "success", title: "纪事已导出", description: filePath });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setError(
        message.includes("EEXIST")
          ? "该目录已有同名文件，请改用其他文件名。"
          : message.includes("destination_invalid")
            ? "文件名含有不可用的字符或名称。"
            : "导出失败，请换一个位置或稍后重试。",
      );
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };
  return (
    <>
      <button
        type="button"
        disabled={!enabled}
        aria-label="导出纪事"
        title="导出纪事"
        onClick={() => {
          setFileName(`上号纪事-${date ?? getRoomChronicleDate()}.json`);
          setError("");
          setOpen(true);
        }}
      >
        <Download size={16} aria-hidden="true" />
      </button>
      <AppDialog
        open={open}
        onDismiss={() => setOpen(false)}
        dismissible={!saving}
        aria-labelledby={id}
        className="room-chronicle-export p-6"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2 id={id} className="text-xl font-bold">
              导出房间纪事
            </h2>
            <p className="app-dialog-muted mt-1 text-sm">
              {date ? `${date} · JSON` : "本机保存的纪事 · JSON"}
            </p>
          </div>
          <DialogCloseButton disabled={saving} onClick={() => setOpen(false)} />
        </header>
        <form
          className="mt-5 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <label className="grid gap-1.5 text-sm">
            保存位置
            <select
              className="app-dialog-section rounded-lg border p-2"
              value={folder}
              disabled={saving}
              onChange={(event) => setFolder(event.currentTarget.value as typeof folder)}
            >
              <option value="documents">文档</option>
              <option value="downloads">下载</option>
              <option value="desktop">桌面</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm">
            文件名
            <input
              className="app-dialog-section rounded-lg border p-2"
              value={fileName}
              disabled={saving}
              maxLength={100}
              onChange={(event) => setFileName(event.currentTarget.value)}
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-[var(--dialog-error)]">
              {error}
            </p>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="secondary" disabled={saving} onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button type="submit" disabled={saving || !enabled || !fileName.trim()}>
              {saving ? "正在导出…" : "导出 JSON"}
            </Button>
          </div>
        </form>
      </AppDialog>
    </>
  );
}
