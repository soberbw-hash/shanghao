import { roomSceneWarmupSources } from "./roomSceneWarmupSources";
import { waitForVisualIdle } from "./waitForVisualIdle";
const sceneImages: HTMLImageElement[] = [];
export const warmRoomSceneAssets = async (signal = new AbortController().signal): Promise<void> => {
  for (const src of roomSceneWarmupSources) {
    await waitForVisualIdle(signal);
    const image = new Image();
    image.src = src;
    await image.decode().catch(() => undefined);
    if (!sceneImages.some((cached) => cached.src === image.src)) sceneImages.push(image);
  }
};
