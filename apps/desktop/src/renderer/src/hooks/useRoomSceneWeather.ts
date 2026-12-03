import { useCallback, useMemo, useState } from "react";
import type { WeatherDayPhase, WeatherSceneKind } from "@private-voice/shared";
import { calculateMoonPhase, moonlightTransmission } from "../features/weather/moonPhase";
import { useWeatherStore } from "../features/weather/weatherStore";
import {
  resolveWeatherVisualTheme,
  type WeatherVisualTheme,
} from "../features/weather/weatherTheme";
import { roomFestivalPreviewInstant } from "../features/voice-scene/roomFestivals";
import { useSettingsStore } from "../store/settingsStore";
import { useMoonPhase } from "./useMoonPhase";
import { useRoomFestivalPreview } from "./useRoomFestival";
import { useVisibleInterval } from "./useVisualVisibility";

function localRoomAmbient(): "morning" | "day" | "evening" | "night" {
  const hour = new Date().getHours();
  if (hour >= 22 || hour < 6) return "night";
  if (hour >= 18) return "evening";
  return hour < 10 ? "morning" : "day";
}

export function useRoomSceneWeather(
  moodWeather: { scene?: WeatherSceneKind; phase?: WeatherDayPhase } | undefined,
  hasWeatherWindow: boolean,
) {
  const enabled = useSettingsStore((state) => state.settings?.isDynamicWeatherEnabled);
  const snapshot = useWeatherStore((state) => state.snapshot);
  const [ambient, setAmbient] = useState(localRoomAmbient);
  useVisibleInterval(() => setAmbient(localRoomAmbient()), 60_000);

  const preview = useRoomFestivalPreview()?.preview;
  const phaseFallback = ambient === "morning" ? "dawn" : ambient === "evening" ? "dusk" : ambient;
  const localScene = snapshot?.scene ?? "partly_cloudy";
  const localPhase = snapshot?.phase ?? phaseFallback;
  const previewOverride = moodWeather
    ? { scene: moodWeather.scene ?? localScene, phase: moodWeather.phase ?? localPhase }
    : undefined;
  const scene = previewOverride?.scene ?? localScene;
  const phase = previewOverride?.phase ?? localPhase;
  const isEnabled = Boolean(previewOverride) || enabled !== false;
  const followsLocalWeather = enabled !== false && !(moodWeather?.scene && moodWeather.phase);
  const requestedTheme = useMemo(
    () => resolveWeatherVisualTheme(isEnabled ? { scene, phase } : undefined),
    [isEnabled, phase, scene],
  );
  const [appliedWeather, setAppliedWeather] = useState(requestedTheme);
  const theme = hasWeatherWindow ? appliedWeather : requestedTheme;
  const onReveal = useCallback((revealed: WeatherVisualTheme) => {
    setAppliedWeather(revealed);
  }, []);
  const currentMoonPhase = useMoonPhase();
  const moonPhase = preview
    ? calculateMoonPhase(roomFestivalPreviewInstant(preview.date))
    : currentMoonPhase;
  return {
    ambient,
    weatherRoomClass: isEnabled
      ? `weather-room-${theme.roomTone} weather-room-phase-${theme.phase}`
      : "weather-room-default",
    moonlight:
      hasWeatherWindow && isEnabled ? moonPhase.illuminated * moonlightTransmission(theme) : 0,
    windowProps: {
      isEnabled,
      previewOverride,
      followsLocalWeather,
      requestedTheme,
      theme,
      moonPhase,
      onReveal,
    },
  };
}
