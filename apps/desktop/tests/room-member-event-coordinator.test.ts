import assert from "node:assert/strict";
import test from "node:test";

import {
  MemberPresenceState,
  MemberSpeakingState,
  type ChatMessage,
  type RoomMember,
  type SceneReaction,
} from "@private-voice/shared";

import { RoomMemberEventCoordinator } from "../src/renderer/src/features/room/RoomMemberEventCoordinator";
import {
  decodeQuickMessageControlTarget,
  encodeQuickMessageControlTarget,
} from "../src/renderer/src/features/chat/quickReplies";
import { isSignalEnvelope } from "@private-voice/signaling";
import {
  greetingTarget,
  KNOCK_COOLDOWN_MS,
  ROOM_BALL_IMPACT_MS,
  tossTarget,
} from "../src/renderer/src/features/voice-scene/roomGestures";

const createMember = (
  id: string,
  isLocal: boolean,
  sceneZone: RoomMember["sceneZone"],
): RoomMember => ({
  id,
  nickname: id,
  isHost: isLocal,
  isLocal,
  isMuted: false,
  activity: "idle",
  sceneZone,
  presenceState: MemberPresenceState.Online,
  speakingState: MemberSpeakingState.Silent,
  volume: 1,
  joinedAt: "2026-08-15T00:00:00.000Z",
  connectionQuality: "excellent",
});

test("greetings preview before the echo and notify only the addressed friend", () => {
  const members = [
    createMember("sender", false, "gameDesk1"),
    createMember("friend", false, "gameDesk2"),
    createMember("observer", false, "gameDesk3"),
  ];
  const makeClient = (localPeerId: string) => {
    const reactions: SceneReaction[] = [];
    const notifications: string[] = [];
    const coordinator = new RoomMemberEventCoordinator({
      localPeerId,
      onMembers: () => undefined,
      onCollection: () => undefined,
      onKnock: () => undefined,
      onReaction: (reaction) => reactions.push(reaction),
      onGreeting: (member) => notifications.push(member.id),
      onQuickMessage: () => undefined,
    });
    coordinator.setMembers(members);
    return { coordinator, reactions, notifications };
  };
  const sender = makeClient("sender");
  const friend = makeClient("friend");
  const observer = makeClient("observer");
  const targetPeerId = greetingTarget("friend");
  const greeting = {
    type: "scene_reaction",
    roomId: "main",
    peerId: "sender",
    targetPeerId,
    emoji: "👍",
    createdAt: "2026-08-01T00:00:00.000Z",
  } as const;
  assert.ok(isSignalEnvelope(greeting));
  sender.coordinator.previewGreeting(targetPeerId, "👍");
  assert.equal(sender.reactions.length, 1);
  for (const client of [sender, friend, observer]) {
    client.coordinator.handleReaction(greeting);
    client.coordinator.handleReaction(greeting);
    assert.equal(client.reactions.length, 1);
    assert.ok(Math.abs(Date.now() - Date.parse(client.reactions[0]!.createdAt)) < 1000);
  }
  assert.deepEqual(friend.notifications, ["sender"]);
  assert.deepEqual(sender.notifications, []);
  assert.deepEqual(observer.notifications, []);
  friend.coordinator.handleReaction({ ...greeting, peerId: "departed" });
  friend.coordinator.handleReaction({ ...greeting, peerId: "friend" });
  assert.equal(friend.reactions.length, 1);
});

