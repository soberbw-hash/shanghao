import { FolderOpen } from "lucide-react";

import { Button } from "../base/Button";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { AppDialog } from "../base/AppDialog";

export const RecordingStopDialog = ({
  isOpen,
  isWorking,
  leaving = false,
  isChoosingDirectory,
  saveDirectory,
  onChangeDirectory,
  onContinue,
  onDiscard,
  onSave,
}: {
  isOpen: boolean;
  isWorking: boolean;
  leaving?: boolean;
  isChoosingDirectory: boolean;
  saveDirectory: string;
  onChangeDirectory: () => void;
  onContinue: () => void;
  onDiscard: () => void;
  onSave: () => void;
}) => {
  return (
    <AppDialog
      open={isOpen}
      onDismiss={onContinue}
      dismissible={!isWorking}
      dismissOnBackdrop={false}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="recording-stop-title"
      aria-describedby="recording-save-location"
      className="p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id="recording-stop-title" className="text-balance text-[22px] font-bold">
          {leaving ? "退出房间前，要保存录音吗？" : "确认要保存录音吗？"}
        </h2>
        <DialogCloseButton label="继续录音并关闭" disabled={isWorking} onClick={onContinue} />
      </div>
      {leaving && <p className="app-dialog-muted mt-2 text-sm">确认退出后会立即断开语音。</p>}
      <div className="app-dialog-section mt-5 flex items-center gap-3 rounded-[14px] border px-3.5 py-3">
        <FolderOpen className="app-dialog-accent size-4 shrink-0" aria-hidden="true" />
        <span id="recording-save-location" className="min-w-0 flex-1">
          <small className="app-dialog-muted block text-xs font-semibold">保存位置</small>
          <strong className="block truncate text-xs font-semibold" title={saveDirectory}>
            {saveDirectory}
          </strong>
        </span>
        <Button
          variant="secondary"
          className="h-8 shrink-0 px-3 text-xs"
          disabled={isWorking || isChoosingDirectory}
          onClick={onChangeDirectory}
        >
          {isChoosingDirectory ? "选择中…" : "更改"}
        </Button>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" disabled={isWorking} onClick={onDiscard}>
          {leaving ? "退出不保存" : "不保存"}
        </Button>
        <Button variant="secondary" disabled={isWorking} onClick={onContinue}>
          {leaving ? "留在房间" : "继续录音"}
        </Button>
        <Button disabled={isWorking} onClick={onSave}>
          {isWorking ? "正在保存…" : leaving ? "退出并保存" : "保存"}
        </Button>
      </div>
    </AppDialog>
  );
};
