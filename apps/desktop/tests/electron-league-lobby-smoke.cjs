/* global require, __dirname, process, console, setTimeout, clearTimeout */
/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
app.disableHardwareAcceleration();
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "league-lobby");
const deadline = setTimeout(() => app.exit(1), 25000);
const captureRect = { x: 32, y: 32, width: 112, height: 67 };

app.whenReady().then(async () => {
  const view = new BrowserWindow({
    show: false,
    width: 420,
    height: 300,
    webPreferences: { offscreen: true, backgroundThrottling: false },
  });
  try {
    const file = path.join(__dirname, "visual/league-lobby.html").replaceAll("\\", "/");
    await view.loadURL(
      `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5173"}/@fs/${file}`,
    );
    await view.webContents.executeJavaScript(`(async()=>{
      const pause = () => new Promise(resolve => setTimeout(resolve, 50));
      const monitor = () => document.querySelector('.scene-game-monitor-content');
      const artwork = () => document.querySelector('.scene-game-screenshot');
      const badge = () => document.querySelector('.scene-game-identity');
      const detail = () => document.querySelector('.scene-game-phase')?.textContent;
      const slots = () => [...monitor().querySelectorAll('.scene-league-lobby-slots > span')];
      const occupied = () => slots().filter(slot => slot.dataset.occupied === 'true').length;
      const check = (value, message) => { if (!value) throw Error(message); };
      const click = async text => {
        [...document.querySelectorAll('button')].find(el => el.textContent === text).click();
        await pause();
      };

      for (let attempt = 0; attempt < 100 && !artwork(); attempt++) {
        await pause();
      }
      const still = artwork();
      await still?.decode();
      check(still?.naturalWidth === 640 && still?.naturalHeight === 400 && /league-aram\\.webp/.test(still.src), 'ARAM artwork did not load');
      check(monitor()?.querySelectorAll('img').length === 1, 'extra image inside monitor');
      check(badge()?.firstElementChild.textContent === '大乱斗', 'missing visible ARAM mode');
      check(detail() === '房间中 · 1/5', 'missing visible party detail');
      check(slots().length === 5 && occupied() === 1, 'ARAM seats did not reflect the room');

      await click('two');
      check(detail() === '房间中 · 2/5', 'party detail failed to update');
      check(occupied() === 2, 'an additional seat did not light up');
      await click('ready');
      check(detail().includes('等待确认'), 'ready status missing');
      await click('queue');
      check(detail().includes('排队中'), 'queue status missing');
      await click('game');
      check(artwork() === still, 'image remounted when game session changed');
      await artwork().decode();
      const matchArt = artwork().src;
      check(matchArt.endsWith('/league.webp') && slots().length === 0, 'waiting artwork or seats carried into the match');
      check(detail() === '开局 18 分钟', 'missing game minutes');
      for (let i = 0; i < 80 && detail() !== '开局 19 分钟'; i++) await pause();
      check(detail() === '开局 19 分钟', 'game minutes did not advance without a new snapshot');
      check(artwork().src === matchArt, 'minute rollover changed the artwork');
      for (const [button, name, asset, capacity, count] of [
        ['create-solo', '单双排', 'league-solo-duo', 2, 0],
        ['solo', '单双排', 'league-solo-duo', 2, 1], ['flex', '灵活组排', 'league-flex', 5, 2],
        ['urf', '无限火力', 'league-urf', 5, 2], ['custom', '自定义', 'league-custom', 5, 2],
        ['lobby', '英雄联盟', 'league-lobby', 5, 2],
      ]) {
        await click(button);
        await artwork().decode();
        check(artwork().src.endsWith('/' + asset + '.webp') &&
          badge().firstElementChild.textContent === name, button + ' art or badge is wrong');
        check(slots().length === capacity && occupied() === count, button + ' has the wrong open/occupied seats');
        const frame = document.getElementById('monitor');
        for (const [width, height] of [[112, 67], [75, 45]]) {
          Object.assign(frame.style, { width: width + 'px', height: height + 'px' });
          check([...badge().children].every(line => line.clientWidth >= line.scrollWidth),
            button + ' text is clipped at ' + width + 'px');
          check(slots().every(slot => {
            const box = slot.getBoundingClientRect();
            return box.width >= 10 && box.height >= 10 && box.bottom <= badge().getBoundingClientRect().top;
          }), button + ' seats overlap the label or are too small at ' + width + 'px');
          const player = monitor().querySelector('.scene-league-lobby-player');
          const empty = monitor().querySelector('.scene-league-lobby-empty');
          if (player && empty) {
            check(player.querySelector('circle') && getComputedStyle(player).fill !== 'none' &&
              !empty.querySelector('circle') && parseFloat(getComputedStyle(empty).strokeWidth) >= 3 &&
              getComputedStyle(player.parentElement).backgroundImage !== getComputedStyle(empty.parentElement).backgroundImage,
              button + ' occupied and empty seats should differ in shape and brightness');
          }
        }
        Object.assign(frame.style, { width: '112px', height: '67px' });
      }
    })()`);

    const firstFrame = await view.webContents.capturePage(captureRect);
    await new Promise((resolve) => setTimeout(resolve, 750));
    const secondFrame = await view.webContents.capturePage(captureRect);
    if (!firstFrame.toBitmap().equals(secondFrame.toBitmap())) {
      throw new Error("Static monitor image changed in Electron");
    }

    const preview = process.env.SHANGHAO_GAME_MONITOR_PREVIEW;
    if (preview) {
      await fs.writeFile(preview, secondFrame.toPNG());
      const { dir, name, ext } = path.parse(preview);
      for (const variant of ["create-solo", "solo", "flex", "aram"]) {
        await view.webContents.executeJavaScript(`(async () => {
          [...document.querySelectorAll('button')].find(el => el.textContent === '${variant}').click();
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          await document.querySelector('.scene-game-screenshot').decode();
        })()`);
        const image = await view.webContents.capturePage(captureRect);
        await fs.writeFile(path.join(dir, name + "-" + variant + ext), image.toPNG());
      }
    }

    await view.webContents.executeJavaScript(`(async()=>{
      const click = async text => {
        [...document.querySelectorAll('button')].find(el => el.textContent === text).click();
        await new Promise(resolve => setTimeout(resolve, 80));
      };
      await click('unknown');
      const fallback = document.querySelector('.scene-game-screenshot');
      await fallback.decode();
      if (!/unknown\\.webp/.test(fallback.src) ||
          document.querySelector('.scene-game-identity')?.textContent !== '未收录的游戏') {
        throw Error('unknown games need generated fallback and original name');
      }
    })()`);
    console.log(
      JSON.stringify({ waitingSeats: true, sixLobbyScenes: true, elapsedMinutes: true, static: true, fallback: true }),
    );
    clearTimeout(deadline);
    view.destroy();
    app.quit();
  } catch (error) {
    console.error(error);
    clearTimeout(deadline);
    view.destroy();
    app.exit(1);
  }
});
