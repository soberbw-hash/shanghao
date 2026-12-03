import { useState } from "react";
import { calculateMoonPhase } from "../features/weather/moonPhase";
import { useVisibleInterval } from "./useVisualVisibility";

export function useMoonPhase() {
  const [phase, setPhase] = useState(calculateMoonPhase);
  useVisibleInterval(() => setPhase(calculateMoonPhase()), 15 * 60_000);
  return phase;
}
