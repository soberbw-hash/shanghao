import { execFile } from "node:child_process";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { app, desktopCapturer } from "electron";
import type { ScreenCaptureSourceDescriptor } from "@private-voice/shared";
import {
  describeScreenSources,
  enumerateScreenSources,
  type ScreenSourceQuery,
} from "./screen-source-enumeration";

const SCREEN_SOURCE_QUERY_ARG = "--shanghao-screen-source-query=";
const execFileAsync = promisify(execFile);

export async function queryScreenSourcesInChild(
  query: ScreenSourceQuery,
  developmentAppPath = app.getAppPath(),
): Promise<ScreenCaptureSourceDescriptor[]> {
  const temporaryRoot = await realpath(tmpdir());
  const profile = await mkdtemp(path.join(temporaryRoot, "shanghao-screen-sources-"));
  const controller = new AbortController();
  const abort = () => controller.abort();
  app.once("will-quit", abort);
  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        ...(process.defaultApp ? [developmentAppPath] : []),
        `--user-data-dir=${profile}`,
        SCREEN_SOURCE_QUERY_ARG + Buffer.from(JSON.stringify(query)).toString("base64url"),
      ],
      {
        windowsHide: true,
        timeout: 6_000,
        maxBuffer: 12 * 1024 * 1024,
        signal: controller.signal,
      },
    );
    const sources: unknown = JSON.parse(stdout);
    if (!Array.isArray(sources)) throw new Error("screen_source_query_invalid_response");
    return sources;
  } catch {
    // Child output can include window titles. Keep it out of application logs.
    throw new Error("screen_source_query_failed");
  } finally {
    app.off("will-quit", abort);
    // Only remove the fresh directory owned by this invocation.
    void realpath(profile)
      .then(async (resolved) => {
        if (resolved === profile && path.dirname(resolved) === temporaryRoot)
          await rm(profile, { recursive: true, force: true });
      })
      .catch(() => undefined);
  }
}

export async function runScreenSourceQuery(encodedQuery: string): Promise<void> {
  try {
    const query = JSON.parse(
      Buffer.from(encodedQuery, "base64url").toString(),
    ) as ScreenSourceQuery;
    const profile = app.commandLine.getSwitchValue("user-data-dir");
    if (!profile) throw new Error("screen_source_query_profile_missing");
    app.setPath("userData", profile);
    app.setPath("sessionData", profile);
    await app.whenReady();
    const withPreviews = "withPreviews" in query && query.withPreviews;
    const sources = await enumerateScreenSources(
      (options) => desktopCapturer.getSources(options),
      withPreviews,
    );
    process.stdout.write(JSON.stringify(describeScreenSources(sources, query)), () => app.exit(0));
  } catch {
    app.exit(1);
  }
}
