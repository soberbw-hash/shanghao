import { createRoot, type Root } from "react-dom/client";
import { AnimatePresence } from "framer-motion";
import {
  MemberPresenceState,
  MemberSpeakingState,
  RoomLifecycleState,
  type RoomMember,
  type SceneZoneId,
} from "@private-voice/shared";
import { useRoomStore } from "../../src/renderer/src/store/roomStore";
import { useAudioStore } from "../../src/renderer/src/store/audioStore";
import { RoomMemberEventCoordinator } from "../../src/renderer/src/features/room/RoomMemberEventCoordinator";
import { MemberAvailabilityControls } from "../../src/renderer/src/components/chat/MemberAvailabilityControls";
import { ChatPanelHeader } from "../../src/renderer/src/components/chat/ChatPanelHeader";
import { SceneCharacter } from "../../src/renderer/src/components/room/SceneCharacter";
import { usePhoneModeSync } from "../../src/renderer/src/hooks/usePhoneModeSync";
import { useListenOnlyRecovery } from "../../src/renderer/src/features/audio/useListenOnlyRecovery";
import { useLocalAudioTransport } from "../../src/renderer/src/hooks/useLocalAudioTransport";
import { RoomClient } from "../../src/renderer/src/features/room/roomClient";
import { useSceneAvailability } from "../../src/renderer/src/features/voice-scene/useSceneAvailability";
import "../../src/renderer/src/styles/index.css";

const initial: RoomMember[] = ["local", "friend-a", "friend-b"].map((id, index) => ({
  id,
  nickname: index ? `朋友 ${index}` : "我",
  isLocal: !index,
  isHost: !index,
  isMuted: false,
  sceneZone: `gameDesk${index + 1}` as SceneZoneId,
  presenceState: MemberPresenceState.Online,
  speakingState: MemberSpeakingState.Silent,
  volume: 1,
  connectionQuality: "excellent",
  avatarId: index === 1 ? "cat" : "fox",
  joinedAt: "2026-10-18T00:00:00Z",
}));
useRoomStore.getState().setLifecycleState(RoomLifecycleState.Open);
useRoomStore.getState().setMembers(initial);
const events = new RoomMemberEventCoordinator({
  localPeerId: "local",
  onMembers: (members) => useRoomStore.getState().setMembers(members),
  onCollection: () => {},
  onKnock: () => {},
  onReaction: () => {},
  onQuickMessage: () => {},
});
events.setMembers(initial);
const context = new AudioContext(),
  output = context.createMediaStreamDestination();
useRoomStore.getState().setLocalStream(output.stream);
let holdNetwork = false;
document.addEventListener("fixture-hold-network", () => {
  holdNetwork = true;
});
const sendReaction = RoomClient.prototype.sendSceneReaction.bind({
  memberEvents: events,
  socialTransport: {
    react: async () => {
      if (holdNetwork) await new Promise<void>(() => {});
    },
  },
} as unknown as RoomClient);
Object.assign(window, {
  availabilityFixture: {
    audio: () => ({
      isMuted: useAudioStore.getState().isMuted,
      isDeafened: useAudioStore.getState().isDeafened,
      trackEnabled: output.stream.getAudioTracks()[0]!.enabled,
    }),
  },
});
const Fixture = () => {
  usePhoneModeSync();
  useLocalAudioTransport();
  const snapshot = useRoomStore((state) => state.room.members);
  const presented = useSceneAvailability(snapshot, true, true);
  const members = snapshot
    .filter((member) => !member.isEmptySlot)
    .map((member) => presented.get(member.id) ?? member);
  const local = members.find((member) => member.isLocal);
  const muted = useAudioStore((state) => state.isMuted);
  const { toggleMicrophone } = useListenOnlyRecovery(async () => false);
  return (
    <main className="room-page" style={{ padding: 16, width: 760 }}>
      <ChatPanelHeader
        mood="idle"
        isAsking={false}
        roomAiPanel={null}
        onOpenAssistant={() => {}}
        onOpenQuickSettings={() => {}}
        presenceControls={
          <MemberAvailabilityControls
            canSend
            send={sendReaction}
            displayedChoice={local?.callModeActive ? "phone" : local?.availabilityStatus}
          />
        }
      >
        <span>快捷消息区域</span>
      </ChatPanelHeader>
      <output id="fixture-muted">{muted ? "muted" : "open"}</output>
      <button id="fixture-mic-toggle" onClick={toggleMicrophone}>
        麦克风
      </button>
      <button id="fixture-speaker-toggle" onClick={useAudioStore.getState().toggleDeafen}>
        扬声器
      </button>
      <output id="fixture-status">
        {JSON.stringify(
          members.map(({ id, sceneZone, availabilityStatus }) => ({
            id,
            sceneZone,
            availabilityStatus,
          })),
        )}
      </output>
      <button
        id="fixture-rerender"
        onClick={() => {
          events.setMembers(events.currentMembers.map((member) => ({ ...member })));
          useRoomStore.getState().setMembers(events.currentMembers);
        }}
      >
        刷新成员快照
      </button>
      <section
        style={{
          position: "relative",
          width: 720,
          height: 380,
          containerType: "size",
          marginTop: 24,
        }}
      >
        <AnimatePresence>
          {members.map((member, index) => (
            <SceneCharacter
              key={member.id}
              member={member}
              avatarId={index === 1 ? "cat" : "fox"}
              shouldReduceMotion={false}
              awayIndex={0}
              awayCount={1}
              zone={member.sceneZone ?? "gameDesk1"}
              arrivalIndex={index}
              isWelcoming={false}
              isScreenSharing={false}
            />
          ))}
        </AnimatePresence>
      </section>
    </main>
  );
};
const runtime = globalThis as typeof globalThis & { memberFixtureRoot?: Root };
runtime.memberFixtureRoot ??= createRoot(document.getElementById("root")!);
runtime.memberFixtureRoot.render(<Fixture />);
