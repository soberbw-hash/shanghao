import type { PeerAudioStats } from "./stats";

/** Preserve absolute RTP counters for stall detection, derive quality from the latest interval. */
export function intervalPeerAudioStats(
  current: PeerAudioStats,
  previous?: PeerAudioStats,
): PeerAudioStats {
  const sameOutbound = previous && current.outboundStreamId === previous.outboundStreamId;
  const outbound = {
    outboundPacketsSentDelta:
      sameOutbound &&
      current.outboundPacketsSent !== undefined &&
      previous.outboundPacketsSent !== undefined &&
      current.outboundPacketsSent >= previous.outboundPacketsSent
        ? current.outboundPacketsSent - previous.outboundPacketsSent
        : undefined,
    outboundLossReportIsNew:
      sameOutbound &&
      current.outboundLossReportAtMs !== undefined &&
      previous.outboundLossReportAtMs !== undefined
        ? current.outboundLossReportAtMs !== previous.outboundLossReportAtMs
        : undefined,
  };
  if (
    !previous ||
    current.inboundStreamId !== previous.inboundStreamId ||
    (current.packetsReceived ?? 0) < (previous.packetsReceived ?? 0) ||
    (current.totalSamplesReceived ?? 0) < (previous.totalSamplesReceived ?? 0)
  )
    return { ...current, ...outbound };
  const delta = (key: keyof PeerAudioStats): number | undefined => {
    const now = current[key],
      before = previous[key];
    return typeof now === "number" && typeof before === "number"
      ? Math.max(0, now - before)
      : undefined;
  };
  const received = delta("packetsReceived"),
    lost = delta("packetsLost");
  const samples = delta("totalSamplesReceived"),
    concealed = delta("concealedSamples");
  const emitted = delta("jitterBufferEmittedCount"),
    delay = delta("jitterBufferDelayMs");
  const targetDelay = delta("jitterBufferTargetDelayMs");
  return {
    ...current,
    ...outbound,
    receivedSamplesDelta: samples,
    packetLossPercent:
      received !== undefined && lost !== undefined
        ? received + lost
          ? (lost / (received + lost)) * 100
          : 0
        : current.packetLossPercent,
    concealmentPercent:
      samples !== undefined && concealed !== undefined
        ? samples
          ? Math.min(100, (concealed / samples) * 100)
          : 0
        : current.concealmentPercent,
    averageJitterBufferDelayMs: emitted && delay !== undefined ? delay / emitted : undefined,
    averageJitterBufferTargetDelayMs:
      emitted && targetDelay !== undefined ? targetDelay / emitted : undefined,
  };
}

export interface PeerPlayoutState {
  bad: number;
  good: number;
  stalled: boolean;
}

export const evaluatePeerOutboundQuality = (
  stats: PeerAudioStats,
  previous: PeerPlayoutState | undefined,
  speaking: boolean,
): PeerPlayoutState => {
  // getStats() may return the same remote Receiver Report across many polls.
  // Count fresh loss evidence only. A stalled local sender is independent of those reports.
  if (speaking && stats.outboundLossReportIsNew === false && stats.outboundPacketsSentDelta !== 0)
    return previous ?? { bad: 0, good: 0, stalled: false };
  return evaluatePeerPlayoutQuality(
    {
      concealmentPercent: stats.outboundPacketLossPercent,
      receivedSamplesDelta: stats.outboundPacketsSentDelta === 0 ? 0 : undefined,
    },
    previous,
    {
      speaking,
      muted: !speaking,
      packetsProgressing: stats.outboundPacketsSentDelta !== undefined,
    },
  );
};
/** Active speech can be unusable even while RTP counters keep advancing. */
export function evaluatePeerPlayoutQuality(
  stats: PeerAudioStats,
  previous: PeerPlayoutState | undefined,
  context: { speaking: boolean; muted: boolean; packetsProgressing: boolean },
): PeerPlayoutState {
  if (context.muted || !context.speaking) return { bad: 0, good: 0, stalled: false };
  const damaged =
    context.packetsProgressing &&
    ((stats.concealmentPercent ?? 0) >= 25 ||
      ((stats.packetLossPercent ?? 0) >= 15 && (stats.concealmentPercent ?? 0) >= 8) ||
      (stats.averageJitterBufferDelayMs ?? 0) >= 600 ||
      stats.receivedSamplesDelta === 0);
  const bad = damaged ? (previous?.bad ?? 0) + 1 : 0;
  const good = damaged ? 0 : (previous?.good ?? 0) + 1;
  return { bad, good, stalled: bad >= 4 || (previous?.stalled === true && good < 3) };
}
