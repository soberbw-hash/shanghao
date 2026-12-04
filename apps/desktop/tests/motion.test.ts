import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { readRendererCss } from "./helpers/read-renderer-css";

const packagePath = path.resolve(process.cwd(), "package.json");
const homePath = path.resolve(process.cwd(), "src/renderer/src/pages/HomePage.tsx");
const roomPath = path.resolve(process.cwd(), "src/renderer/src/pages/RoomPage.tsx");
const overlayPath = path.resolve(process.cwd(), "src/renderer/src/pages/OverlayPage.tsx");
const roomDockPath = path.resolve(process.cwd(), "src/renderer/src/components/room/RoomDock.tsx");
const roomOverlaysPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/room/RoomOverlays.tsx",
);
const settingsPath = path.resolve(process.cwd(), "src/renderer/src/pages/SettingsPage.tsx");
const chatPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/chat/TemporaryChatPanel.tsx",
);
const islandPath = path.resolve(process.cwd(), "src/renderer/src/components/room/TeamIsland.tsx");
const sceneCharacterPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/room/SceneCharacter.tsx",
);
const sceneCharacterLabelPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/room/SceneCharacterLabel.tsx",
);
const characterRuntimePath = path.resolve(
  process.cwd(),
  "src/renderer/src/features/voice-scene/characterMotionRuntime.ts",
);
const characterPersonalityPath = path.resolve(
  process.cwd(),
  "src/renderer/src/features/voice-scene/characterPersonality.ts",
);
const animalPath = path.resolve(process.cwd(), "src/renderer/src/components/room/AnimalSprite.tsx");
const deskAnimalPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/room/DeskAnimalSprite.tsx",
);
const hookPath = path.resolve(process.cwd(), "src/renderer/src/hooks/usePrefersReducedMotion.ts");
const appStorePath = path.resolve(process.cwd(), "src/renderer/src/store/appStore.ts");
const startupPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/status/StartupSplashPage.tsx",
);
const bootstrapPath = path.resolve(process.cwd(), "src/renderer/src/hooks/useAppBootstrap.ts");
const rendererHtmlPath = path.resolve(process.cwd(), "src/renderer/index.html");
const mainWindowPath = path.resolve(process.cwd(), "src/main/window.ts");
const appPath = path.resolve(process.cwd(), "src/renderer/src/app/App.tsx");
const motionSystemPath = path.resolve(
  process.cwd(),
  "src/renderer/src/features/motion/motionSystem.ts",
);
const motionPresetsPath = path.resolve(
  process.cwd(),
  "src/renderer/src/features/motion/motionPresets.ts",
);
const toastRegionPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/layout/ToastRegion.tsx",
);
const sharedButtonPath = path.resolve(process.cwd(), "../../packages/ui/src/components/Button.tsx");
const animatedIconPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/icons/AnimatedControlIcon.tsx",
);
const morphingIconPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/icons/MorphingIcon.tsx",
);
const onboardingModalPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/status/OnboardingModal.tsx",
);
const reconnectOverlayPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/status/ReconnectOverlay.tsx",
);
const updateModalPath = path.resolve(
  process.cwd(),
  "src/renderer/src/components/status/UpdateModal.tsx",
);

