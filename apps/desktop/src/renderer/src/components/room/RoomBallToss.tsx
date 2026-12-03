import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { MousePointer2 } from "lucide-react";
import type { RoomToss, TossPlayer } from "../../features/voice-scene/roomTosses";
import { ROOM_BALL_IMPACT_MS } from "../../features/voice-scene/roomGestures";

type Point = { x: number; y: number };
type BallPath = { from: Point; to: Point; grip?: Point };
type BallAim = BallPath & { player?: TossPlayer };

const pickupDuration = 620;
const groundPosition = { x: 50, y: 57 };
const handOffset = { x: 33, y: 38 };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const positionStyle = ({ x, y }: Point) => ({ left: `${x}%`, top: `${y}%` });
const handStyle = ({ x, y }: Point) => ({
  left: `calc(${x}% + ${handOffset.x}px)`,
  top: `calc(${y}% + ${handOffset.y}px)`,
});
const handPoint = ({ x, y }: Point, width: number, height: number) => ({
  x: x + (handOffset.x * 100) / width,
  y: y + (handOffset.y * 100) / height,
});
const slidePoint = (point: Point, offset: Point, width: number, height: number) => ({
  x: point.x + (offset.x * 100) / width,
  y: point.y + (offset.y * 100) / height,
});
const armPose = (offset: Point) => ({
  rotate: `${Math.atan2(offset.y, 20 + offset.x)}rad`,
  scale: `${Math.hypot(20 + offset.x, offset.y) / 20} 1`,
});
const arcPoint = (from: Point, to: Point, progress: number): Point => ({
  x: from.x + (to.x - from.x) * progress,
  y: from.y + (to.y - from.y) * progress - 44 * progress * (1 - progress),
});

function BallPickupGuide({ holder, target }: { holder: TossPlayer; target: TossPlayer }) {
  const direction = target.x >= holder.x ? 1 : -1;
  const end = {
    x: holder.x + (target.x - holder.x) * 0.62,
    y: holder.y + (target.y - holder.y) * 0.62,
  };
  return (
    <span className="room-ball-guide" aria-hidden="true">
      <span
        className="room-ball-guide-pull"
        data-side={direction > 0 ? "left" : "right"}
        style={handStyle(holder)}
      >
        <MousePointer2 size={15} />
      </span>
      {Array.from({ length: 7 }, (_, index) => (
        <i
          key={index}
          className="room-ball-guide-dot"
          style={{
            ...handStyle(arcPoint(holder, end, (index + 1) / 8)),
            animationDelay: `${index * 48}ms`,
          }}
        />
      ))}
    </span>
  );
}

function playerImpactPoint(surface: HTMLElement, player: TossPlayer): Point {
  const sprite = surface
    .closest(".scene-coordinate-space")
    ?.querySelector(`[data-toss-peer="${CSS.escape(player.id)}"] .room-character-sprite`);
  const character = sprite?.getBoundingClientRect();
  const scene = surface.getBoundingClientRect();
  if (!character?.width || !character.height || !scene.width || !scene.height) return player;
  return {
    x: ((character.left + character.width / 2 - scene.left) / scene.width) * 100,
    y: ((character.top + character.height * 0.58 - scene.top) / scene.height) * 100,
  };
}

function getAim(from: Point, pull: Point, width: number, height: number, players: TossPlayer[]) {
  const distance = Math.hypot(pull.x, pull.y);
  let best = Infinity;
  let player: TossPlayer | undefined;
  if (distance > 12) {
    for (const candidate of players) {
      const x = ((candidate.x - from.x) * width) / 100;
      const y = ((candidate.y - from.y) * height) / 100;
      const reach = Math.hypot(x, y);
      if (reach < 1) continue;
      const alignment = -(pull.x * x + pull.y * y) / (distance * reach);
      const score = 3 * (1 - alignment) + (0.2 * Math.abs(distance * 4 - reach)) / reach;
      if (alignment < 0.86 || score >= best) continue;
      best = score;
      player = candidate;
    }
  }
  return {
    player,
    to: player ?? {
      x: clamp(from.x - (pull.x * 400) / width, 8, 92),
      y: clamp(from.y - (pull.y * 400) / height, 12, 92),
    },
  };
}

