import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  buildGameDetectionProbeCommand,
  buildFastGameProbeCommand,
  buildMediaSessionProbeCommand,
  matchKnownGame,
  matchMediaSessionMusicActivity,
  matchMusicActivity,
  resolveStableGameActivity,
  resolveStableMusicActivity,
  SUPPORTED_GAME_NAMES,
} from "../src/main/game-detection";
import { AppIdentityResolver } from "../src/main/app-identity-resolver";
import { scoreAppxAsset } from "../src/main/app-icon-resolver";

const snapshot = (
  ProcessName: string,
  MainWindowTitle = "",
  Path = "",
  CommandLine = "",
  IsForeground?: boolean,
): string => JSON.stringify({ ProcessName, MainWindowTitle, Path, CommandLine, IsForeground });

test("game detection uses structured exact process matches", () => {
  assert.equal(matchKnownGame(snapshot("LostCastle2-Win64-Shipping")), "失落城堡 2");
  assert.equal(matchKnownGame(snapshot("DeltaForceClient-Win64-Shipping")), "三角洲行动");
  assert.equal(matchKnownGame(snapshot("League of Legends")), "英雄联盟");
  assert.equal(matchKnownGame(snapshot("Stardew Valley")), "星露谷物语");
  assert.equal(matchKnownGame(snapshot("SlayTheSpire")), "杀戮尖塔");
  assert.equal(matchKnownGame(snapshot("eldenring")), "艾尔登法环");
  assert.equal(matchKnownGame(snapshot("RDR2")), "荒野大镖客 2");
  assert.equal(matchKnownGame(snapshot("notepad", "League of Legends 攻略")), undefined);
  assert.equal(matchKnownGame(snapshot("pal")), undefined);
  assert.equal(matchKnownGame(snapshot("b1")), undefined);
  assert.equal(matchKnownGame(snapshot("playgtav")), undefined);
  assert.equal(matchKnownGame("LostCastle2\r\nexplorer"), undefined);
});

test("Peacekeeper Elite requires game evidence when the emulator is shared", () => {
  assert.equal(matchKnownGame(snapshot("wgprojectm", "和平精英模拟器高清版")), "和平精英");
  assert.equal(matchKnownGame(snapshot("wgprojectm", "WeGame")), undefined);
  const running = [
    JSON.parse(snapshot("LeagueClient", "League of Legends", "", "", false)),
    JSON.parse(snapshot("wgprojectm", "和平精英模拟器高清版", "", "", false)),
    JSON.parse(snapshot("electron", "上号", "", "", true)),
  ];
  assert.equal(matchKnownGame(running, "和平精英"), "和平精英");
  running[0].IsForeground = true;
  assert.equal(matchKnownGame(running, "和平精英"), "英雄联盟");
  assert.equal(matchKnownGame(snapshot("AndroidEmulatorEx", "和平精英")), "和平精英");
  assert.equal(
    matchKnownGame(snapshot("aow_exe", "", "", "--package com.tencent.tmgp.pubgmhd")),
    "和平精英",
  );
  assert.equal(matchKnownGame(snapshot("AndroidEmulatorEx", "腾讯手游助手")), undefined);
  assert.equal(matchKnownGame(snapshot("dnplayer", "王者荣耀")), undefined);
  assert.equal(matchKnownGame(snapshot("chrome", "和平精英攻略")), undefined);
  assert.ok(SUPPORTED_GAME_NAMES.includes("和平精英"));
  assert.match(buildGameDetectionProbeCommand(), /androidemulatorex/);
});

test("an exact running game stays visible while another app is foreground", () => {
  assert.equal(
    matchKnownGame([
      JSON.parse(snapshot("League of Legends", "英雄联盟", "", "", false)),
      JSON.parse(snapshot("Code", "Visual Studio Code", "", "", true)),
    ]),
    "英雄联盟",
  );
});

test("fast fallback can still identify League and Delta without protected process metadata", () => {
  const command = buildFastGameProbeCommand();
  assert.equal(command.includes("Get-Process"), true);
  assert.equal(command.includes("MainModule"), false);
  assert.equal(command.includes("Get-CimInstance"), false);
  assert.equal(command.includes("ProcessName"), true);
  assert.equal(
    matchKnownGame([
      { ProcessName: "Code", IsForeground: true },
      { ProcessName: "League of Legends", IsForeground: false },
    ]),
    "英雄联盟",
  );
  assert.equal(matchKnownGame([{ ProcessName: "DeltaForceClient-Win64-Shipping" }]), "三角洲行动");
});