test("gsap motion is scoped to intentional surfaces with the full visual presentation", () => {
  const packageJson = JSON.parse(readFileSync(packagePath, "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const homeSource = readFileSync(homePath, "utf8");
  const roomSource = readFileSync(roomPath, "utf8");
  const settingsSource = readFileSync(settingsPath, "utf8");
  const chatSource = readFileSync(chatPath, "utf8");
  const islandSource = readFileSync(islandPath, "utf8");
  const knockMotionSource = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/features/voice-scene/useRoomKnockMotion.ts"),
    "utf8",
  );
  const sceneCharacterSource = readFileSync(sceneCharacterPath, "utf8");
  const sceneCharacterLabelSource = readFileSync(sceneCharacterLabelPath, "utf8");
  const characterRuntimeSource = readFileSync(characterRuntimePath, "utf8");
  const characterPersonalitySource = readFileSync(characterPersonalityPath, "utf8");
  const animalSource = readFileSync(animalPath, "utf8");
  const deskAnimalSource = readFileSync(deskAnimalPath, "utf8");
  const hookSource = readFileSync(hookPath, "utf8");
  const stylesSource = readRendererCss();
  assert.match(
    stylesSource,
    /html:not\(\.is-app-window-focused\) \.team-island \*[\s\S]*animation-play-state:\s*paused !important;/,
  );
  const appStoreSource = readFileSync(appStorePath, "utf8");
  const appSource = readFileSync(appPath, "utf8");
  const sharedButtonSource = readFileSync(sharedButtonPath, "utf8");
  const animatedIconSource = readFileSync(animatedIconPath, "utf8");
  const morphingIconSource = readFileSync(morphingIconPath, "utf8");
  const motionPresetsSource = readFileSync(motionPresetsPath, "utf8");
  const toastRegionSource = readFileSync(toastRegionPath, "utf8");

  for (const avatarId of ["fox", "cat", "duck", "panda", "corgi"]) {
    const runCyclePath = path.resolve(
      process.cwd(),
      `src/renderer/src/assets/avatars/run-cycles-v2/${avatarId}.png`,
    );
    assert.equal(existsSync(runCyclePath), true);
    const png = readFileSync(runCyclePath);
    assert.equal(png.subarray(1, 4).toString("ascii"), "PNG");
    assert.equal(png.readUInt32BE(16), 16 * 256);
    assert.equal(png.readUInt32BE(20), 256);
  }

  assert.match(packageJson.dependencies?.gsap ?? "", /^\^3\./);
  assert.equal(homeSource.includes('from "gsap"'), true);
  assert.equal(roomSource.includes('from "gsap"'), false);
  assert.equal(settingsSource.includes('from "gsap"'), false);
  assert.equal(chatSource.includes('from "gsap"'), true);
  assert.equal(islandSource.includes("useRoomKnockMotion"), true);
  assert.equal(knockMotionSource.includes('from "gsap"'), true);
  assert.equal(homeSource.includes("data-gsap-entry"), true);
  assert.equal(homeSource.includes("hasPlayedHomeEntrance"), true);
  assert.equal(roomSource.includes("data-gsap-room"), false);
  assert.equal(settingsSource.includes("useSettingsContentTransition"), true);
  const rows = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/chat/ChatMessageRows.tsx"),
    "utf8",
  );
  assert.equal(rows.includes("data-gsap-chat-message"), true);
  assert.equal(sceneCharacterSource.includes("data-gsap-character"), true);
  assert.equal(hookSource.includes("prefers-reduced-motion: reduce"), false);
  assert.equal(hookSource.includes("return appReduceMotion"), true);
  assert.equal(stylesSource.includes("[data-gsap-entry],"), false);
  assert.equal(stylesSource.includes("@media (prefers-reduced-motion: reduce)"), true);
  assert.equal(appStoreSource.includes("startTransition"), true);
  assert.match(appSource, /initial=\{reduceMotion \? false : \{ opacity: 0\.9 \}\}/);
  assert.equal(appSource.includes("animate={{ opacity: 1 }}"), true);
  assert.equal(animalSource.includes("layered-animal"), true);
  assert.equal(animalSource.includes("avatarLayerAssets"), true);
  assert.equal(animalSource.includes("LayerPart"), true);
  assert.equal(animalSource.includes('isMoving ? "walk"'), true);
  assert.equal(islandSource.includes("SceneCharacter"), true);
  assert.equal(characterRuntimeSource.includes("type CharacterMotionPhase ="), true);
  assert.equal(characterRuntimeSource.includes("characterMotionTiming"), true);
  assert.equal(characterRuntimeSource.includes("landingPhysicalMs"), true);
  assert.equal(
    sceneCharacterSource.includes('setMotionPhase(isFirstRoute ? "entering" : "walking")'),
    true,
  );
  assert.equal(sceneCharacterSource.includes("waitForSeatMotion(element"), true);
  assert.equal(deskAnimalSource.includes('import "./DeskAnimalSeating.css"'), true);
  assert.equal(sceneCharacterSource.includes('setMotionPhase("sitting")'), true);
  assert.equal(sceneCharacterSource.includes('setMotionPhase("leaving")'), true);
  assert.equal(sceneCharacterSource.includes("WalkingAnimalSprite"), true);
  assert.equal(sceneCharacterSource.includes("applyCharacterPersonality"), true);
  assert.equal(characterPersonalitySource.includes("CHARACTER_PERSONALITIES"), true);
  assert.equal(deskAnimalSource.includes("runCycleSources"), true);
  assert.equal(deskAnimalSource.includes("RUN_CYCLE_FRAME_COUNT"), true);
  assert.equal(deskAnimalSource.includes("data-run-cycle-frames={RUN_CYCLE_FRAME_COUNT}"), true);
  assert.equal(deskAnimalSource.includes("data-run-cycle-fps={runCycleTiming.fps}"), true);
  assert.equal(deskAnimalSource.includes("walking-animal-run-cycle-strip"), true);
  assert.equal(deskAnimalSource.includes("useWalkingCycleMotion"), true);
  assert.equal(stylesSource.includes("--run-cycle-duration: 480ms"), true);
  assert.equal(stylesSource.includes("width: 1600%"), true);
  assert.equal(stylesSource.includes("mix-blend-mode: plus-lighter"), true);
  assert.equal(deskAnimalSource.includes("preloadCharacterSpriteAssets"), true);
  assert.equal(stylesSource.includes("contain: layout paint style"), true);
  assert.equal(stylesSource.includes(".walking-animal-pose"), true);
  assert.equal(sceneCharacterSource.includes("{ opacity: 0, y: 2"), false);
  assert.equal(stylesSource.includes("will-change: background-position"), false);
  assert.equal(stylesSource.includes("@keyframes walking-animal-shadow-step"), false);
  assert.equal(deskAnimalSource.includes("walking-animal-rig"), false);
  assert.equal(deskAnimalSource.includes("runner-leg-far"), false);
  assert.equal(deskAnimalSource.includes("runner-leg-near"), false);
  assert.equal(deskAnimalSource.includes("runner-arm-far"), false);
  assert.equal(deskAnimalSource.includes("runner-arm-near"), false);
  assert.equal(deskAnimalSource.includes("runnerPalettes"), false);
  assert.equal(deskAnimalSource.includes("rearAvatarSources"), true);
  assert.equal(deskAnimalSource.includes("runningAvatarSources"), false);
  assert.equal(deskAnimalSource.includes("../../assets/avatars/run-cycles-v2/fox.png"), true);
  assert.equal(deskAnimalSource.includes("../../assets/avatars/rear-v2/fox-rear.png"), true);
  assert.equal(characterRuntimeSource.includes("const sceneXFor"), true);
  assert.equal(characterRuntimeSource.includes("const sceneYFor"), true);
  assert.equal(sceneCharacterSource.includes("sceneEntryPoint().left"), true);
  assert.equal(stylesSource.includes("container-type: size"), true);
  assert.equal(stylesSource.includes("will-change: left, top"), false);
  assert.equal(stylesSource.includes("will-change: transform, opacity"), true);
  assert.equal(sceneCharacterSource.includes("planCharacterRoute"), true);
  assert.equal(sceneCharacterSource.includes("element.animate("), true);
  assert.equal(sceneCharacterSource.includes("characterRouteKeyframes"), true);
  assert.equal(sceneCharacterSource.includes("const middleLeft"), false);
  assert.equal(sceneCharacterSource.includes("destinationWalkingTop"), false);
  assert.equal(sceneCharacterSource.includes("travelDuration * 0.46"), false);
  assert.equal(stylesSource.includes("@keyframes runner-leg-far-stride"), false);
  assert.equal(stylesSource.includes("@keyframes runner-leg-near-stride"), false);
  assert.equal(stylesSource.includes("@keyframes runner-arm-far-stride"), false);
  assert.equal(stylesSource.includes("@keyframes runner-arm-near-stride"), false);
  assert.equal(sceneCharacterSource.includes("movementDirection"), true);
  assert.equal(sceneCharacterSource.includes("entryRevision"), false);
  assert.equal(sceneCharacterSource.includes("operationIdRef.current"), true);
  assert.equal(sceneCharacterSource.includes("routeMotion.cancel()"), true);
  assert.equal(sceneCharacterSource.includes("didStartEntryRef.current"), true);
  assert.equal(
    sceneCharacterSource.includes('setMotionPhase(isFirstRoute ? "entering" : "walking")'),
    true,
  );
  assert.equal(
    sceneCharacterSource.includes('!wasAlreadyMoving && zone !== "restroomZone"'),
    false,
  );
  assert.equal(
    sceneCharacterSource.includes('previousZone === "restroomZone" && isSeatZone(zone)'),
    true,
  );
  assert.equal(sceneCharacterSource.includes("member={displayedMember}"), true);
  assert.equal(stylesSource.includes("transition: transform 420ms var(--ease-out-soft)"), true);
  assert.equal(stylesSource.includes("@keyframes layered-body-walk"), true);
  assert.equal(stylesSource.includes(".layered-animal-head"), true);
  assert.equal(sceneCharacterSource.includes("useAnimationControls"), false);
  assert.equal(sceneCharacterSource.includes("usePresence"), true);
  assert.equal(sceneCharacterSource.includes("currentPositionRef.current"), true);
  assert.equal(sceneCharacterSource.includes("onUpdate={(latest)"), false);
  assert.equal(sceneCharacterSource.includes("readRenderedScenePosition"), true);
  assert.equal(sceneCharacterSource.includes("room-character-walking-layer"), true);
  assert.equal(sceneCharacterSource.includes("room-character-seated-layer"), true);
  assert.equal(sceneCharacterSource.includes("room-character-away-layer"), true);
  assert.equal(sceneCharacterLabelSource.includes("AnimatePresence"), false);
  assert.equal(sceneCharacterLabelSource.includes("motion.span"), false);
  assert.equal(sceneCharacterLabelSource.includes("room-character-state-icon"), true);
  assert.equal(sceneCharacterLabelSource.includes("room-character-speaking-indicator"), true);
  assert.match(
    stylesSource,
    /\.room-character-label\s*\{[^}]*width:\s*max-content;[^}]*max-width:\s*clamp\(100px, 19cqw, 152px\);/s,
  );
  assert.match(
    stylesSource,
    /\.room-character-state\s*\{[^}]*display:\s*flex;[^}]*justify-content:\s*center;[^}]*gap:\s*4px;/s,
  );
  const seatingStyles = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/DeskAnimalSeating.css"),
    "utf8",
  );
  assert.equal(seatingStyles.includes(".room-character-visual-layer.is-active"), true);
  assert.equal(seatingStyles.includes(".room-character-visual-layer:not(.is-active)"), true);
  assert.equal(stylesSource.includes('data-zone-transitioning="true"'), false);
  assert.equal(sceneCharacterLabelSource.includes("if (isAway)"), false);
  assert.equal(sceneCharacterLabelSource.includes("room-character-nickname"), true);
  assert.equal(readFileSync(motionSystemPath, "utf8").includes("force3D: true"), true);
  assert.equal(readFileSync(motionSystemPath, "utf8").includes("CustomEase"), true);
  assert.equal(readFileSync(motionSystemPath, "utf8").includes("0.16,1,0.3,1"), false);
  assert.equal(readFileSync(motionSystemPath, "utf8").includes("0.22,1,0.36,1"), true);
  assert.equal(readFileSync(motionSystemPath, "utf8").includes("back.out"), false);
  assert.equal(readFileSync(motionSystemPath, "utf8").includes("APPLE_MOTION_DURATION"), true);
  assert.equal(readFileSync(motionSystemPath, "utf8").includes("APPLE_MOTION_SPRINGS"), true);
  assert.equal(sharedButtonSource.includes("--button-pointer-x"), false);
  assert.equal(sharedButtonSource.includes("getBoundingClientRect"), false);
  assert.equal(sharedButtonSource.includes("requestAnimationFrame"), false);
  assert.equal(sharedButtonSource.includes("linear-gradient(180deg"), true);
  assert.match(chatSource, /shouldReduceMotion \|\|\s+alternateContentActive \|\|/);
  assert.match(chatSource, /previous === newestKey \|\|\s+previous !== priorKey/);
  assert.equal(chatSource.includes("motionEase.jelly"), true);
  assert.equal(chatSource.includes("isLocalMessage ? 10 : -8"), true);
  assert.equal(chatSource.includes("scaleX: 0.72"), false);
  assert.equal(chatSource.includes("duration: motionDuration.message"), true);
  assert.equal(chatSource.includes('data-icon-motion="send"'), true);
  assert.equal(islandSource.includes("data-knock-wave"), true);
  assert.equal(islandSource.includes("scene-workstation-art-frame"), true);
  assert.equal(
    knockMotionSource.includes('".scene-workstation .scene-workstation-art-frame"'),
    true,
  );
  assert.equal(islandSource.includes("WorkstationArt"), true);
  assert.equal(islandSource.includes("settledMemberBySeat.get(slot.id)"), true);
  assert.equal(islandSource.includes('mode="sync"'), true);
  assert.match(stylesSource, /\.scene-workstation-screen-content\s*\{[^}]*position:\s*absolute;/s);
  assert.doesNotMatch(
    stylesSource,
    /\.scene-workstation-screen-content\s*\{[^}]*will-change:\s*transform, opacity;/s,
  );
  assert.equal(islandSource.includes("desk-animal-muted"), false);
  assert.equal(stylesSource.includes(".desk-animal-muted"), true);
  assert.equal(stylesSource.includes("--character-motion-delay"), true);
  assert.equal(roomSource.includes('message.id.startsWith("knock-")'), true);
  assert.equal(readFileSync(roomDockPath, "utf8").includes("AnimatedControlIcon"), true);
  assert.equal(animatedIconSource.includes("animated-icon__speaker-wave--one"), true);
  assert.equal(animatedIconSource.includes("animated-icon__speaker-mute"), true);
  assert.equal(animatedIconSource.includes("animated-icon__bell-clapper"), true);
  assert.equal(animatedIconSource.includes("animated-icon__settings-knob--three"), true);
  assert.equal(animatedIconSource.includes('from "lucide"'), true);
  assert.equal(animatedIconSource.includes("<MorphingIcon icon={morphIcon}"), true);
  assert.equal(morphingIconSource.includes('from "morphicons/react"'), true);
  assert.equal(morphingIconSource.includes('reducedMotion = "user"'), true);
  assert.equal(morphingIconSource.includes('spring = "smooth"'), true);
  assert.equal(stylesSource.includes("@keyframes animated-speaker-wave"), true);
  assert.equal(stylesSource.includes("@keyframes animated-bell-shell"), true);
  assert.equal(stylesSource.includes(".desk-animal-action-look"), true);
  assert.equal(stylesSource.includes(".desk-animal-action-stretch"), true);
  assert.equal(stylesSource.includes(".desk-animal-action-sip"), true);
  const deskActivityStyles = readFileSync(
    "src/renderer/src/components/room/DeskAnimalActivity.css",
    "utf8",
  );
  assert.match(deskActivityStyles, /@keyframes desk-animal-phone-pickup/);
  assert.match(deskActivityStyles, /@keyframes desk-animal-meal/);
  assert.equal(stylesSource.includes(".desk-animal-screen-sharing"), true);
  assert.equal(stylesSource.includes("@keyframes runner-leg-far-stride"), false);
  assert.equal(stylesSource.includes("@keyframes runner-leg-near-stride"), false);
  assert.equal(stylesSource.includes(".runner-leg-far"), false);
  assert.equal(stylesSource.includes(".runner-leg-near"), false);
  assert.equal(stylesSource.includes("@keyframes walking-animal-step"), false);
  // Quick replies and ordinary chat intentionally use the current character bubble.
  assert.equal(stylesSource.includes(".scene-character-chat-bubble"), true);
  assert.equal(stylesSource.includes("character-voice-halo"), false);
  assert.equal(stylesSource.includes("--voice-halo-opacity"), true);
  assert.equal(stylesSource.includes("--voice-glow-radius"), true);
  assert.equal(stylesSource.includes("@keyframes icon-audio-hover"), false);
  assert.equal(motionPresetsSource.includes("dialogSurfaceVariants"), true);
  assert.equal(motionPresetsSource.includes("toastItemVariants"), true);
  assert.equal(motionPresetsSource.includes("motionCurve.spatial"), true);
  assert.equal(motionPresetsSource.includes("motionSpring.compact"), false);
  assert.equal(motionPresetsSource.includes("stiffness:"), false);
  assert.equal(toastRegionSource.includes('mode="popLayout"'), true);
  assert.equal(toastRegionSource.includes('layout="position"'), false);
  assert.equal(toastRegionSource.includes("opacity-75"), false);
  assert.equal(appStoreSource.includes("repeatCount"), true);
  assert.equal(appStoreSource.includes("enqueueToast"), true);
  assert.equal(stylesSource.includes(".toast-card"), true);
  assert.equal(stylesSource.includes(".modal-surface"), true);
});

