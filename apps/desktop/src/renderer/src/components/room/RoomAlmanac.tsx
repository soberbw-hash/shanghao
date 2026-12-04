import { useEffect, useId, useState, type RefObject } from "react";
import { X } from "lucide-react";
import { motion } from "framer-motion";
import {
  getGeneralRoomAlmanacAdvice,
  getPersonalAlmanacLifeNumber,
  getPersonalAlmanacStarSign,
  roomAlmanacMicAdvice,
  type RoomAlmanacAdvice,
} from "@private-voice/shared";
import type { RoomChronicleClient } from "../../features/room/RoomChronicleClient";
import { useRoomStore } from "../../store/roomStore";
import { useAccountStore } from "../../store/accountStore";
import { usePersonalAlmanac } from "../../features/account/usePersonalAlmanac";
import { DailyFortune, PersonalAlmanacIntro } from "../account/PersonalAlmanac";
import { getRoomFestival, roomFestivalNames } from "../../features/voice-scene/roomFestivals";
import {
  getAlmanacLuckyColor,
  loadTraditionalAlmanac,
} from "../../features/voice-scene/roomAlmanacExtras";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { useVisualVisibility } from "../../hooks/useVisualVisibility";
import { motionCurve, motionDuration } from "../../features/motion/motionSystem";
import { useAlmanacDialogMotion } from "./useAlmanacDialogMotion";
import { DialogPending } from "../base/AppDialog";
import paper from "../../assets/scenes/shanghao-room/almanac-paper-slip.webp";
import sealedBack from "../../assets/scenes/shanghao-room/almanac-sealed-back.webp";
import "./RoomAlmanac.css";

const plainTerms: Readonly<Record<string, string>> = {
  会亲友: "和亲友见面",
  入学: "入学",
  扫舍: "打扫屋子",
  扫舍宇: "打扫屋子",
  移徙: "搬入新家",
  入宅: "搬入新家",
  出行: "出门远行",
  嫁娶: "办婚礼",
  沐浴: "洗澡",
  修造: "修建房屋",
  裁衣: "裁做衣服",
  栽种: "栽种花木",
  动土: "动工挖土",
  安床: "安置床铺",
  交易: "做买卖",
  启钻: "迁葬",
  安葬: "安葬",
  余事勿取: "其余的事暂缓",
  诸事不宜: "诸事暂缓",
};

const readable = (terms: string[]): string =>
  [
    ...new Set(
      Object.entries(plainTerms).flatMap(([term, translation]) =>
        terms.includes(term) ? [translation] : [],
      ),
    ),
  ]
    .slice(0, 3)
    .join(" · ");

function AdviceRows({
  traditional,
  room,
}: {
  traditional?: { good: string; avoid: string };
  room: RoomAlmanacAdvice;
}) {
  return (
    <>
      <dl className="room-almanac-rows" aria-label="宜忌">
        {(
          [
            ["good", "宜"],
            ["avoid", "忌"],
          ] as const
        ).map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {traditional ? <p className="room-almanac-traditional">{traditional[key]}</p> : null}
              <p className="room-almanac-room-line">{room[key]}</p>
            </dd>
          </div>
        ))}
      </dl>
      {room.game ? <small className="room-almanac-game">《{room.game}》</small> : null}
    </>
  );
}

const sealReveal = { rotateY: [-180, -180, -116, 0] };
const traditionalText = (terms: string[]) =>
  readable(terms) || terms.slice(0, 2).join(" · ") || "无记载";

