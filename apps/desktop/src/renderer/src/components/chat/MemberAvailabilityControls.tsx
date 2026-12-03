import { Fragment } from "react";
import { LogOut, Utensils, DoorOpen } from "lucide-react";
import type { SceneReaction } from "@private-voice/shared";
import { PhoneModeButton } from "./PhoneModeButton";
import { availabilityLabels } from "../../features/room/memberAvailability";
import type { AvailabilityChoice } from "../../features/room/memberAvailabilityController";
import { useMemberAvailabilityControls } from "../../features/room/useMemberAvailabilityControls";

const choices = [
  { id: "away", label: "离开", Icon: LogOut },
  { id: "eating", label: "吃饭", Icon: Utensils },
  { id: "restroom", label: "厕所", Icon: DoorOpen },
] as const;

export const MemberAvailabilityControls = ({
  canSend,
  send,
  clearAwayScene,
  displayedChoice,
}: {
  canSend: boolean;
  send: (target: string, emoji: SceneReaction["emoji"]) => Promise<void>;
  clearAwayScene?: () => boolean;
  displayedChoice: AvailabilityChoice | undefined;
}) => {
  const { choose, pendingChoice } = useMemberAvailabilityControls(canSend, send, clearAwayScene);
  return (
    <div
      className="member-availability-controls"
      aria-label="我的状态"
      aria-busy={Boolean(pendingChoice)}
      data-status={displayedChoice ?? "available"}
    >
      {choices.map(({ id, label, Icon }) => (
        <Fragment key={id}>
          <button
            type="button"
            data-ui-sound="handled"
            aria-pressed={displayedChoice === id}
            data-pending={pendingChoice === id || undefined}
            title={
              displayedChoice === id
                ? "再次点击退出状态"
                : `${availabilityLabels[id]} · ${id === "away" ? "关闭麦克风和扬声器" : "关闭麦克风"}`
            }
            onClick={() => choose(id)}
          >
            <Icon aria-hidden="true" />
            {label}
          </button>
          {id === "away" ? (
            <PhoneModeButton
              active={displayedChoice === "phone"}
              pending={pendingChoice === "phone"}
              onToggle={() => choose("phone")}
            />
          ) : null}
        </Fragment>
      ))}
    </div>
  );
};
