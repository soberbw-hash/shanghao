import {
  memo,
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Hand, RefreshCw, VolumeX } from "lucide-react";
import { AnimatePresence, motion, usePresence } from "framer-motion";

import type {
  ActiveQuickMusic,
  BuiltInAvatarId,
  RoomMember,
  SceneReaction as SceneReactionModel,
  SceneZoneId,
} from "@private-voice/shared";

import { memberVolumeToPercent, toggleLocalMemberMute } from "../../features/audio/memberVolume";
import { REMOTE_AUDIO_LEVEL_EVENT } from "../../features/audio/RemoteAudioMixer";
import { motionCurve } from "../../features/motion/motionSystem";
import { memberStatus } from "../../features/voice-scene/activityRules";
import { planCharacterRoute, sceneEntryPoint } from "../../features/voice-scene/characterMotion";
import {
  characterMotionTiming,
  characterRouteKeyframes,
  readRenderedScenePosition,
  readSeatMotionProgress,
  sceneTransform,
  seekReversedSeatMotion,
  type CharacterMotionPhase,
  waitForMotionPhase,
  waitForSeatMotion,
} from "../../features/voice-scene/characterMotionRuntime";
import {
  applyCharacterPersonality,
  getCharacterPersonality,
  type CharacterIdleAction,
} from "../../features/voice-scene/characterPersonality";
import { characterPositions, isSeatZone, sceneZones } from "../../features/voice-scene/sceneZones";
import { AnimalSprite } from "./AnimalSprite";
import { DeskAnimalSprite, WalkingAnimalSprite } from "./DeskAnimalSprite";
import { SceneCharacterLabel } from "./SceneCharacterLabel";
import { SceneCharacterCues, type SceneCharacterQuickMessage } from "./SceneCharacterCues";
import { Slider } from "../base/Slider";
import { sceneMemberKey } from "./sceneMemberKey";
import { writeRendererLog } from "../../utils/logger";
import { greetingTarget } from "../../features/voice-scene/roomGestures";
import helloSparkles from "../../assets/scenes/shanghao-room/hello-sparkles.gif";
import { RestroomCharacterArt } from "./RoomActivityArt";

const stableMotionPhase = (memberId: string): number => {
  let hash = 0;
  for (let index = 0; index < memberId.length; index += 1) {
    hash = (hash * 31 + memberId.charCodeAt(index)) >>> 0;
  }
  return -((hash % 2400) / 1000);
};

export interface SceneCharacterProps {
  member: RoomMember;
  avatarId: BuiltInAvatarId;
  shouldReduceMotion: boolean;
  awayIndex: number;
  awayCount: number;
  zone: SceneZoneId;
  arrivalIndex: number;
  isWelcoming: boolean;
  isScreenSharing: boolean;
  idleAction?: CharacterIdleAction;
  greetingId?: string;
  greetingSide?: "left" | "right";
  pauseDecorativeMotion?: boolean;
  reactions?: SceneReactionModel[];
  chatBubble?: SceneCharacterQuickMessage;
  quickMusic?: ActiveQuickMusic;
  onMuteQuickMusic?: (playback: ActiveQuickMusic) => void;
  onReact?: (targetPeerId: string, emoji: SceneReactionModel["emoji"]) => void | boolean;
  onVolumeChange?: (memberId: string, volume: number) => void;
  onSettled?: (memberId: string, zone: SceneZoneId) => void;
  onExited?: (memberId: string) => void;
}

