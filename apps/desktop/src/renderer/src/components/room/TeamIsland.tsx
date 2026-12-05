import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Play } from "lucide-react";
import foregroundLeaves from "../../assets/scenes/shanghao-room/foreground-leaves-v2.png";

import {
  getShanghaiCalendarDate,
  type BuiltInAvatarId,
  type ActiveQuickMusic,
  type MemberActivity,
  type RoomCollectionItem,
  type RoomMember,
  type SceneReaction,
  type SceneZoneId,
} from "@private-voice/shared";

import { getStableAvatarId } from "../../utils/profile";
import { useRoomKnockMotion } from "../../features/voice-scene/useRoomKnockMotion";
import { SceneWallClock } from "./SceneAmbientDecor";
import { SceneWelcomeDoor } from "./SceneWelcomeDoor";
import { DynamicWeatherWindow } from "./DynamicWeatherWindow";
import { RoomDateCalendar } from "./RoomDateCalendar";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import { RoomFestivalPreviewControl, RoomFestivalPreviewProvider } from "./RoomFestivalPreview";
import type { RoomCollectionDragPayload } from "../../features/chat/collectionDrag";
import { RoomCollectionShelf } from "./RoomCollectionShelf";
import { SceneCharacter } from "./SceneCharacter";
import { sceneMemberKey } from "./sceneMemberKey";
import { GameMonitorContent } from "./GameMonitorContent";
import { WorkstationArt } from "./WorkstationArt";
import { WorkstationActivityProp } from "./RoomActivityArt";
import { IdleMonitorContent } from "./IdleMonitorContent";
import { RoomMoodPicker } from "./RoomSceneExtras";
import { RoomEnvironment } from "./RoomEnvironment";
import { RoomBallToss } from "./RoomBallToss";
import { prepareRoomTosses } from "../../features/voice-scene/roomTosses";
import { readGreetingTarget, tossTarget } from "../../features/voice-scene/roomGestures";
import { resolveRoomMood, type RoomMood } from "../../features/weather/roomMood";
import "./RoomSceneLife.css";
import {
  characterPositions,
  isSeatZone,
  resolveMemberSceneZones,
  seatSlots,
} from "../../features/voice-scene/sceneZones";
import { memberStatus } from "../../features/voice-scene/activityRules";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { useRoomSceneWeather } from "../../hooks/useRoomSceneWeather";
import { useRoomPreview } from "../../hooks/useRoomPreview";
import { useRoomFestival, useRoomFestivalPreview } from "../../hooks/useRoomFestival";
import { useVisualVisibility } from "../../hooks/useVisualVisibility";
import type { ConnectionQualityLevel } from "../../features/network/networkDiagnostics";
import { useAppStore } from "../../store/appStore";
import { roomAnimationScheduler } from "../../features/visual-runtime/RoomAnimationScheduler";
import { useCoordinatedIdleActions } from "../../features/voice-scene/useCoordinatedIdleActions";
import { useSceneAvailability } from "../../features/voice-scene/useSceneAvailability";
import { selectVisibleSceneMembers } from "../../features/voice-scene/visibleSceneMembers";
import { useCharacterChatBubbles } from "../../features/room/useCharacterChatBubbles";
import {
  defaultRoomSceneManifest,
  sceneFeatureRegistry,
} from "../../features/visual-runtime/sceneFeatureRegistry";

const EXITED_MEMBER_CLEANUP_FALLBACK_MS = 5_000;

const assignVisibleAvatars = (members: RoomMember[]): Map<string, BuiltInAvatarId> => {
  return new Map(
    members.map((member) => [member.id, getStableAvatarId(member.id, member.avatarId)]),
  );
};

