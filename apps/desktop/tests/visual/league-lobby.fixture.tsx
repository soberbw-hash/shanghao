import { useState } from "react";
import { createRoot } from "react-dom/client";
import { GameMonitorContent } from "../../src/renderer/src/components/room/GameMonitorContent";
import type { GameSessionActivity } from "@private-voice/shared";
import "../../src/renderer/src/styles/index.css";
Object.defineProperty(document, "hasFocus", { value: () => true });
function Fixture() {
  const [phase, setPhase] = useState<GameSessionActivity["phase"]>("lobby");
  const [size, setSize] = useState<number | undefined>(1);
  const [capacity, setCapacity] = useState<number | undefined>(5);
  const [mode, setMode] = useState<GameSessionActivity["mode"]>("大乱斗");
  const [gameName, setGameName] = useState("英雄联盟");
  const [startedAt, setStartedAt] = useState<number>();
  return (
    <main style={{ padding: 32 }}>
      <div id="monitor" style={{ position: "relative", width: 112, height: 67, borderRadius: 8 }}>
        <GameMonitorContent
          gameName={gameName}
          gameSession={{
            source: "league",
            phase,
            mode,
            startedAt,
            partySize: size,
            partyCapacity: capacity,
          }}
        />
      </div>
      <button onClick={() => setSize(2)}>two</button>
      <button
        onClick={() => {
          setMode("排位赛");
          setPhase("creating");
          setSize(undefined);
          setCapacity(undefined);
        }}
      >
        create-solo
      </button>
      <button
        onClick={() => {
          setCapacity(2);
          setSize(1);
        }}
      >
        one-of-two
      </button>
      <button
        onClick={() => {
          setCapacity(5);
          setSize(2);
        }}
      >
        two-of-five
      </button>
      <button onClick={() => setCapacity(14)}>fourteen</button>
      <button onClick={() => setMode("训练模式")}>practice</button>
      <button onClick={() => setPhase("ready-check")}>ready</button>
      <button onClick={() => setPhase("matchmaking")}>queue</button>
      <button
        onClick={() => {
          setStartedAt(Date.now() - 18 * 60_000 - 58_000);
          setPhase("in-game");
        }}
      >
        game
      </button>
      <button
        onClick={() => {
          setMode("排位赛");
          setPhase("lobby");
          setSize(1);
          setCapacity(5);
        }}
      >
        solo
      </button>
      <button
        onClick={() => {
          setMode("灵活排位");
          setPhase("lobby");
          setSize(2);
          setCapacity(5);
        }}
      >
        flex
      </button>
      <button onClick={() => setMode("大乱斗")}>aram</button>
      <button onClick={() => setMode("无限火力")}>urf</button>
      <button onClick={() => setMode("自定义")}>custom</button>
      <button
        onClick={() => {
          setMode(undefined);
          setPhase("lobby");
        }}
      >
        lobby
      </button>
      <button onClick={() => setGameName("未收录的游戏")}>unknown</button>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
