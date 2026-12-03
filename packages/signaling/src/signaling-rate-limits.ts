import { decodeMemberAvailability } from "@private-voice/shared";
import type { SignalEnvelope } from "./protocol";

export const RATE_LIMITS: Record<string, { windowMs: number; limit: number }> = {
  chronicle_control: { windowMs: 10_000, limit: 12 },
  chronicle_archive_request: { windowMs: 10_000, limit: 10 },
  replay_control: { windowMs: 10_000, limit: 20 },
  chronicle_audio: { windowMs: 60_000, limit: 6 },
  chat_message: { windowMs: 10_000, limit: 40 },
  chat_recall: { windowMs: 10_000, limit: 12 },
  room_collection_add: { windowMs: 10_000, limit: 6 },
  room_collection_remove: { windowMs: 10_000, limit: 10 },
  knock_event: { windowMs: 10_000, limit: 1 },
  scene_reaction: { windowMs: 10_000, limit: 12 },
  member_availability: { windowMs: 10_000, limit: 12 },
  member_state: { windowMs: 10_000, limit: 40 },
  peer_offer: { windowMs: 10_000, limit: 40 },
  peer_answer: { windowMs: 10_000, limit: 40 },
  peer_restart_request: { windowMs: 10_000, limit: 20 },
  ice_candidate: { windowMs: 10_000, limit: 160 },
  audio_chunk: { windowMs: 1_000, limit: 120 },
  audio_path_state: { windowMs: 10_000, limit: 40 },
  audio_resync_request: { windowMs: 10_000, limit: 20 },
  audio_resync_ack: { windowMs: 10_000, limit: 20 },
  screen_frame: { windowMs: 1_000, limit: 24 },
  screen_share_state: { windowMs: 10_000, limit: 10 },
  screen_path_state: { windowMs: 10_000, limit: 30 },
  request_daily_room_reports: { windowMs: 10_000, limit: 6 },
  publish_recording_recap: { windowMs: 60_000, limit: 4 },
  cloud_ai_cancel: { windowMs: 60_000, limit: 12 },
};

export function signalRateLimitKey(message: SignalEnvelope): string {
  return message.type === "scene_reaction" && decodeMemberAvailability(message.targetPeerId)
    ? "member_availability"
    : message.type;
}
