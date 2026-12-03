import { useRef, useState, type CSSProperties } from "react";

import type { BuiltInAvatarId, MemberActivity } from "@private-voice/shared";

import { getAvatarSrc } from "../../utils/profile";
import { waitForVisualIdle } from "../../features/visual-runtime/waitForVisualIdle";
import {
  RUN_CYCLE_FRAME_COUNT,
  useWalkingCycleMotion,
} from "../../features/voice-scene/useWalkingCycleMotion";
import {
  getCharacterPersonality,
  type CharacterIdleAction,
} from "../../features/voice-scene/characterPersonality";

import catRear from "../../assets/avatars/rear-v2/cat-rear.png";
import corgiRear from "../../assets/avatars/rear-v2/corgi-rear.png";
import duckRear from "../../assets/avatars/rear-v2/duck-rear.png";
import foxRear from "../../assets/avatars/rear-v2/fox-rear.png";
import pandaRear from "../../assets/avatars/rear-v2/panda-aligned.webp";
import capybaraRear from "../../assets/avatars/rear-v2/capybara-rear.webp";
import penguinRear from "../../assets/avatars/rear-v2/penguin-rear.webp";
import otterRear from "../../assets/avatars/rear-v2/otter-rear.webp";
import owlRear from "../../assets/avatars/rear-v2/owl-rear.webp";
import catRunCycle from "../../assets/avatars/run-cycles-v2/cat.png";
import corgiRunCycle from "../../assets/avatars/run-cycles-v2/corgi.png";
import duckRunCycle from "../../assets/avatars/run-cycles-v2/duck.png";
import foxRunCycle from "../../assets/avatars/run-cycles-v2/fox.png";
import pandaRunCycle from "../../assets/avatars/run-cycles-v2/panda.png";
import capybaraRunCycle from "../../assets/avatars/run-cycles-v2/capybara.webp";
import penguinRunCycle from "../../assets/avatars/run-cycles-v2/penguin.webp";
import otterRunCycle from "../../assets/avatars/run-cycles-v2/otter.webp";
import owlRunCycle from "../../assets/avatars/run-cycles-v2/owl.webp";
import corgiSeat from "../../assets/avatars/seat-transitions/corgi.webp";
import pandaSeat from "../../assets/avatars/seat-transitions/panda.webp";
import capybaraSeat from "../../assets/avatars/seat-transitions/capybara.webp";
import penguinSeat from "../../assets/avatars/seat-transitions/penguin.webp";
import otterSeat from "../../assets/avatars/seat-transitions/otter.webp";
import owlSeat from "../../assets/avatars/seat-transitions/owl.webp";
import pandaSip from "../../assets/avatars/seat-transitions/panda-sip.webp";
import {
  deskActivityArt,
  isAvailabilityImageReady,
} from "../../features/voice-scene/roomAvailabilityArt";
import "./DeskAnimalActivity.css";

export type SeatFrame = 0 | 1 | 2 | 3;
export type CharacterDeskAction = "eating" | "phone";

const DeskActivityPose = ({
  avatarId,
  action,
  reduceMotion,
}: {
  avatarId: BuiltInAvatarId;
  action: CharacterDeskAction;
  reduceMotion: boolean;
}) => {
  const source = deskActivityArt(avatarId) ?? deskActivityArt("fox");
  const [ready, setReady] = useState(() => isAvailabilityImageReady(source));
  return (
    <span
      className="desk-animal-activity-pose"
      data-action={action}
      data-ready={ready || undefined}
      data-reduced={reduceMotion || undefined}
      style={
        {
          "--desk-meal-cycle": `${getCharacterPersonality(avatarId).mealCycleMs}ms`,
        } as CSSProperties
      }
    >
      <img
        className="character-four-frame-strip"
        src={source}
        alt=""
        draggable={false}
        onLoad={() => setReady(true)}
        onError={() => setReady(false)}
      />
    </span>
  );
};

const seatSources: Partial<Record<BuiltInAvatarId, string>> = {
  corgi: corgiSeat,
  panda: pandaSeat,
  capybara: capybaraSeat,
  penguin: penguinSeat,
  otter: otterSeat,
  owl: owlSeat,
};