test("Tencent PC additions and Lost Control Evolution are detected by exact executable", () => {
  assert.equal(matchKnownGame(snapshot("Evolution-Win64-Shipping")), "失控进化");
  assert.equal(matchKnownGame(snapshot("NZFuture-Win64-Shipping")), "逆战：未来");
  assert.equal(matchKnownGame(snapshot("RocoKingdomWorld")), "洛克王国：世界");
  assert.equal(matchKnownGame(snapshot("AnimulaNook")), "粒粒的小人国");
  assert.equal(SUPPORTED_GAME_NAMES.includes("王者荣耀世界"), true);
  assert.equal(SUPPORTED_GAME_NAMES.includes("暗区突围：无限"), true);
});

test("activity icons prefer the dark-on-transparent Appx asset used on light badges", () => {
  const lightSurfaceIcon = scoreAppxAsset(
    "Square44x44Logo.targetsize-64_altform-lightunplated.png",
    "Square44x44Logo",
    ".png",
  );
  const darkSurfaceIcon = scoreAppxAsset(
    "Square44x44Logo.targetsize-64_altform-unplated.png",
    "Square44x44Logo",
    ".png",
  );
  assert.ok(lightSurfaceIcon > darkSurfaceIcon);
});

test("repository documentation lists every supported game", () => {
  const documentation = readFileSync(
    path.resolve(process.cwd(), "../../docs/supported-activities.md"),
    "utf8",
  );
  assert.ok(documentation.includes(`## 游戏（${SUPPORTED_GAME_NAMES.length} 项）`));
  for (const gameName of SUPPORTED_GAME_NAMES) {
    assert.equal(
      documentation.includes(gameName),
      true,
      `${gameName} is missing from documentation`,
    );
  }
});

test("Apple Music Store metadata comes from the Windows media session", () => {
  assert.deepEqual(
    matchMediaSessionMusicActivity([
      {
        SourceAppUserModelId: "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
        Title: "Exchange",
        Artist: "Bryson Tiller — T R A P S O U L (Deluxe)",
        PlaybackStatus: "Playing",
      },
    ]),
    {
      provider: "applemusic",
      providerName: "Apple Music",
      trackTitle: "Exchange",
      artist: "Bryson Tiller",
    },
  );
  assert.equal(
    matchMediaSessionMusicActivity([
      {
        SourceAppUserModelId: "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
        Title: "Exchange",
        Artist: "Bryson Tiller",
        PlaybackStatus: "Paused",
      },
    ]),
    undefined,
  );

  const command = buildMediaSessionProbeCommand();
  assert.equal(command.includes("GlobalSystemMediaTransportControlsSessionManager"), true);
  assert.equal(command.includes("TryGetMediaPropertiesAsync"), true);
  assert.equal(command.includes("SourceAppUserModelId"), true);
  assert.equal(command.includes("PlaybackStatus"), true);
  assert.equal(command.includes("TitleBase64"), true);
});

test("music detection reports the active track without treating an idle player as music", () => {
  assert.deepEqual(matchMusicActivity(snapshot("Spotify", "Midnight City - M83 - Spotify")), {
    provider: "spotify",
    providerName: "Spotify",
    trackTitle: "Midnight City",
    artist: "M83",
  });
  assert.deepEqual(matchMusicActivity(snapshot("cloudmusic", "晴天 - 周杰伦 - 网易云音乐")), {
    provider: "netease",
    providerName: "网易云音乐",
    trackTitle: "晴天",
    artist: "周杰伦",
  });
  assert.deepEqual(
    matchMusicActivity(snapshot("AppleMusic", "Bad Guy - Billie Eilish - Apple Music")),
    {
      provider: "applemusic",
      providerName: "Apple Music",
      trackTitle: "Bad Guy",
      artist: "Billie Eilish",
    },
  );
  assert.deepEqual(
    matchMusicActivity(
      snapshot("ApplicationFrameHost", "Blinding Lights - The Weeknd - Apple Music"),
    ),
    {
      provider: "applemusic",
      providerName: "Apple Music",
      trackTitle: "Blinding Lights",
      artist: "The Weeknd",
    },
  );
  assert.equal(matchMusicActivity(snapshot("QQMusic", "QQ音乐")), undefined);
  assert.equal(matchMusicActivity(snapshot("explorer", "Spotify playlist")), undefined);
});

