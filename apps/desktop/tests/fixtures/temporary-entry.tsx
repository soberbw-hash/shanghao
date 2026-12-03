import { createRoot } from "react-dom/client";
import type {
  DesktopApi,
  TemporaryRoomDescriptor,
  TemporaryProfileSelection,
} from "@private-voice/shared";
import { TemporaryRoomEntry } from "../../src/renderer/src/components/room/TemporaryRoomEntry";
import { useAppStore } from "../../src/renderer/src/store/appStore";
import { useAccountStore } from "../../src/renderer/src/store/accountStore";
import "../../src/renderer/src/styles/index.css";

const evidence = {
  saved: undefined as TemporaryProfileSelection | undefined,
  createdArgs: [] as unknown[],
  created: 0,
  joined: "",
};
const signed = location.search.includes("signed=1");
if (signed)
  useAccountStore.setState({
    snapshot: {
      status: "signed_in",
      configured: true,
      guestAllowed: false,
      profile: {
        userId: "fixture",
        username: "fixture",
        displayName: "账号朋友",
        accountAvatarPresetId: "ip-04",
      },
    } as never,
  });
Object.assign(window, { temporaryEntryEvidence: evidence });
window.desktopApi = {
  temporaryRooms: {
    getProfile: async () => ({
      nickname: "临时朋友",
      avatarId: "corgi",
      accountAvatarPresetId: "ip-02",
    }),
    saveProfile: async (profile: TemporaryProfileSelection) => {
      evidence.saved = profile;
      return profile;
    },
    create: async (...args: unknown[]) => {
      evidence.created++;
      evidence.createdArgs = args;
      return { contextId: "fixture-create", room: { code: "03918274" } } as TemporaryRoomDescriptor;
    },
    join: async (code: string) => {
      evidence.joined = code;
      return { contextId: "fixture-join", room: { code } } as TemporaryRoomDescriptor;
    },
    release: async () => undefined,
  },
} as unknown as DesktopApi;
createRoot(document.getElementById("root")!).render(
  <main
    style={{
      padding: 20,
      width: "100%",
      maxWidth: 460,
      margin: "20px auto",
      background: "#f8fcff",
    }}
  >
    <h1>上号 · 临时联机测试</h1>
    <TemporaryRoomEntry
      onJoin={async () => {
        useAppStore.setState({ currentPage: "room" });
      }}
    />
  </main>,
);
