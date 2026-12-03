import {
  BrowserWindow,
  desktopCapturer,
  nativeImage,
  screen,
  type DesktopCapturerSource,
} from "electron";

import type { ScreenCaptureSourceDescriptor } from "@private-voice/shared";

import { platformService } from "./platform/PlatformService";
import { RemoteControlCapture } from "./remote-control-capture";
import { queryScreenSourcesInChild } from "./screen-source-process";
import {
  describeScreenSources,
  enumerateScreenSources,
  type ScreenSourceQuery,
} from "./screen-source-enumeration";

type Log = (
  level: "info" | "warn" | "error",
  message: string,
  context?: Record<string, unknown>,
) => void;

export class ScreenCaptureService {
  private pendingSourceId: string | undefined;
  private enumerationSettled: Promise<unknown> = Promise.resolve();
  readonly remoteControl = new RemoteControlCapture(() =>
    screen.getAllDisplays().map((display) => ({
      id: String(display.id),
      dip: display.bounds,
      physical: platformService.isWindows
        ? screen.dipToScreenRect(null, display.bounds)
        : display.bounds,
    })),
  );

  constructor(
    private readonly log?: Log,
    private readonly getSources: typeof desktopCapturer.getSources = (options) =>
      desktopCapturer.getSources(options),
    private readonly queryInChild?: (
      query: ScreenSourceQuery,
    ) => Promise<ScreenCaptureSourceDescriptor[]>,
  ) {}

  get capabilities() {
    return {
      supported: platformService.capabilities.screenCapture,
      systemAudioLoopback: platformService.capabilities.systemAudioLoopback,
    } as const;
  }

  selectSource(sourceId: string): void {
    this.pendingSourceId = sourceId;
  }

  consumeSelectedSourceId(): string | undefined {
    const sourceId = this.pendingSourceId;
    this.pendingSourceId = undefined;
    return sourceId;
  }

  setContentProtection(enabled: boolean): void {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.setContentProtection(enabled);
    }
  }

  async listSources(withPreviews = true): Promise<ScreenCaptureSourceDescriptor[]> {
    if (!this.capabilities.supported) return [];
    const excludedWindowIds = BrowserWindow.getAllWindows().flatMap((window) => {
      try {
        return [window.getMediaSourceId()];
      } catch {
        return [];
      }
    });
    const query = { withPreviews, excludedWindowIds };
    const queryInChild = this.queryInChild;
    return this.queueEnumeration(async () =>
      queryInChild
        ? queryInChild(query)
        : describeScreenSources(await enumerateScreenSources(this.getSources, withPreviews), query),
    );
  }

  async resolveRequestedSource(
    requestedSourceId: string,
  ): Promise<DesktopCapturerSource | undefined> {
    // Re-enumerate at capture time: HWNDs and display handles can disappear after the picker opens.
    // Retrying a failed capture must not keep returning the exact same stale native source object.
    const queryInChild = this.queryInChild;
    const selected = await this.queueEnumeration(async () => {
      if (!queryInChild) {
        const sources = await enumerateScreenSources(this.getSources, false);
        return sources.find((source) => source.id === requestedSourceId);
      }
      const sources = await queryInChild({ selectedId: requestedSourceId });
      const source = sources.find((entry) => entry.id === requestedSourceId);
      if (!source) return undefined;
      // Electron resolves the selected native source from its fresh ID.
      const emptyImage = nativeImage.createEmpty();
      return {
        id: source.id,
        name: source.name,
        display_id: source.displayId ?? "",
        thumbnail: emptyImage,
        appIcon: emptyImage,
      };
    });

    if (!selected) {
      this.log?.("error", "Requested screen share source is no longer available", {
        requestedSourceId,
      });
    }
    return selected;
  }

  private queueEnumeration<T>(enumerate: () => Promise<T>): Promise<T> {
    // Windows preview enumeration starts temporary video capturers. Let them
    // finish before resolving a live capture request for the selected display.
    const pending = this.enumerationSettled.then(enumerate);
    this.enumerationSettled = pending.catch(() => undefined);
    return pending;
  }
}

export const screenCaptureService = new ScreenCaptureService(
  undefined,
  undefined,
  // Electron's Windows source discovery blocks its calling browser thread.
  platformService.isWindows ? queryScreenSourcesInChild : undefined,
);
