import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  ASSISTANT_STREAMING_MODELS,
  type AssistantStreamingModelId,
  type AssistantStreamingModelStatus,
} from "@private-voice/shared/constants/assistant-streaming";

const sources = {
  "zipformer-small-int8": {
    source: "k2fsa-zipformer-bilingual-zh-en-t/resolve/e2382758de9a0219b4efe682b95af30b399db3b8",
    files: [
      [
        "encoder.onnx",
        "exp/32/encoder-epoch-99-avg-1.int8.onnx",
        42980793,
        "db6f51551762e40e549166fe041ea3e45464370b595e9ad23f06478ec3794fbb",
      ],
      [
        "decoder.onnx",
        "exp/32/decoder-epoch-99-avg-1.onnx",
        13877276,
        "89be509a83175261695bdef5fd1c7b9ab1129a663d1284e7ba9f8507b21e0906",
      ],
      [
        "joiner.onnx",
        "exp/32/joiner-epoch-99-avg-1.int8.onnx",
        3228485,
        "bdda356d6f9b8c2d7cee9ee0e26075fa537490f7fd06520be408d287073667b9",
      ],
      [
        "tokens.txt",
        "data/lang_char_bpe/tokens.txt",
        56317,
        "a8e0e4ec53810e433789b54a5c0134a7eaa2ffca595a6334d54c00da858841d3",
      ],
    ],
  },
  "paraformer-bilingual-streaming": {
    source:
      "sherpa-onnx-streaming-paraformer-bilingual-zh-en/resolve/8e40c43232a1c5c66c82111efc5820d3accca11b",
    files: [
      [
        "encoder.onnx",
        "encoder.int8.onnx",
        165462184,
        "81a70226a8934e6ed92aa1d4fc486b428b5398e2f2619ed4897b7294cab90e9a",
      ],
      [
        "decoder.onnx",
        "decoder.int8.onnx",
        71664561,
        "f3cca9f77bb9d93c8fcbfb63ae617b6b1ee96818df3aa3b151c40658fe38594f",
      ],
      [
        "tokens.txt",
        "tokens.txt",
        75756,
        "59aba8873a2ed1e122c25fee421e25f283b63290efbde85c1f01a853d83cb6e6",
      ],
    ],
  },
} as const;

async function hasFile(file: string, bytes: number): Promise<boolean> {
  return stat(file).then(
    (info) => info.isFile() && info.size === bytes,
    () => false,
  );
}

export function assistantStreamingModels(root: string) {
  const downloads = new Map<AssistantStreamingModelId, Promise<void>>();

  async function isReady(id: AssistantStreamingModelId) {
    const present = await Promise.all(
      sources[id].files.map(([name, , bytes]) => hasFile(path.join(root, id, name), bytes)),
    );
    return present.every(Boolean);
  }

  async function download(id: AssistantStreamingModelId) {
    const folder = path.join(root, id);
    await mkdir(folder, { recursive: true });
    const { source, files } = sources[id];
    for (const [name, upstream, bytes, checksum] of files) {
      const file = path.join(folder, name);
      if (await hasFile(file, bytes)) continue;
      const temporary = `${file}.${randomUUID()}.part`;
      try {
        const signal = AbortSignal.timeout(5 * 60_000);
        const response = await fetch(`https://huggingface.co/csukuangfj/${source}/${upstream}`, {
          signal,
        });
        if (!response.ok || !response.body) throw Error("assistant_streaming_download_unavailable");
        const hash = createHash("sha256");
        let downloaded = 0;
        const verify = new Transform({
          transform(chunk: Buffer, _encoding, callback) {
            downloaded += chunk.length;
            if (downloaded > bytes) return callback(Error("assistant_streaming_download_invalid"));
            hash.update(chunk);
            callback(null, chunk);
          },
        });
        await pipeline(
          Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
          verify,
          createWriteStream(temporary, { flags: "wx" }),
          { signal },
        );
        if (downloaded !== bytes || hash.digest("hex") !== checksum) {
          throw Error("assistant_streaming_download_invalid");
        }
        await rename(temporary, file);
      } finally {
        await rm(temporary, { force: true });
      }
    }
  }

  return {
    directory: (id: AssistantStreamingModelId) => path.join(root, id),
    isReady,
    async status(): Promise<AssistantStreamingModelStatus> {
      const entries = await Promise.all(
        ASSISTANT_STREAMING_MODELS.map(
          async ({ id }) =>
            [
              id,
              downloads.has(id) ? "installing" : (await isReady(id)) ? "ready" : "missing",
            ] as const,
        ),
      );
      return Object.fromEntries(entries) as AssistantStreamingModelStatus;
    },
    install(id: AssistantStreamingModelId): Promise<void> {
      const existing = downloads.get(id);
      if (existing) return existing;
      const pending = download(id).finally(() => downloads.delete(id));
      downloads.set(id, pending);
      return pending;
    },
  };
}
