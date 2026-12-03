import { Phone } from "lucide-react";
import { desktopApi } from "../../utils/desktopApi";

/** Mouse interaction is always a toggle; keyboard trigger preferences stay independent. */
export const PhoneModeButton = ({
  active,
  pending,
  onToggle,
}: {
  active: boolean;
  pending?: boolean;
  onToggle: () => void;
}) => {
  return (
    <button
      type="button"
      data-ui-sound="handled"
      disabled={!desktopApi?.phoneMode}
      aria-pressed={active}
      data-pending={pending || undefined}
      title={active ? "结束电话 · 恢复之前状态" : "电话模式 · 点击开启，再点关闭"}
      onClick={onToggle}
    >
      <Phone aria-hidden="true" />
      电话
    </button>
  );
};
