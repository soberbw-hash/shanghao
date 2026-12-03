/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, console, process, setTimeout, clearTimeout */
const { app, BrowserWindow, ipcMain } = require("electron");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { setTimeout: wait } = require("node:timers/promises");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "assistant-motion");
require("tsx/cjs");
const { registerAssistantDictationIpc } = require("../src/main/assistant-dictation-ipc.ts");
const { IPC_CHANNELS } = require("../../../packages/shared/src/constants/ipc.ts");
const { ASSISTANT_DICTATION } = require("../../../packages/shared/src/constants/assistant-dictation.ts");
app.setAppUserModelId("com.sober.shanghao.assistant-test");
const reduced = process.argv.includes("--reduce-motion");
if (reduced) app.commandLine.appendSwitch("force-prefers-reduced-motion");
const reportFile = path.join(
  os.tmpdir(),
  reduced
    ? "shanghao-assistant-motion-reduced-result.json"
    : "shanghao-assistant-motion-result.json",
);
const deadline = setTimeout(() => {
  console.error("assistant fixture timed out");
  app.exit(1);
}, 45000);
app.whenReady().then(async () => {
  console.log("assistant fixture ready");
  let observed;
  const window = new BrowserWindow({
    show: true,
    skipTaskbar: true,
    title: "上号 · 动画回归检查",
    width: 520,
    height: 640,
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "../dist-electron/preload/index.cjs"),
    },
  });
  try {
    let dictationCalls = 0;
    let askCalls = 0;
    let cancelledQuestions = 0;
    let flags = {};
    const report = (state) => window.webContents.send(IPC_CHANNELS.ai.status, state);
    ipcMain.handle(IPC_CHANNELS.app.writeLog, (_event, payload) => {
      if (payload.message === "assistant-motion-fixture") flags = payload.context ?? {};
    });
    registerAssistantDictationIpc(() => window, async (audioFile, _duration, signal) => {
      const audio = await fs.readFile(audioFile);
      const offset = audio.indexOf("OpusHead");
      report({
        dictationChannels: String(offset < 0 ? 0 : audio[offset + 9]),
        dictationCalls: String(++dictationCalls),
      });
      if (flags.accountExpired) throw Error("account_session_expired");
      if (flags.slow) {
        try {
          await wait(600, undefined, { signal });
        } catch (error) {
          report({ cancelledDictation: "true" });
          throw error;
        }
      }
      return "你可以做什么？";
    });
    ipcMain.handle(IPC_CHANNELS.ai.askMemory, async (_event, { question }) => {
      report({ askCalls: String(++askCalls), lastQuestion: question });
      if (flags.slowAnswer) await wait(600);
      return {
        text: "可以帮你解答游戏问题，也能查找房间里的语音记录。\n直接输入想问的问题就好。",
        sources: [],
      };
    });
    ipcMain.handle(IPC_CHANNELS.ai.cancelQuestion, () => {
      report({ cancelledQuestions: String(++cancelledQuestions) });
      return true;
    });
    const file = path.join(__dirname, "visual", "assistant-motion.html").replaceAll("\\", "/");
    await window.loadURL(
      `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5173"}/@fs/${file}`,
    );
    console.log("assistant fixture loaded");
    const result = (observed = await window.webContents.executeJavaScript(
      `(async () => {
      const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
      const until = async (predicate, error) => {
        for (let i=0;i<100;i++) { if (predicate()) return; await pause(40); }
        throw Error(error);
      };
      const click = selector => { const button=document.querySelector(selector); if(!button) throw Error('Missing '+selector); button.click(); };
      const entry = '#fixture-open .chat-ai-entry';
      const voice = '.room-ai-dictation[data-stage="listening"]';
      const keyboard = '[aria-label="改用键盘"]';
      const fixture = document.documentElement.dataset;
      const configureProvider = context => window.desktopApi.app.writeLog({ category: 'app', level: 'info', message: 'assistant-motion-fixture', context });
      const field = () => document.querySelector('.room-ai-composer input');
      await until(() => document.querySelector(entry), 'avatar did not mount');
      if (typeof window.desktopApi.ai.transcribeAssistantInput !== 'function' ||
          typeof window.desktopApi.ai.cancelAssistantInput !== 'function') {
        throw Error('the production preload did not expose dictation');
      }
      click(entry);
      await until(() => document.querySelector(voice), 'avatar must start listening immediately');
      const shell=document.querySelector('.chat-ai-welcome-shell');
      await until(() => Number(document.querySelector('.room-ai-dictation-wave').style.getPropertyValue('--dictation-level')) > 0.1, 'waveform did not respond to recorded sound');
      if (field()) throw Error('typing should be secondary to listening');
      const voiceWidth = document.querySelector(voice).getBoundingClientRect().width;
      if (document.querySelector(keyboard).textContent.trim() !== '改用键盘') {
        throw Error('switching to keyboard input is not labeled');
      }
      click(keyboard);
      await until(() => field() && document.activeElement === field(), 'keyboard mode did not focus the input');
      if (window.assistantFixtureTrack.readyState !== 'ended' || fixture.dictationCalls || fixture.askCalls) {
        throw Error('switching to typing must stop capture and discard the unsubmitted clip');
      }
      const typedWidth = field().closest('.room-ai-composer').getBoundingClientRect().width;
      const image=document.querySelector('.assistant-bot-companion img');
      const imageLoaded=image.complete&&image.naturalWidth>0;
      click('.assistant-bot-companion'); await pause(150);
      const interacted=document.querySelector('.assistant-bot-companion').dataset.mood==='greeting';
      click('.chat-ai-welcome-close');
      const frames=await new Promise(resolve=>{
        const samples=[];let start;
        const sample=time=>{start??=time;samples.push(shell.getBoundingClientRect().height);if(time-start<350)requestAnimationFrame(sample);else resolve(samples)};
        requestAnimationFrame(sample);
      });
      click(entry);
      await until(() => document.querySelector(voice), 'reopening should start a new recording');
      await until(() => fixture.dictationCalls === '1', 'dictation request did not start');
      const shortPauseMs = Math.round(performance.now() - Number(fixture.speechEndsAt));
      if (shortPauseMs < ${ASSISTANT_DICTATION.shortPauseMs} - 70 || shortPauseMs > ${ASSISTANT_DICTATION.shortPauseMs} + 450)
        throw Error('short-pause capture took '+shortPauseMs+'ms');
      await until(() => document.querySelector('.room-ai-answer'), 'speech pause did not submit the question');
      if (fixture.dictationCalls !== '1' || fixture.dictationChannels !== '1' ||
          window.assistantFixtureTrack.readyState !== 'ended' || fixture.askCalls !== '1' ||
          fixture.lastQuestion !== '你可以做什么？') {
        throw Error('opening dictation must capture mono, stop the mic and submit the recognized question once');
      }
      await pause(150);
      const answer=document.querySelector('.room-ai-answer');
      const body=document.querySelector('.room-ask-inline .room-ask-popover-body');
      const rightEdge=body.getBoundingClientRect().right;
      const history=document.querySelector('.room-question-history');
      if (getComputedStyle(history).borderTopWidth !== '0px') throw Error('history draws a divider under the composer');
      history.open=true;await pause(50);
      const historyEntry=history.querySelector('div button');historyEntry.click();await pause(50);
      if(Math.abs(body.getBoundingClientRect().right-rightEdge)>1)throw Error('history moved scrolling edge');
      const deleteButton=history.querySelector('[title="删除提问"]');
      if(rightEdge-deleteButton.getBoundingClientRect().right<8)throw Error('delete touches scrollbar');
      history.open=false;
      const card=document.querySelector('.chat-ai-welcome');
      const answerWidth=answer.getBoundingClientRect().width, cardWidth=card.getBoundingClientRect().width;
      const composerCleared=field()?.value==='';
      const historyCollapsed=!document.querySelector('.room-question-history').open;
      const inlineStyle=getComputedStyle(document.querySelector('.room-ask-inline'));
      const harmonyLoaded=(await document.fonts.load('500 16px "HarmonyOS Sans SC"')).length>0;
      const cleanSurface=inlineStyle.boxShadow==='none'&&inlineStyle.backgroundColor==='rgba(0, 0, 0, 0)';
      click('[aria-label="语音输入"]');
      await until(() => field()?.value === '你可以做什么？', 'manual dictation did not populate a draft');
      if (fixture.askCalls !== '1') throw Error('manual dictation must wait for the user to send');
      const input=field();
      const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      setter.call(input,'你可以做什么？请举个例子'); input.dispatchEvent(new Event('input',{bubbles:true}));
      await until(() => field()?.value === '你可以做什么？请举个例子', 'manual draft could not be edited');
      click('.room-ai-send');
      await until(() => fixture.askCalls === '2' && field()?.value === '', 'manual send did not get an answer');
      if (fixture.lastQuestion !== '你可以做什么？请举个例子') throw Error('manual send lost the edit');
      click('.chat-ai-welcome-close');
      await pause(310);
      await configureProvider({ slow: true });
      click(entry);
      await until(() => fixture.dictationCalls === '3' &&
        document.querySelector('.room-ai-dictation[data-stage="transcribing"]'), 'opening dictation did not reach transcription');
      if (document.querySelector('.room-ai-user-question, .room-ai-answer'))
        throw Error('reopened assistant displayed the previous conversation during dictation');
      click(keyboard);
      await until(() => fixture.cancelledDictation, 'switching while transcribing did not cancel the request');
      await pause(650);
      if (field()?.value || fixture.askCalls !== '2') throw Error('cancelled opening dictation inserted or sent a question');
      if (!document.querySelector('.room-question-history') || document.querySelector('.room-question-history').open)
        throw Error('previous questions should be available under collapsed history');
      await configureProvider({ slowAnswer: true });
      setter.call(field(),'这条答复应该在关掉后被丢弃'); field().dispatchEvent(new Event('input',{bubbles:true}));
      await until(() => !document.querySelector('.room-ai-send')?.disabled, 'fresh draft did not become sendable');
      click('.room-ai-send');
      await until(() => fixture.askCalls === '3', 'late-answer request did not start');
      click('.chat-ai-welcome-close');
      await until(() => fixture.cancelledQuestions === '1', 'closing did not cancel the pending answer');
      click(entry);
      await until(() => document.querySelector(voice), 'fast reopen did not start clean listening');
      click(keyboard);
      await pause(650);
      if (field()?.value || document.querySelector('.room-ai-user-question, .room-ai-answer'))
        throw Error('a late answer or draft leaked into the newly opened assistant');
      click('.chat-ai-welcome-close');
      await pause(310);
      await configureProvider({ accountExpired: true });
      click(entry);
      await until(() => field() && document.querySelector('.room-ai-dictation-notice')?.textContent.includes('登录后'), 'cloud sign-in error must explain how to restore dictation');
      if (fixture.askCalls !== '3') throw Error('cloud dictation failure sent a question');
      click('.chat-ai-welcome-close');
      await pause(310);
      fixture.micDenied = 'true';
      click(entry);
      await until(() => field() && document.querySelector('.room-ai-dictation-notice')?.textContent.includes('权限'), 'permission denied must fall back to typing');
      return {shortPauseMs,voiceWidth,typedWidth,imageLoaded,interacted,frames,answerWidth,cardWidth,composerCleared,historyCollapsed,cleanSurface,harmonyLoaded,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches};
    })()`,
      true,
    ));
    await window.webContents.executeJavaScript(
      `document.querySelector('#fixture-open').style.visibility='hidden'`,
    );
    await fs.writeFile(
      path.join(os.tmpdir(), "shanghao-assistant-conversation.png"),
      (await window.webContents.capturePage()).toPNG(),
    );
    assert.ok(result.imageLoaded);
    assert.ok(result.interacted, "mascot interaction did not respond");
    if (reduced) assert.equal(result.reducedMotion, true);
    assert.ok(Math.abs(result.typedWidth - result.voiceWidth) < 2, "voice and text widths should match");
    assert.ok(result.frames.length > 5);
    for (let i = 1; i < result.frames.length; i++)
      assert.ok(
        result.frames[i] <= result.frames[i - 1] + 1,
        "Close animation grew again",
      );
    assert.ok(result.frames.at(-1) < 1);
    assert.ok(result.answerWidth > result.cardWidth * 0.85, "answer was squeezed beside mascot");
    assert.ok(result.composerCleared);
    assert.ok(result.historyCollapsed);
    assert.ok(result.cleanSurface, "legacy popover surface leaked into inline card");
    assert.ok(result.harmonyLoaded, "HarmonyOS font failed to load");
    await fs.writeFile(
      path.join(os.tmpdir(), "shanghao-assistant-conversation.png"),
      (await window.webContents.capturePage()).toPNG(),
    );
    await fs.writeFile(reportFile, JSON.stringify({ passed: true, ...result }, null, 2));
    console.log(
      JSON.stringify({ passed: true, frames: result.frames.length, monoDictation: true }),
    );
    clearTimeout(deadline);
    window.destroy();
    app.quit();
  } catch (error) {
    await fs.writeFile(
      reportFile,
      JSON.stringify({ passed: false, error: String(error.stack), observed }, null, 2),
    );
    console.error(error);
    clearTimeout(deadline);
    app.exit(1);
  }
});
