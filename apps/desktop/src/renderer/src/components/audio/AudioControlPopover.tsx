import { useEffect, useRef, useState, type Ref } from "react";

import { Keyboard, Smartphone, Volume2 } from "lucide-react";
import { motion } from "framer-motion";

import type { AppSettings, AudioDeviceDescriptor } from "@private-voice/shared";
import { cn } from "@private-voice/ui";

import { Button } from "../base/Button";
import { SegmentedControl } from "../base/SegmentedControl";
import { ShortcutInput } from "../base/ShortcutInput";
import { Slider } from "../base/Slider";
import { Switch } from "../base/Switch";
import { popoverSurfaceVariants, reducedFadeVariants } from "../../features/motion/motionPresets";
import { MIC_TEST_DURATION_SECONDS, type MicTestPhase } from "../../hooks/useMicTest";
import { usePrefersReducedMotion } from "../../hooks/usePrefersReducedMotion";
import { PHONE_MIC_DEVICE_ID } from "../../features/audio/phoneMicSource";
import { BackgroundAudioBalanceSwitch } from "./BackgroundAudioBalance";

export interface MicrophoneTestControls {
  phase: MicTestPhase;
  level: number;
  isClipping: boolean;
  remainingSeconds?: number;
  error?: string;
  onToggle: () => void;
  onPlaySystemCapture: () => void;
  onPlayProcessed: () => void;
}

interface AudioControlPopoverProps {
  presetControlHost?: Ref<HTMLDivElement>;
  isOpen?: boolean;
  title: string;
  devices: AudioDeviceDescriptor[];
  deviceId?: string;
  volume: number;
  min: number;
  max: number;
  onDeviceChange: (deviceId?: string) => void;
  onVolumePreview: (volume: number) => void;
  onVolumeCommit: (volume: number) => void;
  onTest?: () => void;
  onReset: () => void;
  autoGainEnabled?: boolean;
  onAutoGainChange?: (enabled: boolean) => void;
  noiseSuppressionEnabled?: boolean;
  noiseSuppressionStrength?: AppSettings["noiseSuppressionStrength"];
  onNoiseSuppressionStrengthChange?: (
    strength: NonNullable<AppSettings["noiseSuppressionStrength"]>,
  ) => void;
  isNoiseSuppressionSwitching?: boolean;
  onNoiseSuppressionChange?: (enabled: boolean) => void;
  echoCancellationEnabled?: boolean;
  onEchoCancellationChange?: (enabled: boolean) => void;
  voiceEnhancementEnabled?: boolean;
  onVoiceEnhancementChange?: (enabled: boolean) => void;
  pushToTalkEnabled?: boolean;
  pushToTalkShortcut?: string;
  onPushToTalkEnabledChange?: (enabled: boolean) => void;
  onPushToTalkShortcutChange?: (shortcut: string) => void;
  microphoneTest?: MicrophoneTestControls;
  loudnessBalanceEnabled?: boolean;
  onLoudnessBalanceChange?: (enabled: boolean) => void;
}

