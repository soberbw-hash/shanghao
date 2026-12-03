export const ASSISTANT_DICTATION = {
  shortSpeechMs: 3_000,
  shortPauseMs: 650,
  longPauseMs: 1_050,
  initialSilenceMs: 9_000,
  maximumCaptureMs: 25_000,
  warmLocalBudgetMs: 2_500,
  cloudBudgetMs: 12_000,
  timeoutMs: 45_000,
} as const;
