import { useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  ChatAssistantEntry,
  ChatAssistantWelcome,
} from "../../src/renderer/src/components/chat/ChatAssistantWelcome";
import { RoomAskDialog } from "../../src/renderer/src/components/room/RoomAskDialog";
import "../../src/renderer/src/styles/index.css";

localStorage.setItem(
  "shanghao:room-question-history:v2:main",
  JSON.stringify([
    {
      id: "fixture-history",
      question: "之前的问题",
      answer: { text: "测试回答", sources: [] },
      createdAt: "2026-10-18T00:00:00Z",
    },
  ]),
);

const fixture = document.documentElement.dataset;
window.desktopApi?.ai.onStatus?.((status) => Object.assign(fixture, status));
navigator.mediaDevices.getUserMedia = async () => {
  if (fixture.micDenied) throw new DOMException("Fixture mic denied", "NotAllowedError");
  const context = new AudioContext();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const output = context.createMediaStreamDestination();
  oscillator.frequency.value = 210;
  oscillator.connect(gain).connect(output);
  gain.gain.value = 0.075;
  oscillator.start();
  await context.resume();
  fixture.speechEndsAt = String(performance.now() + 650);
  gain.gain.setValueAtTime(0, context.currentTime + 0.65);
  window.setTimeout(() => void context.close(), 3_500);
  const track = output.stream.getAudioTracks()[0];
  Object.defineProperty(window, "assistantFixtureTrack", { value: track, configurable: true });
  return output.stream;
};

window.desktopApi ??= {
  ai: {
    askMemory: async ({ question }: { question: string }) => {
      fixture.askCalls = String(Number(fixture.askCalls ?? 0) + 1);
      fixture.lastQuestion = question;
      return {
        text: "可以帮你解答游戏问题，也能查找房间里的语音记录。\n直接输入想问的问题就好。",
        sources: [],
      };
    },
    cancelQuestion: async () => true,
    transcribeAssistantInput: async ({ audio }: { audio: Uint8Array }) => {
      const header = new TextDecoder("latin1").decode(audio).indexOf("OpusHead");
      fixture.dictationChannels = String(header < 0 ? 0 : audio[header + 9]);
      fixture.dictationCalls = String(Number(fixture.dictationCalls ?? 0) + 1);
      if (fixture.slowDictation) await new Promise((resolve) => setTimeout(resolve, 600));
      return "你可以做什么？";
    },
    cancelAssistantInput: async () => {
      fixture.cancelledDictation = "true";
    },
  },
} as unknown as typeof window.desktopApi;

const Fixture = () => {
  const [open, setOpen] = useState(false);
  return (
    <main className="room-page" style={{ width: 480, padding: 20 }}>
      <div id="fixture-open">
        <ChatAssistantEntry mood="idle" isOpen={open} onToggle={() => setOpen(!open)} />
      </div>
      <ChatAssistantWelcome
        mood="idle"
        isOpen={open}
        onClose={() => setOpen(false)}
        roomAiPanel={
          <RoomAskDialog
            roomId="main"
            isOpen={open}
            inline
            reduceMotion={false}
            canSend
            onClose={() => setOpen(false)}
            onAssistantMoodChange={() => {}}
            onOpenResult={() => {}}
            onSendToChat={async () => {}}
          />
        }
      />
    </main>
  );
};
const runtime = globalThis as typeof globalThis & { assistantFixtureRoot?: Root };
runtime.assistantFixtureRoot ??= createRoot(document.getElementById("root")!);
runtime.assistantFixtureRoot.render(<Fixture />);
