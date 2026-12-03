import { useEffect, useRef, useState } from "react";
import type { WeatherSunlight, WeatherVisualTheme } from "../../features/weather/weatherTheme";
import { RoomWindowCurtain } from "./RoomWindowCurtain";
import { RoomFestivalDecor } from "./RoomFestivalDecor";
import {
  roomShell,
  rabbitLamp,
  cornerPlant,
} from "../../features/visual-runtime/roomEnvironmentAssets";
import "./RoomEnvironment.css";

const sunlightPresets: WeatherSunlight[] = ["morning", "noon", "sunset"];

export function RoomEnvironment({
  weather,
  moonlight,
  paused,
}: {
  weather: WeatherVisualTheme;
  moonlight: number;
  paused: boolean;
}) {
  const [lampChoice, setLampChoice] = useState<boolean>();
  const [curtainClosed, setCurtainClosed] = useState(false);
  const plantArt = useRef<HTMLImageElement>(null);
  const lampArt = useRef<HTMLImageElement>(null);
  const plantMotion = useRef<Animation | undefined>(undefined);
  const lampMotion = useRef<Animation | undefined>(undefined);
  const dark = weather.phase === "night";
  const profile = dark
    ? weather.hasRain
      ? "rain-night"
      : "night"
    : weather.hasSnow
      ? "snow-day"
      : weather.hasRain
        ? "rain-day"
        : weather.hasFog || weather.scene === "overcast"
          ? "overcast"
          : weather.sunlight === "sunset"
            ? "twilight"
            : weather.sunlight === "morning"
              ? "morning"
              : "day";
  const lit = lampChoice ?? (dark || weather.phase === "dusk");

  useEffect(() => {
    if (paused) {
      plantMotion.current?.cancel();
      lampMotion.current?.cancel();
    }
    return () => {
      plantMotion.current?.cancel();
      lampMotion.current?.cancel();
    };
  }, [paused]);

  return (
    <div
      className="room-environment"
      data-weather={weather.scene}
      data-light={profile}
      data-sunlight={weather.sunlight}
      data-soft-sunlight={weather.scene === "partly_cloudy" || undefined}
      data-curtain={curtainClosed ? "closed" : "open"}
      data-lamp={lit ? "on" : "off"}
    >
      <img
        className="scene-extended-environment"
        src={roomShell}
        alt=""
        draggable={false}
        aria-hidden="true"
      />
      <div className="room-environment-diffuse" data-layer="base" aria-hidden="true" />
      <div className="room-environment-diffuse" data-layer="morning" aria-hidden="true" />
      <div className="room-environment-diffuse" data-layer="twilight" aria-hidden="true" />
      <div className="room-environment-diffuse" data-layer="night" aria-hidden="true" />
      <div className="room-environment-window-light" data-source="sun" aria-hidden="true" />
      <div className="room-environment-window-light" data-source="dusk" aria-hidden="true" />
      <div className="room-environment-window-light" data-source="sky" aria-hidden="true" />
      <div className="room-environment-window-light" data-source="overcast" aria-hidden="true" />
      <div className="room-environment-window-light" data-source="rain" aria-hidden="true" />
      <div className="room-environment-window-light" data-source="snow" aria-hidden="true" />
      {sunlightPresets.map((preset) => (
        <div
          className="room-floor-sunlight"
          data-sun-preset={preset}
          key={preset}
          aria-hidden="true"
        />
      ))}
      <div className="room-floor-night-glow" aria-hidden="true" />
      <div
        className="room-floor-moonlight"
        style={{ opacity: curtainClosed ? 0 : moonlight * 0.9 }}
        aria-hidden="true"
      />
      <div className="room-lamp-floor-light" aria-hidden="true" />
      <div className="room-lamp-wall-light" aria-hidden="true" />
      <RoomFestivalDecor location="room" />
      <button
        type="button"
        className="room-plant"
        aria-label="轻拨绿植"
        title="轻拨绿植"
        onClick={() => {
          if (paused) return;
          plantMotion.current?.cancel();
          plantMotion.current = plantArt.current?.animate(
            [
              { rotate: "0deg" },
              { rotate: "4deg", offset: 0.24 },
              { rotate: "-2deg", offset: 0.57 },
              { rotate: "0deg" },
            ],
            { duration: 1120, easing: "ease-in-out" },
          );
        }}
      >
        <span className="room-prop-contact" aria-hidden="true" />
        <img className="room-plant-pot" src={cornerPlant} alt="" draggable={false} />
        <img
          className="room-plant-leaves"
          ref={plantArt}
          src={cornerPlant}
          alt=""
          draggable={false}
        />
      </button>

      <button
        type="button"
        className="room-rabbit-lamp"
        aria-label="兔子灯"
        aria-pressed={lit}
        title={lit ? "关掉兔子灯" : "点亮兔子灯"}
        onClick={() => {
          setLampChoice(!lit);
          if (paused) return;
          lampMotion.current?.cancel();
          lampMotion.current = lampArt.current?.animate(
            [
              { translate: "0 0" },
              { translate: "0 -4px", rotate: "-4deg", offset: 0.35 },
              { translate: "0 0", rotate: "0deg" },
            ],
            { duration: 410, easing: "ease-out" },
          );
        }}
      >
        <span className="room-prop-contact" aria-hidden="true" />
        <img ref={lampArt} src={rabbitLamp} alt="" draggable={false} />
      </button>

      <RoomWindowCurtain
        closed={curtainClosed}
        onToggle={() => setCurtainClosed((closed) => !closed)}
      />
    </div>
  );
}
