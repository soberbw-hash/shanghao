import type { PrivateRoomInfo } from "@private-voice/shared";
import { AppDialog } from "../base/AppDialog";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { PrivateRoomBrowser } from "./PrivateRoomBrowser";

export const RoomSwitchDialog = (props: {
  open: boolean;
  busy: boolean;
  onJoin: (room: PrivateRoomInfo) => Promise<void>;
  onClose: () => void;
  currentRoom?: PrivateRoomInfo;
}) => {
  const { open, busy, onJoin, onClose, currentRoom } = props;
  return (
    <AppDialog
      open={open}
      onDismiss={onClose}
      dismissible={!busy}
      aria-labelledby="room-switch-title"
      className="room-switch-dialog p-6"
    >
      <header className="mb-4 flex items-center justify-between">
        <h2 id="room-switch-title" className="text-balance text-[22px] font-bold">
          选择房间
        </h2>
        <DialogCloseButton onClick={onClose} disabled={busy} label="关闭房间选择" />
      </header>
      <div className="room-switch-content">
        <PrivateRoomBrowser
          busy={busy}
          onJoin={onJoin}
          currentRoom={currentRoom}
          waitForDirectory
        />
      </div>
    </AppDialog>
  );
};
