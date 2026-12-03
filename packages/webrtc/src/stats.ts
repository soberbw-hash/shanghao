export interface PeerAudioStats {
  inboundStreamId?: string;
  receivedSamplesDelta?: number;
  outboundStreamId?: string;
  outboundPacketsSent?: number;
  outboundPacketsSentDelta?: number;
  outboundPacketLossPercent?: number;
  outboundLossReportAtMs?: number;
  outboundLossReportIsNew?: boolean;
  jitterMs?: number;
  packetsLost?: number;
  packetsReceived?: number;
  bytesReceived?: number;
  totalSamplesReceived?: number;
  concealedSamples?: number;
  concealmentEvents?: number;
  silentConcealedSamples?: number;
  concealmentPercent?: number;
  jitterBufferDelayMs?: number;
  jitterBufferTargetDelayMs?: number;
  jitterBufferEmittedCount?: number;
  averageJitterBufferDelayMs?: number;
  averageJitterBufferTargetDelayMs?: number;
  packetsDiscarded?: number;
  fecPacketsReceived?: number;
  fecPacketsDiscarded?: number;
  lastPacketReceivedTimestampMs?: number;
  packetLossPercent?: number;
  roundTripTimeMs?: number;
  availableOutgoingBitrateBps?: number;
  audioLevel?: number;
  localCandidateType?: RTCIceCandidateType;
  remoteCandidateType?: RTCIceCandidateType;
  connectionType?: "p2p" | "relay" | "unknown";
  inboundAudioFlow?: InboundAudioFlowStatus;
}

export type InboundAudioFlowStatus = "warming" | "flowing" | "muted" | "stalled";

export interface InboundAudioProgress {
  bytesReceived?: number;
  packetsReceived?: number;
  stagnantSamples: number;
}

export interface InboundAudioFlowEvaluation {
  reason?: "playout_degraded" | "outbound_degraded";
  status: InboundAudioFlowStatus;
  progressed: boolean;
  next: InboundAudioProgress;
}

interface InboundAudioFlowContext {
  nowMs: number;
  connectedAtMs: number;
  isRemoteMuted: boolean;
  isRemoteSpeaking?: boolean;
  gracePeriodMs?: number;
  stalledSampleLimit?: number;
}

export const evaluateInboundAudioFlow = (
  stats: Pick<PeerAudioStats, "bytesReceived" | "packetsReceived">,
  previous: InboundAudioProgress | undefined,
  context: InboundAudioFlowContext,
): InboundAudioFlowEvaluation => {
  const nextCounters = {
    bytesReceived: stats.bytesReceived,
    packetsReceived: stats.packetsReceived,
  };
  if (!previous) {
    const hasReceivedAudio =
      Math.max(0, stats.bytesReceived ?? 0) > 0 || Math.max(0, stats.packetsReceived ?? 0) > 0;
    return {
      status: context.isRemoteMuted ? "muted" : hasReceivedAudio ? "flowing" : "warming",
      progressed: !context.isRemoteMuted && hasReceivedAudio,
      next: { ...nextCounters, stagnantSamples: 0 },
    };
  }

  const hasByteCounter =
    typeof stats.bytesReceived === "number" && typeof previous.bytesReceived === "number";
  const hasPacketCounter =
    typeof stats.packetsReceived === "number" && typeof previous.packetsReceived === "number";
  const counterReset =
    (hasByteCounter && stats.bytesReceived! < previous.bytesReceived!) ||
    (hasPacketCounter && stats.packetsReceived! < previous.packetsReceived!);
  const progressed =
    (hasByteCounter && stats.bytesReceived! > previous.bytesReceived!) ||
    (hasPacketCounter && stats.packetsReceived! > previous.packetsReceived!);

  if (context.isRemoteMuted) {
    return {
      status: "muted",
      progressed,
      next: { ...nextCounters, stagnantSamples: 0 },
    };
  }
  if (progressed) {
    return {
      status: "flowing",
      progressed: true,
      next: { ...nextCounters, stagnantSamples: 0 },
    };
  }

  const hasReceivedAudio =
    Math.max(0, stats.bytesReceived ?? previous.bytesReceived ?? 0) > 0 ||
    Math.max(0, stats.packetsReceived ?? previous.packetsReceived ?? 0) > 0;
  if (context.isRemoteSpeaking === false && hasReceivedAudio) {
    // Opus DTX legitimately stops RTP counters while a connected peer is quiet.
    // Keep a previously verified path healthy and only test for a stall while the
    // remote presence state says that voice should currently be arriving.
    return {
      status: "flowing",
      progressed: false,
      next: { ...nextCounters, stagnantSamples: 0 },
    };
  }

  const gracePeriodMs = context.gracePeriodMs ?? 4_000;
  if (
    counterReset ||
    (!hasByteCounter && !hasPacketCounter) ||
    context.nowMs - context.connectedAtMs < gracePeriodMs
  ) {
    return {
      status: "warming",
      progressed: false,
      next: { ...nextCounters, stagnantSamples: 0 },
    };
  }

  const stagnantSamples = previous.stagnantSamples + 1;
  return {
    status: stagnantSamples >= (context.stalledSampleLimit ?? 3) ? "stalled" : "warming",
    progressed: false,
    next: { ...nextCounters, stagnantSamples },
  };
};

