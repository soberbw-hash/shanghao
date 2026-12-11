/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, console, process, document, window, innerWidth, innerHeight, CSS, HTMLInputElement, Event, CustomEvent, MutationObserver, requestAnimationFrame, getComputedStyle, setTimeout */
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "room-life");
app.disableHardwareAcceleration();
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
app.commandLine.appendSwitch("disable-background-timer-throttling");
if (process.argv.includes("--reduced-motion"))
  app.commandLine.appendSwitch("force-prefers-reduced-motion");

app.whenReady().then(async () => {
  let view;
  let exitCode = 0;
  try {
    const { build, loadConfigFromFile } = await import("vite");
    const desktop = path.join(__dirname, "..");
    const fixtures = path.join(__dirname, "fixtures");
    const outDir = path.join(app.getPath("userData"), "preview");
    const { config } = await loadConfigFromFile(
      { command: "build", mode: "production" },
      path.join(desktop, "vite.config.mts"),
    );
    await build({
      ...config,
      configFile: false,
      root: fixtures,
      logLevel: "error",
      build: {
        outDir,
        assetsInlineLimit: 0,
        rollupOptions: { input: path.join(fixtures, "room-life.html") },
      },
    });
    view = new BrowserWindow({
      show: false,
      width: 1360,
      height: 800,
      webPreferences: { offscreen: true, backgroundThrottling: false },
    });
    view.webContents.on("console-message", (event) => {
      if (event.level === "error") console.error(event.message);
    });
    const restroomFixture = process.argv.includes("--duck") ? "duck" : "1";
    await view.loadFile(path.join(outDir, "room-life.html"), {
      query: process.argv.includes("--personal-almanac")
        ? { almanac: "1", personalAlmanac: "1" }
        : process.argv.includes("--recap-stability") ? { dialogs: "1", recapStability: "1" }
        : process.argv.includes("--edge-switch") ? { almanac: "1", dialogs: "1", scrollEdges: "1" }
        : process.argv.includes("--toolbox") ? { toolbox: "1" }
        : process.argv.includes("--match-report") ? { almanac: "1", dialogs: "1", matchTimeline: "1" }
        : process.argv.some((arg) => ["--shared-dialogs", "--chronicle-workspace"].includes(arg)) ? { almanac: "1", dialogs: "1" }
        : process.argv.includes("--almanac") ? { almanac: "1" }
        : process.argv.includes("--workstation-share") ? { workstationShare: "1" }
        : process.argv.includes("--seated-restroom") ? { restroom: restroomFixture } : {},
    });
    await view.webContents.capturePage();
    const runInRoom = (run, ...args) =>
      view.webContents.executeJavaScript(`(${run.toString()})(...${JSON.stringify(args)})`);
    const capturePath = process.env.SHANGHAO_ROOM_LIFE_CAPTURE;
    const capture = async (suffix, rect) => {
      if (!capturePath) return;
      const image = await view.webContents.capturePage(rect);
      const extension = path.extname(capturePath);
      const output = suffix
        ? `${capturePath.slice(0, -extension.length)}-${suffix}${extension}`
        : capturePath;
      await require("node:fs/promises").writeFile(output, image.toPNG());
    };
    if (process.argv.includes("--toolbox")) {
      await runInRoom(async () => {
        const wait = async (read) => {
          for (let i = 0; i < 100; i++) {
            const value = read();
            if (value) return value;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error("toolbox state did not settle");
        };
        const trigger = await wait(() => document.querySelector(".topbar-utility-actions .toolbox-trigger"));
        if (!trigger.querySelector(".toolbox-notice")) throw Error("first-use notice missing");
        window.dispatchEvent(new window.CustomEvent("fixture-day-weather", { detail: { scene: "clear", phase: "night" } }));
        await wait(() => document.querySelector(".weather-room-phase-night"));
        trigger.click();
        const dialog = await wait(() => document.querySelector(".toolbox-dialog:modal"));
        if (trigger.querySelector(".toolbox-notice")) throw Error("opening did not acknowledge the notice");
        if (getComputedStyle(dialog).colorScheme !== "dark" ||
            !getComputedStyle(dialog, "::backdrop").backdropFilter.includes("blur"))
          throw Error("toolbox did not inherit the room dialog palette");
        const button = (text) => [...dialog.querySelectorAll("button")].find((item) => item.textContent.trim() === text && !item.disabled);
        if (dialog.textContent.includes("官方发布")) throw Error("toolbox must not have external links");
        if (dialog.querySelector(".toolbox-app strong")?.textContent !== "峡谷工具箱" ||
            dialog.querySelector(".toolbox-app small")?.textContent !== "英雄联盟国服助手")
          throw Error("RiftKit must show a short title and identify League of Legends");
        const switches = dialog.querySelectorAll(".toolbox-preference button");
        const toggle = dialog.querySelector('[aria-label="自动打开工具"]');
        if (switches.length !== 1 || !toggle || toggle.getAttribute("aria-pressed") !== "false" ||
            dialog.querySelector(".toolbox-preference").textContent.includes("自动更新"))
          throw Error("only game auto-launch should be a user preference");
        toggle.click();
        await wait(() => toggle.getAttribute("aria-pressed") === "true");
        const download = await wait(() => button("安装"));
        const primaryX = download.getBoundingClientRect().x;
        download.click();
        await wait(() => dialog.querySelector("progress")?.value === 43);
        await wait(() => dialog.textContent.includes("v0.3.0 · 已安装"));
        const open = await wait(() => button("打开"));
        const uninstall = await wait(() => button("卸载"));
        if (uninstall.getBoundingClientRect().x <= open.getBoundingClientRect().x ||
            !(parseFloat(getComputedStyle(uninstall).borderTopWidth) > 0) ||
            button("更新") || button("安装"))
          throw Error("installed toolbox should expose Open and a bordered Uninstall on the right");
        open.click();
        const update = await wait(() => button("更新"));
        if (Math.abs(update.getBoundingClientRect().x - primaryX) > 1)
          throw Error("install, open and update should share one position");
        if (document.documentElement.dataset.fixtureToolboxTheme !== "dark")
          throw Error("room palette not passed on open");
      });
      await delay(450);
      await capture("room-toolbox");
      await runInRoom(async () => {
        const button = (text) => [...document.querySelectorAll(".toolbox-dialog button")].find((item) => item.textContent.trim() === text && !item.disabled);
        const wait = async (check) => {
          for (let i = 0; i < 100; i++) {
            const value = check();
            if (value) return value;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error("toolbox action did not settle");
        };
        button("更新").click();
        await wait(() => document.querySelector(".toolbox-card-state").textContent.includes("v0.5.0 · 已安装"));
        if (button("更新") || !button("打开")) throw Error("Open should return once up to date");
        const dialog = document.querySelector(".toolbox-dialog");
        dialog.querySelector('[aria-label="关闭工具箱"]').click();
        await wait(() => !dialog.open);
        const trigger = document.querySelector(".topbar-utility-actions .toolbox-trigger");
        if (trigger.querySelector(".toolbox-notice")) throw Error("seen version should stay acknowledged");
        window.dispatchEvent(new Event("fixture-toolbox-release"));
        window.dispatchEvent(new Event("focus"));
        await wait(() => trigger.querySelector(".toolbox-notice"));
        trigger.click();
        await wait(() => document.querySelector(".toolbox-dialog:modal") && button("更新"));
        const toggle = document.querySelector('.toolbox-dialog [aria-label="自动打开工具"]');
        if (toggle?.getAttribute("aria-pressed") !== "true")
          throw Error("game auto-launch preference did not persist");
        toggle.click();
        await wait(() => toggle.getAttribute("aria-pressed") === "false");
        if (trigger.querySelector(".toolbox-notice")) throw Error("new-version notice was not dismissed");
        button("卸载").click();
        await wait(() => button("安装"));
      });
      console.log("Toolbox download, uninstall, update, and stable button placement verified.");
      return;
    }
    if (process.argv.includes("--workstation-share")) {
      for (const [label, phase] of [
        ["晴天午后", "day"],
        ["深夜暖灯", "night"],
      ]) {
        const monitor = await runInRoom(async (moodLabel) => {
          const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
          for (
            let i = 0;
            i < 130 && !document.querySelector('[data-screen-share-peer="friend"]');
            i++
          ) {
            await pause(20);
          }
          const panel = document.querySelector('[data-testid="screen-share-panel"]');
          const source = document.querySelector('[data-screen-share-peer="friend"]');
          if (!source || !panel)
            throw Error(
              "The sharer's monitor or viewer is missing: " +
                JSON.stringify({
                  source: !!source,
                  panel: !!panel,
                  desks: [...document.querySelectorAll(".scene-workstation-screen")].map(
                    (screen) => screen.className,
                  ),
                }),
            );
          const options = document.querySelector('button[aria-label="房间氛围"]');
          options.click();
          const mood = [...document.querySelectorAll(".room-mood-options button")].find(
            (button) => button.textContent === moodLabel,
          );
          if (!mood) throw Error("Missing room mood " + moodLabel);
          mood.click();
          await pause(600);
          const close = panel.querySelector(".screen-share-return");
          const natural = panel.getBoundingClientRect();
          close.focus();
          close.click();
          if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            const motion = panel
              .getAnimations()
              .find((item) => item.effect.getKeyframes().at(-1).translate);
            const last = motion?.effect.getKeyframes().at(-1);
            if (!last) throw Error("Missing return motion");
            const [x, y] = last.translate.split(" ").map(parseFloat);
            const origin = source.getBoundingClientRect();
            if (
              Math.abs(natural.x + natural.width / 2 + x - origin.x - origin.width / 2) > 2 ||
              Math.abs(natural.y + natural.height / 2 + y - origin.y - origin.height / 2) > 2
            ) {
              throw Error("Share did not return to the source monitor");
            }
          }
          for (let i = 0; !panel.inert && i < 70; i++) await pause(15);
          if (
            !panel.inert ||
            panel.checkVisibility({ visibilityProperty: true }) ||
            document.activeElement !== source
          )
            throw Error("Collapsed viewer should leave focus on its source");
          const rect = source.getBoundingClientRect();
          const x = Math.round(rect.x + rect.width / 2);
          const y = Math.round(rect.y + rect.height / 2);
          if (document.elementFromPoint(x, y) !== source)
            throw Error("The floor hotspot covered the share monitor");
          return { x, y };
        }, label);
        await capture("share-" + phase + "-desk");
        view.webContents.sendInputEvent({
          type: "mouseDown",
          button: "left",
          clickCount: 1,
          ...monitor,
        });
        view.webContents.sendInputEvent({
          type: "mouseUp",
          button: "left",
          clickCount: 1,
          ...monitor,
        });
        await delay(520);
        await runInRoom(() => {
          const panel = document.querySelector('[data-testid="screen-share-panel"]');
          if (
            panel.inert ||
            !panel.checkVisibility({ visibilityProperty: true }) ||
            !panel.textContent.includes("朋友 正在分享")
          )
            throw Error("Clicking the monitor did not restore the correct share");
        });
        await capture("share-" + phase);
      }
      await runInRoom(async () => {
        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const chat = document.getElementById("room-life-tab-chat");
        const chronicle = document.getElementById("room-life-tab-chronicle");
        const pill = () => document.querySelector(".chat-content-tab-selection");
        const x = (node) => node.getBoundingClientRect().x;
        const start = x(pill());
        chronicle.click();
        await pause(65);
        if (chronicle.getAttribute("aria-selected") !== "true")
          throw Error("Chronicle was not selected");
        if (
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
          !(x(pill()) > start && x(pill()) < x(chronicle))
        )
          throw Error("Room tab selection did not slide");
        chat.click();
        await pause(450);
        if (chat.getAttribute("aria-selected") !== "true" || Math.abs(x(pill()) - x(chat)) > 1)
          throw Error("Reversing the selection did not settle on chat");
      });
      console.log(
        "Workstation sharing round trip, monitor hit target and reversible room tabs verified in Electron",
      );
      return;
    }
    if (process.argv.includes("--seat-cues")) {
      for (const [width, height, phase] of [[1360, 800, "day"], [900, 630, "night"], [1540, 720, "day"]]) {
        view.setContentSize(width, height);
        await view.loadFile(path.join(outDir, "room-life.html"), { query: { seatCues: "1" } });
        const result = await view.webContents.executeJavaScript(`(async () => {
          const phase = ${JSON.stringify(phase)};
          const wait = async (check, label) => {
            for (let frame = 0; frame < 270; frame++) {
              if (check()) return;
              await new Promise(resolve => setTimeout(resolve, 25));
            }
            throw Error(label);
          };
          const room = () => document.querySelector('.team-island');
          const actors = () => [...room().querySelectorAll('.scene-character-motion.phase-idle')];
          const monitor = zone => room().querySelector('.scene-workstation[data-seat-zone="' + zone + '"] .scene-workstation-screen');
          const choice = document.querySelector('.room-mood-options select[name=phase]');
          choice.value = phase;
          choice.dispatchEvent(new Event('change', { bubbles: true }));
          await wait(() => room()?.classList.contains('weather-room-phase-' + phase) && actors().length === 5 &&
            actors().every(actor => monitor(actor.querySelector('[data-scene-zone]').dataset.sceneZone)?.classList.contains('gaming')),
            'five game monitors did not settle');
          window.dispatchEvent(new Event('fixture:seat-cues'));
          await wait(() => room().querySelectorAll('.scene-character-chat-bubble').length === 5 &&
            room().querySelector('.room-character-state[data-availability="eating"]') &&
            room().querySelector('.scene-workstation [data-prop="meal"]'), 'seat cues and props did not appear');
          await new Promise(resolve => setTimeout(resolve, 350));
          const rect = element => element.getBoundingClientRect().toJSON();
          const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const inside = (box, outer) => box.left >= outer.left && box.right <= outer.right && box.top >= outer.top && box.bottom <= outer.bottom;
          const roomBounds = rect(room());
          const surfaces = [...room().querySelectorAll('.scene-workstation-screen, .scene-workstation [data-prop], .room-date-calendar, .scene-zone-hotspot > span, .scene-seat-marker, .room-character-label')].map(rect);
          const boxes = [];
          const labels = ['暂时离开', '通话中', '吃饭中', '去厕所', '英雄联盟 · 排位赛'];
          const errors = [];
          for (const actor of actors()) {
            const zone = actor.querySelector('[data-scene-zone]').dataset.sceneZone;
            const index = Number(zone.slice(-1)) - 1;
            const detail = actor.querySelector('.room-character-state-text');
            const name = actor.querySelector('.room-character-nickname');
            const screenshot = monitor(zone).querySelector('.scene-game-screenshot');
            if (detail?.textContent !== labels[index] || rect(detail).top < rect(name).bottom ||
                !screenshot?.naturalWidth || !monitor(zone).querySelector('[aria-label^="正在玩 英雄联盟"]'))
              errors.push({ zone, status: detail?.textContent, monitor: screenshot?.naturalWidth });
            const chat = actor.querySelector('.scene-character-chat-bubble');
            const cues = [...actor.querySelectorAll('.scene-character-cue')];
            if (index === 2 && (cues.length !== 3 || chat?.textContent !== '得吃小曲'))
              errors.push({ zone, cues: cues.length, text: chat?.textContent });
            const sprite = rect(actor.querySelector('.room-character-sprite'));
            const avatarCenter = (sprite.left + sprite.right) / 2;
            const chatBox = rect(chat);
            const tail = getComputedStyle(chat, '::before');
            const chatCenterY = (chatBox.top + chatBox.bottom) / 2;
            const tailFacesAvatar = chatBox.right < avatarCenter
              ? Number.parseFloat(tail.right) < 0
              : Number.parseFloat(tail.left) < 0;
            if (!tailFacesAvatar || chatCenterY <= sprite.top || chatCenterY >= sprite.bottom ||
                tail.backgroundColor !== getComputedStyle(chat).backgroundColor)
              errors.push({ zone, issue: 'chat tail is out of line with the speaker or bubble fill' });
            for (const item of [chat, ...cues].filter(Boolean)) {
              const box = rect(item);
              const surface = surfaces.find(surface => intersects(box, surface));
              const peer = boxes.find(other => intersects(box, other.box));
              if (!inside(box, roomBounds) || surface || peer)
                errors.push({ zone, item: item.className, box, surface, peer });
              boxes.push({ zone, box });
            }
          }
          const music = room().querySelector('.quick-message-music-badge');
          const musicCues = [...room().querySelectorAll(
            '.quick-message-music-badge, .music-activity-badge, .room-character-sharing-music'
          )];
          const speakerCue = room().querySelector('.room-character-deafened-badge');
          const sizeKey = element => {
            const { width, height } = getComputedStyle(element);
            return [width, height].join('×');
          };
          if (musicCues.length !== 6 || musicCues.some(cue =>
              sizeKey(cue) !== sizeKey(speakerCue) ||
              sizeKey(cue.querySelector(':scope > svg')) !== sizeKey(speakerCue.querySelector('svg'))))
            errors.push('music badges do not share the seat badge and glyph dimensions');
          const providerMarks = [...room().querySelectorAll('.music-activity-badge > svg')];
          const markPaths = new Set(providerMarks.map(mark => mark.querySelector('path')?.getAttribute('d')));
          const providers = providerMarks.map(mark => mark.dataset.musicProvider).sort().join(',');
          const sharingProvider = room().querySelector('.room-character-sharing-music > svg')?.dataset.musicProvider;
          if (providers !== 'applemusic,netease,qqmusic,spotify' || markPaths.size !== 4 ||
              markPaths.has(undefined) || sharingProvider !== 'netease' ||
              !music.querySelector('.lucide-music-2'))
            errors.push({ issue: 'music glyphs do not identify their sources', providers, sharingProvider });
          const box = rect(music);
          if (document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') !== music)
            errors.push('quick music action is covered');
          if (room().querySelector('.scene-availability-bubble')) errors.push('old availability bubble is still visible');
          return { errors, boxes: boxes.length };
        })()`);
        await capture(`seat-cues-${width}-${phase}`);
        if (result.errors.length) throw Error(`${width}×${height} ${phase}: ${JSON.stringify(result.errors)}`);
        await view.webContents.executeJavaScript(`(async () => {
          const activity = document.querySelector('.music-activity-badge:has([data-music-provider="applemusic"])');
          activity.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
          await new Promise(resolve => setTimeout(resolve, 250));
          if (activity.getAttribute('aria-expanded') !== 'true' ||
              !activity.querySelector('[role=tooltip]')?.textContent.includes('一起听歌'))
            throw Error('music activity no longer exposes the track on hover');
          document.querySelector('.quick-message-music-badge').click();
          await new Promise(requestAnimationFrame);
          if (document.querySelector('.quick-message-music-badge')) throw Error('quick music could not be stopped');
        })()`);
        console.log(`${width}×${height} ${phase}: five seats render without cue overlap (${result.boxes} cues) and each game screen stays visible.`);
      }
      return;
    }
    if (process.argv.includes("--knock-notice")) {
      const painted = async (phase, fromSettings) =>
        runInRoom(async (phase, fromSettings) => {
          const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
          const wait = async (find, label) => {
            for (let i = 0; i < 100; i++) {
              const current = find();
              if (current) return current;
              await pause(20);
            }
            throw Error(label);
          };
          await wait(() => document.querySelector(".room-environment"), "Room did not load");
          window.dispatchEvent(
            new window.CustomEvent("fixture-day-weather", { detail: { scene: "clear", phase } }),
          );
          window.dispatchEvent(
            new window.CustomEvent("fixture-knock-notice", { detail: fromSettings }),
          );
          const notice = await wait(() => document.querySelector(".toast-knock"), "No knock notice");
          const read = () => getComputedStyle(notice);
          const tint = phase === "night" ? "100%" : "0%";
          await wait(
            () =>
              read().getPropertyValue("--room-ui-tint").trim() === tint &&
              Number(read().opacity) > 0.99,
            "Knock did not settle with the room palette",
          );
          const action = notice.querySelector(".toast-action");
          const description = notice.querySelector(".toast-description");
          if (!notice.querySelector(".lucide-bell") || notice.classList.contains("toast-warning"))
            throw Error("Knock should use the room bell and neutral styling");
          if (fromSettings) {
            if (description?.textContent !== "朋友的房间" || action?.textContent !== "返回房间")
              throw Error("Knock should offer to return while viewing room settings");
          } else if (description || action || notice.getBoundingClientRect().width > 220) {
            throw Error("Knock should be compact while in the room");
          }
          return read().backgroundImage;
        }, phase, fromSettings);
      const close = async (selector) =>
        runInRoom(async (selector) => {
          document.querySelector(selector).click();
          for (let i = 0; i < 80 && document.querySelector(".toast-knock"); i++)
            await new Promise((resolve) => setTimeout(resolve, 20));
          if (document.querySelector(".toast-knock")) throw Error("Knock did not dismiss");
        }, selector);
      const day = await painted("day", false);
      await capture("knock-day", { x: 475, y: 36, width: 410, height: 156 });
      await close(".toast-knock .toast-dismiss");
      const night = await painted("night", false);
      if (night === day) throw Error("Knock notice did not adapt to night");
      await capture("knock-night", { x: 475, y: 36, width: 410, height: 156 });
      await close(".toast-knock .toast-dismiss");
      await painted("night", true);
      await capture("knock-return", { x: 475, y: 36, width: 410, height: 156 });
      await close(".toast-knock .toast-action");
      console.log(
        "Knock notice adapts to day and night, stays compact in-room, and offers a return from settings.",
      );
      return;
    }
    if (process.argv.includes("--edge-switch")) {
      await runInRoom(async () => {
        const next = () => new Promise(requestAnimationFrame);
        const wait = async (check) => {
          for (let i = 0; i < 100; i++) {
            if (check()) return;
            await next();
          }
          throw Error("Chat and Chronicle scroll fixtures did not settle");
        };
        const selectors = ["chat", "chronicle"];
        const lists = [
          document.querySelector(".chat-message-list"),
          document.querySelector(".room-chronicle-entries"),
        ];
        const edges = lists.map((list) => list.parentElement);
        const hasBoth = (edge) =>
          edge.hasAttribute("data-content-above") && edge.hasAttribute("data-content-below");
        await wait(() => lists.every((list) => list.scrollHeight > list.clientHeight + 64));
        for (const list of lists) list.scrollTop = (list.scrollHeight - list.clientHeight) / 2;
        await wait(() => edges.every(hasBoth));
        const positions = lists.map((list) => list.scrollTop);
        for (const phase of ["day", "night"]) {
          window.dispatchEvent(new CustomEvent("fixture-day-weather", { detail: { scene: "clear", phase } }));
          await wait(() => document.querySelector(".weather-room-phase-" + phase));
          const mutations = [];
          const recorder = new MutationObserver((changes) => mutations.push(...changes));
          for (const edge of edges) recorder.observe(edge, {
            attributes: true,
            attributeFilter: ["data-content-above", "data-content-below"],
          });
          for (let step = 0; step < 6; step++) {
            const page = selectors[(step + 1) % 2];
            document.querySelector("#room-life-tab-" + page).click();
            for (let frame = 0; frame < 4; frame++) {
              await next();
              if (!edges.every(hasBoth)) throw Error("Edge mask disappeared during page fade");
              for (const edge of edges) {
                if (!["::before", "::after"].every((side) =>
                  getComputedStyle(edge, side).backdropFilter.includes("blur")))
                  throw Error("Edge blur disappeared in " + phase);
              }
            }
          }
          recorder.disconnect();
          if (mutations.length) throw Error("Switching reconfigured the edge masks");
          if (lists.some((list, i) => Math.abs(list.scrollTop - positions[i]) > 1))
            throw Error("Page switch changed a list scroll position");
        }
        lists[0].scrollTop = 0;
        await wait(() => !edges[0].hasAttribute("data-content-above") &&
          edges[0].hasAttribute("data-content-below"));
      });
      console.log("Chat and Chronicle retain both edge blurs through rapid day/night switches and still respond to scrolling.");
      return;
    }
    if (process.argv.includes("--chronicle-workspace")) {
      await runInRoom(async () => {
        const tab = document.querySelector("#room-life-tab-chronicle");
        tab.dispatchEvent(new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
        await new Promise(requestAnimationFrame);
        const menu = document.querySelector(".room-content-default-menu:popover-open button");
        if (!menu?.textContent.includes("设为默认打开纪事")) throw Error("Default tab menu is missing");
        menu.click();
      });
      await view.loadFile(path.join(outDir, "room-life.html"), {
        query: { almanac: "1", dialogs: "1" },
      });
      for (const phase of ["day", "night"]) {
        await runInRoom(async (phase) => {
          const wait = async (check) => {
            for (let i = 0; i < 120; i++) {
              const result = check();
              if (result) return result;
              await new Promise((resolve) => setTimeout(resolve, 20));
            }
            throw Error("Chronicle workspace did not settle");
          };
          await wait(() => document.querySelector("#room-life-tab-chronicle[aria-selected=true]"));
          window.dispatchEvent(new window.CustomEvent("fixture-day-weather", { detail: { scene: "clear", phase } }));
          await wait(() => document.querySelector(".weather-room-phase-" + phase));
          const open = async (trigger, selector) => {
            document.querySelector(trigger).click();
            const dialog = await wait(() => document.querySelector(selector + ":modal"));
            if (getComputedStyle(dialog).colorScheme !== (phase === "night" ? "dark" : "light") ||
                !getComputedStyle(dialog, "::backdrop").backdropFilter.includes("blur"))
              throw Error(selector + " did not match the room palette and blur");
            return dialog;
          };
          const close = async (dialog) => {
            dialog.querySelector("[data-dialog-close]").click();
            await wait(() => !dialog.open);
          };
          const status = document.querySelector(".chronicle-source-status").getBoundingClientRect();
          const toolbar = document.querySelector(".room-chronicle-toolbar").getBoundingClientRect();
          if (status.height > 45 || toolbar.bottom > status.bottom)
            throw Error("Chronicle actions should fit in the status row");
          const replay = await open('[aria-label="保存刚才对话"]', ".voice-replay-dialog");
          await close(replay);
          document.querySelector(".room-date-calendar-trigger").click();
          const almanac = await wait(() => document.querySelector(".room-almanac:modal"));
          almanac.querySelector(".room-almanac-close").click();
          await wait(() => !almanac.open);
          const exported = await open('[aria-label="导出纪事"]', ".room-chronicle-export");
          if (phase === "day") {
            exported.querySelector("button[type=submit]").click();
            await wait(() => document.documentElement.dataset.fixtureChronicleExport?.includes("documents"));
            await wait(() => !exported.open);
          } else await close(exported);
          window.dispatchEvent(new Event("fixture-clear-toasts"));
          const history = await open(".chronicle-history-trigger", ".room-chronicle-history");
          const yesterday = await wait(() => history.querySelectorAll(".chronicle-history-days button")[1]);
          const dates = [...history.querySelectorAll(".chronicle-history-days time")].map(node => node.dateTime);
          if (dates.length !== 2 || dates[0] <= dates[1] || history.getBoundingClientRect().width < 800)
            throw Error("History should show newest days first in a wider dialog");
          yesterday.click();
          await wait(() => history.querySelector(".chronicle-history-timeline")?.textContent.includes("昨天进图"));
          await wait(() => Number(getComputedStyle(history).opacity) >= 0.99);
        }, phase);
        await capture("chronicle-history-" + phase);
        await runInRoom(async () => {
          document.querySelector(".chronicle-history-back").click();
          for (let i = 0; i < 60 && !document.querySelector(".chronicle-history-days"); i++)
            await new Promise((resolve) => setTimeout(resolve, 20));
          if (document.querySelectorAll(".chronicle-history-days button").length !== 2)
            throw Error("History did not return to its day list");
          document.querySelector('[aria-label="关闭历史纪事"]').click();
          for (let i = 0; i < 60 && document.querySelector(".room-chronicle-history:modal"); i++)
            await new Promise((resolve) => setTimeout(resolve, 20));
        });
      }
      console.log("Chronicle default persists after reload; history, export and replay use day/night blur.");
      return;
    }
    if (process.argv.includes("--shared-dialogs")) {
      for (const phase of ["day", "night"]) {
        await view.webContents.executeJavaScript(`(async () => {
          const phase = ${JSON.stringify(phase)};
          const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
          const wait = async (condition, label) => {
            for (let frame = 0; frame < 180; frame++) {
              if (condition()) return;
              await tick();
            }
            throw Error(phase + ': ' + label);
          };
          await wait(() => document.querySelector('.room-mood-options select[name=phase]'), 'room controls');
          const mood = document.querySelector('.room-mood-options select[name=phase]');
          mood.value = phase;
          mood.dispatchEvent(new Event('change', { bubbles: true }));
          await wait(() => document.querySelector('.weather-room-phase-' + phase), 'room lighting');
          for (const [trigger, selector, content] of [
            ['#fixture-open-music', '.application-audio-dialog', '.application-audio-source'],
            ['#fixture-open-screen', '.screen-source-picker-confirm', '.screen-source-picker-item'],
            ['#fixture-open-recording', '[role=alertdialog]', ''],
            ['#fixture-open-room', '.room-switch-dialog', '.private-room-featured'],
            ['.room-date-calendar-trigger', '.room-almanac', ''],
            ['.chat-image-thumbnail-button', '.chat-image-dialog[data-preview-kind="image"]', ''],
            ['.chat-message-avatar[aria-haspopup="dialog"]', '.chat-image-dialog[data-preview-kind="avatar"]', ''],
            ['.account-settings-avatar', '.account-profile-dialog', ''],
          ]) {
            if (selector === '.account-profile-dialog') {
              window.dispatchEvent(new Event('fixture-account-settings'));
              await wait(() => document.querySelector(trigger), 'account avatar');
            }
            const opener = document.querySelector(trigger);
            const modal = () => document.querySelector(selector + ':modal');
            const backdrop = () => getComputedStyle(modal(), '::backdrop');
            const opacity = () => Number(backdrop().opacity);
            const gallery = selector.endsWith('[data-preview-kind="image"]');
            let finishDecode;
            const nativeDecode = HTMLImageElement.prototype.decode;
            if (gallery) {
              HTMLImageElement.prototype.decode = function() {
                if (!finishDecode && this.closest('.chat-image-preview-surface')) {
                  return new Promise((resolve, reject) => {
                    finishDecode = () => nativeDecode.call(this).then(resolve, reject);
                  });
                }
                return nativeDecode.call(this);
              };
            }
            opener.focus();
            opener.click();
            await wait(modal, 'native dialog ' + selector);
            if (!backdrop().backdropFilter.includes('blur(8px)') ||
                backdrop().backgroundColor !== (phase === 'night' ? 'rgba(8, 15, 30, 0.45)' : 'rgba(26, 44, 70, 0.26)'))
              throw Error(phase + ': incorrect shared scrim ' + selector + ' ' + backdrop().backgroundColor + ' ' + backdrop().backdropFilter);
            if (selector !== '.room-almanac' &&
                (getComputedStyle(modal()).colorScheme !== (phase === 'night' ? 'dark' : 'light') ||
                 (selector !== '.application-audio-dialog' &&
                  getComputedStyle(modal()).backgroundColor !== (selector.startsWith('.chat-image-dialog')
                    ? 'rgba(0, 0, 0, 0)'
                    : phase === 'night' ? 'rgb(36, 50, 73)' : 'rgb(247, 250, 255)'))))
              throw Error(phase + ': incorrect panel theme ' + selector);
            if (content && (!modal().querySelector('.app-dialog-pending') || modal().querySelector(content)))
              throw Error(phase + ': partial content leaked before ready ' + selector);
            const initial = modal().getBoundingClientRect();
            const filter = getComputedStyle(modal()).backdropFilter;
            await wait(() => opacity() > 0 && opacity() < 1, 'missing scrim entrance ' + selector);
            await wait(() => opacity() === 1 && (!content || modal().querySelector(content)), 'ready content ' + selector);
            if (selector.startsWith('.chat-image-dialog')) {
              const image = () => modal().querySelector('img');
              const shell = getComputedStyle(modal());
              const imageStage = getComputedStyle(modal().querySelector('.chat-image-preview-surface'));
              if (shell.borderTopWidth !== '0px' || shell.boxShadow !== 'none' ||
                  modal().querySelector('header') || imageStage.backgroundColor !== 'rgba(0, 0, 0, 0)')
                throw Error('image preview should be frameless');
              if (gallery) {
                await wait(() => finishDecode, 'deferred image decode');
                HTMLImageElement.prototype.decode = nativeDecode;
                if (!modal().querySelector('.app-dialog-pending') || Number(getComputedStyle(image()).opacity) !== 0)
                  throw Error('image or loading state flashed before decode');
                finishDecode();
              }
              await wait(() => image()?.naturalWidth && Number(getComputedStyle(image()).opacity) === 1, 'image preview decode');
              if (getComputedStyle(image()).transform !== 'none')
                throw Error('decoded preview should fade at its final size');
              const reachable = (selector) => {
                const button = modal().querySelector(selector);
                const box = button.getBoundingClientRect();
                return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
              };
              if (!reachable('[data-dialog-close]')) throw Error('floating close is inaccessible');
              if (gallery) {
                if (!reachable('.chat-image-preview-nav.is-previous') || !reachable('.chat-image-preview-nav.is-next'))
                  throw Error('floating navigation is inaccessible');
                const ready = modal().getBoundingClientRect();
                if (ready.width !== initial.width || ready.height !== initial.height)
                  throw Error('image loading moved the preview card');
                const arrows = () => [...modal().querySelectorAll('.chat-image-preview-nav')].map(button => {
                  const rect = button.getBoundingClientRect();
                  return [rect.x + rect.width / 2, rect.y + rect.height / 2];
                });
                const rails = arrows();
                const assertFixedArrows = () => {
                  if (arrows().some((point, index) => point.some((value, axis) => Math.abs(value - rails[index][axis]) > 0.5)))
                    throw Error('the arrows moved between image sizes');
                };
                const clickNext = () => {
                  const target = document.elementFromPoint(...rails[1])?.closest('.chat-image-preview-nav.is-next');
                  if (!target) throw Error('next arrow moved away from the mouse');
                  target.click();
                };
                const scroll = (target, deltaY, deltaMode = 0) => {
                  const event = new WheelEvent('wheel', { deltaY, deltaMode, bubbles: true, cancelable: true });
                  target.dispatchEvent(event);
                  if (!event.defaultPrevented) throw Error('scroll escaped the image viewer');
                };
                const first = image().src;
                clickNext();
                await wait(() => image().src !== first && Number(getComputedStyle(image()).opacity) === 1, 'next image');
                const portrait = image().getBoundingClientRect();
                if (Math.abs(portrait.width / portrait.height - 0.5) > 0.01)
                  throw Error('portrait should keep its original aspect ratio');
                const second = image().src;
                assertFixedArrows();
                clickNext();
                await wait(() => modal().querySelector('[role=alert]')?.textContent.includes('图片无法打开'), 'broken image fallback');
                assertFixedArrows();
                scroll(document.elementFromPoint(3, 3), -1, WheelEvent.DOM_DELTA_LINE);
                await wait(() => image().src === second, 'scroll up should select the previous image');
                scroll(image(), 20);
                if (image().src !== second) throw Error('a small trackpad delta advanced the gallery early');
                scroll(image(), 25);
                await wait(() => modal().querySelector('[role=alert]'), 'scroll down should select the next image');
                clickNext();
                await wait(() => image().src === first, 'arrows should wrap through the chat pictures');
                assertFixedArrows();
              }
            }
            if (selector === '.application-audio-dialog') {
              const ready = modal().getBoundingClientRect();
              if (['x', 'y', 'width', 'height'].some(key => Math.abs(ready[key] - initial[key]) > .5) ||
                  getComputedStyle(modal()).backdropFilter !== filter)
                throw Error(phase + ': opening music shifted the glass or card geometry');
            }
            if (modal().querySelector('.app-dialog-pending') && content)
              throw Error(phase + ': pending status did not clear ' + selector);
            if (selector === '.screen-source-picker-confirm') {
              const old = modal();
              old.dispatchEvent(new Event('cancel', { cancelable: true }));
              await wait(() => modal()?.dataset.closing, 'screen picker should remain modal on exit');
              if (!old.querySelector(content)) throw Error('screen picker flashed back to empty on exit');
            } else if (gallery) {
              const target = document.elementFromPoint(3, 3);
              if (target !== modal())
                throw Error('the area outside the image is covered by ' + target?.className);
              target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 3, clientY: 3 }));
              target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 3, clientY: 3 }));
            } else {
              modal().dispatchEvent(new Event('cancel', { cancelable: true }));
            }
            const exitFrames = [];
            const exitStarted = performance.now();
            await wait(() => {
              const current = modal();
              const alpha = current && opacity();
              if (exitFrames.length < 10)
                exitFrames.push([Math.round(performance.now() - exitStarted), alpha,
                  Boolean(current?.dataset.closing), current?.getAnimations({subtree: true}).filter(a => a.transitionProperty === 'opacity').map(a => [a.effect.pseudoElement, a.currentTime]),
                ]);
              return alpha > 0 && alpha < 1;
            }, { toString: () => 'missing scrim exit ' + selector + ' ' + JSON.stringify(exitFrames) });
            await wait(() => !modal(), 'dialog should finish closing ' + selector);
            await wait(() => document.activeElement === opener, 'trigger focus not restored ' + selector);
            if (selector === '.account-profile-dialog') {
              window.dispatchEvent(new CustomEvent('fixture-account-settings', { detail: false }));
              await wait(() => !document.querySelector(trigger), 'account settings fixture did not close');
            }
          }
        })()`);
        if (capturePath) {
          for (const [opener, suffix] of [
            ["#fixture-open-screen", "dialogs"],
            [".chat-image-thumbnail-button", "image"],
            [".chat-message-avatar[aria-haspopup=dialog]", "avatar"],
          ]) {
            await runInRoom((selector) => document.querySelector(selector).click(), opener);
            if (suffix === "image") {
              await runInRoom(() => document.querySelector(".chat-image-preview-nav.is-next").click());
            }
            await delay(850);
            await capture(`${suffix}-${phase}`);
            await runInRoom(() => document.querySelector("dialog:modal").dispatchEvent(
              new Event("cancel", { cancelable: true }),
            ));
            await delay(350);
          }
        }
      }
      await view.webContents.executeJavaScript(`(async () => {
        const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
        const region = document.querySelector('#notification-cards').closest('.toast-region');
        const invite = [...document.querySelectorAll('.room-topbar button')]
          .find(button => button.textContent.trim() === '邀请');
        const left = region.getBoundingClientRect().left;
        const transform = getComputedStyle(region).transform;
        invite.click();
        let card;
        for (let frame = 0; frame < 25 && !card; frame++) {
          await tick();
          card = region.querySelector('.toast-stack-front');
        }
        if (!card?.textContent.includes('邀请链接已复制'))
          throw Error('invitation feedback did not appear');
        for (let frame = 0; frame < 20; frame++) {
          await tick();
          if (Math.abs(region.getBoundingClientRect().left - left) > .5 ||
              getComputedStyle(region).transform !== transform ||
              Math.abs(new DOMMatrix(getComputedStyle(card).transform).a - 1) > .001)
            throw Error('invitation feedback animated both its stack and card');
        }
      })()`);
      console.log("Room dialogs, chat pictures, and avatars share the day and night blur with native focus and matching transitions.");
      return;
    }
    if (process.argv.includes("--nameplates")) {
      await view.loadFile(path.join(outDir, "room-life.html"), { query: { nameplates: "1" } });
      for (const phase of ["day", "night"]) {
        const rect = await view.webContents.executeJavaScript(`(async () => {
          const phase = ${JSON.stringify(phase)};
          const room = document.querySelector('.team-island');
          const choice = document.querySelector('.room-mood-options select[name=phase]');
          choice.value = phase;
          choice.dispatchEvent(new Event('change', { bubbles: true }));
          const characters = () => [...room.querySelectorAll('.scene-character-motion')];
          for (let i = 0; i < 180; i++) {
            if (room.classList.contains('weather-room-phase-' + phase) &&
                characters().length === 5 && characters().every(actor => actor.dataset.motionPhase === 'idle' &&
                  actor.querySelector('.desk-animal-portrait')?.naturalWidth)) break;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          const assert = (ok, message) => { if (!ok) throw Error(phase + ': ' + message); };
          const label = id => room.querySelector('[data-toss-peer="' + id + '"] .room-character-label');
          const detail = el => el.querySelector('.room-character-state-text');
          const voice = el => el.querySelector('.room-character-speaking-indicator');
          const idle = label('local'), ranked = label('friend'), talkAndPlay = label('friend-two');
          assert(!detail(idle) && !voice(idle) && idle.textContent === 'Sober', 'idle shows more than the name');
          assert(detail(ranked).textContent === '英雄联盟 · 排位赛' && !voice(ranked), 'ranked game disappeared while muted');
          assert(detail(talkAndPlay).textContent === '三角洲行动' && voice(talkAndPlay), 'playing and speaking cannot coexist');
          assert(!detail(label('friend-three')) && voice(label('friend-three')), 'speaking only needs the waveform');
          const names = characters().map(actor => actor.querySelector('.room-character-label'));
          assert(names.every(el => {
            const style = getComputedStyle(el);
            return style.backgroundColor === 'rgba(0, 0, 0, 0)' && style.borderTopWidth === '0px' &&
              style.boxShadow === 'none' && !el.querySelector('.room-character-latency');
          }), 'a nameplate is boxed or contains latency');
          assert(getComputedStyle(idle).color === (phase === 'day' ? 'rgb(38, 62, 85)' : 'rgb(242, 248, 255)'), 'wrong contrast for room lighting');
          for (const text of [idle.querySelector('.room-character-nickname'), detail(ranked)]) {
            const shadow = getComputedStyle(text).textShadow;
            assert(phase === 'day' ? shadow === 'none' : shadow.includes('0px 0px 6px'),
              'name or status should only have a shadow in the night scene');
          }
          const long = label('friend-four');
          const longName = long.querySelector('.room-character-nickname');
          assert(longName.scrollWidth > longName.clientWidth && detail(long).scrollWidth > detail(long).clientWidth,
            'long names are not contained on one line');
          const preview = [idle, ranked, talkAndPlay];
          const left = Math.floor(Math.min(...preview.map(el => el.getBoundingClientRect().left)) - 60);
          const right = Math.ceil(Math.max(...preview.map(el => el.getBoundingClientRect().right)) + 60);
          const top = Math.floor(Math.min(...preview.map(el => el.getBoundingClientRect().top)) - 183);
          const bottom = Math.ceil(Math.max(...preview.map(el => el.getBoundingClientRect().bottom)) + 23);
          return { x: left, y: top, width: right - left, height: bottom - top };
        })()`);
        await delay(400);
        await capture(phase, rect);
      }
      console.log("Name, ranked game and speaking stay readable and unboxed in day and night.");
      return;
    }
    if (process.argv.includes("--expanded-avatars")) {
      for (const action of ["eating", "phone", "restroom"]) {
        await view.loadFile(path.join(outDir, "room-life.html"), { query: { expandedAvatars: action } });
        await view.webContents.executeJavaScript(`(async () => {
          const action = ${JSON.stringify(action)};
          const avatars = ["penguin", "otter", "owl"];
          const bowl = (id) => document.querySelector(
            '.workstation-activity-prop[data-prop="meal"][data-avatar="' + id + '"] img');
          const find = (id) => {
            const root = document.querySelector('.team-island .desk-animal[data-avatar-id="' + id + '"]')
              ?.closest('.scene-character-motion');
            if (!root || root.dataset.motionPhase !== "idle") return;
            if (action === "restroom") return root.querySelector('.room-character-restroom-avatar[data-ready]');
            return root.querySelector('.desk-animal-activity-pose[data-action="' + action + '"][data-ready] img');
          };
          const deadline = performance.now() + 6500;
          while (!avatars.every(id =>
            find(id)?.naturalWidth > 0 && (action !== "eating" || bowl(id)?.naturalWidth > 0))) {
            if (performance.now() > deadline)
              throw Error("missing " + action + " artwork " + avatars.map(id =>
                id + ":" + !!find(id) + "/" + !!bowl(id)).join(" "));
            await new Promise(resolve => setTimeout(resolve, 30));
          }
          for (const id of avatars) {
            const image = find(id);
            if (!image.currentSrc.includes(id)) throw Error("wrong sprite for " + id);
            if (action === "eating") {
              await bowl(id).decode();
            }
          }
          const utility = document.querySelector('.topbar-utility-actions');
          if (!utility?.textContent.includes("设置") || utility.textContent.includes("角色"))
            throw Error("the room still offers manual character selection");
        })()`);
        await delay(300);
        await capture("new-characters-" + action);
      }
      console.log("Three expanded characters render their own eating, phone and restroom assets in the room.");
      return;
    }
    if (process.argv.includes("--availability-switch")) {
      await view.loadFile(path.join(outDir, "room-life.html"), { query: { availabilitySwitch: "1" } });
      const result = await view.webContents.executeJavaScript(`(async () => {
        const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
        const find = selector => document.querySelector(selector);
        const actor = () => find('[data-toss-local]');
        const set = detail => window.dispatchEvent(new CustomEvent('fixture:availability', { detail }));
        const labels = { away: '暂时离开', phone: '通话中', eating: '吃饭中', restroom: '去厕所' };
        const status = () => Object.keys(labels).find(key =>
          actor()?.querySelector('.room-character-state[data-availability]')?.textContent.includes(labels[key]));
        const wait = async (check, failure) => {
          for (let i = 0; i < 200; i++) {
            if (check()) return;
            await delay(15);
          }
          throw Error(failure + ' (rendered ' + status() + ')');
        };
        await wait(() => actor()?.dataset.motionPhase === 'idle' &&
          actor().querySelector('.desk-animal-art.is-ready') && find('.scene-workstation.is-current'),
          'Member did not settle at their desk');
        const original = actor().getBoundingClientRect();
        const checkFrame = () => {
          const root = actor();
          const rect = root.getBoundingClientRect();
          if (Math.abs(rect.x - original.x) > .5 || Math.abs(rect.y - original.y) > .5 ||
              root.dataset.motionPhase !== 'idle')
            throw Error('Status changed the seat or restarted walking');
          const shown = status();
          const prop = find('.scene-workstation.is-current .workstation-activity-prop');
          const rest = root.querySelector('.room-character-restroom-stage[data-ready]');
          const desk = root.querySelector('.desk-animal-activity-pose[data-ready]');
          if ((shown === 'restroom') !== Boolean(rest && rest.checkVisibility()) ||
              (shown === 'phone' || shown === 'eating') !== Boolean(desk && desk.checkVisibility()) ||
              (shown === 'phone' || shown === 'eating') && desk.dataset.action !== shown ||
              prop?.dataset.prop !== (shown === 'restroom' ? 'tissue' : shown === 'eating' ? 'meal' : undefined))
            throw Error('Pose, desk prop, and bubble appeared on different frames: ' + shown);
          if ([rest, desk, prop].filter(Boolean).some(node =>
              [...node.querySelectorAll('img')].some(img => !img.complete || !img.naturalWidth)))
            throw Error('Undecoded art reached the screen: ' + shown);
          if (!rest && !desk && !root.querySelector('.desk-animal-portrait')?.checkVisibility({ opacityProperty: true }))
            throw Error('The seated pose disappeared');
        };
        let unblock;
        const heldDecode = new Promise(resolve => { unblock = resolve; });
        const originalDecode = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = function () {
          const decoded = originalDecode.call(this);
          return this.src.includes('restroom-toilet') ? Promise.all([decoded, heldDecode]).then(() => undefined) : decoded;
        };
        set({ status: 'eating' });
        await wait(() => status() === 'eating', 'Meal pose did not open');
        set({ status: 'restroom' });
        await delay(80);
        if (status() !== 'eating') throw Error('An unfinished pose replaced the meal');
        checkFrame();
        set({ status: 'away' });
        await wait(() => status() === 'away', 'Away did not supersede the blocked pose');
        unblock();
        await delay(100);
        if (status() !== 'away') throw Error('A late image restored an obsolete status');
        checkFrame();
        HTMLImageElement.prototype.decode = originalDecode;

        set({ call: true, status: 'available' });
        await wait(() => status() === 'phone', 'Phone pose did not open');
        set({ handoff: 'start', call: false });
        await delay(75);
        if (status() !== 'phone') throw Error('Native phone exit flashed an intermediate idle pose');
        checkFrame();
        set({ status: 'restroom', handoff: 'finish' });
        await wait(() => status() === 'restroom', 'The completed phone handoff did not show restroom');
        checkFrame();

        let frames = 0;
        for (let i = 0; i < 10; i++) {
          for (const next of ['away', 'restroom', 'eating', 'phone', 'restroom', 'away']) {
            set({ status: next === 'phone' ? 'available' : next, call: next === 'phone' });
            await new Promise(requestAnimationFrame);
            checkFrame();
            frames++;
            await new Promise(requestAnimationFrame);
            checkFrame();
            frames++;
          }
        }
        set({ status: 'restroom' });
        await wait(() => status() === 'restroom', 'Final restroom pose did not settle');
        set({ focused: false });
        await delay(60);
        set({ focused: true });
        await delay(60);
        if (actor().querySelector('.room-character-restroom-stage').getAnimations().length)
          throw Error('Returning to the room restarted the restroom motion');
        checkFrame();
        return { frames, stillSeated: true, latestWins: true, noPhoneHandoffFlash: true, focusStable: true };
      })()`);
      console.log(JSON.stringify(result));
      return;
    }
    if (process.argv.includes("--avatar-pose-sizes")) {
      const statuses = ["idle", "away", "phone", "eating", "restroom"];
      for (const width of [1360, 900]) {
        view.setContentSize(width, 800);
        const away = new Map();
        for (const [group, count] of [[0, 5], [1, 4]]) {
          for (const status of statuses) {
            await view.loadFile(path.join(outDir, "room-life.html"), {
              query: { avatarSizeGroup: String(group), pandaStatus: status },
            });
            const records = await view.webContents.executeJavaScript(`(async () => {
              const status = ${JSON.stringify(status)};
              const selectors = {
                restroom: '.room-character-restroom-avatar[data-ready]',
                eating: '.desk-animal-activity-pose[data-action="eating"][data-ready] img',
                phone: '.desk-animal-activity-pose[data-action="phone"][data-ready] img',
              };
              const selector = selectors[status] ?? '.desk-animal-art.is-ready .desk-animal-portrait';
              const active = () => [...document.querySelectorAll('.scene-character-motion.phase-idle')];
              for (let attempt = 0; attempt < 220; attempt++) {
                const actors = active();
                if (actors.length === ${count} && actors.every(actor => actor.querySelector(selector)?.naturalWidth)) break;
                await new Promise(resolve => setTimeout(resolve, 25));
              }
              if (active().length !== ${count}) throw Error('Room did not seat the whole test group');
              const canvas = document.createElement('canvas');
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
              const bubbles = [...document.querySelectorAll('.team-island .room-character-state[data-availability]')]
                .map(bubble => bubble.getBoundingClientRect());
              if (bubbles.some((bubble, index) => bubbles.slice(index + 1).some(other => overlaps(bubble, other))))
                throw Error('Overlapping seat status bubbles for ' + status + ' at ' + innerWidth);
              return active().map(actor => {
                const id = actor.querySelector('.desk-animal').dataset.avatarId;
                const image = actor.querySelector(selector);
                if (!image?.naturalWidth) throw Error('Missing ' + status + ' asset for ' + id);
                if (status === 'restroom' && (getComputedStyle(image).opacity !== '1' ||
                    getComputedStyle(actor.querySelector('.room-character-seated-layer')).visibility !== 'hidden'))
                  throw Error(id + ' restroom art did not replace the seated pose');
                actor.querySelector('.desk-animal-body-rig').style.animation = 'none';
                const desk = status === 'phone' || status === 'eating';
                const sizeRect = (desk ? image.parentElement : image).getBoundingClientRect();
                const frameWidth = image.naturalWidth / (desk ? 4 : 1);
                const frameHeight = image.naturalHeight / (desk ? 2 : 1);
                if (status === 'restroom') {
                  const renderedAspect = sizeRect.width / sizeRect.height;
                  if (Math.abs(renderedAspect - frameWidth / frameHeight) > 0.002)
                    throw Error(id + ' restroom pose is stretched horizontally or vertically');
                }
                const fittedWidth = sizeRect.width;
                const fittedHeight = sizeRect.height;
                const originX = sizeRect.left + (sizeRect.width - fittedWidth) / 2;
                const originY = sizeRect.bottom - fittedHeight;
                const badge = actor.querySelector('.room-character-deafened-badge')?.getBoundingClientRect();
                const bubble = actor.querySelector('.room-character-state[data-availability]')?.getBoundingClientRect();
                if (!badge?.width || (status !== 'idle' && !bubble?.width) || (bubble && overlaps(badge, bubble)))
                  throw Error(id + ' ' + status + ' badge missing or overlapping the status bubble');
                const floor = actor.closest('.team-island').getBoundingClientRect();
                if (badge.left < floor.left || badge.right > floor.right || badge.top < floor.top)
                  throw Error(id + ' ' + status + ' badge outside the room');
                canvas.width = frameWidth;
                canvas.height = frameHeight;
                const frames = Array.from({ length: desk ? 4 : 1 }, (_, frame) => {
                  ctx.clearRect(0, 0, frameWidth, frameHeight);
                  ctx.drawImage(image, frame * frameWidth, status === 'phone' ? frameHeight : 0,
                    frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
                  const { data } = ctx.getImageData(0, 0, frameWidth, frameHeight);
                  let l = frameWidth, r = 0, t = frameHeight, b = 0;
                  for (let y = 0; y < frameHeight; y++) {
                    for (let x = 0; x < frameWidth; x++) {
                      if (data[(y * frameWidth + x) * 4 + 3] < 125) continue;
                      l = Math.min(l, x); r = Math.max(r, x + 1);
                      t = Math.min(t, y); b = Math.max(b, y + 1);
                    }
                  }
                  const headWidths = [];
                  for (let y = Math.round(t + (b - t) * .21); y < t + (b - t) * .48; y++) {
                    let start = frameWidth, end = 0;
                    for (let x = l; x < r; x++) {
                      if (data[(y * frameWidth + x) * 4 + 3] < 125) continue;
                      start = Math.min(start, x);
                      end = Math.max(end, x + 1);
                    }
                    if (end > start) headWidths.push(end - start);
                  }
                  headWidths.sort((a, b) => a - b);
                  const headWidth = headWidths[Math.floor(headWidths.length / 2)] * fittedWidth / frameWidth;
                  const left = originX + l * fittedWidth / frameWidth;
                  const right = originX + r * fittedWidth / frameWidth;
                  const top = originY + t * fittedHeight / frameHeight;
                  const bottom = originY + b * fittedHeight / frameHeight;
                  if (overlaps(badge, { left, top, right, bottom }))
                    throw Error(id + ' ' + status + ' badge overlaps frame ' + frame);
                  return { width: right - left, height: bottom - top, headWidth };
                });
                return { id, frames };
              });
            })()`);
            for (const { id, frames } of records) {
              if (status === "idle") continue;
              if (status === "away") {
                away.set(id, frames[0]);
                continue;
              }
              const reference = away.get(id);
              for (const frame of frames) {
                const widthRatio = status === "restroom" ? frame.width / reference.width
                  : frame.headWidth / reference.headWidth;
                const widthMatches =
                  id === "duck" && status === "restroom"
                    ? widthRatio >= 0.7 && widthRatio <= 0.85
                    : Math.abs(widthRatio - 1) <= 0.09;
                if (Math.abs(frame.height / reference.height - 1) > 0.03 || !widthMatches)
                  throw Error(`${width}px ${id} ${status} drifts from away: ${JSON.stringify({ reference, frame })}`);
              }
            }
            if (capturePath) {
              await delay(120);
              await capture(`avatar-sizes-${width}-${group}-${status}`);
            }
          }
        }
        console.log(`${width}px: matched ${away.size} characters against their away pose, including all meal and phone frames.`);
      }
      return;
    }
    if (process.argv.includes("--panda-status-style")) {
      const measurements = [];
      for (const status of ["away", "phone", "eating", "restroom"]) {
        await view.loadFile(path.join(outDir, "room-life.html"), { query: { pandaStatus: status } });
        measurements.push(await view.webContents.executeJavaScript(`(async () => {
          const status = ${JSON.stringify(status)};
          const rest = status === "restroom";
          const desk = status === "eating" || status === "phone";
          const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
          const selector = '[data-toss-local] ' + (rest ? '.room-character-restroom-avatar[data-ready]'
            : desk ? '.desk-animal-activity-pose[data-ready] img' : '.desk-animal-art.is-ready .desk-animal-portrait');
          let image;
          for (let i = 0; i < 220; i++) {
            image = document.querySelector(selector);
            if (image?.naturalWidth && image.closest('.scene-character-motion').dataset.motionPhase === "idle") break;
            await delay(25);
          }
          if (!image?.naturalWidth) throw Error("Panda " + status + " image is missing");
          const character = image.closest('.scene-character-motion');
          const pose = character.querySelector('.room-character-sprite');
          const name = character.querySelector('.is-availability-name');
          for (const phase of ["night", "day"]) {
            const choice = document.querySelector('.room-mood-options select[name=phase]');
            choice.value = phase;
            choice.dispatchEvent(new Event("change", { bubbles: true }));
            const room = pose.closest(".team-island");
            for (let i = 0; i < 140 && !room.classList.contains("weather-room-phase-" + phase); i++)
              await delay(25);
            const lighting = Number(getComputedStyle(pose).getPropertyValue("--room-character-light"));
            if (!room.classList.contains("weather-room-phase-" + phase) ||
                ((phase === "night") !== (lighting === 0.88)))
              throw Error("Panda lighting did not follow " + phase + " (" + lighting + ", " + room.className + ")");
          }
          if (getComputedStyle(character.querySelector('.desk-animal-body-rig')).filter !== "none")
            throw Error("Audio status is still changing the character palette");
          if (desk) {
            image.style.animation = "none";
            image.style.transform = "translateX(-50%)";
          }
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth / (desk ? 4 : 1);
          canvas.height = image.naturalHeight / (desk ? 2 : 1);
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(image, desk ? 2 * canvas.width : 0, status === "phone" ? canvas.height : 0,
            canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
          const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let left = canvas.width, right = -1, top = canvas.height, bottom = -1;
          for (let y = 0; y < canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
              if (data[(y * canvas.width + x) * 4 + 3] < 125) continue;
              left = Math.min(left, x); right = Math.max(right, x);
              top = Math.min(top, y); bottom = Math.max(bottom, y);
            }
          }
          const rect = image.getBoundingClientRect();
          const visibleHeight = (rect.height / (desk ? 2 : 1)) * (bottom - top + 1) / canvas.height;
          const visibleWidth = rest
            ? (rect.height / canvas.height) * (right - left + 1) * new DOMMatrix(getComputedStyle(image).transform).a
            : (rect.width / (desk ? 4 : 1)) * (right - left + 1) / canvas.width;
          const gap = name.getBoundingClientRect().top - pose.getBoundingClientRect().bottom;
          if (gap < 5 || getComputedStyle(name).boxShadow !== "none") throw Error("Name is too close or boxed");
          return { status, visibleWidth, visibleHeight, gap };
        })()`));
        await delay(450);
        await capture("panda-" + status);
      }
      const resting = measurements[0], restroom = measurements[3];
      if (Math.abs(restroom.visibleHeight / resting.visibleHeight - 1) > 0.08 ||
          Math.abs(restroom.visibleWidth / resting.visibleWidth - 1) > 0.1)
        throw Error(`Panda changes size between states: ${JSON.stringify(measurements)}`);
      console.log(JSON.stringify(measurements));
      return;
    }
    if (process.argv.includes("--seated-restroom")) {
      for (const width of [1360, 900]) {
        if (width !== 1360) {
          view.setContentSize(width, 800);
          await view.loadFile(path.join(outDir, "room-life.html"), {
            query: { restroom: restroomFixture },
          });
        }
        const seatCrop = await view.webContents.executeJavaScript(`(async () => {
          const duck = ${restroomFixture === "duck"};
          if (duck) {
            const phase = ${JSON.stringify(width === 1360 ? "night" : "day")};
            window.dispatchEvent(new CustomEvent("fixture-day-weather", { detail: { scene: "clear", phase } }));
          }
          let avatar, seat;
          for (let i = 0; i < 120; i++) {
            avatar = document.querySelector('[data-toss-local] .room-character-restroom-avatar[data-ready]');
            seat = document.querySelector('.scene-workstation.is-current');
            if (avatar && seat?.querySelector('[data-prop="tissue"]')) break;
            await new Promise(resolve => setTimeout(resolve, 25));
          }
          const rect = node => node.getBoundingClientRect();
          const x = bounds => (bounds.left + bounds.right) / 2;
          const tissue = seat?.querySelector('[data-prop="tissue"]');
          if (!avatar || !tissue) throw Error("the room has no seated restroom art");
          const toilet = avatar.parentElement.querySelector(".room-character-restroom-prop");
          const actor = avatar.closest(".scene-character-motion");
          const label = actor.querySelector(".is-availability-name");
          const bubble = actor.querySelector(".room-character-state[data-availability]");
          if (duck && avatar.parentElement.dataset.avatar !== "duck")
            throw Error("The duck restroom pose did not load");
          await toilet.decode();
          const image = tissue.querySelector("img");
          await image.decode();
          const visibleBase = rect(image).top + rect(image).height * 114 / 126;
          if (Math.abs(x(rect(toilet)) - x(rect(seat))) > 1 ||
              Math.abs(x(rect(avatar)) - x(rect(seat))) > 1 ||
              Math.abs(visibleBase - rect(tissue).bottom) > 1.5 ||
              !bubble?.textContent.includes("去厕所") || label?.querySelector(".room-character-nickname")?.textContent !== "我" ||
              getComputedStyle(label).backgroundColor !== "rgba(0, 0, 0, 0)" ||
              getComputedStyle(label).boxShadow !== "none")
            throw Error("misaligned restroom, tissue, or labels at " + innerWidth + ": " + JSON.stringify({
              toilet: x(rect(toilet)), avatar: x(rect(avatar)), seat: x(rect(seat)),
              visibleBase, tissueBottom: rect(tissue).bottom, bubble: bubble?.textContent, name: label?.textContent,
              nameBg: getComputedStyle(label).backgroundColor, nameShadow: getComputedStyle(label).boxShadow
            }));
          if (duck) {
            const monitor = rect(seat);
            return {
              x: Math.max(0, Math.round(x(monitor)) - 116),
              y: Math.max(0, Math.floor(monitor.top) - 22),
              width: 232,
              height: Math.ceil(rect(label).bottom - monitor.top) + 42,
            };
          }
        })()`);
        await delay(320);
        await capture("seated-restroom-" + width, seatCrop);
      }
      console.log("Restroom art, name, bubble, and tissue verified in wide and narrow rooms.");
      return;
    }
    const checkGameLibrary = async (expectScroll = false) => {
      await view.webContents.executeJavaScript(`(async () => {
        const waitFor = async (selector) => {
          for (let i = 0; i < 180; i++) {
            const element = document.querySelector(selector);
            if (element) return element;
            await new Promise((resolve) => setTimeout(resolve, 40));
          }
          throw Error(selector);
        };
        (await waitFor('[aria-label^="打开回忆柜"]')).click();
        const cabinet = await waitFor('.collection-modal-panel');
        if (cabinet.textContent.includes('最近的游戏')) throw Error('recent games are still shown inline');
        const initialSize = cabinet.getBoundingClientRect();
        [...cabinet.querySelectorAll('button')].find(button => button.textContent.includes('房间玩过的游戏')).click();
        const library = await waitFor('.collection-modal-panel.room-game-library');
        if (library !== cabinet || document.querySelectorAll('dialog:modal').length !== 1)
          throw Error('game library replaced the cabinet or animated another backdrop');
        await waitFor('.room-game-library-card time[datetime="2026-08-12"]');
        const cards = [...library.querySelectorAll('.room-game-library-card')];
        const readySize = library.getBoundingClientRect();
        if (Math.abs(initialSize.width - readySize.width) > .5 ||
            Math.abs(initialSize.height - readySize.height) > .5)
          throw Error('game library resized the cabinet when loaded');
        if (library.querySelector('input, select') || cards.length !== (${expectScroll} ? 27 : 3))
          throw Error('game library did not show all games without controls');
        if (cards.slice(0, 3).map(card => card.querySelector('strong').textContent).join('|') !== '英雄联盟|CS2|泰拉瑞亚')
          throw Error('game library did not sort by the most recent play date');
        await Promise.all(cards.slice(0, 3).map(card => card.querySelector('img').decode()));
        if (${expectScroll}) {
          const content = library.querySelector('.room-game-library-content');
          content.scrollTop = content.scrollHeight;
          if (!content.scrollTop || cards.at(-1).getBoundingClientRect().bottom > content.getBoundingClientRect().bottom)
            throw Error('the last game is not reachable by scrolling');
        }
      })()`);
      if (!expectScroll) await capture("game-library");
      await view.webContents.executeJavaScript(`(async () => {
        const library = document.querySelector('.collection-modal-panel.room-game-library');
        library.querySelector('button.room-game-library-back').click();
        let report;
        for (let i = 0; i < 100 && !(report = document.querySelector('[aria-label="最近回顾"] button')); i++)
          await new Promise(resolve => setTimeout(resolve, 30));
        report.click();
        let title;
        for (let i = 0; i < 100 && !(title = document.querySelector('#collection-report-title')); i++)
          await new Promise(resolve => setTimeout(resolve, 30));
        if (title.textContent !== '房间回顾') throw Error('incorrect report');
        if (title.closest('dialog') !== library || document.querySelectorAll('dialog:modal').length !== 1)
          throw Error('room recap created a second backdrop');
      })()`);
    };
    if (process.argv.includes("--game-library")) {
      await checkGameLibrary();
      view.setContentSize(1100, 480);
      await view.loadFile(path.join(outDir, "room-life.html"), { query: { longGameLibrary: "1" } });
      await checkGameLibrary(true);
      console.log("Game history orders all games by date, scrolls to the last card, and returns to the recap.");
      return;
    }
    if (process.argv.includes("--recap-stability")) {
      await runInRoom(async () => {
        for (let i = 0; i < 180; i++) {
          const recap = document.querySelector(".daily-report-dialog:modal");
          if (recap && Number(getComputedStyle(recap, "::backdrop").opacity) === 1) return;
          await new Promise(requestAnimationFrame);
        }
        throw Error("Room arrival recap did not open");
      });
      await capture("empty-recap");
      await runInRoom(async () => {
        const next = () => new Promise(requestAnimationFrame);
        const wait = async (check) => {
          for (let i = 0; i < 180; i++) {
            const value = check();
            if (value) return value;
            await next();
          }
          throw Error("Room arrival recap did not settle");
        };
        const recap = await wait(() => document.querySelector(".daily-report-dialog:modal"));
        const scrim = () => Number(getComputedStyle(recap, "::backdrop").opacity);
        await wait(() => scrim() === 1);
        const size = recap.getBoundingClientRect();
        const body = recap.querySelector(".daily-report-body");
        const card = body.querySelector(".daily-report-empty");
        if (card?.querySelector("p")?.textContent !== "这页没收录花絮，下次开黑再续上。" ||
            !card.textContent.includes("2 人来过") || size.height >= 300 ||
            body.scrollHeight > body.clientHeight)
          throw Error("An empty recap should fit its message and recorded activity in a compact dialog");
        const dayFill = getComputedStyle(card).backgroundColor;
        window.dispatchEvent(new CustomEvent("fixture-day-weather", { detail: { scene: "clear", phase: "night" } }));
        await wait(() => getComputedStyle(recap).colorScheme === "dark");
        if (getComputedStyle(card).backgroundColor === dayFill)
          throw Error("The empty recap card did not follow the room palette");
        window.dispatchEvent(new Event("fixture-refresh-room-recap"));
        await wait(() => recap.textContent.includes("大家先调好语音"));
        if (!recap.matches(":modal") || scrim() !== 1 ||
            recap.getBoundingClientRect().height !== size.height ||
            recap.getBoundingClientRect().width !== size.width)
          throw Error("The arrival recap was removed or resized while its content arrived");
        window.dispatchEvent(new Event("fixture-room-ready"));
        recap.querySelector("[data-dialog-close]").click();
        await wait(() => !recap.open);
        window.dispatchEvent(new Event("fixture-refresh-room-recap"));
        window.dispatchEvent(new Event("fixture-room-ready"));
        for (let i = 0; i < 35; i++) {
          await next();
          if (document.querySelector(".daily-report-dialog:modal"))
            throw Error("The same room entry opened the recap twice");
        }
      });
      console.log("Arrival recap keeps the same card and backdrop across connection and data updates.");
      return;
    }
    if (process.argv.includes("--match-report")) {
      await view.webContents.executeJavaScript(`(async () => {
        const waitFor = async (selector) => {
          for (let i = 0; i < 100; i++) {
            const element = document.querySelector(selector);
            if (element) return element;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error(selector);
        };
        (await waitFor('[aria-label^="打开回忆柜"]')).click();
        (await waitFor('[aria-label="最近回顾"] button')).click();
        const recap = (await waitFor('#collection-report-title')).closest('dialog');
        if (!recap.textContent.includes('房间概况') || !recap.textContent.includes('大家先调好语音') ||
            recap.textContent.includes('对局记录') || recap.textContent.includes('20:11'))
          throw Error('the recap must stay focused on the overview');
        recap.querySelector('[data-dialog-close]').click();
        for (let i = 0; recap.open && i < 100; i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        (await waitFor('#room-life-tab-chronicle')).click();
        const divider = await waitFor('.chronicle-match-divider');
        const activeRows = [...divider.parentElement.children].map((row) => row.textContent);
        if (activeRows.length !== 5 || !activeRows[0].includes('等人进房') ||
            !activeRows[1].includes('我、朋友 一起开始了《英雄联盟》 · 单双排') ||
            !activeRows[2].includes('这局的阵容') || !activeRows[3].includes('我 赢下了这局') ||
            !activeRows[4].includes('商量下一局') || getComputedStyle(divider, '::after').height !== '1px' ||
            document.querySelector('[aria-label="停止提供我的录音"]'))
          throw Error('today’s notes should interleave the match start and personal outcome with thin separators');
        (await waitFor('.chronicle-history-trigger')).click();
        (await waitFor('.chronicle-history-days li:nth-child(2) button')).click();
        const timeline = await waitFor('.chronicle-history-timeline');
        const rows = [...timeline.querySelectorAll('li')];
        const matches = rows.filter(row => row.dataset.entryKind === 'match');
        if (!document.querySelector('.room-chronicle-history').textContent.includes('04:30'))
          throw Error('history shows the day boundary');
        const [one, two] = matches.map(item => item.textContent);
        if (!one.includes('20:11') || !one.includes('我、朋友 一起开始了《英雄联盟》'))
          throw Error('confirmed match should name who started playing and when');
        if (!two.includes('21:30') || !two.includes('检测到 朋友 正在玩') || /开始了/.test(two))
          throw Error('an individual observation should show no guess or fake start time');
        const timestamps = rows.map(row => Date.parse(row.querySelector('time').dateTime));
        if (rows[0] !== matches[0] || rows[1].dataset.entryKind !== 'note' ||
            timestamps.some((timestamp, i) => i > 0 && timestamp < timestamps[i - 1]) ||
            getComputedStyle(rows[1], '::before').width !== '1px')
          throw Error('matches and notes must share one chronological timeline');
      })()`);
      await delay(450);
      await capture("room-match-report");
      console.log("Room recap stays compact; historical Chronicle shows the cutoff and confirmed matches");
      return;
    }
    if (process.argv.includes("--personal-almanac")) {
      const run = (code) => view.webContents.executeJavaScript(`(async () => {
        const wait = async (test, message) => {
          for (let i = 0; i < 150; i++) {
            const result = test();
            if (result) return result;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error(message);
        };
        const textButton = (root, text) => [...root.querySelectorAll('button')].find(btn => btn.textContent.trim() === text);
        ${code}
      })()`);
      await run(`
        const trigger = await wait(() => document.querySelector('.room-date-calendar-trigger'), 'missing calendar');
        window.dispatchEvent(new Event('fixture-sign-offline'));
        trigger.click();
        const calendar = await wait(() => document.querySelector('.room-almanac:modal'), 'missing almanac');
        await wait(() => calendar.querySelector('.personal-almanac-ticket-meta')?.textContent.includes('太阳'),
          'shared sky should be readable when the account service is offline');
        window.dispatchEvent(new Event('fixture-sign-online'));
        (await wait(() => textButton(calendar,'重试个人运势'), 'account retry is missing')).click();
        await wait(() => textButton(calendar,'先抽一签'), 'account could not recover');
        (await wait(() => textButton(calendar,'填写生日'), 'old account did not receive the intro')).click();
        await wait(() => document.querySelector('.personal-almanac-dialog [aria-label="出生月份"]'), 'missing birth fields');
        const intro = document.querySelector('.personal-almanac-dialog');
        if (intro.querySelectorAll('select').length !== 2)
          throw Error('the birthday form should only offer month and day selects');
        for (const [label, value] of [['出生月份', '06'], ['出生日期', '24']]) {
          const select = intro.querySelector('[aria-label="' + label + '"]');
          select.value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        await wait(() => intro.querySelector('output strong')?.textContent === '巨蟹座', 'month and day should determine the sign before a year is entered');
        const year = intro.querySelector('input[type="number"]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(year, '2000');
        year.dispatchEvent(new Event('input', { bubbles: true }));
        textButton(intro, '保存并抽签').click();
        const ticket = await wait(() => {
          const item = calendar.querySelector('.personal-almanac-ticket');
          return item?.textContent.includes('巨蟹座 · 今日运势') && item;
        }, 'personal reading not loaded');
        if (!ticket.textContent.includes('幸运数字 2') ||
            !ticket.textContent.includes('巨蟹座 · 今日运势') ||
            !ticket.textContent.includes('本命数字 5') ||
            !ticket.textContent.includes('月亮') || ticket.textContent.includes('当报点'))
          throw Error('the personal card must replace the stored legacy line with a zodiac reading');
        if (ticket.querySelector('[aria-label="复制签文"]')) throw Error('copy button is still next to Edit birthday');
        await wait(() => !intro.open, 'birthday intro did not finish closing');
        textButton(ticket, '编辑生日').click();
        const edit = await wait(() => document.querySelector('.personal-almanac-dialog:modal h2')?.textContent === '星座与生日' && document.querySelector('.personal-almanac-dialog:modal'), 'birthday editor did not reopen');
        const luminance = (color) => {
          const values = color.match(/[0-9.]+/g).slice(0, 3).map(x => Number(x) / 255);
          return values.reduce((sum, x, i) => sum + [0.2126, 0.7152, 0.0722][i] *
            (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), 0);
        };
        const readable = (foreground, background) => {
          const colors = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
          return (colors[0] + 0.05) / (colors[1] + 0.05) >= 4.5;
        };
        for (const [phase, scheme] of [['night', 'dark'], ['day', 'light']]) {
          window.dispatchEvent(new CustomEvent('fixture-day-weather', { detail: { scene: 'clear', phase } }));
          await wait(() => getComputedStyle(edit).colorScheme === scheme, 'birthday form did not follow room ' + phase);
          const surface = getComputedStyle(edit).backgroundImage.match(/rgb\\([^)]+\\)/g);
          for (const text of edit.querySelectorAll('h2, :scope > p, .personal-almanac-birthday > span, .personal-almanac-fields label, output strong')) {
            if (!surface?.every(color => readable(getComputedStyle(text).color, color)))
              throw Error('birthday text is low contrast in ' + phase + ': ' + text.textContent);
          }
          for (const input of edit.querySelectorAll('select, input')) {
            const style = getComputedStyle(input);
            if (!readable(style.color, style.backgroundColor)) throw Error('birthday field is low contrast in ' + phase);
          }
          const saveStyle = getComputedStyle(textButton(edit, '保存资料'));
          if (!readable(saveStyle.color, saveStyle.backgroundColor)) throw Error('birthday save button is low contrast in ' + phase);
        }
        edit.querySelector('[data-dialog-close]').click();
        await wait(() => !edit.open, 'birthday editor did not close');
        await wait(() => calendar.querySelector('.room-almanac-hours li'), 'shared calendar missing');
      `);
      await delay(650);
      await capture("personal-sign");
      view.setSize(900, 510);
      await delay(120);
      await run(`
        const body = document.querySelector('.room-almanac-body');
        if (body.scrollHeight > body.clientHeight + 1)
          throw Error('the full personal reading should fit in a short window: ' + body.scrollHeight + '/' + body.clientHeight);
      `);
      view.setSize(1360, 800);
      await run(`
        const calendar = document.querySelector('.room-almanac');
        const trigger = document.querySelector('.room-date-calendar-trigger');
        const firstSign = calendar.querySelector('.personal-almanac-ticket p').textContent;
        calendar.querySelector('.room-almanac-close').click();
        await wait(() => !calendar.open && trigger.getAttribute('aria-expanded') === 'false', 'the almanac did not close');
        trigger.click();
        await wait(() => calendar.open && calendar.querySelector('.personal-almanac-ticket p')?.textContent === firstSign,
          'reopening today should show the same sign');
        calendar.querySelector('.room-almanac-close').click();
        await wait(() => !calendar.open, 'the reopened almanac did not close');
        document.querySelector('[aria-label="关闭提示"]')?.click();
        window.dispatchEvent(new Event('fixture-account-settings'));
        const overview = await wait(() => document.querySelector('.account-personal-details'), 'missing account overview');
        await wait(() => overview.textContent.includes('巨蟹座'), 'settings did not load the account profile');
        textButton(document.querySelector('.account-settings-profile'), '编辑资料').click();
        const settings = await wait(() => document.querySelector('.account-profile-dialog:modal'), 'missing edit dialog');
        await wait(() => settings.querySelector('output strong')?.textContent === '巨蟹座', 'settings did not show the derived sign');
        if (settings.querySelectorAll('select').length !== 2)
          throw Error('account settings offered a manual sign selector');
        if (/生日资料仅自己可见|填完整出生日期|清除星座/.test(settings.textContent))
          throw Error('removed account profile text is still visible');
        const avatarTrigger = settings.querySelector('.account-profile-avatar-row');
        if (avatarTrigger.getAttribute('aria-expanded') !== 'false' || settings.querySelector('[role="radiogroup"]'))
          throw Error('editing the profile should start with the avatar picker collapsed');
      `);
      await delay(120);
      await capture("account-avatar-collapsed");
      await run(`
        const settings = document.querySelector('.account-profile-dialog:modal');
        const savedAvatar = document.querySelector('.account-settings-avatar img').src;
        settings.querySelector('.account-profile-avatar-preview img').click();
        const target = await wait(() => settings.querySelector('[role="radio"][aria-checked="false"]'), 'avatar options did not open');
        if (!target.closest('[aria-label="内置头像"]') || settings.querySelector('input[type="file"]'))
          throw Error('the avatar picker should offer built-in selections only');
        const [first, second] = [...settings.querySelectorAll('[role="radio"] img')].map(img => img.getBoundingClientRect());
        if (first.right > second.left || first.width < 28)
          throw Error('avatar thumbnails should be distinct and comfortably sized');
        target.click();
        await wait(() => settings.querySelector('img[alt="待保存的头像"]')?.src === target.querySelector('img').src, 'avatar preview did not update');
        if (document.querySelector('.account-settings-avatar img').src !== savedAvatar)
          throw Error('an unsaved avatar changed the account overview');
      `);
      await delay(120);
      await capture("account-avatar-picker");
      await run(`
        const settings = document.querySelector('.account-profile-dialog:modal');
        const savedAvatar = document.querySelector('.account-settings-avatar img').src;
        const targetAvatar = settings.querySelector('img[alt="待保存的头像"]').src;
        textButton(settings, '保存头像').click();
        await wait(() => settings.querySelector('.account-profile-avatar-editor [role="alert"]')?.textContent.includes('头像未能保存'), 'avatar save failure missing inside the dialog');
        if (document.querySelector('.account-settings-avatar img').src !== savedAvatar)
          throw Error('a failed avatar save changed the account overview');
        textButton(settings, '保存头像').click();
        await wait(() => settings.querySelector('.account-profile-avatar-editor [role="status"]')?.textContent.includes('头像已同步'), 'avatar retry did not succeed');
        if (settings.querySelector('[role="radiogroup"]'))
          throw Error('saving the avatar should collapse the picker again');
        if (document.querySelector('.account-settings-avatar img').src !== targetAvatar)
          throw Error('the saved avatar is not visible in the account overview');
        if (!document.documentElement.dataset.fixtureSavedAvatar?.startsWith('ip-'))
          throw Error('the new preset was not passed to local settings');
        const overview = document.querySelector('.account-personal-details');
        const input = settings.querySelector('.account-nickname-form input');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '新昵称');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        textButton(settings, '保存昵称').click();
        await wait(() => document.querySelector('.account-profile-name h2')?.textContent === '新昵称', 'nickname did not update');
        for (const [label, value] of [['出生月份', '07'], ['出生日期', '25']]) {
          const select = settings.querySelector('[aria-label="' + label + '"]');
          select.value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        await wait(() => settings.querySelector('output strong')?.textContent === '狮子座', 'changing the date should update the sign preview immediately');
        textButton(settings, '保存资料').click();
        await wait(() => overview.textContent.includes('7 月 25 日') && overview.textContent.includes('狮子座'), 'birthday and derived sign did not appear in account overview');
        await wait(() => settings.textContent.includes('星座与生日已保存。'), 'birthday save confirmation missing');
        if (settings.querySelector('[aria-label="出生月份"]').value !== '07' ||
            settings.querySelector('[aria-label="出生日期"]').value !== '25')
          throw Error('editing did not retain the saved date');
      `);
      await delay(120);
      await capture("account-profile");
      await run(`
        const settings = document.querySelector('.account-profile-dialog:modal');
        settings.querySelector('[aria-label="关闭编辑资料"]').click();
        await wait(() => !settings.open, 'edit dialog did not close');
        const trigger = document.querySelector('.room-date-calendar-trigger');
        trigger.click();
        const calendar = await wait(() => document.querySelector('.room-almanac:modal'), 'the room calendar did not reopen after editing the birthday');
        await wait(() => calendar.querySelector('.personal-almanac-ticket h3')?.textContent === '狮子座 · 今日运势', 'the daily reading still used the old sign');
        calendar.querySelector('.room-almanac-close').click();
        await wait(() => !calendar.open && trigger.getAttribute('aria-expanded') === 'false', 'the almanac did not close');
      `);
      await delay(120);
      await capture("account-overview");
      await run(`
        document.querySelector('.account-settings-avatar').click();
        const settings = await wait(() => document.querySelector('.account-profile-dialog:modal'), 'edit dialog could not reopen');
        const current = await wait(() => settings.querySelector('[role="radio"][aria-checked="true"] img'), 'avatar shortcut did not open the picker with a saved selection');
        if (current.src !== document.querySelector('.account-settings-avatar img').src)
          throw Error('reopening the picker did not keep the saved avatar');
        settings.querySelector('[aria-label="收起头像选项"]').click();
        settings.querySelector('[aria-label="关闭编辑资料"]').click();
        await wait(() => !settings.open, 'edit dialog did not close');
        window.dispatchEvent(new Event('fixture-sign-registration'));
        const intro = await wait(() => document.querySelector('.personal-almanac-dialog:modal'), 'missing registration intro');
        (await wait(() => textButton(intro,'先抽一签'), 'registration intro cannot be skipped')).click();
        const sign = await wait(() => intro.querySelector('.personal-almanac-ticket'), 'skip did not reveal the sign');
        if (!sign.textContent.includes('幸运数字 7') || sign.querySelector('h3')?.textContent !== '今日星象')
          throw Error('the new account received data from the previous account');
      `);
      console.log("Personal ticket, avatar preview and retry, account settings and registration verified");
      return;
    }
    if (process.argv.includes("--almanac")) {
      if (capturePath) {
        await delay(700);
        await view.webContents.executeJavaScript(`(async () => {
          for (let i = 0; i < 120; i++) {
            const ring = document.querySelector('.room-date-calendar-halo');
            if (ring) {
              await Promise.allSettled([...document.querySelectorAll('.team-island img')].map(img => img.decode()));
              const animation = ring.getAnimations()[0];
              if (animation) {
                animation.pause();
                animation.currentTime = 1150;
              }
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              return;
            }
            await new Promise(resolve => setTimeout(resolve, 20));
          }
        })()`);
        await capture("calendar-glow");
      }
      await view.webContents.executeJavaScript(`(async () => {
        const waitFor = async (check, message) => {
          for (let i = 0; i < 120; i++) {
            if (check()) return;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error(message);
        };
        const trigger = document.querySelector('.room-date-calendar-trigger');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const leaves = document.querySelector('.scene-foreground-leaves');
        const sway = leaves?.getAnimations()[0];
        if (reduced ? Boolean(sway) : !sway || sway.effect.getTiming().duration > 8000 ||
            sway.effect.getKeyframes()[0].transform === sway.effect.getKeyframes().at(-1).transform)
          throw Error('foreground leaves should gently sway, except with reduced motion');
        const hint = '.room-date-calendar-halo';
        await waitFor(() => document.querySelector(hint), 'unopened almanac should have a daily hint');
        const ring = document.querySelector(hint);
        const edgeColors = [];
        for (const phase of ['day', 'night']) {
          window.dispatchEvent(new CustomEvent('fixture-day-weather', { detail: { scene: 'clear', phase } }));
          await waitFor(() => document.querySelector('.room-environment')?.dataset.light === phase,
            'could not check the calendar hint in ' + phase);
          const outline = reduced ? getComputedStyle(ring) : getComputedStyle(ring.parentElement, '::before');
          if (parseFloat(outline.borderTopWidth) < 2 || Number(outline.opacity) < 0.85 || outline.boxShadow === 'none')
            throw Error('the unread calendar needs a visible outline in ' + phase);
          edgeColors.push(outline.borderTopColor);
        }
        if (edgeColors[0] === edgeColors[1]) throw Error('the calendar accent should adapt to the room lighting');
        const ripple = ring.getAnimations()[0];
        if (reduced) {
          if (ripple || Number(getComputedStyle(ring).opacity) <= 0)
            throw Error('reduced motion should keep a static glow');
        } else {
          if (!ripple) throw Error('the calendar glow should animate');
          ripple.pause();
          const sample = (time) => {
            ripple.currentTime = time;
            const style = getComputedStyle(ring);
            return { opacity: Number(style.opacity), scale: new DOMMatrix(style.transform).a };
          };
          const start = sample(0);
          const pulse = sample(1100);
          const end = sample(3400);
          if (!(pulse.opacity >= 0.75 && pulse.scale > start.scale && end.scale > pulse.scale && end.opacity === 0))
            throw Error('the glow should softly expand and fade beyond the calendar');
        }
        if (getComputedStyle(ring).pointerEvents !== 'none') throw Error('the glow intercepts clicks');
        trigger.focus();
        trigger.click();
        await waitFor(() => document.querySelector('.room-almanac:modal'), 'the almanac did not open');
        if (document.querySelector(hint)) throw Error('the glimmer should stop when the almanac opens');
        const calendar = document.querySelector('.room-almanac:modal');
        if (calendar.querySelector('.room-almanac-game'))
          throw Error('room advice should keep the two rows without an extra game caption');
        const card = calendar.querySelector('.room-almanac-card');
        const slip = calendar.querySelector('.room-almanac-slip');
        const start = slip.getAnimations()[0]?.effect.getKeyframes()[0];
        if (!reduced) {
          const from = new DOMMatrix(start?.transform);
          const anchor = trigger.getBoundingClientRect();
          const box = calendar.getBoundingClientRect();
          if (from.a >= 1 || Math.abs(box.x + box.width / 2 + from.e - anchor.x - anchor.width / 2) > 2 ||
              Math.abs(box.y + box.height / 2 + from.f - anchor.y - anchor.height / 2) > 2)
            throw Error('the slip should scale out from the wall calendar center');
        } else if (start?.transform && start.transform !== 'none') {
          throw Error('reduced motion must not move the slip from the calendar');
        }
        const facing = () => {
          const transform = getComputedStyle(card).transform;
          return transform === 'none' ? 1 : new DOMMatrix(transform).m11;
        };
        if (!getComputedStyle(calendar, '::backdrop').backdropFilter.includes('blur'))
          throw Error('almanac should blur the room');
        if (!reduced) {
          await waitFor(() => facing() < -0.9, 'the sealed back should appear first');
          await waitFor(() => Math.abs(facing()) < 0.6, 'the card should turn before revealing its face');
        }
        await waitFor(() => facing() > 0.99, 'the card did not reveal its front');
        await calendar.querySelector('.room-almanac-back-art').decode();
        await calendar.querySelector('.room-almanac-front .room-almanac-paper-art').decode();
        await waitFor(() => calendar.textContent.includes('农历') &&
          calendar.textContent.includes('问队友能不能听清你说的话') &&
          calendar.textContent.includes('队友听半句还得猜半句') &&
          calendar.querySelector('.personal-almanac-ticket-meta')?.textContent.includes('月亮'),
          'did not render both sets of advice');
        const ticket = calendar.querySelector('.personal-almanac-ticket[data-first-reveal]');
        if (!ticket) throw Error('the first daily reading should reveal its paper corner');
        if ((getComputedStyle(ticket, '::after').animationName === 'almanac-paper-corner') === reduced)
          throw Error('the paper corner must follow the system motion preference');
        const labels = [...calendar.querySelectorAll('.room-almanac-rows dt')];
        if (labels.map((label) => label.textContent).join('') !== '宜忌' ||
            calendar.querySelectorAll('.room-almanac-traditional').length !== 2 ||
            calendar.querySelectorAll('.room-almanac-room-line').length !== 2 ||
            getComputedStyle(labels[0]).color !== getComputedStyle(labels[1]).color)
          throw Error('both sets of advice should share one pair of ink-colored labels');
        const times = [...calendar.querySelectorAll('.room-almanac-hours li')];
        if (!times.length ||
            !times.every((time) => /^[0-9]{2}:[0-9]{2}–[0-9]{2}:[0-9]{2}$/.test(time.textContent)) ||
            !calendar.querySelector('.room-almanac-zodiac')?.textContent.startsWith('生肖相冲') ||
            !calendar.querySelector('.room-almanac-day-luck strong')?.textContent ||
            !calendar.querySelector('.room-almanac-color strong')?.textContent.trim() ||
            !calendar.querySelector('.personal-almanac-ticket p')?.textContent.trim())
          throw Error('the front should show the lucky color, times, zodiac, and sky reading together');
        if (calendar.querySelectorAll('button').length !== 1 || calendar.querySelector('details') ||
            /六尾|民俗资料|的房间纪事/.test(calendar.textContent))
          throw Error('the card should only have a close button and omit source and page controls');
        const body = calendar.querySelector('.room-almanac-body');
        if (body.scrollHeight > body.clientHeight + 1)
          throw Error('the whole card should fit at normal size');
      })()`);
      await delay(160);
      await capture("almanac");
      await view.webContents.executeJavaScript(`(async () => {
        const calendar = document.querySelector('.room-almanac:modal');
        const trigger = document.querySelector('.room-date-calendar-trigger');
        const slip = calendar.querySelector('.room-almanac-slip');
        calendar.querySelector('.room-almanac-close').click();
        const end = slip.getAnimations()[0]?.effect.getKeyframes().at(-1);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const to = new DOMMatrix(end?.transform);
          const anchor = trigger.getBoundingClientRect();
          const box = calendar.getBoundingClientRect();
          if (to.a >= 1 || Math.abs(box.x + box.width / 2 + to.e - anchor.x - anchor.width / 2) > 2 ||
              Math.abs(box.y + box.height / 2 + to.f - anchor.y - anchor.height / 2) > 2 || end.opacity !== '0')
            throw Error('close should shrink and fade the slip back to the calendar');
        }
        for (let i = 0; (calendar.open || trigger.getAttribute('aria-expanded') === 'true') && i < 60; i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        if (calendar.open || document.activeElement !== trigger)
          throw Error('closing the almanac did not return focus to the calendar');
        trigger.click();
        for (let i = 0; !calendar.open && i < 60; i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        if (!calendar.open) throw Error('the calendar did not reopen for Escape');
        for (let i = 0; !calendar.querySelector('.personal-almanac-ticket-meta')?.textContent.includes('月亮') && i < 60; i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        if (calendar.querySelector('.personal-almanac-ticket[data-first-reveal]'))
          throw Error('the paper corner replayed on a same-day visit');
      })()`);
      await delay(240);
      view.webContents.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
      view.webContents.sendInputEvent({ type: "keyUp", keyCode: "Escape" });
      await delay(360);
      await view.webContents.executeJavaScript(`(async () => {
        const trigger = document.querySelector('.room-date-calendar-trigger');
        for (let i = 0; trigger.getAttribute('aria-expanded') !== 'false' && i < 60; i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        if (document.querySelector('.room-almanac[open]') || trigger.getAttribute('aria-expanded') !== 'false')
          throw Error('Escape did not clear the almanac dialog state');
        trigger.click();
        for (let i = 0; i < 60 && !document.querySelector('.room-almanac:modal'); i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        const calendar = document.querySelector('.room-almanac:modal');
        if (!calendar) throw Error('almanac was not open before the backdrop click: ' +
          document.querySelector('.room-date-calendar-trigger')?.getAttribute('aria-expanded'));
        const observer = new MutationObserver((records) => {
          if (records.some(({ oldValue }) => oldValue === null)) {
            document.documentElement.dataset.almanacBackdropExit = 'true';
            observer.disconnect();
          }
        });
        observer.observe(calendar, { attributes: true, attributeOldValue: true, attributeFilter: ['data-closing'] });
      })()`);
      await delay(260);
      view.webContents.sendInputEvent({ type: "mouseDown", x: 35, y: 205, button: "left", clickCount: 1 });
      view.webContents.sendInputEvent({ type: "mouseUp", x: 35, y: 205, button: "left", clickCount: 1 });
      await view.webContents.executeJavaScript(`(async () => {
        const calendar = document.querySelector('.room-almanac');
        for (let i = 0; i < 60 && calendar.open; i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        if (calendar.open) throw Error('clicking the blurred room did not dismiss the card');
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches &&
            document.documentElement.dataset.almanacBackdropExit !== 'true')
          throw Error('clicking the blurred room should start the same exit animation');
        if (document.activeElement !== document.querySelector('.room-date-calendar-trigger'))
          throw Error('closing through the backdrop did not return focus');
      })()`);
      view.setSize(900, 510);
      await delay(100);
      await view.webContents.executeJavaScript(`(async () => {
        document.querySelector('.room-date-calendar-trigger').click();
        await new Promise(resolve => setTimeout(resolve, 760));
        const calendar = document.querySelector('.room-almanac:modal');
        const body = calendar.querySelector('.room-almanac-body');
        const { top, bottom } = calendar.getBoundingClientRect();
        if (top < 0 || bottom > innerHeight || body.scrollHeight > body.clientHeight + 1)
          throw Error('the whole card should fit in a short window: ' + body.scrollHeight + '/' + body.clientHeight);
      })()`);
      await capture("short");
      await view.loadFile(path.join(outDir, "room-life.html"), { query: { almanac: "1" } });
      await view.webContents.executeJavaScript(`(async () => {
        for (let i = 0; i < 120 && !document.querySelector('.room-date-calendar-trigger'); i++)
          await new Promise(resolve => setTimeout(resolve, 20));
        if (!document.querySelector('.room-date-calendar-trigger'))
          throw Error('the calendar did not return after reloading');
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        if (document.querySelector('.room-date-calendar-halo'))
          throw Error('the daily hint should stay dismissed after reloading');
        const day = document.querySelector('.room-date-calendar time');
        const originalDate = day.dateTime;
        const nextMidnight = Date.parse(originalDate + 'T00:00:00+08:00') + 86_400_000;
        const NativeDate = Date;
        Date = new Proxy(NativeDate, {
          construct(target, args) { return new target(...(args.length ? args : [nextMidnight])); },
        });
        try {
          window.dispatchEvent(new Event('focus'));
          for (let i = 0; i < 120 && !document.querySelector('.room-date-calendar-halo'); i++)
            await new Promise(resolve => setTimeout(resolve, 20));
          if (day.dateTime === originalDate || !document.querySelector('.room-date-calendar-halo'))
            throw Error('the hint did not return after Beijing midnight');
        } finally {
          Date = NativeDate;
        }
      })()`);
      console.log("Daily calendar glow, persisted dismissal, Beijing midnight reset and almanac dialog verified in Electron");
      return;
    }
    if (process.argv.includes("--weather-preview")) {
      const run = (source) => view.webContents.executeJavaScript(`(async () => {${source}})()`);
      await run(`document.querySelector('.room-mood-trigger').click()`);
      await delay(450);
      await run(`
        const control = document.querySelector('.room-mood-custom');
        const bounds = control.getBoundingClientRect();
        if (bounds.width === 0 || bounds.bottom > innerHeight || bounds.left < 0 || bounds.right > innerWidth)
          throw Error('weather controls do not fit the room');
      `);
      await capture("weather-menu");
      await run(`
        const picker = document.querySelector('.room-mood-options');
        const weather = picker.querySelector('select[name=scene]');
        const phase = picker.querySelector('select[name=phase]').value;
        if (weather.value !== 'auto' || phase !== 'auto') throw Error('weather and time should start automatic');
        weather.value = 'heavy_rain';
        weather.dispatchEvent(new Event('change', { bubbles: true }));
        for (let i = 0; i < 150; i++) {
          if (document.querySelector('[data-room-mood="heavy_rain/' + phase + '"]') &&
              document.querySelector('.room-environment[data-weather="heavy_rain"]')) {
            if (!picker.matches(':popover-open') || picker.querySelector('button[aria-pressed=true]') ||
                localStorage.getItem('shanghao:room-mood') !== null ||
                !picker.querySelector('.room-mood-current').textContent.includes('大雨'))
              throw Error('manual weather did not replace the active preset and stay visible');
            return;
          }
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        throw Error('changing the weather dropdown alone did not update the room');
      `);
      const scenes = ["clear", "partly_cloudy", "overcast", "light_rain", "heavy_rain", "thunderstorm", "snow", "fog"];
      for (const phase of ["day", "night"]) {
        const images = new Set();
        for (const scene of scenes) {
          images.add(await run(`
            const picker = document.querySelector('.room-mood-options');
            if (!picker.matches(':popover-open')) picker.showPopover();
            const change = async (name, value) => {
              const select = picker.querySelector('select[name=' + name + ']');
              if (select.value === value) return;
              select.value = value;
              select.dispatchEvent(new Event('change', { bubbles: true }));
              await new Promise(requestAnimationFrame);
            };
            await change('scene', '${scene}');
            await change('phase', '${phase}');
            const ready = '.dynamic-weather-window.weather-scene-${scene}.weather-phase-${phase}';
            for (let i = 0; i < 150; i++) {
              const window = document.querySelector(ready);
              const image = window?.querySelector('.weather-landscape');
              if (image?.naturalWidth && !window.querySelector('[data-incoming]') &&
                  document.querySelector('[data-room-mood="${scene}/${phase}"]') &&
                  document.querySelector('.room-environment[data-weather="${scene}"]')) {
                if (!!window.querySelector('.weather-lightning') !== ${scene === "thunderstorm"})
                  throw Error('unexpected lightning in ${scene}');
                return image.currentSrc;
              }
              await new Promise(resolve => setTimeout(resolve, 20));
            }
            throw Error('weather selection did not reveal ${scene}/${phase}');
          `));
          if (scene.includes("rain") || scene === "thunderstorm") await capture(`${scene}-${phase}`);
        }
        if (images.size !== scenes.length) throw Error(`weather pictures repeat in ${phase}`);
      }
      await run(`
        const picker = document.querySelector('.room-mood-options');
        const waitForScene = async (scene, phase, effect) => {
          const selector = '.dynamic-weather-window.weather-scene-' + scene + '.weather-phase-' + phase;
          for (let i = 0; i < 150; i++) {
            const view = document.querySelector(selector);
            const layer = effect && view?.querySelector(effect);
            if (view && (!effect || (layer && getComputedStyle(layer).display !== 'none'))) return;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error('weather did not reach the festival window: ' + scene + '/' + phase);
        };
        const choose = async (label) => {
          if (!picker.matches(':popover-open')) picker.showPopover();
          const button = Array.from(picker.querySelectorAll('button')).find(item => item.textContent === label);
          button.click();
          await new Promise(requestAnimationFrame);
          if (button.getAttribute('aria-pressed') !== 'true') throw Error('preset did not become active');
        };
        await choose('雨夜开黑');
        if (picker.querySelector('select[name=scene]').value !== 'light_rain' ||
            picker.querySelector('select[name=phase]').value !== 'night')
          throw Error('dropdowns did not follow the preset');

        document.querySelector('.room-festival-preview-trigger').click();
        const panel = document.querySelector('.room-festival-preview:popover-open');
        const festival = panel.querySelector('select');
        festival.value = 'torch-festival';
        festival.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(requestAnimationFrame);
        panel.hidePopover();
        if (!document.querySelector('[data-festival-window="torch-festival"]') ||
            !picker.querySelector('.room-mood-current').textContent.includes('雨夜开黑'))
          throw Error('festival preview changed the selected weather');
        await waitForScene('light_rain', 'night', '.weather-rain-glass');
        await choose('晴天午后');
        await waitForScene('clear', 'day');
        if (!document.querySelector('[data-festival-window="torch-festival"][data-phase="day"]') ||
            !document.querySelector('.room-environment[data-sunlight="noon"]'))
          throw Error('weather controls must update the room while keeping the selected festival');

        window.dispatchEvent(new CustomEvent('fixture-day-weather', { detail: 'thunderstorm' }));
        await choose('跟随当地天气');
        if (!document.querySelector('[data-room-mood="auto"]') ||
            picker.querySelector('select[name=scene]').value !== 'auto')
          throw Error('cannot return to live weather');
        await waitForScene('thunderstorm', 'day', '.weather-lightning');
        for (const [scene, effect] of [['snow', '.weather-snow-layer'], ['fog', '.weather-fog-layer']]) {
          window.dispatchEvent(new CustomEvent('fixture-day-weather', { detail: scene }));
          await waitForScene(scene, 'day', effect);
        }
        panel.querySelector('.room-festival-preview-actions button').click();
        await new Promise(requestAnimationFrame);
        if (document.querySelector('.room-date-calendar[data-preview]') ||
            picker.querySelector('select[name=scene]').value !== 'auto')
          throw Error('returning to today must only reset the festival preview');
      `);
      await run(`
        const picker = document.querySelector('.room-mood-options');
        const panel = document.querySelector('.room-festival-preview');
        const frame = () => new Promise(requestAnimationFrame);
        const getMood = () => document.querySelector('[data-room-mood]').dataset.roomMood;
        const isFestivalPreview = () => !!document.querySelector('.room-date-calendar[data-preview]');
        const change = async (select, value) => {
          select.value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          await frame();
        };
        const phase = picker.querySelector('select[name=phase]');
        const scene = picker.querySelector('select[name=scene]');
        const liveWeather = (scene, phase) =>
          window.dispatchEvent(new CustomEvent('fixture-day-weather', { detail: { scene, phase } }));
        const expectScene = async (scene, phase) => {
          const selector = '.dynamic-weather-window.weather-scene-' + scene + '.weather-phase-' + phase;
          for (let i = 0; i < 150; i++) {
            if (document.querySelector(selector)) return;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error('expected ' + scene + ' / ' + phase + ', mood: ' + getMood());
        };

        // Advance only preview timers, leaving rendering and crossfades on the real clock.
        const nativeNow = Date.now;
        const nativeSetTimeout = window.setTimeout;
        const nativeClearTimeout = window.clearTimeout;
        const pending = new Map();
        let time = nativeNow();
        let nextId = -1;
        Date.now = () => time;
        window.setTimeout = (callback, ms, ...args) => {
          if (ms !== 120000) return nativeSetTimeout(callback, ms, ...args);
          const id = nextId--;
          pending.set(id, { callback, deadline: time + ms });
          return id;
        };
        window.clearTimeout = id => pending.delete(id) || nativeClearTimeout(id);
        const advance = async ms => {
          time += ms;
          for (const [id, entry] of pending) {
            if (entry.deadline <= time && pending.delete(id)) entry.callback();
          }
          await frame();
        };
        try {
          picker.showPopover();
          await change(phase, 'night');
          liveWeather('snow', 'day');
          await expectScene('snow', 'night');
          await change(scene, 'light_rain');
          await change(phase, 'auto');
          liveWeather('fog', 'dusk');
          await expectScene('light_rain', 'dusk');
          await change(scene, 'auto');
          await expectScene('fog', 'dusk');

          await change(scene, 'heavy_rain');
          await expectScene('heavy_rain', 'dusk');
          panel.showPopover();
          await change(panel.querySelector('select'), 'torch-festival');
          if (picker.matches(':popover-open') || !isFestivalPreview())
            throw Error('opening festival should close the weather panel and apply a preview');
          await advance(90_000);
          panel.querySelector('[aria-label="下一个节庆"]').click();
          await frame();
          await advance(30_000);
          if (getMood() !== 'auto' || !isFestivalPreview() || !panel.matches(':popover-open'))
            throw Error('weather should expire independently, while a recent festival choice stays');
          await expectScene('fog', 'dusk');
          await advance(90_000);
          if (isFestivalPreview() || panel.matches(':popover-open'))
            throw Error('festival expiry must return to today and close its panel');

          picker.showPopover();
          await change(phase, 'night');
          await advance(120_000);
          if (getMood() !== 'auto' || picker.matches(':popover-open'))
            throw Error('weather expiry must restore auto and close its panel');
          await expectScene('fog', 'dusk');

          picker.showPopover();
          await change(scene, 'snow');
          time += 120_000;
          window.dispatchEvent(new Event('focus'));
          await frame();
          if (getMood() !== 'auto' || picker.matches(':popover-open'))
            throw Error('overdue preview must clear on focus even before its timer fires');
        } finally {
          Date.now = nativeNow;
          window.setTimeout = nativeSetTimeout;
          window.clearTimeout = nativeClearTimeout;
        }
      `);
      console.log('Room weather and festival previews expire independently. Both Auto choices and all weather views verified.');
      return;
    }
    const festivalWidthsOnly = process.argv.includes("--festival-widths");
    if (process.argv.includes("--festival-audit") || festivalWidthsOnly) {
      const festivals = await runInRoom(async () => {
        const trigger = document.querySelector('.room-festival-preview-trigger');
        trigger.click();
        const panel = document.querySelector('.room-festival-preview:popover-open');
        return Array.from(panel.querySelector('select').options).flatMap(option => option.value ? [option.value] : []);
});
      if (festivals.length !== 35) throw Error('the preview must expose all 35 festivals');
      await delay(500);
      const calendarBounds = await runInRoom(async () => {
        const { x, y, width, height } = document.querySelector('.room-date-calendar').getBoundingClientRect();
        return [x, y, width, height];
});
      const profiles = { dawn: "morning", day: "day", dusk: "twilight", night: "night" };
      for (const festival of festivalWidthsOnly ? [] : festivals) {
        const backgrounds = [];
        for (const [phase, profile] of Object.entries(profiles)) {
          backgrounds.push(await runInRoom(async (festival, phase, profile, calendarBounds) => {
            const panel = document.querySelector('.room-festival-preview');
            const select = panel.querySelector('select');
            if (select.value !== festival) {
              select.value = festival;
              select.dispatchEvent(new Event('change', { bubbles: true }));
              await new Promise(requestAnimationFrame);
            }
            if (panel.matches(':popover-open')) panel.hidePopover();
            const change = async (name, value) => {
              const input = document.querySelector('.room-mood-options select[name=' + name + ']');
              if (input.value === value) return;
              input.value = value;
              input.dispatchEvent(new Event('change', { bubbles: true }));
              await new Promise(requestAnimationFrame);
            };
            await change('scene', 'clear');
            await change('phase', phase);
            const selector = `[data-festival-window="${CSS.escape(festival)}"][data-phase="${phase}"]`;
            const windowElement = document.querySelector('.dynamic-weather-window');
            for (let i = 0; i < 110 &&
                (!document.querySelector(selector) || windowElement.querySelector('[data-incoming]')); i++)
              await new Promise(resolve => setTimeout(resolve, 25));
            if (!document.querySelector(selector)) throw Error(`${festival} did not switch to ${phase}`);
            const lighting = document.querySelector('.room-environment');
            if (lighting.dataset.light !== profile || lighting.dataset.weather !== 'clear')
              throw Error('festival preview changed the normal indoor lighting profile');
            const spill = document.querySelector('.room-festival-window-spill');
            const spillStyle = getComputedStyle(spill);
            const light = lighting.querySelector(phase === 'night'
              ? '.room-floor-moonlight' : '.room-floor-sunlight');
            const reflections = getComputedStyle(light, '::after').backgroundImage;
            if (spillStyle.maskImage.split('linear-gradient(').length !== 3 ||
                !spillStyle.maskComposite.includes('intersect') ||
                reflections.split('radial-gradient(').length !== 3)
              throw Error(`window light is missing the soft edges in ${festival} / ${phase}: ` +
                JSON.stringify({ mask: spillStyle.maskImage, composite: spillStyle.maskComposite, reflections }));
            const roomElement = document.querySelector('[data-testid=team-island]');
            const landscape = windowElement.querySelector('.weather-landscape');
            await Promise.all(Array.from(document.querySelectorAll(
              '.weather-landscape, .room-festival-window-scene img, .room-festival-prop img'
            )).map(img => img.decode()));
            const room = roomElement.getBoundingClientRect();
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d', { willReadFrequently: true });
            for (const prop of document.querySelectorAll('.room-festival-prop')) {
              const bounds = prop.getBoundingClientRect();
              if (bounds.width < 6 || bounds.height < 4 || bounds.bottom < room.top ||
                  bounds.top > room.bottom || bounds.right < room.left || bounds.left > room.right)
                throw Error(`off-screen festival prop in ${festival} ` + prop.dataset.prop);
              if (prop.hasAttribute('data-suspended')) continue;
              const shadow = prop.querySelector('.room-festival-contact');
              if (!shadow)
                throw Error(`missing contact shadow in ${festival} ` + prop.dataset.prop);
              const img = prop.querySelector('img');
              canvas.width = img.naturalWidth;
              canvas.height = img.naturalHeight;
              context.drawImage(img, 0, 0);
              const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
              let solidBottom = canvas.height;
              while (solidBottom > 0) {
                const row = (solidBottom - 1) * canvas.width * 4;
                if (Array.from({ length: canvas.width }, (_, x) => data[row + x * 4 + 3])
                  .some(alpha => alpha >= 145)) break;
                solidBottom--;
              }
              const imageBounds = img.getBoundingClientRect();
              const base = imageBounds.top + imageBounds.height * solidBottom / canvas.height;
              const tolerance = prop.dataset.prop === 'little-new-year' ? 6 : 2.5;
              if (Math.abs(shadow.getBoundingClientRect().top - base) > tolerance)
                throw Error(`visible base and shadow separate in ${festival} ` + prop.dataset.prop);
            }
            if (['laba', 'spring-festival', 'halloween'].includes(festival)) {
              const bowls = document.querySelectorAll('[data-prop="laba-bowl"], [data-prop="orange-bowl"], [data-prop="halloween-candle"]');
              if (bowls.length !== 2 ||
                  new Set(Array.from(bowls, bowl => bowl.closest('[data-seat-zone]'))).size !== 2 ||
                  Array.from(bowls).some(bowl => !bowl.matches('.is-desk')))
                throw Error(`two distinct workstations must get a bowl in ${festival}`);
            }
            if (festival === 'spring-festival') {
              const lanterns = document.querySelector('[data-prop="spring-lanterns"].is-wall');
              const calendar = document.querySelector('.room-date-calendar').getBoundingClientRect();
              const cord = lanterns.getBoundingClientRect();
              const images = [...lanterns.querySelectorAll('img')];
              if ([calendar.x, calendar.y, calendar.width, calendar.height].some(
                (value, index) => Math.abs(value - calendarBounds[index]) > 0.5))
                throw Error('the lanterns moved or resized the calendar');
              if (cord.left >= room.left || cord.right <= room.right || images.length !== 4)
                throw Error('lantern cord has visible ends or the garland is incomplete');
              for (const img of images) {
                const art = img.getBoundingClientRect();
                if (Math.abs(art.width / art.height - img.naturalWidth / img.naturalHeight) > 0.02 ||
                  (art.right > calendar.left && art.left < calendar.right &&
                   art.bottom > calendar.top && art.top < calendar.bottom))
                  throw Error('a lantern is distorted or covers the calendar');
              }
            }
            if (festival === 'halloween') {
              if (!document.querySelector('[data-prop="halloween-ghost"].is-wall') ||
                  document.querySelectorAll('[data-prop="halloween-candy"].is-desk').length !== 2 ||
                  !landscape.currentSrc.includes('festival-halloween-'))
                throw Error('Halloween decorations or dedicated landscape are missing');
            }
            const shelf = document.querySelector(".room-collection-shelf");
            const cabinetItems = [...shelf.querySelectorAll(".room-festival-prop.is-shelf")];
            if (Boolean(cabinetItems.length) === Boolean(shelf.querySelector(".room-accent-lamp.is-cabinet")))
              throw Error(`the cabinet candle must yield to festival props in ${festival}`);
            for (const prop of cabinetItems) {
              const surface = shelf.getBoundingClientRect();
              const base = prop.querySelector(".room-festival-contact").getBoundingClientRect();
              const center = (base.left + base.right) / 2;
              const supported = base.left >= surface.left + surface.width * 0.11 &&
                base.right <= surface.left + surface.width * 0.58 &&
                center <= surface.left + surface.width * 0.41 &&
                Math.abs((base.top - surface.top) / surface.height - 0.38) <= 0.025;
              if (!supported) throw Error(`the cabinet prop is outside the left side of the surface in ${festival}`);
            }
            if (festival === "water-splashing" && !landscape.currentSrc.includes("water-splashing"))
              throw Error("water festival requires the painted riverside landscape");
            if (festival === "dragon-head" && !windowElement.querySelector(".room-festival-sky.is-dragon-head"))
              throw Error("the dragon kite must be outside the window");
            const replacements = { 'major-snow': 'major-snow-coat-rack', youth: 'youth-radio-table' };
            if (replacements[festival]) {
              const prop = document.querySelector(`[data-prop="${CSS.escape(festival)}"].is-floor`);
              if (!prop?.querySelector('img').currentSrc.includes(replacements[festival]) ||
                  prop.querySelectorAll('.room-festival-contact').length !== 2)
                throw Error('the new festival furniture is missing its artwork or second foot contact');
            }
            return landscape.currentSrc + '|' + landscape.style.filter;
}, festival, phase, profile, calendarBounds));
          if (phase === "day" || phase === "night") await capture(`${festival}-${phase}`);
        }
        if (new Set(backgrounds).size !== 4) throw Error(`${festival} does not render four window phases`);
      }
      for (const [width, height] of [[1100, 800], [1920, 800], [1600, 1060]]) {
        view.setContentSize(width, height);
        await view.loadFile(path.join(outDir, "room-life.html"));
        await runInRoom(async (width, height) => {
          document.querySelector('.room-festival-preview-trigger').click();
          const panel = document.querySelector('.room-festival-preview');
          const select = panel.querySelector('select');
          const calendar = document.querySelector('.room-date-calendar');
          const before = calendar.getBoundingClientRect().toJSON();
          select.value = 'spring-festival';
          select.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(requestAnimationFrame);
          if (panel.matches(':popover-open')) panel.hidePopover();
          const room = document.querySelector('[data-testid=team-island]').getBoundingClientRect();
          const garland = document.querySelector('[data-prop="spring-lanterns"]');
          const cord = garland.getBoundingClientRect();
          const desk = document.querySelector('[data-seat-zone="gameDesk2"] .scene-workstation-screen').getBoundingClientRect();
          if (cord.left >= room.left || cord.right <= room.right ||
              ['x', 'y', 'width', 'height'].some(key =>
                Math.abs(calendar.getBoundingClientRect()[key] - before[key]) > 0.5))
            throw Error(`Spring Festival decoration moved the calendar or exposed the cord ends at ${width}px`);
          const calendarBottom = calendar.getBoundingClientRect().bottom;
          if (calendarBottom > desk.top + 3)
            throw Error(`the wall calendar overlaps the middle desk at ${width}px: ` +
              calendarBottom.toFixed(1) + ' vs ' + desk.top.toFixed(1));
          const images = [...garland.querySelectorAll('img')];
          await Promise.all(images.map(img => img.decode()));
          const lanterns = images.map(img => img.getBoundingClientRect());
          const centerX = bounds => (bounds.left + bounds.right) / 2;
          const offsets = lanterns.map(bounds => centerX(bounds) - centerX(room));
          const gaps = offsets.slice(1).map((x, index) => x - offsets[index]);
          if (lanterns.length !== 4 || Math.abs(offsets[0] + offsets[3]) > 1 ||
              Math.abs(offsets[1] + offsets[2]) > 1 ||
              Math.max(...gaps) - Math.min(...gaps) > room.width * 0.02)
            throw Error('the four lanterns are not balanced around the room center');
          const obstacles = [
            calendar, document.querySelector('.scene-wall-clock'),
            ...document.querySelectorAll('.room-scene-control'),
          ].filter(node => node).map(node => node.getBoundingClientRect());
          const intersects = (a, b) => a.left < b.right && a.right > b.left &&
            a.top < b.bottom && a.bottom > b.top;
          if (lanterns.some((bounds, index) =>
              bounds.left < room.left || bounds.right > room.right || bounds.top < room.top ||
              Math.abs(bounds.width / bounds.height - images[index].naturalWidth / images[index].naturalHeight) > 0.02 ||
              obstacles.some(obstacle => intersects(bounds, obstacle))))
            throw Error(`a lantern is cropped, distorted, or overlaps a wall control at ${width}×${height}: ` +
              JSON.stringify({ lanterns, obstacles }));
}, width, height);
        await delay(650);
        await capture(`spring-festival-${width}`);
      }
      if (!festivalWidthsOnly)
        console.log(`Verified ${festivals.length} festivals across dawn, day, dusk and night`);
      console.log("Spring Festival garland verified at 1100×800, 1920×800, and 1600×1060.");
      return;
    }
    if (process.argv.includes("--festival-preview")) {
      await runInRoom(async () => {
        const trigger = document.querySelector('.room-festival-preview-trigger');
        const lamp = document.querySelector('.room-mood-trigger');
        if (!trigger || !lamp) throw Error('room scene controls missing');
        const starBounds = trigger.getBoundingClientRect();
        const lampBounds = lamp.getBoundingClientRect();
        if (starBounds.width !== 32 || starBounds.height !== 32 ||
            starBounds.width !== lampBounds.width || starBounds.height !== lampBounds.height ||
            starBounds.top !== lampBounds.top || lampBounds.left - starBounds.right !== 7)
          throw Error('festival and lighting controls should sit side by side at the same size');
        const panel = document.querySelector('.room-festival-preview');
        const mood = document.querySelector('.room-mood-options');
        lamp.click();
        if (!mood.matches(':popover-open')) throw Error('lamp did not open the weather panel');
        trigger.click();
        if (!panel.matches(':popover-open') || mood.matches(':popover-open'))
          throw Error('opening the festival panel should close the weather panel');
        lamp.click();
        if (panel.matches(':popover-open') || !mood.matches(':popover-open'))
          throw Error('opening the weather panel should close the festival panel');
        trigger.click();
        const { left, top, right, bottom } = panel.getBoundingClientRect();
        if (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight)
          throw Error('festival panel overflows the viewport');
        if (/普通布置|日期结果/.test(panel.textContent)) throw Error('obsolete status copy is visible');
        const select = panel.querySelector('select');
        const setFestival = (value) => {
          select.value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const [first, second] = [...select.options].slice(1, 3).map(option => option.value);
        const last = select.options[select.options.length - 1].value;
        setFestival(first);
        await new Promise(requestAnimationFrame);
        panel.querySelector('[aria-label="上一个节庆"]').click();
        await new Promise(requestAnimationFrame);
        if (select.value !== last) throw Error('previous did not wrap to the last festival');
        const next = panel.querySelector('[aria-label="下一个节庆"]');
        next.click();
        await new Promise(requestAnimationFrame);
        if (select.value !== first) throw Error('next did not wrap to the first festival');
        next.click();
        await new Promise(requestAnimationFrame);
        if (select.value !== second || !panel.matches(':popover-open'))
          throw Error('repeated arrow presses did not advance in place');
});
      await delay(650);
      await capture("panel");
      for (const [festival, piece, windowArt] of [
        ["water-splashing", ".room-festival-prop.is-window", true],
        ["torch-festival", ".room-festival-prop.is-shelf", true],
        ["sanyuesan", ".room-festival-prop.is-window", false],
        ["shonton", ".room-festival-prop.is-desk", true],
        ["naadam", "", true],
        ["miao-new-year", ".room-festival-prop.is-shelf", true],
      ]) {
        await runInRoom(async (festival, piece, windowArt) => {
          const panel = document.querySelector('.room-festival-preview');
          if (!panel.matches(':popover-open')) panel.showPopover();
          const [select] = panel.querySelectorAll('select');
          select.value = festival;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          await new Promise(requestAnimationFrame);
          if (piece && !document.querySelector(piece + `[data-festival="${CSS.escape(festival)}"]`))
            throw Error(`${festival} prop not shown`);
          if (windowArt && !document.querySelector(`[data-festival-window="${CSS.escape(festival)}"]`))
            throw Error(`${festival} window scene not shown`);
          await Promise.all([...document.querySelectorAll(
            '.room-festival-sky, .room-festival-prop img'
          )].map(img => img.decode()));
          panel.hidePopover();
}, festival, piece, windowArt);
        await delay(700);
        await capture(festival);
      }
      await runInRoom(async () => {
        const panel = document.querySelector('.room-festival-preview');
        panel.showPopover();
        const date = panel.querySelector('input[type=date]');
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        const changeDate = async (value) => {
          set.call(date, value);
          date.dispatchEvent(new Event('input', { bubbles: true }));
          await new Promise(requestAnimationFrame);
        };
        await changeDate('2026-04-13');
        const current = panel.querySelector('.room-festival-preview-browse span');
        if (current.textContent !== '西双版纳傣族泼水节' ||
          !document.querySelector('[data-festival-window="water-splashing"]'))
          throw Error('real date did not trigger water festival');
        await changeDate('2026-04-16');
        if (current.textContent !== '浏览节庆' ||
          document.querySelector('[data-festival-window="water-splashing"]'))
          throw Error('water festival stayed active past its closing date');
        panel.hidePopover();
        document.querySelector('.room-mood-trigger').click();
        const mood = document.querySelector('.room-mood-options');
        [...mood.querySelectorAll('button')].find(button => button.textContent === '晴天午后').click();
        for (let i = 0; i < 100 && !document.querySelector('.weather-phase-day'); i++)
          await new Promise(resolve => setTimeout(resolve, 25));
        if (!document.querySelector('.weather-phase-day')) throw Error('daylight was not applied');
        panel.showPopover();
        const [, jump] = panel.querySelectorAll('select');
        jump.value = 'qixi:819';
        jump.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(requestAnimationFrame);
        if (date.value !== '2026-08-19' || current.textContent !== '七夕' ||
          !document.querySelector('[data-festival-window="qixi"]'))
          throw Error('jumping to the date did not select Qixi');
        if (document.querySelector('.room-festival-sky.is-qixi'))
          throw Error('night-only festival appeared in the day preview');
        panel.hidePopover();
        document.querySelector('.room-mood-trigger').click();
        [...mood.querySelectorAll('button')].find(button => button.textContent === '深夜暖灯').click();
        for (let i = 0; i < 100 && !document.querySelector('.room-festival-sky.is-qixi'); i++)
          await new Promise(resolve => setTimeout(resolve, 25));
        if (!document.querySelector('.room-festival-sky.is-qixi') || date.value !== '2026-08-19')
          throw Error('the Qixi scene did not follow night lighting');
        panel.showPopover();
        [...panel.querySelectorAll('button')].find(button => button.textContent === '返回今天').click();
        await new Promise(requestAnimationFrame);
        if (document.querySelector('.room-date-calendar[data-preview]'))
          throw Error('return to today did not clear the preview');
});
      console.log("Six festival scenes, date preview and reset verified.");
      return;
    }
    await view.webContents.executeJavaScript(`(async () => {
      for (let i = 0; i < 180; i++) {
        if (document.querySelector('[data-shared-game="true"]') && !document.querySelector('.scene-welcome-door.is-open')) return;
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
      throw Error('characters did not settle before the lighting comparison');
    })()`);
    await view.webContents.executeJavaScript(`(async () => {
      const desk = document.querySelector('.scene-workstation:has(.scene-workstation-screen.gaming)');
      const frame = desk.querySelector('.scene-workstation-art-frame');
      const screen = desk.querySelector('.scene-workstation-screen');
      desk.classList.add('is-hovered');
      await new Promise((resolve) => setTimeout(resolve, 210));
      const outer = frame.getBoundingClientRect();
      const inner = screen.getBoundingClientRect();
      const sourceBounds = [
        (inner.left - outer.left) * 1448 / outer.width,
        (inner.top - outer.top) * 1086 / outer.height,
        (inner.right - outer.left) * 1448 / outer.width,
        (inner.bottom - outer.top) * 1086 / outer.height,
      ];
      const glassBounds = [399, 168, 1048, 532];
      if (getComputedStyle(screen).transform !== 'none' ||
          sourceBounds.some((edge, i) => Math.abs(edge - glassBounds[i]) > 1.5)) {
        throw Error('hovered monitor must stay aligned with the inner glass: ' + sourceBounds);
      }
      desk.classList.remove('is-hovered');
    })()`);
    const lighting = async (label, expected) =>
      view.webContents.executeJavaScript(`(async () => {
      const mood = document.querySelector('summary[aria-label="房间氛围"]');
      mood.click();
      const option = [...document.querySelectorAll('.room-mood-options button')].find((button) => button.textContent === ${JSON.stringify(label)});
      const windowView = document.querySelector('.weather-window-view');
      for (let i = 0; i < 60 && windowView.querySelector('[data-incoming]'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      const previous = windowView.querySelector('.weather-landscape');
      const delayDusk = ${JSON.stringify(expected)} === 'twilight';
      const environment = document.querySelector('.room-environment');
      const oldLighting = environment.dataset.light;
      const oldChrome = getComputedStyle(document.querySelector('.room-page'))
        .getPropertyValue('--room-ui-tint');
      const originalDecode = HTMLImageElement.prototype.decode;
      let release;
      if (delayDusk) {
        HTMLImageElement.prototype.decode = function() {
          if (!this.hasAttribute('data-incoming')) return originalDecode.call(this);
          return new Promise((resolve, reject) => {
            release = () => originalDecode.call(this).then(resolve, reject);
          });
        };
      }
      option.click();
      if (delayDusk) {
        try {
          for (let i = 0; i < 30 && !release; i++) await new Promise((resolve) => setTimeout(resolve, 24));
          if (!release || !previous.isConnected || getComputedStyle(previous).opacity !== '1') {
            throw Error('the previous landscape must remain visible while the new image decodes: ' +
              JSON.stringify({
                decodeWaiting: !!release,
                connected: previous.isConnected,
                opacity: getComputedStyle(previous).opacity,
                landscapes: [...windowView.querySelectorAll('.weather-landscape')].map((image) => image.src.split('/').pop()),
              }));
          }
          if (environment.dataset.light !== oldLighting ||
              getComputedStyle(document.querySelector('.room-page')).getPropertyValue('--room-ui-tint') !== oldChrome) {
            throw Error('room and frame changed before the new window could be painted');
          }
          release();
        } finally {
          HTMLImageElement.prototype.decode = originalDecode;
        }
        let sawFade = false;
        for (let i = 0; i < 40; i++) {
          const incoming = windowView.querySelector('[data-incoming]');
          if (!incoming) break;
          const opacity = Number(getComputedStyle(incoming).opacity);
          if (opacity > 0 && opacity < 1) sawFade = true;
          if (!previous.isConnected || getComputedStyle(previous).opacity !== '1') throw Error('the window fades through the room background');
          await new Promise((resolve) => setTimeout(resolve, 24));
        }
        const visibleAsset = windowView.querySelector('.weather-landscape').src;
        if (!sawFade || !visibleAsset.includes('weather-dusk')) {
          throw Error('decoded dusk view must fade over the previous view: ' +
            JSON.stringify({ sawFade, visibleAsset }));
        }
      }
      await environment.querySelector('img').decode();
      await new Promise((resolve) => setTimeout(resolve, 550));
      if (environment.dataset.light !== ${JSON.stringify(expected)}) throw Error('room light does not match the window');
      const levels = ['[data-seat-zone="gameDesk2"] .scene-workstation-art', '.scene-wall-clock', '.room-date-calendar']
        .map((selector) => Number.parseFloat(getComputedStyle(document.querySelector(selector)).filter.match(/brightness\\(([^)]+)/)[1]));
      if (Math.max(...levels) - Math.min(...levels) > 0.01) throw Error('the clock and calendar must use the same ambient light as the furniture');
      return levels[0];
    })()`);
    const chromeSample = () =>
      view.webContents.executeJavaScript(`(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      const luminance = (color) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
        return channels.reduce((total, value, i) => {
          const unit = value / 255;
          return total + [0.2126, 0.7152, 0.0722][i] *
            (unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4);
        }, 0);
      };
      const door = document.querySelector('.scene-welcome-door');
      const doorArt = door.querySelector('.scene-welcome-door-art');
      const thresholdShadow = getComputedStyle(doorArt, '::before');
      if (getComputedStyle(door, '::before').content !== 'none' ||
          getComputedStyle(door, '::after').content !== 'none' ||
          !thresholdShadow.backgroundImage.includes('radial-gradient') ||
          !(new DOMMatrix(thresholdShadow.transform).b < 0)) {
        throw Error('the door must only paint its contact shadow');
      }
      const doorHallClip = getComputedStyle(doorArt.querySelector('.scene-welcome-door-hall')).clipPath;
      const doorPanelClip = getComputedStyle(doorArt.querySelector('.scene-welcome-door-panel')).clipPath;
      if (doorHallClip === 'none' || doorHallClip !== doorPanelClip) {
        throw Error('the door and hall must share the perspective opening');
      }
      const shell = getComputedStyle(document.querySelector('.app-shell'));
      const room = getComputedStyle(document.querySelector('.room-page'));
      const frame = getComputedStyle(document.querySelector('.window-frame'));
      const chat = getComputedStyle(document.querySelector('.temporary-chat-panel'));
      const dock = getComputedStyle(document.querySelector('.voice-dock'));
      const bubble = getComputedStyle(document.querySelector('.chat-message-bubble.is-local'));
      const background = luminance(bubble.backgroundColor);
      const style = (selector) => getComputedStyle(document.querySelector(selector));
      const widgetColors = [
        ['room switch', '.topbar-room-switch'],
        ['chronicle status', '.chronicle-source-status'],
        ['chronicle tooltip', '.chronicle-source-tooltip'],
        ['recording badge', '.room-recording-live'],
        ['recording button', '.recording-button.is-recording'],
        ['overlay toggle', '.overlay-active-button'],
        ['link icon background', '.chat-link-preview-image'],
        ['assistant question', '.chat-assistant-question'],
        ['warning', '.toast-warning.toast-stack-front'],
      ].map(([key, selector]) => [key, luminance(style(selector).backgroundColor)]);
      const contrast = (surface, ink = surface) =>
        (luminance(style(surface).backgroundColor) + 0.05) / (luminance(style(ink).color) + 0.05);
      return {
        backdrop: luminance(room.getPropertyValue('--room-ui-surround')),
        titlebar: luminance(shell.getPropertyValue('--room-ui-panel')),
        bubble: background,
        contrast: (background + 0.05) / (luminance(bubble.color) + 0.05),
        surfaces: [frame.backgroundImage, chat.backgroundImage, dock.backgroundImage, style('.chat-ai-welcome').backgroundImage],
        widgets: Object.fromEntries(widgetColors),
        smallTextContrast: [
          contrast('.room-recording-live'),
          contrast('.recording-button.is-recording'),
          contrast('.overlay-active-button'),
          contrast('.chat-assistant-question'),
          contrast('.toast-warning.toast-stack-front', '.toast-warning .toast-title'),
          contrast('.toast-warning.toast-stack-front', '.toast-warning .toast-description'),
          contrast('.topbar-room-switch'),
          contrast('.chronicle-source-status'),
          contrast('.chronicle-source-tooltip'),
          ...['--room-ai-primary', '--room-ai-primary-edge'].map((token) =>
            (luminance(style('.room-ai-send').color) + 0.05) /
            (luminance(style('.room-ai-send').getPropertyValue(token)) + 0.05)),
        ],
        iconFilters: ['.topbar-room-icon', '.chat-message-avatar', '.chat-ai-entry .assistant-bot-image']
          .map((selector) => style(selector).filter),
        ball: luminance(style('.room-ball-art').getPropertyValue('--room-ball-glint')),
      };
    })()`);
    await view.webContents.executeJavaScript(
      "document.querySelector('.chat-ai-entry').click(); window.dispatchEvent(new Event('fixture-mic-warning'))",
    );
    const waitForLandscape = (asset, effect) => view.webContents.executeJavaScript(`(async () => {
      const windowView = document.querySelector('.weather-window-view');
      const effect = ${JSON.stringify(effect ?? null)};
      for (let i = 0; i < 36; i++) {
        const landscape = windowView.querySelector('.weather-landscape:not([data-incoming])');
        if (landscape.src.includes(${JSON.stringify(asset)}) &&
            (!effect || windowView.querySelector(effect))) return;
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      throw Error('the room must show the matching landscape and weather effect');
    })()`);
    const dayBrightness = await lighting("晴天午后", "day");
    await waitForLandscape("weather-day");
    const dayChrome = await chromeSample();
    await capture("day");
    const lampLevels = () => view.webContents.executeJavaScript(`(async () => {
      const door = document.querySelector('.scene-welcome-door-art');
      const candle = document.querySelector('.room-accent-lamp.is-cabinet');
      const candleImage = candle.querySelector('img');
      await candleImage.decode();
      const candleArt = candleImage.getBoundingClientRect();
      const shelf = candle.closest('.room-collection-shelf').getBoundingClientRect();
      if (candleArt.width < 10 ||
          candleArt.left <= shelf.left || candleArt.right >= shelf.right) {
        throw Error('the candle does not fit on top of the cabinet');
      }
      if (document.querySelector('.room-accent-lamp.is-floor')) {
        throw Error('the left corner should use threshold lighting without another fixture');
      }
      return [
        +getComputedStyle(door, '::after').opacity,
        +getComputedStyle(candle, '::before').opacity,
      ];
    })()`);
    const daylightLamps = await lampLevels();
    const readSunlight = () => view.webContents.executeJavaScript(`(() => {
      const scene = document.querySelector('.room-environment');
      const near = document.querySelector('[data-seat-zone="gameDesk1"] .room-desk-cast');
      const far = document.querySelector('[data-seat-zone="gameDesk3"] .room-desk-cast');
      const nearShadow = getComputedStyle(near, '::before');
      return {
        patch: scene.dataset.sunlight,
        strength: Math.max(...Array.from(scene.querySelectorAll('.room-floor-sunlight'), (light) =>
          Number(getComputedStyle(light).opacity))),
        throw: Math.abs(new DOMMatrixReadOnly(nearShadow.transform).c),
        near: Number(getComputedStyle(near).opacity),
        far: Number(getComputedStyle(far).opacity),
      };
    })()`);
    const noonSun = await readSunlight();
    await lighting("窗边晨光", "morning");
    await waitForLandscape("weather-morning");
    const morningSun = await readSunlight();
    if (morningSun.patch !== "morning" || noonSun.patch !== "noon" ||
        morningSun.strength < 0.8 || noonSun.strength < 0.8 ||
        morningSun.throw < noonSun.throw * 2 || morningSun.near <= morningSun.far) {
      throw Error("morning must project longer shadows, stronger by the window: " +
        JSON.stringify({ morningSun, noonSun }));
    }
    await capture("morning");
    const toggleCurtain = () => view.webContents.executeJavaScript(`(async () => {
      document.querySelector('.room-curtain-control').click();
      await new Promise((resolve) => setTimeout(resolve, 680));
    })()`);
    const floorBrightness = async () => {
      const room = await view.webContents.executeJavaScript(`(() => {
        const box = document.querySelector('.room-environment').getBoundingClientRect();
        return { left: box.left, top: box.top, width: box.width, height: box.height };
      })()`);
      const image = await view.webContents.capturePage();
      const bitmap = image.toBitmap();
      const { width, height } = image.getSize();
      const sample = (start, end) => {
        let brightness = 0;
        let count = 0;
        for (let y = Math.max(0, Math.round(room.top + room.height * 0.42));
          y < Math.min(height, room.top + room.height * 0.49); y += 2) {
          for (let x = Math.max(0, Math.round(room.left + room.width * start));
            x < Math.min(width, room.left + room.width * end); x += 2) {
            const offset = (y * width + x) * 4;
            brightness += bitmap[offset] * 0.0722 + bitmap[offset + 1] * 0.7152 + bitmap[offset + 2] * 0.2126;
            count++;
          }
        }
        return brightness / count;
      };
      return { windowSide: sample(0.13, 0.32), farSide: sample(0.72, 0.84) };
    };
    const checkWindowContrast = (label, open, closed, min) => {
      const delta = open.windowSide - closed.windowSide;
      const farDelta = Math.abs(open.farSide - closed.farSide);
      if (!(delta >= min && delta <= 45 && farDelta < 4)) {
        throw Error(`${label} curtain lighting escaped the intended floor area: ${JSON.stringify({ delta, farDelta })}`);
      }
    };
    await toggleCurtain();
    const shadedSun = await readSunlight();
    if (shadedSun.strength > 0.01 || shadedSun.near > 0.01) {
      throw Error("the curtain must block the floor projection and the desk cast shadows");
    }
    await toggleCurtain();
    const setDayWeather = (scene) =>
      view.webContents.executeJavaScript(
        `window.dispatchEvent(new CustomEvent('fixture-day-weather', { detail: ${JSON.stringify(scene)} }))`,
      );
    for (const [scene, profile, asset, effect] of [
      ["light_rain", "rain-day", "weather-light-rain-day", '.weather-rain-layer[data-active="true"]'],
      ["fog", "overcast", "weather-fog", ".weather-fog-layer"],
      ["snow", "snow-day", "weather-snow", ".weather-snow-layer"],
    ]) {
      await setDayWeather(scene);
      await lighting("跟随当地天气", profile);
      await waitForLandscape(asset, effect);
      if ((await readSunlight()).strength > 0.01) {
        throw Error(`${scene} must use diffuse light without projecting the window onto the floor`);
      }
      await capture(scene);
    }
    await setDayWeather("overcast");
    const overcastBrightness = await lighting("跟随当地天气", "overcast");
    const overcastChrome = await chromeSample();
    await capture("overcast");
    const duskBrightness = await lighting("黄昏", "twilight");
    const duskChrome = await chromeSample();
    const duskLamps = await lampLevels();
    await capture("dusk");
    await lighting("深夜暖灯", "night");
    await waitForLandscape("weather-night-sky", ".weather-moon-disc");
    const clearNightChrome = await chromeSample();
    const nightLamps = await lampLevels();
    await capture("lamplight");
    const renderMoonAt = (date) => runInRoom(async (timestamp) => {
      const now = Date.now;
      if (timestamp !== null) Date.now = () => timestamp;
      window.dispatchEvent(new Event('focus'));
      Date.now = now;
      const halo = document.querySelector('.weather-moon-halo');
      const shape = document.querySelector('.weather-moon-disc clipPath path');
      const floor = document.querySelector('.room-floor-moonlight');
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      for (let i = 0; i < 50; i++) {
        const settled = [halo, floor].every((light) =>
          Math.abs(+getComputedStyle(light).opacity - +light.style.opacity) < 0.002);
        if (settled) return { illumination: +halo.style.opacity, waning: shape.hasAttribute('transform'), floor: +floor.style.opacity };
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      throw Error('moon lighting did not settle');
    }, date === null ? null : Date.parse(date));
    const crescent = await renderMoonAt("2026-11-12T12:00Z");
    await capture("moon-crescent");
    const halfMoon = await renderMoonAt("2026-12-01T06:08Z");
    await capture("moon-half");
    const halfOpenFloor = await floorBrightness();
    await toggleCurtain();
    const halfClosedFloor = await floorBrightness();
    await capture("moon-half-closed");
    checkWindowContrast("half moon", halfOpenFloor, halfClosedFloor, 10);
    await toggleCurtain();
    const fullMoon = await renderMoonAt("2026-11-24T14:53Z");
    await capture("moon-full");
    if (crescent.waning || !halfMoon.waning ||
        crescent.illumination >= 0.25 || Math.abs(halfMoon.illumination - 0.5) > 0.02 ||
        fullMoon.illumination < 0.98 || !(crescent.floor < halfMoon.floor && halfMoon.floor < fullMoon.floor)) {
      throw Error("the moon and floor must follow date and phase: " + JSON.stringify({ crescent, halfMoon, fullMoon }));
    }
    await toggleCurtain();
    const shadedMoon = await renderMoonAt("2026-11-24T14:53Z");
    if (shadedMoon.floor > 0.01) throw Error("the curtain must block moonlight");
    await capture("moon-full-closed");
    await toggleCurtain();
    await renderMoonAt(null);
    const nightBrightness = await lighting("雨夜开黑", "rain-night");
    const nightChrome = await chromeSample();
    const rainLamps = await lampLevels();
    const rainOpenFloor = await floorBrightness();
    await capture("rain-window-open");
    await toggleCurtain();
    const rainClosedFloor = await floorBrightness();
    await capture("rain-window-closed");
    checkWindowContrast("rain night", rainOpenFloor, rainClosedFloor, 6);
    await toggleCurtain();
    if (!(daylightLamps.every((level, i) => level < duskLamps[i] &&
        duskLamps[i] < Math.min(rainLamps[i], nightLamps[i])) &&
        rainLamps[0] < nightLamps[0] && nightLamps[1] < rainLamps[1])) {
      throw Error("both low lights should rise after dusk, with warmer cabinet light on rainy nights");
    }
    if (!(
      dayBrightness > overcastBrightness &&
      overcastBrightness > duskBrightness &&
      duskBrightness > nightBrightness
    )) {
      throw Error("furniture material did not respond to local lighting");
    }
    for (const key of ["backdrop", "titlebar", "bubble"]) {
      if (!(
        dayChrome[key] > overcastChrome[key] &&
        overcastChrome[key] > duskChrome[key] &&
        duskChrome[key] > nightChrome[key]
      )) {
        throw Error(`the ${key} must dim with the scene`);
      }
    }
    if (
      dayChrome.surfaces.some((surface, index) => surface === nightChrome.surfaces[index]) ||
      nightChrome.contrast < 4.5
    )
      throw Error("night mode must dim the room chrome and retain legible messages");
    for (const [key, dayLuminance] of Object.entries(dayChrome.widgets)) {
      if (
        clearNightChrome.widgets[key] >= dayLuminance ||
        nightChrome.widgets[key] >= dayLuminance
      ) {
        throw Error(`the ${key} must soften in dark room moods`);
      }
    }
    if (
      nightChrome.smallTextContrast.some((ratio) => ratio < 4.5) ||
      nightChrome.iconFilters.some((filter, i) => filter === dayChrome.iconFilters[i]) ||
      !(dayChrome.ball > duskChrome.ball && duskChrome.ball > nightChrome.ball)
    ) {
      throw Error(
        `dark-room accents must soften while remaining legible: ${JSON.stringify(nightChrome)}`,
      );
    }
    await view.webContents.executeJavaScript(`(async () => {
      const environment = document.querySelector('.room-environment');
      const chrome = [
        ['.window-frame', 'backgroundImage'],
        ['.room-page', 'backgroundImage'],
        ['.room-topbar', 'backgroundImage'],
        ['.room-main-grid', 'borderTopColor'],
        ['.room-scene-column', 'boxShadow'],
        ['.temporary-chat-panel', 'backgroundImage'],
        ['.voice-dock', 'backgroundImage'],
      ].map(([selector, property]) => [document.querySelector(selector), property]);
      const palette = () => chrome.map(([element, property]) => getComputedStyle(element)[property]);
      const select = (label) => {
        document.querySelector('summary[aria-label="房间氛围"]').click();
        [...document.querySelectorAll('.room-mood-options button')]
          .find((button) => button.textContent === label).click();
      };
      const waitFor = async (predicate) => {
        for (let i = 0; i < 60; i++) {
          if (predicate()) return;
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        throw Error('the room palette did not reach the requested state');
      };
      const before = palette();
      select('晴天午后');
      await waitFor(() => environment.dataset.light === 'day');
      palette();
      const transitions = document.getAnimations().filter((animation) =>
        animation instanceof CSSTransition && animation.transitionProperty.startsWith('--room-ui-'));
      if (!transitions.length || document.documentElement.matches(':active-view-transition-type(room-lighting)')) {
        throw Error('room chrome must interpolate live colors instead of capturing separate panels');
      }
      for (const animation of transitions) {
        animation.pause();
        animation.currentTime = 0;
      }
      const start = palette();
      for (const animation of transitions) animation.currentTime = 180;
      const middle = palette();
      for (const animation of transitions) animation.finish();
      const day = palette();
      if (start.some((color, i) => color !== before[i]) ||
          middle.some((color, i) => color === before[i] || color === day[i])) {
        throw Error('the frame, gutters and panels must all show intermediate colors: ' +
          JSON.stringify({before, start, middle, day}));
      }
      select('黄昏');
      await waitFor(() => environment.dataset.light === 'twilight');
      await new Promise(requestAnimationFrame);
      select('雨夜开黑');
      await waitFor(() => environment.dataset.light === 'rain-night');
      await waitFor(() => palette().every((color, i) => color === before[i]));
      if (chrome.some(([element]) => getComputedStyle(element).viewTransitionName !== 'none')) {
        throw Error('rapid mood changes must leave all chrome in the live scene');
      }
    })()`);
    await waitForLandscape("weather-light-rain-night", ".weather-rain-layer");
    if ((await renderMoonAt("2026-11-24T14:53Z")).floor > 0.01 ||
        await view.webContents.executeJavaScript("+getComputedStyle(document.querySelector('.weather-night-moonlight')).opacity > 0.01")) {
      throw Error("rainy windows must hide the moon and block its floor light");
    }
    await renderMoonAt(null);
    await capture("rain");
    await view.webContents.executeJavaScript(
      "window.dispatchEvent(new Event('fixture-clear-toasts'))",
    );
    await view.webContents.executeJavaScript(`(async () => {
      const root = document.documentElement;
      const receive = (id, background = false) => {
        delete root.dataset.fixtureNativeNotice;
        window.dispatchEvent(new CustomEvent('fixture-chat', { detail: { id, background } }));
        return JSON.parse(root.dataset.fixtureNativeNotice ?? '{}');
      };
      if (receive('already-reading').room) throw Error('an open chat should not repeat a visible message as a banner');
      document.getElementById('room-life-tab-chronicle').click();
      await new Promise((resolve) => setTimeout(resolve, 150));
      for (const [id, background] of [['foreground-chat', false], ['background-chat', true]]) {
        const notice = receive(id, background);
        if (notice.title !== '朋友 发来消息' || notice.room?.kind !== 'chat' || notice.room.messageId !== id) {
          throw Error('chat must use the desktop notification bridge and preserve its message target');
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 240));
      if ([...document.querySelectorAll('.toast-title')].some((title) => title.textContent.includes('发来消息'))) {
        throw Error('chat must not duplicate the native notice inside the app');
      }
      const unread = document.querySelector('#room-life-tab-chat .chat-content-unread');
      const status = getComputedStyle(document.querySelector('.chronicle-source-status'));
      const unreadRing = unread && getComputedStyle(unread).boxShadow;
      if (!unreadRing?.startsWith(status.backgroundColor)) {
        throw Error('the unread mark should stay visible with a ring matching the night palette: ' +
          JSON.stringify({ unreadRing, panel: status.backgroundColor }));
      }
      const welcome = document.querySelector('.chat-ai-welcome');
      const shadow = getComputedStyle(welcome).boxShadow.replace(/[(][^)]*[)]/g, '');
      if (!shadow.includes('inset') || shadow.includes(',')) {
        throw Error('the assistant card should avoid a clipped exterior shadow');
      }
    })()`);
    await capture("night-chronicle");
    await view.webContents.executeJavaScript(`(async () => {
      await new Promise((resolve) => setTimeout(resolve, 280));
      const composer = document.querySelector('.room-ai-composer');
      const entry = document.querySelector('.room-chronicle-toolbar > button');
      if (!composer || getComputedStyle(composer).backgroundColor !== getComputedStyle(entry).backgroundColor) {
        throw Error('the assistant question field should share the night surface palette');
      }
    })()`);
    await capture("night-ask");
    await view.webContents.executeJavaScript(`(() => {
      document.querySelector('.chat-ai-welcome-close').click();
      document.getElementById('room-life-tab-chat').click();
    })()`);
    await view.webContents.executeJavaScript(`(async () => {
      const lamp = document.querySelector('.room-rabbit-lamp');
      const floor = document.querySelector('.room-lamp-floor-light');
      const nearDesk = document.querySelector('[data-seat-zone="gameDesk3"] .scene-workstation-art');
      const warmDesk = getComputedStyle(nearDesk).filter;
      if (lamp.getAttribute('aria-pressed') !== 'true' || +getComputedStyle(floor).opacity < 0.8) throw Error('the night lamp did not emit light');
      lamp.click();
      for (let i = 0; i < 35 && +getComputedStyle(floor).opacity > 0.02; i++) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      if (lamp.getAttribute('aria-pressed') !== 'false' || +getComputedStyle(floor).opacity > 0.02 ||
        getComputedStyle(nearDesk).filter === warmDesk) throw Error('switching off did not alter the floor and desk: ' +
          JSON.stringify({lamp: lamp.getAttribute('aria-pressed'), floor: getComputedStyle(floor).opacity, warmDesk, desk: getComputedStyle(nearDesk).filter}));
    })()`);
    await capture("curtain-open");
    await view.webContents.executeJavaScript(`(async () => {
      const shade = document.querySelector('.room-curtain-control');
      const fabric = document.querySelector('.room-curtain-fabric');
      const nativeCurtain = document.querySelector('.scene-ceiling-curtain');
      const artName = new URL(nativeCurtain.src).pathname;
      if (document.querySelectorAll('.scene-ceiling-curtain').length !== 1 ||
          !fabric.contains(nativeCurtain) || !artName.includes('curtain-ceiling-v2')) {
        throw Error('the left-hand curtain must be the same fabric that moves');
      }
      await nativeCurtain.decode();
      const drawnCurtain = fabric.querySelector('.room-curtain-drawn');
      await drawnCurtain.decode();
      const track = fabric.parentElement;
      if (!track.parentElement.matches('.room-environment') || track.closest('.dynamic-weather-window')) {
        throw Error('the curtain must hang in front of the wall and window');
      }
      shade.click();
      await new Promise(requestAnimationFrame);
      const transitions = fabric.getAnimations({subtree: true}).filter((animation) => animation instanceof CSSTransition);
      for (const animation of transitions) {
        animation.pause();
        animation.currentTime = 165;
      }
      await new Promise((resolve) => setTimeout(resolve, 90));
      const midScale = new DOMMatrixReadOnly(getComputedStyle(fabric).transform).a;
      if (!(midScale > 0.34 && midScale < 0.96)) throw Error('the gathered curtain must visibly draw across the wall');
    })()`);
    await capture("curtain-mid");
    await view.webContents.executeJavaScript(`(async () => {
      const fabric = document.querySelector('.room-curtain-fabric');
      for (const animation of fabric.getAnimations({subtree: true})) {
        if (animation instanceof CSSTransition) animation.play();
      }
      const spill = document.querySelector('.room-environment-window-light[data-source="rain"]');
      const fabricScale = () => new DOMMatrixReadOnly(getComputedStyle(fabric).transform).a;
      const shadeClosed = () => {
        return fabricScale() > 0.997 && +getComputedStyle(spill).opacity < 0.02;
      };
      for (let i = 0; i < 40 && !shadeClosed(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      if (!shadeClosed()) throw Error('closing the curtain must slide over the scene and block its spill: ' +
        JSON.stringify({ curtain: document.querySelector('.room-environment').dataset.curtain,
          transform: getComputedStyle(fabric).transform, spill: getComputedStyle(spill).opacity }));
      const drawn = fabric.querySelector('.room-curtain-drawn');
      const cloth = drawn.getBoundingClientRect();
      const frame = document.querySelector('.weather-window-art').getBoundingClientRect();
      const scene = document.querySelector('.team-island').getBoundingClientRect();
      const hem = (fabric.getBoundingClientRect().bottom - frame.top) / frame.height;
      const pixels = document.createElement('canvas');
      pixels.width = drawn.naturalWidth;
      pixels.height = drawn.naturalHeight;
      const context = pixels.getContext('2d');
      context.drawImage(drawn, 0, 0);
      const edge = (x) => {
        const column = context.getImageData(Math.round(pixels.width * x), 0, 1, pixels.height).data;
        for (let y = pixels.height - 1; y >= 0; y--) {
          if (column[y * 4 + 3] > 128) return y / pixels.height;
        }
        throw Error('the closed curtain has an empty column');
      };
      if (edge(0.12) - edge(0.5) <= 0.04 || edge(0.5) - edge(0.88) <= 0.03) {
        throw Error('the visible hem must sweep upwards across the window');
      }
      const vine = document.querySelector('.weather-window-vine');
      if (cloth.top > scene.top || cloth.right < frame.right || hem < 0.747 || hem > 0.77 ||
          getComputedStyle(vine).opacity !== '0' ||
          getComputedStyle(fabric.querySelector('.room-curtain-drawn')).opacity !== '1') {
        throw Error('the closed curtain must cover the upper wall, window frame, and sill: ' +
          JSON.stringify({ cloth, frame, scene, opacity: getComputedStyle(fabric.querySelector('.room-curtain-drawn')).opacity }));
      }
      if (document.querySelector('.dynamic-weather-window button, .room-window-shade')) {
        throw Error('the window should only contain its original frame and scenery');
      }
    })()`);
    await capture("curtain");
    view.setContentSize(1650, 645);
    await view.webContents.executeJavaScript(`(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const frame = document.querySelector('.weather-window-art').getBoundingClientRect();
      const cloth = document.querySelector('.room-curtain-drawn').getBoundingClientRect();
      const scene = document.querySelector('.team-island').getBoundingClientRect();
      const track = document.querySelector('.room-curtain-fabric').getBoundingClientRect();
      const hem = (track.bottom - frame.top) / frame.height;
      if (scene.width / scene.height <= 2.2 || cloth.top > scene.top ||
          cloth.right < frame.right || hem < 0.747 || hem > 0.77) {
        throw Error('the ceiling curtain must follow the lower sill in a wide room: ' +
          JSON.stringify({ cloth, frame, scene }));
      }
    })()`);
    view.setContentSize(1360, 800);
    const curtainClick = await view.webContents.executeJavaScript(`(async () => {
      await new Promise((resolve) => setTimeout(resolve, 180));
      const curtain = document.querySelector('.room-curtain-control');
      const scene = document.querySelector('.team-island').getBoundingClientRect();
      const cloth = curtain.getBoundingClientRect();
      const point = (x, y) => ({
        x: Math.round(cloth.left + cloth.width * x),
        y: Math.round(Math.max(cloth.top, scene.top) + (cloth.bottom - Math.max(cloth.top, scene.top)) * y)
      });
      for (const [x, y] of [[0.16, 0.22], [0.52, 0.5], [0.88, 0.8]]) {
        const hit = point(x, y);
        if (!curtain.contains(document.elementFromPoint(hit.x, hit.y))) {
          throw Error('the visible curtain needs a hit area across the entire cloth');
        }
      }
      return point(0.88, 0.8);
    })()`);
    view.webContents.focus();
    view.webContents.sendInputEvent({ type: "mouseMove", ...curtainClick });
    view.webContents.sendInputEvent({
      type: "mouseDown",
      button: "left",
      clickCount: 1,
      ...curtainClick,
    });
    view.webContents.sendInputEvent({
      type: "mouseUp",
      button: "left",
      clickCount: 1,
      ...curtainClick,
    });
    await view.webContents.executeJavaScript(`(async () => {
      const shade = document.querySelector('.room-curtain-control');
      const plant = document.querySelector('.room-plant');
      const track = document.querySelector('.room-curtain-track');
      const fabric = track.querySelector('.room-curtain-fabric');
      const vine = document.querySelector('.weather-window-vine');
      const fullyOpen = () =>
        fabric.getBoundingClientRect().width < track.getBoundingClientRect().width * 0.3 &&
        getComputedStyle(fabric.querySelector('.room-curtain-drawn')).opacity === '0' &&
        getComputedStyle(fabric.querySelector('.scene-ceiling-curtain')).opacity === '1' &&
        getComputedStyle(vine).opacity === '1';
      for (let i = 0; i < 40 && !fullyOpen(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 24));
      }
      if (!fullyOpen() || shade.getAttribute('aria-label') !== '拉上窗帘') throw Error('the original curtain did not retract');
      plant.click();
      const animatedLeaves = plant.querySelector('.room-plant-leaves').getAnimations().some((animation) => animation.constructor.name === 'Animation');
      if (!animatedLeaves || plant.querySelector('.room-plant-pot').getAnimations().length) throw Error('plant motion must keep the pot on the ground');
      await new Promise((resolve) => setTimeout(resolve, 530));
    })()`);
    await capture("lamp-off");
    await view.webContents.executeJavaScript("document.querySelector('.room-rabbit-lamp').click()");
    const greetPoint = await view.webContents.executeJavaScript(`(async () => {
      const waitFor = async (selector) => {
        for (let i = 0; i < 180; i++) {
          const element = document.querySelector(selector);
          if (element) return element;
          await new Promise((resolve) => setTimeout(resolve, 40));
        }
        throw Error(selector + ' · ' + document.body.innerText.slice(0, 220));
      };
      await waitFor('[data-shared-game="true"]');
      await waitFor('.scene-workstation-screen.gaming .scene-workstation-screen-content');
      if (document.querySelector('.room-desk-game-token')) {
        throw Error('the game belongs on the monitor without a separate desk badge');
      }
      const mood = await waitFor('summary[aria-label="房间氛围"]');
      mood.click();
      Array.from(document.querySelectorAll('.room-mood-options button')).find((button) => button.textContent === '雨夜开黑').click();
      await waitFor('[data-room-mood="rain"] .weather-scene-light_rain.weather-phase-night');
      const groundBall = await waitFor('[aria-label="捡起软球"][data-possession="ground"]');
      const groundStart = groundBall.getBoundingClientRect().x;
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (Math.abs(groundBall.getBoundingClientRect().x - groundStart) < 2) throw Error('the ball should roll loosely before pickup');
      groundBall.click();
      await waitFor('.room-ball[data-possession="rolling"]');
      const ball = await waitFor('[aria-label="投软球"][data-possession="held"]');
      const guide = await waitFor('.room-ball-guide');
      const accessibleGuide = document.getElementById(ball.getAttribute('aria-describedby'));
      const guideDots = [...guide.querySelectorAll('.room-ball-guide-dot')];
      if (guide.textContent.trim() || !accessibleGuide?.matches('.sr-only') ||
          !ball.hasAttribute('data-ready') || guideDots.length !== 7 ||
          !guide.querySelector('.room-ball-guide-pull').getAnimations().length ||
          !guideDots.every((dot) => dot.getAnimations().length)) {
        throw Error('pickup must demonstrate pull and arc with motion, with guidance text only for accessibility');
      }
      const box = ball.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const sprite = (await waitFor('[data-toss-local] .room-character-sprite')).getBoundingClientRect();
      if (x < sprite.x + sprite.width / 2 || x > sprite.right + 12 || y < sprite.y || y > sprite.bottom) {
        throw Error('the ball should be held next to the local character');
      }
      // Synthetic PointerEvents do not register a physical pointer with Chromium.
      ball.setPointerCapture = () => undefined;
      const pointer = (type, dx = 0, dy = 0) => ball.dispatchEvent(new PointerEvent(type, {
        isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0, bubbles: true,
        clientX: x + dx, clientY: y + dy,
      }));
      pointer('pointerdown');
      pointer('pointermove', 54, 28);
      const target = await waitFor('.room-ball-target');
      if (target.textContent.trim() || document.querySelectorAll('.room-ball-path-dot').length !== 10 ||
          document.querySelector('.room-ball-guide')) {
        throw Error('the demo must yield to the real trajectory and target ring during the drag');
      }
      const center = (rect) => [rect.left + rect.width / 2, rect.top + rect.height / 2];
      const preview = [...document.querySelectorAll('.room-ball-path-dot')].map((dot) => center(dot.getBoundingClientRect()));
      const pulled = ball.querySelector('.room-ball-art').getBoundingClientRect();
      if (pulled.x < x + 13 || !ball.dataset.wind) throw Error('grabbing the ball must move the hand');
      pointer('pointerup', 54, 28);
      const flight = await waitFor('.room-ball-flight:not([hidden])');
      if (document.querySelector('.room-ball-guide')) throw Error('the guide must clear when the ball is thrown');
      if (document.documentElement.hasAttribute('data-fixture-toss-echo')) throw Error('the ball must leave the hand before the server replies');
      const arm = await waitFor('[data-throwing-peer="local"]');
      if (!arm.getAnimations().length) throw Error('the character must swing its throwing arm');
      const frames = flight.getAnimations()[0].effect.getKeyframes();
      const surface = flight.parentElement;
      const bounds = surface.getBoundingClientRect();
      const probe = surface.appendChild(document.createElement('span'));
      probe.style.cssText = 'position: absolute; visibility: hidden';
      const framePoint = (index) => {
        probe.style.transform = frames[index].transform;
        const matrix = new DOMMatrixReadOnly(getComputedStyle(probe).transform);
        return [bounds.left + matrix.m41, bounds.top + matrix.m42];
      };
      const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (distance(framePoint(0), center(pulled)) > 2) throw Error('the flight must start at the pulled ball');
      if (preview.some((point, index) => distance(framePoint(2 * (index + 1)), point) > 2)) {
        throw Error('the flight must follow the visible aim points');
      }
      const friend = document.querySelector('[data-toss-peer="friend"] .room-character-sprite').getBoundingClientRect();
      const [hitX, hitY] = framePoint(frames.length - 1);
      probe.remove();
      if (hitX < friend.left || hitX > friend.right || hitY < friend.top + friend.height * 0.4 ||
          hitY > friend.top + friend.height * 0.75) throw Error('the ball must land on the character body');
      const hasKnock = (text) => Array.from(document.querySelectorAll('.chat-system-message'))
        .some((message) => message.textContent.trim() === text);
      if (hasKnock('你敲了敲 朋友')) throw Error('the sending knock must wait for the impact');
      for (let i = 0; i < 15 && !document.documentElement.hasAttribute('data-fixture-toss-echo'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 24));
      }
      if (document.querySelectorAll('.room-ball-flight').length !== 1) throw Error('the echoed toss must not launch a second local ball');
      await waitFor('[data-ball-hit="friend"]');
      for (let i = 0; i < 18 && !hasKnock('你敲了敲 朋友'); i++) {
        await new Promise((resolve) => setTimeout(resolve, 24));
      }
      if (!hasKnock('你敲了敲 朋友')) throw Error('the impact must name the target in chat');
      await waitFor('.room-ball[data-possession="ground"]');
      window.dispatchEvent(new Event('fixture-toss'));
      await waitFor('[data-ball-hit="local"]');
      if (!hasKnock('朋友 敲了敲你')) throw Error('receiving a ball impact must show a knock in chat');
      (await waitFor('[aria-label="朋友的互动与音量"]')).click();
      const greet = await waitFor('[aria-label="向朋友打招呼"]');
      await new Promise((resolve) => setTimeout(resolve, 260));
      const rect = greet.getBoundingClientRect();
      const point = { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
      if (!greet.contains(document.elementFromPoint(point.x, point.y))) {
        throw Error('the greeting button must receive a real click');
      }
      return point;
    })()`);
    view.webContents.focus();
    view.webContents.sendInputEvent({ type: "mouseMove", ...greetPoint });
    view.webContents.sendInputEvent({
      type: "mouseDown",
      button: "left",
      clickCount: 1,
      ...greetPoint,
    });
    view.webContents.sendInputEvent({
      type: "mouseUp",
      button: "left",
      clickCount: 1,
      ...greetPoint,
    });
    await view.webContents.executeJavaScript(`(async () => {
      const waitFor = async (selector) => {
        for (let i = 0; i < 90; i++) {
          const element = document.querySelector(selector);
          if (element) return element;
          await new Promise((resolve) => setTimeout(resolve, 24));
        }
        throw Error(selector);
      };
      await waitFor('.room-character-greeting img[src*="hello-sparkles"]');
      if (document.documentElement.hasAttribute('data-fixture-greeting-echo')) {
        throw Error('the sender must see the wave before the server echo');
      }
      if (document.querySelectorAll('.room-character-greeting').length !== 2) throw Error('greeting endpoints');
      await waitFor('.room-character-greeting[data-side="left"]');
      await waitFor('.room-character-greeting[data-side="right"]');
      const waves = [...document.querySelectorAll('.room-character-greeting')];
      const isVisible = (wave) => Number(getComputedStyle(wave).opacity) > 0.6 && wave.offsetWidth > 0;
      const deadline = performance.now() + 1_200;
      while (!waves.every(isVisible) && performance.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 24));
      }
      if (!waves.every(isVisible)) throw Error('wave not visible: ' + JSON.stringify(waves.map((wave) => ({
        side: wave.dataset.side,
        opacity: getComputedStyle(wave).opacity,
        animation: wave.getAnimations().map(({ currentTime, playState }) => ({ currentTime, playState })),
      }))));
      if (!waves.every((wave) => wave.closest('.room-character-sprite').getAnimations()
        .some((animation) => animation.effect.getKeyframes().some(({ rotate }) => Math.abs(parseFloat(rotate)) >= 9)))) {
        throw Error('both characters must turn toward each other as they wave');
      }
      window.dispatchEvent(new CustomEvent('fixture-greeting', { detail: false }));
      const toast = await waitFor('.toast-title');
      if (toast.textContent !== '朋友 向你打招呼') throw Error('the addressed friend must see an in-app greeting');
      window.dispatchEvent(new CustomEvent('fixture-greeting', { detail: true }));
      const native = JSON.parse(document.documentElement.dataset.fixtureNativeNotice ?? '{}');
      if (native.title !== '朋友 向你打招呼' || native.room?.kind !== 'presence' || native.room.id !== 'main') {
        throw Error('a background recipient must get the Windows notification payload');
      }
    })()`);
    await capture("");
    view.setContentSize(500, 740);
    await view.webContents.executeJavaScript(`(async () => {
      // Keep the narrow scene test independent of the fixture's desktop chrome.
      const scene = document.querySelector('.team-island');
      const roomColumn = scene.parentElement;
      const canvas = document.createElement('div');
      canvas.style.cssText = 'position: fixed; inset: 0; z-index: 10';
      document.body.appendChild(canvas);
      canvas.appendChild(scene);
      try {
        await new Promise((resolve) => setTimeout(resolve, 250));
        for (const selector of ['.room-rabbit-lamp', '.room-plant', '.room-curtain-control']) {
          const button = document.querySelector(selector);
          const {x, y, width, height} = button.getBoundingClientRect();
          const isCurtain = selector === '.room-curtain-control';
          const hit = document.elementFromPoint(x + width * (isCurtain ? 0.28 : 0.5), Math.max(0, y) + height * 0.5);
          if (!button.contains(hit)) throw Error('narrow room control cannot be reached: ' + selector +
            ' · ' + JSON.stringify({x, y, width, height, hit: hit?.className}));
        }
      } finally {
        roomColumn.appendChild(scene);
        canvas.remove();
      }
    })()`);
    view.setContentSize(1360, 800);
    await checkGameLibrary();
    await view.loadFile(path.join(outDir, "room-life.html"), {
      query: { previewDate: "2027-09-15T11:10:00Z" },
    });
    await view.webContents.capturePage();
    const calendarPoint = await view.webContents.executeJavaScript(`(async () => {
      let tip;
      for (let i = 0; i < 120 && !(tip = document.querySelector('.room-date-calendar-tooltip')); i++)
        await new Promise((resolve) => setTimeout(resolve, 40));
      if (!tip?.textContent.trim().endsWith(' · 中秋')) throw Error('festival is missing from the calendar tooltip');
      const plate = document.querySelector('.room-festival-prop[data-prop="mooncake-plate"].is-desk img');
      const boxes = document.querySelector('.room-festival-prop[data-prop="mid-autumn"].is-shelf img');
      if (!plate || !boxes) throw Error('Mid-Autumn room decorations are missing');
      await Promise.all([plate.decode(), boxes.decode()]);
      const { x, y, width, height } = tip.closest('.room-date-calendar').getBoundingClientRect();
      return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
    })()`);
    view.webContents.sendInputEvent({ type: "mouseMove", ...calendarPoint });
    await view.webContents.executeJavaScript(`(async () => {
      const tip = document.querySelector('.room-date-calendar-tooltip');
      for (let i = 0; i < 45 && Number(getComputedStyle(tip).opacity) < 0.9; i++)
        await new Promise((resolve) => setTimeout(resolve, 25));
      if (Number(getComputedStyle(tip).opacity) < 0.9) throw Error('calendar tooltip did not appear on hover');
    })()`);
    await capture("festival-calendar");
    console.log(
      "晴天、黄昏和雨夜光照与界面对比度、门边阴影、窗帘、兔子灯、盆栽、软球、挥手和回忆柜通过",
    );
  } catch (error) {
    console.error(error);
    exitCode = 1;
  } finally {
    view?.destroy();
    app.exit(exitCode);
  }
});
