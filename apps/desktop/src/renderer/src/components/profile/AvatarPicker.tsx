import type { BuiltInAvatarId } from "@private-voice/shared";

import { avatarOptions } from "../../utils/profile";

export const CharacterPicker = ({
  value,
  onChange,
  occupiedAvatarIds = [],
  capybaraSupported = true,
}: {
  value: BuiltInAvatarId;
  onChange: (avatarId: BuiltInAvatarId) => void;
  occupiedAvatarIds?: BuiltInAvatarId[];
  capybaraSupported?: boolean;
}) => (
  <div className="flex flex-col items-center gap-6">
    <div className="relative">
      <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(77,163,255,0.12)_0%,transparent_70%)] scale-150" />
      <img
        src={avatarOptions.find((a) => a.id === value)?.src}
        alt=""
        className="relative h-[156px] w-[156px] object-contain"
        draggable={false}
      />
    </div>
    <div className="grid w-full grid-cols-3 gap-2 min-[520px]:grid-cols-6">
      {avatarOptions.map((avatar) => {
        const isSelected = avatar.id === value;
        const isOccupied = occupiedAvatarIds.includes(avatar.id);
        const needsUpdate = avatar.id === "capybara" && !capybaraSupported;
        const unavailable = isOccupied || needsUpdate;
        return (
          <button
            key={avatar.id}
            type="button"
            className={`relative flex min-w-0 flex-col items-center gap-1 rounded-[14px] border px-1 py-2 text-xs font-semibold text-[#375470] transition-[opacity,background-color] duration-150 ${
              unavailable
                ? "cursor-not-allowed border-transparent bg-white/35 opacity-60"
                : isSelected
                  ? "border-[#92bbdf] bg-[#EAF4FF]"
                  : "border-transparent hover:border-[#c2d7ed] hover:bg-white/60"
            }`}
            disabled={unavailable}
            aria-pressed={isSelected}
            aria-label={`选择${avatar.label}`}
            title={needsUpdate ? "房间服务更新后可选" : isOccupied ? "已被朋友选择" : avatar.label}
            onClick={() => onChange(avatar.id)}
          >
            <img
              src={avatar.src}
              alt=""
              className={`h-12 w-12 object-contain ${unavailable ? "saturate-[0.72]" : ""}`}
              draggable={false}
            />
            <span>{avatar.label}</span>
            {isOccupied ? (
              <>
                <span
                  className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#18b66a] shadow-[0_1px_4px_rgba(24,182,106,0.34)]"
                  aria-hidden="true"
                />
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  </div>
);

export const AvatarPicker = CharacterPicker;
