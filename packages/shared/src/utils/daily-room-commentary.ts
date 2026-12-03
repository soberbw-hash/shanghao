const sentenceEnd = /[。！？!?]+[”’」』）】)]*|[.](?=\s|$)/gu;
const bareClosing = /^(?:最后|后来|随后|最终)[。！？!?：:，,.]*$/u;

export function roomCommentaryLines(value: string): string[] {
  return value
    .split(/\r\n?|\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function completeRoomCommentarySentences(line: string): string[] {
  let start = 0;
  return Array.from(line.matchAll(sentenceEnd), (end) => {
    const next = end.index + end[0].length;
    const sentence = line.slice(start, next);
    start = next;
    return sentence;
  }).filter((sentence) => !bareClosing.test(sentence.trim()));
}

export function isCompleteRoomCommentary(value?: string): boolean {
  if (!value) return false;
  const lines = roomCommentaryLines(value);
  return (
    lines.length > 0 &&
    lines.every((line) => completeRoomCommentarySentences(line).join("").trim() === line)
  );
}
