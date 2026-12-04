export type RoomRecordingDisposition = "save" | "discard";

/** The recording owner seals its current room before another session can publish audio. */
let owner: ((disposition: RoomRecordingDisposition) => Promise<void>) | undefined;
let finishing: Promise<void> | undefined;

export const registerRoomRecordingFinalizer = (
  finish: (disposition: RoomRecordingDisposition) => Promise<void>,
): (() => void) => {
  owner = finish;
  return () => {
    if (owner === finish) owner = undefined;
  };
};

export const finishRoomRecording = (
  disposition: RoomRecordingDisposition = "save",
): Promise<void> => {
  if (finishing) return finishing;
  if (!owner) return Promise.resolve();
  const captured = owner;
  const operation = Promise.resolve().then(() => captured(disposition));
  finishing = operation;
  void operation
    .finally(() => {
      if (finishing === operation) finishing = undefined;
    })
    .catch(() => undefined);
  return operation;
};