const rearAvatarSources: Record<BuiltInAvatarId, string> = {
  cat: catRear,
  corgi: corgiRear,
  duck: duckRear,
  fox: foxRear,
  panda: pandaRear,
  capybara: capybaraRear,
  penguin: penguinRear,
  otter: otterRear,
  owl: owlRear,
};

const runCycleSources: Record<BuiltInAvatarId, string> = {
  cat: catRunCycle,
  corgi: corgiRunCycle,
  duck: duckRunCycle,
  fox: foxRunCycle,
  panda: pandaRunCycle,
  capybara: capybaraRunCycle,
  penguin: penguinRunCycle,
  otter: otterRunCycle,
  owl: owlRunCycle,
};

const characterSpriteSources = [
  ...Object.values(runCycleSources),
  ...Object.values(rearAvatarSources),
  ...Object.values(seatSources),
  pandaSip,
];
let characterSpritePreload: Promise<void> | undefined;

export const preloadCharacterSpriteAssets = (
  signal = new AbortController().signal,
): Promise<void> => {
  characterSpritePreload ??= (async () => {
    // Decode sequentially while the home screen is idle so joining a room does not
    // make large sprite sheets compete for memory on the first frame.
    for (const source of characterSpriteSources) {
      await waitForVisualIdle(signal);
      const image = new Image();
      image.decoding = "async";
      image.src = source;
      try {
        await image.decode();
      } catch {
        // Chromium can still render the image after a transient decode rejection.
      }
    }
  })().catch((error) => {
    characterSpritePreload = undefined;
    throw error;
  });

  return characterSpritePreload;
};

export const WalkingAnimalSprite = ({
  avatarId,
  direction = "right",
  paused = false,
  active = true,
  strideDurationMs = 480,
  seatFrame,
}: {
  avatarId: BuiltInAvatarId;
  direction?: "left" | "right";
  paused?: boolean;
  active?: boolean;
  strideDurationMs?: number;
  seatFrame?: SeatFrame;
}) => {
  const runCycleSource = runCycleSources[avatarId] ?? runCycleSources.fox;
  const [readyRunCycleSource, setReadyRunCycleSource] = useState<string>();
  const seatSource = seatSources[avatarId];
  const [readySeatSource, setReadySeatSource] = useState<string>();
  const showSeat = seatFrame !== undefined && !!seatSource && readySeatSource === seatSource;
  const runCycleTiming = {
    durationMs: strideDurationMs,
    fps: Math.round((RUN_CYCLE_FRAME_COUNT * 1_000) / strideDurationMs),
  };
  const cycleRef = useRef<HTMLSpanElement>(null);
  const isRunCycleReady = readyRunCycleSource === runCycleSource;
  useWalkingCycleMotion(
    cycleRef,
    avatarId,
    isRunCycleReady && active && !paused && !showSeat,
    strideDurationMs,
  );

  return (
    <div
      className={`walking-animal walking-animal-${direction} ${paused ? "is-paused" : ""}`}
      data-run-cycle-avatar={avatarId}
      data-run-cycle-frames={RUN_CYCLE_FRAME_COUNT}
      data-run-cycle-fps={runCycleTiming.fps}
      data-run-cycle-interpolation="compositor"
      data-seat-frame={showSeat ? seatFrame : undefined}
      style={
        {
          "--run-cycle-duration": `${runCycleTiming.durationMs.toFixed(2)}ms`,
        } as CSSProperties
      }
      aria-hidden="true"
    >
      <span className="walking-animal-shadow" />
      <img
        className={`walking-animal-static-fallback ${isRunCycleReady || showSeat ? "is-hidden" : ""}`}
        src={getAvatarSrc(avatarId)}
        alt=""
        draggable={false}
      />
      <span className="walking-animal-facing">
        <span ref={cycleRef} className="walking-animal-run-cycle" hidden={showSeat}>
          {[0, 1].map((layer) => (
            <span key={layer} className="walking-animal-pose">
              <img
                className={`walking-animal-run-cycle-strip ${isRunCycleReady ? "is-ready" : ""}`}
                src={runCycleSource}
                alt=""
                draggable={false}
                onLoad={layer === 0 ? () => setReadyRunCycleSource(runCycleSource) : undefined}
                onError={() => setReadyRunCycleSource(undefined)}
              />
            </span>
          ))}
        </span>
        {seatSource ? (
          <span
            className="walking-animal-seat-pose"
            data-rear={seatFrame === 3 || undefined}
            hidden={!showSeat}
          >
            <img
              className="character-four-frame-strip"
              src={seatSource}
              alt=""
              draggable={false}
              onLoad={() => setReadySeatSource(seatSource)}
              onError={() => setReadySeatSource(undefined)}
              style={{ transform: `translateX(-${(seatFrame ?? 0) * 25}%)` }}
            />
          </span>
        ) : null}
      </span>
    </div>
  );
};