test("startup paints immediately and keeps network work off the critical path", () => {
  const startupSource = readFileSync(startupPath, "utf8");
  const bootstrapSource = readFileSync(bootstrapPath, "utf8");
  const rendererHtml = readFileSync(rendererHtmlPath, "utf8");
  const mainWindowSource = readFileSync(mainWindowPath, "utf8");
  const stylesSource = readRendererCss();

  assert.equal(rendererHtml.includes("app-preboot"), true);
  assert.equal(rendererHtml.includes("preboot-mark-enter"), true);
  assert.equal(rendererHtml.includes('data-renderer="overlay"'), true);
  assert.equal(mainWindowSource.includes('backgroundColor: "#EEF5FF"'), true);
  assert.equal(startupSource.includes("startup-splash-progress"), true);
  assert.equal(stylesSource.includes("@keyframes startup-mark-enter"), true);
  assert.equal(bootstrapSource.includes("await checkUpdates()"), false);
  assert.equal(bootstrapSource.includes("const hydration = await hydrationTask"), true);
  assert.equal(bootstrapSource.includes("void refreshDevices()"), true);
});

test("route transitions keep one base page and retain only the settings shell", () => {
  const appSource = readFileSync(appPath, "utf8");

  assert.equal(appSource.includes("AnimatePresence"), false);
  assert.equal(appSource.includes("key={basePage}"), true);
  assert.equal(appSource.includes('isSettingsOpen ? "is-obscured" : ""'), true);
  assert.equal(appSource.includes("{shouldRenderSettings ? ("), true);
  assert.equal(appSource.includes('isSettingsOpen ? "is-active" : "is-inactive"'), true);
  assert.equal(appSource.includes("<SettingsPage isActive={isSettingsOpen} />"), true);
  assert.equal(appSource.includes("animate={{ opacity: 1 }}"), true);
  assert.equal(appSource.includes("inert={isSettingsOpen}"), true);
  assert.equal(appSource.includes("scale: 0.992"), false);
});

