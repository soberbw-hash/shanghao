import { useEffect, type RefObject } from "react";
import type { PrivateRoomHistory } from "@private-voice/shared";
import { shanghaoCore } from "../../core/shanghaoCore";

export function useVisibleRoomPresence(
  historyRef: RefObject<PrivateRoomHistory>,
  tab: "recent" | "favorites" | "mine",
  loading: boolean,
  userId: string | undefined,
  serverUrl: string | undefined,
  setHistory: (update: (saved: PrivateRoomHistory) => PrivateRoomHistory) => void,
) {
  useEffect(() => {
    if (loading || tab === "mine") return;
    let cancelled = false;
    // Refresh only the first visible page. Joining always resolves the immutable ID again.
    const queue = [...new Set(historyRef.current[tab].slice(0, 10).map((room) => room.roomId))];
    const refresh = async () => {
      while (!cancelled && queue.length) {
        const id = queue.shift()!;
        try {
          const room = await shanghaoCore.rooms.get(id);
          if (!cancelled)
            setHistory((saved) => ({
              ...saved,
              recent: saved.recent.map((item) => (item.roomId === id ? room : item)),
              favorites: saved.favorites.map((item) => (item.roomId === id ? room : item)),
            }));
        } catch {
          /* Deleted rooms retain their saved ID and report the reason when opened. */
        }
      }
    };
    void refresh();
    void refresh();
    return () => {
      cancelled = true;
    };
  }, [tab, loading, userId, serverUrl, setHistory, historyRef]);
}
