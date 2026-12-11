import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BUILT_IN_AVATAR_IDS,
  MemberPresenceState,
  getRoomChronicleDate,
  MemberSpeakingState,
  RoomConnectionState,
  type ChatMessage,
  type ActiveQuickMusic,
  type DailyRoomReport,
  type DesktopApi,
  type AccountProfileUpdateRequest,
  type AccountAvatarUpdateRequest,
  type AppSettings,
  type MemberAvailability,
  type MusicActivity,
  type RoomMember,
  type ToolboxToolStatus,
  type SceneReaction,
  type WeatherDayPhase,
  type WeatherSceneKind,
  type PersonalAlmanacRequest,
  type PersonalAlmanacState,
} from "@private-voice/shared";
import { TeamIsland } from "../../src/renderer/src/components/room/TeamIsland";
import { CollectionDialog } from "../../src/renderer/src/components/room/RoomOverlays";
import { SharedOverlays } from "../../src/renderer/src/pages/SharedOverlays";
import { AppShell } from "../../src/renderer/src/components/layout/AppShell";
import { TopStatusBar } from "../../src/renderer/src/components/layout/TopStatusBar";
import { ToastRegion } from "../../src/renderer/src/components/layout/ToastRegion";
import { RecordingButton } from "../../src/renderer/src/components/audio/RecordingButton";
import { ApplicationAudioPicker } from "../../src/renderer/src/components/audio/ApplicationAudioPicker";
import { RecordingStopDialog } from "../../src/renderer/src/components/status/RecordingStopDialog";
import { ScreenSourcePicker } from "../../src/renderer/src/components/room/ScreenSourcePicker";
import { ScreenSharePanel } from "../../src/renderer/src/components/room/ScreenSharePanel";
import { RoomSwitchDialog } from "../../src/renderer/src/components/room/RoomSwitchDialog";
import { Button } from "../../src/renderer/src/components/base/Button";
import { TemporaryChatPanel } from "../../src/renderer/src/components/chat/TemporaryChatPanel";
import {
  readDefaultRoomContentTab,
  RoomContentTabs,
} from "../../src/renderer/src/components/chat/RoomContentTabs";
import { VoiceReplayControl } from "../../src/renderer/src/components/audio/VoiceReplayControl";
import { RoomChroniclePanel } from "../../src/renderer/src/components/chat/RoomChroniclePanel";
import { RoomChronicleClient } from "../../src/renderer/src/features/room/RoomChronicleClient";
import { RoomAskDialog } from "../../src/renderer/src/components/room/RoomAskDialog";
import type { RoomContentTab } from "../../src/renderer/src/features/chat/roomContentUnread";
import { useWeatherStore } from "../../src/renderer/src/features/weather/weatherStore";
import { visualRuntimeController } from "../../src/renderer/src/features/visual-runtime/VisualRuntimeController";
import {
  greetingTarget,
  readGreetingTarget,
  readTossTarget,
  tossTarget,
} from "../../src/renderer/src/features/voice-scene/roomGestures";
import { RoomMemberEventCoordinator } from "../../src/renderer/src/features/room/RoomMemberEventCoordinator";
import {
  describeChatNotification,
  presentRoomGreeting,
  sendSystemNotification,
  showRoomKnockNotice,
} from "../../src/renderer/src/features/room/roomNotifications";
import { useRoomStore } from "../../src/renderer/src/store/roomStore";
import { useDailyRoomReportStore } from "../../src/renderer/src/store/dailyRoomReportStore";
import { useAudioStore } from "../../src/renderer/src/store/audioStore";
import { beginAvailabilitySoundTransition } from "../../src/renderer/src/features/audio/availabilitySoundTransition";
import { useAppStore } from "../../src/renderer/src/store/appStore";
import { useAccountStore } from "../../src/renderer/src/store/accountStore";
import { useSettingsStore } from "../../src/renderer/src/store/settingsStore";
import { RegistrationAlmanacIntro } from "../../src/renderer/src/components/account/PersonalAlmanac";
import { AccountSettingsCard } from "../../src/renderer/src/components/settings/AccountSettingsCard";
import "../../src/renderer/src/styles/index.css";

