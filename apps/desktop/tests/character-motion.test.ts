import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  planCharacterRoute,
  sceneEntryPoint,
} from "../src/renderer/src/features/voice-scene/characterMotion";
import { characterPositions, seatSlots } from "../src/renderer/src/features/voice-scene/sceneZones";
import {
  characterRouteKeyframes,
  readSceneUnit,
} from "../src/renderer/src/features/voice-scene/characterMotionRuntime";

test("adjacent top-row seat changes stay direct and last at least one second", () => {
  const route = planCharacterRoute({
    kind: "move",
    from: characterPositions.gameDesk1,
    to: characterPositions.gameDesk2,
    fromZone: "gameDesk1",
    toZone: "gameDesk2",
  });

  assert.deepEqual(route.points, [characterPositions.gameDesk1, characterPositions.gameDesk2]);
  assert.equal(route.duration >= 1, true);
  assert.equal(route.duration <= 1.3, true);
  assert.equal(route.direction, "right");
});

test("an unobstructed cross-row seat change stays direct", () => {
  const route = planCharacterRoute({
    kind: "move",
    from: characterPositions.gameDesk2,
    to: characterPositions.gameDesk4,
    fromZone: "gameDesk2",
    toZone: "gameDesk4",
  });

  assert.deepEqual(route.points, [characterPositions.gameDesk2, characterPositions.gameDesk4]);
  assert.equal(
    route.length,
    Math.hypot(
      characterPositions.gameDesk4.left - characterPositions.gameDesk2.left,
      characterPositions.gameDesk4.top - characterPositions.gameDesk2.top,
    ),
  );
  assert.equal(route.times[0], 0);
  assert.equal(route.times.at(-1), 1);
});

test("a desk-blocked seat change uses the shortest visible detour", () => {
  const route = planCharacterRoute({
    kind: "move",
    from: characterPositions.gameDesk1,
    to: characterPositions.gameDesk3,
    fromZone: "gameDesk1",
    toZone: "gameDesk3",
  });

  assert.equal(route.points.length, 4);
  assert.deepEqual(route.points[0], characterPositions.gameDesk1);
  assert.deepEqual(route.points.at(-1), characterPositions.gameDesk3);
  assert.equal(route.points[1]!.top > characterPositions.gameDesk2.top, true);
  assert.equal(route.points[2]!.top > characterPositions.gameDesk2.top, true);
  assert.equal(
    route.length > characterPositions.gameDesk3.left - characterPositions.gameDesk1.left,
    true,
  );
  assert.equal(new Set(route.points.map((point) => `${point.left}:${point.top}`)).size, 4);
  assert.equal(
    route.times.every((time, index) => index === 0 || time > route.times[index - 1]!),
    true,
  );
});

test("channel entry always begins at the visible welcome door", () => {
  const destination = characterPositions.gameDesk5;
  const route = planCharacterRoute({
    kind: "enter",
    from: sceneEntryPoint(),
    to: destination,
    toZone: "gameDesk5",
  });

  assert.deepEqual(route.points[0], { left: 9, top: 75 });
  assert.deepEqual(route.points.at(-1), destination);
  assert.equal(route.duration >= 1.5, true);
  assert.equal(route.direction, "right");
});

test("away and exit routes use only the shortest required desk detour", () => {
  const awayRoute = planCharacterRoute({
    kind: "move",
    from: characterPositions.gameDesk2,
    to: characterPositions.restroomZone,
    fromZone: "gameDesk2",
    toZone: "restroomZone",
  });
  // The raised center desk now passes the first desk on its way to the door.
  assert.equal(awayRoute.points.length, 3);
  assert.deepEqual(awayRoute.points[0], characterPositions.gameDesk2);
  assert.deepEqual(awayRoute.points.at(-1), characterPositions.restroomZone);

  const exitRoute = planCharacterRoute({
    kind: "exit",
    from: characterPositions.gameDesk4,
    to: sceneEntryPoint(),
    fromZone: "gameDesk4",
  });
  assert.deepEqual(exitRoute.points[0], characterPositions.gameDesk4);
  assert.deepEqual(exitRoute.points.at(-1), sceneEntryPoint());
  assert.equal(exitRoute.strideDurationMs >= 430, true);
  assert.equal(exitRoute.strideDurationMs <= 500, true);
});

