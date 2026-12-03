/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, process, console, setTimeout, clearTimeout */
const { app, BrowserWindow } = require("electron");
const { writeFileSync } = require("node:fs");
const path = require("node:path");

require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "about-maintenance");
const timeout = setTimeout(() => app.exit(1), 25000);

app.whenReady().then(async () => {
  const view = new BrowserWindow({
    width: 1120,
    height: 940,
    show: false,
    webPreferences: { backgroundThrottling: false, offscreen: true },
  });
  view.webContents.setFrameRate(60);
  view.webContents.startPainting();
  let exitCode = 0;
  view.webContents.on("console-message", (event) => {
    if (event.level === "error") console.error(event.message);
  });
  try {
    const fixture = path.join(__dirname, "fixtures/about-maintenance.html").replaceAll("\\", "/");
    await view.loadURL(
      `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5173"}/@fs/${fixture}`,
    );
    const sectionTimings = await view.webContents.executeJavaScript(`(async () => {
      const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const waitFor = async (read, message) => {
        for (let step = 0; step < 100; step++) {
          const value = read();
          if (value) return value;
          await pause(30);
        }
        throw new Error(message);
      };
      const nav = await waitFor(() => document.querySelector('nav'), 'settings navigation missing');
      const grid = await waitFor(() => document.querySelector('.about-maintenance-grid'), 'legacy diagnostics link no longer opens About');
      const action = document.documentElement.dataset;
      const button = (label, scope = grid) => [...scope.querySelectorAll('button')].find((element) => element.textContent.trim() === label);
      const [logs, storage] = [...grid.querySelectorAll('article')].map((element) => element.getBoundingClientRect());
      assert(logs.top === storage.top && logs.right <= storage.left, 'maintenance cards do not share the desktop row');
      assert(!nav.textContent.includes('诊断'), 'obsolete sidebar section still visible');
      assert(!action.inspected && !action.exported, 'opening About starts maintenance work');
      assert(!action.externalUrl, 'opening About launched an external link');
      const productActions = [...document.querySelectorAll('.about-product-actions button')];
      assert(productActions.map((action) => action.textContent.trim()).join('|') === '官方网站|检查更新', 'About should show only the website and update actions');

      button('导出日志').click();
      await waitFor(() => action.exported, 'export did not receive the renderer snapshot');
      await waitFor(() => !button('导出日志')?.disabled && button('导出日志'), 'export remained busy');

      button('安全重置').click();
      assert(action.confirmed && !action.reset, 'reset skipped confirmation');
      action.allowReset = 'true';
      button('安全重置').click();
      await waitFor(() => action.reset, 'confirmed reset did not call the settings API');

      button('查看占用').click();
      const dialog = await waitFor(() => document.querySelector('dialog[open]'), 'storage dialog missing');
      await waitFor(() => dialog.textContent.includes('2.00 GB') && dialog.textContent.includes('4.0 MB'), 'storage usage did not render');
      assert(grid.querySelector('article[aria-label="存储管理"]').getBoundingClientRect().height === storage.height, 'storage dialog pushed the page');
      assert(dialog.textContent.includes('30 天') && dialog.textContent.includes('60 天'), 'retention thresholds are not visible');
      assert(dialog.textContent.includes('上号素材尚未安装'), 'optional studio status missing');
      assert(dialog.querySelector('input[type=checkbox]:checked'), 'automatic cleanup should be on by default');
      button('30 天闲置', dialog).click();
      await waitFor(() => action.inspected === 'idle' && dialog.textContent.includes('这批检查未发现'), 'idle check did not show the empty result');
      button('手动选择', dialog).click();
      await waitFor(() => action.inspected === 'manual' && dialog.querySelector('section input'), 'manual choice did not find the available candidate');
      dialog.querySelector('section input').click();
      await waitFor(() => !button('清理所选', dialog)?.disabled, 'candidate could not be selected');
      button('清理所选', dialog).click();
      await waitFor(() => button('取消', dialog), 'cleanup confirmation missing');
      button('取消', dialog).click();
      assert(!action.cleaned, 'canceling cleanup still deleted files');
      await waitFor(() => button('清理所选', dialog), 'cancel did not restore the scan');
      button('清理所选', dialog).click();
      await waitFor(() => button('确认清理', dialog), 'cleanup confirmation missing on retry');
      button('确认清理', dialog).click();
      await waitFor(() => action.cleaned === 'temporary' && action.cleanupMode === 'manual' && dialog.textContent.includes('释放 4.0 MB') && dialog.textContent.includes('0.0 MB'), 'cleanup did not refresh usage and show feedback');
      dialog.querySelector('input[type=checkbox]').click();
      await waitFor(() => action.automatic === 'false', 'automatic cleanup toggle did not save');
      await waitFor(() => !dialog.querySelector('[aria-label="关闭存储管理"]').disabled, 'dialog remained busy');
      dialog.querySelector('[aria-label="关闭存储管理"]').click();
      await waitFor(() => !document.querySelector('dialog[open]'), 'storage dialog did not close');
      button('安装上号素材', document).click();
      await waitFor(() => action.installed && button('打开上号素材', document), 'optional studio did not install');
      button('查看占用').click();
      const installedDialog = await waitFor(() => document.querySelector('dialog[open]')?.querySelector('dt') && document.querySelector('dialog[open]'), 'installed storage dialog missing');
      assert([...installedDialog.querySelectorAll('dt')].some((name) => name.textContent === '上号素材'), 'installed studio occupancy missing');
      assert(installedDialog.querySelector('section input'), 'installed studio missing from explicit cleanup');
      const isAbout = () => button('关于上号', nav).getAttribute('aria-current') === 'page';
      const choice = (title) => [...installedDialog.querySelectorAll('section label')].find((row) => row.textContent.includes(title))?.querySelector('input');
      const confirmCleanup = async () => {
        const selected = await waitFor(() => !button('清理所选', installedDialog)?.disabled && button('清理所选', installedDialog), 'chosen item could not be cleaned');
        selected.click();
        (await waitFor(() => button('确认清理', installedDialog), 'confirmation did not open in storage')).click();
      };
      action.modelBusy = 'true';
      button('选择模型', installedDialog).click();
      await waitFor(() => choice('均衡识别') && installedDialog.textContent.includes('AI 正在工作'), 'busy AI did not explain why model cleanup is disabled');
      assert(isAbout() && installedDialog.open && choice('均衡识别').disabled, 'model choice navigated away or ignored active AI');
      action.modelBusy = 'false';
      button('重新检查', installedDialog).click();
      (await waitFor(() => choice('均衡识别') && !choice('均衡识别').disabled && choice('均衡识别'), 'model cleanup did not become available')).click();
      await confirmCleanup();
      await waitFor(() => action.modelRemoved === 'qwen3-asr-0.6b-force:delete' && installedDialog.textContent.includes('已清理 1 个模型') && installedDialog.textContent.includes('1.00 GB'), 'model cleanup did not update the dialog');
      assert(isAbout() && installedDialog.open && !choice('均衡识别') && choice('时间对齐'), 'model cleanup did not preserve the unselected model');
      button('选择录音', installedDialog).click();
      (await waitFor(() => choice('周六开黑') && !choice('周六开黑').disabled && choice('周六开黑'), 'recording list did not open in storage')).click();
      await confirmCleanup();
      await waitFor(() => action.recordingsRecycled === 'fixture-0.m4a' && installedDialog.textContent.includes('1 条录音已移入回收站'), 'the selected recording was not recycled');
      assert(isAbout() && installedDialog.open && !choice('周六开黑') && choice('周日聊天'), 'recording cleanup navigated away or touched the unselected recording');
      installedDialog.querySelector('[aria-label="关闭存储管理"]').click();
      await waitFor(() => !installedDialog.open, 'storage did not close');

      const names = ['账号', '通用', '语音', '快捷消息', '录音库', 'AI 功能', '关于上号'];
      const timings = [];
      for (let pass = 0; pass < 2; pass++) {
        for (const name of names) {
          const target = button(name, nav);
          const started = performance.now();
          target.click();
          await waitFor(() => target.isConnected && target.getAttribute('aria-current') === 'page' && document.querySelector('.settings-section-motion:not([hidden]) :is(h2,h3)'), 'missing content for ' + name);
          await new Promise((resolve) => requestAnimationFrame(() => resolve()));
          timings.push({ name, pass, firstFrameMs: Math.round(performance.now() - started) });
          await pause(160);
        }
      }
      return timings;
    })()`);
    if (process.env.SHANGHAO_TEST_SCREENSHOT) {
      await view.webContents.executeJavaScript(`(async () => {
        await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
        await new Promise((resolve) => setTimeout(resolve, 400));
      })()`);
      writeFileSync(
        process.env.SHANGHAO_TEST_SCREENSHOT,
        (await view.webContents.capturePage()).toPNG(),
      );
    }
    view.setContentSize(480, 940);
    await view.webContents.executeJavaScript(`(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      const [logs, storage] = [...document.querySelectorAll('.about-maintenance-grid article')].map((element) => element.getBoundingClientRect());
      if (logs.bottom > storage.top || storage.right > innerWidth) throw new Error('maintenance cards do not stack inside the narrow window');
      const actions = [...document.querySelectorAll('.about-product-actions button')];
      if (actions.some((element) => element.getBoundingClientRect().right > innerWidth))
        throw new Error('About actions overflow the narrow window');
    })()`);
    if (process.env.SHANGHAO_TEST_NARROW_SCREENSHOT) {
      await view.webContents.executeJavaScript(
        `(async () => {
          document.querySelector('.about-maintenance-grid').scrollIntoView({ block: 'center' });
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        })()`,
      );
      writeFileSync(
        process.env.SHANGHAO_TEST_NARROW_SCREENSHOT,
        (await view.webContents.capturePage()).toPNG(),
      );
    }
    console.log(JSON.stringify({ maintenance: "wide and narrow passed", sectionTimings }));
  } catch (error) {
    console.error(error);
    exitCode = 1;
  } finally {
    clearTimeout(timeout);
    view.destroy();
    app.exit(exitCode);
  }
});
