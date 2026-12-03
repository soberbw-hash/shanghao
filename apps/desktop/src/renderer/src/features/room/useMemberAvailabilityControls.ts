import { useEffect, useRef, useState } from "react";
import { PushToTalkState, RoomLifecycleState, type SceneReaction } from "@private-voice/shared";
import { useRoomStore } from "../../store/roomStore";
import { resumeRoomAudioEvent, useAudioStore } from "../../store/audioStore";
import { useAppStore } from "../../store/appStore";
import { desktopApi } from "../../utils/desktopApi";
import { holdAudioSend, setAudioSendEnabled } from "../audio/audioSendGate";
import { beginAvailabilitySoundTransition } from "../audio/availabilitySoundTransition";
import { playUiSound } from "../audio/uiSound";
import { encodeMemberAvailability, type MemberAvailability } from "./memberAvailability";
import {
  MemberAvailabilityController,
  type AvailabilityChoice,
} from "./memberAvailabilityController";

// Older room servers count status updates against the same budget as quick messages.
const availabilitySyncIntervalMs = 1_700;

export function useMemberAvailabilityControls(
  canSend: boolean,
  send: (target: string, emoji: SceneReaction["emoji"]) => Promise<void>,
  clearAwayScene?: () => boolean,
) {
  const roomId = useRoomStore((state) => state.room.roomId);
  const membership = useRoomStore((state) =>
    state.room.members
      .filter((member) => !member.isEmptySlot)
      .map((member) => member.id)
      .sort()
      .join("|"),
  );
  const [selection, setSelection] = useState<{ roomId: string; status?: MemberAvailability }>(
    () => ({
      roomId,
      status: useRoomStore.getState().room.members.find((member) => member.isLocal)
        ?.availabilityStatus,
    }),
  );
  const [pendingChoice, setPendingChoice] = useState<AvailabilityChoice>();
  const selected = useRef(selection);
  const publication = useRef("");
  const nextPublicationAt = useRef(0);
  const controller = useRef<MemberAvailabilityController | undefined>(undefined);
  const sendRef = useRef(send);
  sendRef.current = send;
  const clearAwaySceneRef = useRef(clearAwayScene);
  clearAwaySceneRef.current = clearAwayScene;
  const status = selection.roomId === roomId ? selection.status : undefined;

  useEffect(() => {
    let active = true;
    const ownsRoom = () => active && useRoomStore.getState().room.roomId === roomId;
    if (selected.current.roomId !== roomId) {
      selected.current = { roomId };
      setSelection(selected.current);
      setPendingChoice(undefined);
      publication.current = "";
      nextPublicationAt.current = 0;
    }
    const next = new MemberAvailabilityController({
      audio: () => useAudioStore.getState(),
      status: () => selected.current.status,
      ownsRoom,
      phone: async (enabled) => {
        if (!desktopApi.phoneMode) throw Error("phone_unavailable");
        await desktopApi.phoneMode.set(enabled);
        if (!ownsRoom()) return;
        const confirmed = await desktopApi.phoneMode.get();
        if (!ownsRoom()) return;
        if (confirmed.busy || confirmed.error || confirmed.active !== enabled)
          throw Error("phone_unconfirmed");
        useAudioStore.getState().setPhoneMode(confirmed.active);
      },
      pendingChoice: setPendingChoice,
      select: (nextStatus) => {
        selected.current = { roomId, status: nextStatus };
        setSelection(selected.current);
        useRoomStore.getState().setLocalAvailability(nextStatus);
        // Phone entry is sounded before Windows mutes outputs by usePhoneModeSync.
        if (!useAudioStore.getState().phoneModeActive)
          playUiSound(nextStatus ? "phone-mode-enter" : "phone-mode-exit");
      },
      hold: () => {
        const endSound = beginAvailabilitySoundTransition();
        const releaseAudio = holdAudioSend();
        for (const track of useRoomStore.getState().localStream?.getAudioTracks() ?? [])
          setAudioSendEnabled(track, false);
        return () => {
          releaseAudio();
          endSound();
        };
      },
      reconcile: () => {
        const audio = useAudioStore.getState();
        const room = useRoomStore.getState();
        for (const track of room.localStream?.getAudioTracks() ?? [])
          setAudioSendEnabled(
            track,
            room.room.lifecycleState === RoomLifecycleState.Open &&
              !audio.isMuted &&
              !audio.isDeafened &&
              !audio.phoneModeActive &&
              !audio.listenOnly &&
              (!audio.isPushToTalkEnabled || audio.pushToTalkState === PushToTalkState.Pressed),
          );
      },
      failed: () =>
        useAppStore.getState().pushToast({
          tone: "warning",
          title: "状态未能切换",
          description: "麦克风保持静音，请稍后重试。",
        }),
    });
    controller.current = next;
    const resume = (event: Event) => {
      if (!ownsRoom()) return;
      if (next.resumeAudio(clearAwaySceneRef.current?.())) event.preventDefault();
    };
    window.addEventListener(resumeRoomAudioEvent, resume);
    return () => {
      window.removeEventListener(resumeRoomAudioEvent, resume);
      active = false;
      next.dispose();
      if (controller.current === next) controller.current = undefined;
    };
  }, [roomId]);

  useEffect(() => {
    if (!canSend) {
      publication.current = "";
      return;
    }
    const key = `${roomId}|${membership}|${status ?? "available"}`;
    if (publication.current === key) return;
    const publish = () => {
      publication.current = key;
      nextPublicationAt.current = performance.now() + availabilitySyncIntervalMs;
      // Slow room delivery must not lock the local status buttons.
      void sendRef.current(encodeMemberAvailability(status), "👍").catch(() => {
        if (useRoomStore.getState().room.roomId !== roomId || publication.current !== key) return;
        publication.current = "";
        useAppStore.getState().pushToast({
          tone: "warning",
          title: "状态暂未同步",
          description: "本机状态已保留，连接恢复后重新同步。",
        });
      });
    };
    const delay = nextPublicationAt.current - performance.now();
    if (delay <= 0) {
      publish();
      return;
    }
    const timer = window.setTimeout(publish, delay);
    return () => window.clearTimeout(timer);
  }, [canSend, membership, roomId, status]);
  return {
    pendingChoice: selection.roomId === roomId ? pendingChoice : undefined,
    choose: (choice: AvailabilityChoice) => {
      controller.current?.choose(choice);
    },
  };
}