const SceneCharacterView = ({
  member,
  avatarId,
  shouldReduceMotion,
  awayIndex,
  awayCount,
  zone,
  isWelcoming,
  isScreenSharing,
  idleAction = "none",
  greetingId,
  greetingSide = "right",
  pauseDecorativeMotion,
  reactions = [],
  chatBubble,
  quickMusic,
  onMuteQuickMusic,
  onReact,
  onVolumeChange,
  onSettled,
  onExited,
}: SceneCharacterProps) => {
  const status = memberStatus(member);
  const personality = getCharacterPersonality(avatarId);
  const [isAudioControlsOpen, setIsAudioControlsOpen] = useState(false);
  const isSpeaking = status.tone === "speaking";
  const isReconnecting = status.tone === "reconnecting";
  const isUpdating = status.label === "正在更新";
  const isOffline = status.tone === "offline";
  const isLocallyMuted = !member.isLocal && member.volume <= 0.001;
  const memberControlsRef = useRef<HTMLDivElement>(null);
  const greetingSpriteRef = useRef<HTMLDivElement>(null);
  const previousAudibleVolumeRef = useRef(member.volume > 0 ? member.volume : 1);
  const basePosition = characterPositions[zone];
  const awayZone = sceneZones.find((candidate) => candidate.id === "restroomZone");
  const awayColumnCount = Math.min(2, Math.max(1, awayCount));
  const awayColumn = awayIndex % awayColumnCount;
  const awayRow = Math.floor(awayIndex / awayColumnCount);
  const position =
    zone === "restroomZone"
      ? {
          ...basePosition,
          left:
            (awayZone?.left ?? basePosition.left) + (awayColumn - (awayColumnCount - 1) / 2) * 8,
          top: (awayZone?.top ?? 80) - 8 + awayRow * 9,
          zIndex: 50 + awayIndex,
        }
      : basePosition;
  const [isPresent, safeToRemove] = usePresence();
  // Presence callbacks can change on every parent render while a member exits.
  // Keep the latest callback without restarting the exit route each time.
  const safeToRemoveRef = useRef(safeToRemove);
  safeToRemoveRef.current = safeToRemove;
  const [motionPhase, setMotionPhase] = useState<CharacterMotionPhase>(
    shouldReduceMotion ? (zone === "restroomZone" ? "away-idle" : "idle") : "entering",
  );
  const [movementDirection, setMovementDirection] = useState<"left" | "right">("right");
  const [strideDurationMs, setStrideDurationMs] = useState(480);
  const reverseSeatProgressRef = useRef<number | undefined>(undefined);
  const [displayZone, setDisplayZone] = useState<SceneZoneId>(zone);
  const didStartEntryRef = useRef(shouldReduceMotion);
  const operationIdRef = useRef(0);
  const onSettledRef = useRef(onSettled);
  const onExitedRef = useRef(onExited);
  const motionElementRef = useRef<HTMLDivElement>(null);
  const activeRouteAnimationRef = useRef<Animation | undefined>(undefined);
  const activeOpacityAnimationRef = useRef<Animation | undefined>(undefined);

  useEffect(() => {
    if (!greetingId || pauseDecorativeMotion || shouldReduceMotion) return;
    const turn = greetingSide === "left" ? -1 : 1;
    const wave = greetingSpriteRef.current?.animate(
      [
        { rotate: "0deg" },
        { rotate: `${turn * 11}deg`, offset: 0.24 },
        { rotate: `${turn * 5}deg`, offset: 0.48 },
        { rotate: `${turn * 9}deg`, offset: 0.63 },
        { rotate: "0deg" },
      ],
      { duration: 760, easing: "ease-in-out" },
    );
    return () => wave?.cancel();
  }, [greetingId, greetingSide, pauseDecorativeMotion, shouldReduceMotion]);

  useEffect(() => {
    if (member.volume > 0.001) previousAudibleVolumeRef.current = member.volume;
  }, [member.volume]);

  useEffect(() => {
    if (pauseDecorativeMotion) return;
    const anchor = memberControlsRef.current;
    if (!anchor) return;

    const expectedPeerId = member.isLocal ? "local-member" : member.id;
    const { style } = anchor;
    let frame: number | undefined;
    let nextLevel = 0;
    let renderedLevel = 0;
    const paintLevel = () => {
      frame = undefined;
      if (nextLevel === renderedLevel) return;
      renderedLevel = nextLevel;
      style.setProperty("--voice-scale", (1 + renderedLevel * 0.038).toFixed(4));
      style.setProperty("--voice-halo-opacity", (0.16 + renderedLevel * 0.7).toFixed(3));
      style.setProperty("--voice-halo-scale", (0.82 + renderedLevel * 0.3).toFixed(3));
      style.setProperty("--voice-glow-radius", `${Math.round(7 + renderedLevel * 15)}px`);
    };
    const handleAudioLevel = (event: Event) => {
      const detail = (event as CustomEvent<{ peerId?: string; level?: number }>).detail;
      if (detail?.peerId !== expectedPeerId) return;
      nextLevel = Math.round(Math.max(0, Math.min(1, Number(detail.level) || 0)) * 100) / 100;
      if (frame === undefined && nextLevel !== renderedLevel) {
        frame = window.requestAnimationFrame(paintLevel);
      }
    };
    window.addEventListener(REMOTE_AUDIO_LEVEL_EVENT, handleAudioLevel);
    return () => {
      window.removeEventListener(REMOTE_AUDIO_LEVEL_EVENT, handleAudioLevel);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if (renderedLevel !== 0) {
        style.removeProperty("--voice-scale");
        style.removeProperty("--voice-halo-opacity");
        style.removeProperty("--voice-halo-scale");
        style.removeProperty("--voice-glow-radius");
      }
    };
  }, [member.id, member.isLocal, pauseDecorativeMotion]);

  useEffect(() => {
    if (!isAudioControlsOpen) return;

    const closeWhenClickingOutside = (event: PointerEvent) => {
      if (!memberControlsRef.current?.contains(event.target as Node)) {
        setIsAudioControlsOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsAudioControlsOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeWhenClickingOutside, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeWhenClickingOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isAudioControlsOpen]);
  const motionPhaseRef = useRef<CharacterMotionPhase>(motionPhase);
  const lastZoneRef = useRef<SceneZoneId>(zone);
  const activeTargetZoneRef = useRef<SceneZoneId>(zone);
  const currentPositionRef = useRef(
    shouldReduceMotion ? { left: position.left, top: position.top } : sceneEntryPoint(),
  );
  const isWalkingVisual = ["entering", "walking", "approaching", "turning", "leaving"].includes(
    motionPhase,
  );
  const seatMotion =
    motionPhase === "standing-up"
      ? "stand"
      : motionPhase === "sitting" && isSeatZone(displayZone)
        ? "sit"
        : undefined;
  const standDuration = Math.max(
    175,
    personality.seating?.standMs ?? characterMotionTiming.standMs,
  );
  const sitDuration = personality.seating
    ? Math.min(
        360,
        personality.seating.plantMs + personality.seating.turnMs + personality.seating.sitMs,
      )
    : characterMotionTiming.sitMs;

  useLayoutEffect(() => {
    const progress = reverseSeatProgressRef.current;
    const element = motionElementRef.current;
    if (seatMotion !== "stand" || progress === undefined || !element) return;
    reverseSeatProgressRef.current = undefined;
    seekReversedSeatMotion(element, progress, standDuration);
  }, [seatMotion, standDuration]);
  // Resolve one pose centrally so an unrecognized/transient phase can never
  // leave all three visual layers transparent.
  const activeCharacterPose =
    isWalkingVisual || seatMotion ? "walking" : isSeatZone(displayZone) ? "seated" : "away";
  const isMoving = isWalkingVisual || motionPhase === "standing-up" || motionPhase === "sitting";
  const isSeatedPose = activeCharacterPose === "seated";
  const isAwayPose = activeCharacterPose === "away";
  const atDesk = isSeatedPose && motionPhase === "idle";
  const displayPosition = displayZone === zone ? position : characterPositions[displayZone];
  const renderedCharacterScale = displayPosition.scale;
  const displayedActivity =
    displayZone === zone ? member.activity : displayZone === "restroomZone" ? "restroom" : "idle";
  const showDeskStatus =
    isPresent &&
    displayZone === zone &&
    (member.isLocal || (!isOffline && !isReconnecting)) &&
    !isUpdating;
  const restroomPose =
    showDeskStatus &&
    !member.callModeActive &&
    member.availabilityStatus === "restroom" &&
    (isSeatedPose || isAwayPose);
  const deskAction = showDeskStatus
    ? member.callModeActive
      ? "phone"
      : member.availabilityStatus === "eating"
        ? "eating"
        : undefined
    : undefined;
  const hasDeskStatus = showDeskStatus && (member.callModeActive || member.availabilityStatus);
  const displayedMember =
    displayedActivity === member.activity ? member : { ...member, activity: displayedActivity };
  const targetLeft = position.left;
  const targetTop = position.top;
  const targetOpacity = isOffline && !member.isLocal ? 0.45 : 1;
  const targetOpacityRef = useRef(targetOpacity);
  const previousTargetOpacityRef = useRef(targetOpacity);

  const stopActiveAnimations = useCallback(() => {
    const element = motionElementRef.current;
    if (!element) return;
    const current = currentPositionRef.current;
    const renderedPosition = readRenderedScenePosition(element, current);
    const renderedOpacity = window.getComputedStyle(element).opacity;
    activeRouteAnimationRef.current?.cancel();
    activeOpacityAnimationRef.current?.cancel();
    activeRouteAnimationRef.current = undefined;
    activeOpacityAnimationRef.current = undefined;
    current.left = renderedPosition.left;
    current.top = renderedPosition.top;
    element.style.transform = sceneTransform(renderedPosition.left, renderedPosition.top);
    element.style.opacity = renderedOpacity;
  }, []);

  useLayoutEffect(() => {
    motionPhaseRef.current = motionPhase;
  }, [motionPhase]);

  useLayoutEffect(() => {
    targetOpacityRef.current = targetOpacity;
  }, [targetOpacity]);

  useEffect(() => {
    onSettledRef.current = onSettled;
  }, [onSettled]);

  useEffect(() => {
    onExitedRef.current = onExited;
  }, [onExited]);

  useLayoutEffect(() => {
    if (!isPresent) return;
    const element = motionElementRef.current;
    if (!element) return;
    const operationId = ++operationIdRef.current;
    const isCurrentOperation = () => operationIdRef.current === operationId;
    const isFirstRoute = !didStartEntryRef.current;
    didStartEntryRef.current = true;

    if (shouldReduceMotion) {
      element.style.transform = sceneTransform(targetLeft, targetTop);
      element.style.opacity = String(targetOpacityRef.current);
      currentPositionRef.current = { left: targetLeft, top: targetTop };
      lastZoneRef.current = zone;
      activeTargetZoneRef.current = zone;
      setDisplayZone(zone);
      setMotionPhase(zone === "restroomZone" ? "away-idle" : "idle");
      onSettledRef.current?.(member.id, zone);
      return;
    }

    const routeLifetime = new AbortController();
    const travel = async () => {
      const previousZone = lastZoneRef.current;
      const previousPosition = currentPositionRef.current;
      const isAlreadyAtTarget =
        !isFirstRoute &&
        previousZone === zone &&
        Math.abs(previousPosition.left - targetLeft) < 0.02 &&
        Math.abs(previousPosition.top - targetTop) < 0.02;
      if (isAlreadyAtTarget) {
        element.style.transform = sceneTransform(targetLeft, targetTop);
        element.style.opacity = String(targetOpacityRef.current);
        setDisplayZone(zone);
        setMotionPhase(zone === "restroomZone" ? "away-idle" : "idle");
        onSettledRef.current?.(member.id, zone);
        return;
      }

      const wasAlreadyMoving = [
        "entering",
        "standing-up",
        "walking",
        "approaching",
        "turning",
        "sitting",
        "leaving",
      ].includes(motionPhaseRef.current);

      const routeKind = isFirstRoute ? "enter" : "move";
      const route = applyCharacterPersonality(
        planCharacterRoute({
          kind: routeKind,
          from: currentPositionRef.current,
          to: { left: targetLeft, top: targetTop },
          fromZone: isFirstRoute
            ? undefined
            : wasAlreadyMoving
              ? activeTargetZoneRef.current
              : previousZone,
          toZone: zone,
        }),
        routeKind,
        personality,
      );
      const seating = personality.seating;
      const playArrival = isSeatZone(zone) ? seating : undefined;
      activeTargetZoneRef.current = zone;
      const continuingStand = motionPhaseRef.current === "standing-up";
      const reversingSit = motionPhaseRef.current === "sitting" && isSeatZone(previousZone);
      const startStand =
        !isFirstRoute &&
        !wasAlreadyMoving &&
        motionPhaseRef.current === "idle" &&
        isSeatZone(previousZone);
      if (reversingSit) {
        // Start standing from the current point in the seating motion.
        reverseSeatProgressRef.current = readSeatMotionProgress(element);
        setMotionPhase("standing-up");
      } else if (startStand) {
        const standDirection = route.points[1]!.left - route.points[0]!.left;
        setMovementDirection(
          Math.abs(standDirection) >= 0.05
            ? standDirection < 0
              ? "left"
              : "right"
            : route.direction,
        );
        setStrideDurationMs(route.strideDurationMs);
        setMotionPhase("standing-up");
      }
      if (continuingStand || startStand || reversingSit) {
        await waitForSeatMotion(element, standDuration, routeLifetime.signal);
        if (!isCurrentOperation()) return;
      }
      // Restore normal size during the first couple of return steps instead of
      // keeping the away-area scale for the entire walk and popping at the desk.
      if (previousZone === "restroomZone" && isSeatZone(zone)) setDisplayZone(zone);
      setMovementDirection(route.direction);
      setStrideDurationMs(route.strideDurationMs);
      setMotionPhase(isFirstRoute ? "entering" : "walking");
      const startingOpacity = window.getComputedStyle(element).opacity;
      const routeMotion = element.animate(
        characterRouteKeyframes(route, wasAlreadyMoving && !isFirstRoute),
        {
          duration: route.duration * 1_000,
          fill: "forwards",
        },
      );
      activeRouteAnimationRef.current = routeMotion;
      const opacityMotion = element.animate(
        [{ opacity: startingOpacity }, { opacity: targetOpacityRef.current }],
        {
          duration: characterMotionTiming.routeOpacitySeconds * 1_000,
          easing: `cubic-bezier(${motionCurve.enter.join(", ")})`,
          fill: "forwards",
        },
      );
      activeOpacityAnimationRef.current = opacityMotion;
      const finishRoute = Promise.race([
        routeMotion.finished.catch(() => undefined),
        waitForMotionPhase(Math.ceil(route.duration * 1_000) + 480),
      ]);
      if (playArrival && route.length > 0.5) {
        await Promise.race([
          finishRoute,
          waitForMotionPhase(Math.max(0, route.duration * 1_000 - playArrival.brakeMs)),
        ]);
        if (!isCurrentOperation()) return;
        const end = route.points.at(-1)!;
        const before = route.points.at(-2)!;
        if (Math.abs(end.left - before.left) >= 0.05)
          setMovementDirection(end.left < before.left ? "left" : "right");
        setMotionPhase("approaching");
      }
      await finishRoute;
      if (!isCurrentOperation()) return;
      // Renderer throttling or an interrupted texture decode must not leave a
      // late joiner suspended on its entry frame. Finish at the assigned seat.
      element.style.transform = sceneTransform(targetLeft, targetTop);
      element.style.opacity = String(targetOpacityRef.current);
      routeMotion.cancel();
      opacityMotion.cancel();
      if (activeRouteAnimationRef.current === routeMotion) {
        activeRouteAnimationRef.current = undefined;
      }
      if (activeOpacityAnimationRef.current === opacityMotion) {
        activeOpacityAnimationRef.current = undefined;
      }
      lastZoneRef.current = zone;
      currentPositionRef.current = { left: targetLeft, top: targetTop };
      setDisplayZone(zone);
      if (isSeatZone(zone)) {
        setMotionPhase("sitting");
        await waitForSeatMotion(element, sitDuration, routeLifetime.signal);
      } else {
        setMotionPhase("sitting");
        await waitForMotionPhase(
          personality.landingSpring === "physical"
            ? characterMotionTiming.landingPhysicalMs
            : characterMotionTiming.landingSoftMs,
        );
      }
      if (!isCurrentOperation()) return;
      setMotionPhase(zone === "restroomZone" ? "away-idle" : "idle");
      onSettledRef.current?.(member.id, zone);
    };

    void travel().catch((error: unknown) => {
      if (!isCurrentOperation()) return;
      // A rejected/unsupported animation must not leave the looping walking
      // sprite running forever. Only the latest destination may settle.
      void writeRendererLog("app", "warn", "Character travel failed; settling at destination", {
        reason: error instanceof Error ? error.message : String(error),
      });
      stopActiveAnimations();
      element.style.transform = sceneTransform(targetLeft, targetTop);
      element.style.opacity = String(targetOpacityRef.current);
      currentPositionRef.current = { left: targetLeft, top: targetTop };
      lastZoneRef.current = zone;
      activeTargetZoneRef.current = zone;
      setDisplayZone(zone);
      setMotionPhase(zone === "restroomZone" ? "away-idle" : "idle");
      onSettledRef.current?.(member.id, zone);
    });
    return () => {
      if (operationIdRef.current === operationId) operationIdRef.current += 1;
      routeLifetime.abort();
      stopActiveAnimations();
    };
  }, [
    avatarId,
    isPresent,
    member.id,
    personality,
    shouldReduceMotion,
    sitDuration,
    standDuration,
    stopActiveAnimations,
    targetLeft,
    targetTop,
    zone,
  ]);

  useLayoutEffect(() => {
    const element = motionElementRef.current;
    if (!element) return;
    if (previousTargetOpacityRef.current === targetOpacity) return;
    previousTargetOpacityRef.current = targetOpacity;
    const nextOpacity = targetOpacity;
    if (shouldReduceMotion) {
      element.style.opacity = String(nextOpacity);
      return;
    }

    const opacityMotion = element.animate(
      [{ opacity: window.getComputedStyle(element).opacity }, { opacity: nextOpacity }],
      {
        duration: characterMotionTiming.routeOpacitySeconds * 1_000,
        easing: `cubic-bezier(${motionCurve.enter.join(", ")})`,
        fill: "forwards",
      },
    );
    activeOpacityAnimationRef.current = opacityMotion;
    return () => {
      opacityMotion.cancel();
      if (activeOpacityAnimationRef.current === opacityMotion) {
        activeOpacityAnimationRef.current = undefined;
      }
    };
  }, [shouldReduceMotion, targetOpacity]);

  useEffect(() => {
    if (!isPresent || shouldReduceMotion) return;
    // Chromium may suspend an entry animation while the game has focus. A
    // counted member must not remain transparent after its route's deadline.
    const recoverStalledRoute = () => {
      const element = motionElementRef.current;
      if (!element || !element.isConnected || document.hidden) return;
      const visibleOpacity = Number(window.getComputedStyle(element).opacity);
      const actualPosition = readRenderedScenePosition(element, currentPositionRef.current);
      const atDestination =
        Math.abs(actualPosition.left - targetLeft) < 0.1 &&
        Math.abs(actualPosition.top - targetTop) < 0.1;
      if (visibleOpacity > 0.08 && motionPhaseRef.current === "idle" && atDestination) return;
      operationIdRef.current += 1;
      stopActiveAnimations();
      // A superseded WAAPI animation can outlive its stored reference and
      // continue overriding the settled inline transform or opacity. Remove
      // animations on this wrapper only; character and scenery animations live
      // on descendants and must keep running.
      element.getAnimations().forEach((animation) => animation.cancel());
      element.style.transform = sceneTransform(targetLeft, targetTop);
      element.style.opacity = String(targetOpacityRef.current);
      currentPositionRef.current = { left: targetLeft, top: targetTop };
      lastZoneRef.current = zone;
      activeTargetZoneRef.current = zone;
      setDisplayZone(zone);
      setMotionPhase(zone === "restroomZone" ? "away-idle" : "idle");
      onSettledRef.current?.(member.id, zone);
      void writeRendererLog("app", "warn", "Character route watchdog settled an incomplete route", {
        zone,
      });
    };
    const timeout = window.setInterval(recoverStalledRoute, 4_500);
    // Backgrounded windows may suspend both WAAPI and timer callbacks. Check
    // immediately when Electron restores the room so a character cannot stay
    // frozen at an intermediate point until the next polling interval.
    document.addEventListener("visibilitychange", recoverStalledRoute);
    return () => {
      window.clearInterval(timeout);
      document.removeEventListener("visibilitychange", recoverStalledRoute);
    };
  }, [isPresent, member.id, shouldReduceMotion, stopActiveAnimations, targetLeft, targetTop, zone]);

  useEffect(() => {
    if (isPresent) return;
    const operationId = ++operationIdRef.current;
    const isCurrentOperation = () => operationIdRef.current === operationId;
    const leave = async () => {
      const element = motionElementRef.current;
      if (!element) {
        safeToRemoveRef.current?.();
        onExitedRef.current?.(member.id);
        return;
      }
      setMovementDirection("left");
      setMotionPhase("leaving");
      if (!shouldReduceMotion) {
        const route = applyCharacterPersonality(
          planCharacterRoute({
            kind: "exit",
            from: currentPositionRef.current,
            to: sceneEntryPoint(),
            fromZone: activeTargetZoneRef.current,
          }),
          "exit",
          personality,
        );
        // Exit directly from the character's current rendered position. Keeping
        // velocity through intermediate waypoints avoids the visible stop that
        // used to happen between the stand-up phase and the route animation.
        const routeMotion = element.animate(characterRouteKeyframes(route, true), {
          duration: route.duration * 1_000,
          fill: "forwards",
        });
        const opacityMotion = element.animate(
          [{ opacity: window.getComputedStyle(element).opacity }, { opacity: 0 }],
          {
            delay: Math.max(0, route.duration - characterMotionTiming.exitOpacitySeconds) * 1_000,
            duration: characterMotionTiming.exitOpacitySeconds * 1_000,
            easing: `cubic-bezier(${motionCurve.enter.join(", ")})`,
            fill: "forwards",
          },
        );
        activeRouteAnimationRef.current = routeMotion;
        activeOpacityAnimationRef.current = opacityMotion;
        await Promise.race([
          routeMotion.finished.catch(() => undefined),
          waitForMotionPhase(Math.ceil(route.duration * 1_000) + 480),
        ]);
        if (!isCurrentOperation()) return;
        const exitPoint = sceneEntryPoint();
        element.style.transform = sceneTransform(exitPoint.left, exitPoint.top);
        element.style.opacity = "0";
        routeMotion.cancel();
        opacityMotion.cancel();
        if (activeRouteAnimationRef.current === routeMotion) {
          activeRouteAnimationRef.current = undefined;
        }
        if (activeOpacityAnimationRef.current === opacityMotion) {
          activeOpacityAnimationRef.current = undefined;
        }
      }
      if (isCurrentOperation()) {
        safeToRemoveRef.current?.();
        onExitedRef.current?.(member.id);
      }
    };
    void leave().catch((error: unknown) => {
      if (!isCurrentOperation()) return;
      void writeRendererLog("app", "warn", "Character exit failed; removing the stale character", {
        reason: error instanceof Error ? error.message : String(error),
      });
      safeToRemoveRef.current?.();
      onExitedRef.current?.(member.id);
    });
    return () => {
      if (operationIdRef.current === operationId) operationIdRef.current += 1;
      stopActiveAnimations();
    };
  }, [isPresent, member.id, personality, shouldReduceMotion, stopActiveAnimations]);

  return (
    <div
      ref={motionElementRef}
      className={`scene-character-motion phase-${motionPhase} pointer-events-none absolute`}
      data-arrival-action={personality.arrivalAction}
      data-greeting-style={personality.greetingStyle}
      data-scene-member-key={sceneMemberKey(member)}
      data-toss-peer={member.id}
      data-toss-local={member.isLocal || undefined}
      data-motion-phase={motionPhase}
      data-movement-direction={movementDirection}
      style={{
        transform: shouldReduceMotion
          ? sceneTransform(position.left, position.top)
          : sceneTransform(sceneEntryPoint().left, sceneEntryPoint().top),
        // A lost compositor animation must never leave a counted member hidden.
        opacity: targetOpacity,
        zIndex: isAudioControlsOpen ? 80 : position.zIndex,
      }}
    >
      <div
        className="relative -translate-x-1/2"
        data-gsap-character
        style={{ "--character-scale": renderedCharacterScale } as CSSProperties}
      >
        <div
          ref={memberControlsRef}
          className={`scene-character-anchor relative ${
            isAudioControlsOpen ? "is-audio-controls-open" : ""
          }`}
          data-scene-zone={displayZone}
          style={
            {
              "--label-offset-y": `${position.labelOffsetY ?? 0}px`,
              "--character-motion-delay": `${stableMotionPhase(member.id)}s`,
            } as CSSProperties & Record<string, string | number>
          }
        >
          <div
            className={`room-character-interaction-target ${
              member.isLocal ? "" : "is-interactive pointer-events-auto"
            }`}
            role={member.isLocal ? undefined : "button"}
            tabIndex={member.isLocal ? undefined : 0}
            aria-label={member.isLocal ? undefined : `${member.nickname}的互动与音量`}
            title={member.isLocal ? undefined : `和${member.nickname}打招呼或调整音量`}
            aria-expanded={member.isLocal ? undefined : isAudioControlsOpen}
            onClick={
              member.isLocal
                ? undefined
                : () => {
                    setIsAudioControlsOpen((current) => !current);
                  }
            }
            onKeyDown={
              member.isLocal
                ? undefined
                : (event) => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    event.preventDefault();
                    setIsAudioControlsOpen((current) => !current);
                  }
            }
          >
            <div
              ref={greetingSpriteRef}
              className={`room-character-sprite relative ${
                isSpeaking ? "room-character-speaking" : ""
              } ${member.isMuted ? "room-character-muted" : ""} ${
                member.isDeafened ? "room-character-deafened" : ""
              } ${isReconnecting && !member.isLocal ? "room-character-reconnecting" : ""}`}
              data-updating={isUpdating || undefined}
              data-presence-action={
                restroomPose ? "restroom" : (deskAction ?? member.availabilityStatus)
              }
              data-restroom-pose={restroomPose || undefined}
            >
              {restroomPose ? <RestroomCharacterArt key={avatarId} avatarId={avatarId} /> : null}
              {greetingId && !pauseDecorativeMotion ? (
                <span
                  key={greetingId}
                  className={`room-character-greeting ${shouldReduceMotion ? "is-quiet" : ""}`}
                  data-side={greetingSide}
                  aria-hidden="true"
                >
                  <Hand />
                  {!shouldReduceMotion ? (
                    <img src={helloSparkles} alt="" draggable={false} />
                  ) : null}
                </span>
              ) : null}
              <div
                className="room-character-pose-stack"
                data-seat-motion={seatMotion}
                style={
                  seatMotion
                    ? ({
                        "--seat-motion-duration": `${seatMotion === "stand" ? standDuration : sitDuration}ms`,
                      } as CSSProperties)
                    : undefined
                }
              >
                <span
                  className={`room-character-visual-layer room-character-walking-layer ${
                    activeCharacterPose === "walking" ? "is-active" : ""
                  }`}
                  aria-hidden={activeCharacterPose !== "walking"}
                >
                  <WalkingAnimalSprite
                    avatarId={avatarId}
                    direction={movementDirection}
                    paused={Boolean(seatMotion)}
                    active={(isWalkingVisual || !!seatMotion) && !shouldReduceMotion}
                    strideDurationMs={strideDurationMs}
                  />
                </span>
                <span
                  className={`room-character-visual-layer room-character-seated-layer ${
                    isSeatedPose ? "is-active" : ""
                  }`}
                  aria-hidden={!isSeatedPose}
                >
                  <span className="room-character-seat-pose">
                    <DeskAnimalSprite
                      avatarId={avatarId}
                      activity={restroomPose ? "idle" : (displayedActivity ?? "idle")}
                      isSpeaking={isSpeaking}
                      isMoving={isMoving}
                      isMuted={member.isMuted}
                      isScreenSharing={isScreenSharing}
                      isWelcoming={!restroomPose && isWelcoming}
                      idleAction={hasDeskStatus ? "none" : idleAction}
                      deskAction={deskAction}
                      reduceMotion={shouldReduceMotion}
                    />
                  </span>
                </span>
                <span
                  className={`room-character-visual-layer room-character-away-layer ${
                    isAwayPose ? "is-active" : ""
                  }`}
                  aria-hidden={!isAwayPose}
                >
                  <span className="room-character-seat-pose">
                    <AnimalSprite avatarId={avatarId} state="away" isMoving={isMoving} />
                  </span>
                </span>
              </div>
              {isReconnecting && !isUpdating ? (
                <span className="room-character-reconnect-steps" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : null}
              {isUpdating ? (
                <span className="room-character-update-device" aria-label="正在更新客户端">
                  <span>
                    <RefreshCw aria-hidden="true" />
                  </span>
                </span>
              ) : null}
            </div>
            <SceneCharacterLabel member={displayedMember} isAway={displayZone === "restroomZone"} />
          </div>

          <AnimatePresence>
            {!member.isLocal && isAudioControlsOpen ? (
              <motion.div
                className="member-audio-popover is-label-control pointer-events-auto"
                role="dialog"
                aria-label={`${member.nickname}的本地声音设置`}
                initial={shouldReduceMotion ? false : { opacity: 0, y: 7, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={shouldReduceMotion ? undefined : { opacity: 0, y: 5, scale: 0.97 }}
                transition={{
                  duration: shouldReduceMotion ? 0 : 0.2,
                  ease: motionCurve.enter,
                }}
                onClick={(event) => event.stopPropagation()}
              >
                {onReact && !isReconnecting && !isUpdating && status.tone !== "offline" ? (
                  <button
                    type="button"
                    className="room-character-greet-button"
                    aria-label={`向${member.nickname}打招呼`}
                    onClick={() => {
                      if (onReact(greetingTarget(member.id), "👍") !== false)
                        setIsAudioControlsOpen(false);
                    }}
                  >
                    <Hand aria-hidden="true" /> 打招呼
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`member-audio-mute-toggle ${isLocallyMuted ? "is-muted" : ""}`}
                  aria-label={
                    isLocallyMuted ? `取消静音${member.nickname}` : `仅在本机静音${member.nickname}`
                  }
                  title={isLocallyMuted ? "取消静音" : "仅在本机静音"}
                  onClick={() =>
                    onVolumeChange?.(
                      member.id,
                      toggleLocalMemberMute(member.volume, previousAudibleVolumeRef.current),
                    )
                  }
                >
                  <VolumeX aria-hidden="true" />
                </button>
                <label className="member-audio-slider" title={`${member.nickname}的本地音量`}>
                  <span className="sr-only">他的声音</span>
                  <Slider
                    min={0}
                    max={300}
                    step={5}
                    value={memberVolumeToPercent(member.volume)}
                    referenceValue={100}
                    snapThreshold={10}
                    aria-label={`${member.nickname}本地播放音量`}
                    onChange={(event) =>
                      onVolumeChange?.(member.id, Number(event.target.value) / 100)
                    }
                  />
                </label>
                <output
                  className={`member-audio-percent ${isLocallyMuted ? "is-muted" : ""}`}
                  aria-live="polite"
                >
                  {memberVolumeToPercent(member.volume)}%
                </output>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        <SceneCharacterCues
          member={member}
          zone={displayZone}
          atDesk={atDesk}
          isLocallyMuted={isLocallyMuted}
          shouldReduceMotion={shouldReduceMotion}
          reactions={reactions}
          chatBubble={chatBubble}
          quickMusic={quickMusic}
          onMuteQuickMusic={onMuteQuickMusic}
        />
      </div>
    </div>
  );
};

const areReactionListsEqual = (
  left: SceneReactionModel[] | undefined,
  right: SceneReactionModel[] | undefined,
): boolean => {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  return left.every((reaction, index) => reaction.id === right[index]?.id);
};

export const SceneCharacter = memo(
  SceneCharacterView,
  (previous, next) =>
    previous.member === next.member &&
    previous.avatarId === next.avatarId &&
    previous.shouldReduceMotion === next.shouldReduceMotion &&
    previous.awayIndex === next.awayIndex &&
    previous.awayCount === next.awayCount &&
    previous.zone === next.zone &&
    previous.arrivalIndex === next.arrivalIndex &&
    previous.isWelcoming === next.isWelcoming &&
    previous.isScreenSharing === next.isScreenSharing &&
    previous.idleAction === next.idleAction &&
    previous.greetingId === next.greetingId &&
    previous.greetingSide === next.greetingSide &&
    previous.pauseDecorativeMotion === next.pauseDecorativeMotion &&
    areReactionListsEqual(previous.reactions, next.reactions) &&
    previous.chatBubble === next.chatBubble &&
    previous.quickMusic === next.quickMusic &&
    previous.onMuteQuickMusic === next.onMuteQuickMusic &&
    previous.onReact === next.onReact &&
    previous.onVolumeChange === next.onVolumeChange &&
    previous.onSettled === next.onSettled &&
    previous.onExited === next.onExited,
);