test("a ball hit uses the knock callback for the sender and target while everyone sees the toss", () => {
  const members = [
    createMember("sender", false, "gameDesk1"),
    createMember("target", false, "gameDesk2"),
    createMember("observer", false, "gameDesk3"),
  ];
  const createClient = (localPeerId: string) => {
    const knocks: Array<[ChatMessage, number | undefined]> = [];
    const reactions: SceneReaction[] = [];
    const coordinator = new RoomMemberEventCoordinator({
      localPeerId,
      onMembers: () => undefined,
      onCollection: () => undefined,
      onKnock: (message, delay) => knocks.push([message, delay]),
      onReaction: (reaction) => reactions.push(reaction),
      onQuickMessage: () => undefined,
    });
    coordinator.setMembers(members);
    return { coordinator, knocks, reactions };
  };
  const sender = createClient("sender");
  const target = createClient("target");
  const observer = createClient("observer");
  const sentAt = Date.UTC(2026, 10, 28);
  const toss = {
    type: "scene_reaction",
    roomId: "main",
    peerId: "sender",
    targetPeerId: tossTarget("target"),
    emoji: "👍",
    createdAt: new Date(sentAt).toISOString(),
  } as const;
  assert.ok(isSignalEnvelope(toss));
  for (const client of [sender, target, observer]) {
    client.coordinator.handleReaction(toss);
    assert.equal(client.reactions.length, 1);
  }
  assert.equal(sender.knocks[0]?.[0].content, "你敲了敲 target");
  assert.equal(sender.knocks[0]?.[0].isLocal, true);
  assert.equal(target.knocks[0]?.[0].content, "sender 敲了敲你");
  assert.equal(target.knocks[0]?.[0].isLocal, false);
  assert.equal(target.knocks[0]?.[1], ROOM_BALL_IMPACT_MS);
  assert.equal(observer.knocks.length, 0);

  target.coordinator.handleReaction(toss);
  target.coordinator.handleReaction({ ...toss, createdAt: new Date(sentAt + 1000).toISOString() });
  assert.equal(target.knocks.length, 1);
  target.coordinator.handleKnock({
    type: "knock_event",
    roomId: "main",
    peerId: "sender",
    nickname: "sender",
    createdAt: new Date(sentAt + KNOCK_COOLDOWN_MS).toISOString(),
  });
  assert.equal(target.knocks[1]?.[0].content, "sender 敲了一下");
  assert.equal(target.knocks[1]?.[1], undefined);
  const next = { ...toss, createdAt: new Date(sentAt + 2 * KNOCK_COOLDOWN_MS).toISOString() };
  target.coordinator.handleReaction({ ...next, targetPeerId: tossTarget("sender") });
  target.coordinator.handleReaction({ ...next, peerId: "departed" });
  target.coordinator.handleReaction({
    ...toss,
    createdAt: new Date(sentAt + KNOCK_COOLDOWN_MS + 1000).toISOString(),
  });
  assert.equal(target.knocks.length, 2);
  target.coordinator.handleReaction(next);
  assert.equal(target.knocks.length, 3);
});

test("remote member events cannot replay the local member's previous seat", () => {
  const snapshots: RoomMember[][] = [];
  const coordinator = new RoomMemberEventCoordinator({
    localPeerId: "local",
    onMembers: (members) => snapshots.push(members),
    onCollection: () => undefined,
    onKnock: () => undefined,
    onReaction: () => undefined,
    onQuickMessage: () => undefined,
  });

  coordinator.setMembers([
    createMember("local", true, "gameDesk1"),
    createMember("remote", false, "gameDesk2"),
  ]);
  coordinator.updateLocalPresence(false, "idle", "gameDesk3");

  coordinator.handleMemberState({
    type: "member_state",
    roomId: "main",
    peerId: "remote",
    isSpeaking: true,
  });

  assert.equal(snapshots.at(-1)?.find((member) => member.isLocal)?.sceneZone, "gameDesk3");
});

test("the server can still authoritatively resolve a local seat conflict", () => {
  const snapshots: RoomMember[][] = [];
  const coordinator = new RoomMemberEventCoordinator({
    localPeerId: "local",
    onMembers: (members) => snapshots.push(members),
    onCollection: () => undefined,
    onKnock: () => undefined,
    onReaction: () => undefined,
    onQuickMessage: () => undefined,
  });

  coordinator.setMembers([createMember("local", true, "gameDesk1")]);
  coordinator.updateLocalPresence(false, "idle", "gameDesk3");
  coordinator.handleMemberState({
    type: "member_state",
    roomId: "main",
    peerId: "local",
    sceneZone: "gameDesk4",
  });

  assert.equal(snapshots.at(-1)?.find((member) => member.isLocal)?.sceneZone, "gameDesk4");
});