test("every new-layout seat and door route avoids unrelated desks and progresses monotonically", () => {
  const zones = [...seatSlots.map((slot) => slot.id), "restroomZone" as const];
  for (const fromZone of zones) {
    for (const toZone of zones) {
      if (fromZone === toZone) continue;
      const route = planCharacterRoute({
        kind: "move",
        from: characterPositions[fromZone],
        to: characterPositions[toZone],
        fromZone,
        toZone,
      });
      assert.deepEqual(route.points[0], characterPositions[fromZone]);
      assert.deepEqual(route.points.at(-1), characterPositions[toZone]);
      assert.equal(
        route.times.every((time, index) => index === 0 || time > route.times[index - 1]!),
        true,
      );
      for (let segment = 1; segment < route.points.length; segment += 1) {
        const start = route.points[segment - 1]!;
        const end = route.points[segment]!;
        for (let sample = 1; sample < 100; sample += 1) {
          const x = start.left + ((end.left - start.left) * sample) / 100;
          const y = start.top + ((end.top - start.top) * sample) / 100;
          for (const desk of seatSlots.filter(
            (slot) => slot.id !== fromZone && slot.id !== toZone,
          )) {
            assert.equal(
              x > desk.left - 8.8 && x < desk.left + 8.8 && y > desk.top - 10 && y < desk.top + 9.5,
              false,
              `${fromZone} -> ${toZone} crosses ${desk.id}`,
            );
          }
        }
      }
    }
  }
});

test("an interrupted route can leave the footprint it currently occupies", () => {
  const interruptedPoint = { left: 38, top: 40 };
  const route = planCharacterRoute({
    kind: "move",
    from: interruptedPoint,
    to: characterPositions.gameDesk5,
    toZone: "gameDesk5",
  });

  assert.deepEqual(route.points[0], interruptedPoint);
  assert.deepEqual(route.points.at(-1), characterPositions.gameDesk5);
  assert.equal(route.times[0], 0);
  assert.equal(route.times.at(-1), 1);
});

test("pixel-valued animation callbacks never overwrite scene container units", () => {
  assert.equal(readSceneUnit("40cqw", 12), 40);
  assert.equal(readSceneUnit("68.9cqh", 12), 68.9);
  assert.equal(readSceneUnit(712, 40), 40);
  assert.equal(readSceneUnit("712px", 68.9), 68.9);
});

test("seat travel runs as compositor keyframes without a React frame callback", () => {
  const route = planCharacterRoute({
    kind: "move",
    from: characterPositions.gameDesk1,
    to: characterPositions.gameDesk2,
    fromZone: "gameDesk1",
    toZone: "gameDesk2",
  });
  const keyframes = characterRouteKeyframes(route);
  assert.equal(keyframes.length, route.points.length);
  assert.equal(
    keyframes[0]?.transform,
    `translate3d(${route.points[0]?.left}cqw, ${route.points[0]?.top}cqh, 0)`,
  );
  assert.equal(keyframes.at(-1)?.offset, 1);

  const source = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/SceneCharacter.tsx"),
    "utf8",
  );
  assert.equal(source.includes("useAnimationControls"), false);
  assert.equal(source.includes("onUpdate={(latest)"), false);
  assert.equal(source.includes("element.animate("), true);
  assert.equal(source.includes("readRenderedScenePosition(element, current)"), true);
});

