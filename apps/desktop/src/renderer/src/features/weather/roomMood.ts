import type { WeatherDayPhase, WeatherSceneKind } from "@private-voice/shared";
import { weatherSceneLabels } from "./weatherTheme";

export interface RoomMood {
  id: string;
  label: string;
  weather?: { scene?: WeatherSceneKind; phase?: WeatherDayPhase };
}

export const roomMoods: readonly RoomMood[] = [
  { id: "auto", label: "跟随当地天气" },
  { id: "morning", label: "窗边晨光", weather: { scene: "clear", phase: "dawn" } },
  { id: "afternoon", label: "晴天午后", weather: { scene: "clear", phase: "day" } },
  { id: "dusk", label: "黄昏", weather: { scene: "clear", phase: "dusk" } },
  { id: "rain", label: "雨夜开黑", weather: { scene: "light_rain", phase: "night" } },
  { id: "lamplight", label: "深夜暖灯", weather: { scene: "clear", phase: "night" } },
];

export const roomMoodPhaseLabels: Record<WeatherDayPhase, string> = {
  dawn: "清晨",
  day: "白天",
  dusk: "黄昏",
  night: "夜晚",
};

export function resolveRoomMood(id: string | null): RoomMood {
  const preset = roomMoods.find((mood) => mood.id === id);
  if (preset) return preset;
  const [scene, phase, extra] = (id ?? "").split("/");
  if (
    extra === undefined &&
    scene !== undefined &&
    phase !== undefined &&
    (scene === "auto" || Object.hasOwn(weatherSceneLabels, scene)) &&
    (phase === "auto" || Object.hasOwn(roomMoodPhaseLabels, phase)) &&
    (scene !== "auto" || phase !== "auto")
  ) {
    const sceneChoice = scene === "auto" ? undefined : (scene as WeatherSceneKind);
    const phaseChoice = phase === "auto" ? undefined : (phase as WeatherDayPhase);
    return {
      id: `${scene}/${phase}`,
      label: `${sceneChoice ? weatherSceneLabels[sceneChoice] : "自动天气"} · ${phaseChoice ? roomMoodPhaseLabels[phaseChoice] : "自动时段"}`,
      weather: { scene: sceneChoice, phase: phaseChoice },
    };
  }
  return roomMoods[0]!;
}
