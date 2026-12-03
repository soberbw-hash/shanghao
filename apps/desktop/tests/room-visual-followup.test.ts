import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const source = (path: string) => readFileSync(`src/renderer/src/${path}`, "utf8");
test("calendar dates sit on a blank material asset, not an opaque cover", () => {
  assert.ok(source("components/room/RoomDateCalendar.tsx").includes("calendar-blank-v2.png"));
  const css = source("styles/parts/180-room-asset-pass.css");
  assert.match(
    css,
    /\.room-date-calendar:hover \.room-date-calendar-paper\s*\{[^}]*background: transparent/s,
  );
});
test("seat numbers stay below characters and desk tint excludes live screens", () => {
  assert.ok(
    source("components/room/TeamIsland.tsx").includes(
      "scene-seat-markers pointer-events-none absolute inset-0 z-[19]",
    ),
  );
  const css = source("styles/parts/180-room-asset-pass.css");
  assert.match(css, /\.scene-workstation-art\s*\{[^}]*brightness\(0\.91\)/s);
  assert.match(
    css,
    /\.scene-workstation\.is-current \.scene-workstation-art-frame\s*\{[^}]*filter: drop-shadow/s,
  );
});
test("chat settings live in the title row, outside quick replies", () => {
  const chat =
    source("components/chat/TemporaryChatPanel.tsx") +
    source("components/chat/ChatPanelHeader.tsx");
  const header = source("components/chat/ChatPanelHeader.tsx");
  assert.ok(header.indexOf('className="chat-settings-button') < header.indexOf("{children}"));
  assert.ok(chat.includes("<ChatPanelHeader"));
  assert.ok(chat.includes("chat-panel-title-row flex items-center justify-between"));
});
test("quick-message header is an inset rounded card instead of a clipped divider", () => {
  const css = source("styles/parts/190-room-glass-unification.css");
  const chat = source("components/chat/TemporaryChatPanel.tsx");
  assert.match(
    css,
    /\.room-page \.chat-panel-header\s*\{[^}]*margin-inline: 2px;[^}]*border: 1px solid[^;]*;[^}]*border-radius: 16px;/s,
  );
  assert.doesNotMatch(css, /\.room-page \.chat-panel-header\s*\{[^}]*border-bottom:/s);
  assert.ok(chat.includes('className="room-list-viewport"'));
});
test("AI mascot originals are transparent bundled resources with a unified state map", () => {
  const assets = ["idle.png", "greeting.png", "thinking.png", "gaming.png"];
  const mascotDirectory = path.resolve(process.cwd(), "src/renderer/src/assets/ai/mascot");
  for (const asset of assets) {
    const bytes = readFileSync(path.join(mascotDirectory, asset));
    assert.equal(bytes.toString("hex", 0, 8), "89504e470d0a1a0a");
    assert.equal(bytes.readUInt32BE(16), 1254);
    assert.equal(bytes.readUInt32BE(20), 1254);
    assert.equal(bytes[25], 6, `${asset} must keep its RGBA alpha channel`);
  }
  const avatar = source("components/room/AssistantBotAvatar.tsx");
  const welcome = source("components/chat/ChatAssistantWelcome.tsx");
  const chat = source("components/chat/TemporaryChatPanel.tsx");
  const dialog = source("components/room/RoomAskDialog.tsx");
  for (const asset of assets) assert.ok(avatar.includes(`mascot/${asset}`));
  assert.ok(avatar.includes("if (failedSource === source) return <RoomAiIcon />"));
  assert.ok(!chat.includes('onAssistantMoodChange?.("greeting")'));
  assert.ok(chat.includes("onOpenAssistant={onOpenRoomAi}"));
  assert.ok(dialog.includes('" room-ask-inline"'));
  assert.ok(welcome.includes("{roomAiPanel}"));
  assert.ok(!welcome.includes("开始提问"));
  const css = source("styles/parts/221-ai-mascot.css");
  assert.match(
    css,
    /\.chat-ai-welcome-shell\[data-open="false"\]\s*\{\s*grid-template-rows: 0fr;/s,
  );
  assert.ok(source("assets/ai/mascot/README.md").includes("SHA-256"));
});
test("scene window art can paint above its coordinate canvas", () => {
  const css = source("styles/parts/130-final-material.css");
  assert.match(css, /\.team-island-stage\s*\{[^}]*contain: layout;/s);
  assert.doesNotMatch(css, /\.team-island-stage\s*\{[^}]*contain: layout paint;/s);
});
test("dock and segmented audio controls share the outer corner radius", () => {
  const css = source("styles/parts/190-room-glass-unification.css");
  assert.match(
    css,
    /\.room-page \.voice-dock\s*\{[^}]*border-radius: var\(--room-dock-corner-radius\)/s,
  );
  assert.match(
    css,
    /\.room-page \.voice-segmented-control \.voice-segmented-main\s*\{[^}]*border-top-left-radius: var\(--room-dock-corner-radius\)/s,
  );
  assert.match(
    css,
    /\.room-page \.voice-segmented-control \.voice-segmented-arrow\s*\{[^}]*border-top-right-radius: var\(--room-dock-corner-radius\)/s,
  );
});
test("local account presets and names survive incoming presence", () => {
  const hook = source("hooks/useRoomState.ts");
  assert.match(
    hook,
    /nickname:\s*temporary\?\.nickname\s*\|\|\s*accountSnapshot.profile\?\.displayName/u,
  );
  assert.ok(source("features/room/memberProjection.ts").includes("nickname: profile?.displayName"));
  assert.ok(
    source("features/room/memberProjection.ts").includes("settings?.accountAvatarPresetId"),
  );
  assert.ok(source("app/App.tsx").includes("accountProfileAvatarSource(accountSnapshot.profile)"));
});
test("generated weather retains live effects and visibility/reduced-motion gating", () => {
  const weather = source("components/room/DynamicWeatherWindow.tsx");
  const landscape = source("features/weather/weatherLandscape.ts");
  for (const name of [
    "morning.webp",
    "day.png",
    "dusk.webp",
    "partly-cloudy.webp",
    "overcast.webp",
    "fog.webp",
    "light-rain-day.webp",
    "light-rain-night.webp",
    "heavy-rain-day.webp",
    "heavy-rain.webp",
    "thunderstorm-day.webp",
    "thunderstorm.webp",
    "snow.png",
    "snow-night.webp",
    "night-sky.webp",
  ]) {
    assert.ok(existsSync(`src/renderer/src/assets/scenes/shanghao-room/weather-${name}`));
    assert.ok(landscape.includes(`weather-${name}`));
  }
  for (const effect of ["snow", "fog", "cloud"])
    assert.ok(weather.includes(`weather-${effect}-layer`));
  const rain = source("components/room/WeatherRain.tsx");
  assert.ok(rain.includes("weather-rain-layer") && rain.includes("weather-rain-glass"));
  assert.ok(weather.includes("reduceMotion || !isPageVisible"));
  assert.ok(weather.includes("window-frame-v2.png"));
  assert.ok(weather.includes('theme.hasClouds || theme.scene === "clear"'));
  assert.ok(weather.includes("weather-cloud-three"));
  assert.ok(weather.includes("weather-sky-breath"));
  assert.ok(weather.includes("weather-near-foliage"));
  assert.ok(weather.includes("weather-night-details"));
  assert.ok(weather.includes("weather-night-city-glimmer"));
  const sceneLife = source("styles/parts/205-scene-life.css");
  assert.match(sceneLife, /\.weather-night-star\s*\{/);
  assert.match(sceneLife, /\.weather-cloud-layer\s*\{[^}]*container-type: inline-size/s);
  assert.match(sceneLife, /\.scene-ceiling-curtain\s*\{[^}]*animation: scene-curtain-breathe/s);
  assert.match(sceneLife, /\.scene-foreground-leaves\s*\{[^}]*animation: scene-foreground-sway/s);
  const lighting = source("components/room/RoomEnvironment.css");
  assert.match(lighting, /\.room-plant-leaves\s*\{[^}]*animation: room-plant-breeze/s);
  assert.match(
    lighting,
    /\[data-lamp="on"\] :is\(\.room-lamp-floor-light, \.room-lamp-wall-light\)/,
  );
  assert.match(sceneLife, /\.team-island\.is-visual-motion-paused \.scene-ceiling-curtain/);
  const roomGlass = source("styles/parts/190-room-glass-unification.css");
  const roomAssets = source("styles/parts/180-room-asset-pass.css");
  assert.match(roomAssets, /--room-window-top: -11\.5cqh/);
  assert.match(roomAssets, /\.scene-window-nook\s*\{[^}]*top: var\(--room-window-top\)/);
  for (const ratio of ["29 / 20", "8 / 5", "19 / 10", "11 / 5"])
    assert.ok(roomAssets.includes(`@container room-scene (min-aspect-ratio: ${ratio})`));
  assert.match(
    roomAssets,
    /@container room-scene \(min-aspect-ratio: 17 \/ 10\)\s*\{\s*\.room-date-calendar\s*\{\s*--calendar-top: 7%/,
  );
  assert.doesNotMatch(roomGlass, /\.scene-window-nook\s*\{/);
  assert.match(roomGlass, /weather-cloud-window-passage/);
  assert.match(roomGlass, /translate3d\(145cqw, -4px, 0\)/);
});
