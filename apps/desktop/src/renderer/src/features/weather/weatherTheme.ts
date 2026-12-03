import type {
  LocalWeatherSnapshot,
  WeatherDayPhase,
  WeatherSceneKind,
} from "@private-voice/shared";

export type WeatherRoomTone = "bright" | "neutral" | "cool" | "storm" | "snow" | "night";
export type WeatherSunlight = "morning" | "noon" | "sunset";

export interface WeatherVisualTheme {
  scene: WeatherSceneKind;
  phase: WeatherDayPhase;
  roomTone: WeatherRoomTone;
  sunlight?: WeatherSunlight;
  label: string;
  hasClouds: boolean;
  hasRain: boolean;
  hasSnow: boolean;
  hasFog: boolean;
  hasLightning: boolean;
}

export const weatherSceneLabels: Record<WeatherSceneKind, string> = {
  clear: "晴朗",
  partly_cloudy: "多云",
  overcast: "阴天",
  light_rain: "小雨",
  heavy_rain: "大雨",
  thunderstorm: "雷雨",
  snow: "下雪",
  fog: "雾",
};

export const resolveWeatherVisualTheme = (
  snapshot?: Pick<LocalWeatherSnapshot, "scene" | "phase" | "localTime">,
): WeatherVisualTheme => {
  // A friendly blue-sky scene is visible before the first network weather snapshot arrives.
  const scene = snapshot?.scene ?? "partly_cloudy";
  const phase = snapshot?.phase ?? "day";
  const isNight = phase === "night";
  const localHour = Number(snapshot?.localTime?.match(/(?:^|T)(\d{2}):\d{2}/)?.[1]);
  const sunlight =
    isNight || (scene !== "clear" && scene !== "partly_cloudy")
      ? undefined
      : phase === "dusk"
        ? "sunset"
        : phase === "dawn" || localHour < 10
          ? "morning"
          : "noon";
  const roomTone: WeatherRoomTone = isNight
    ? "night"
    : scene === "clear"
      ? "bright"
      : scene === "partly_cloudy"
        ? "neutral"
        : scene === "snow"
          ? "snow"
          : scene === "heavy_rain" || scene === "thunderstorm"
            ? "storm"
            : "cool";
  return {
    scene,
    phase,
    roomTone,
    sunlight,
    label: phase === "night" && scene === "clear" ? "晴朗夜晚" : weatherSceneLabels[scene],
    hasClouds: ["partly_cloudy", "overcast", "light_rain", "heavy_rain", "thunderstorm"].includes(
      scene,
    ),
    hasRain: ["light_rain", "heavy_rain", "thunderstorm"].includes(scene),
    hasSnow: scene === "snow",
    hasFog: scene === "fog",
    hasLightning: scene === "thunderstorm",
  };
};