export const AudioControlPopover = ({
  presetControlHost,
  isOpen = true,
  title,
  devices,
  deviceId,
  volume,
  min,
  max,
  onDeviceChange,
  onVolumePreview,
  onVolumeCommit,
  onTest,
  onReset,
  autoGainEnabled,
  onAutoGainChange,
  noiseSuppressionEnabled,
  noiseSuppressionStrength,
  onNoiseSuppressionStrengthChange,
  isNoiseSuppressionSwitching,
  onNoiseSuppressionChange,
  echoCancellationEnabled,
  onEchoCancellationChange,
  voiceEnhancementEnabled,
  onVoiceEnhancementChange,
  pushToTalkEnabled,
  pushToTalkShortcut,
  onPushToTalkEnabledChange,
  onPushToTalkShortcutChange,
  microphoneTest,
  loudnessBalanceEnabled,
  onLoudnessBalanceChange,
}: AudioControlPopoverProps) => {
  const [draftVolume, setDraftVolume] = useState(volume);
  const popoverRef = useRef<HTMLDivElement>(null);
  const reduceMotion = usePrefersReducedMotion();
  useEffect(() => setDraftVolume(volume), [volume]);

  const commit = () => onVolumeCommit(draftVolume);
  const hasMicrophoneProcessing =
    typeof noiseSuppressionEnabled === "boolean" ||
    typeof autoGainEnabled === "boolean" ||
    typeof echoCancellationEnabled === "boolean" ||
    typeof voiceEnhancementEnabled === "boolean";
  const hasSpeakingMode =
    typeof pushToTalkEnabled === "boolean" &&
    Boolean(onPushToTalkEnabledChange) &&
    Boolean(onPushToTalkShortcutChange);
  const canPlayMicTest =
    microphoneTest?.phase === "ready" || microphoneTest?.phase.startsWith("playing_");
  const isRecordingMicTest = microphoneTest?.phase === "recording";
  const micTestStatus = (() => {
    if (!microphoneTest) return undefined;
    if (microphoneTest.error) return microphoneTest.error;
    if (microphoneTest.phase === "ready") return "体检完成，可以试听对比";
    if (microphoneTest.phase === "playing_system") return "正在播放原声";
    if (microphoneTest.phase === "playing_processed") return "正在播放处理后声音";
    if (microphoneTest.phase !== "recording")
      return `录制 ${MIC_TEST_DURATION_SECONDS} 秒，听听处理前后的区别`;
    if (microphoneTest.isClipping) return "声音破了，请调低系统麦克风输入音量";
    if (microphoneTest.level > 0.18) return "麦克风正常";
    if (microphoneTest.level > 0.035) return "声音偏小，试着靠近麦克风";
    return "没收到声音，请检查静音和输入设备";
  })();
  const volumePercent = `${Math.round(draftVolume * 100)}%`;
  const volumeSlider = (
    <div className="audio-control-popover-slider">
      <Slider
        min={min}
        max={max}
        step={0.05}
        value={draftVolume}
        referenceValue={1}
        snapThreshold={0.05}
        aria-label={`${title}音量`}
        onChange={(event) => {
          const nextVolume = Number(event.currentTarget.value);
          setDraftVolume(nextVolume);
          onVolumePreview(nextVolume);
        }}
        onPointerUp={commit}
        onKeyUp={commit}
      />
    </div>
  );
  const deviceSelect = (
    <select
      value={deviceId || ""}
      aria-label={`${title}设备`}
      onChange={(event) => onDeviceChange(event.currentTarget.value || undefined)}
    >
      <option value="">系统默认</option>
      {devices.map((device) => (
        <option key={device.id} value={device.id}>
          {device.label || title}
        </option>
      ))}
      {title === "麦克风" ? <option value={PHONE_MIC_DEVICE_ID}>使用手机麦克风…</option> : null}
    </select>
  );
  const resetVolumeButton = (
    <button type="button" className="audio-control-reset" onClick={onReset}>
      恢复 100%
    </button>
  );
  const phoneMicButton = title === "麦克风" && (
    <button
      type="button"
      className="audio-control-phone-mic"
      onClick={() => onDeviceChange(PHONE_MIC_DEVICE_ID)}
    >
      <Smartphone aria-hidden="true" />
      使用手机麦克风
    </button>
  );
  const testSoundButton = onTest && (
    <button type="button" className="audio-control-test" onClick={onTest}>
      <Volume2 aria-hidden="true" />
      播放测试音
    </button>
  );

  return (
    <motion.div
      ref={popoverRef}
      className={cn("audio-control-popover", hasMicrophoneProcessing && "is-microphone")}
      variants={reduceMotion ? reducedFadeVariants : popoverSurfaceVariants}
      initial="initial"
      animate={isOpen ? "open" : "closed"}
      aria-hidden={!isOpen}
      inert={!isOpen}
      style={{ pointerEvents: isOpen ? "auto" : "none" }}
      onAnimationStart={() => {
        if (popoverRef.current) popoverRef.current.style.willChange = "transform, opacity";
      }}
      onAnimationComplete={() => {
        if (popoverRef.current) popoverRef.current.style.willChange = "";
      }}
    >
      <div className="audio-control-popover-header">
        <div className="audio-control-popover-heading">
          <strong>{title}</strong>
          {!hasMicrophoneProcessing && <span>{volumePercent}</span>}
        </div>
        {presetControlHost && <div ref={presetControlHost} className="audio-device-presets-host" />}
      </div>
      {hasMicrophoneProcessing ? (
        <section
          className="audio-control-processing"
          aria-labelledby="microphone-processing"
          aria-busy={isNoiseSuppressionSwitching}
        >
          <div className="audio-control-section-heading">
            <strong id="microphone-processing">语音处理</strong>
          </div>
          <div className="audio-control-noise">
            {typeof noiseSuppressionEnabled === "boolean" && onNoiseSuppressionChange ? (
              <div
                className="audio-control-processing-option"
                data-audio-setting="noise-suppression"
              >
                <span>
                  <strong>降噪</strong>
                </span>
                <Switch
                  isChecked={noiseSuppressionEnabled}
                  isBusy={isNoiseSuppressionSwitching}
                  ariaLabel="切换降噪"
                  onChange={onNoiseSuppressionChange}
                />
              </div>
            ) : null}
            {onNoiseSuppressionStrengthChange && (
              <div
                role="group"
                aria-label="降噪强度"
                aria-disabled={!noiseSuppressionEnabled || isNoiseSuppressionSwitching}
              >
                <div className="audio-control-speaking-mode">
                  <SegmentedControl
                    value={noiseSuppressionStrength ?? "auto"}
                    options={[
                      { value: "auto", label: "自动" },
                      { value: "low", label: "低" },
                      { value: "strong", label: "强" },
                    ]}
                    onChange={(value) => {
                      if (
                        noiseSuppressionEnabled &&
                        !isNoiseSuppressionSwitching &&
                        (value === "auto" || value === "low" || value === "strong")
                      )
                        onNoiseSuppressionStrengthChange(value);
                    }}
                  />
                </div>
              </div>
            )}
          </div>
          {typeof echoCancellationEnabled === "boolean" && onEchoCancellationChange ? (
            <div className="audio-control-processing-option" data-audio-setting="echo-cancellation">
              <span>
                <strong>回声消除</strong>
                <small>减少扬声器声音回传</small>
              </span>
              <Switch
                isChecked={Boolean(echoCancellationEnabled)}
                isBusy={isNoiseSuppressionSwitching}
                ariaLabel="切换回声消除"
                onChange={onEchoCancellationChange}
              />
            </div>
          ) : null}
          {typeof voiceEnhancementEnabled === "boolean" && onVoiceEnhancementChange ? (
            <div className="audio-control-processing-option" data-audio-setting="voice-enhancement">
              <span>
                <strong>人声增强</strong>
              </span>
              <Switch
                isChecked={voiceEnhancementEnabled}
                isBusy={isNoiseSuppressionSwitching}
                ariaLabel="切换人声增强"
                onChange={onVoiceEnhancementChange}
              />
            </div>
          ) : null}
          {typeof autoGainEnabled === "boolean" && onAutoGainChange ? (
            <div className="audio-control-processing-option" data-audio-setting="auto-gain">
              <span>
                <strong>自动增益</strong>
                <small>自动平衡说话音量</small>
              </span>
              <Switch
                isChecked={autoGainEnabled}
                isBusy={isNoiseSuppressionSwitching}
                ariaLabel="切换自动增益"
                onChange={onAutoGainChange}
              />
            </div>
          ) : null}
        </section>
      ) : null}
      {hasMicrophoneProcessing || hasSpeakingMode || microphoneTest ? (
        <div className="audio-control-microphone-tools">
          {hasSpeakingMode ? (
            <section
              className="audio-control-section audio-control-speaking-section"
              aria-labelledby="microphone-speaking-mode"
            >
              <div className="audio-control-section-heading">
                <strong id="microphone-speaking-mode">说话模式</strong>
              </div>
              <div className="audio-control-speaking-mode">
                <SegmentedControl
                  value={pushToTalkEnabled ? "ptt" : "open"}
                  options={[
                    { value: "open", label: "自由麦" },
                    { value: "ptt", label: "按键说话" },
                  ]}
                  onChange={(value) => onPushToTalkEnabledChange?.(value === "ptt")}
                />
              </div>
              <div className="audio-control-shortcut">
                <div className="audio-control-shortcut-editor" inert={!pushToTalkEnabled}>
                  <ShortcutInput
                    value={pushToTalkShortcut || "Space"}
                    onChange={(shortcut) => onPushToTalkShortcutChange?.(shortcut)}
                    defaultValue="Space"
                    compact
                  />
                </div>
                {!pushToTalkEnabled && (
                  <div className="audio-control-shortcut-hint">
                    <Keyboard size={14} aria-hidden="true" />
                    <span>开启按键说话后可设置快捷键</span>
                  </div>
                )}
              </div>
            </section>
          ) : null}
          {microphoneTest ? (
            <section
              className="audio-control-section audio-control-mic-test"
              aria-labelledby="microphone-health-check"
            >
              <div className="audio-control-section-heading">
                <strong id="microphone-health-check">麦克风体检</strong>
                {isRecordingMicTest ? (
                  <span className="audio-control-mic-test-countdown tabular-nums" role="timer">
                    还剩 {microphoneTest.remainingSeconds ?? MIC_TEST_DURATION_SECONDS} 秒
                  </span>
                ) : null}
              </div>
              <small className="audio-control-mic-test-description">{micTestStatus}</small>
              {isRecordingMicTest ? (
                <div
                  className="audio-control-mic-test-meter"
                  role="meter"
                  aria-label="麦克风输入音量"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(microphoneTest.level * 100)}
                >
                  <span
                    className={cn(microphoneTest.isClipping && "is-clipping")}
                    style={{ transform: `scaleX(${microphoneTest.level})` }}
                  />
                </div>
              ) : null}
              <div className="audio-control-mic-test-actions">
                <Button
                  variant={microphoneTest.phase === "recording" ? "danger" : "secondary"}
                  className="audio-control-mic-test-primary"
                  onClick={microphoneTest.onToggle}
                >
                  {microphoneTest.phase === "recording"
                    ? "停止录制"
                    : canPlayMicTest
                      ? "重新录制"
                      : `开始 ${MIC_TEST_DURATION_SECONDS} 秒体检`}
                </Button>
                {canPlayMicTest ? (
                  <div className="audio-control-mic-test-playback">
                    <Button variant="ghost" onClick={microphoneTest.onPlaySystemCapture}>
                      听原声
                    </Button>
                    <Button variant="ghost" onClick={microphoneTest.onPlayProcessed}>
                      听处理后
                    </Button>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}
          {hasMicrophoneProcessing ? (
            <section className="audio-control-section" aria-labelledby="microphone-input-device">
              <div className="audio-control-section-heading">
                <strong id="microphone-input-device">输入设备</strong>
                {phoneMicButton}
              </div>
              <div className="audio-control-device-select">{deviceSelect}</div>
              <div className="audio-control-input-volume">
                <span className="audio-control-volume-value">{volumePercent}</span>
                {volumeSlider}
                {resetVolumeButton}
              </div>
              {testSoundButton}
            </section>
          ) : null}
        </div>
      ) : null}
      {typeof loudnessBalanceEnabled === "boolean" && onLoudnessBalanceChange ? (
        <div className="audio-control-processing-option" data-audio-setting="loudness-balance">
          <span>
            <strong>统一好友音量</strong>
          </span>
          <Switch
            isChecked={loudnessBalanceEnabled}
            ariaLabel="统一好友音量"
            onChange={onLoudnessBalanceChange}
          />
        </div>
      ) : null}
      {title === "扬声器" ? <BackgroundAudioBalanceSwitch /> : null}
      {!hasMicrophoneProcessing && (
        <div className="audio-control-device-controls">
          {volumeSlider}
          <div className="audio-control-device-select">{deviceSelect}</div>
          <div className="audio-control-popover-actions">
            {phoneMicButton}
            {testSoundButton}
            {resetVolumeButton}
          </div>
        </div>
      )}
    </motion.div>
  );
};
