import { useEffect, useRef } from "react";
import type { BuiltInAvatarId } from "@private-voice/shared";
import { DialogCloseButton } from "../base/DialogCloseButton";
import { CharacterPicker } from "../profile/AvatarPicker";

export const RoomCharacterDialog = ({
  value,
  occupiedAvatarIds,
  capybaraSupported,
  onChange,
  onClose,
}: {
  value: BuiltInAvatarId;
  occupiedAvatarIds: BuiltInAvatarId[];
  capybaraSupported: boolean;
  onChange: (avatarId: BuiltInAvatarId) => void;
  onClose: () => void;
}) => {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="room-character-dialog-title"
      onCancel={onClose}
      className="room-dialog-motion island-panel m-auto w-[calc(100%-32px)] max-w-[540px] rounded-3xl px-5 pb-8 pt-5 text-[#263b56] backdrop:bg-slate-900/20"
    >
      <header className="flex items-center justify-between">
        <h2 id="room-character-dialog-title" className="text-lg font-semibold">
          选择角色
        </h2>
        <DialogCloseButton label="关闭角色选择" onClick={onClose} />
      </header>
      <CharacterPicker
        value={value}
        occupiedAvatarIds={occupiedAvatarIds}
        capybaraSupported={capybaraSupported}
        onChange={onChange}
      />
      {!capybaraSupported ? (
        <p className="mt-5 text-center text-xs text-[#526b85]">房间服务更新后可选水豚</p>
      ) : null}
    </dialog>
  );
};
