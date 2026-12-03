import { useEffect } from "react";
import { useAudioStore } from "../store/audioStore";
import { useSettingsStore } from "../store/settingsStore";
import { useAppStore } from "../store/appStore";
import { desktopApi } from "../utils/desktopApi";
import { useRoomStore } from "../store/roomStore";
import { playUiSound } from "../features/audio/uiSound";
import { setAudioSendEnabled } from "../features/audio/audioSendGate";
import { readAvailabilitySoundTransition } from "../features/audio/availabilitySoundTransition";

export function usePhoneModeSync(): void {
  useEffect(() => {
    if (!desktopApi.phoneMode) return;
    let verifiedActive = false;
    let eventRevision = 0;
    let confirmedActive = useAudioStore.getState().phoneModeActive ?? false;
    let lastEntryCue = 0;
    const apply = (
      state: { active: boolean; busy?: boolean; error?: string; entryCue?: number },
      live = false,
    ) => {
      if (state.active) {
        // Shut the outgoing track immediately, before React's transport effect.
        for (const track of useRoomStore.getState().localStream?.getAudioTracks() ?? [])
          setAudioSendEnabled(track, false);
      }
      useAudioStore.getState().setPhoneMode(state.active);
      if (
        live &&
        state.active &&
        state.busy &&
        !state.error &&
        state.entryCue &&
        state.entryCue !== lastEntryCue
      ) {
        lastEntryCue = state.entryCue;
        // This is an entering cue before Windows mutes outputs, not success.
        playUiSound("phone-mode-enter");
      }
      if (!state.busy && !state.error) {
        // Busy/error states represent the privacy gate, not a completed native
        // transition. Reconciliation and duplicate acknowledgements stay quiet.
        if (live && !state.active && confirmedActive && !readAvailabilitySoundTransition().active)
          playUiSound("phone-mode-exit");
        confirmedActive = state.active;
      }
      if (state.error)
        useAppStore
          .getState()
          .pushToast({ tone: "warning", title: "系统音频状态未确认", description: state.error });
      if (
        state.active &&
        !state.busy &&
        !state.error &&
        !verifiedActive &&
        !readAvailabilitySoundTransition().active
      ) {
        useAppStore.getState().pushToast({
          tone: "success",
          title: "电话模式已开启",
          description: "麦克风与应用声音已静音",
        });
      }
      if (!state.active) verifiedActive = false;
      else if (!state.busy && !state.error) verifiedActive = true;
    };
    const unsubscribe = desktopApi.phoneMode.onChanged((state) => {
      eventRevision++;
      apply(state, true);
    });
    void desktopApi.phoneMode
      .get()
      .then((state) => {
        if (eventRevision === 0) apply(state);
      })
      .catch(() => undefined);
    let previous = "";
    const sync = () => {
      const settings = useSettingsStore.getState().settings;
      if (!settings) return;
      const selectedDevices = {
        inputDeviceId: settings.preferredInputDeviceId ?? "",
        outputDeviceId: settings.preferredOutputDeviceId ?? "",
      };
      const key = JSON.stringify(selectedDevices);
      if (key === previous) return;
      previous = key;
      void desktopApi.phoneMode.devices(selectedDevices).catch(() => undefined);
    };
    const settingsOff = useSettingsStore.subscribe(sync),
      audioOff = useAudioStore.subscribe(sync);
    sync();
    return () => {
      unsubscribe();
      settingsOff();
      audioOff();
    };
  }, []);
}
