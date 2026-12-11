/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, process, console, setTimeout, clearTimeout */
const { app, BrowserWindow } = require("electron");
const path = require("node:path"),
  fs = require("node:fs/promises"),
  os = require("node:os");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "microphone-level");
const reduced = process.argv.includes("--reduce-motion");
const compact = process.argv.includes("--compact");
if (reduced) app.commandLine.appendSwitch("force-prefers-reduced-motion", "reduce");
const deadline = setTimeout(() => app.exit(1), 30000);
app.whenReady().then(async () => {
  const view = new BrowserWindow({
    width: 1260,
    height: compact ? 600 : 740,
    show: false,
    webPreferences: { backgroundThrottling: false },
  });
  try {
    const file = path.join(__dirname, "fixtures/microphone-level.html").replaceAll("\\", "/");
    await view.loadURL(
      `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5173"}/@fs/${file}`,
    );
    view.showInactive();
    const result = await view.webContents.executeJavaScript(`(async()=>{
   const pause=ms=>new Promise(r=>setTimeout(r,ms));const check=(v,m)=>{if(!v)throw Error(m)};
   for(let i=0;i<100&&!document.querySelector('.microphone-level-fill')?.hasAttribute('data-active');i++)await pause(40);
   const shell=document.querySelector('.microphone-meter-shell');check(shell,'full capsule meter missing');
   const fill=shell.querySelector('.microphone-level-fill'); const viewport=fill.parentElement;
   const level=async(value,peerId='local-member')=>{window.dispatchEvent(new CustomEvent('shanghao:remote-audio-level',{detail:{peerId,level:value}}));await pause(210); if(peerId==='local-member'&&shell.querySelector('button').getAttribute('aria-pressed')==='false'){const target=viewport.getBoundingClientRect().height*(1-Math.sqrt(value));for(let i=0;i<40&&Math.abs(new DOMMatrixReadOnly(getComputedStyle(fill).transform).m42-target)>.2;i++)await pause(20);}};
   const snapshots=[];
   for(const [value,band,title] of [[.09,'green','低音量'],[.64,'yellow','较高音量'],[1,'red','高音量']]){
     await level(value);check(fill.dataset.band===band,'wrong level band '+band);
     const r=shell.getBoundingClientRect(),v=viewport.getBoundingClientRect(),f=fill.getBoundingClientRect();
     check(Math.abs(v.left-r.left)<1&&Math.abs(v.right-r.right)<1,'meter leaves left/right gutters');
     check(Math.abs(f.width-v.width)<1,'liquid fill does not span full capsule');
     check(Math.abs((v.bottom-f.top)-v.height*Math.sqrt(value))<1,'liquid height does not follow volume');
     check(Number(getComputedStyle(viewport).zIndex)<Number(getComputedStyle(shell.querySelector('button')).zIndex),'meter covers controls');
     if(value===1)check(Math.abs(f.top-v.top)<1&&Math.abs(f.bottom-v.bottom)<1,'full level did not reach entire capsule '+JSON.stringify({v:v.toJSON(),f:f.toJSON(),transform:getComputedStyle(fill).transform}));
     const standalone=document.querySelector('#standalone .microphone-level-viewport').getBoundingClientRect(),button=document.querySelector('#standalone button').getBoundingClientRect();
     check(Math.abs(standalone.width-button.width)<2.1,'standalone meter still constrained to text');
     const box=document.createElement('div');box.innerHTML='<p style="font-size:12px;color:#526b87;margin-bottom:10px">'+title+'</p>';const clone=shell.cloneNode(true);clone.style.setProperty('--room-dock-corner-radius',getComputedStyle(shell).getPropertyValue('--room-dock-corner-radius'));box.append(clone);document.querySelector('#samples').append(box);
     snapshots.push({band,height:Math.round(v.bottom-f.top),width:f.width});
   }
   await level(.09,'remote-peer');check(fill.dataset.band==='red','remote voice changed local meter');
   const ripple=getComputedStyle(fill,'::before');check(${reduced} ? ripple.animationName==='none' : ripple.animationPlayState==='running','incorrect motion preference');
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));check(fill.dataset.active==='false','hidden page keeps animating microphone');delete document.visibilityState;
   shell.querySelector('button').click();await pause(80);check(fill.dataset.active==='false','muting left the level visible');
   await level(1);check(fill.dataset.active==='false','muted microphone responds to audio');
   shell.querySelector('button').click();await pause(80);await level(0);check(fill.dataset.active==='false','silent microphone remains colored');
   Object.assign(shell.closest('.voice-dock').style,{position:'absolute',bottom:'18px',left:'26px',right:'26px'});
   const arrow=shell.querySelector('.voice-segmented-arrow');arrow.click();await pause(320);
   const popover=shell.querySelector('.audio-control-popover');check(popover&&popover.getBoundingClientRect().height>100,'device menu did not open');
   check(getComputedStyle(shell).overflow!=='hidden','meter clips device menu');
   const checkMenuFits=phase=>{
     const bounds=popover.getBoundingClientRect();
     check(getComputedStyle(popover).overflowY==='visible'&&popover.scrollHeight<=popover.clientHeight+1,phase+': microphone menu needs scrolling');
     check(bounds.top>=0&&bounds.left>=0&&bounds.right<=innerWidth&&bounds.bottom<=innerHeight,phase+': microphone menu extends outside viewport '+JSON.stringify(bounds));
     for(const control of popover.querySelectorAll('button, input, select')){
       const r=control.getBoundingClientRect();
       check(r.top>=bounds.top&&r.bottom<=bounds.bottom&&r.left>=bounds.left&&r.right<=bounds.right,phase+': clipped control '+(control.getAttribute('aria-label')||control.textContent));
     }
   };
   check(popover.querySelector('.audio-device-presets-host button')?.textContent.includes('音频配置'),'audio presets are missing');
   const inputSettings=popover.querySelector('[aria-labelledby="microphone-input-device"]');
   const volumeControl=inputSettings?.querySelector('input[type="range"]');
   check(inputSettings?.querySelector('select')&&inputSettings.querySelector('.audio-control-reset')&&inputSettings.querySelector('.audio-control-phone-mic'),'input device and volume controls must share one section');
   check(volumeControl&&volumeControl.getBoundingClientRect().width<popover.getBoundingClientRect().width/2,'microphone slider should fit within the input section');
   const strong=Array.from(popover.querySelectorAll('[aria-label="降噪强度"] button')).find(button=>button.textContent==='强');
   check(strong,'noise strength is missing');strong.click();await pause(80);
   check(strong.getAttribute('aria-pressed')==='true','noise strength is not interactive');
   const before=popover.getBoundingClientRect();
   const voice=popover.querySelector('[aria-label="切换人声增强"]');
   voice.focus();voice.click();await pause(65);
   check(voice.getAttribute('aria-disabled')==='true'&&document.activeElement===voice&&!voice.disabled&&getComputedStyle(voice).opacity==='1','pending voice switch flashes or loses focus');
   await pause(180);
   check(voice.getAttribute('aria-pressed')==='false','voice enhancement switch did not apply');
   const noise=popover.querySelector('[aria-label="切换降噪"]');noise.click();await pause(220);
   check(noise.getAttribute('aria-pressed')==='false'&&strong.closest('[aria-label="降噪强度"]').getAttribute('aria-disabled')==='true','turning off noise suppression moved or left strength controls active');
   check(Math.abs(popover.getBoundingClientRect().height-before.height)<1,'processing switches changed menu height');
   checkMenuFits('idle');
   const [openMic,pushToTalk]=popover.querySelectorAll('.audio-control-speaking-section .audio-control-speaking-mode button');
   const fixedPositions=[popover, shell, openMic, pushToTalk, popover.querySelector('.audio-control-shortcut'), popover.querySelector('.audio-control-mic-test'), inputSettings];
   const dimensions=element=>{const r=element.getBoundingClientRect();return [r.left,r.top,r.width,r.height];};
   const initialPositions=fixedPositions.map(dimensions);
   const checkPositions=()=>fixedPositions.forEach((element,index)=>{
     check(dimensions(element).every((value,edge)=>Math.abs(value-initialPositions[index][edge])<0.5),'speaking mode moved '+element.className);
   });
   for(const mode of [pushToTalk,openMic,pushToTalk]){
     mode.click();
     for(const delay of [30,120,160]){await pause(delay);checkPositions();}
     const shortcut=popover.querySelector('.audio-control-shortcut input');
     check(mode.getAttribute('aria-pressed')==='true'&&shortcut,'speaking mode or shortcut did not render');
     check(Boolean(shortcut.closest('[inert]'))===(mode===openMic),'shortcut must be editable only for push-to-talk');
     check(shell.querySelector('.voice-segmented-main').textContent.includes('等待按键')===(mode===pushToTalk),'dock did not reflect the active speaking mode');
     const shortcutHint=popover.querySelector('.audio-control-shortcut-hint');
     check(Boolean(shortcutHint)===(mode===openMic),'only open mic should show when the shortcut becomes available');
     if(mode===openMic) check(!shortcutHint.textContent.includes('空格')&&getComputedStyle(shortcut).visibility==='hidden','open mic looks like it requires a shortcut');
   }
   checkMenuFits('push-to-talk');
   const test=popover.querySelector('.audio-control-mic-test');
   const primary=test.querySelector('.audio-control-mic-test-primary');
   const description=test.querySelector('.audio-control-mic-test-description');
   check(!test.querySelector('[role="meter"],[role="timer"]')&&description.scrollWidth<=description.clientWidth,'idle mic test has an empty meter or clipped instructions');
   primary.click();await pause(130);
   check(test.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')==='50'&&test.querySelector('[role="timer"]')?.textContent.includes('2 秒'),'recording must show meter and countdown');
   checkMenuFits('recording');
   primary.click();await pause(130);
   check(!test.querySelector('[role="meter"],[role="timer"]')&&test.querySelectorAll('.audio-control-mic-test-playback button').length===2,'finished mic test must show playback only');
   checkMenuFits('playback');
   const roomLighting=document.createElement('div');roomLighting.className='room-environment';roomLighting.hidden=true;
   document.querySelector('.room-page').append(roomLighting);roomLighting.dataset.light='day';
   inputSettings.querySelector('.audio-control-phone-mic').click();await pause(380);
   const phoneDialog=document.querySelector('.phone-mic-dialog:modal');
   check(phoneDialog&&getComputedStyle(phoneDialog).colorScheme==='light','phone mic did not open with the room day theme');
   const dayShell=getComputedStyle(phoneDialog).backgroundColor;
   const pairing=phoneDialog.querySelector('.phone-mic-pairing');const dayPairing=getComputedStyle(pairing).backgroundColor;
   const qr=pairing.querySelector('img');
   roomLighting.dataset.light='rain-night';
   check(getComputedStyle(phoneDialog).colorScheme==='dark'&&getComputedStyle(phoneDialog).backgroundColor!==dayShell,'phone mic did not follow the room night theme');
   check(getComputedStyle(pairing).backgroundColor!==dayPairing&&getComputedStyle(phoneDialog,'::backdrop').backdropFilter.includes('blur('),'night phone mic retained a light pairing panel or lost blur');
   check(qr?.complete&&qr.naturalWidth>0&&getComputedStyle(qr).backgroundColor==='rgb(255, 255, 255)','night mode changed the QR contrast');
   phoneDialog.querySelector('[data-dialog-close]').click();await pause(450);
   check(!document.querySelector('.phone-mic-dialog:modal')&&arrow.getAttribute('aria-expanded')==='true','closing phone mic also closed the microphone controls');
   roomLighting.remove();
   arrow.click();await pause(100);
   const liveSwitchMinPeak=await window.verifyLiveVoiceEnhancement();
   check(liveSwitchMinPeak>0.015,'voice signal dropped during enhancement switch ('+liveSwitchMinPeak+')');
   return {fullCapsule:true,textAndIconsAbove:true,colorBands:snapshots,mutedHidden:true,remoteIgnored:true,hiddenPaused:true,deviceMenu:true,speakingModePositionStable:true,phoneMicDayNight:true,liveSwitchMinPeak,reducedMotion:${reduced},compact:${compact}};
  })()`);
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), "shanghao-microphone-preview-"));
    const crop = await view.webContents.executeJavaScript(
      "(()=>{const samples=document.querySelector('#samples'),r=samples.getBoundingClientRect(),last=samples.lastElementChild.getBoundingClientRect();return {x:Math.floor(r.x-10),y:Math.floor(r.y-10),width:Math.ceil(last.right-r.left+20),height:Math.ceil(r.height+20)}})()",
    );
    const screenshot = path.join(folder, "microphone-bands.png");
    await fs.writeFile(screenshot, (await view.webContents.capturePage(crop)).toPNG());
    console.log(JSON.stringify({ ...result, screenshot }));
    clearTimeout(deadline);
    view.destroy();
    app.quit();
  } catch (error) {
    console.error(error);
    clearTimeout(deadline);
    app.exit(1);
  }
});
