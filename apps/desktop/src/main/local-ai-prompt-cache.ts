import { randomUUID } from "node:crypto";
import { readFile, rename, unlink, writeFile } from "node:fs/promises";
import {
  AI_PROMPT_GUIDANCE,
  AI_PROMPT_GUIDANCE_LIMIT,
  AI_PROMPT_PROFILE_IDS,
  applyAiPromptGuidance,
  isAiPromptProfileId,
  RECORDING_PROMPT_PROFILE_IDS,
  type AiPromptOverrides,
  type CloudAiAdminSnapshot,
} from "@private-voice/shared";

type CachedPrompts = { origin: string; revision: number; overrides: AiPromptOverrides };

/** Main-only mirror for native and custom text providers on this device. */
export class LocalAiPromptCache {
  private current?: Promise<CachedPrompts | undefined>;
  private writes = Promise.resolve();

  constructor(private readonly file: string) {}

  remember(origin: string, snapshot: CloudAiAdminSnapshot): Promise<void> {
    const operation = this.writes.then(async () => {
      const previous = await this.load();
      if (previous?.origin === origin && previous.revision > snapshot.revision) return;
      const overrides: AiPromptOverrides = {};
      for (const entry of snapshot.prompts ?? []) {
        if (entry.guidance !== entry.defaultGuidance) overrides[entry.id] = entry.guidance;
      }
      const next: CachedPrompts = { origin, revision: snapshot.revision, overrides };
      if (JSON.stringify(previous) === JSON.stringify(next)) return;
      this.current = Promise.resolve(next);
      const temporary = `${this.file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, JSON.stringify(next), { mode: 0o600, flag: "wx" });
        await rename(temporary, this.file);
      } finally {
        await unlink(temporary).catch(() => undefined);
      }
    });
    this.writes = operation.catch(() => undefined);
    return this.writes;
  }

  async apply(origin: string, prompt: string, question: boolean): Promise<string> {
    const cached = await this.load();
    if (cached?.origin !== origin) return prompt;
    if (!question)
      return applyAiPromptGuidance(prompt, cached.overrides, RECORDING_PROMPT_PROFILE_IDS);
    const marker = `\n${AI_PROMPT_GUIDANCE.assistant}\n`;
    const index = prompt.indexOf(marker);
    const questionIndex = prompt.indexOf("\n问题：");
    if (index < 0 || questionIndex < index + marker.length || !cached.overrides.assistant)
      return prompt;
    return (
      prompt.slice(0, index + 1) +
      cached.overrides.assistant +
      prompt.slice(index + marker.length - 1)
    );
  }

  private load(): Promise<CachedPrompts | undefined> {
    return (this.current ??= readFile(this.file, "utf8")
      .then((raw) => {
        const value = JSON.parse(raw) as CachedPrompts;
        if (typeof value?.origin !== "string" || !Number.isSafeInteger(value.revision)) return;
        const overrides: AiPromptOverrides = {};
        for (const id of AI_PROMPT_PROFILE_IDS) {
          const guidance = value.overrides?.[id];
          if (
            typeof guidance === "string" &&
            guidance.trim() &&
            guidance.length <= AI_PROMPT_GUIDANCE_LIMIT
          )
            overrides[id] = guidance;
        }
        return { origin: value.origin, revision: value.revision, overrides };
      })
      .catch(() => undefined));
  }
}

export function hasValidAdminPromptEntries(value: unknown): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length > AI_PROMPT_PROFILE_IDS.length) return false;
  const seen = new Set<string>();
  return value.every((entry) => {
    if (!isAiPromptProfileId(entry?.id) || seen.has(entry.id)) return false;
    seen.add(entry.id);
    return (
      typeof entry.fixedRules === "string" &&
      entry.fixedRules.length <= 8000 &&
      [entry.guidance, entry.defaultGuidance].every(
        (guidance) =>
          typeof guidance === "string" &&
          guidance.trim() &&
          guidance.length <= AI_PROMPT_GUIDANCE_LIMIT,
      )
    );
  });
}