const BallFlight = ({
  toss,
  path,
  reduceMotion,
}: {
  toss: RoomToss;
  path?: BallPath;
  reduceMotion: boolean;
}) => {
  const projectile = useRef<HTMLSpanElement>(null);
  const arm = useRef<HTMLSpanElement>(null);
  const [phase, setPhase] = useState<"flight" | "impact" | "done">("flight");
  const [player] = useState(toss.player);
  const [sender] = useState(toss.sender);
  const [impact, setImpact] = useState(path?.to ?? player);

  useLayoutEffect(() => {
    const art = projectile.current;
    const surface = art?.parentElement;
    const scene = art?.closest<HTMLElement>(".scene-coordinate-space");
    if (!art || !surface || !scene) return;
    const width = scene.clientWidth || 1;
    const height = scene.clientHeight || 1;
    const from = path?.from ?? handPoint(sender, width, height);
    const to = path?.to ?? playerImpactPoint(surface, player);
    setImpact(to);
    const direction = player.x < sender.x ? -1 : 1;
    const grip = path?.grip ?? { x: 0, y: 0 };
    const actor = scene.querySelector(
      `[data-toss-peer="${CSS.escape(sender.id)}"] .room-character-visual-layer.is-active`,
    );
    const followThrough =
      !reduceMotion &&
      actor?.animate(
        [
          { rotate: `${grip.x === 0 ? 0 : Math.sign(grip.x) * 7}deg` },
          { rotate: `${direction * 12}deg`, translate: `${direction * 8}px -3px`, offset: 0.28 },
          { rotate: "0deg", translate: "0 0" },
        ],
        { duration: 430, easing: "ease-in-out" },
      );
    const transform = (point: Point, degrees = 0) =>
      `translate3d(${point.x}cqw, ${point.y}cqh, 0) rotate(${degrees}deg)`;
    const timeline =
      !reduceMotion &&
      art.animate(
        Array.from({ length: 23 }, (_, frame) => {
          const progress = frame / 22;
          return { transform: transform(arcPoint(from, to, progress), progress * 270) };
        }),
        { duration: ROOM_BALL_IMPACT_MS, fill: "both" },
      );
    const swing =
      !reduceMotion &&
      arm.current?.animate(
        [
          armPose(grip),
          { ...armPose({ x: direction * 16, y: -20 }), offset: 0.38, opacity: 1 },
          { ...armPose({ x: direction * 19, y: 6 }), opacity: 0 },
        ],
        { duration: 210, fill: "forwards" },
      );
    let cleanup: number | undefined;
    const hit = window.setTimeout(
      () => {
        setPhase("impact");
        cleanup = window.setTimeout(() => setPhase("done"), 690);
      },
      reduceMotion ? 0 : ROOM_BALL_IMPACT_MS,
    );
    return () => {
      window.clearTimeout(hit);
      window.clearTimeout(cleanup);
      if (timeline) timeline.cancel();
      if (followThrough) followThrough.cancel();
      if (swing) swing.cancel();
    };
  }, [path, player, sender, reduceMotion]);

  return (
    <>
      <span
        ref={projectile}
        className="room-ball-flight room-ball-art"
        hidden={phase !== "flight" || reduceMotion}
        aria-hidden="true"
      />
      {phase === "flight" && !reduceMotion ? (
        <span
          ref={arm}
          className="room-ball-throw-arm"
          data-throwing-peer={sender.id}
          style={handStyle(sender)}
          aria-hidden="true"
        />
      ) : null}
      {phase === "impact" ? (
        <span className="room-ball-impact" data-ball-hit={player.id} style={positionStyle(impact)}>
          <span className="sr-only" role="status">
            {sender.nickname}把软球投向了{player.nickname}
          </span>
        </span>
      ) : null}
    </>
  );
};

