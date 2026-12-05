import {
  accountAvatarPresetForIdentity,
  isAccountAvatarPresetId,
  type ChatMessage,
} from "@private-voice/shared";
import { useRoomStore } from "../../store/roomStore";
import { useAccountStore } from "../../store/accountStore";
import { useSettingsStore } from "../../store/settingsStore";
import { accountAvatarPresetSource } from "../../features/account/accountAvatarPresets";
import { AccountAvatar } from "../account/AccountAvatar";
import { AssistantBotAvatar } from "../room/AssistantBotAvatar";
import { isGameAssistantMessage } from "../../features/chat/gameAssistantMessage";

export type OpenChatAvatar = (source: string, name: string, origin: HTMLButtonElement) => void;

export const ChatAccountAvatar = ({
  message,
  onPreview,
}: {
  message: ChatMessage;
  onPreview: OpenChatAvatar;
}) => {
  // A primitive selector ignores speaking/latency updates and follows account-photo changes.
  const currentAvatar = useRoomStore((state) => {
    const member = state.room.members.find(
      (member) => member.id === message.peerId || (message.isLocal === true && member.isLocal),
    );
    return (
      member?.avatarUrl ||
      accountAvatarPresetSource(member?.accountAvatarPresetId) ||
      member?.avatarDataUrl
    );
  });
  const memberIdentity = useRoomStore(
    (state) =>
      state.room.members.find(
        (member) => member.id === message.peerId || (message.isLocal === true && member.isLocal),
      )?.userId,
  );
  const localPortrait = useAccountStore((state) =>
    message.isLocal ? state.snapshot.profile?.avatarUrl : undefined,
  );
  const localIdentity = useAccountStore((state) =>
    message.isLocal ? state.snapshot.profile?.userId : undefined,
  );
  const localPresetId = useAccountStore((state) =>
    message.isLocal ? state.snapshot.profile?.accountAvatarPresetId : undefined,
  );
  const localSettingPresetId = useSettingsStore((state) =>
    message.isLocal ? state.settings?.accountAvatarPresetId : undefined,
  );
  const fallbackIdentity = localIdentity || memberIdentity || message.senderProfileId;
  const fallbackSrc = fallbackIdentity?.startsWith("guest:")
    ? undefined
    : accountAvatarPresetSource(
        fallbackIdentity ? accountAvatarPresetForIdentity(fallbackIdentity) : undefined,
      );
  if (isGameAssistantMessage(message))
    return (
      <span
        role="img"
        aria-label="游戏助手"
        className="chat-message-avatar mt-0.5 h-7 w-7 shrink-0 rounded-[10px]"
      >
        <AssistantBotAvatar mood="idle" size={28} />
      </span>
    );
  const source =
    localPortrait ||
    currentAvatar ||
    accountAvatarPresetSource(
      localPresetId ||
        (isAccountAvatarPresetId(localSettingPresetId) ? localSettingPresetId : undefined),
    ) ||
    message.avatarUrl ||
    accountAvatarPresetSource(message.accountAvatarPresetId) ||
    message.avatarDataUrl ||
    fallbackSrc;
  const avatarClass = "chat-message-avatar mt-0.5 h-7 w-7 shrink-0 rounded-[10px]";
  if (!source) return <AccountAvatar name={message.nickname} className={avatarClass} />;
  return (
    <button
      type="button"
      className={`${avatarClass} cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d8ee6]`}
      aria-haspopup="dialog"
      aria-label={`查看 ${message.nickname} 的头像`}
      onClick={(event) => {
        const image = event.currentTarget.querySelector("img");
        if (image) onPreview(image.currentSrc || image.src, message.nickname, event.currentTarget);
      }}
    >
      <AccountAvatar
        name={message.nickname}
        src={source}
        fallbackSrc={fallbackSrc}
        className="size-full rounded-[inherit]"
      />
    </button>
  );
};