test("music activity survives transient title misses without becoming permanently stale", () => {
  const activity = matchMusicActivity(snapshot("cloudmusic", "晴天 - 周杰伦 - 网易云音乐"));

  assert.ok(activity);
  assert.equal(resolveStableMusicActivity(undefined, activity, 1), activity);
  assert.equal(resolveStableMusicActivity(undefined, activity, 2), activity);
  assert.equal(resolveStableMusicActivity(undefined, activity, 3), activity);
  assert.equal(resolveStableMusicActivity(undefined, activity, 4), undefined);

  const changed = matchMusicActivity(snapshot("cloudmusic", "夜曲 - 周杰伦 - 网易云音乐"));
  assert.equal(resolveStableMusicActivity(changed, activity, 0), changed);
});

test("game activity survives two fallback misses during a short Alt+Tab", () => {
  assert.equal(resolveStableGameActivity(undefined, "CS2", 1), "CS2");
  assert.equal(resolveStableGameActivity(undefined, "CS2", 2), "CS2");
  assert.equal(resolveStableGameActivity(undefined, "CS2", 3), undefined);
  assert.equal(resolveStableGameActivity("Dota 2", "CS2", 0), "Dota 2");
});

test("application identity combines package, path and version evidence", () => {
  const identity = new AppIdentityResolver().resolve({
    processName: "ChatGPT.exe",
    executablePath:
      "C:\\Program Files\\WindowsApps\\OpenAI.Codex_3.0.0.0_x64__2p2nqsd0c76g0\\app\\ChatGPT.exe",
    productName: "Codex",
    fileDescription: "OpenAI Codex",
    packageFamilyName: "OpenAI.Codex_2p2nqsd0c76g0",
    appUserModelId: "OpenAI.Codex_2p2nqsd0c76g0!App",
  });

  assert.ok(identity);
  assert.equal(identity.processName, "chatgpt");
  assert.equal(identity.productName, "Codex");
  assert.ok(identity.packageRoot?.endsWith("OpenAI.Codex_3.0.0.0_x64__2p2nqsd0c76g0"));
  assert.ok(identity.key.includes("openai.codex_2p2nqsd0c76g0"));
});

test("KK launcher alone stays hidden while a real foreground hosted process reports KK", () => {
  assert.equal(
    matchKnownGame(
      snapshot(
        "KK",
        "KK 对战平台 - 向魔兽开炮",
        "C:\\Program Files\\KK\\KK.exe",
        '"C:\\Program Files\\KK\\KK.exe" --map 向魔兽开炮',
      ),
    ),
    undefined,
  );
  assert.equal(
    matchKnownGame(snapshot("KKGameBox", "尸潮庇护所", "C:\\Games\\KK\\KKGameBox.exe")),
    undefined,
  );
  assert.equal(
    matchKnownGame(
      snapshot(
        "Platform",
        "KK 官方对战平台 - 向魔兽开炮",
        "C:\\Program Files (x86)\\kkduizhan\\Platform.exe",
      ),
    ),
    undefined,
  );
  assert.equal(
    matchKnownGame([
      JSON.parse(snapshot("KK", "KK 对战平台", "C:\\Program Files\\KK\\KK.exe", "", false)),
      JSON.parse(snapshot("DeltaForceClient-Win64-Shipping", "", "", "", true)),
    ]),
    "三角洲行动",
  );
  assert.equal(
    matchKnownGame(
      snapshot(
        "Game_x64h",
        "英雄三国",
        "C:\\Program Files (x86)\\kkduizhan\\Games\\Hero\\Game_x64h.exe",
        "",
        true,
      ),
    ),
    "KK 对战平台",
  );
  assert.equal(
    matchKnownGame(
      snapshot(
        "League of Legends",
        "英雄联盟",
        "C:\\Program Files (x86)\\kkduizhan\\Games\\League\\League of Legends.exe",
        "",
        true,
      ),
    ),
    "KK 对战平台",
  );
  assert.equal(
    matchKnownGame(
      snapshot(
        "Game_x64h",
        "英雄三国",
        "C:\\Program Files (x86)\\kkduizhan\\Games\\Hero\\Game_x64h.exe",
        "",
        false,
      ),
    ),
    "KK 对战平台",
  );
  assert.equal(matchKnownGame(snapshot("Game_x64h", "KK RPG")), "KK 对战平台");
  assert.equal(matchKnownGame(snapshot("war3", "Warcraft III")), undefined);
  assert.equal(matchKnownGame(snapshot("game", "普通应用")), undefined);
});

