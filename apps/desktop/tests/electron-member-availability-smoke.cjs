/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, console, process, setTimeout, clearTimeout */
const { app, BrowserWindow } = require("electron");
app.disableHardwareAcceleration();
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
const fs = require("node:fs/promises"), path = require("node:path");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "member-availability");
const deadline = setTimeout(() => app.exit(1), 30000);
app.whenReady().then(async () => {
  const view = new BrowserWindow({
    width: 820,
    height: 640,
    show: false,
    title: "上号 · 成员状态检查",
    webPreferences: { backgroundThrottling: false, offscreen: true },
  });
  view.webContents.setAudioMuted(true);
  try {
    const file = path.join(__dirname, "visual/member-availability.html").replaceAll("\\", "/");
    if (process.env.SHANGHAO_STATIC_UI === "1") await view.loadFile(path.resolve(__dirname, "../../../artifacts/native-ui/member-status.static.html"));
    else await view.loadURL(
      `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5173"}/@fs/${file}`,
    );
    const result = await view.webContents.executeJavaScript(
      `(async()=>{
      const pause=ms=>new Promise(r=>setTimeout(r,ms));
      for(let i=0;i<80&&!document.querySelector('.member-availability-controls');i++)await pause(50);
      await pause(2000);
      const check=(ok,message)=>{if(!ok)throw Error(message)};
      const characters=()=>[...document.querySelectorAll('.scene-character-motion')];
      const statusMarkup=()=>document.querySelectorAll('.room-character-state[data-availability]');
      check(characters().length===3,'member count mismatch');
      check(getComputedStyle(document.querySelector('.chat-panel-title')).userSelect==='none','chat title can be selected and dragged');
      check(characters().every(el=>Number(getComputedStyle(el).opacity)>.4),'hidden member');
      document.querySelector('.member-availability-controls button:nth-child(3)').click(); await pause(2000);
      check(document.querySelector('#fixture-muted').textContent==='muted','status failed to mute');
      check(document.querySelector('.room-character-state[data-availability]')?.textContent.includes('吃饭中'),'missing persistent status');
      check(getComputedStyle(characters()[0].querySelector('.room-character-sprite')).opacity==='1','eating became transparent');
      check(getComputedStyle(statusMarkup()[0]).fontSize==='11px' &&
        statusMarkup()[0].getBoundingClientRect().height>=11,'the status line was scaled too small');
      document.querySelector('#fixture-rerender').click();await pause(100);
      check(document.querySelector('.room-character-state[data-availability]')?.textContent.includes('吃饭中'),'snapshot erased status');
      for(const [label,index] of [['暂时离开',0],['去厕所',3],['吃饭中',2]]) {
        document.querySelectorAll('.member-availability-controls button')[index].click();await pause(150);
        check(characters()[0].querySelector('[data-scene-zone]').dataset.sceneZone==='gameDesk1','status moved character away from seat');
        check([...statusMarkup()].some(item=>item.textContent.includes(label)),'wrong status label');
        check(document.querySelector('#fixture-muted').textContent==='muted','switching status opened microphone');
        if(index===3){
          const prop=characters()[0].querySelector('.room-character-restroom-prop');
          check(prop?.complete&&prop.naturalWidth>0,'restroom artwork did not load');
          const avatar=characters()[0].querySelector('.room-character-restroom-avatar');
          check(avatar?.complete&&avatar.naturalWidth>0,'three-quarter avatar artwork did not load');
          check(characters()[0].querySelector('.room-character-state[data-availability]')?.textContent.includes('去厕所'),'missing restroom status');
          check(characters()[0].querySelector('.room-character-restroom-floor-shadow'),'restroom contact shadow did not render');
          check(characters()[0].querySelector('[data-restroom-pose]'),'restroom pose did not start');
        }
      }
      const anchor=characters()[0].querySelector('.scene-character-anchor');
      const left=anchor.getBoundingClientRect().left;
      const top=anchor.getBoundingClientRect().top;
      const settled=()=>Math.abs(anchor.getBoundingClientRect().left-left)<1 &&
        Math.abs(anchor.getBoundingClientRect().top-top)<1 && characters()[0].dataset.motionPhase==='idle';
      const statusButtons=[...document.querySelectorAll('.member-availability-controls button')];
      check(statusButtons.map(button=>button.textContent.trim()).join('|')==='离开|电话|吃饭|厕所','phone button order');
      statusButtons[1].click();await pause(220);
      check(window.phoneFixture.calls.length===1&&window.phoneFixture.calls[0]===true,'mouse entry must be one toggle');
      check(document.querySelector('.room-character-state[data-availability]')?.textContent.includes('通话中'),'phone status missing');
      check(!document.querySelector('.room-character-state[data-availability]')?.textContent.includes('吃饭'),'phone and eating shown together');
      check(characters()[0].querySelector('.is-availability-name strong')?.textContent && !characters()[0].querySelector('.room-character-latency'),'phone nameplate shows extra status');
      check(getComputedStyle(characters()[0].querySelector('.room-character-sprite')).opacity==='1','phone became transparent');
      check([0,2,3].every(index=>!statusButtons[index].disabled),'phone mode locked the other choices');
      statusButtons[1].click();await pause(220);
      check(window.phoneFixture.calls.length===2&&window.phoneFixture.calls[1]===false,'mouse exit must be toggle');
      check(!document.querySelector('.room-character-state[data-availability]'),'mouse phone cancellation resurrected an old status');
      check(document.querySelector('#fixture-muted').textContent==='open','phone cancellation lost original microphone choice');
      statusButtons[2].click();await pause(100);
      window.phoneFixture.emit(true);await pause(80);window.phoneFixture.emit(false);await pause(80);
      check(document.querySelector('.room-character-state[data-availability]')?.textContent.includes('吃饭中'),'keyboard exit lost status');
      check(window.phoneFixture.configureCalls===0,'mouse toggle changed keyboard preferences');
      statusButtons[2].click(); await pause(200);
      check(document.querySelector('#fixture-muted').textContent==='open','return did not restore previous mute choice');
      check(!document.querySelector('.room-character-state[data-availability]'),'status not cleared');
      check(characters().length===3&&characters().every(el=>Number(getComputedStyle(el).opacity)>.4),'member lost after movement');
      check(characters()[0].querySelector('[data-scene-zone]').dataset.sceneZone==='gameDesk1','clearing status changed seat');
      document.dispatchEvent(new Event('fixture-hold-network'));
      const labels=['暂时离开','通话中','吃饭中','去厕所'];
      const statusKeys=['away','phone','eating','restroom'];
      const click=async index=>{statusButtons[index].click();await pause(220)};
      for(const audioControl of ['mic','speaker']){
        const toggle=document.querySelector('#fixture-'+audioControl+'-toggle');
        for(let index=0;index<4;index++){
          await click(index);
          if(audioControl==='speaker'&&!window.availabilityFixture.audio().isDeafened){
            toggle.click();await pause(40);
            check(statusMarkup()[0]?.textContent.includes(labels[index]),'closing the speaker cleared the temporary status');
          }
          toggle.click();await pause(220);
          check(document.querySelector('.member-availability-controls').dataset.status==='available',audioControl+' failed to return from '+labels[index]);
          check(!statusMarkup().length,'resuming '+audioControl+' left a status');
          const {isMuted,isDeafened,trackEnabled}=window.availabilityFixture.audio();
          check(!isMuted&&!isDeafened&&trackEnabled,'resuming '+audioControl+' did not restore audio');
        }
      }
      for(let first=0;first<4;first++)for(let second=0;second<4;second++){
        if(first===second)continue;
        await click(first);
        statusButtons[second].click();
        let committed=false;
        for(let frame=0;frame<10;frame++){
          await new Promise(requestAnimationFrame);
          const state=window.availabilityFixture.audio();
          check(state.isMuted&&!state.trackEnabled,'switch briefly reopened the microphone');
          const pressed=statusButtons.flatMap((button,index)=>button.getAttribute('aria-pressed')==='true'?[index]:[]);
          check(pressed.length===1 && (pressed[0]===second || (!committed&&pressed[0]===first)), 'buttons flashed an intermediate selection');
          committed ||= pressed[0]===second;
          check(statusMarkup().length===1 && statusMarkup()[0].textContent.includes(labels[pressed[0]]), 'the character and button changed in different frames');
          check(settled(), 'status restarted the character pose');
        }
        await pause(220);
        check(document.querySelector('.member-availability-controls').dataset.status===statusKeys[second],'cross-status selection failed');
        check(statusMarkup().length===1,'status lines duplicate or disappear');
        check(statusMarkup()[0].textContent.includes(labels[second]),'character status differs from selected status');
        const state=window.availabilityFixture.audio();
        check(state.isMuted&&!state.trackEnabled,'switch opened the send track');
        check(state.isDeafened===(second===0||second===1),'wrong speaker state');
        await click(second);
        check(!statusMarkup().length,'second click did not clear status');
        check(!window.availabilityFixture.audio().isMuted&&window.availabilityFixture.audio().trackEnabled,'cancel did not restore send track');
      }
      statusButtons[1].click();
      check(window.availabilityFixture.audio().isMuted&&!window.availabilityFixture.audio().trackEnabled,'phone click did not mute before native confirmation');
      await new Promise(requestAnimationFrame);
      check(statusButtons[1].hasAttribute('data-pending'),'pending phone click did not provide immediate feedback');
      statusButtons[2].click();statusButtons[0].click();statusButtons[3].click();await pause(350);
      check([...statusMarkup()].some(item=>item.textContent.includes('去厕所')),'rapid pending phone switch ignored the last choice');
      document.querySelector('#fixture-rerender').click();await new Promise(requestAnimationFrame);
      check(statusMarkup()[0]?.textContent.includes('去厕所'),'stale snapshot rolled back the newest local status');
      for(let i=0;i<8;i++){
        statusButtons[i%2===0?0:3].click();
        await new Promise(requestAnimationFrame);
        check(settled(),'away/restroom switching moved or restarted the seat');
      }
      const root=document.documentElement;
      root.classList.add('is-app-window-focused');
      const refreshedArt=characters()[0].querySelector('.room-character-restroom-avatar');
      check(refreshedArt,'restroom pose failed to appear after rapid switches');
      const original=refreshedArt.getBoundingClientRect();
      root.classList.remove('is-app-window-focused');
      window.dispatchEvent(new Event('blur'));
      await pause(35);
      root.classList.add('is-app-window-focused');
      window.dispatchEvent(new Event('focus'));
      await new Promise(requestAnimationFrame);
      check(refreshedArt===characters()[0].querySelector('.room-character-restroom-avatar') &&
        refreshedArt.getBoundingClientRect().top===original.top && settled() &&
        refreshedArt.getAnimations().length===0,'restroom pose replayed after window focus');
      await click(3);await click(1);
      window.phoneFixture.failNext=true;await click(2);
      check(document.querySelector('.room-character-state[data-availability]')?.textContent.includes('通话中'),'failed phone exit claimed a new state');
      check(!window.availabilityFixture.audio().trackEnabled,'failed exit opened the microphone');
      await click(2);await click(2);
      check(!document.querySelector('.room-character-state[data-availability]'),'recovered cancellation left a stale status');
      return {passed:true,members:characters().length,persistentStatus:true,allTwelveDirectTransitions:true,singleStatusLine:true,slowNetworkDoesNotLock:true,rapidLastChoiceWins:true,nativeFailureKeepsMuted:true,restoredMicrophone:true,mousePhoneToggle:true,keyboardPreferencesUnchanged:true,exclusivePhoneDisplay:true,returnedFromAllStatesViaMicAndSpeaker:true};
    })()`,
      true,
    );
    await fs.writeFile(
      path.resolve(__dirname, "../../../artifacts/member-status-switch-20261101.json"),
      JSON.stringify(result, null, 2),
    );
    await view.webContents.executeJavaScript(
      `document.querySelector('.member-availability-controls button:nth-child(3)').click();new Promise(resolve=>setTimeout(resolve,1600))`,
      true,
    );
    await fs.writeFile(
      path.resolve(__dirname, "../../../artifacts/member-status-switch-20261101.png"),
      (await view.webContents.capturePage()).toPNG(),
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