test("dialogs use interruptible compositor motion without full-screen blur animation", () => {
  const stylesSource = readRendererCss();
  const dialogSources = [onboardingModalPath, reconnectOverlayPath, updateModalPath].map(
    (filePath) => readFileSync(filePath, "utf8"),
  );

  for (const source of dialogSources) {
    assert.equal(source.includes("AnimatePresence"), true);
    assert.equal(source.includes("useReducedMotion"), true);
    assert.equal(source.includes("reducedFadeVariants"), true);
    assert.equal(source.includes('exit="closed"'), true);
  }

  const updateSource = dialogSources[2];
  assert.equal(updateSource.includes("backdrop-blur-xl"), false);
  assert.equal(updateSource.includes('role="region"'), true);
  assert.equal(updateSource.includes("aria-modal"), false);
  assert.equal(updateSource.includes("dragConstraints={dragBounds}"), true);
  assert.equal(updateSource.includes("update-modal-backdrop"), true);
  assert.equal(updateSource.includes("update-modal-surface"), true);
  assert.equal(stylesSource.includes("blur(28px) saturate(132%)"), true);

  const reconnectSource = dialogSources[1];
  assert.equal(reconnectSource.includes("RECONNECT_SHOW_DELAY_MS = 350"), true);
  assert.equal(reconnectSource.includes("RECONNECT_MIN_VISIBLE_MS = 600"), true);

  const roomSource = readFileSync(roomOverlaysPath, "utf8");
  assert.equal(roomSource.includes("export { ScreenSourcePicker }"), true);
  assert.match(roomSource, /<AppDialog/);
  const picker = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/room/ScreenSourcePicker.tsx"),
    "utf8",
  );
  const dialog = readFileSync("src/renderer/src/components/base/AppDialog.tsx", "utf8");
  const dialogStyles = readFileSync("src/renderer/src/components/base/AppDialog.css", "utf8");
  assert.match(picker, /<AppDialog/);
  assert.match(picker, /reduceMotion=\{reduceMotion\}/);
  assert.match(dialog, /showModal\(\)/);
  assert.match(dialogStyles, /\.app-dialog::backdrop\s*\{[^}]*transition: opacity/);
  assert.doesNotMatch(dialogStyles, /transition:[^;]*backdrop-filter/);
  assert.doesNotMatch(picker, /backdrop-blur/);
});