interface CandidatePairStats extends RTCStats {
  state?: string;
  selected?: boolean;
  nominated?: boolean;
  currentRoundTripTime?: number;
  localCandidateId?: string;
  remoteCandidateId?: string;
  availableOutgoingBitrate?: number;
}

interface CandidateStats extends RTCStats {
  candidateType?: RTCIceCandidateType;
}

export const collectPeerAudioStats = async (
  peerConnection: RTCPeerConnection,
): Promise<PeerAudioStats> => {
  const stats = await peerConnection.getStats();
  const snapshot: PeerAudioStats = {};
  let preferredCandidatePair: CandidatePairStats | undefined;
  let fallbackCandidatePair: CandidatePairStats | undefined;
  let audioTransportId: string | undefined;
  const selectedPairs = new Map<string, string>();
  let outboundId: string | undefined;
  const remoteAudio: Array<Record<string, unknown>> = [];

  stats.forEach((report) => {
    if (
      report.type === "outbound-rtp" &&
      (report.kind === "audio" || report.mediaType === "audio") &&
      report.isRemote !== true
    ) {
      outboundId = report.id;
      snapshot.outboundStreamId = outboundId;
      snapshot.outboundPacketsSent =
        typeof report.packetsSent === "number" ? report.packetsSent : undefined;
    }
    if (
      report.type === "remote-inbound-rtp" &&
      (report.kind === "audio" || report.mediaType === "audio")
    )
      remoteAudio.push(report);
    if (report.type === "transport" && typeof report.selectedCandidatePairId === "string")
      selectedPairs.set(report.id, report.selectedCandidatePairId);
    if (report.type === "candidate-pair" && report.state === "succeeded") {
      const candidatePair = report as CandidatePairStats;
      fallbackCandidatePair ??= candidatePair;
      if (candidatePair.selected === true || candidatePair.nominated === true) {
        preferredCandidatePair = candidatePair;
      }
    }

    if (report.type === "inbound-rtp" && report.kind === "audio") {
      snapshot.inboundStreamId = report.id;
      audioTransportId = typeof report.transportId === "string" ? report.transportId : undefined;
      snapshot.jitterMs =
        typeof report.jitter === "number" ? Math.round(report.jitter * 1000) : undefined;
      snapshot.packetsLost =
        typeof report.packetsLost === "number" ? report.packetsLost : undefined;
      snapshot.packetsReceived =
        typeof report.packetsReceived === "number" ? report.packetsReceived : undefined;
      snapshot.bytesReceived =
        typeof report.bytesReceived === "number" ? report.bytesReceived : undefined;
      snapshot.totalSamplesReceived =
        typeof report.totalSamplesReceived === "number" ? report.totalSamplesReceived : undefined;
      snapshot.concealedSamples =
        typeof report.concealedSamples === "number" ? report.concealedSamples : undefined;
      snapshot.concealmentEvents =
        typeof report.concealmentEvents === "number" ? report.concealmentEvents : undefined;
      snapshot.silentConcealedSamples =
        typeof report.silentConcealedSamples === "number"
          ? report.silentConcealedSamples
          : undefined;
      snapshot.jitterBufferDelayMs =
        typeof report.jitterBufferDelay === "number"
          ? Math.round(report.jitterBufferDelay * 1_000)
          : undefined;
      snapshot.jitterBufferTargetDelayMs =
        typeof report.jitterBufferTargetDelay === "number"
          ? Math.round(report.jitterBufferTargetDelay * 1_000)
          : undefined;
      snapshot.jitterBufferEmittedCount =
        typeof report.jitterBufferEmittedCount === "number"
          ? report.jitterBufferEmittedCount
          : undefined;
      snapshot.packetsDiscarded =
        typeof report.packetsDiscarded === "number" ? report.packetsDiscarded : undefined;
      snapshot.fecPacketsReceived =
        typeof report.fecPacketsReceived === "number" ? report.fecPacketsReceived : undefined;
      snapshot.fecPacketsDiscarded =
        typeof report.fecPacketsDiscarded === "number" ? report.fecPacketsDiscarded : undefined;
      snapshot.lastPacketReceivedTimestampMs =
        typeof report.lastPacketReceivedTimestamp === "number"
          ? report.lastPacketReceivedTimestamp
          : undefined;
    }

    if (report.type === "track" && report.kind === "audio") {
      snapshot.audioLevel =
        typeof report.audioLevel === "number" ? Math.round(report.audioLevel * 100) : undefined;
    }
  });

  const remote =
    remoteAudio.find((entry) => entry.localId === outboundId) ??
    (!outboundId ? remoteAudio[0] : undefined);
  if (remote && typeof remote.fractionLost === "number") {
    snapshot.outboundPacketLossPercent = Math.max(0, Math.min(100, remote.fractionLost * 100));
    snapshot.outboundLossReportAtMs =
      typeof remote.timestamp === "number" && Number.isFinite(remote.timestamp)
        ? remote.timestamp
        : undefined;
  }

  const selectedId = audioTransportId
    ? selectedPairs.get(audioTransportId)
    : selectedPairs.values().next().value;
  const selected = selectedId
    ? (stats.get(selectedId) as CandidatePairStats | undefined)
    : undefined;
  const candidatePair =
    selected?.state === "succeeded" ? selected : (preferredCandidatePair ?? fallbackCandidatePair);
  snapshot.roundTripTimeMs =
    candidatePair && typeof candidatePair.currentRoundTripTime === "number"
      ? Math.round(candidatePair.currentRoundTripTime * 1000)
      : undefined;
  snapshot.availableOutgoingBitrateBps =
    candidatePair && typeof candidatePair.availableOutgoingBitrate === "number"
      ? Math.max(0, Math.round(candidatePair.availableOutgoingBitrate))
      : undefined;

  const packetTotal = (snapshot.packetsReceived ?? 0) + Math.max(0, snapshot.packetsLost ?? 0);
  snapshot.packetLossPercent =
    packetTotal > 0
      ? Math.round((Math.max(0, snapshot.packetsLost ?? 0) / packetTotal) * 1_000) / 10
      : 0;
  snapshot.concealmentPercent =
    (snapshot.totalSamplesReceived ?? 0) > 0
      ? Math.round(
          (Math.max(0, snapshot.concealedSamples ?? 0) /
            Math.max(1, snapshot.totalSamplesReceived ?? 0)) *
            1_000,
        ) / 10
      : 0;
  const jitterBufferEmittedCount = snapshot.jitterBufferEmittedCount ?? 0;
  snapshot.averageJitterBufferDelayMs =
    jitterBufferEmittedCount > 0
      ? Math.round((snapshot.jitterBufferDelayMs ?? 0) / jitterBufferEmittedCount)
      : undefined;
  snapshot.averageJitterBufferTargetDelayMs =
    jitterBufferEmittedCount > 0
      ? Math.round((snapshot.jitterBufferTargetDelayMs ?? 0) / jitterBufferEmittedCount)
      : undefined;

  const localCandidate = candidatePair?.localCandidateId
    ? (stats.get(candidatePair.localCandidateId) as CandidateStats | undefined)
    : undefined;
  const remoteCandidate = candidatePair?.remoteCandidateId
    ? (stats.get(candidatePair.remoteCandidateId) as CandidateStats | undefined)
    : undefined;
  snapshot.localCandidateType = localCandidate?.candidateType;
  snapshot.remoteCandidateType = remoteCandidate?.candidateType;
  snapshot.connectionType =
    localCandidate?.candidateType === "relay" || remoteCandidate?.candidateType === "relay"
      ? "relay"
      : localCandidate || remoteCandidate
        ? "p2p"
        : "unknown";

  return snapshot;
};
