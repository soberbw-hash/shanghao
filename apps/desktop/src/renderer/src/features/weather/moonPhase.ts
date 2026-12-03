import type { WeatherVisualTheme } from "./weatherTheme";

const J2000 = Date.UTC(2000, 0, 1, 12);
const DAY_MS = 86_400_000;
const DEG = Math.PI / 180;
const sin = (degrees: number) => Math.sin(degrees * DEG);

export type MoonPhase = { illuminated: number; waxing: boolean };

export function calculateMoonPhase(now = Date.now()): MoonPhase {
  const days = (now - J2000) / DAY_MS;
  const sunMean = 280.466 + 0.98564736 * days;
  const sunAnomaly = 357.529 + 0.98560028 * days;
  const moonMean = 218.316 + 13.17639648 * days;
  const moonAnomaly = 134.963 + 13.06499295 * days;
  const elongation = moonMean - sunMean;

  // The leading longitude terms suffice for a geocentric, visual moon phase.
  // https://www.stjarnhimlen.se/comp/ppcomp.html
  const sun = sunMean + 1.915 * sin(sunAnomaly) + 0.02 * sin(2 * sunAnomaly);
  const moon =
    moonMean +
    6.289 * sin(moonAnomaly) +
    1.274 * sin(2 * elongation - moonAnomaly) +
    0.658 * sin(2 * elongation) +
    0.214 * sin(2 * moonAnomaly) -
    0.186 * sin(sunAnomaly);
  const phaseAngle = (((moon - sun) % 360) + 360) % 360;
  return { illuminated: (1 - Math.cos(phaseAngle * DEG)) / 2, waxing: phaseAngle < 180 };
}

export function moonlightTransmission({ phase, scene }: WeatherVisualTheme): number {
  if (phase !== "night") return 0;
  if (scene === "clear") return 1;
  return scene === "partly_cloudy" ? 0.58 : 0;
}
