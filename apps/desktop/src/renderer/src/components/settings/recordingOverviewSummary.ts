import type { VoiceMemoryRecord } from "@private-voice/shared";
export function recordingOverviewSummary(record: VoiceMemoryRecord, complete: boolean): string {
  const organization = record.organization;
  return complete || record.organizedAt
    ? organization?.finalResult?.description?.trim() ||
        record.summary
          .map(({ text }) => text.trim())
          .filter(Boolean)
          .slice(0, 3)
          .join(" ")
    : "";
}
