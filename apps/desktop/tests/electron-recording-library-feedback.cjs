/* eslint-disable @typescript-eslint/no-require-imports */
/* global require, __dirname, console, process, setTimeout, clearTimeout */
const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const os = require("node:os");
require("./electron-isolated-profile.cjs").configureIsolatedProfile(app, "recording-feedback");
app.commandLine.appendSwitch("force-device-scale-factor", "1");
const deadline = setTimeout(() => app.exit(1), 45000);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (ok, reason) => {
  if (!ok) throw new Error(reason);
};
app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: Number(process.env.SHANGHAO_RECORDING_TEST_WIDTH ?? 1440),
    height: Number(process.env.SHANGHAO_RECORDING_TEST_HEIGHT ?? 1080),
    useContentSize: true,
    show: false,
    webPreferences: { backgroundThrottling: false, offscreen: true },
  });
  try {
    window.webContents.on("console-message", (event) => {
      if (/error/i.test(event.message)) console.error(event.message);
    });
    const fixture = path
      .join(__dirname, "fixtures/recording-library-feedback.html")
      .replaceAll("\\", "/");
    const fixtureUrl = `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5195"}/@fs/${fixture}`;
    if (process.argv.includes("--navigation")) {
      await window.loadURL(`${fixtureUrl}?navigation`);
      const result = await window.webContents.executeJavaScript(`(async () => {
        const find = selector => document.querySelector(selector);
        const nav = label => [...document.querySelectorAll('.settings-nav button')]
          .find(button => button.textContent.trim() === label);
        const wait = async (check, reason) => {
          for (let attempt = 0; attempt < 120; attempt++) {
            if (check()) return;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error(reason);
        };
        const emit = event => window.dispatchEvent(new Event('fixture:' + event));
        const spinner = () => find('.settings-section-loading');
        const pane = () => find('.settings-recording-content');
        const ready = () => pane()?.checkVisibility({opacityProperty: true}) &&
          !pane().inert && Boolean(pane().querySelector('.transcript-paragraph'));
        const assertPending = () => {
          if (!spinner()?.checkVisibility() || !pane()?.inert ||
              pane().checkVisibility({opacityProperty: true}))
            throw Error('Recording content was shown while still preparing');
        };
        await wait(() => nav('录音库') && !spinner(), 'General did not settle');
        const selection = () => find('.settings-nav-active-pill');
        const initialTop = selection().getBoundingClientRect().top;
        nav('录音库').click();
        await wait(() => spinner() && pane(), 'No recording loading state');
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const at = selection().getBoundingClientRect().top;
          const destination = nav('录音库').getBoundingClientRect().top + 2;
          if (!(at >= initialTop - 1 && at < destination - 1))
            throw Error('The settings selection snapped to the destination');
        }
        assertPending();
        emit('release-library');
        await wait(() => pane().querySelector('.recording-library-list'), 'The list did not prepare');
        assertPending();
        emit('release-statuses');
        await wait(() => pane().querySelector('.voice-memory-empty')?.textContent.includes('正在读取文字稿'),
          'The detail did not wait for the transcript');
        assertPending();
        emit('release-transcript');
        await wait(ready, 'The recording page did not reveal its complete first screen');
        if (spinner() || pane().querySelector('.recording-timeline')?.max !== '800')
          throw Error('The recording player was revealed before it was ready');

        nav('通用').click();
        await wait(() => !pane(), 'Hidden recording library was not released');
        emit('defer-transcript');
        nav('录音库').click();
        await wait(() => spinner() && pane()?.querySelector('.recording-player-head'),
          'Reentry did not wait for the detail');
        assertPending();
        nav('关于上号').click();
        await wait(() => !pane() && nav('关于上号')?.getAttribute('aria-current') === 'page', 'About did not take over');
        emit('release-transcript');
        await new Promise(resolve => setTimeout(resolve, 150));
        if (spinner() || pane() || nav('关于上号').getAttribute('aria-current') !== 'page')
          throw Error('An earlier recording request changed the current page');
        nav('AI 功能').click();
        const ai = () => find('.ai-overview-grid');
        await wait(() => spinner() && ai(), 'AI settings did not prepare');
        emit('release-ai-snapshot');
        await new Promise(resolve => setTimeout(resolve, 100));
        if (!spinner() || ai().checkVisibility({opacityProperty: true}))
          throw Error('AI settings revealed before its providers settled');
        emit('release-ai-provider');
        await wait(() => !spinner() && ai()?.checkVisibility({opacityProperty: true}),
          'AI settings did not reveal after preparation');
        nav('账号').click();
        await new Promise(resolve => setTimeout(resolve, 35));
        nav('关于上号').click();
        await wait(() => selection().closest('button') === nav('关于上号') &&
          Math.abs(selection().getBoundingClientRect().top - nav('关于上号').getBoundingClientRect().top - 2) <= 1,
          'The settings selection did not settle after changing direction');
        return { coldEntryReady: true, reentryWaitsForDetails: true, rapidSwitchPreserved: true, aiReady: true, slidingSelection: true };
      })()`);
      await window.loadURL(`${fixtureUrl}?navigation&failLibrary`);
      result.failedReadCanRetry = await window.webContents.executeJavaScript(`(async () => {
        const wait = async (check, reason) => {
          for (let attempt = 0; attempt < 120; attempt++) {
            if (check()) return;
            await new Promise(resolve => setTimeout(resolve, 20));
          }
          throw Error(reason);
        };
        const emit = event => window.dispatchEvent(new Event('fixture:' + event));
        const find = selector => document.querySelector(selector);
        const recordings = () => [...document.querySelectorAll('.settings-nav button')]
          .find(button => button.textContent.trim() === '录音库');
        await wait(() => recordings() && !find('.settings-section-loading'), 'General settings did not settle');
        recordings().click();
        await wait(() => find('.settings-section-loading')?.textContent.includes('录音库'), 'Missing library loader');
        emit('release-library');
        const failure = () => find('.recording-library-empty [role="alert"]');
        await wait(() => failure()?.checkVisibility(), 'Library error did not replace the loader');
        emit('recover-library');
        emit('release-statuses');
        emit('release-transcript');
        failure().parentElement.querySelector('button').click();
        await wait(() => find('.transcript-paragraph')?.checkVisibility(), 'Recording retry did not recover');
        return !find('.settings-section-loading') && !failure();
      })()`);
      check(result.failedReadCanRetry, "Recording failure persisted after retry");
      console.log(JSON.stringify(result));
      clearTimeout(deadline);
      window.destroy();
      app.quit();
      return;
    }
    await window.loadURL(fixtureUrl);
    await window.webContents.executeJavaScript(
      `(async()=>{for(let i=0;i<150;i++){if(document.querySelector('.recording-timeline')?.max==='800'&&document.querySelector('.recording-overview')&&document.querySelector('.transcript-paragraph')){await document.fonts.ready;return;}await new Promise(r=>setTimeout(r,40));}throw Error('recording fixture did not mount')})()`,
    );
    await window.webContents.executeJavaScript(
      "document.querySelector('.recording-detail-swap').getAnimations().forEach(animation=>animation.finish())",
    );
    if (process.argv.includes("--seek-preview")) {
      window.webContents.focus();
      await window.webContents.capturePage();
      const evaluate = (source) => window.webContents.executeJavaScript(source);
      const target = await evaluate(`(() => {
        const rect = document.querySelector('.recording-timeline').getBoundingClientRect();
        const x = (seconds) => Math.round(rect.left + 8 + (rect.width - 16) * seconds / 800);
        const y = Math.round(rect.y + 3);
        return { start: x(58), next: x(74), y, hit: document.elementFromPoint(x(58), y)?.className };
      })()`);
      check(target.hit === "recording-timeline", "Seek test hit target: " + JSON.stringify(target));
      const mouse = (type, x, y = target.y) =>
        window.webContents.sendInputEvent({
          type,
          x,
          y,
          ...(type === "mouseMove" ? {} : { button: "left", clickCount: 1 }),
        });
      const assertPreview = async (speaker, line) => {
        await pause(210);
        const preview = await evaluate(`(() => {
          const node = document.querySelector('.recording-seek-preview');
          const time = node?.querySelector('time');
          if (!node?.checkVisibility({ opacityProperty: true }) || !time) return undefined;
          const rect = time.getBoundingClientRect();
          const panel = document.querySelector('.recording-library-panel').getBoundingClientRect();
          return rect.y >= panel.y && rect.bottom <= panel.bottom ? node.textContent : undefined;
        })()`);
        check(
          preview?.includes(speaker) && preview.includes(line),
          "Wrong seek preview: " + preview,
        );
      };
      const currentTime = () => evaluate("document.querySelector('audio').currentTime");
      const before = await currentTime();
      mouse("mouseMove", target.start);
      await assertPreview("演示队友 A", "中路集合");
      if (process.env.SHANGHAO_SEEK_CAPTURE) {
        const image = await window.webContents.capturePage();
        await fs.writeFile(process.env.SHANGHAO_SEEK_CAPTURE, image.toPNG());
      }
      mouse("mouseDown", target.start);
      window.webContents.sendInputEvent({
        type: "mouseMove",
        x: target.next,
        y: target.y,
        modifiers: ["leftButtonDown"],
      });
      await assertPreview("演示队友 B", "河道视野");
      check((await currentTime()) === before, "Dragging sought before release");
      mouse("mouseUp", target.next);
      await pause(100);
      const released = await currentTime();
      check(Math.abs(released - 74) < 3, "Release should seek exactly to the preview point");
      await evaluate("document.querySelector('.recording-timeline').focus()");
      window.webContents.sendInputEvent({ type: "keyDown", keyCode: "End" });
      window.webContents.sendInputEvent({ type: "keyUp", keyCode: "End" });
      await pause(100);
      check((await currentTime()) === 800, "Native keyboard seek should still work");
      console.log(
        JSON.stringify({
          hoverTranscript: true,
          previewBeforeSeek: true,
          released,
          keyboardSeek: true,
        }),
      );
      clearTimeout(deadline);
      window.destroy();
      app.quit();
      return;
    }
    await window.webContents.executeJavaScript(`(()=>{
      const text=document.querySelector('.voice-memory-detail');
      if(!text.textContent.includes('先集合、补足河道视野'))throw Error('saved legacy summary disappeared');
      if(document.querySelector('.recording-clips-panel'))throw Error('clip editor is expanded by default');
    })()`);
    const readingLayout = await window.webContents.executeJavaScript(`(()=>{
      const rect=selector=>document.querySelector(selector).getBoundingClientRect();
      const toolbar=rect('.recording-library-toolbar'), first=rect('.transcript-paragraph');
      const text=rect('.voice-memory-detail'), panel=rect('.recording-library-panel');
      if(toolbar.height>40)throw Error('library toolbar height is '+toolbar.height+'px; expected at most 40px');
      if(first.top>panel.top+280)throw Error('transcript still pushed below controls: '+JSON.stringify({offset:first.top-panel.top,panelTop:panel.top,textHeight:text.height,detailChildren:Array.from(document.querySelector('.voice-memory-detail').children).map(child=>({className:child.className||child.tagName,top:child.getBoundingClientRect().top,height:child.getBoundingClientRect().height})),children:Array.from(document.querySelector('.recording-detail-swap').children).map(child=>({className:child.className||child.tagName,top:child.getBoundingClientRect().top,height:child.getBoundingClientRect().height}))}));
      const visiblePanelHeight=Math.min(panel.bottom,innerHeight)-panel.top;
      const readingSpace=Math.min(panel.bottom, innerHeight)-first.top;
      // Short desktop work areas still reserve most of the panel for transcripts.
      const minimumReadingSpace=Math.min(innerHeight*.45,visiblePanelHeight*.54);
      if(readingSpace<minimumReadingSpace)throw Error('transcript gets too little first-screen reading space: '+JSON.stringify({viewport:[innerWidth,innerHeight],panelTop:panel.top,panelBottom:panel.bottom,firstParagraphTop:first.top,readingSpace,minimumReadingSpace}));
      const source=document.querySelector('.transcript-source-control');
      const processing=document.querySelector('.recording-player-head .recording-processing-settings');
      if(!processing||processing.open||processing.querySelector('.recording-model-actions button')?.checkVisibility())throw Error('transcription tools must be folded into the player');
      if(!processing.contains(source)||source.checkVisibility())throw Error('transcript metadata must stay out of the reading area');
      const filters=document.querySelector('.recording-content-filters');
      if(filters.open||filters.querySelector('select').checkVisibility())throw Error('filters crowd the recording list');
      filters.querySelector('summary').click();
      if(!filters.querySelector('select').checkVisibility())throw Error('recording filters are inaccessible');
      filters.querySelector('summary').click();
      processing.querySelector('summary').click();
      if(!processing.querySelector('.recording-model-actions button')?.checkVisibility())throw Error('retranscription action is inaccessible');
      if(rect('.transcript-paragraph').top!==first.top)throw Error('opening transcription settings displaced the transcript');
      processing.querySelector('summary').click();
      const overview=document.querySelector('.recording-overview');
      const copy=overview.querySelector('.recording-overview-copy');
      const heading=document.querySelector('.recording-transcript-heading');
      if(!copy?.textContent.includes('约好下次开局')||overview.querySelector('ul, summary')||
        copy.scrollHeight>copy.clientHeight+1||copy.scrollWidth>copy.clientWidth+1)throw Error('legacy summary is not one complete paragraph');
      if(heading.textContent.trim()!=='文字稿'||heading.nextElementSibling.className!=='voice-memory-transcript')throw Error('transcript heading has extra controls');
      if(rect('.recording-overview h4').left!==copy.getBoundingClientRect().left||
        parseFloat(getComputedStyle(copy).lineHeight)<22)throw Error('summary text is cramped or misaligned');
      const timeline=document.querySelector('.voice-memory-timeline');
      if(timeline)throw Error('manual markers duplicated below text');
      const storage=document.querySelector('.recording-storage-settings');
      storage.querySelector('summary').click();
      if(!document.querySelector('[aria-label="录音库自动清理容量上限"]').checkVisibility())throw Error('storage controls cannot open');
      if(rect('.transcript-paragraph').top!==first.top)throw Error('storage settings displaced transcript');
      storage.querySelector('summary').click();
      return {toolbarHeight:toolbar.height,firstParagraphTop:first.top,readingSpace};
    })()`);
    await pause(100);
    const version = require("../package.json").version;
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("invalid_release_version");
    const assetDirectory =
      process.env.SHANGHAO_RELEASE_CAPTURE === "1"
        ? path.resolve(__dirname, "../../../docs/assets/releases", `v${version}`)
        : await fs.mkdtemp(path.join(os.tmpdir(), "shanghao-recording-feedback-images-"));
    await fs.mkdir(assetDirectory, { recursive: true });
    const geometry = [];
    for (const index of [0, 1, 2, 3]) {
      const frame = await window.webContents.executeJavaScript(`(async()=>{
        const dots=[...document.querySelectorAll('.recording-marker-dot')];dots[${index}].click();await new Promise(r=>setTimeout(r,70));
        const range=document.querySelector('.recording-timeline'), rect=range.getBoundingClientRect(), dot=dots[${index}].getBoundingClientRect();
        const cue=document.querySelector('.recording-marker-bar'), title=document.querySelector('.recording-player-title').getBoundingClientRect(), slot=cue.getBoundingClientRect();
        const cueRect=cue.getBoundingClientRect();
        dots.forEach(dot=>dot.style.visibility='hidden');
        return {value:Number(range.value),max:Number(range.max),range:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},dot:{x:dot.x+dot.width/2,y:dot.y+dot.height/2},cueText:cue.textContent,cueBelowTitle:cueRect.top>=title.bottom,slotHeight:slot.height};
      })()`);
      await pause(150);
      const crop = {
        x: Math.floor(frame.range.x),
        y: Math.floor(frame.range.y - 3),
        width: Math.ceil(frame.range.width),
        height: 26,
      };
      const native = await window.webContents.capturePage(crop);
      const bitmap = native.toBitmap(),
        size = native.getSize();
      let minX = Infinity,
        maxX = -1,
        minY = Infinity,
        maxY = -1;
      for (let y = 0; y < size.height; y++)
        for (let x = 0; x < size.width; x++) {
          const offset = (y * size.width + x) * 4,
            b = bitmap[offset],
            g = bitmap[offset + 1],
            r = bitmap[offset + 2];
          if (r >= 45 && r <= 62 && g >= 128 && g <= 151 && b >= 220 && b <= 242) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      check(maxX >= minX, "blue native range thumb was not rendered");
      const blue = { x: crop.x + (minX + maxX + 1) / 2, y: crop.y + (minY + maxY + 1) / 2 };
      const delta = Math.hypot(blue.x - frame.dot.x, blue.y - frame.dot.y);
      check(delta < 1, `marker/thumb center mismatch at ${frame.value}s: ${delta}px`);
      check(frame.cueBelowTitle, "marker cue overlapped the recording title");
      check(frame.cueText.includes("截取片段"), "marker clip action is missing");
      check(frame.slotHeight <= 42, "persistent marker bar is too tall");
      geometry.push({
        seconds: frame.value,
        blueCenter: blue,
        redCenter: frame.dot,
        deltaPx: delta,
      });
      await window.webContents.executeJavaScript(
        "document.querySelectorAll('.recording-marker-dot').forEach(dot=>dot.style.visibility='')",
      );
    }
    const expiry = await window.webContents.executeJavaScript(`(async()=>{
      const pause=ms=>new Promise(r=>setTimeout(r,ms));
      document.querySelectorAll('.recording-marker-dot')[1].click();await pause(50);
      const slot=document.querySelector('.recording-marker-bar'), before=slot.getBoundingClientRect();
      const cueVisible=!!slot;await pause(2600);
      const after=slot.getBoundingClientRect();
      return {cueVisible,remainsVisible:!!document.querySelector('.recording-marker-bar'),slotStable:before.height===after.height&&before.top===after.top,
        autoCleanup:document.querySelector('[aria-label="自动将可清理的录音移入回收站"]')?.getAttribute('aria-pressed')==='true',
        noManualCleanup:![...document.querySelectorAll('button')].some(button=>/扫描|清理废录音|手动清理/.test(button.textContent)),
        transcriptVisible:document.body.textContent.includes('演示：大家先在中路集合')};
    })()`);
    check(
      Object.values(expiry).every(Boolean),
      `recording cue/cleanup regression: ${JSON.stringify(expiry)}`,
    );
    await window.webContents.executeJavaScript(
      "document.querySelectorAll('.recording-marker-dot')[2].click()",
    );
    await pause(70);
    await fs.writeFile(
      path.join(assetDirectory, "recording-library.png"),
      (await window.webContents.capturePage()).toPNG(),
    );
    await window.webContents.executeJavaScript(
      "document.querySelector('.voice-memory-detail').scrollIntoView({block:'start'})",
    );
    await pause(100);
    const region = await window.webContents.executeJavaScript(
      "(()=>{const r=document.querySelector('.voice-memory-detail').getBoundingClientRect();return {x:Math.floor(r.x),y:Math.max(0,Math.floor(r.y)),width:Math.ceil(r.width),height:Math.min(1000,Math.ceil(r.height))}})()",
    );
    await fs.writeFile(
      path.join(assetDirectory, "voice-memory-demo.png"),
      (await window.webContents.capturePage(region)).toPNG(),
    );
    const resizeForReading = (width, height) => window.setContentSize(
      Math.min(width, Number(process.env.SHANGHAO_RECORDING_TEST_WIDTH ?? width)),
      Math.min(height, Number(process.env.SHANGHAO_RECORDING_TEST_HEIGHT ?? height)),
    );
    resizeForReading(1120, 950);
    await pause(120);
    const narrow = await window.webContents.executeJavaScript(`(()=>{
      document.querySelector('.recording-processing-settings').open=true;
      const tools=document.querySelector('.recording-model-controls').getBoundingClientRect();
      const panel=document.querySelector('.recording-library-panel').getBoundingClientRect();
      if(tools.left<panel.left||tools.right>panel.right||!tools.height)throw Error('transcription settings escape the narrow player');
      const paragraph=document.querySelector('.transcript-paragraph > span');
      return {
        noOverflow:document.documentElement.scrollWidth<=innerWidth,
        readableText:parseFloat(getComputedStyle(paragraph).fontSize)>=14,
        transcriptWidth:paragraph.getBoundingClientRect().width,
        viewport:innerWidth,paragraphRect:document.querySelector('.transcript-paragraph').getBoundingClientRect().toJSON(),
        textRect:paragraph.getBoundingClientRect().toJSON(),panelRect:document.querySelector('.recording-library-panel').getBoundingClientRect().toJSON(),
      };
    })()`);
    check(
      narrow.noOverflow && narrow.readableText && narrow.transcriptWidth > 300,
      "narrow recording layout: " + JSON.stringify(narrow),
    );
    await pause(60);
    await fs.writeFile(
      path.join(assetDirectory, "recording-library-narrow.png"),
      (await window.webContents.capturePage()).toPNG(),
    );
    const summaryStates = [];
    await window.webContents.executeJavaScript(
      "document.querySelector('.recording-processing-settings').open=false",
    );
    await pause(80);
    await fs.writeFile(
      path.join(assetDirectory, "recording-library-narrow-reading.png"),
      (await window.webContents.capturePage()).toPNG(),
    );
    for (const state of ["organizing", "failed"]) {
      await window.webContents.executeJavaScript(
        `window.dispatchEvent(new CustomEvent('recording-fixture-state',{detail:'${state}'}))`,
      );
      await pause(80);
      summaryStates.push(
        await window.webContents.executeJavaScript(`(()=>{
        document.querySelector('.recording-library-panel').scrollTop=0;
        const overview=document.querySelector('.recording-overview'), paragraph=document.querySelector('.transcript-paragraph');
        const first=paragraph.getBoundingClientRect(), panel=document.querySelector('.recording-library-panel').getBoundingClientRect();
        if(overview.getBoundingClientRect().height>40)throw Error('empty summary became a large panel: '+JSON.stringify({state:'${state}',text:overview.textContent,height:overview.getBoundingClientRect().height}));
        if(first.top>panel.top+280)throw Error('summary state pushes transcript below first screen: '+JSON.stringify({state:'${state}',viewport:[innerWidth,innerHeight],offset:first.top-panel.top,items:[...document.querySelector('.voice-memory-detail').children].map(item=>[item.className,item.getBoundingClientRect().height])}));
        if(document.querySelector('.voice-memory-audio-trajectory'))throw Error('decorative processing block restored');
        const details=document.querySelector('.recording-game-context');
        if(details)throw Error('game context controls occupy the transcript view');
        return {status:overview.textContent,firstParagraphTop:first.top};
      })()`),
      );
      await fs.writeFile(
        path.join(assetDirectory, `recording-library-${state}.png`),
        (await window.webContents.capturePage()).toPNG(),
      );
    }
    resizeForReading(1440, 1080);
    await window.webContents.executeJavaScript(
      "window.dispatchEvent(new CustomEvent('recording-fixture-state',{detail:'dense'}));document.querySelector('.recording-library-panel').scrollTop=0",
    );
    await pause(250);
    const density = await window.webContents.executeJavaScript(`(()=>{
      const rows=[...document.querySelectorAll('.transcript-paragraph')], first=rows[0];
      const notices=[...document.querySelectorAll('.transcript-review-note')];
      if(notices.length!==1||notices[0].checkVisibility()||
        !notices[0].closest('.recording-processing-settings')||!notices[0].textContent.includes('回听核对'))throw Error('fusion reminder leaked into the reading area');
      const textStyle=getComputedStyle(first.querySelector(':scope > span')), rowStyle=getComputedStyle(first);
      const panel=document.querySelector('.recording-library-panel').getBoundingClientRect();
      const visibleBottom=Math.min(innerHeight,panel.bottom);
      const visibleRows=rows.filter(row=>{const r=row.getBoundingClientRect();return r.top>=panel.top&&r.bottom<=visibleBottom}).length;
      // Retain the 17-row desktop target, scaled for shorter work areas.
      const expectedRows=Math.min(17,Math.floor((visibleBottom-panel.top-280)/36));
      if(parseFloat(textStyle.fontSize)!==14||parseFloat(textStyle.lineHeight)>22.5)throw Error('transcript typography too loose');
      if(parseFloat(rowStyle.columnGap)>6||parseFloat(rowStyle.paddingTop)>6)throw Error('transcript gutters too loose');
      if(visibleRows<expectedRows)throw Error('too few paragraphs fit in reading viewport: '+JSON.stringify({visibleRows,expectedRows,viewport:[innerWidth,innerHeight]}));
      return {visibleRows,fontSize:parseFloat(textStyle.fontSize),lineHeight:parseFloat(textStyle.lineHeight),rowHeight:first.getBoundingClientRect().height,columnGap:parseFloat(rowStyle.columnGap)};
    })()`);
    await fs.writeFile(
      path.join(assetDirectory, "recording-library-dense.png"),
      (await window.webContents.capturePage()).toPNG(),
    );
    window.setContentSize(1024, 768);
    await window.loadURL(
      `${process.env.SHANGHAO_TEST_ORIGIN ?? "http://127.0.0.1:5195"}/@fs/${fixture}?layout`,
    );
    await window.webContents.executeJavaScript(`(async()=>{
      const selector='.recording-player-head .recording-processing-settings';
      for(let i=0;i<120&&!document.querySelector(selector);i++)await new Promise(r=>setTimeout(r,40));
      const settings=document.querySelector(selector);
      if(!settings?.querySelector('summary').checkVisibility())throw Error('settings toolbar is hidden at 1024px');
      settings.querySelector('summary').click();
      const menu=settings.querySelector('.recording-model-controls').getBoundingClientRect();
      const panel=document.querySelector('.recording-library-panel').getBoundingClientRect();
      if(!menu.height||menu.left<panel.left||menu.right>panel.right||menu.bottom>panel.bottom)throw Error('settings menu clips with the settings sidebar');
    })()`);
    const report = {
      passed: true,
      actualComponent: true,
      syntheticOnly: true,
      geometry,
      ...expiry,
      narrow,
      readingLayout,
      summaryStates,
      density,
      screenshotDirectory: assetDirectory,
      screenshots: [
        "recording-library.png",
        "voice-memory-demo.png",
        "recording-library-narrow.png",
        "recording-library-narrow-reading.png",
        "recording-library-organizing.png",
        "recording-library-failed.png",
        "recording-library-dense.png",
      ],
    };
    await fs.writeFile(
      path.join(os.tmpdir(), "shanghao-recording-feedback-result.json"),
      JSON.stringify(report, null, 2),
    );
    console.log(JSON.stringify(report));
    clearTimeout(deadline);
    window.destroy();
    app.quit();
  } catch (error) {
    await fs.writeFile(
      path.join(os.tmpdir(), "shanghao-recording-feedback-failure.png"),
      (await window.webContents.capturePage()).toPNG(),
    );
    console.error(error);
    clearTimeout(deadline);
    app.exit(1);
  }
});
