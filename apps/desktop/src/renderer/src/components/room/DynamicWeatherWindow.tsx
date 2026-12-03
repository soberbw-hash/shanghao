import { useCallback, useEffect, useMemo, type CSSProperties } from "react";

import { cn } from "@private-voice/ui";
import type { WeatherDayPhase, WeatherSceneKind } from "@private-voice/shared";

import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { useRoomFestival } from "../../hooks/useRoomFestival";
import { useVisibleInterval, useVisualVisibility } from "../../hooks/useVisualVisibility";
import { moonlightTransmission, type MoonPhase } from "../../features/weather/moonPhase";
import { resolveWeatherLandscape } from "../../features/weather/weatherLandscape";
import type { WeatherVisualTheme } from "../../features/weather/weatherTheme";
import { roomFestivalNames } from "../../features/voice-scene/roomFestivals";
import { resolveFestivalLandscape } from "../../features/voice-scene/roomFestivalScenes";
import { useWeatherStore } from "../../features/weather/weatherStore";
import { useSettingsStore } from "../../store/settingsStore";
import windowAsset from "../../assets/scenes/shanghao-room/window-frame-v2.png";
import { WeatherLandscape } from "./WeatherLandscape";
import { WeatherMoon } from "./WeatherMoon";
import { WeatherRain } from "./WeatherRain";
import { RoomFestivalDecor, RoomFestivalSky } from "./RoomFestivalDecor";

const REFRESH_INTERVAL_MS = 25 * 60 * 1_000;

export const DynamicWeatherWindow = ({
  isEnabled,
  previewOverride,
  followsLocalWeather = previewOverride === undefined,
  requestedTheme,
  theme,
  moonPhase,
  showFestivalDecor = true,
  onReveal,
}: {
  isEnabled: boolean;
  previewOverride?: { scene: WeatherSceneKind; phase: WeatherDayPhase };
  followsLocalWeather?: boolean;
  requestedTheme: WeatherVisualTheme;
  theme: WeatherVisualTheme;
  moonPhase: MoonPhase;
  showFestivalDecor?: boolean;
  onReveal: (theme: WeatherVisualTheme) => void;
}) => {
  const locationMode = useSettingsStore((state) => state.settings?.weatherLocationMode ?? "auto");
  const manualCity = useSettingsStore((state) => state.settings?.weatherManualCity ?? "");
  const useSystemLocation = useSettingsStore(
    (state) => state.settings?.isSystemWeatherLocationEnabled === true,
  );
  const snapshot = useWeatherStore((state) => state.snapshot);
  const preview = previewOverride;
  const refresh = useWeatherStore((state) => state.refresh);
  const clear = useWeatherStore((state) => state.clear);
  const isPageVisible = useVisualVisibility();
  const reduceMotion = usePrefersReducedMotion();
  const request = useMemo(
    () => ({ locationMode, manualCity, useSystemLocation }),
    [locationMode, manualCity, useSystemLocation],
  );

  useEffect(() => {
    if (!isEnabled) {
      clear();
      return;
    }
    if (!followsLocalWeather) return;
    void refresh(request).catch(() => undefined);
  }, [clear, followsLocalWeather, isEnabled, refresh, request]);

  useVisibleInterval(() => {
    if (isEnabled && followsLocalWeather)
      void refresh({ ...request, forceRefresh: true }).catch(() => undefined);
  }, REFRESH_INTERVAL_MS);

  const visualSnapshot = preview
    ? {
        ...preview,
        fetchedAt: snapshot?.fetchedAt ?? "",
        expiresAt: snapshot?.expiresAt ?? "",
        source: snapshot?.source ?? "fallback",
      }
    : snapshot;
  const isMotionPaused = reduceMotion || !isPageVisible;
  const twilight = theme.phase === "dawn" || theme.phase === "dusk";
  const reveal = useCallback(() => onReveal(requestedTheme), [onReveal, requestedTheme]);
  const snowflakes = 11;
  const transmission = isEnabled ? moonlightTransmission(theme) : 0;
  const roomFestival = useRoomFestival();
  const festival = showFestivalDecor ? roomFestival : undefined;
  const landscape = festival
    ? resolveFestivalLandscape(festival, requestedTheme)
    : resolveWeatherLandscape(requestedTheme);
  const temperatureLabel =
    !preview && typeof visualSnapshot?.temperatureC === "number"
      ? `${Math.round(visualSnapshot.temperatureC)}°C`
      : undefined;
  const cityLabel = preview
    ? undefined
    : visualSnapshot?.city?.trim() || (locationMode === "manual" ? manualCity.trim() : undefined);
  const sceneLabel = festival ? `${roomFestivalNames[festival]} · ${theme.label}` : theme.label;
  const weatherTooltip =
    festival || cityLabel
      ? [cityLabel, sceneLabel, temperatureLabel].filter(Boolean).join(" · ")
      : undefined;

  return (
    <div
      className={cn(
        "dynamic-weather-window",
        `weather-scene-${theme.scene}`,
        `weather-phase-${theme.phase}`,
        isMotionPaused && "is-motion-paused",
      )}
      role="img"
      aria-label={`窗外 · ${sceneLabel}${cityLabel ? `，${cityLabel}` : ""}`}
      data-weather-source={snapshot?.source ?? "fallback"}
    >
      <img
        className="weather-window-art"
        src={windowAsset}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <img
        className="weather-window-art weather-window-vine"
        src={windowAsset}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <div className="weather-window-view">
        <WeatherLandscape {...landscape} paused={isMotionPaused} onReveal={reveal} />
        {isEnabled ? <span className="weather-sky-breath" aria-hidden="true" /> : null}
        <div className="weather-night-details" aria-hidden="true">
          {festival !== "mid-autumn" && (
            <WeatherMoon phase={moonPhase} transmission={transmission} />
          )}
          {transmission > 0 ? (
            <>
              {Array.from({ length: 7 }, (_, index) => (
                <span className="weather-night-star" key={index} />
              ))}
              <span className="weather-night-city-glimmer" />
            </>
          ) : null}
        </div>
        {festival ? (
          <RoomFestivalSky festival={festival} theme={theme} moonTransmission={transmission} />
        ) : null}
        {isEnabled ? <span className="weather-atmosphere-glow" aria-hidden="true" /> : null}
        {isEnabled && !twilight && (theme.hasClouds || theme.scene === "clear") ? (
          <div className="weather-cloud-layer" aria-hidden="true">
            <span className="weather-cloud weather-cloud-one" />
            <span className="weather-cloud weather-cloud-two" />
            <span className="weather-cloud weather-cloud-three" />
          </div>
        ) : null}
        {isEnabled ? (
          <div className="weather-near-foliage" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        ) : null}
        {isEnabled && theme.hasRain ? <WeatherRain scene={theme.scene} /> : null}
        {isEnabled && theme.hasSnow ? (
          <div className="weather-snow-layer" aria-hidden="true">
            {Array.from({ length: snowflakes }, (_, index) => (
              <span key={index} style={{ "--weather-index": index } as CSSProperties} />
            ))}
          </div>
        ) : null}
        {isEnabled && theme.hasFog ? (
          <div className="weather-fog-layer" aria-hidden="true" />
        ) : null}
        {isEnabled && theme.hasLightning ? (
          <div className="weather-lightning" aria-hidden="true" />
        ) : null}
      </div>
      {showFestivalDecor ? <RoomFestivalDecor location="window" /> : null}
      {weatherTooltip ? (
        <span className="scene-ambient-tooltip weather-window-tooltip" aria-hidden="true">
          {weatherTooltip}
        </span>
      ) : null}
    </div>
  );
};
