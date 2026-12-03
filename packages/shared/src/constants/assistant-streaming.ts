export const ASSISTANT_STREAMING_MODELS = [
  { id: "zipformer-small-int8", name: "Zipformer Small INT8", sizeMb: 60 },
  { id: "paraformer-bilingual-streaming", name: "Paraformer 中英流式版", sizeMb: 237 },
] as const;

export type AssistantStreamingModelId = (typeof ASSISTANT_STREAMING_MODELS)[number]["id"];

export const DEFAULT_ASSISTANT_STREAMING_MODEL = ASSISTANT_STREAMING_MODELS[0].id;

export function isAssistantStreamingModel(id: unknown): id is AssistantStreamingModelId {
  return ASSISTANT_STREAMING_MODELS.some((model) => model.id === id);
}

export interface AssistantStreamingChunk {
  id: string;
  sampleRate: number;
  samples: Float32Array;
}

export type AssistantStreamingModelStatus = Record<
  AssistantStreamingModelId,
  "missing" | "installing" | "ready"
>;
