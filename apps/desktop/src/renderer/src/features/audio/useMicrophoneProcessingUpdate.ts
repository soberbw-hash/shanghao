import { useRef, useState } from "react";
import { useSettingsStore } from "../../store/settingsStore";
import {
  applyMicrophoneProcessingPatch,
  type MicrophoneProcessingPatch,
} from "./microphoneSettingsTransaction";

/** Serialize processing changes across all microphone controls, including failed saves. */
export const useMicrophoneProcessingUpdate = (
  applyToInput: (patch: MicrophoneProcessingPatch) => Promise<boolean>,
) => {
  const inFlight = useRef(false);
  const [isProcessingPending, setIsProcessingPending] = useState(false);
  const saveSettings = useSettingsStore((state) => state.saveSettings);
  const isProcessingBusy = () => inFlight.current;
  const applyProcessingPatch = async (patch: MicrophoneProcessingPatch): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setIsProcessingPending(true);
    try {
      return await applyMicrophoneProcessingPatch(patch, {
        getSettings: () => useSettingsStore.getState().settings,
        saveSettings,
        apply: () => applyToInput(patch),
      });
    } finally {
      inFlight.current = false;
      setIsProcessingPending(false);
    }
  };
  return { applyProcessingPatch, isProcessingBusy, isProcessingPending };
};
