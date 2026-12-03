import { createRequire } from "node:module";
import path from "node:path";
import { isAssistantStreamingModel } from "@private-voice/shared/constants/assistant-streaming";

export type StreamingAudio = { samples: Float32Array; sampleRate: number };
export type StreamingCommand =
  | { action: "start" | "cancel" | "finish"; id: string }
  | ({ action: "push"; id: string } & StreamingAudio);
export type StreamingReply = { request: number; result?: string; failed?: true };

interface OnlineStream {
  acceptWaveform(audio: StreamingAudio): void;
  inputFinished(): void;
}

interface OnlineRecognizer {
  createStream(): OnlineStream;
  isReady(stream: OnlineStream): boolean;
  decode(stream: OnlineStream): void;
  getResult(stream: OnlineStream): { text: string };
}

const port = process.parentPort;
if (!port) throw Error("assistant_streaming_worker_only");
const [model, directory] = process.argv.slice(-2);
if (!isAssistantStreamingModel(model) || !directory)
  throw Error("assistant_streaming_invalid_model");
const modelFiles = {
  encoder: path.join(directory, "encoder.onnx"),
  decoder: path.join(directory, "decoder.onnx"),
};
const { OnlineRecognizer: Recognizer } = createRequire(__filename)("sherpa-onnx-node") as {
  OnlineRecognizer: new (config: object) => OnlineRecognizer;
};
const recognizer = new Recognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    ...(model === "zipformer-small-int8"
      ? { transducer: { ...modelFiles, joiner: path.join(directory, "joiner.onnx") } }
      : { paraformer: modelFiles }),
    tokens: path.join(directory, "tokens.txt"),
    provider: "cpu",
    numThreads: 1,
  },
  decodingMethod: "greedy_search",
});
let active: { id: string; stream: OnlineStream; sampleRate?: number } | undefined;

function execute(command: StreamingCommand): string | undefined {
  if (command.action === "start") {
    active = { id: command.id, stream: recognizer.createStream() };
    return;
  }
  if (!active || active.id !== command.id) return;
  if (command.action === "cancel") {
    active = undefined;
    return;
  }
  const { stream } = active;
  if (command.action === "push") {
    active.sampleRate = command.sampleRate;
    stream.acceptWaveform({ samples: command.samples, sampleRate: command.sampleRate });
  } else {
    const { sampleRate } = active;
    active = undefined;
    if (!sampleRate) return;
    // Online encoders need right context to emit the last syllables of a short question.
    stream.acceptWaveform({ samples: new Float32Array(sampleRate / 2), sampleRate });
    stream.inputFinished();
  }
  let decoded = false;
  while (recognizer.isReady(stream)) {
    recognizer.decode(stream);
    decoded = true;
  }
  if (decoded || command.action === "finish") return recognizer.getResult(stream).text;
}

port.on("message", ({ data: message }: { data: StreamingCommand & { request: number } }) => {
  try {
    port.postMessage({
      request: message.request,
      result: execute(message),
    } satisfies StreamingReply);
  } catch {
    active = undefined;
    port.postMessage({ request: message.request, failed: true } satisfies StreamingReply);
  }
});
