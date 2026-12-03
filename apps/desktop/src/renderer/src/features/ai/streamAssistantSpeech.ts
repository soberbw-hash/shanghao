export function streamAssistantSpeech(
  id: string,
  signal: AbortSignal,
  onText: (text: string) => void,
) {
  const ai = window.desktopApi.ai;
  if (!ai.startAssistantStreaming || !ai.pushAssistantStreaming || !ai.finishAssistantStreaming) {
    return undefined;
  }
  const cancel = () => void ai.cancelAssistantInput(id).catch(() => undefined);
  let available = true;
  let queued = 0;
  let pending = ai.startAssistantStreaming(id).then(
    (started) => {
      available = available && started;
    },
    () => {
      available = false;
    },
  );
  return {
    push(samples: Float32Array, sampleRate: number) {
      if (!available || signal.aborted) return;
      if (queued >= 32) {
        available = false;
        cancel();
        return;
      }
      queued++;
      pending = pending.then(async () => {
        queued--;
        if (!available || signal.aborted) return;
        try {
          const text = await ai.pushAssistantStreaming({ id, sampleRate, samples });
          if (text && available && !signal.aborted) onText(text);
        } catch {
          available = false;
        }
      });
    },
    async finish() {
      let timer: number | undefined;
      try {
        return await Promise.race([
          pending.then(() =>
            available && !signal.aborted ? ai.finishAssistantStreaming(id) : undefined,
          ),
          new Promise<undefined>((resolve) => {
            timer = window.setTimeout(resolve, 850);
          }),
        ]);
      } catch {
        return undefined;
      } finally {
        available = false;
        window.clearTimeout(timer);
        cancel();
      }
    },
  };
}
