import type { LocalWeatherSnapshot } from "@private-voice/shared";

import windowAsset from "../../assets/scenes/shanghao-room/window-frame-v2.png";
import { roomShell } from "../visual-runtime/roomEnvironmentAssets";
import { resolveWeatherLandscape } from "./weatherLandscape";
import { resolveWeatherVisualTheme } from "./weatherTheme";

const pendingImages = new Map<string, Promise<void>>();

const preloadImage = (url: string): Promise<void> => {
  if (typeof Image === "undefined") return Promise.resolve();
  const existing = pendingImages.get(url);
  if (existing) return existing;

  const task = new Promise<void>((resolve) => {
    const image = new Image();
    const timer = globalThis.setTimeout(() => resolve(), 2_500);
    const finish = () => {
      globalThis.clearTimeout(timer);
      resolve();
    };
    image.onload = () => {
      if (typeof image.decode === "function") {
        void image
          .decode()
          .catch(() => undefined)
          .then(finish);
      } else {
        finish();
      }
    };
    image.onerror = finish;
    image.src = url;
  });
  pendingImages.set(url, task);
  return task;
};

export const preloadWeatherSceneAssets = (
  snapshot?: Pick<LocalWeatherSnapshot, "scene" | "phase" | "localTime">,
): Promise<void> => {
  const theme = resolveWeatherVisualTheme(snapshot);
  const { src } = resolveWeatherLandscape(theme);

  return Promise.all([windowAsset, roomShell, src].map(preloadImage)).then(() => undefined);
};
