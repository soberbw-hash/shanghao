import { ArrowLeftRight, UsersRound, Wifi } from "lucide-react";

import { RoomConnectionState } from "@private-voice/shared";

import { useAppStore } from "../../store/appStore";
import { summarizeConnectionHealth } from "../../features/network/networkDiagnostics";
import { useRoomStore } from "../../store/roomStore";
import { Button } from "../base/Button";
import { AnimatedControlIcon } from "../icons/AnimatedControlIcon";
import { PrivateRoomIcon } from "../room/PrivateRoomIcon";
import { TemporaryRoomControls } from "../room/TemporaryRoomControls";
import { ToolboxButton } from "../toolbox/ToolboxButton";
import {
  clearGlassPointerHighlight,
  refreshGlassPointerHighlightBounds,
  updateGlassPointerHighlight,
} from "../../features/motion/glassPointerHighlight";

const statusCopy = (state: RoomConnectionState) => {
  if (state === RoomConnectionState.Reconnecting) return "正在恢复连接...";
  if (state === RoomConnectionState.Degraded) return "语音已切换备用通道";
  if (state === RoomConnectionState.Failed || state === RoomConnectionState.Disconnected)
    return "连接断开";
  if (
    state === RoomConnectionState.Joining ||
    state === RoomConnectionState.Handshaking ||
    state === RoomConnectionState.WaitingSnapshot
  )
    return "进入中...";
  if (state === RoomConnectionState.WaitingPeer) return "";
  if (state === RoomConnectionState.Connected) return "";
  return "开黑频道";
};

const statusTone = (state: RoomConnectionState) => {
  if (state === RoomConnectionState.Connected || state === RoomConnectionState.WaitingPeer) {
    return "online";
  }
  if (
    state === RoomConnectionState.Reconnecting ||
    state === RoomConnectionState.Degraded ||
    state === RoomConnectionState.Joining ||
    state === RoomConnectionState.Handshaking ||
    state === RoomConnectionState.WaitingSnapshot
  ) {
    return "pending";
  }
  if (state === RoomConnectionState.Failed || state === RoomConnectionState.Disconnected) {
    return "offline";
  }
  return "neutral";
};

export const TopStatusBar = ({
  isSwitchingChannel,
  isRecording,
  recordingMarkerPulse,
  onChooseRoom,
  onKnock,
  onInvite,
}: {
  isSwitchingChannel?: boolean;
  isRecording?: boolean;
  recordingMarkerPulse?: number;
  onChooseRoom: () => void;
  onKnock?: () => void;
  onInvite?: () => void;
}) => {
  const navigate = useAppStore((state) => state.navigate);
  const setSettingsReturnTo = useAppStore((state) => state.setSettingsReturnTo);
  const room = useRoomStore((state) => state.room);
  const connectionHealth = useRoomStore((state) => state.connectionHealth);
  const openSettings = () => {
    setSettingsReturnTo("room");
    navigate("settings");
  };
  const connectionQuality = summarizeConnectionHealth(connectionHealth);
  const connectionStatus = statusCopy(room.connectionState);

  return (
    <header
      className="room-topbar flex min-h-14 items-center gap-3 px-4 py-2.5"
      data-testid="channel-status-bar"
      onPointerEnter={(event) => refreshGlassPointerHighlightBounds(event.currentTarget)}
      onPointerMove={(event) =>
        updateGlassPointerHighlight(event.currentTarget, event.clientX, event.clientY)
      }
      onPointerLeave={(event) => clearGlassPointerHighlight(event.currentTarget)}
    >
      <span className="room-glass-light" aria-hidden="true" />
      <div className="topbar-channel min-w-0 flex-1">
        <div className="topbar-channel-title flex items-center gap-2.5">
          <h1
            className="topbar-room-name text-[15px] font-[700] text-[#1a2332]"
            title={room.roomName}
          >
            {room.privateRoom && (
              <PrivateRoomIcon
                icon={room.privateRoom.icon}
                color={room.privateRoom.iconColor}
                className="topbar-room-icon size-4 shrink-0"
              />
            )}
            <span className="truncate">{room.roomName}</span>
          </h1>
          <span
            className={`channel-status-dot ${statusTone(room.connectionState)}`}
            aria-label={statusCopy(room.connectionState) || "频道已连接"}
          />
          <span
            className="topbar-room-count h-7 rounded-full border border-[#cddced] bg-white/55 px-2"
            title="在线人数，最多 5 人"
            aria-label="房间在线人数"
          >
            <UsersRound className="size-3.5" aria-hidden="true" />
            <span>
              {
                room.members.filter(
                  (member) => !member.isEmptySlot && member.presenceState === "online",
                ).length
              }
              /5
            </span>
          </span>
          {room.temporaryRoom ? (
            <TemporaryRoomControls />
          ) : (
            <Button
              variant="ghost"
              className="topbar-action topbar-room-switch !h-7 !w-7 !rounded-[9px] !border !p-0"
              title="切换房间"
              aria-label="切换房间"
              disabled={isSwitchingChannel}
              onClick={onChooseRoom}
            >
              <ArrowLeftRight className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          {isRecording ? (
            <div className="room-recording-live" role="status" aria-label="正在录音">
              <i aria-hidden="true" />
              <span>录音中</span>
              {recordingMarkerPulse ? (
                <i
                  key={recordingMarkerPulse}
                  className="room-recording-marker-pulse"
                  aria-hidden="true"
                />
              ) : null}
            </div>
          ) : null}
        </div>
        {connectionStatus && (
          <div
            className="topbar-channel-copy mt-0.5 truncate text-[11px] text-[#8494a7]"
            role="status"
          >
            {connectionStatus}
          </div>
        )}
      </div>
      <div className="topbar-controls">
        {room.members.some((member) => member.applicationAudioName) && (
          <span
            className="topbar-application-audio"
            role="status"
            title={room.members
              .filter((member) => member.applicationAudioName)
              .map((member) => `${member.nickname} · ${member.applicationAudioName}`)
              .join("、")}
          >
            正在放歌
          </span>
        )}
        <div className="topbar-metrics" aria-label="频道状态">
          <div
            className={`connection-quality-capsule topbar-metric ${connectionQuality.level}`}
            title={connectionQuality.detail}
            aria-label={`网络质量${connectionQuality.label}，${connectionQuality.detail}`}
          >
            <Wifi className="h-3 w-3" />
            {connectionQuality.label}
          </div>
        </div>
        <div className="topbar-actions topbar-room-actions" aria-label="房间互动">
          <Button
            variant="ghost"
            data-icon-motion="knock"
            className="topbar-action whitespace-nowrap"
            onClick={onKnock}
          >
            <AnimatedControlIcon name="bell" className="h-3.5 w-3.5" />
            <span>敲一下</span>
          </Button>
          <Button
            variant="ghost"
            data-icon-motion="invite"
            className="topbar-action whitespace-nowrap"
            onClick={onInvite}
          >
            <AnimatedControlIcon name="invite" className="h-3.5 w-3.5" />
            <span>邀请</span>
          </Button>
        </div>
        <div className="topbar-actions topbar-utility-actions" aria-label="房间工具">
          <ToolboxButton className="topbar-action" />
          <Button
            variant="ghost"
            data-icon-motion="settings"
            className="topbar-action whitespace-nowrap"
            onClick={openSettings}
          >
            <AnimatedControlIcon name="settings" className="h-3.5 w-3.5" />
            <span>设置</span>
          </Button>
        </div>
      </div>
    </header>
  );
};