const restroomFixture = new URLSearchParams(location.search).get("restroom");
const workstationShareFixture = new URLSearchParams(location.search).has("workstationShare");
const sharedFrame = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"><rect width="640" height="360" fill="#1b3554"/><circle cx="462" cy="108" r="70" fill="#83c5fb"/><path d="M0 277l170-126 104 82 98-103 268 161v69H0z" fill="#537fa8"/><path d="M0 300l176-68 223 46 241-29v111H0z" fill="#274963"/></svg>',
)}`;
const expandedAvatarAction = new URLSearchParams(location.search).get("expandedAvatars");
const pandaStatus = new URLSearchParams(location.search).get("pandaStatus");
const availabilitySwitchFixture = new URLSearchParams(location.search).has("availabilitySwitch");
const avatarSizeGroup = new URLSearchParams(location.search).get("avatarSizeGroup");
const expandedAvatars = ["penguin", "otter", "owl"] as const;
const previewNameplates = new URLSearchParams(location.search).has("nameplates");
const seatCueFixture = new URLSearchParams(location.search).has("seatCues");
const extraLibraryGames = new URLSearchParams(location.search).has("longGameLibrary")
  ? Array.from({ length: 24 }, (_, index) => ({
      name: `存档游戏 ${index + 1}`,
      firstPlayedDate: "2026-08-01",
      lastPlayedDate: "2026-08-01",
    }))
  : [];
const fixturePlayers = (
  expandedAvatarAction ? ["local", "friend", "friend-two"] : ["local", "friend"]
).map(
  (id, index) =>
    ({
      id,
      nickname: expandedAvatarAction
        ? ["小企鹅", "小海獭", "小猫头鹰"][index]!
        : index
          ? "朋友"
          : "我",
      avatarId:
        (pandaStatus
          ? index
            ? "fox"
            : "panda"
          : expandedAvatarAction
            ? expandedAvatars[index]
            : undefined) ??
        (index ? "panda" : restroomFixture === "duck" ? "duck" : restroomFixture ? "cat" : "fox"),
      availabilityStatus:
        expandedAvatarAction === "eating" || (!index && pandaStatus === "eating")
          ? "eating"
          : expandedAvatarAction === "restroom" ||
              (!index && (restroomFixture || pandaStatus === "restroom"))
            ? "restroom"
            : !index && pandaStatus === "away"
              ? "away"
              : undefined,
      callModeActive:
        expandedAvatarAction === "phone" || (!index && pandaStatus === "phone") || undefined,
      isLocal: !index,
      presenceState: MemberPresenceState.Online,
      speakingState: MemberSpeakingState.Silent,
      gameName: "英雄联盟",
      volume: 1,
      joinedAt: "2026-11-01T00:00:00Z",
      isHost: !index,
      isMuted: !index && Boolean(pandaStatus),
      connectionQuality: "good",
    }) satisfies RoomMember,
);
const cueMusicActivities: (MusicActivity | undefined)[] = [
  { provider: "spotify", providerName: "Spotify", trackTitle: "Night Drive" },
  undefined,
  { provider: "applemusic", providerName: "Apple Music", trackTitle: "一起听歌" },
  { provider: "qqmusic", providerName: "QQ 音乐", trackTitle: "晚风" },
  { provider: "netease", providerName: "网易云音乐", trackTitle: "城市漫步" },
];
const cuePlayers: RoomMember[] = seatCueFixture
  ? (["away", "phone", "eating", "restroom", "game"] as const).map((state, index) => ({
      ...fixturePlayers[index === 2 ? 0 : 1]!,
      id: index === 2 ? "local" : `cue-peer-${index + 1}`,
      nickname: ["小竹", "阿橙", "Sober", "企鹅小七", "阿獭"][index]!,
      sceneZone: `gameDesk${index + 1}` as RoomMember["sceneZone"],
      avatarId: (["panda", "cat", "fox", "penguin", "otter"] as const)[index],
      callModeActive: state === "phone",
      availabilityStatus: state === "phone" || state === "game" ? undefined : state,
      isDeafened: state !== "game",
      isMuted: state !== "game",
      volume: state === "phone" ? 0 : 1,
      gameName: "英雄联盟",
      gameSession: { phase: "in-game", source: "league", mode: "排位赛" },
      applicationAudioName: state === "phone" ? "网易云音乐" : undefined,
      musicActivity: cueMusicActivities[index],
    }))
  : [];
const cueQuickMusic: ActiveQuickMusic = {
  peerId: "local",
  messageId: "fixture-cue-local",
  presetId: "quick-music",
  nickname: "Sober",
  title: "得吃小曲",
};
const players: RoomMember[] =
  avatarSizeGroup !== null
    ? BUILT_IN_AVATAR_IDS.slice(Number(avatarSizeGroup) * 5, Number(avatarSizeGroup) * 5 + 5).map(
        (avatarId, index) => ({
          ...fixturePlayers[index ? 1 : 0]!,
          id: index ? `fixture-peer-${index}` : "local",
          nickname: avatarId,
          avatarId,
          sceneZone: `gameDesk${index + 1}` as RoomMember["sceneZone"],
          isDeafened: true,
          availabilityStatus:
            pandaStatus === "away" || pandaStatus === "restroom" || pandaStatus === "eating"
              ? pandaStatus
              : undefined,
          callModeActive: pandaStatus === "phone" || undefined,
        }),
      )
    : previewNameplates
      ? [
          {
            ...fixturePlayers[0]!,
            nickname: "Sober",
            avatarId: "cat",
            gameName: undefined,
            latencyMs: 50,
            sceneZone: "gameDesk1",
          },
          {
            ...fixturePlayers[1]!,
            nickname: "小竹",
            isMuted: true,
            sceneZone: "gameDesk2",
            gameSession: { source: "league", phase: "in-game", mode: "排位赛" },
          },
          {
            ...fixturePlayers[1]!,
            id: "friend-two",
            nickname: "阿橙",
            avatarId: "fox",
            speakingState: MemberSpeakingState.Speaking,
            sceneZone: "gameDesk3",
            gameName: "三角洲行动",
          },
          {
            ...fixturePlayers[1]!,
            id: "friend-three",
            nickname: "企鹅小七",
            avatarId: "penguin",
            speakingState: MemberSpeakingState.Speaking,
            sceneZone: "gameDesk4",
            gameName: undefined,
          },
          {
            ...fixturePlayers[1]!,
            id: "friend-four",
            nickname: "凌晨四点还没睡着的猫头鹰",
            avatarId: "owl",
            sceneZone: "gameDesk5",
            gameName: "Sid Meier’s Civilization VI Anthology",
          },
        ]
      : fixturePlayers;
const archiveYesterday = getRoomChronicleDate(Date.now() - 86_400_000);
const report: DailyRoomReport = {
  roomId: "main",
  date: archiveYesterday,
  hadActivity: true,
  participantCount: 2,
  participantNicknames: ["我", "朋友"],
  activeDurationMs: 90_000,
  peakConcurrent: 2,
  messageCount: 0,
  screenShareCount: 0,
  games: [{ name: "英雄联盟", participantCount: 2 }],
  gameActivities: [],
  commentaryVersion: 2,
  commentary: "大家先调好语音，随后一起打了几局大乱斗。",
  gameMatches: [
    {
      gameName: "英雄联盟",
      mode: "大乱斗",
      startedAt: Date.parse(archiveYesterday + "T20:11:00+08:00"),
      observedAt: Date.parse(archiveYesterday + "T20:15:00+08:00"),
      participantNicknames: ["我", "朋友"],
      sameMatch: true,
    },
    {
      gameName: "英雄联盟",
      observedAt: Date.parse(archiveYesterday + "T21:30:00+08:00"),
      participantNicknames: ["朋友"],
      sameMatch: false,
    },
  ],
};
const messages: ChatMessage[] = [
  {
    id: "friend-message",
    peerId: "friend",
    nickname: "朋友",
    avatarId: "panda",
    content: "刚好在线，要不要一起玩？",
    createdAt: "2026-11-28T12:00:00Z",
  },
  {
    id: "local-message",
    peerId: "local",
    nickname: "我",
    avatarId: "fox",
    isLocal: true,
    content: "好，我来啦。先把窗帘拉上。",
    createdAt: "2026-11-28T12:00:05Z",
  },
  {
    id: "friend-link",
    peerId: "friend",
    nickname: "朋友",
    content: "https://github.com/",
    createdAt: "2026-11-28T12:00:08Z",
  },
  {
    id: "assistant-reply",
    clientMessageId: "game-assistant:12345678-1234-4321-aaaa-123456789abc",
    peerId: "assistant",
    nickname: "游戏助手",
    content: "【提问】刚才玩了什么？\n【回答】你们刚才一起玩了英雄联盟。",
    createdAt: "2026-11-28T12:00:10Z",
  },
];
const personalAlmanacFixture = new URLSearchParams(location.search).has("personalAlmanac");
const dialogFixture = new URLSearchParams(location.search).has("dialogs");
const recapStabilityFixture = new URLSearchParams(location.search).has("recapStability");
const scrollEdgesFixture = new URLSearchParams(location.search).has("scrollEdges");
if (scrollEdgesFixture) {
  for (let i = 0; i < 28; i++) {
    messages.push({
      id: `scroll-message-${i}`,
      peerId: "friend",
      nickname: "朋友",
      content: `等人进房前先对一下语音 · ${i + 1}`,
      createdAt: new Date(Date.UTC(2026, 10, 29, 12, i)).toISOString(),
    });
  }
}
const portraitFrame = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 640"><rect width="320" height="640" fill="#192c49"/><circle cx="218" cy="164" r="66" fill="#8dc8ff"/><path d="M0 470l102-132 53 72 71-99 94 132v197H0z" fill="#517ba3"/></svg>',
)}`;
const dialogImages: ChatMessage[] = dialogFixture
  ? ["fixture-image-a", "fixture-image-b", "fixture-image-broken"].map((id, index) => ({
      id,
      peerId: "friend",
      nickname: "朋友",
      kind: "chat",
      avatarUrl: sharedFrame,
      content: "",
      createdAt: `2026-11-29T12:00:0${index}Z`,
      image: {
        dataUrl:
          index === 2 ? "data:image/png;base64,broken" : index === 1 ? portraitFrame : sharedFrame,
        mimeType: "image/png",
        fileName: `${id}.png`,
        width: index === 1 ? 320 : 640,
        height: index === 1 ? 640 : 360,
      },
    }))
  : [];
