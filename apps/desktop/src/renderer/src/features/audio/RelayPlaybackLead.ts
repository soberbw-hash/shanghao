const MINIMUM_LEAD_MS = 60;
const MAXIMUM_LEAD_MS = 125;
const INITIAL_LEAD_MS = 80;
const MAX_CADENCE_PACKET_MS = 65;
const MAX_CADENCE_GAP_MS = 170;

/** Learn from arrival variation within speech. A pause is not network jitter. */
export class RelayPlaybackLead {
  private previousArrivalMs?: number;
  private previousDurationMs = 0;
  private variationMs = 0;
  private leadMs = INITIAL_LEAD_MS;

  observe(arrivalMs: number, durationMs: number, queueEmpty: boolean): number {
    // The start of a phrase can carry a buffered pre-roll packet. Its audio
    // duration does not predict the arrival time of the following live packet.
    if (
      this.previousArrivalMs !== undefined &&
      this.previousDurationMs <= MAX_CADENCE_PACKET_MS &&
      durationMs <= MAX_CADENCE_PACKET_MS
    ) {
      const intervalMs = arrivalMs - this.previousArrivalMs;
      if (intervalMs >= 0 && intervalMs < MAX_CADENCE_GAP_MS) {
        const errorMs = Math.min(70, Math.abs(intervalMs - this.previousDurationMs));
        this.variationMs += (errorMs - this.variationMs) / 8;
        if (queueEmpty && intervalMs > this.previousDurationMs + 12)
          this.leadMs = Math.min(MAXIMUM_LEAD_MS, this.leadMs + 15);
      }
    }
    this.previousArrivalMs = arrivalMs;
    this.previousDurationMs = durationMs;

    const wantedMs = Math.min(MAXIMUM_LEAD_MS, MINIMUM_LEAD_MS + this.variationMs * 3);
    this.leadMs = Math.max(wantedMs, this.leadMs - 0.5);
    return this.leadMs / 1_000;
  }
}
