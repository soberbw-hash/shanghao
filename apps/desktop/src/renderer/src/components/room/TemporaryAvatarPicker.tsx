import type { AccountAvatarPresetId } from "@private-voice/shared";
import { ACCOUNT_AVATAR_PRESETS } from "../../features/account/accountAvatarPresets";

export function TemporaryAvatarPicker({
  value,
  disabled,
  onChange,
}: {
  value: AccountAvatarPresetId;
  disabled: boolean;
  onChange: (id: AccountAvatarPresetId) => void;
}) {
  return (
    <div className="temporary-avatar-picker" role="group" aria-label="临时头像">
      {ACCOUNT_AVATAR_PRESETS.map((avatar) => (
        <button
          type="button"
          key={avatar.id}
          disabled={disabled}
          aria-label={`选择${avatar.name}`}
          aria-pressed={value === avatar.id}
          className="temporary-avatar-option"
          onClick={() => onChange(avatar.id)}
        >
          <img src={avatar.source} alt="" width={36} height={36} draggable={false} />
        </button>
      ))}
    </div>
  );
}