test("only the visible walking pose reserves a compositor layer", () => {
  const styles = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/styles/parts/50-character.css"),
    "utf8",
  );

  assert.match(styles, /\.walking-animal-run-cycle-strip\s*\{[^}]*will-change:\s*auto;/s);
  assert.match(
    styles,
    /\.room-character-walking-layer\.is-active \.walking-animal-run-cycle-strip\s*\{[^}]*will-change:\s*transform;/s,
  );
  assert.match(
    readFileSync(
      path.resolve(process.cwd(), "src/renderer/src/components/room/DeskAnimalSeating.css"),
      "utf8",
    ),
    /\.room-character-visual-layer:not\(\.is-active\)[\s\S]*animation-play-state:\s*paused !important;/,
  );
});

test("character pose handoff swaps silhouettes once inside a continuous body motion", () => {
  const source = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/SceneCharacter.tsx"),
    "utf8",
  );
  const styles = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/DeskAnimalSeating.css"),
    "utf8",
  );

  assert.match(source, /const activeCharacterPose\s*=\s*isWalkingVisual[\s\S]*?"away";/);
  assert.equal((source.match(/activeCharacterPose === "walking"/g) ?? []).length, 1);
  assert.equal((source.match(/activeCharacterPose === "seated"/g) ?? []).length, 1);
  assert.equal((source.match(/activeCharacterPose === "away"/g) ?? []).length, 1);
  assert.match(styles, /\.room-character-pose-stack\s*\{[^}]*isolation: isolate;/);
  assert.match(styles, /\[data-seat-motion\]\s*\{[^}]*animation-name: seat-body-settle;/);
  assert.match(
    styles,
    /@keyframes seat-walk-pose\s*\{\s*0%\s*\{\s*opacity: 1;\s*\}\s*50%,\s*100%\s*\{\s*opacity: 0;/,
  );
  assert.match(
    styles,
    /@keyframes seat-rest-pose\s*\{\s*0%\s*\{\s*opacity: 0;\s*\}\s*50%,\s*100%\s*\{\s*opacity: 1;/,
  );
  assert.doesNotMatch(source, /SeatTurnArt|data-authored-turn/);
  assert.doesNotMatch(
    readFileSync(
      path.resolve(process.cwd(), "src/renderer/src/styles/parts/50-character.css"),
      "utf8",
    ),
    /desk-character-arrive/,
  );
});

test("idle characters share one room scheduler capped at two simultaneous actions", () => {
  const characterSource = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/SceneCharacter.tsx"),
    "utf8",
  );
  const islandSource = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/TeamIsland.tsx"),
    "utf8",
  );
  const schedulerSource = readFileSync(
    path.resolve(
      process.cwd(),
      "src/renderer/src/features/voice-scene/useCoordinatedIdleActions.ts",
    ),
    "utf8",
  );
  assert.equal(islandSource.includes("useCoordinatedIdleActions"), true);
  assert.match(characterSource, /idleAction=\{hasDeskStatus \? "none" : idleAction\}/);
  assert.equal(schedulerSource.includes('document.visibilityState === "hidden"'), true);
  assert.equal(schedulerSource.includes("2 - active.size"), true);
  assert.equal(schedulerSource.includes("setIdleAction(nextAction)"), false);
});

test("channel exit continues from the rendered position without a fixed stand-up pause", () => {
  const source = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/SceneCharacter.tsx"),
    "utf8",
  );
  const leaveStart = source.indexOf("const leave = async () => {");
  const leaveEnd = source.indexOf("void leave().catch(", leaveStart);
  const leaveFlow = source.slice(leaveStart, leaveEnd);

  assert.equal(leaveStart >= 0 && leaveEnd > leaveStart, true);
  assert.equal(leaveFlow.includes('setMotionPhase("leaving")'), true);
  assert.equal(leaveFlow.includes("waitForMotionPhase(220)"), false);
  assert.equal(leaveFlow.includes("characterRouteKeyframes(route, true)"), true);
});