test("KK hosted and classic game processes are no longer reported separately", () => {
  assert.equal(matchKnownGame(snapshot("hl", "Half-Life SDK")), undefined);
  assert.equal(matchKnownGame(snapshot("gamemd")), undefined);
  assert.equal(matchKnownGame(snapshot("mame64", "Arcade")), undefined);
  assert.equal(matchKnownGame(snapshot("StarCraft")), undefined);
});

test("generic Java does not falsely report Minecraft", () => {
  assert.equal(
    matchKnownGame(snapshot("javaw", "IntelliJ IDEA", "C:\\Java\\bin\\javaw.exe")),
    undefined,
  );
  assert.equal(
    matchKnownGame(
      snapshot("javaw", "Minecraft 1.21.5", "C:\\Games\\.minecraft\\runtime\\javaw.exe"),
    ),
    "我的世界",
  );
  assert.equal(matchKnownGame(snapshot("Minecraft.Windows")), "我的世界");
  assert.equal(
    matchKnownGame(
      snapshot(
        "Minecraft.Windows",
        "Minecraft",
        "C:\\Program Files\\Minecraft\\Minecraft.Windows.exe",
      ),
    ),
    "我的世界",
  );
});

test("game detection resolves the foreground PID and probes KK hosted process evidence", () => {
  const command = buildGameDetectionProbeCommand();

  assert.equal(command.includes("MainWindowTitle"), true);
  assert.equal(command.includes("IsForeground"), true);
  assert.equal(command.includes("Path"), true);
  assert.equal(command.includes("CommandLine"), true);
  assert.equal(command.includes("Get-CimInstance Win32_Process"), true);
  assert.equal(command.includes("'war3'"), true);
  assert.equal(command.includes("'platform'"), false);
  assert.equal(command.includes("GetWindowThreadProcessId"), true);
  assert.equal(command.includes("$foregroundProcessId"), true);
  assert.equal(command.includes("[Console]::OutputEncoding"), true);
  assert.equal(command.includes("UTF8Encoding"), true);
  assert.equal(command.includes("ConvertTo-Utf8Base64"), true);
  assert.equal(command.includes("MainWindowTitleBase64"), true);
  assert.equal(command.includes("ConvertTo-Json"), true);
});

test("new desktop games match their executables and keep sequels distinct", () => {
  for (const [process, game] of [
    ["ForzaHorizon4.exe", "极限竞速：地平线 4"],
    ["ForzaHorizon5.exe", "极限竞速：地平线 5"],
    ["ForzaHorizon6.exe", "极限竞速：地平线 6"],
    ["BH3.exe", "崩坏3"],
    ["7DaysToDie.exe", "七日杀"],
    ["造梦西游：无双.exe", "造梦西游：无双"],
    ["aimlab_tb.exe", "Aimlabs"],
    ["Grounded.exe", "禁闭求生"],
    ["Grounded2.exe", "禁闭求生 2"],
    ["hollow_knight.exe", "空洞骑士"],
    ["Hollow Knight Silksong.exe", "空洞骑士：丝之歌"],
    ["left4dead.exe", "求生之路"],
    ["left4dead2.exe", "求生之路 2"],
    ["007FirstLight.exe", "007 初露锋芒"],
    ["re9.exe", "生化危机：安魂曲"],
    ["PBZ.exe", "影之刃零"],
  ]) {
    assert.equal(matchKnownGame([{ ProcessName: process }]), game);
  }
  assert.equal(matchKnownGame([{ ProcessName: "7dLauncher" }]), undefined);
  for (const [process, path, game] of [
    [
      "forza_x64_release",
      "C:\\Steam\\steamapps\\common\\ForzaHorizon4\\forza_x64_release.exe",
      "极限竞速：地平线 4",
    ],
    [
      "forza_x64_release",
      "C:\\XboxGames\\Forza Horizon 5\\Content\\forza_x64_release.exe",
      "极限竞速：地平线 5",
    ],
    [
      "forza_x64_release",
      "C:\\Steam\\steamapps\\common\\ForzaHorizon6\\forza_x64_release.exe",
      "极限竞速：地平线 6",
    ],
    ["PEAK", "C:\\Steam\\steamapps\\common\\PEAK\\PEAK.exe", "PEAK"],
    ["Sky", "C:\\Steam\\steamapps\\common\\Sky Children of the Light\\Sky.exe", "光·遇"],
  ]) {
    assert.equal(matchKnownGame([{ ProcessName: process, Path: path }]), game);
    assert.equal(matchKnownGame([{ ProcessName: process }]), undefined);
  }
});

