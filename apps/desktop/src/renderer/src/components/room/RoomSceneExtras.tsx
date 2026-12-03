import { useId, useRef } from "react";
import { LampDesk } from "lucide-react";
import {
  resolveRoomMood,
  roomMoodPhaseLabels,
  roomMoods,
  type RoomMood,
} from "../../features/weather/roomMood";
import { weatherSceneLabels } from "../../features/weather/weatherTheme";
import type { SetRoomPreview } from "../../hooks/useRoomPreview";

export const RoomMoodPicker = ({
  value,
  onChange,
}: {
  value: RoomMood;
  onChange: SetRoomPreview<RoomMood>;
}) => {
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closePanel = () => {
    if (panel.current?.matches(":popover-open")) {
      panel.current.hidePopover();
    }
  };
  const selectMood = (id: string) => {
    const mood = resolveRoomMood(id);
    onChange(mood.weather ? mood : undefined, closePanel);
  };
  const choosePreset = (id: string) => {
    selectMood(id);
    closePanel();
    trigger.current?.focus();
  };
  const scene = value.weather?.scene ?? "auto";
  const phase = value.weather?.phase ?? "auto";
  return (
    <div className="room-mood-picker">
      <button
        className="room-scene-control room-mood-trigger"
        type="button"
        ref={trigger}
        popoverTarget={panelId}
        title={`房间氛围 · ${value.label}`}
        aria-label="房间氛围"
      >
        <LampDesk size={16} aria-hidden="true" />
      </button>
      <div
        className="room-mood-options"
        id={panelId}
        ref={panel}
        popover="auto"
        aria-label="房间氛围"
      >
        {roomMoods.map((mood) => (
          <button
            key={mood.id}
            type="button"
            aria-pressed={value.id === mood.id}
            onClick={() => choosePreset(mood.id)}
          >
            {mood.label}
          </button>
        ))}
        <div className="room-mood-custom">
          <label>
            天气
            <select
              name="scene"
              value={scene}
              onChange={(event) => selectMood(`${event.currentTarget.value}/${phase}`)}
            >
              <option value="auto">自动</option>
              {Object.entries(weatherSceneLabels).map(([kind, label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            时段
            <select
              name="phase"
              value={phase}
              onChange={(event) => selectMood(`${scene}/${event.currentTarget.value}`)}
            >
              <option value="auto">自动</option>
              {Object.entries(roomMoodPhaseLabels).map(([phase, label]) => (
                <option key={phase} value={phase}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className="room-mood-current" aria-live="polite">
            当前 · {value.label}
          </p>
        </div>
      </div>
    </div>
  );
};