export const DeskAnimalSprite = ({
  avatarId,
  activity,
  isSpeaking,
  isMoving,
  isMuted,
  isScreenSharing = false,
  isWelcoming = false,
  idleAction = "none",
  deskAction,
  reduceMotion = false,
}: {
  avatarId: BuiltInAvatarId;
  activity: MemberActivity;
  isSpeaking: boolean;
  isMoving: boolean;
  isMuted: boolean;
  isScreenSharing?: boolean;
  isWelcoming?: boolean;
  idleAction?: CharacterIdleAction;
  deskAction?: CharacterDeskAction;
  reduceMotion?: boolean;
}) => {
  const source = rearAvatarSources[avatarId] ?? rearAvatarSources.fox;
  const [readyRearSource, setReadyRearSource] = useState<string>();
  const isRearReady = readyRearSource === source;
  const [sipReady, setSipReady] = useState(false);
  const activeDeskAction = isMoving ? undefined : deskAction;
  const isSipping =
    !activeDeskAction &&
    avatarId === "panda" &&
    (idleAction === "sip" || activity === "drinking") &&
    !isMoving &&
    !isSpeaking;

  const motionState = isMoving
    ? "moving"
    : isMuted
      ? "muted"
      : isSpeaking
        ? "speaking"
        : activity === "gaming"
          ? "gaming"
          : "idle";

  return (
    <div
      className={`desk-animal desk-animal-${motionState} desk-animal-action-${activeDeskAction ?? (isSipping ? "cup" : idleAction)} ${
        isScreenSharing ? "desk-animal-screen-sharing" : ""
      } ${isWelcoming ? "desk-animal-welcoming" : ""}`}
      data-avatar-id={avatarId}
      data-desk-action={activeDeskAction}
      data-sip={isSipping && sipReady && isRearReady ? "active" : undefined}
      aria-hidden="true"
    >
      <span className="desk-animal-ground-shadow" />
      <img
        className={`desk-animal-static-fallback ${isRearReady ? "is-hidden" : ""}`}
        src={getAvatarSrc(avatarId)}
        alt=""
        draggable={false}
      />
      <span className={`desk-animal-art ${isRearReady ? "is-ready" : ""}`}>
        <span className="desk-animal-body-rig">
          <img
            className="desk-animal-layer desk-animal-portrait"
            src={source}
            alt=""
            draggable={false}
            onLoad={() => setReadyRearSource(source)}
            onError={() =>
              setReadyRearSource((current) => (current === source ? undefined : current))
            }
          />
          {avatarId === "panda" ? (
            <span className="desk-animal-cup-pose" hidden={!isSipping || !sipReady}>
              <img
                className="character-four-frame-strip"
                src={pandaSip}
                alt=""
                draggable={false}
                onLoad={() => setSipReady(true)}
                onError={() => setSipReady(false)}
              />
            </span>
          ) : null}
          {activeDeskAction ? (
            <DeskActivityPose
              key={avatarId}
              avatarId={avatarId}
              action={activeDeskAction}
              reduceMotion={reduceMotion}
            />
          ) : null}
        </span>
      </span>
    </div>
  );
};