test("local scene identity survives placeholder-to-server peer replacement", () => {
  const islandSource = readFileSync(islandPath, "utf8");
  const sceneCharacterSource = readFileSync(sceneCharacterPath, "utf8");

  assert.equal(sceneCharacterSource.includes('member.isLocal ? "local-member" : member.id'), true);
  assert.equal(islandSource.includes("selectVisibleSceneMembers(members)"), true);
  assert.equal(islandSource.includes("sceneRenderKeyByMemberId"), true);
  assert.equal(
    islandSource.includes("key={sceneRenderKeyByMemberId.get(member.id) ?? member.id}"),
    true,
  );
  assert.doesNotMatch(islandSource, /<SceneCharacter\s+key=\{member\.id\}/);
});

test("late joiners keep a visible avatar while character textures finish loading", () => {
  const deskAnimalSource = readFileSync(deskAnimalPath, "utf8");
  const sceneCharacterSource = readFileSync(sceneCharacterPath, "utf8");
  const overlaySource = readFileSync(overlayPath, "utf8");
  const stylesSource = readRendererCss();

  assert.equal(deskAnimalSource.includes("walking-animal-static-fallback"), true);
  assert.equal(deskAnimalSource.includes("desk-animal-static-fallback"), true);
  assert.equal(
    deskAnimalSource.includes("const isRunCycleReady = readyRunCycleSource === runCycleSource"),
    true,
  );
  assert.equal(deskAnimalSource.includes("const isRearReady = readyRearSource === source"), true);
  assert.equal(deskAnimalSource.includes("setIsRearReady(false)"), false);
  assert.equal(stylesSource.includes(".walking-animal-run-cycle-strip.is-ready"), true);
  assert.equal(stylesSource.includes(".desk-animal-art.is-ready"), true);
  assert.equal(sceneCharacterSource.includes("await Promise.race(["), true);
  assert.equal(
    sceneCharacterSource.includes("waitForMotionPhase(Math.ceil(route.duration * 1_000) + 480)"),
    true,
  );
  assert.equal(overlaySource.includes("<AccountAvatar"), true);
  const accountAvatar = readFileSync(
    path.resolve(process.cwd(), "src/renderer/src/components/account/AccountAvatar.tsx"),
    "utf8",
  );
  assert.ok(accountAvatar.includes("loadedSource === visibleSource ? 1 : 0"));
  assert.ok(accountAvatar.includes('Array.from(name.trim())[0] || "上"'));
});
