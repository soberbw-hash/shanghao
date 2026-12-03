import type { CSSProperties } from "react";
import type { WeatherSceneKind } from "@private-voice/shared";
import "./WeatherRain.css";

const rainProfiles = {
  light_rain: { count: 8, glass: 6, duration: 1.8, length: 4 },
  heavy_rain: { count: 24, glass: 9, duration: 0.82, length: 10 },
  thunderstorm: { count: 17, glass: 7, duration: 0.93, length: 9 },
} as const;
type RainScene = keyof typeof rainProfiles;

export function WeatherRain({ scene }: { scene: WeatherSceneKind }) {
  if (!Object.hasOwn(rainProfiles, scene)) return null;
  const profile = rainProfiles[scene as RainScene];
  return (
    <>
      <div className="weather-rain-layer" data-active="true" aria-hidden="true">
        {Array.from({ length: profile.count }, (_, index) => (
          <span
            key={index}
            style={
              {
                "--rain-x": `${(index * 37 + 13) % 107}%`,
                "--rain-length": `${profile.length + ((index * 7) % 7.5)}%`,
                "--rain-pace": `${profile.duration + ((index * 11) % 13) * 0.025}s`,
                "--rain-delay": `${-((index * 0.281) % 2.35)}s`,
                "--rain-opacity": 0.28 + ((index * 3) % 7) * 0.055,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="weather-rain-glass" aria-hidden="true">
        {Array.from({ length: profile.glass }, (_, index) => (
          <span
            key={index}
            style={
              {
                "--glass-x": `${10 + ((index * 21 + 4) % 81)}%`,
                "--glass-y": `${16 + ((index * 27) % 62)}%`,
                "--glass-size": `${2.8 + ((index * 7) % 4) * 0.6}px`,
                "--glass-delay": `${-index * 1.23}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </>
  );
}
