import type { RoomFestival } from "./roomFestivals";
import type { WeatherVisualTheme } from "../weather/weatherTheme";
import grassland from "../../assets/scenes/shanghao-room/festivals/naadam-window.webp";

import springDay from "../../assets/scenes/shanghao-room/festivals/festival-spring-day.webp";
import springNight from "../../assets/scenes/shanghao-room/festivals/festival-spring-night.webp";
import summerDay from "../../assets/scenes/shanghao-room/festivals/festival-summer-day.webp";
import summerNight from "../../assets/scenes/shanghao-room/festivals/festival-summer-night.webp";
import autumnDay from "../../assets/scenes/shanghao-room/festivals/festival-autumn-day.webp";
import autumnNight from "../../assets/scenes/shanghao-room/festivals/festival-autumn-night.webp";
import winterDay from "../../assets/scenes/shanghao-room/festivals/festival-winter-day.webp";
import winterNight from "../../assets/scenes/shanghao-room/festivals/festival-winter-night.webp";
import newYearDay from "../../assets/scenes/shanghao-room/festivals/festival-new-year-day.webp";
import springFestivalDay from "../../assets/scenes/shanghao-room/festivals/festival-spring-festival-day.webp";
import springFestivalNight from "../../assets/scenes/shanghao-room/festivals/festival-spring-festival-night.webp";
import nationalNight from "../../assets/scenes/shanghao-room/festivals/festival-national-night.webp";
import midAutumnNight from "../../assets/scenes/shanghao-room/festivals/festival-midautumn-night.webp";
import lanternDay from "../../assets/scenes/shanghao-room/festivals/festival-lantern-day.webp";
import lanternNight from "../../assets/scenes/shanghao-room/festivals/festival-lantern-night.webp";
import halloweenDay from "../../assets/scenes/shanghao-room/festivals/festival-halloween-day.webp";
import halloweenNight from "../../assets/scenes/shanghao-room/festivals/festival-halloween-night.webp";
import waterFestivalDay from "../../assets/scenes/shanghao-room/festivals/festival-water-splashing-day.webp";
import christmasNight from "../../assets/scenes/shanghao-room/festivals/festival-christmas-night.webp";

const skies = {
  spring: [springDay, springNight],
  summer: [summerDay, summerNight],
  autumn: [autumnDay, autumnNight],
  winter: [winterDay, winterNight],
} as const;

type Scene = readonly [
  landscape: keyof typeof skies,
  accent: string,
  position: "window" | "door" | "cabinet" | "left" | "plant" | "wall" | "desk" | "right-floor",
  detail: "lanterns" | "petals" | "glints" | "leaves" | "snow" | "none",
];

export const festivalScenes: Record<RoomFestival, Scene> = {
  "new-year": ["winter", "#ffd585", "left", "none"],
  laba: ["winter", "#ffc997", "cabinet", "snow"],
  "little-new-year": ["winter", "#ffc08c", "plant", "none"],
  "spring-festival": ["winter", "#ff9b70", "wall", "none"],
  lantern: ["spring", "#f7bb72", "cabinet", "none"],
  "tree-planting": ["spring", "#cbecae", "left", "glints"],
  qingming: ["spring", "#b9ead5", "window", "none"],
  labor: ["spring", "#ffe0a1", "door", "glints"],
  youth: ["spring", "#ffd192", "left", "petals"],
  children: ["summer", "#ffdea6", "left", "glints"],
  "dragon-head": ["spring", "#c3eacf", "window", "petals"],
  "dragon-boat": ["summer", "#d1edbb", "window", "none"],
  qixi: ["summer", "#ffc5e3", "window", "glints"],
  zhongyuan: ["summer", "#ffc391", "left", "lanterns"],
  teachers: ["autumn", "#ffdbac", "cabinet", "leaves"],
  "mid-autumn": ["autumn", "#ffe1a3", "desk", "none"],
  national: ["autumn", "#ffb978", "cabinet", "none"],
  "winter-solstice": ["winter", "#ffd4b0", "desk", "snow"],
  "spring-start": ["spring", "#ffc9d7", "window", "petals"],
  "summer-solstice": ["summer", "#fff0b3", "desk", "glints"],
  "autumn-start": ["autumn", "#ffd490", "cabinet", "leaves"],
  "major-snow": ["winter", "#cce8ff", "window", "snow"],
  "eid-adha": ["summer", "#f7d394", "cabinet", "glints"],
  "eid-fitr": ["spring", "#f4db9b", "cabinet", "glints"],
  harvest: ["autumn", "#ffd484", "left", "leaves"],
  easter: ["spring", "#f8d1ed", "left", "petals"],
  halloween: ["autumn", "#ffb35b", "door", "glints"],
  thanksgiving: ["autumn", "#f9c895", "left", "leaves"],
  christmas: ["winter", "#ffe3a8", "left", "snow"],
  "water-splashing": ["spring", "#b8f1ff", "window", "none"],
  "torch-festival": ["summer", "#ffab71", "window", "none"],
  sanyuesan: ["spring", "#ffd299", "window", "petals"],
  shonton: ["summer", "#d5eabc", "desk", "none"],
  naadam: ["summer", "#daecb2", "window", "none"],
  "miao-new-year": ["autumn", "#ffd5a3", "window", "none"],
};

const festivalSkies: Partial<Record<RoomFestival, { day?: string; night?: string }>> = {
  "new-year": { day: newYearDay },
  "spring-festival": { day: springFestivalDay, night: springFestivalNight },
  national: { night: nationalNight },
  "mid-autumn": { night: midAutumnNight },
  lantern: { day: lanternDay, night: lanternNight },
  halloween: { day: halloweenDay, night: halloweenNight },
  christmas: { night: christmasNight },
  "water-splashing": { day: waterFestivalDay, night: waterFestivalDay },
};

const weatherTints: Partial<Record<WeatherVisualTheme["scene"], string>> = {
  partly_cloudy: "saturate(0.93)",
  overcast: "saturate(0.64) brightness(0.89)",
  light_rain: "saturate(0.72) brightness(0.90)",
  heavy_rain: "saturate(0.60) brightness(0.77)",
  thunderstorm: "saturate(0.53) brightness(0.69)",
  snow: "saturate(0.71) contrast(0.87) brightness(1.04)",
  fog: "saturate(0.60) contrast(0.76)",
};

export function resolveFestivalLandscape(festival: RoomFestival, theme: WeatherVisualTheme) {
  const night = theme.phase === "night";
  const dedicated = festivalSkies[festival]?.[night ? "night" : "day"];
  const src =
    festival === "naadam"
      ? grassland
      : (dedicated ?? skies[festivalScenes[festival][0]][night ? 1 : 0]);
  const light =
    (festival === "naadam" || festival === "water-splashing") && night
      ? "brightness(0.51) saturate(0.71) hue-rotate(13deg)"
      : theme.phase === "dusk"
        ? "brightness(0.80) sepia(0.16) hue-rotate(-12deg)"
        : theme.phase === "dawn" || theme.sunlight === "morning"
          ? "brightness(0.95) sepia(0.17)"
          : undefined;
  return { src, filter: [light, weatherTints[theme.scene]].filter(Boolean).join(" ") || undefined };
}
