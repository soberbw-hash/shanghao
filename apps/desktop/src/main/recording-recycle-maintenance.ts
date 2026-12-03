import type { RecordingCleanupCandidate, RecordingLibraryItem } from "@private-voice/shared";

export const RECORDING_MAINTENANCE = {
  shortRecordingMs: 300_000,
  activeFileGraceMs: 120_000,
  filesPerCycle: 8,
  firstRunDelayMs: 60_000,
  intervalMs: 15 * 60_000,
} as const;

export const shouldRecycleRecording = (
  probe: RecordingCleanupCandidate | undefined,
  includeShort: boolean,
): boolean =>
  probe?.reason === "silent" ||
  (includeShort &&
    probe?.reason === "too_short" &&
    typeof probe.durationMs === "number" &&
    probe.durationMs > 0 &&
    probe.durationMs <= RECORDING_MAINTENANCE.shortRecordingMs);

/** Rotate a bounded scan so long, protected or unreadable recordings cannot starve older files. */
export function selectRecordingMaintenanceBatch(
  items: RecordingLibraryItem[],
  cursor: number,
  newest?: string,
  now = Date.now(),
) {
  const eligible = items.filter(
    (item) =>
      !item.isFavorite &&
      !item.markers.length &&
      (item.filePath === newest ||
        now - Date.parse(item.modifiedAt) > RECORDING_MAINTENANCE.activeFileGraceMs),
  );
  const first = eligible.find((item) => item.filePath === newest);
  const remaining = eligible.filter((item) => item !== first);
  const start = remaining.length ? cursor % remaining.length : 0;
  const count = Math.min(remaining.length, RECORDING_MAINTENANCE.filesPerCycle - (first ? 1 : 0));
  const batch = Array.from({ length: count }, (_, i) => remaining[(start + i) % remaining.length]!);
  return {
    items: first ? [first, ...batch] : batch,
    cursor: remaining.length ? (start + count) % remaining.length : 0,
  };
}
