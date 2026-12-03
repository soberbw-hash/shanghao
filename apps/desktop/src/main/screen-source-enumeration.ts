import { desktopCapturer, type DesktopCapturerSource } from "electron";
import type { ScreenCaptureSourceDescriptor } from "@private-voice/shared";

export type ScreenSourceQuery =
  { withPreviews: boolean; excludedWindowIds: string[] } | { selectedId: string };

export async function enumerateScreenSources(
  getSources: typeof desktopCapturer.getSources,
  withPreviews: boolean,
): Promise<DesktopCapturerSource[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const sources = await getSources({
        types: ["screen", "window"],
        thumbnailSize: withPreviews ? { width: 320, height: 180 } : { width: 0, height: 0 },
        fetchWindowIcons: withPreviews,
      });
      if (sources.length > 0) return sources;
    } catch (error) {
      lastError = error;
    }
    if (attempt < 2) await new Promise<void>((resolve) => setTimeout(resolve, 120 * (attempt + 1)));
  }
  if (lastError) throw lastError;
  return [];
}

export function describeScreenSources(
  sources: DesktopCapturerSource[],
  query: ScreenSourceQuery,
): ScreenCaptureSourceDescriptor[] {
  const screens = sources.filter((source) => source.id.startsWith("screen:"));
  const withPreviews = "withPreviews" in query && query.withPreviews;
  const visible =
    "selectedId" in query
      ? sources.filter((source) => source.id === query.selectedId).slice(0, 1)
      : [
          ...screens,
          ...sources.filter(
            (source) =>
              !source.id.startsWith("screen:") && !query.excludedWindowIds.includes(source.id),
          ),
        ].slice(0, 24);
  return visible.map((source) => {
    const isScreen = source.id.startsWith("screen:");
    return {
      id: source.id,
      name: source.name.slice(0, 120),
      kind: isScreen ? "screen" : "window",
      displayId: source.display_id || undefined,
      displayLabel: isScreen ? `显示器 ${screens.indexOf(source) + 1} · 全屏` : undefined,
      thumbnailDataUrl:
        withPreviews && !source.thumbnail.isEmpty() ? source.thumbnail.toDataURL() : "",
      appIconDataUrl:
        withPreviews && source.appIcon && !source.appIcon.isEmpty()
          ? source.appIcon.toDataURL()
          : undefined,
    };
  });
}