export const RoomBallToss = ({
  holder,
  players,
  tosses,
  onToss,
  visible,
  reduceMotion,
}: {
  holder?: TossPlayer;
  players: TossPlayer[];
  tosses: RoomToss[];
  onToss: (peerId: string) => void | boolean;
  visible: boolean;
  reduceMotion: boolean;
}) => {
  const canvas = useRef<HTMLDivElement>(null);
  const guideId = useId();
  const ball = useRef<HTMLButtonElement>(null);
  const pickup = useRef<Animation | undefined>(undefined);
  const returnTimer = useRef<number | undefined>(undefined);
  const grab = useRef<{ id: number; start: Point; width: number; height: number } | undefined>(
    undefined,
  );
  const dragged = useRef(false);
  const nextThrowAt = useRef(0);
  const [possession, setPossession] = useState<"ground" | "rolling" | "held" | "thrown">("ground");
  const [aim, setAim] = useState<BallAim>();
  const [isGrabbing, setIsGrabbing] = useState(false);
  const [localShot, setLocalShot] = useState<{ toss: RoomToss; path: BallPath }>();
  const [showPlayers, setShowPlayers] = useState(false);
  const grip = aim?.grip;
  const canHold = Boolean(holder) && visible;
  const showGuide = visible && possession === "held" && !isGrabbing && !showPlayers;
  const guideTarget =
    showGuide && holder
      ? players.reduce<TossPlayer | undefined>(
          (nearest, player) =>
            !nearest ||
            Math.hypot(player.x - holder.x, player.y - holder.y) <
              Math.hypot(nearest.x - holder.x, nearest.y - holder.y)
              ? player
              : nearest,
          undefined,
        )
      : undefined;

  useEffect(() => {
    if (canHold) return;
    pickup.current?.cancel();
    window.clearTimeout(returnTimer.current);
    grab.current = undefined;
    setIsGrabbing(false);
    setAim(undefined);
    setLocalShot(undefined);
    setShowPlayers(false);
    setPossession("ground");
  }, [canHold]);

  useEffect(() => {
    if (possession !== "held" || isGrabbing || showPlayers) return;
    const timer = window.setTimeout(() => setPossession("ground"), 8_000);
    return () => window.clearTimeout(timer);
  }, [possession, isGrabbing, showPlayers]);

  useEffect(
    () => () => {
      pickup.current?.cancel();
      window.clearTimeout(returnTimer.current);
    },
    [],
  );

  const pickUp = () => {
    const surface = canvas.current;
    const button = ball.current;
    if (!holder || !visible || !surface || !button || possession !== "ground") return;
    if (reduceMotion) {
      setPossession("held");
      return;
    }
    const box = button.getBoundingClientRect();
    const bounds = surface.getBoundingClientRect();
    const from = { x: box.x + box.width / 2 - bounds.x, y: box.y + box.height / 2 - bounds.y };
    const hand = handPoint(holder, bounds.width, bounds.height);
    const to = { x: (hand.x * bounds.width) / 100, y: (hand.y * bounds.height) / 100 };
    setPossession("rolling");
    const roll = button.animate(
      [
        { transform: `translate3d(${from.x - to.x}px, ${from.y - to.y}px, 0)`, rotate: "0deg" },
        { transform: "translate3d(0, 30px, 0)", rotate: "150deg", offset: 0.8 },
        { transform: "translate3d(0, 0, 0)", rotate: "180deg" },
      ],
      { duration: pickupDuration, easing: "cubic-bezier(.2,.55,.35,1)", fill: "both" },
    );
    pickup.current = roll;
    void roll.finished.then(
      () => {
        if (pickup.current !== roll) return;
        setPossession("held");
        pickup.current = undefined;
        roll.cancel();
      },
      () => undefined,
    );
  };

  const throwAt = (player: TossPlayer | undefined, preview?: BallPath) => {
    const surface = canvas.current;
    const now = performance.now();
    if (
      !visible ||
      possession !== "held" ||
      !holder ||
      !surface ||
      !player ||
      now < nextThrowAt.current ||
      !players.some((candidate) => candidate.id === player.id)
    )
      return;
    const bounds = surface.getBoundingClientRect();
    const path = preview ?? {
      from: handPoint(holder, bounds.width, bounds.height),
      to: playerImpactPoint(surface, player),
    };
    if (onToss(player.id) === false) return;
    nextThrowAt.current = now + 1_650;
    setLocalShot({ toss: { id: `local-ball-${now}`, sender: holder, player }, path });
    setShowPlayers(false);
    setPossession("thrown");
    returnTimer.current = window.setTimeout(() => {
      setLocalShot(undefined);
      setPossession("ground");
    }, ROOM_BALL_IMPACT_MS + 690);
  };
  const getPull = (event: PointerEvent<HTMLButtonElement>) => ({
    x: clamp(event.clientX - (grab.current?.start.x ?? event.clientX), -130, 130),
    y: clamp(event.clientY - (grab.current?.start.y ?? event.clientY), -130, 130),
  });

  return (
    <div className="room-ball-play" ref={canvas} data-guide-motion={!reduceMotion || undefined}>
      {visible && aim && dragged.current ? (
        <>
          {Array.from({ length: 10 }, (_, index) => {
            const point = arcPoint(aim.from, aim.to, (index + 1) / 11);
            return (
              <i
                className="room-ball-path-dot"
                key={index}
                style={positionStyle(point)}
                aria-hidden="true"
              />
            );
          })}
          {aim.player ? (
            <span className="room-ball-target" style={positionStyle(aim.to)} aria-hidden="true" />
          ) : null}
        </>
      ) : null}
      {holder || possession === "ground" ? (
        <>
          <button
            ref={ball}
            type="button"
            className="room-ball"
            style={
              possession !== "ground" && holder ? handStyle(holder) : positionStyle(groundPosition)
            }
            data-possession={possession}
            data-moving={(visible && !reduceMotion) || undefined}
            data-wind={grip ? (grip.x >= 0 ? "right" : "left") : undefined}
            data-ready={guideTarget ? true : undefined}
            title={possession === "ground" ? "捡起软球" : undefined}
            aria-label={possession === "held" ? "投软球" : "捡起软球"}
            aria-describedby={possession === "held" ? guideId : undefined}
            aria-expanded={possession === "held" ? showPlayers : undefined}
            aria-disabled={!holder || possession === "rolling" || possession === "thrown"}
            onPointerDown={(event) => {
              const bounds = canvas.current?.getBoundingClientRect();
              if (
                !visible ||
                possession !== "held" ||
                !event.isPrimary ||
                event.button !== 0 ||
                !bounds?.width ||
                !bounds.height
              )
                return;
              event.currentTarget.setPointerCapture(event.pointerId);
              setIsGrabbing(true);
              grab.current = {
                id: event.pointerId,
                start: { x: event.clientX, y: event.clientY },
                width: bounds.width,
                height: bounds.height,
              };
              dragged.current = false;
            }}
            onPointerMove={(event) => {
              const active = grab.current;
              const surface = canvas.current;
              if (active?.id !== event.pointerId || !holder || !surface) return;
              const offset = getPull(event);
              const distance = Math.hypot(offset.x, offset.y);
              if (distance > 12) {
                dragged.current = true;
                setShowPlayers(false);
              }
              if (!dragged.current) return;
              const { width, height } = active;
              const hand = handPoint(holder, width, height);
              const target = getAim(hand, offset, width, height, players);
              const scale = distance > 30 ? 30 / distance : 1;
              const grip = { x: offset.x * scale, y: offset.y * scale };
              setAim({
                from: slidePoint(hand, grip, width, height),
                to: target.player ? playerImpactPoint(surface, target.player) : target.to,
                player: target.player,
                grip,
              });
            }}
            onPointerUp={(event) => {
              if (grab.current?.id !== event.pointerId) return;
              if (dragged.current && aim) throwAt(aim.player, aim);
              grab.current = undefined;
              setIsGrabbing(false);
              setAim(undefined);
            }}
            onLostPointerCapture={() => {
              grab.current = undefined;
              setIsGrabbing(false);
              setAim(undefined);
            }}
            onClick={(event) => {
              if (possession === "ground") pickUp();
              if (
                possession === "held" &&
                players.length > 0 &&
                (event.detail === 0 || !dragged.current)
              )
                setShowPlayers((open) => !open);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              grab.current = undefined;
              setIsGrabbing(false);
              setAim(undefined);
              setShowPlayers(false);
              if (possession === "held") setPossession("ground");
            }}
          >
            {possession === "held" ? (
              <span
                className="room-ball-arm"
                style={grip ? armPose(grip) : undefined}
                aria-hidden="true"
              />
            ) : (
              <span className="room-ball-floor-shadow" aria-hidden="true" />
            )}
            <span
              className="room-ball-art"
              style={grip ? { transform: `translate(${grip.x}px, ${grip.y}px)` } : undefined}
              aria-hidden="true"
            />
          </button>
          {possession === "held" ? (
            <span id={guideId} className="sr-only">
              {players.length
                ? "按住球往后拉，松手投出。也可按回车选择队友。"
                : "等好友入座后就能投球。"}
            </span>
          ) : null}
          {guideTarget && holder ? <BallPickupGuide holder={holder} target={guideTarget} /> : null}
          {showPlayers && holder ? (
            <div
              className="room-ball-players"
              aria-label="把软球投向"
              style={handStyle(holder)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                setShowPlayers(false);
                canvas.current?.querySelector<HTMLButtonElement>(".room-ball")?.focus();
              }}
            >
              {players.map((player) => (
                <button
                  type="button"
                  key={player.id}
                  onClick={() => {
                    throwAt(player);
                    canvas.current?.querySelector<HTMLButtonElement>(".room-ball")?.focus();
                  }}
                >
                  投给{player.nickname}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {visible && localShot ? (
        <BallFlight key={localShot.toss.id} {...localShot} reduceMotion={reduceMotion} />
      ) : null}
      {visible &&
        tosses.map((toss) => <BallFlight key={toss.id} toss={toss} reduceMotion={reduceMotion} />)}
    </div>
  );
};