const personalStates = new Map<string, PersonalAlmanacState>();
let personalAlmanacOffline = false;
let fixtureAvatarSaveFails = true;
const setPersonalFixtureAccount = (userId: string, registered = false) => {
  useAccountStore.setState({
    snapshot: {
      status: "signed_in",
      configured: true,
      guestAllowed: false,
      profile: { userId, username: userId, displayName: "测试账号" },
    },
    signIntroUserId: registered ? userId : undefined,
  });
};
if (personalAlmanacFixture || dialogFixture) {
  setPersonalFixtureAccount("existing-account");
  useSettingsStore.setState({
    saveSettings: async (partial) => {
      document.documentElement.dataset.fixtureSavedAvatar = partial.accountAvatarPresetId;
      return { ...useSettingsStore.getState().settings, ...partial } as AppSettings;
    },
  });
  window.addEventListener("fixture-sign-offline", () => {
    personalAlmanacOffline = true;
  });
  window.addEventListener("fixture-sign-online", () => {
    personalAlmanacOffline = false;
  });
  window.addEventListener("fixture-sign-registration", () =>
    setPersonalFixtureAccount("new-account", true),
  );
}
let fixtureToolboxStatus: ToolboxToolStatus = {
  availability: "not-installed",
  installerVersion: "0.3.0",
};
if (new URLSearchParams(location.search).has("toolbox")) {
  useSettingsStore.setState({
    settings: { isRiftKitAutoLaunchEnabled: false } as AppSettings,
    saveSettings: async (partial) => {
      const settings = { ...useSettingsStore.getState().settings, ...partial } as AppSettings;
      useSettingsStore.setState({ settings });
      return settings;
    },
  });
  window.addEventListener("fixture-toolbox-release", () => {
    fixtureToolboxStatus = {
      ...fixtureToolboxStatus,
      update: { phase: "available", latestVersion: "0.6.0" },
    };
  });
}
Object.defineProperty(window, "desktopApi", {
  value: {
    toolbox: {
      status: async () => fixtureToolboxStatus,
      install: async () => {
        fixtureToolboxStatus = {
          ...fixtureToolboxStatus,
          installation: { phase: "download", percent: 43 },
        };
        await new Promise((resolve) => setTimeout(resolve, 600));
        return (fixtureToolboxStatus = {
          availability: "installed",
          installerVersion: "0.3.0",
          installedVersion: "0.3.0",
          canUninstall: true,
        });
      },
      open: async (_id: string, theme: string) => {
        document.documentElement.dataset.fixtureToolboxTheme = theme;
        return (fixtureToolboxStatus = {
          ...fixtureToolboxStatus,
          availability: "connected",
          update: { phase: "available", latestVersion: "0.5.0" },
        });
      },
      update: async () =>
        (fixtureToolboxStatus = {
          ...fixtureToolboxStatus,
          installedVersion: "0.5.0",
          update: undefined,
        }),
      uninstall: async () =>
        (fixtureToolboxStatus = { availability: "not-installed", installerVersion: "0.5.0" }),
    },
    account: {
      updateProfile: async (request: AccountProfileUpdateRequest) => {
        const snapshot = useAccountStore.getState().snapshot;
        return { ...snapshot, profile: { ...snapshot.profile!, ...request } };
      },
      updateAvatar: async (request: AccountAvatarUpdateRequest) => {
        if (fixtureAvatarSaveFails) {
          fixtureAvatarSaveFails = false;
          throw new Error("account_avatar_upload_failed");
        }
        const snapshot = useAccountStore.getState().snapshot;
        return {
          ...snapshot,
          profile: {
            ...snapshot.profile!,
            accountAvatarPresetId: request.accountAvatarPresetId,
            avatarUrl: undefined,
          },
        };
      },
      personalAlmanac: async (request: PersonalAlmanacRequest) => {
        if (personalAlmanacOffline) throw new Error("fixture_offline");
        const old = personalStates.get(request.userId) ?? { needsIntro: true, profile: {} };
        const next =
          request.action === "save"
            ? { ...old, needsIntro: false, profile: request.profile }
            : request.action === "clear"
              ? { needsIntro: false, profile: {} }
              : request.action === "draw"
                ? {
                    ...old,
                    needsIntro: false,
                    sign: old.sign ?? {
                      date: getRoomChronicleDate(),
                      luckyNumber: request.userId === "new-account" ? 7 : 2,
                      line: "忌把「我这有人」当报点。队友还得猜你在哪儿。",
                    },
                  }
                : old;
        personalStates.set(request.userId, next);
        return structuredClone(next);
      },
    },
    clipboard: {
      writeText: async (text: string) => {
        document.documentElement.dataset.fixtureCopiedSign = text;
      },
    },
    chronicleArchive: {
      read: async () => [],
      append: async () => [],
      react: async () => [],
      export: async (_roomId: string, destination: { fileName: string; folder: string }) => {
        document.documentElement.dataset.fixtureChronicleExport = JSON.stringify(destination);
        return { saved: true, filePath: destination.fileName };
      },
    },
    rooms: {
      history: async () => ({ recent: [], favorites: [] }),
      mine: async () => {
        if (dialogFixture) await new Promise((resolve) => setTimeout(resolve, 650));
        return [];
      },
    },
    ai: {},
    app: {
      getChatLinkPreview: async () => ({}),
      notify: async (payload: Parameters<DesktopApi["app"]["notify"]>[0]) => {
        document.documentElement.dataset.fixtureNativeNotice = JSON.stringify(payload);
      },
    },
  },
});
useRoomStore.getState().setRoom({
  roomId: "main",
  roomName: "朋友的房间",
  members: players,
  connectionState: RoomConnectionState.Connected,
  privateRoom: {
    roomId: "main",
    channelCode: "123456",
    name: "朋友的房间",
    icon: "gamepad",
    ownerId: "local",
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    onlineCount: 2,
    capacity: 5,
  },
});
useRoomStore.getState().setChronicle({
  type: "chronicle_state",
  roomId: "main",
  state: { sessionId: "room-life", participants: ["local", "friend"], entries: [] },
});
const archiveToday = getRoomChronicleDate();
useDailyRoomReportStore.setState({
  reports: { main: [recapStabilityFixture ? { ...report, commentary: undefined } : report] },
  loaded: { main: true },
});
if (recapStabilityFixture) {
  window.addEventListener("fixture-refresh-room-recap", () => {
    useRoomStore.getState().setRoom({ connectionState: RoomConnectionState.WaitingSnapshot });
    useDailyRoomReportStore.setState({ reports: { main: [report] } });
  });
  window.addEventListener("fixture-room-ready", () => {
    useRoomStore.getState().setRoom({ connectionState: RoomConnectionState.Connected });
  });
}
const chronicle: RoomChronicleClient | undefined = new URLSearchParams(location.search).has(
  "almanac",
)
  ? new RoomChronicleClient(
      "main",
      "local",
      async (message) => {
        if (message.type !== "chronicle_archive_request") return;
        chronicle?.receiveArchive({
          type: "chronicle_archive",
          roomId: "main",
          requestId: message.requestId,
          complete: true,
          ...(message.date
            ? {
                day: {
                  date: message.date,
                  entries: [
                    {
                      id: "archive-fixture",
                      at: Date.parse(message.date + "T20:30:00+08:00"),
                      text:
                        message.date === archiveYesterday
                          ? "昨天进图时队友报点听不清。"
                          : "今天先检查了语音。",
                    },
                    ...(dialogFixture
                      ? [
                          "队友重新进房后，大家先确认了麦克风和扬声器。",
                          "两人聊了上一局的阵容，约好下一局继续打大乱斗。",
                          "朋友把精彩片段保存到了本机，准备之后再回听。",
                          "房间里聊到周末联机的时间，约好晚上再碰面。",
                        ].map((text, index) => ({
                          id: "archive-fixture-" + index,
                          at: Date.parse(message.date + "T20:30:00+08:00") + (index + 1) * 600_000,
                          text,
                        }))
                      : []),
                  ],
                },
              }
            : {
                dates: [
                  { date: archiveToday, count: dialogFixture ? 5 : 1 },
                  { date: archiveYesterday, count: dialogFixture ? 5 : 1 },
                ],
                advice: {
                  good: "开打前对一遍麦，「左边有人」四个字都得听全",
                  avoid: "麦里只剩半句话，还得队友猜下半句",
                  game: "英雄联盟",
                  sourceDate: archiveYesterday,
                },
              }),
        });
      },
      (message) => useRoomStore.getState().setChronicle(message),
    )
  : undefined;
