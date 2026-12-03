import { Settings2 } from "lucide-react";
import type { PrivateRoomInfo } from "@private-voice/shared";
import { Button } from "../base/Button";
import { PrivateRoomIcon } from "../room/PrivateRoomIcon";
import { roomIconStyle } from "../room/roomIconColors";
export function AccountRoomRow({
  room,
  loading,
  onManage,
}: {
  room: PrivateRoomInfo;
  loading: boolean;
  onManage: () => void;
}) {
  return (
    <div className="account-room-row">
      <span className="account-room-icon" style={roomIconStyle(room.iconColor)}>
        <PrivateRoomIcon icon={room.icon} className="size-full" />
      </span>
      <div className="account-room-copy">
        <strong title={room.name}>{room.name}</strong>
        <span>
          频道 {room.channelCode} · {room.onlineCount}/{room.capacity} 在线
        </span>
      </div>
      <Button
        variant="ghost"
        className="account-room-action"
        disabled={loading}
        aria-label={`管理房间：${room.name}`}
        onClick={onManage}
      >
        <Settings2 className="size-3.5" aria-hidden="true" />
        <span>管理</span>
      </Button>
    </div>
  );
}
