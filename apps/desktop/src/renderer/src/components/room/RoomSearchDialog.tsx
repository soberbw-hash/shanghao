import type { ReactNode } from "react";
import { AppDialog } from "../base/AppDialog";
import { DialogCloseButton } from "../base/DialogCloseButton";

export const RoomSearchDialog = ({
  children,
  open,
  busy,
  onClose,
}: {
  children: ReactNode;
  open: boolean;
  busy: boolean;
  onClose: () => void;
}) => {
  return (
    <AppDialog
      open={open}
      onDismiss={onClose}
      dismissible={!busy}
      aria-labelledby="private-room-search-title"
      className="room-search-dialog overflow-y-auto p-6"
    >
      <header className="mb-5 flex items-center justify-between gap-3">
        <h2 id="private-room-search-title" className="text-balance text-xl font-semibold">
          查找房间
        </h2>
        <DialogCloseButton onClick={onClose} disabled={busy} label="关闭房间查找" />
      </header>
      {children}
    </AppDialog>
  );
};
