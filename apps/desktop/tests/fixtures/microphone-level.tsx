import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { RecordingEncoderState, RecordingState, type AppSettings } from "@private-voice/shared";
import { RoomDock } from "../../src/renderer/src/components/room/RoomDock";
import { MuteButton } from "../../src/renderer/src/components/audio/MuteButton";
import { PhoneMicDialog } from "../../src/renderer/src/components/audio/PhoneMicDialog";
import { createProcessedMicrophoneStream } from "../../src/renderer/src/features/audio/microphoneProcessor";
import {
  PHONE_MIC_DEVICE_ID,
  phoneMicSource,
} from "../../src/renderer/src/features/audio/phoneMicSource";
import { useAudioStore } from "../../src/renderer/src/store/audioStore";
import { useRoomStore } from "../../src/renderer/src/store/roomStore";
import "../../src/renderer/src/styles/index.css";
const noop = () => {};
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
phoneMicSource.getState = () => ({
  status: "pairing",
  mode: "web",
  phase: "waitingForPhone",
  pairingUrl: "https://example.invalid/phone-mic-fixture",
  metrics: { quality: "等待连接" },
});

Object.assign(window, {
  async verifyLiveVoiceEnhancement() {
    const context = new AudioContext({ sampleRate: 48000 });
    const oscillator = context.createOscillator();
    const source = context.createMediaStreamDestination();
    const sourceGain = context.createGain();
    sourceGain.gain.value = 0.13;
    oscillator.frequency.value = 440;
    oscillator.connect(sourceGain).connect(source);
    oscillator.start();
    const processed = await createProcessedMicrophoneStream(source.stream, {
      micEqualizerGains: [0, 0, 0, 0, 0],
      lowCutFrequency: "75",
      isNoiseSuppressionEnabled: false,
      isVoiceEnhancementEnabled: false,
    });
    try {
      const track = processed.stream.getAudioTracks()[0]!;
      const monitor = context.createAnalyser();
      const silence = context.createGain();
      silence.gain.value = 0;
      context.createMediaStreamSource(processed.stream).connect(monitor).connect(silence);
      silence.connect(context.destination);
      const samples = new Float32Array(monitor.fftSize);
      const peak = () => {
        monitor.getFloatTimeDomainData(samples);
        return samples.reduce((largest, sample) => Math.max(largest, Math.abs(sample)), 0);
      };
      await context.resume();
      for (let attempt = 0; attempt < 40 && peak() < 0.015; attempt++) await pause(20);
      const peaks = [];
      for (const enabled of [true, false, true]) {
        const switching = processed.setVoiceEnhancement(enabled);
        for (let frame = 0; frame < 5; frame++) {
          await pause(20);
          peaks.push(peak());
        }
        if (!(await switching)) throw new Error("Voice enhancement did not switch");
        if (processed.stream.getAudioTracks()[0] !== track || track.readyState !== "live")
          throw new Error("Voice enhancement replaced the send track");
        if (
          processed.processorDiagnostics.voiceEnhancementProcessor !==
          (enabled ? "dsp_active" : "bypass")
        )
          throw new Error("Voice enhancement diagnostics did not follow the switch");
      }
      return Math.min(...peaks);
    } finally {
      processed.dispose();
      oscillator.stop();
      await context.close();
    }
  },
});