test("a delayed away echo and a full snapshot cannot undo manual return", () => {
  const coordinator = new RoomMemberEventCoordinator({
    localPeerId: "local",
    onMembers: () => undefined,
    onCollection: () => undefined,
    onKnock: () => undefined,
    onReaction: () => undefined,
    onQuickMessage: () => undefined,
  });
  coordinator.setMembers([createMember("local", true, "restroomZone")]);
  coordinator.updateLocalPresence(false, "idle", "gameDesk3");
  coordinator.handleMemberState({
    type: "member_state",
    roomId: "main",
    peerId: "local",
    sceneZone: "restroomZone",
    activity: "restroom",
  });
  assert.equal(coordinator.currentMembers[0]?.sceneZone, "gameDesk3");
  coordinator.setMembers([createMember("local", true, "restroomZone")]);
  assert.equal(coordinator.currentMembers[0]?.sceneZone, "gameDesk3");
  coordinator.updateLocalPresence(false, "restroom", "restroomZone");
  coordinator.handleMemberState({
    type: "member_state",
    roomId: "main",
    peerId: "local",
    sceneZone: "restroomZone",
    activity: "restroom",
  });
  assert.equal(coordinator.currentMembers[0]?.sceneZone, "restroomZone");
});

test("music toggle controls ignore local echoes and reach remote listeners", () => {
  const controls: Array<{ presetId: string; peerId: string }> = [];
  const coordinator = new RoomMemberEventCoordinator({
    localPeerId: "local",
    onMembers: () => undefined,
    onCollection: () => undefined,
    onKnock: () => undefined,
    onReaction: () => undefined,
    onQuickMessage: () => undefined,
    onQuickMessageControl: ({ presetId, peerId }) => controls.push({ presetId, peerId }),
  });
  const musicPresetId = "music-delta-出泪小曲";
  const targetPeerId = encodeQuickMessageControlTarget(musicPresetId);
  assert.match(targetPeerId, /^[A-Za-z0-9._:-]+$/);
  assert.deepEqual(decodeQuickMessageControlTarget(targetPeerId), {
    presetId: musicPresetId,
    control: "toggle",
  });
  assert.equal(
    isSignalEnvelope({
      type: "scene_reaction",
      roomId: "main",
      peerId: "local",
      targetPeerId,
      emoji: "👍",
      createdAt: "2026-08-27T00:00:00.000Z",
    }),
    true,
  );

  coordinator.handleReaction({
    type: "scene_reaction",
    roomId: "main",
    peerId: "local",
    targetPeerId,
    emoji: "👍",
    createdAt: "2026-08-27T00:00:00.000Z",
  });
  coordinator.handleReaction({
    type: "scene_reaction",
    roomId: "main",
    peerId: "remote",
    targetPeerId,
    emoji: "👍",
    createdAt: "2026-08-27T00:00:01.000Z",
  });

  assert.deepEqual(controls, [{ presetId: musicPresetId, peerId: "remote" }]);
});

test("a delayed seated echo cannot undo manual away while mute has already applied", () => {
  const coordinator = new RoomMemberEventCoordinator({
    localPeerId: "local",
    onMembers: () => {},
    onCollection: () => {},
    onKnock: () => {},
    onReaction: () => {},
    onQuickMessage: () => {},
  });
  coordinator.setMembers([createMember("local", true, "gameDesk1")]);
  coordinator.updateLocalPresence(false, "restroom", "restroomZone");
  coordinator.handleMemberState({
    type: "member_state",
    roomId: "main",
    peerId: "local",
    sceneZone: "gameDesk1",
    activity: "gaming",
    isMuted: true,
  });
  assert.equal(coordinator.currentMembers[0]?.sceneZone, "restroomZone");
  assert.equal(coordinator.currentMembers[0]?.activity, "restroom");
  assert.equal(coordinator.currentMembers[0]?.isMuted, true);
});

