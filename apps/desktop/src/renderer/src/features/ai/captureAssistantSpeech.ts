import { acquireAudioSource, releaseAcquiredAudioSource } from "../audio/audioSource";
import { ASSISTANT_DICTATION } from "@private-voice/shared/constants/assistant-dictation";
import processorUrl from "./assistant-dictation-processor.js?url&no-inline";

export interface AssistantMicrophone {
  roomStream?: MediaStream | null;
  deviceId?: string;
  muted?: boolean;
}

export async function captureAssistantSpeech(
  microphone: AssistantMicrophone,
  signal: AbortSignal,
  ready: (finish: () => void) => void,
  updateLevel: (level: number) => void,
  onSamples?: (samples: Float32Array, sampleRate: number) => void,
): Promise<{ audio: Blob; durationMs: number } | undefined> {
  const mimeType = "audio/webm;codecs=opus";
  if (!MediaRecorder.isTypeSupported(mimeType)) throw Error("assistant_dictation_codec");
  const roomTrack = microphone.roomStream?.getAudioTracks()[0];
  const borrow =
    !microphone.muted && roomTrack?.enabled && !roomTrack.muted && roomTrack.readyState === "live";
  const source = borrow
    ? undefined
    : await acquireAudioSource(microphone.deviceId, {
        echoCancellation: true,
        autoGainControl: true,
      });
  let context: AudioContext | undefined;
  let destination: MediaStreamAudioDestinationNode | undefined;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    destination?.stream.getTracks().forEach((track) => track.stop());
    if (context) void context.close().catch(() => undefined);
    if (source) releaseAcquiredAudioSource(source);
  };
  try {
    signal.throwIfAborted();
    context = new AudioContext({ latencyHint: "interactive" });
    destination = context.createMediaStreamDestination();
    // Web Audio destinations default to stereo. The speech provider needs mono Opus.
    destination.channelCount = 1;
    const input = context.createMediaStreamSource(source?.stream ?? new MediaStream([roomTrack!]));
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    input.connect(analyser);
    analyser.connect(destination);
    signal.addEventListener("abort", release, { once: true });
    await context.resume();
    signal.throwIfAborted();

    let worklet: AudioWorkletNode | undefined;
    let flushComplete: (() => void) | undefined;
    let recordingEnded = false;
    const audioContext = context;
    if (onSamples && audioContext.audioWorklet) {
      void audioContext.audioWorklet
        .addModule(processorUrl)
        .then(() => {
          if (released || recordingEnded || signal.aborted) return;
          worklet = new AudioWorkletNode(audioContext, "assistant-dictation-processor", {
            numberOfOutputs: 0,
            channelCount: 1,
            channelCountMode: "explicit",
          });
          worklet.port.onmessage = ({ data }) => {
            if (data === null) flushComplete?.();
            else if (data instanceof Float32Array && !signal.aborted)
              onSamples(data, audioContext.sampleRate);
          };
          input.connect(worklet);
        })
        .catch(() => undefined);
    }

    const recorder = new MediaRecorder(destination.stream, {
      mimeType,
      audioBitsPerSecond: 32_000,
    });
    const sourceTrack = source?.stream.getAudioTracks()[0] ?? roomTrack;
    return await new Promise((resolve, reject) => {
      const chunks: Blob[] = [];
      const samples = new Float32Array(analyser.fftSize);
      const start = performance.now();
      let lastVoice = start;
      let firstVoice: number | undefined;
      let speechFrames = 0;
      let heardSpeech = false;
      let durationMs = 0;
      let stopTimer: number | undefined;

      const cleanup = () => {
        recordingEnded = true;
        window.clearInterval(meter);
        window.clearTimeout(stopTimer);
        signal.removeEventListener("abort", abort);
        sourceTrack?.removeEventListener("ended", finish);
        recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
      };
      const abort = () => {
        cleanup();
        try {
          if (recorder.state !== "inactive") recorder.stop();
        } catch {
          // The input can already be disconnected when the cancellation arrives.
        }
        reject(signal.reason);
      };
      const finish = () => {
        if (recorder.state !== "recording") return;
        durationMs = Math.max(250, Math.round(performance.now() - start));
        window.clearInterval(meter);
        stopTimer = window.setTimeout(() => {
          cleanup();
          reject(Error("assistant_dictation_encoder"));
        }, 1_500);
        try {
          recorder.stop();
        } catch (error) {
          cleanup();
          reject(error);
        }
      };
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onstop = async () => {
        cleanup();
        if (heardSpeech && worklet) {
          await new Promise<void>((resolve) => {
            const timer = window.setTimeout(resolve, 70);
            flushComplete = () => {
              window.clearTimeout(timer);
              resolve();
            };
            worklet?.port.postMessage(null);
          });
        }
        worklet?.port.close();
        resolve(
          heardSpeech && chunks.length
            ? { audio: new Blob(chunks, { type: mimeType }), durationMs }
            : undefined,
        );
      };
      recorder.onerror = () => {
        cleanup();
        reject(Error("assistant_dictation_encoder"));
      };
      signal.addEventListener("abort", abort, { once: true });
      sourceTrack?.addEventListener("ended", finish, { once: true });
      const meter = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples);
        let squares = 0;
        for (const sample of samples) squares += sample * sample;
        const rms = Math.sqrt(squares / samples.length);
        updateLevel(Math.min(1, rms * 12));
        const now = performance.now();
        if (rms >= 0.009) {
          if (++speechFrames >= 3 && !heardSpeech) {
            heardSpeech = true;
            firstVoice = now;
          }
          lastVoice = now;
        } else {
          speechFrames = 0;
        }
        const pauseMs =
          lastVoice - (firstVoice ?? start) <= ASSISTANT_DICTATION.shortSpeechMs
            ? ASSISTANT_DICTATION.shortPauseMs
            : ASSISTANT_DICTATION.longPauseMs;
        if (
          now - start >= ASSISTANT_DICTATION.maximumCaptureMs ||
          (heardSpeech
            ? now - lastVoice >= pauseMs
            : now - start >= ASSISTANT_DICTATION.initialSilenceMs)
        ) {
          finish();
        }
      }, 50);
      try {
        recorder.start();
      } catch (error) {
        cleanup();
        reject(error);
        return;
      }
      ready(finish);
    });
  } finally {
    signal.removeEventListener("abort", release);
    release();
  }
}
