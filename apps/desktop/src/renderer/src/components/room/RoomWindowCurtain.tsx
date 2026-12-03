import { ceilingCurtain, drawnCurtain } from "../../features/visual-runtime/roomEnvironmentAssets";

export function RoomWindowCurtain({ closed, onToggle }: { closed: boolean; onToggle: () => void }) {
  const label = closed ? "拉开窗帘" : "拉上窗帘";
  return (
    <div className="room-curtain-track">
      <button
        type="button"
        className="room-curtain-control room-curtain-fabric"
        aria-label={label}
        aria-pressed={closed}
        onClick={onToggle}
      >
        <img className="scene-ceiling-curtain" src={ceilingCurtain} alt="" draggable={false} />
        <img className="room-curtain-drawn" src={drawnCurtain} alt="" draggable={false} />
      </button>
    </div>
  );
}