chronicle?.capability(true, archiveToday, true);
if (dialogFixture)
  useRoomStore.getState().setChronicle({
    type: "chronicle_state",
    roomId: "main",
    available: true,
    archiveAvailable: true,
    state: { sessionId: "room-life", participants: ["local", "friend"], entries: [] },
    day: {
      date: archiveToday,
      entries: scrollEdgesFixture
        ? Array.from({ length: 24 }, (_, index) => ({
            id: `today-${index}`,
            at: Date.now() + index,
            text: "今天先检查了语音，队友进房后再开始下一局。",
          }))
        : [{ id: "today", at: Date.now(), text: "今天先检查了语音。" }],
    },
  });
if (new URLSearchParams(location.search).has("matchTimeline")) {
  const startedAt = Date.parse(archiveToday + "T05:10:00+08:00");
  chronicle?.receiveHistory({
    type: "chronicle_history",
    roomId: "main",
    date: archiveToday,
    entries: [
      { id: "before-start", at: startedAt - 60_000, text: "等人进房再排。" },
      { id: "during-match", at: startedAt + 300_000, text: "队友在聊这局的阵容。" },
    ],
    gameMatches: [
      {
        gameName: "英雄联盟",
        mode: "排位赛",
        startedAt,
        observedAt: startedAt + 1000,
        participantNicknames: ["我", "朋友"],
        sameMatch: true,
        results: [{ nickname: "我", outcome: "win", endedAt: startedAt + 1200_000 }],
      },
    ],
  });
  chronicle?.receiveHistory({
    type: "chronicle_history",
    roomId: "main",
    date: archiveToday,
    entries: [{ id: "after-match", at: startedAt + 1210_000, text: "商量下一局玩什么。" }],
  });
}
useAppStore.setState({
  currentPage: "room",
  ...(recapStabilityFixture ? { bootstrapPhase: "ready" } : {}),
});