test("persistent availability survives snapshots, clears on return, and never creates a reaction", () => {
  let reactions = 0;
  const coordinator = new RoomMemberEventCoordinator({
    localPeerId: "local",
    onMembers: () => {},
    onCollection: () => {},
    onKnock: () => {},
    onReaction: () => {
      reactions++;
    },
    onQuickMessage: () => {},
  });
  coordinator.setMembers([
    createMember("local", true, "gameDesk1"),
    createMember("remote", false, "restroomZone"),
  ]);
  const control = {
    type: "scene_reaction" as const,
    roomId: "main",
    peerId: "remote",
    emoji: "👍" as const,
    createdAt: new Date().toISOString(),
    targetPeerId: "shanghao-status:v1:eating",
  };
  assert.equal(isSignalEnvelope(control), true);
  coordinator.handleReaction(control);
  assert.equal(coordinator.currentMembers[1]?.availabilityStatus, "eating");
  coordinator.setMembers([
    createMember("local", true, "gameDesk1"),
    createMember("remote", false, "restroomZone"),
  ]);
  assert.equal(coordinator.currentMembers[1]?.availabilityStatus, "eating");
  coordinator.handleReaction({ ...control, targetPeerId: "shanghao-status:v1:available" });
  assert.equal(coordinator.currentMembers[1]?.availabilityStatus, undefined);
  coordinator.handleReaction(control);
  coordinator.setMembers([createMember("local", true, "gameDesk1")]);
  coordinator.setMembers([createMember("remote", false, "gameDesk2")]);
  assert.equal(coordinator.currentMembers[0]?.availabilityStatus, undefined);
  assert.equal(reactions, 0);
});

test("local availability publishes immediately without a server echo and delayed echoes cannot undo newer choices", () => {
  const snapshots: RoomMember[][] = [];
  const coordinator = new RoomMemberEventCoordinator({
    localPeerId: "local",
    onMembers: (members) => snapshots.push(members),
    onCollection: () => {},
    onKnock: () => {},
    onReaction: () => {},
    onQuickMessage: () => {},
  });
  coordinator.setMembers([
    createMember("local", true, "gameDesk1"),
    createMember("remote", false, "gameDesk2"),
  ]);
  coordinator.updateLocalAvailability("eating");
  assert.equal(snapshots.at(-1)?.[0]?.availabilityStatus, "eating");
  coordinator.updateLocalAvailability("restroom");
  coordinator.handleReaction({
    type: "scene_reaction",
    roomId: "main",
    peerId: "local",
    targetPeerId: "shanghao-status:v1:eating",
    emoji: "👍",
    createdAt: new Date().toISOString(),
  });
  assert.equal(coordinator.currentMembers[0]?.availabilityStatus, "restroom");
  coordinator.setMembers([
    createMember("local", true, "gameDesk1"),
    createMember("remote", false, "gameDesk2"),
  ]);
  assert.equal(coordinator.currentMembers[0]?.availabilityStatus, "restroom");
  coordinator.updateLocalAvailability(undefined);
  coordinator.handleReaction({
    type: "scene_reaction",
    roomId: "main",
    peerId: "local",
    targetPeerId: "shanghao-status:v1:restroom",
    emoji: "👍",
    createdAt: new Date().toISOString(),
  });
  assert.equal(coordinator.currentMembers[0]?.availabilityStatus, undefined);
  coordinator.handleReaction({
    type: "scene_reaction",
    roomId: "main",
    peerId: "remote",
    targetPeerId: "shanghao-status:v1:away",
    emoji: "👍",
    createdAt: new Date().toISOString(),
  });
  assert.equal(coordinator.currentMembers[1]?.availabilityStatus, "away");
});
