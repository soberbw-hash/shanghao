import { useCallback, useEffect, useState, type RefObject } from "react";
import type { PrivateRoomHistory, PrivateRoomInfo } from "@private-voice/shared";
import { shanghaoCore } from "../../core/shanghaoCore";
import { privateRoomErrorMessage } from "./privateRoomMessages";

import {
  cacheRoomDirectory,
  mergeHistory,
  seed,
  type DirectorySnapshot,
} from "./privateRoomDirectoryCache";
export { rememberRoomDirectory } from "./privateRoomDirectoryCache";

export const usePrivateRoomDirectory = (
  userId: string | undefined,
  serverUrl: string | undefined,
  generation: RefObject<number>,
  currentRoom?: PrivateRoomInfo,
  waitForDirectory = false,
) => {
  const scope = JSON.stringify([userId, serverUrl]);
  const initialSnapshot = useCallback(() => {
    const initial = seed(scope, currentRoom);
    return waitForDirectory ? { ...initial, loading: true } : initial;
  }, [scope, currentRoom, waitForDirectory]);
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const visible = snapshot.scope === scope ? snapshot : initialSnapshot();
  useEffect(() => {
    const counter = generation;
    const owner = ++counter.current;
    setSnapshot(initialSnapshot());
    const update = (apply: (saved: DirectorySnapshot) => DirectorySnapshot) => {
      if (counter.current !== owner) return;
      setSnapshot((saved) => (saved.scope === scope ? apply(saved) : saved));
    };
    // Local history is usable immediately; the server request must not block it.
    const historyRequest = shanghaoCore.rooms.history().then(
      (history) =>
        update((saved) => ({
          ...saved,
          history: mergeHistory(history, saved.mine, currentRoom),
          loading: waitForDirectory,
        })),
      (error) =>
        update((saved) => ({
          ...saved,
          loading: waitForDirectory,
          error: privateRoomErrorMessage(error),
        })),
    );
    const ownedRequest = shanghaoCore.rooms.mine().then(
      (mine) =>
        update((saved) => ({
          ...saved,
          mine,
          history: mergeHistory(saved.history, mine, currentRoom),
        })),
      (error) => update((saved) => ({ ...saved, error: privateRoomErrorMessage(error) })),
    );
    if (waitForDirectory) {
      void Promise.allSettled([historyRequest, ownedRequest]).then(() =>
        update((saved) => ({ ...saved, loading: false })),
      );
    }
    return () => {
      counter.current++;
    };
  }, [scope, currentRoom, generation, waitForDirectory, initialSnapshot]);
  useEffect(() => {
    if (snapshot.scope === scope && !snapshot.loading) cacheRoomDirectory(snapshot);
  }, [snapshot, scope]);
  const setHistory = useCallback(
    (value: PrivateRoomHistory | ((saved: PrivateRoomHistory) => PrivateRoomHistory)) => {
      setSnapshot((saved) =>
        saved.scope === scope
          ? { ...saved, history: typeof value === "function" ? value(saved.history) : value }
          : saved,
      );
    },
    [scope],
  );
  const setMine = useCallback(
    (value: PrivateRoomInfo[] | ((saved: PrivateRoomInfo[]) => PrivateRoomInfo[])) => {
      setSnapshot((saved) =>
        saved.scope === scope
          ? { ...saved, mine: typeof value === "function" ? value(saved.mine) : value }
          : saved,
      );
    },
    [scope],
  );
  return { ...visible, setHistory, setMine };
};