useWeatherStore.setState({
  refresh: async () => ({
    scene: "clear",
    phase: "day",
    source: "fallback",
    fetchedAt: "",
    expiresAt: "",
  }),
  clear: () => undefined,
});
let fixtureFocused = true;
Object.defineProperty(document, "hasFocus", { value: () => fixtureFocused });
Object.defineProperty(document, "visibilityState", { value: "visible" });
document.documentElement.classList.add("is-app-window-focused");
window.addEventListener("fixture-mic-warning", () =>
  useAppStore.getState().pushToast({
    tone: "warning",
    title: "麦克风输入音量过高",
    description: "检测到持续削波，请调低麦克风增益或离麦克风稍远一些。",
    persistent: true,
  }),
);
window.addEventListener("fixture-clear-toasts", () => {
  const { toasts, dismissToast } = useAppStore.getState();
  for (const toast of toasts) dismissToast(toast.id);
});
window.addEventListener("fixture-knock-notice", (event) => {
  const fromSettings = (event as CustomEvent<boolean>).detail;
  useAppStore.setState({
    currentPage: fromSettings ? "settings" : "room",
    settingsReturnTo: "room",
  });
  showRoomKnockNotice("小熊 敲了敲你", "main", "朋友的房间");
});
window.addEventListener("fixture-day-weather", (event) => {
  const detail = (
    event as CustomEvent<
      | WeatherSceneKind
      | {
          scene: WeatherSceneKind;
          phase: WeatherDayPhase;
        }
    >
  ).detail;
  useWeatherStore.setState({
    snapshot: {
      ...(typeof detail === "string" ? { scene: detail, phase: "day" } : detail),
      source: "fallback",
      fetchedAt: "",
      expiresAt: "",
    },
  });
});
visualRuntimeController.start();

