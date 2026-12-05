/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, console, process, setTimeout, clearTimeout */
const { app, BrowserWindow } = require("electron");
const path = require("node:path"),
  fs = require("node:fs/promises"),
  os = require("node:os");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "screen-forwarding");
const deadline = setTimeout(() => app.exit(1), 35000);
app.whenReady().then(async () => {
  const checkLocalFirstFrame = process.argv.includes("--local-first-frame");
  const view = new BrowserWindow({
    show: !checkLocalFirstFrame,
    width: 820,
    height: 560,
    title: "上号 · 远端屏幕放大检查",
    webPreferences: { backgroundThrottling: false, offscreen: checkLocalFirstFrame },
  });
  try {
    const file = path.join(__dirname, "visual/detached-screen-share.html").replaceAll("\\", "/");
    if (checkLocalFirstFrame) {
      for (const [mode, timing] of [
        ["anchored", 100],
        ["anchored", 670],
        ["fallback", 670],
      ]) {
        await view.loadURL(
          `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5173"}/@fs/${file}?localFirstFrame=${mode}`,
        );
        await view.webContents.capturePage();
        const result = await view.webContents.executeJavaScript(
          `(async () => {
          const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));
          const waitFor = async (read, failure) => {
            for (let attempt = 0; attempt < 100; attempt++) {
              const value = read();
              if (value) return value;
              await pause(20);
            }
            throw Error(failure);
          };
          const entrances = [];
          document.addEventListener('animationstart', (event) => {
            if (event.target.matches('.screen-share-panel')) entrances.push(event.animationName);
          });
          const start = await waitFor(() => document.querySelector('#fixture-start-local'), 'fixture did not load');
          start.click();
          const panel = await waitFor(() => document.querySelector('.screen-share-panel'), 'missing preview panel');
          const shell = panel.querySelector('.screen-share-video-shell');
          if (!panel.classList.contains('is-awaiting-frame')) throw Error('missing first-frame placeholder');
          await pause(${timing});
          if (shell.getAttribute('aria-busy') !== 'true') throw Error('the fixture released the frame early');
          document.querySelector('#fixture-first-frame').click();
          await waitFor(() => panel.classList.contains('has-presented-frame'), 'preview did not reveal its first frame');
          const placeholder = getComputedStyle(shell, '::before');
          if (placeholder.transitionProperty !== 'opacity') throw Error('the placeholder cuts to the first frame');
          await pause(600);
          const expected = ${JSON.stringify(mode === "anchored" ? "screen-share-source-unfold" : "screen-share-arrive")};
          if (entrances.length !== 1 || entrances[0] !== expected)
            throw Error('the preview entrance replayed: ' + JSON.stringify(entrances));
          if (getComputedStyle(panel).opacity !== '1' || getComputedStyle(shell, '::before').opacity !== '0')
            throw Error('the preview did not settle after the first frame');
          return { entrance: entrances[0], firstFrameDelay: ${timing} };
        })()`,
          true,
        );
        console.log(JSON.stringify(result));
      }
      clearTimeout(deadline);
      view.destroy();
      app.quit();
      return;
    }
    await view.loadURL(
      `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5173"}/@fs/${file}?screenViewerSession=fixture-share`,
    );
    const result = await view.webContents.executeJavaScript(
      `(async()=>{
      const pause=ms=>new Promise(r=>setTimeout(r,ms));
      for(let i=0;i<100;i++){
        const error=document.querySelector('#fixture-error')?.textContent;if(error)throw Error(error);
        const video=document.querySelector('.screen-share-viewer-page video');
        const panel=document.querySelector('.screen-share-panel');
        const preview=panel?.querySelector('video');
        if(preview?.readyState>=2&&!panel.classList.contains('has-presented-frame')) {
          if(!document.querySelector('.screen-share-waiting'))throw Error('missing inline waiting status');
          await pause(70);
          if(!panel.classList.contains('has-presented-frame'))throw Error('decoded preview remained covered');
        }
        if(video&&video.videoWidth>0&&video.currentTime>.3){
          if(document.querySelector('#fixture-close-signals').textContent!=='0')throw Error('strict mode mount closed the viewer');
          const action=panel?.querySelector('button[aria-label="在独立窗口中观看"]');
          if(!action||action.disabled)throw Error('detach action unavailable');
          const bounds=action.getBoundingClientRect();
          if(!action.contains(document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2)))throw Error('detach action is covered');
          action.click();await pause(40);
          if(document.querySelector('#fixture-open-count').textContent!=='1')throw Error('detach callback was not invoked');
          const before=video.currentTime;await pause(250);
          if(video.currentTime>before){
            const old=video.srcObject;document.querySelector('#fixture-restart').click();
            for(let retry=0;retry<80;retry++){
              const error=document.querySelector('#fixture-error')?.textContent;if(error)throw Error(error);
              if(video.srcObject!==old&&video.videoWidth>0&&video.currentTime>.3)return {passed:true,width:video.videoWidth,height:video.videoHeight,framesAdvancing:true,forwardedRemoteTrack:true,replacementTransportDecoded:true,inlinePreviewVisible:true,detachAction:true};
              await pause(100);
            }
            throw Error('replacement publisher did not recover enlarged viewing');
          }
        }
        await pause(150);
      }
      throw Error('enlarged viewer did not decode advancing remote frames');
    })()`,
      true,
    );
    await fs.writeFile(
      path.join(os.tmpdir(), "shanghao-screen-forwarding-result.json"),
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result));
    clearTimeout(deadline);
    view.destroy();
    app.quit();
  } catch (error) {
    console.error(error);
    clearTimeout(deadline);
    app.exit(1);
  }
});
