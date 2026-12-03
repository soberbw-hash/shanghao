import type { BuiltInAvatarId } from "@private-voice/shared";

// Alpha > 160 top bounds measured from the unchanged 256px source poses.
// Stabilize most of the head displacement, retaining a small natural stride.
const headTops: Record<BuiltInAvatarId, readonly number[]> = {
  fox: [10, 15, 20, 21, 21, 17, 12, 20, 28, 22, 15, 21, 27, 20, 13, 12],
  cat: [11, 13, 14, 15, 16, 17, 19, 19, 19, 18, 17, 16, 16, 16, 17, 14],
  corgi: [18, 14, 11, 14, 17, 22, 28, 23, 19, 22, 26, 26, 25, 23, 21, 19],
  duck: [12, 11, 10, 10, 10, 18, 25, 21, 17, 19, 20, 22, 24, 19, 14, 13],
  panda: [10, 10, 10, 16, 21, 22, 23, 22, 20, 20, 20, 20, 20, 22, 24, 18],
  capybara: [44, 44, 44, 44, 47, 47, 47, 47, 49, 49, 49, 49, 54, 54, 54, 54],
  penguin: [49, 49, 49, 49, 49, 49, 49, 49, 49, 49, 49, 49, 47, 47, 47, 47],
  otter: [54, 54, 54, 54, 56, 56, 56, 56, 56, 56, 56, 56, 56, 56, 56, 56],
  owl: [49, 49, 49, 49, 49, 49, 49, 49, 49, 49, 49, 49, 50, 50, 50, 50],
};

export const poseTransform = (avatarId: BuiltInAvatarId, frame: number): string => {
  const tops = headTops[avatarId] ?? headTops.fox;
  const sorted = [...tops].sort((a, b) => a - b);
  const center = (sorted[7]! + sorted[8]!) / 2;
  const y = ((center - tops[frame]!) * 0.75 * 100) / 256;
  return `translate3d(${-frame * 6.25}%, ${y.toFixed(3)}%, 0)`;
};