function DialogFixtures() {
  const [active, setActive] = useState<"music" | "screen" | "recording" | "room">();
  const [loading, setLoading] = useState(false);
  const dismiss = () => setActive(undefined);
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setLoading(false), 650);
    return () => window.clearTimeout(timer);
  }, [loading]);
  return (
    <>
      <Button
        id="fixture-open-music"
        onClick={() => {
          setLoading(true);
          setActive("music");
        }}
      >
        放歌
      </Button>
      <Button
        id="fixture-open-screen"
        onClick={() => {
          setLoading(true);
          setActive("screen");
        }}
      >
        屏幕分享
      </Button>
      <Button id="fixture-open-recording" onClick={() => setActive("recording")}>
        录音
      </Button>
      <Button id="fixture-open-room" onClick={() => setActive("room")}>
        切换房间
      </Button>
      <ApplicationAudioPicker
        open={active === "music"}
        sources={[{ id: "fixture-music", name: "测试音乐", processName: "cloudmusic.exe" }]}
        selectedId=""
        busy={false}
        loading={loading}
        error=""
        gain={0.72}
        onSelect={() => undefined}
        onRefresh={() => setLoading(true)}
        onStart={() => undefined}
        onStop={() => undefined}
        onGain={() => undefined}
        onClose={dismiss}
      />
      <ScreenSourcePicker
        isOpen={active === "screen"}
        reduceMotion={false}
        sources={
          active === "screen"
            ? [{ kind: "screen", id: "screen:1", name: "测试屏幕", thumbnailDataUrl: "" }]
            : []
        }
        status={loading ? "loading" : "ready"}
        includeSystemAudio={false}
        onIncludeSystemAudioChange={() => undefined}
        onSelect={dismiss}
        onClose={dismiss}
        onRetry={() => setLoading(true)}
      />
      <RecordingStopDialog
        isOpen={active === "recording"}
        isWorking={false}
        isChoosingDirectory={false}
        saveDirectory="文档 / 上号录音"
        onChangeDirectory={() => undefined}
        onContinue={dismiss}
        onDiscard={dismiss}
        onSave={dismiss}
      />
      <RoomSwitchDialog
        open={active === "room"}
        busy={false}
        currentRoom={useRoomStore.getState().room.privateRoom}
        onJoin={async () => dismiss()}
        onClose={dismiss}
      />
    </>
  );
}