const TeamIslandScene = ({
  members,
  chronicle,
  onZoneSelect,
  onReact,
  onVolumeChange,
  screenSharingPeerIds = [],
  onWatchScreenShare,
  networkQuality = "pending",
  reactions = [],
  knockPulse = 0,
  collectionItems = [],
  isCollectionOpen = false,
  isCollectionDragOver = false,
  hasUnreadCollectionItems = false,
  onOpenCollection,
  onCollectionDragOverChange,
  onSaveDraggedCollection,
  activeQuickMusic,
  onMuteQuickMusic,
  reduceMotion = false,
  pauseVisualMotion = false,
  syncLocalAvailability = false,
  availabilityPresentation,
}: {
  members: RoomMember[];
  chronicle?: RoomChronicleClient;
  onZoneSelect?: (zone: SceneZoneId, activity: MemberActivity) => void;
  onReact?: (targetPeerId: string, emoji: SceneReaction["emoji"]) => void | boolean;
  onVolumeChange?: (memberId: string, volume: number) => void;
  screenSharingPeerIds?: string[];
  onWatchScreenShare?: (peerId: string) => void;
  networkQuality?: ConnectionQualityLevel;
  reactions?: SceneReaction[];
  knockPulse?: number;
  collectionItems?: RoomCollectionItem[];
  isCollectionOpen?: boolean;
  isCollectionDragOver?: boolean;
  hasUnreadCollectionItems?: boolean;
  onOpenCollection?: () => void;
  onCollectionDragOverChange?: (value: boolean) => void;
  onSaveDraggedCollection?: (payload: RoomCollectionDragPayload) => void;
  activeQuickMusic?: ActiveQuickMusic;
  onMuteQuickMusic?: (playback: ActiveQuickMusic) => void;
  reduceMotion?: boolean;
  pauseVisualMotion?: boolean;
  syncLocalAvailability?: boolean;
  availabilityPresentation?: ReadonlyMap<string, RoomMember>;
}) => {
  const islandRef = useRef<HTMLDivElement>(null);
  // Only bubble-worthy chat reaches the scene; RoomPage and its dock stay independent.
  const chatBubbles = useCharacterChatBubbles();
  const isRoomPageObscured = useAppStore((state) => state.currentPage === "settings");
  const { preview: moodPreview, setPreview: setMoodPreview } = useRoomPreview<RoomMood>();
  const mood = moodPreview ?? resolveRoomMood("auto");
  const festivalPreview = useRoomFestivalPreview();
  const festival = useRoomFestival();
  const wallFeatures = defaultRoomSceneManifest.composition;
  const hasWeatherWindow =
    wallFeatures["wall-left"].includes("weather-window") &&
    sceneFeatureRegistry.has("weather-window");
  const { ambient, weatherRoomClass, moonlight, windowProps } = useRoomSceneWeather(
    mood.weather,
    hasWeatherWindow,
  );
  // A reconnect replaces the transport peer id but keeps the account/profile id.
  // Collapse the brief old/new snapshot overlap so React never paints two copies
  // of the same person while the old peer is still running its exit route.
  const visibleMembers = useMemo(() => selectVisibleSceneMembers(members), [members]);
  const visibleAvatars = useMemo(() => assignVisibleAvatars(visibleMembers), [visibleMembers]);
  const shouldReduceMotion = usePrefersReducedMotion(reduceMotion);
  const isPageVisible = useVisualVisibility();
  const sceneAvailability = useSceneAvailability(
    availabilityPresentation ? [] : visibleMembers,
    syncLocalAvailability,
    !isRoomPageObscured && isPageVisible,
  );
  const presentedAvailability = availabilityPresentation ?? sceneAvailability;
  const [hoveredZone, setHoveredZone] = useState<SceneZoneId>();
  const [welcomingMemberIds, setWelcomingMemberIds] = useState<Set<string>>(new Set());
  const [settledMemberZones, setSettledMemberZones] = useState<Record<string, SceneZoneId>>({});
  const memberSnapshotsRef = useRef(new Map<string, RoomMember>());
  const memberZoneSnapshotsRef = useRef(new Map<string, SceneZoneId>());
  const visibleMemberIdsRef = useRef(new Set<string>());
  const previousMemberIdsRef = useRef<string[] | undefined>(undefined);
  // Transport ids intentionally stay in this signature: a fast reconnect keeps
  // the stable React key but must still trigger stale seat/snapshot cleanup.
  const memberSignature = useMemo(
    () => visibleMembers.map((member) => member.id).join("|"),
    [visibleMembers],
  );
  const screenSharingSet = useMemo(() => new Set(screenSharingPeerIds), [screenSharingPeerIds]);
  const chatBubbleByPeerId = useMemo(
    () => new Map(chatBubbles.map((message) => [message.peerId, message] as const)),
    [chatBubbles],
  );
  const sceneRenderKeyByMemberId = useMemo(() => {
    const stableKeyCounts = new Map<string, number>();
    visibleMembers.forEach((member) => {
      const key = sceneMemberKey(member);
      stableKeyCounts.set(key, (stableKeyCounts.get(key) ?? 0) + 1);
    });
    return new Map(
      visibleMembers.map((member) => {
        const stableKey = sceneMemberKey(member);
        return [
          member.id,
          stableKeyCounts.get(stableKey) === 1 ? stableKey : `${stableKey}:${member.id}`,
        ] as const;
      }),
    );
  }, [visibleMembers]);
  visibleMemberIdsRef.current = new Set(visibleMembers.map((member) => member.id));
  visibleMembers.forEach((member) => memberSnapshotsRef.current.set(member.id, member));
  const visibleMemberById = useMemo(
    () => new Map(visibleMembers.map((member) => [member.id, member] as const)),
    [visibleMembers],
  );
  const reservedSeatIds = useMemo(
    () =>
      new Set<SceneZoneId>(
        Object.entries(settledMemberZones)
          .filter(([memberId, zone]) => !visibleMemberById.has(memberId) && isSeatZone(zone))
          .map(([, zone]) => zone),
      ),
    [settledMemberZones, visibleMemberById],
  );
  memberZoneSnapshotsRef.current.forEach((zone, memberId) => {
    if (!visibleMemberById.has(memberId) && isSeatZone(zone)) reservedSeatIds.add(zone);
  });
  const resolvedMemberZones = useMemo(
    () => resolveMemberSceneZones(visibleMembers, reservedSeatIds),
    [reservedSeatIds, visibleMembers],
  );
  visibleMembers.forEach((member) => {
    const zone = resolvedMemberZones.get(member.id);
    if (zone) memberZoneSnapshotsRef.current.set(member.id, zone);
  });
  const { occupiedSeatIds, memberBySeat } = useMemo(() => {
    const occupiedSeatIds = new Set<SceneZoneId>();
    const memberBySeat = new Map<SceneZoneId, RoomMember>();
    visibleMembers.forEach((member) => {
      const zone = resolvedMemberZones.get(member.id) ?? "gameDesk1";
      if (!isSeatZone(zone)) return;
      occupiedSeatIds.add(zone);
      memberBySeat.set(zone, member);
    });
    return { occupiedSeatIds, memberBySeat };
  }, [resolvedMemberZones, visibleMembers]);
  const settledMemberBySeat = useMemo(() => {
    const bySeat = new Map<SceneZoneId, RoomMember>();
    Object.entries(settledMemberZones).forEach(([memberId, zone]) => {
      if (!isSeatZone(zone)) return;
      const member = visibleMemberById.get(memberId) ?? memberSnapshotsRef.current.get(memberId);
      if (member) bySeat.set(zone, member);
    });
    return bySeat;
  }, [settledMemberZones, visibleMemberById]);
  const localMember = visibleMembers.find((member) => member.isLocal);
  const gameCounts = new Map<string, number>();
  for (const member of settledMemberBySeat.values()) {
    if (member.gameName && visibleMemberById.has(member.id))
      gameCounts.set(member.gameName, (gameCounts.get(member.gameName) ?? 0) + 1);
  }
  const newestReactions = [...reactions].reverse();
  const ball = prepareRoomTosses(
    visibleMembers,
    settledMemberZones,
    newestReactions,
    localMember?.id,
  );
  const localZone = localMember ? resolvedMemberZones.get(localMember.id) : undefined;
  const localSettledZone = localMember
    ? (settledMemberZones[localMember.id] ?? localZone)
    : undefined;
  const isCharacterMotionActive = visibleMembers.some((member) => {
    const settledZone = settledMemberZones[member.id];
    const targetZone = resolvedMemberZones.get(member.id);
    // A newly mounted character is moving until it reports its first settled zone.
    // Pause decorative animation during room entry as well as later seat changes.
    return targetZone !== undefined && settledZone !== targetZone;
  });
  const shouldPauseVisualMotion =
    pauseVisualMotion || isRoomPageObscured || !isPageVisible || shouldReduceMotion;
  const shouldPauseAmbientMotion = shouldPauseVisualMotion || isCharacterMotionActive;
  const coordinatedIdleActions = useCoordinatedIdleActions(
    visibleMembers.map((member) => {
      const memberZone = resolvedMemberZones.get(member.id) ?? "gameDesk1";
      const tone = memberStatus(member).tone;
      return {
        id: member.id,
        avatarId: visibleAvatars.get(member.id) ?? "fox",
        eligible:
          isSeatZone(memberZone) &&
          settledMemberZones[member.id] === memberZone &&
          !screenSharingSet.has(member.id) &&
          !member.gameName &&
          member.activity !== "gaming" &&
          !["speaking", "reconnecting", "offline"].includes(tone),
      };
    }),
    shouldReduceMotion || shouldPauseAmbientMotion,
  );
  const awayMembers = visibleMembers.filter(
    (member) => resolvedMemberZones.get(member.id) === "restroomZone",
  );
  const handleMemberSettled = useCallback((memberId: string, zone: SceneZoneId) => {
    roomAnimationScheduler.enqueue({
      key: `member-settled:${memberId}`,
      write: () => {
        setSettledMemberZones((current) =>
          current[memberId] === zone ? current : { ...current, [memberId]: zone },
        );
      },
    });
  }, []);

  const handleMemberExited = useCallback((memberId: string) => {
    roomAnimationScheduler.enqueue({
      key: `member-exited:${memberId}`,
      write: () => {
        // A quick reconnect can make the same member visible again before the
        // exit animation finishes. In that case the exit callback must not
        // delete the reconnected member's settled position.
        if (visibleMemberIdsRef.current.has(memberId)) return;
        memberSnapshotsRef.current.delete(memberId);
        memberZoneSnapshotsRef.current.delete(memberId);
        setSettledMemberZones((current) => {
          if (!(memberId in current)) return current;
          const next = { ...current };
          delete next[memberId];
          return next;
        });
      },
    });
  }, []);

  useEffect(() => {
    const staleMemberIds = [...memberZoneSnapshotsRef.current.keys()].filter(
      (memberId) => !visibleMemberIdsRef.current.has(memberId),
    );
    if (staleMemberIds.length === 0) return;

    // SceneCharacter normally removes these snapshots after its exit route.
    // A renderer interruption or a cancelled presence animation must not leave
    // an invisible member reserving a clickable seat forever.
    const timer = window.setTimeout(() => {
      roomAnimationScheduler.enqueue({
        key: `stale-member-cleanup:${staleMemberIds.join(":")}`,
        write: () => {
          const removableIds = staleMemberIds.filter(
            (memberId) => !visibleMemberIdsRef.current.has(memberId),
          );
          if (removableIds.length === 0) return;
          removableIds.forEach((memberId) => {
            memberSnapshotsRef.current.delete(memberId);
            memberZoneSnapshotsRef.current.delete(memberId);
          });
          setSettledMemberZones((current) => {
            const next = { ...current };
            let changed = false;
            removableIds.forEach((memberId) => {
              if (!(memberId in next)) return;
              delete next[memberId];
              changed = true;
            });
            return changed ? next : current;
          });
        },
      });
    }, EXITED_MEMBER_CLEANUP_FALLBACK_MS);

    return () => window.clearTimeout(timer);
  }, [memberSignature]);

  useEffect(() => {
    const currentIds = memberSignature ? memberSignature.split("|") : [];
    const previousIds = previousMemberIdsRef.current;
    previousMemberIdsRef.current = currentIds;
    if (!previousIds?.length || !currentIds.some((id) => !previousIds.includes(id))) return;

    const stillPresent = previousIds.filter((id) => currentIds.includes(id));
    setWelcomingMemberIds(new Set(stillPresent));
    const timer = window.setTimeout(() => setWelcomingMemberIds(new Set()), 1_650);
    return () => window.clearTimeout(timer);
  }, [memberSignature]);

  useRoomKnockMotion(islandRef, knockPulse, shouldPauseVisualMotion);

  const hasPairedDeskProps =
    festival === "laba" || festival === "spring-festival" || festival === "halloween";
  const servedDesks = new Set<SceneZoneId>();
  if (hasPairedDeskProps) {
    const date = festivalPreview?.preview?.date ?? getShanghaiCalendarDate();
    const rotation = Math.floor(Date.parse(date) / 86_400_000) % seatSlots.length;
    const ordered = [...seatSlots.slice(rotation), ...seatSlots.slice(0, rotation)];
    const occupied = ordered.filter(({ id }) => settledMemberBySeat.has(id));
    const empty = ordered.filter(({ id }) => !settledMemberBySeat.has(id));
    for (const { id } of [...occupied, ...empty].slice(0, 2)) servedDesks.add(id);
  }

  return (
    <div
      ref={islandRef}
      className={`team-island ambient-${ambient} ${weatherRoomClass} ${
        shouldPauseVisualMotion ? "is-visual-motion-paused" : ""
      } ${
        isCharacterMotionActive ? "is-character-motion-active" : ""
      } relative h-full min-h-[420px] overflow-hidden`}
      data-testid="team-island"
      data-room-mood={mood.id}
      data-festival={festival}
    >
      <div className="scene-coordinate-space">
        <RoomEnvironment
          weather={windowProps.theme}
          moonlight={moonlight}
          paused={shouldPauseAmbientMotion}
        />
        <span className="scene-knock-wave" data-knock-wave aria-hidden="true" />
        <img
          className="scene-foreground-leaves"
          src={foregroundLeaves}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
        <div className="team-island-stage absolute inset-0" aria-hidden="true">
          <div className="scene-wall-backdrop" />
          <div className="scene-weather-ambient" />
          <div className="scene-window-light" />
          <div className="scene-rug" />
          <div className="scene-brand-arc" />
          {hasWeatherWindow ? (
            <div className="scene-window-nook">
              <DynamicWeatherWindow {...windowProps} />
            </div>
          ) : null}
          {wallFeatures["wall-right"].includes("wall-clock") &&
          sceneFeatureRegistry.has("wall-clock") ? (
            <div className="scene-wall-clock">
              <SceneWallClock />
            </div>
          ) : null}
          <SceneWelcomeDoor
            memberKeys={[...sceneRenderKeyByMemberId.values()].sort().join("|")}
            motionEnabled={!shouldPauseVisualMotion}
          />
          {seatSlots.map((slot, slotIndex) => {
            const occupant = memberBySeat.get(slot.id);
            // Presence publishes the destination immediately. Keep the old desk display stable
            // until the character has physically completed the route away from that desk.
            const settledOccupant = settledMemberBySeat.get(slot.id);
            const occupantTone = occupant ? memberStatus(occupant).tone : undefined;
            const isScreenSharing = screenSharingSet.has(settledOccupant?.id ?? "");
            const watchable =
              isScreenSharing && settledOccupant && !settledOccupant.isLocal && onWatchScreenShare;
            const sharedGame = Boolean(
              settledOccupant?.gameName && (gameCounts.get(settledOccupant.gameName) ?? 0) > 1,
            );
            return (
              <div
                key={slot.id}
                className={`scene-workstation ${hoveredZone === slot.id ? "is-hovered" : ""} ${
                  localSettledZone === slot.id ? "is-current" : ""
                } ${occupant ? "is-occupied" : ""} ${
                  occupantTone === "reconnecting" ? "is-reconnecting" : ""
                }`}
                data-seat-zone={slot.id}
                data-shared-game={sharedGame || undefined}
                style={{
                  left: `${slot.left}%`,
                  top: `${slot.top}%`,
                  zIndex: characterPositions[slot.id].zIndex - 3,
                }}
              >
                <div className="room-desk-cast" />
                <div className="scene-desk-shadow" />
                <div className={`room-desk-light ${settledOccupant ? "is-on" : ""}`} />
                <div className="scene-workstation-art-frame">
                  <WorkstationArt
                    className="scene-workstation-art"
                    festivalDecor={hasPairedDeskProps ? servedDesks.has(slot.id) : slotIndex === 0}
                  />
                  {settledOccupant && settledOccupant.id === occupant?.id ? (
                    <WorkstationActivityProp
                      member={presentedAvailability.get(settledOccupant.id) ?? settledOccupant}
                      avatarId={visibleAvatars.get(settledOccupant.id) ?? "fox"}
                    />
                  ) : null}
                  <span
                    data-screen-share-origin={
                      occupant && !occupant.isLocal && screenSharingSet.has(occupant.id)
                        ? occupant.id
                        : undefined
                    }
                    className={`scene-workstation-screen ${settledOccupant ? "online" : ""} ${
                      settledOccupant?.gameName ? "gaming" : ""
                    } ${isScreenSharing ? "sharing" : ""} ${
                      networkQuality === "poor" && settledOccupant ? "network-unstable" : ""
                    }`}
                  >
                    <AnimatePresence mode="sync" initial={false}>
                      {settledOccupant ? (
                        <motion.span
                          key={`${settledOccupant.id}:${slot.id}:${
                            isScreenSharing ? "sharing" : (settledOccupant.gameName ?? "idle")
                          }`}
                          className="scene-workstation-screen-content"
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                        >
                          {isScreenSharing ? (
                            <span className="scene-workstation-sharing-mark">
                              {watchable ? <Play fill="currentColor" aria-hidden="true" /> : null}
                              共享中
                            </span>
                          ) : settledOccupant.gameName ? (
                            <GameMonitorContent
                              gameName={settledOccupant.gameName}
                              gameSession={settledOccupant.gameSession}
                              gameChampionName={settledOccupant.gameChampionName}
                            />
                          ) : (
                            <IdleMonitorContent
                              offsetSeconds={slotIndex * 48}
                              shouldReduceMotion={shouldReduceMotion || shouldPauseAmbientMotion}
                            />
                          )}
                        </motion.span>
                      ) : null}
                    </AnimatePresence>
                    {watchable ? (
                      <button
                        className="scene-workstation-share-trigger"
                        type="button"
                        data-screen-share-peer={settledOccupant.id}
                        aria-label={`观看 ${settledOccupant.nickname} 的屏幕分享`}
                        title={`观看 ${settledOccupant.nickname} 的屏幕分享`}
                        onClick={() => onWatchScreenShare(settledOccupant.id)}
                      />
                    ) : null}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        {localMember && onReact ? (
          <RoomBallToss
            {...ball}
            visible={!pauseVisualMotion && !isRoomPageObscured && isPageVisible}
            reduceMotion={shouldReduceMotion}
            onToss={(peerId) => onReact(tossTarget(peerId), "👍")}
          />
        ) : null}
        {wallFeatures["wall-center"].includes("date-calendar") &&
        sceneFeatureRegistry.has("date-calendar") ? (
          <RoomDateCalendar chronicle={chronicle} />
        ) : null}
        <RoomCollectionShelf
          items={collectionItems}
          isOpen={isCollectionOpen}
          isDragOver={isCollectionDragOver}
          hasUnreadItems={hasUnreadCollectionItems}
          onOpen={() => onOpenCollection?.()}
          onDragOverChange={(value) => onCollectionDragOverChange?.(value)}
          onSaveDragged={(payload) => onSaveDraggedCollection?.(payload)}
        />
        <div className="scene-seat-markers pointer-events-none absolute inset-0 z-[19]">
          {seatSlots.map((slot) => {
            const occupied = occupiedSeatIds.has(slot.id);
            return (
              <div
                key={slot.id}
                className={`scene-seat-marker ${occupied ? "occupied" : "empty"} ${hoveredZone === slot.id ? "is-hovered" : ""}`}
                style={{
                  left: `${slot.left}%`,
                  top: `${slot.top}%`,
                }}
                aria-hidden="true"
              >
                <span>{slot.shortLabel}</span>
              </div>
            );
          })}
        </div>

        <div className="pointer-events-none absolute inset-0 z-[18]">
          {seatSlots.map((zone) => (
            <button
              key={zone.id}
              type="button"
              className={`scene-zone-hotspot pointer-events-auto ${
                zone.kind === "seat" ? "seat" : "activity"
              } ${localZone === zone.id ? "current" : ""}`}
              style={{
                left: `${zone.left - zone.width / 2}%`,
                top: `${zone.top - zone.height / 2}%`,
                width: `${zone.width}%`,
                height: `${zone.height}%`,
              }}
              aria-label={`移动到${zone.label}`}
              disabled={
                zone.kind === "seat" && occupiedSeatIds.has(zone.id) && localZone !== zone.id
              }
              onPointerEnter={() => setHoveredZone(zone.id)}
              onPointerLeave={() =>
                setHoveredZone((current) => (current === zone.id ? undefined : current))
              }
              onFocus={() => setHoveredZone(zone.id)}
              onBlur={() =>
                setHoveredZone((current) => (current === zone.id ? undefined : current))
              }
              onClick={() => onZoneSelect?.(zone.id, zone.activity)}
            >
              <span>{zone.label}</span>
            </button>
          ))}
        </div>

        <AnimatePresence>
          {visibleMembers.map((member, memberIndex) => {
            const zone = resolvedMemberZones.get(member.id) ?? "gameDesk1";
            const awayIndex = awayMembers.findIndex((candidate) => candidate.id === member.id);
            const greeting = newestReactions.find((reaction) => {
              const target = readGreetingTarget(reaction.targetPeerId);
              return (
                target &&
                visibleMemberById.has(target) &&
                visibleMemberById.has(reaction.peerId) &&
                (reaction.peerId === member.id || target === member.id) &&
                Date.now() - Date.parse(reaction.createdAt) < 1_800
              );
            });
            const greetingPartnerId =
              greeting &&
              (greeting.peerId === member.id
                ? readGreetingTarget(greeting.targetPeerId)
                : greeting.peerId);
            const greetingPartnerZone =
              greetingPartnerId && resolvedMemberZones.get(greetingPartnerId);
            const greetingOffset = greetingPartnerZone
              ? characterPositions[greetingPartnerZone].left - characterPositions[zone].left
              : 0;
            return (
              <SceneCharacter
                key={sceneRenderKeyByMemberId.get(member.id) ?? member.id}
                member={presentedAvailability.get(member.id) ?? member}
                avatarId={visibleAvatars.get(member.id) ?? "fox"}
                shouldReduceMotion={shouldReduceMotion}
                awayIndex={Math.max(0, awayIndex)}
                awayCount={awayMembers.length}
                zone={zone}
                arrivalIndex={memberIndex}
                isWelcoming={welcomingMemberIds.has(member.id)}
                isScreenSharing={screenSharingSet.has(member.id)}
                idleAction={coordinatedIdleActions[member.id]}
                greetingId={greeting?.id}
                greetingSide={
                  greetingOffset < 0 || (!greetingOffset && greeting?.peerId !== member.id)
                    ? "left"
                    : "right"
                }
                pauseDecorativeMotion={pauseVisualMotion || isRoomPageObscured || !isPageVisible}
                reactions={reactions
                  .filter(
                    (reaction) =>
                      reaction.targetPeerId === member.id &&
                      Date.now() - Date.parse(reaction.createdAt) < 2_000,
                  )
                  .slice(-3)}
                chatBubble={chatBubbleByPeerId.get(member.id)}
                quickMusic={activeQuickMusic?.peerId === member.id ? activeQuickMusic : undefined}
                onMuteQuickMusic={
                  activeQuickMusic?.peerId === member.id ? onMuteQuickMusic : undefined
                }
                onReact={onReact}
                onVolumeChange={onVolumeChange}
                onSettled={handleMemberSettled}
                onExited={handleMemberExited}
              />
            );
          })}
        </AnimatePresence>
      </div>
      <div className="room-scene-controls" role="group" aria-label="房间布置">
        <RoomFestivalPreviewControl />
        <RoomMoodPicker value={mood} onChange={setMoodPreview} />
      </div>
    </div>
  );
};

export const TeamIsland = (props: Parameters<typeof TeamIslandScene>[0]) => (
  <RoomFestivalPreviewProvider>
    <TeamIslandScene {...props} />
  </RoomFestivalPreviewProvider>
);
