/* eslint-disable @typescript-eslint/no-require-imports */
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const assert = require("node:assert/strict");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "asset-review-door");

app.whenReady().then(async () => {
  const view = new BrowserWindow({ show: false, width: 1280, height: 900 });
  try {
    await view.loadFile(path.join(app.getPath("desktop"), "上号素材审核", "index.html"));
    const result = await view.webContents.executeJavaScript(`(async () => {
      for (const name of ['房间环境底图', '兔子灯', '墙边盆栽']) {
        const preview = document.querySelector('[aria-label="放大并审核' + name + '"] img');
        if (!preview) throw new Error('room asset preview missing: ' + name);
        await preview.decode();
        if (!preview.naturalWidth) throw new Error('room asset preview did not decode: ' + name);
      }
      const button = document.querySelector('[aria-label="放大并审核离开区 · 门"]');
      if (!button) throw new Error('door preview missing');
      const inspect = (container) => {
        const door = container.querySelector('.review-door');
        const images = [...door.querySelectorAll('img')];
        const bounds = door.getBoundingClientRect();
        const parent = container.getBoundingClientRect();
        return {
          position: getComputedStyle(door).position,
          imagePositions: images.map((image) => getComputedStyle(image).position),
          clipped: getComputedStyle(images[1]).clipPath !== 'none',
          contained: bounds.left >= parent.left && bounds.right <= parent.right &&
            bounds.top >= parent.top && bounds.bottom <= parent.bottom,
        };
      };
      const card = inspect(button);
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const enlarged = document.querySelector('.review-enlarged');
      return { card, enlarged: inspect(enlarged) };
    })()`);
    for (const preview of [result.card, result.enlarged]) {
      assert.equal(preview.position, "relative");
      assert.deepEqual(preview.imagePositions, ["absolute", "absolute"]);
      assert.equal(preview.clipped, true);
      assert.equal(preview.contained, true);
    }
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    view.destroy();
    app.exit(process.exitCode || 0);
  }
});
/* global require, console, process */