function Fixture() {
  const [fixtureAccountSettings, setFixtureAccountSettings] = useState(false);
  const [scenePlayers, setScenePlayers] = useState(seatCueFixture ? cuePlayers : players);
  const [fixtureQuickMusic, setFixtureQuickMusic] = useState(
    seatCueFixture ? cueQuickMusic : undefined,
  );
  useEffect(() => {
    if (!availabilitySwitchFixture) return;
    let release: (() => void) | undefined;
    const update = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          status?: MemberAvailability | "available";
          call?: boolean;
          handoff?: "start" | "finish";
          focused?: boolean;
        }>
      ).detail;
      if (detail.handoff === "start") release ??= beginAvailabilitySoundTransition();
      if (detail.call !== undefined) useAudioStore.getState().setPhoneMode(detail.call);
      if (detail.status !== undefined) {
        const availabilityStatus = detail.status === "available" ? undefined : detail.status;
        setScenePlayers((members) =>
          members.map((member) => (member.isLocal ? { ...member, availabilityStatus } : member)),
        );
      }
      if (detail.focused !== undefined) {
        fixtureFocused = detail.focused;
        window.dispatchEvent(new Event(detail.focused ? "focus" : "blur"));
      }
      if (detail.handoff === "finish") {
        release?.();
        release = undefined;
      }
    };
    window.addEventListener("fixture:availability", update);
    return () => {
      window.removeEventListener("fixture:availability", update);
      release?.();
    };
  }, []);
  useEffect(() => {
    const openSettings = (event: Event) =>
      setFixtureAccountSettings((event as CustomEvent<boolean>).detail !== false);
    window.addEventListener("fixture-account-settings", openSettings);
    return () => window.removeEventListener("fixture-account-settings", openSettings);
  }, []);
  const [reactions, setReactions] = useState<SceneReaction[]>([]);
  useEffect(() => {
    if (!seatCueFixture) return;
    const showCues = () => {
      const createdAt = new Date().toISOString();
      cuePlayers.forEach((member) =>
        useRoomStore.getState().addQuickMessage({
          id: `fixture-cue-${member.id}`,
          peerId: member.id,
          nickname: member.nickname,
          content: member.isLocal ? "得吃小曲" : "这局打完来集合",
          createdAt,
        }),
      );
      setReactions([
        {
          id: "fixture-cue-reaction",
          peerId: "local",
          targetPeerId: "cue-peer-2",
          emoji: "👍",
          createdAt,
        },
      ]);
    };
    window.addEventListener("fixture:seat-cues", showCues);
    return () => window.removeEventListener("fixture:seat-cues", showCues);
  }, []);
  const [cabinetOpen, setCabinetOpen] = useState(false);
  const [gameLibraryOpen, setGameLibraryOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [knocks, setKnocks] = useState<ChatMessage[]>([]);
  const [incoming, setIncoming] = useState<ChatMessage[]>([]);
  const [tab, setTab] = useState<RoomContentTab>(readDefaultRoomContentTab);
  const [watchShare, setWatchShare] = useState<{ peerId: string }>();
  const [asking, setAsking] = useState(false);
  const roomMessages = [...messages, ...dialogImages, ...knocks, ...incoming];
  const [events] = useState(() => {
    const coordinator = new RoomMemberEventCoordinator({
      localPeerId: "local",
      onMembers: () => undefined,
      onCollection: () => undefined,
      onQuickMessage: () => undefined,
      onReaction: (reaction) => setReactions((old) => [...old, reaction]),
      onGreeting: (author) => presentRoomGreeting(author, "main", "朋友的房间"),
      onKnock: (message, delay) => {
        window.setTimeout(() => setKnocks((old) => [...old, message]), delay);
      },
    });
    coordinator.setMembers(players);
    return coordinator;
  });
  useEffect(() => {
    const receiveToss = () =>
      events.handleReaction({
        type: "scene_reaction",
        roomId: "main",
        peerId: "friend",
        targetPeerId: tossTarget("local"),
        emoji: "👍",
        createdAt: new Date().toISOString(),
      });
    const receiveGreeting = (event: Event) => {
      fixtureFocused = !(event as CustomEvent<boolean>).detail;
      try {
        events.handleReaction({
          type: "scene_reaction",
          roomId: "main",
          peerId: "friend",
          targetPeerId: greetingTarget("local"),
          emoji: "👍",
          createdAt: new Date().toISOString(),
        });
      } finally {
        fixtureFocused = true;
      }
    };
    const receiveChat = (event: Event) => {
      const { id, background } = (event as CustomEvent<{ id: string; background?: boolean }>)
        .detail;
      const message = {
        ...messages[0],
        id,
        content: "这是一条测试消息",
        createdAt: new Date(
          Math.max(Date.now(), ...messages.map((entry) => Date.parse(entry.createdAt))),
        ).toISOString(),
      };
      setIncoming((previous) => [...previous, message]);
      fixtureFocused = !background;
      try {
        sendSystemNotification({
          title: `${message.nickname} 发来消息`,
          body: describeChatNotification(message),
          room: { kind: "chat", id: "main", messageId: message.id },
        });
      } finally {
        fixtureFocused = true;
      }
    };
    window.addEventListener("fixture-toss", receiveToss);
    window.addEventListener("fixture-greeting", receiveGreeting);
    window.addEventListener("fixture-chat", receiveChat);
    return () => {
      window.removeEventListener("fixture-toss", receiveToss);
      window.removeEventListener("fixture-greeting", receiveGreeting);
      window.removeEventListener("fixture-chat", receiveChat);
    };
  }, [events]);
  return (
    <AppShell>
      <main className="app-page-base room-page relative flex h-full flex-col overflow-hidden">
        <TopStatusBar
          isRecording
          onChooseRoom={() => undefined}
          onInvite={() =>
            useAppStore.getState().pushToast({
              tone: "success",
              title: "邀请链接已复制",
              description: "发给朋友即可进入房间。",
            })
          }
        />
        <div className="room-main-grid grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1.44fr)_minmax(280px,.56fr)]">
          <section className="room-scene-column island-panel min-h-0 overflow-hidden">
            <TeamIsland
              members={scenePlayers}
              screenSharingPeerIds={workstationShareFixture ? ["friend"] : undefined}
              onWatchScreenShare={
                workstationShareFixture ? (peerId) => setWatchShare({ peerId }) : undefined
              }
              syncLocalAvailability={availabilitySwitchFixture}
              chronicle={chronicle}
              reactions={reactions}
              activeQuickMusic={fixtureQuickMusic}
              onMuteQuickMusic={() => setFixtureQuickMusic(undefined)}
              knockPulse={knocks.length}
              collectionItems={[]}
              onOpenCollection={() => setCabinetOpen(true)}
              onReact={(targetPeerId, emoji) => {
                const echo = () =>
                  events.handleReaction({
                    type: "scene_reaction",
                    roomId: "main",
                    peerId: "local",
                    targetPeerId,
                    emoji,
                    createdAt: new Date().toISOString(),
                  });
                if (readGreetingTarget(targetPeerId)) {
                  events.previewGreeting(targetPeerId, emoji);
                  window.setTimeout(() => {
                    document.documentElement.setAttribute("data-fixture-greeting-echo", "");
                    echo();
                  }, 240);
                  return;
                }
                if (!readTossTarget(targetPeerId)) {
                  echo();
                  return;
                }
                window.setTimeout(() => {
                  document.documentElement.setAttribute("data-fixture-toss-echo", "");
                  echo();
                }, 180);
              }}
            />
            {workstationShareFixture ? (
              <ScreenSharePanel
                items={[
                  {
                    id: "friend",
                    title: "朋友 正在分享",
                    transport: "relay",
                    frameDataUrl: sharedFrame,
                    frameWidth: 640,
                    frameHeight: 360,
                  },
                ]}
                watchRequest={watchShare}
                localViewerNames={[]}
                onStopLocalShare={() => undefined}
                onOpenDetached={async () => undefined}
              />
            ) : null}
          </section>
          <div className="room-chat-column min-h-0">
            <TemporaryChatPanel
              className="h-full"
              messages={roomMessages}
              chatInput={chatInput}
              onChatInputChange={setChatInput}
              onSend={() => undefined}
              onQuickSend={() => undefined}
              onOpenQuickMessageSettings={() => undefined}
              onOpenRoomAi={() => setAsking(true)}
              onCloseRoomAi={() => setAsking(false)}
              isRoomAskOpen={asking}
              roomAiPanel={
                <RoomAskDialog
                  roomId="main"
                  isOpen={asking}
                  inline
                  reduceMotion={false}
                  canSend
                  onClose={() => setAsking(false)}
                  onOpenResult={() => undefined}
                  onSendToChat={async () => undefined}
                  onAssistantMoodChange={() => undefined}
                />
              }
              canSend
              panelTitle={
                <RoomContentTabs
                  roomId="main"
                  messages={roomMessages}
                  tab={tab}
                  onSelect={setTab}
                  idPrefix="room-life"
                />
              }
              alternateContent={
                <RoomChroniclePanel
                  status="正在记录，稍后汇总"
                  transport={chronicle}
                  replayControl={
                    dialogFixture ? (
                      <VoiceReplayControl
                        controller={{
                          save: async () => undefined,
                          start: () => undefined,
                          stop: () => undefined,
                          enabled: false,
                          revision: 0,
                          status: "",
                          setStatus: () => undefined,
                          seconds: 30,
                          setSeconds: () => undefined,
                        }}
                      />
                    ) : undefined
                  }
                />
              }
              alternateContentActive={tab === "chronicle"}
              contentTabId="room-life"
            />
          </div>
        </div>
        <div className="voice-dock flex items-center gap-2">
          <div className="voice-segmented-control microphone-meter-shell">
            <button className="voice-segmented-main">麦克风</button>
            <button className="voice-segmented-arrow" aria-label="麦克风设备">
              ⌄
            </button>
          </div>
          <div className="flex-1" />
          <div className="voice-action-group voice-session-actions">
            <RecordingButton isRecording automatic onClick={() => undefined} />
            {dialogFixture ? <DialogFixtures /> : null}
          </div>
          <div className="voice-action-group voice-window-actions">
            <Button className="voice-action-button-with-text overlay-active-button">
              悬浮窗开
            </Button>
          </div>
        </div>
      </main>
      {recapStabilityFixture ? <SharedOverlays /> : <ToastRegion />}
      <CollectionDialog
        isOpen={cabinetOpen}
        reduceMotion
        draft=""
        isSaving={false}
        items={[]}
        reports={[report]}
        onOpenGameLibrary={() => setGameLibraryOpen(true)}
        gameLibrary={
          gameLibraryOpen
            ? {
                roomName: "朋友的房间",
                loadGames: async () => [
                  { name: "英雄联盟", firstPlayedDate: "2026-10-20", lastPlayedDate: report.date },
                  { name: "泰拉瑞亚", firstPlayedDate: "2026-08-12", lastPlayedDate: "2026-08-12" },
                  { name: "CS2", firstPlayedDate: "2026-09-04", lastPlayedDate: "2026-09-04" },
                  ...extraLibraryGames,
                ],
                onBack: () => setGameLibraryOpen(false),
              }
            : undefined
        }
        onDraftChange={() => undefined}
        onSave={() => undefined}
        onOpenItem={() => undefined}
        onCopyItem={() => undefined}
        onRemoveItem={() => undefined}
        onClose={() => setCabinetOpen(false)}
      />
      {personalAlmanacFixture || dialogFixture ? (
        <>
          {fixtureAccountSettings ? (
            <div
              style={{
                position: "absolute",
                inset: "70px 30px 20px",
                zIndex: 50,
                overflow: "auto",
                background: "#edf4fc",
                padding: 24,
              }}
            >
              <AccountSettingsCard />
            </div>
          ) : null}
          <RegistrationAlmanacIntro />
        </>
      ) : null}
    </AppShell>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
