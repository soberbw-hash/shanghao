import { useId } from "react";
import moonArtwork from "../../assets/scenes/shanghao-room/weather-night.png";
import type { MoonPhase } from "../../features/weather/moonPhase";

export function WeatherMoon({
  phase: { illuminated, waxing },
  transmission,
}: {
  phase: MoonPhase;
  transmission: number;
}) {
  const mask = useId();
  const terminatorRadius = Math.abs(2 * illuminated - 1) * 50;
  const terminatorSweep = illuminated < 0.5 ? 0 : 1;
  const visibility = Math.min(illuminated / 0.02, 1) * (0.55 + 0.45 * transmission);
  return (
    <span className="weather-night-moonlight" style={{ opacity: transmission ? visibility : 0 }}>
      <span className="weather-moon-halo" style={{ opacity: illuminated }} />
      <svg viewBox="0 0 100 100" className="weather-moon-disc">
        <defs>
          <clipPath id={mask}>
            <path
              d={`M 50 0 A 50 50 0 0 1 50 100 A ${terminatorRadius} 50 0 0 ${terminatorSweep} 50 0 Z`}
              transform={waxing ? undefined : "translate(100 0) scale(-1 1)"}
            />
          </clipPath>
        </defs>
        {/* Sample the original 204 px moon at (1378, 135), keeping its crater detail. */}
        <image
          href={moonArtwork}
          x="-675.49"
          y="-66.18"
          width="869.61"
          height="434.8"
          clipPath={`url(#${mask})`}
        />
      </svg>
    </span>
  );
}
