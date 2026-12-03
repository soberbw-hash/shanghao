import type { WeatherSceneKind } from "@private-voice/shared";
import clearDay from "../../assets/scenes/shanghao-room/weather-day.png";
import morning from "../../assets/scenes/shanghao-room/weather-morning.webp";
import dusk from "../../assets/scenes/shanghao-room/weather-dusk.webp";
import partlyCloudy from "../../assets/scenes/shanghao-room/weather-partly-cloudy.webp";
import overcast from "../../assets/scenes/shanghao-room/weather-overcast.webp";
import fog from "../../assets/scenes/shanghao-room/weather-fog.webp";
import lightRainDay from "../../assets/scenes/shanghao-room/weather-light-rain-day.webp";
import lightRainNight from "../../assets/scenes/shanghao-room/weather-light-rain-night.webp";
import heavyRainDay from "../../assets/scenes/shanghao-room/weather-heavy-rain-day.webp";
import heavyRainNight from "../../assets/scenes/shanghao-room/weather-heavy-rain.webp";
import stormDay from "../../assets/scenes/shanghao-room/weather-thunderstorm-day.webp";
import stormNight from "../../assets/scenes/shanghao-room/weather-thunderstorm.webp";
import snow from "../../assets/scenes/shanghao-room/weather-snow.png";
import snowNight from "../../assets/scenes/shanghao-room/weather-snow-night.webp";
import clearNight from "../../assets/scenes/shanghao-room/weather-night-sky.webp";
import type { WeatherVisualTheme } from "./weatherTheme";

type Landscape = { src: string; filter?: string };

const scenes: Record<Exclude<WeatherSceneKind, "clear">, { day: string; night: Landscape }> = {
  partly_cloudy: {
    day: partlyCloudy,
    night: { src: partlyCloudy, filter: "brightness(0.52) saturate(0.82) hue-rotate(17deg)" },
  },
  overcast: {
    day: overcast,
    night: { src: overcast, filter: "brightness(0.58) saturate(0.78) hue-rotate(14deg)" },
  },
  fog: {
    day: fog,
    night: { src: fog, filter: "brightness(0.62) saturate(0.72) hue-rotate(16deg)" },
  },
  light_rain: { day: lightRainDay, night: { src: lightRainNight } },
  heavy_rain: { day: heavyRainDay, night: { src: heavyRainNight } },
  thunderstorm: { day: stormDay, night: { src: stormNight } },
  snow: { day: snow, night: { src: snowNight } },
};

export function resolveWeatherLandscape({ scene, phase, sunlight }: WeatherVisualTheme): Landscape {
  if (scene === "clear") {
    if (phase === "night") return { src: clearNight };
    if (sunlight === "morning") return { src: morning };
    return phase === "dusk" ? { src: dusk } : { src: clearDay };
  }
  const landscape = scenes[scene];
  if (phase === "night") return landscape.night;
  return {
    src: landscape.day,
    filter:
      phase === "dawn"
        ? "brightness(0.94) sepia(0.10) saturate(0.94)"
        : phase === "dusk"
          ? "brightness(0.84) sepia(0.12) hue-rotate(8deg)"
          : undefined,
  };
}