function Fixture() {
  const [muted, setMuted] = useState(false);
  const [testPhase, setTestPhase] = useState<"idle" | "recording" | "ready">("idle");
  const [pushToTalk, setPushToTalk] = useState(false);
  const [phoneMicOpen, setPhoneMicOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [noiseEnabled, setNoiseEnabled] = useState(true);
  const [voiceEnhanced, setVoiceEnhanced] = useState(true);
  const [noiseStrength, setNoiseStrength] =
    useState<NonNullable<AppSettings["noiseSuppressionStrength"]>>("auto");
  useEffect(() => {
    const context = new AudioContext();
    const { stream } = context.createMediaStreamDestination();
    useRoomStore.getState().setLocalStream(stream);
    return () => {
      useRoomStore.getState().setLocalStream(undefined);
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
    };
  }, []);
  const switchProcessing = async (commit: () => void) => {
    setIsProcessing(true);
    await pause(170);
    commit();
    setIsProcessing(false);
  };
  return (
    <main
      className="room-page"
      style={{ padding: "170px 26px 30px", minHeight: 440, background: "#e9f3fd" }}
    >
      <RoomDock
        settings={{
          microphoneSendVolume: 1,
          speakerMasterVolume: 1,
          isNoiseSuppressionEnabled: noiseEnabled,
          noiseSuppressionStrength: noiseStrength,
          isEchoCancellationEnabled: true,
          isVoiceEnhancementEnabled: voiceEnhanced,
          isAutoGainControlEnabled: true,
          isPushToTalkEnabled: pushToTalk,
          pushToTalkShortcut: "Space",
          micEqualizerGains: [0, 0, 0, 0, 0],
          lowCutFrequency: "75",
          isFriendLoudnessBalanceEnabled: true,
        }}
        inputDevices={[]}
        outputDevices={[]}
        isMuted={muted}
        isDeafened={false}
        isNoiseSuppressionSwitching={isProcessing}
        microphoneTest={{
          phase: testPhase,
          level: testPhase === "recording" ? 0.5 : 0,
          remainingSeconds: 2,
          isClipping: false,
          onToggle: () => setTestPhase(testPhase === "recording" ? "ready" : "recording"),
          onPlaySystemCapture: noop,
          onPlayProcessed: noop,
        }}
        recordingState={RecordingState.Idle}
        recordingEncoderState={RecordingEncoderState.NativeAacAvailable}
        localScreenShareActive={false}
        isScreenShareStarting={false}
        isOverlayOpen={false}
        isLeaving={false}
        onToggleMicrophone={() => setMuted((value) => !value)}
        onToggleDeafen={noop}
        onSwitchInputDevice={(id) => setPhoneMicOpen(id === PHONE_MIC_DEVICE_ID)}
        onApplyAudioPresetInput={async () => true}
        onMicrophoneVolumePreview={noop}
        onMicrophoneVolumeCommit={noop}
        onNoiseSuppressionChange={() => void switchProcessing(() => setNoiseEnabled(!noiseEnabled))}
        onNoiseSuppressionStrengthChange={setNoiseStrength}
        onEchoCancellationChange={noop}
        onVoiceEnhancementChange={(enabled) =>
          void switchProcessing(() => setVoiceEnhanced(enabled))
        }
        onAutoGainChange={noop}
        onPushToTalkEnabledChange={(enabled) => {
          setPushToTalk(enabled);
          useAudioStore.getState().setPushToTalkEnabled(enabled);
          for (const track of useRoomStore.getState().localStream?.getAudioTracks() ?? []) {
            track.enabled = !enabled;
          }
        }}
        onPushToTalkShortcutChange={noop}
        onResetMicrophoneVolume={noop}
        onSwitchOutputDevice={noop}
        onSpeakerVolumePreview={noop}
        onSpeakerVolumeCommit={noop}
        onLoudnessBalanceChange={noop}
        onTestSpeaker={noop}
        onResetSpeakerVolume={noop}
        onToggleRecording={noop}
        onToggleScreenShare={noop}
        onToggleOverlay={noop}
        onLeave={noop}
      />
      <PhoneMicDialog
        open={phoneMicOpen}
        onClose={() => setPhoneMicOpen(false)}
        onStream={noop}
        onDisconnect={async () => undefined}
      />
      <div id="standalone" style={{ marginTop: 30 }}>
        <MuteButton isMuted={muted} onClick={() => setMuted((value) => !value)} />
      </div>
      <div id="samples" aria-hidden="true" style={{ display: "flex", gap: 24, marginTop: 32 }} />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