test("all detected games have distinct high-resolution static artwork", () => {
  const directory = fileURLToPath(
    new URL("../src/renderer/src/assets/games/monitor-artwork/", import.meta.url),
  );
  const catalog = JSON.parse(readFileSync(path.join(directory, "catalog.json"), "utf8")) as Array<{
    name: string;
    id: string;
  }>;
  assert.deepEqual(catalog.map(({ name }) => name).sort(), [...SUPPORTED_GAME_NAMES].sort());
  const ids = catalog.map(({ id }) => id);
  assert.equal(new Set(ids).size, catalog.length);

  for (const id of [...ids, "unknown"]) {
    const artwork = readFileSync(path.join(directory, `${id}.webp`));
    assert.equal(artwork.toString("ascii", 0, 4), "RIFF", id);
    // A simple VP8 WebP contains one image. Animated WebP uses an extended header.
    assert.equal(artwork.toString("ascii", 8, 16), "WEBPVP8 ", id);
    assert.equal(artwork.readUInt16LE(26) & 0x3fff, 640, id);
    assert.equal(artwork.readUInt16LE(28) & 0x3fff, 400, id);
  }
});

test("game detection preserves its executable icon resolver", () => {
  const detectorSource = readFileSync(
    path.resolve(process.cwd(), "src/main/game-detection.ts"),
    "utf8",
  );
  const iconResolverSource = readFileSync(
    path.resolve(process.cwd(), "src/main/app-icon-resolver.ts"),
    "utf8",
  );
  assert.equal(
    detectorSource.includes(
      "if (gameName === KK_PLATFORM_GAME_NAME) return { activity: gameName };",
    ),
    true,
  );
  assert.equal(
    iconResolverSource.includes('getFileIcon(identity.executablePath, { size: "large" })'),
    true,
  );
  assert.equal(
    iconResolverSource.includes('resize({ width: 64, height: 64, quality: "best" })'),
    true,
  );
  assert.equal(iconResolverSource.includes("private readonly cache"), true);
});

test("League lobby processes and popular additions match without generic executable false positives", () => {
  for (const process of ["LeagueClient", "LeagueClientUx.exe", "League of Legends"]) {
    assert.equal(matchKnownGame(snapshot(process)), "英雄联盟");
  }
  for (const [process, name] of [
    ["RocketLeague", "火箭联盟"],
    ["Terraria", "泰拉瑞亚"],
    ["Hades2", "哈迪斯"],
    ["Warframe.x64", "Warframe"],
    ["Destiny2", "命运 2"],
    ["helldivers2", "绝地潜兵 2"],
    ["Marvel-Win64-Shipping", "漫威争锋"],
    ["DeadByDaylight-Win64-Shipping", "黎明杀机"],
    ["Lethal Company", "致命公司"],
    ["REPO", "R.E.P.O."],
    ["GTA5_Enhanced", "GTA V"],
  ]) {
    assert.equal(matchKnownGame(snapshot(process)), name);
  }
  assert.equal(matchKnownGame(snapshot("World-Win64-Shipping", "Other game")), undefined);
  assert.equal(matchKnownGame(snapshot("World-Win64-Shipping", "王者荣耀世界")), "王者荣耀世界");
  assert.equal(matchKnownGame(snapshot("Discovery", "Unrelated app")), undefined);
  assert.equal(matchKnownGame(snapshot("Discovery", "THE FINALS")), "终极角逐");
});
