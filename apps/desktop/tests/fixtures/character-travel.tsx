/* eslint-disable no-console -- Emits structured results to the Electron test harness. */
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence } from "framer-motion";
import {
  BUILT_IN_AVATAR_IDS,
  isBuiltInAvatarId,
  MemberSpeakingState,
  type BuiltInAvatarId,
  type RoomMember,
  type SceneZoneId,
} from "@private-voice/shared";
import { SceneCharacter } from "../../src/renderer/src/components/room/SceneCharacter";
import { SceneWelcomeDoor } from "../../src/renderer/src/components/room/SceneWelcomeDoor";
import "../../src/renderer/src/components/room/RoomEnvironment.css";
import {
  readRenderedScenePosition,
  readSeatMotionProgress,
} from "../../src/renderer/src/features/voice-scene/characterMotionRuntime";
import "../../src/renderer/src/styles/index.css";

const member = {
  id: "test",
  nickname: "Test",
  isLocal: true,
  volume: 1,
  speakingState: MemberSpeakingState.Silent,
  joinedAt: "2026-09-16",
} as RoomMember;
const params = new URLSearchParams(location.search);
const requestedAvatar = params.get("avatar");
const initialAvatar = isBuiltInAvatarId(requestedAvatar) ? requestedAvatar : "fox";
const lighting = params.get("lighting") === "night" ? "night" : "day";
if (params.has("allSeats")) document.documentElement.classList.add("is-app-window-focused");
const Harness = () => {
  const [avatarId, setAvatar] = useState<BuiltInAvatarId>(initialAvatar);
  const [zone, setZone] = useState<SceneZoneId>("gameDesk1");
  const [present, setPresent] = useState(true);
  const [, rerender] = useState(0);
  Object.assign(window, {
    travel: {
      setAvatar,
      setZone,
      setPresent,
      rerender: () => rerender((n) => n + 1),
      read: () =>
        readRenderedScenePosition(document.querySelector(".scene-character-motion")!, {
          left: -999,
          top: -999,
        }),
    },
  });
  return (
    <div
      id="stage"
      className={params.has("allSeats") ? "team-island" : undefined}
      style={{
        position: "relative",
        width: 1000,
        height: 700,
        containerType: "size",
        transform: "scale(.8)",
        transformOrigin: "top left",
      }}
    >
      <style>{`.scene-character-motion { position: absolute; } .room-character-sprite { position: relative; } .scene-service-zone {position:absolute;transform:translate(-50%,-50%);}`}</style>
      {params.has("allSeats") ? (
        <div className="room-environment" data-light={lighting} style={{ display: "none" }} />
      ) : null}
      <SceneWelcomeDoor memberKeys={present ? "local-member" : ""} motionEnabled={true} />
      <AnimatePresence>
        {present && (
          <SceneCharacter
            key="test"
            member={member}
            avatarId={avatarId}
            shouldReduceMotion={false}
            zone={zone}
            awayIndex={0}
            awayCount={1}
            arrivalIndex={0}
            isWelcoming={false}
            isScreenSharing={false}
            onSettled={(_id, settled) => (document.body.dataset.settled = settled)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Harness />
  </StrictMode>,
);

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const waitFor = async (check: () => boolean, name: string) => {
  const deadline = performance.now() + 8000;
  while (!check()) {
    if (performance.now() > deadline) throw new Error(name);
    await delay(25);
  }
};
const api = () =>
  (
    window as unknown as {
      travel: {
        setAvatar: (avatar: BuiltInAvatarId) => void;
        setZone: (zone: SceneZoneId) => void;
        setPresent: (value: boolean) => void;
        rerender: () => void;
        read: () => { left: number; top: number };
      };
    }
  ).travel;
const settled = (zone: string) => document.body.dataset.settled === zone;

const verifyAllSeating = async () => {
  const results = [];
  const expectedFilter =
    lighting === "night" ? "brightness(0.88) saturate(0.91)" : "brightness(1) saturate(1)";
  let target: SceneZoneId = "gameDesk1";
  await waitFor(() => settled(target), "first seat settled");
  for (const avatar of BUILT_IN_AVATAR_IDS) {
    api().setAvatar(avatar);
    await waitFor(() => {
      const desk = document.querySelector(`.desk-animal[data-avatar-id="${avatar}"]`);
      const actor = desk?.closest(".scene-character-motion");
      return (
        !!actor &&
        [...actor.querySelectorAll<HTMLImageElement>(".room-character-pose-stack img")].every(
          (image) => image.complete && image.naturalWidth > 0,
        )
      );
    }, `${avatar} pose images loaded`);

    const sample = () => ({
      frames: 0,
      bodySamples: new Set<string>(),
      silhouettes: [] as string[],
      invalidLayers: 0,
    });
    const phases = { stand: sample(), sit: sample() };
    const filters = new Set<string>();
    let frame: number;
    const read = () => {
      frame = requestAnimationFrame(read);
      const stack = document.querySelector<HTMLElement>(".room-character-pose-stack");
      if (!stack) return;
      filters.add(getComputedStyle(stack).filter);
      for (const layer of stack.children) {
        const style = getComputedStyle(layer);
        if (style.filter !== "none" && Number(style.opacity) > 0.05) filters.add(style.filter);
      }
      const phase = stack?.dataset.seatMotion;
      if (phase !== "stand" && phase !== "sit") return;
      const phaseSamples = phases[phase];
      const layers = [...stack.children].flatMap((layer) => {
        const style = getComputedStyle(layer);
        const art = layer.querySelector(".desk-animal, .walking-animal");
        const artOpacity = art ? Number(getComputedStyle(art).opacity) : 1;
        if (Number(style.opacity) * artOpacity <= 0.05) return [];
        return [
          {
            opacity: Number(style.opacity) * artOpacity,
            walking: layer.classList.contains("room-character-walking-layer"),
          },
        ];
      });
      phaseSamples.frames++;
      phaseSamples.bodySamples.add(getComputedStyle(stack).transform);
      if (layers.length !== 1 || layers[0]!.opacity < 0.96) {
        phaseSamples.invalidLayers++;
        return;
      }
      const current = layers[0]!.walking ? "walk" : "rest";
      if (phaseSamples.silhouettes.at(-1) !== current) phaseSamples.silhouettes.push(current);
    };
    frame = requestAnimationFrame(read);
    target = target === "gameDesk1" ? "gameDesk2" : "gameDesk1";
    delete document.body.dataset.settled;
    api().setZone(target);
    try {
      await waitFor(() => settled(target), `${avatar} seat change completed`);
    } finally {
      cancelAnimationFrame(frame);
    }
    if (filters.size !== 1 || !filters.has(expectedFilter)) {
      throw new Error(`${avatar} changed lighting while moving in ${lighting}: ${[...filters]}`);
    }
    for (const [phase, value] of Object.entries(phases)) {
      if (
        value.bodySamples.size < 4 ||
        value.invalidLayers ||
        value.silhouettes.join(",") !== (phase === "stand" ? "rest,walk" : "walk,rest")
      )
        throw new Error(
          `${avatar} ${phase}: ${JSON.stringify({ ...value, bodySamples: value.bodySamples.size })}`,
        );
    }
    results.push({
      avatar,
      standSamples: phases.stand.bodySamples.size,
      sitSamples: phases.sit.bodySamples.size,
      poseSwaps: [phases.stand.silhouettes, phases.sit.silhouettes],
      lighting,
    });
  }
  return results;
};

// Renderer-local timing avoids automation IPC latency changing interruptions.
const verify = async () => {
  const startedAt = performance.now();
  const doorOpen = () =>
    document.querySelector(".scene-welcome-door")?.classList.contains("is-open");
  await waitFor(() => Boolean(doorOpen()), "door opens for arrival");
  await waitFor(
    () =>
      [...document.querySelectorAll<HTMLImageElement>(".scene-welcome-door img")].every(
        (image) => image.complete && image.naturalWidth > 0,
      ),
    "door image loads",
  );
  const doorBounds = document.querySelector(".scene-welcome-door-art")!.getBoundingClientRect();
  if (doorBounds.width < 40 || doorBounds.height < 80)
    throw new Error(`door layout: ${JSON.stringify(doorBounds)}`);
  await waitFor(
    () =>
      Number(getComputedStyle(document.querySelector(".scene-welcome-door-hall")!).opacity) > 0.95,
    "door visually opens",
  );
  console.info("DOOR_PREVIEW");
  await waitFor(() => settled("gameDesk1"), "entry");
  const point = api().read();
  if (Math.abs(point.left - 28) > 0.05 || Math.abs(point.top - 38) > 0.05) {
    throw new Error(`scaled position: ${JSON.stringify(point)}`);
  }
  // A compositor or style reset can leave an otherwise visible, idle character
  // at the door. The watchdog must check its position, not just opacity/phase.
  await delay(4600); // Also recover a reset that happens after the first watchdog check.
  const stuckElement = document.querySelector<HTMLElement>(".scene-character-motion")!;
  stuckElement.style.transform = "translate3d(8cqw, 70cqh, 0)";
  await waitFor(() => {
    const recovered = api().read();
    return Math.abs(recovered.left - 28) < 0.1 && Math.abs(recovered.top - 38) < 0.1;
  }, "visible character stuck at entry");
  await waitFor(() => !doorOpen(), "door closes after arrival in StrictMode");
  await waitFor(
    () =>
      [...document.querySelectorAll<HTMLImageElement>(".room-character-visual-layer img")].every(
        (image) => image.complete && image.naturalWidth > 0,
      ),
    "character pose images load",
  );
  let poseFrames = 0;
  let satDown = false;
  let stoodUp = false;
  let poseError = "";
  let observePoses = true;
  const checkPoseFrame = () => {
    if (!observePoses) return;
    const layers = [...document.querySelectorAll<HTMLElement>(".room-character-pose-stack > *")];
    if (layers.length) {
      const opacity = layers.map((layer) => Number(getComputedStyle(layer).opacity));
      if (opacity.reduce((sum, value) => sum + value, 0) < 0.92) {
        poseError ||= `pose disappearance: ${opacity.join(", ")}`;
      }
      poseFrames++;
    }
    const pose = document.querySelector<HTMLElement>(".room-character-pose-stack");
    stoodUp ||= pose?.dataset.seatMotion === "stand";
    satDown ||= pose?.dataset.seatMotion === "sit";
    requestAnimationFrame(checkPoseFrame);
  };
  requestAnimationFrame(checkPoseFrame);
  for (const target of [
    "gameDesk2",
    "restroomZone",
    "gameDesk5",
    "gameDesk3",
    "restroomZone",
    "gameDesk1",
  ] as const) {
    delete document.body.dataset.settled;
    api().setZone(target);
    for (let i = 0; i < 12; i++) {
      await delay(30);
      api().rerender();
    }
    await waitFor(() => settled(target), `travel ${target}`);
    if (doorOpen()) throw new Error("seat/status updates reopened the door");
  }
  for (const target of [
    "gameDesk2",
    "restroomZone",
    "gameDesk4",
    "gameDesk3",
    "restroomZone",
  ] as const) {
    delete document.body.dataset.settled;
    api().setZone(target);
    await delay(90);
  }
  await waitFor(() => settled("restroomZone"), "interrupted travel");
  const element = document.querySelector<HTMLElement>(".scene-character-motion")!;
  delete document.body.dataset.settled;
  api().setZone("gameDesk5");
  let sitProgress = 0;
  await waitFor(() => {
    if (element.dataset.motionPhase !== "sitting") return false;
    sitProgress = readSeatMotionProgress(element) ?? 0;
    return sitProgress >= 0.45 && sitProgress <= 0.75;
  }, "retarget while sitting");
  api().setZone("gameDesk3");
  await waitFor(() => element.dataset.motionPhase === "standing-up", "sit reverses into a stand");
  const reversedProgress = readSeatMotionProgress(element) ?? 0;
  if (reversedProgress > sitProgress + 0.14 || reversedProgress < sitProgress - 0.34)
    throw new Error(`seat reversal jumped from ${sitProgress} to ${reversedProgress}`);
  await waitFor(() => settled("gameDesk3"), "retargeted seat settles");
  const animate = element.animate;
  element.animate = function () {
    this.animate = animate;
    throw new Error("Injected animation failure");
  };
  delete document.body.dataset.settled;
  api().setZone("gameDesk4");
  await waitFor(
    () => settled("gameDesk4") && element.dataset.motionPhase === "idle",
    "failure recovery",
  );
  observePoses = false;
  if (poseError || poseFrames < 10) throw new Error(poseError || "too few pose frames sampled");
  if (!satDown || !stoodUp) throw new Error("Incomplete stand and sit transitions");

  // A member can reconnect under the same scene identity before their exit
  // finishes. A late exit callback must not remove the returning character.
  api().setPresent(false);
  await delay(120);
  delete document.body.dataset.settled;
  api().setPresent(true);
  await waitFor(() => settled("gameDesk4"), "quick reconnect settles");
  await delay(2500);
  if (!document.querySelector(".scene-character-motion"))
    throw new Error("reconnected member removed");
  await waitFor(() => !doorOpen(), "door closes after reconnect");

  api().setPresent(false);
  await waitFor(() => Boolean(doorOpen()), "door opens for departure");
  // Room state (speaking, ping, chat, etc.) continues to refresh during exit.
  // This must not keep restarting the exiting character at the door.
  const refresh = window.setInterval(() => api().rerender(), 100);
  try {
    await waitFor(() => !document.querySelector(".scene-character-motion"), "exit during refresh");
  } finally {
    window.clearInterval(refresh);
  }
  await waitFor(() => !doorOpen(), "door closes after departure");
  return {
    elapsedMs: Math.round(performance.now() - startedAt),
    scaledPosition: point,
    completedRoutes: 6,
    interruptions: 5,
    sitRetargeted: true,
    poseFrames,
    avatarId: initialAvatar,
    satDown,
    stoodUp,
    failureRecovery: true,
    quickReconnect: true,
    exit: true,
    welcomeDoor: true,
  };
};
void (params.has("allSeats") ? verifyAllSeating() : verify()).then(
  (result) => console.info(`MOTION_RESULT:${JSON.stringify(result)}`),
  (error) => console.error(`MOTION_FAILURE:${String(error)}`),
);
