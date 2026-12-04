import { useEffect, useState } from "react";
import { HeadphoneOff, Music2, VolumeX } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

import type {
  ActiveQuickMusic,
  RoomMember,
  SceneReaction as SceneReactionModel,
  SceneZoneId,
} from "@private-voice/shared";
import { motionCurve } from "../../features/motion/motionSystem";
import { characterMotionTiming } from "../../features/voice-scene/characterMotionRuntime";
import { MusicActivityBadge, MusicProviderIcon } from "./MusicActivityBadge";
import { SceneReaction } from "./SceneReaction";

export interface SceneCharacterQuickMessage {
  id: string;
  content: string;
  createdAt: string;
}

const CHAT_BUBBLE_VISIBLE_MS = 4_200;

const CharacterChatBubble = ({
  message,
  shouldReduceMotion,
}: {
  message?: SceneCharacterQuickMessage;
  shouldReduceMotion: boolean;
}) => {
  const [visibleMessage, setVisibleMessage] = useState<SceneCharacterQuickMessage>();

  useEffect(() => {
    if (!message) {
      setVisibleMessage(undefined);
      return;
    }

    const createdAt = Date.parse(message.createdAt);
    const elapsed = Number.isFinite(createdAt) ? Math.max(0, Date.now() - createdAt) : 0;
    const remaining = CHAT_BUBBLE_VISIBLE_MS - elapsed;
    if (remaining <= 0) {
      setVisibleMessage(undefined);
      return;
    }

    setVisibleMessage(message);
    const timeout = window.setTimeout(() => {
      setVisibleMessage((current) => (current?.id === message.id ? undefined : current));
    }, remaining);
    return () => window.clearTimeout(timeout);
  }, [message]);

  return (
    <div className="scene-character-chat-bubble-position" aria-live="polite">
      <AnimatePresence initial={false} mode="wait">
        {visibleMessage ? (
          <motion.div
            key={visibleMessage.id}
            className="scene-character-chat-bubble"
            role="status"
            title={visibleMessage.content}
            initial={shouldReduceMotion ? false : { opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0, y: -3, scale: 0.98 }}
            transition={{
              duration: shouldReduceMotion ? 0 : characterMotionTiming.chatBubbleSeconds,
              ease: motionCurve.enter,
            }}
          >
            <span className="scene-character-chat-bubble-text">{visibleMessage.content}</span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

export const SceneCharacterCues = ({
  member,
  zone,
  atDesk,
  isLocallyMuted,
  shouldReduceMotion,
  reactions,
  chatBubble,
  quickMusic,
  onMuteQuickMusic,
}: {
  member: RoomMember;
  zone: SceneZoneId;
  atDesk: boolean;
  isLocallyMuted: boolean;
  shouldReduceMotion: boolean;
  reactions: SceneReactionModel[];
  chatBubble?: SceneCharacterQuickMessage;
  quickMusic?: ActiveQuickMusic;
  onMuteQuickMusic?: (playback: ActiveQuickMusic) => void;
}) => {
  const musicActivity = atDesk ? member.musicActivity : undefined;
  const sharingMusic = atDesk ? member.applicationAudioName : undefined;
  const messageSide = zone === "gameDesk3" ? "right" : "left";

  return (
    <div
      className="scene-character-cues"
      data-seated={atDesk || undefined}
      data-seat={zone}
      data-message-side={atDesk ? messageSide : undefined}
    >
      <div className="scene-character-messages">
        <SceneReaction reactions={reactions} shouldReduceMotion={shouldReduceMotion} />
        <CharacterChatBubble message={chatBubble} shouldReduceMotion={shouldReduceMotion} />
      </div>
      <div className="scene-character-audio-cues">
        {member.isDeafened ? (
          <span
            className="scene-character-cue room-character-deafened-badge"
            role="img"
            aria-label="已关闭扬声器"
            title="已关闭扬声器"
          >
            <HeadphoneOff aria-hidden="true" />
          </span>
        ) : null}
        {isLocallyMuted ? (
          <span
            className="scene-character-cue room-character-local-muted-badge"
            role="img"
            aria-label="已在本机静音"
            title="已在本机静音"
          >
            <VolumeX aria-hidden="true" />
          </span>
        ) : null}
        {quickMusic && atDesk ? (
          <button
            type="button"
            className="scene-character-cue quick-message-music-badge"
            title={`${member.isLocal ? "停止" : "屏蔽"}本次音乐：${quickMusic.title}`}
            aria-label={member.isLocal ? "停止本次音乐" : `屏蔽${quickMusic.nickname}本次音乐`}
            onClick={() => onMuteQuickMusic?.(quickMusic)}
          >
            <Music2 aria-hidden="true" />
            <i aria-hidden="true" />
          </button>
        ) : null}
        {musicActivity ? (
          <MusicActivityBadge activity={musicActivity} sharingName={sharingMusic} />
        ) : sharingMusic ? (
          <span
            className="scene-character-cue room-character-sharing-music"
            role="img"
            aria-label={`正在放歌：${sharingMusic}`}
            title={`正在放歌：${sharingMusic}`}
          >
            <MusicProviderIcon appName={sharingMusic} />
          </span>
        ) : null}
      </div>
    </div>
  );
};