export function RoomAlmanac({
  id,
  origin,
  open,
  revealFortune,
  onClose,
  today,
  transport,
}: {
  id: string;
  origin: RefObject<HTMLButtonElement | null>;
  open: boolean;
  revealFortune?: boolean;
  onClose: () => void;
  today: string;
  transport?: RoomChronicleClient;
}) {
  const titleId = useId();
  const reduceMotion = usePrefersReducedMotion();
  const visible = useVisualVisibility();
  const available = useRoomStore((state) => state.chronicle?.archiveAvailable === true);
  const userId = useAccountStore((state) =>
    state.snapshot.status === "signed_in" ? state.snapshot.profile?.userId : undefined,
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const { dialog, slip, close, syncClosed } = useAlmanacDialogMotion({
    open,
    visible,
    reduceMotion,
    origin,
    onDismiss: () => {
      setProfileOpen(false);
      onClose();
    },
  });
  const personal = usePersonalAlmanac(userId, open, today);
  const { state: personalState, run: runPersonal } = personal;
  const [traditional, setTraditional] = useState<{
    date: string;
    data: Awaited<ReturnType<typeof loadTraditionalAlmanac>>;
  }>();
  const [failed, setFailed] = useState("");
  const [advice, setAdvice] = useState<{
    transport: RoomChronicleClient;
    today: string;
    data?: RoomAlmanacAdvice;
  }>();
  const festival = getRoomFestival(Date.parse(today + "T20:00:00+08:00"));
  const data = traditional?.date === today ? traditional.data : undefined;
  const color = getAlmanacLuckyColor(today);
  const animateReveal = open && visible && !reduceMotion;
  const roomAdviceLoaded = advice?.transport === transport && advice?.today === today;
  const roomAdvice = available && roomAdviceLoaded ? advice?.data : undefined;
  const needsPersonalDraw = Boolean(
    personalState && !personalState.needsIntro && !personalState.sign && !profileOpen,
  );
  const loading =
    (!data && failed !== today) ||
    (available && Boolean(transport) && !roomAdviceLoaded) ||
    Boolean(userId && !personalState && personal.busy) ||
    (needsPersonalDraw && !personal.error);
  const room =
    roomAdvice?.sourceDate || roomAdvice?.game
      ? roomAdvice.good === "开打前对一遍麦，「左边有人」四个字都得听全"
        ? roomAlmanacMicAdvice
        : roomAdvice
      : getGeneralRoomAlmanacAdvice(today);

  useEffect(() => {
    if (needsPersonalDraw) void runPersonal({ action: "draw" });
  }, [needsPersonalDraw, personalState, runPersonal]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setFailed("");
    void loadTraditionalAlmanac(today)
      .then((data) => {
        if (active) setTraditional({ date: today, data });
      })
      .catch(() => {
        if (active) setFailed(today);
      });
    return () => {
      active = false;
    };
  }, [today, open]);

  useEffect(() => {
    if (!open || !available || !transport) return;
    let active = true;
    void transport.readArchive().then(
      ({ advice }) => {
        if (active) setAdvice({ transport, today, data: advice });
      },
      () => {
        if (active) setAdvice({ transport, today });
      },
    );
    return () => {
      active = false;
    };
  }, [open, available, transport, today]);

  return (
    <>
      <dialog
        id={id}
        ref={dialog}
        className="room-almanac app-dialog"
        aria-labelledby={titleId}
        onClose={syncClosed}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          close();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div className="room-almanac-slip" ref={slip}>
          <motion.div
            className="room-almanac-card"
            initial={false}
            animate={animateReveal ? sealReveal : { rotateY: open || reduceMotion ? 0 : -180 }}
            transition={
              animateReveal
                ? {
                    duration: motionDuration.slow,
                    ease: motionCurve.move,
                    times: [0, 0.31, 0.55, 1],
                  }
                : { duration: 0 }
            }
          >
            <div className="room-almanac-face room-almanac-back" aria-hidden="true">
              <img className="room-almanac-paper-art" src={paper} alt="" draggable={false} />
              <img className="room-almanac-back-art" src={sealedBack} alt="" draggable={false} />
            </div>
            <div className="room-almanac-face room-almanac-front">
              <img className="room-almanac-paper-art" src={paper} alt="" draggable={false} />
              <div className="room-almanac-content">
                <header className="room-almanac-header">
                  <h2 id={titleId}>今日黄历</h2>
                  <div className="room-almanac-date">
                    <span>
                      {today.slice(5).replace("-", "月")}日
                      {!loading && data ? ` · ${data.caption}` : ""}
                      {festival
                        ? ` · ${roomFestivalNames[festival]}`
                        : !loading && data?.term
                          ? ` · ${data.term}`
                          : ""}
                    </span>
                    <span
                      className="room-almanac-color"
                      title="所有人同一天看到同一颜色，随日期轮换"
                    >
                      <span
                        className="room-almanac-color-dot"
                        style={{ backgroundColor: color.hex }}
                      />
                      今日色 <strong>{color.name}</strong>
                    </span>
                  </div>
                  <button
                    className="room-almanac-close"
                    type="button"
                    onClick={close}
                    aria-label="关闭黄历"
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </header>
                {loading ? (
                  <DialogPending label="正在翻看黄历…" />
                ) : (
                  <div className="room-almanac-body app-dialog-reveal">
                    <section className="room-almanac-section">
                      <AdviceRows
                        traditional={
                          data
                            ? {
                                good: traditionalText(data.good),
                                avoid: traditionalText(data.avoid),
                              }
                            : undefined
                        }
                        room={room}
                      />
                    </section>
                    {data ? (
                      <section className="room-almanac-facts" aria-label="吉凶、生肖与吉时">
                        <div className="room-almanac-fact-labels">
                          <span>
                            吉时 <small>北京时间</small>
                          </span>
                          <span className="room-almanac-day-facts">
                            <span className="room-almanac-day-luck">
                              当日吉凶 <strong>{data.luck}</strong>
                            </span>
                            <span className="room-almanac-zodiac">
                              生肖相冲 <strong>{data.zodiacClash}</strong>
                            </span>
                          </span>
                        </div>
                        <ul className="room-almanac-hours" aria-label="吉时">
                          {data.luckyHours.map((hours) => (
                            <li key={hours}>{hours}</li>
                          ))}
                        </ul>
                      </section>
                    ) : (
                      <p role="status" className="room-almanac-loading">
                        当天黄历暂时无法加载。
                      </p>
                    )}
                    {open ? (
                      <DailyFortune
                        date={today}
                        reveal={revealFortune}
                        starSign={
                          personalState
                            ? getPersonalAlmanacStarSign(personalState.profile)
                            : undefined
                        }
                        luckyNumber={personalState?.sign?.luckyNumber}
                        lifeNumber={
                          personalState
                            ? getPersonalAlmanacLifeNumber(personalState.profile)
                            : undefined
                        }
                        onEdit={userId ? () => setProfileOpen(true) : undefined}
                        onDraw={
                          personalState?.needsIntro && !personal.busy
                            ? () => void runPersonal({ action: "draw" })
                            : undefined
                        }
                        onRetry={
                          personal.error && !personal.busy
                            ? () => void runPersonal({ action: "read" })
                            : undefined
                        }
                      />
                    ) : null}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </dialog>
      {profileOpen && open && userId ? (
        <PersonalAlmanacIntro
          controls={personal}
          onDismiss={() => setProfileOpen(false)}
          editing={!personalState?.needsIntro}
        />
      ) : null}
    </>
  );
}
