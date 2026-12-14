/* Run with Node and Playwright installed for QA only. No server needed. */
const {chromium, firefox, webkit} = require('playwright');
const {pathToFileURL} = require('node:url');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const [engine = 'chrome', root = '.', stage = 'after'] = process.argv.slice(2);
const mobile = engine === 'mobile';
const before = stage === 'before';
const out = 'evidence/' + stage + '/' + engine;
fs.mkdirSync(out, {recursive:true});
const errors = [], metrics = [];
const file = name => pathToFileURL(path.resolve(root, name)).href;
const guitar = file('01-guitar-chords/akkordoschitalka.html');
const music = file('02-color-music/tsvetomuzyka.html');
const click = (p,id) => p.locator('#'+id).click();
const select = (p,id,value) => p.selectOption('#'+id,String(value));
const section = (p,id) => p.locator('[data-tab="'+id+'"]').click();

function monitor(p) {
  p.setDefaultTimeout(6000);
  p.on('pageerror', e => errors.push(e.stack || e.message));
  p.on('console', m => { if(m.type()==='error') errors.push(m.text()) });
  p.on('request', r => { if(/^https?:/.test(r.url())) errors.push(r.url()) });
  p.on('dialog', async d => {
    if(d.type()!=='confirm') errors.push(d.message());
    await d.accept();
  });
}

async function screen(p,width,id) {
  await p.evaluate(()=>document.fonts.ready);
  const sizes = await p.evaluate(()=>{
    const doc = document.documentElement;
    const clipped = [...document.querySelectorAll('button, .panel, .controls, .actions, .row, .choice, .tabs, .fields')]
      .filter(el=>el.clientWidth && el.scrollWidth > el.clientWidth+2)
      .map(el=>(el.id||el.className)+' '+el.innerText.slice(0,20));
    const overlap = [...document.querySelectorAll('.actions,.row,.fields,.tabs,.controls,.choice,.notes,.voicings')]
      .some(group=>{
        const boxes = [...group.children].map(c=>c.getBoundingClientRect());
        return boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 &&
          Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
      });
    return {viewport:innerWidth,overflow:doc.scrollWidth-doc.clientWidth,clipped,overlap};
  });
  const result={width,id,...sizes};
  console.log(JSON.stringify(result));
  metrics.push(result);
  if(!before && (sizes.overflow>1 || sizes.clipped.length || sizes.overlap || sizes.viewport!==width))
    errors.push(JSON.stringify(result));
  await p.screenshot({path:out+'/'+width+'-'+id+'.png',fullPage:true});
  for(const el of await p.locator('.keyboard-scroll:visible,.board-wrap:visible,.tablewrap:visible').all()){
    const ok=await el.evaluate(e=>{
      const prev=e.scrollLeft; e.scrollLeft=e.scrollWidth;
      const end=e.scrollLeft+e.clientWidth>=e.scrollWidth-1; e.scrollLeft=0;
      const start=e.scrollLeft===0; e.scrollLeft=prev;
      return start&&end;
    });
    if(!ok) errors.push('scroll '+id+' '+width);
  }
}

async function gallery(p,width) {
  await p.goto(guitar);
  await click(p,'clearBoard');
  for(const [i,f] of [3,3,2,0,1,0].entries()){
    const button=p.locator('#analyzeBoard button[aria-label^="'+(6-i)+'-я струна, лад '+f+',"]');
    if(mobile)await button.tap();else await button.click();
  }
  assert.equal(await p.locator('#analysisResult .big').innerText(),'C/G');
  await screen(p,width,'guitar');
  await p.locator('#analysisResult .primary').click();
  await select(p,'range',5);
  await screen(p,width,'find');
  await p.goto(music);
  await select(p,'root','C♯');
  await select(p,'quality','maj9');
  await select(p,'inv',4);
  await screen(p,width,'lab');
  await click(p,'toFree');
  await screen(p,width,'free');
  await section(p,'scale');
  await select(p,'keySelect','C♯');
  await screen(p,width,'scale');
  await section(p,'ear');
  await select(p,'exercise','interval');
  await p.evaluate(()=>{
    const random=Math.random,values=[1.1/12,3.1/12];
    try{Math.random=()=>values.shift()??random();document.getElementById('newQuestion').click()}
    finally{Math.random=random}
  });
  await p.locator('[data-answer="4"]').click();
  await screen(p,width,'ear');
  await section(p,'learn');
  await screen(p,width,'learn');
  await section(p,'settings');
  await click(p,'theme');
  await screen(p,width,'settings');
}

async function run(){
  const type = engine==='firefox'?firefox:engine==='webkit'||mobile?webkit:chromium;
  const options = engine==='chrome'?{channel:'chrome'}:{};
  const b=await type.launch(options);
  console.log(engine,b.version(),stage);
  try {
    for(const width of mobile?[360,390,768]:[360,390,768,1366,1920]){
      const ctx=await b.newContext({offline:type!==webkit,viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,locale:'ru-RU'});
      await ctx.route(/^https?:/i, route=>route.abort());
      const p=await ctx.newPage(); monitor(p);
      try{await gallery(p,width)}catch(e){errors.push(String(e));console.error(e)}
      await ctx.close();
    }
    if(!before) await interactions(b,type,options);
  } finally{
    await b.close();
    fs.writeFileSync(out+'/results.json',JSON.stringify({metrics,errors},null,2));
    console.log('SCREENS',metrics.length,'ERRORS',errors);
  }
  assert.deepEqual(errors,[]);
}
run().catch(e=>{console.error(e);process.exitCode=1});

async function interactions(browser,type,options){
  const settings={offline:type!==webkit,viewport:{width:mobile?390:1366,height:900},isMobile:mobile,hasTouch:mobile,locale:'ru-RU'};
  const ctx=await browser.newContext(settings);
  await ctx.route(/^https?:/i,route=>route.abort());
  const p=await ctx.newPage(); monitor(p);
  const press=id=>click(p,id),choose=(id,v)=>select(p,id,v),tab=id=>section(p,id);
  const read=fn=>p.evaluate(fn);
  const held=()=>p.locator('#freeKeys [aria-pressed=true]').evaluateAll(keys=>keys.map(k=>+k.dataset.midi));
  const check=async (name,fn)=>{
    try{await fn();console.log('PASS',name)}
    catch(e){errors.push(name+' '+String(e));console.error('FAIL',name,e)}
  };
  await check('guitar',async()=>{
    await p.goto(guitar);
    await press('clearNotes');
    for(const n of [0,4,7])await p.locator('[data-note="'+n+'"]').click();
    await choose('bass',4);
    await press('playNotes');
    await p.locator('#analysisResult .primary').click();
    assert.equal(await p.inputValue('#findBass'),'4');
    for(const bass of [4,7,0,2,'root','any']){
      await choose('findBass',bass);
      const pitches=await p.locator('.shape').evaluateAll(cards=>cards.map(c=>Math.min(...c.innerText.split(' ').map((f,i)=>f==='x'?Infinity:+f+[40,45,50,55,59,64][i]))%12));
      assert.ok(pitches.length && (bass==='any'||pitches.every(pc=>pc===(bass==='root'?0:bass))));
    }
    await choose('root',3);await choose('quality',18);await choose('range',5);await choose('findBass','root');
    assert.equal(await p.locator('.shape').count(),0);
    await choose('root',0);await choose('quality',0);
    assert.equal(await p.locator('#findBoard .root,#findBoard .target').count(),11);
    await press('playChord');await p.locator('[data-shape="0"]').click();await press('stop');
    assert.equal(await read(()=>playing.size),0);
    await press('tabAnalyze');await press('clearBoard');
    for(const [i,f] of [-1,3,5,5,5,3].entries())if(f>=0)await p.locator('[data-pos="'+i+'-'+f+'"]').click();
    assert.equal(await p.locator('#analysisResult .big').innerText(),'C');
    await p.locator('[data-pos="4-4"]').focus();await p.keyboard.press('Enter');
    assert.equal(await read(()=>document.activeElement.dataset.pos),'4-4');
    assert.equal(await p.locator('#analysisResult .big').innerText(),'Cm');
    await press('playBoard');await press('tabFind');
    assert.equal(await read(()=>playing.size),0);
    assert.equal(await p.innerText('#audioStatus'),'');
  });
  await check('lab and free',async()=>{
    await p.goto(music);
    await press('compare');await press('playChord');await press('arp');
    console.log('WEB AUDIO',await read(()=>[audio?.state,audio?.currentTime,voices.size,document.getElementById('soundStatus').textContent]));
    await p.waitForFunction(()=>audio?.state==='running'&&voices.size>0);
    const started=await read(()=>audio.currentTime);
    await p.waitForFunction(t=>audio.currentTime>t+.05,started);
    await read(()=>{window.pendingEnds=voices.size;for(const osc of voices)osc.addEventListener('ended',()=>window.pendingEnds--)});
    await press('stop');
    await p.waitForFunction(()=>window.pendingEnds===0);
    console.log('PASS audio clock and ended events');
    await press('stop');assert.equal(await read(()=>voices.size),0);
    await p.locator('#labKeys [data-midi="60"]').click();
    await choose('root','B');await choose('quality','9');await choose('bass','C');await press('toFree');
    assert.deepEqual(await held(),[48,71,75,78,81,85]);
    await press('playFree');await p.locator('[data-remove="48"]').click();
    assert.deepEqual(await held(),[71,75,78,81,85]);
    await press('clearFree');await choose('octave',48);
    const key=p.locator('#freeKeys [data-midi="48"]');
    if(mobile)await key.tap();else await key.click();
    await choose('octave',60);assert.deepEqual(await held(),[48]);
    await key.focus();await p.keyboard.press('Space');assert.deepEqual(await held(),[]);
    assert.equal(await read(()=>voices.size),0);assert.equal(await read(()=>document.activeElement.dataset.midi),'60');
    await choose('octave',48);await press('freeSelectMode');
    await p.locator('#freeSelectMode').focus();
    await p.keyboard.press('a');await p.keyboard.press('d');await p.keyboard.press('g');
    assert.deepEqual(await held(),[60,64,67]);
    await p.locator('#octave').focus();await p.keyboard.press('a');assert.deepEqual(await held(),[60,64,67]);
    await p.keyboard.press('Tab');assert.equal(await read(()=>document.activeElement.id),'allColors');
    await press('allColors');await press('freePlayMode');await press('demo');
    await p.waitForFunction(()=>document.querySelector('#freeKeys .sounding')&&document.querySelector('#freeCircle .sounding'));
    assert.deepEqual(await held(),[60,64,67]);await press('stop');
    assert.equal(await p.locator('.sounding').count(),0);
    await p.locator('[data-match-root="C"][data-match-type="maj"]').click();
    assert.equal(await p.innerText('#chordTitle'),'C');
    await tab('learn');await p.locator('[data-type="slash"]').click();assert.equal(await p.innerText('#chordTitle'),'C/G');
  });
  await check('fifths and scales',async()=>{
    await p.goto(music);await tab('scale');
    for(const n of ['C♯','D♭','C♭','B','G♭','F♯']){
      await choose('keySelect',n);
      for(const mode of ['major','minor']){
        const sel=p.locator('[data-key="'+n+'"][data-mode="'+mode+'"]');
        await sel.click();await sel.press('Enter');
        assert.equal(await p.inputValue('#keySelect'),n);
        assert.equal(await p.inputValue('#mode'),mode);
        assert.equal(await sel.getAttribute('aria-pressed'),'true');
        assert.equal(await read(()=>document.activeElement.dataset.key),n);
      }
    }
    await choose('mode','harmonic');
    await press('playScale');await press('playCadence');
    for(let i=0;i<7;i++)await p.locator('[data-degree="'+i+'"]').click();
    await p.locator('#scaleKeys .key').first().click();
    for(const seq of ['0,4,5,3','1,4,0','0,5,3,4','0,3,4,0']){await choose('progression',seq);await press('playProg')}
    await tab('ear');assert.equal(await read(()=>voices.size),0);
  });
  await check('six exercises',async()=>{
    await p.goto(music);await tab('ear');await choose('earRoot','fixed');await choose('earStyle','arp');
    const start=await read(()=>stat.total);
    for(const ex of ['triad','triad4','seventh','all','interval','note']){
      await choose('exercise',ex);await press('newQuestion');
      assert.ok(await p.isHidden('#earResult'));
      await press('repeat');await press('reference');
      const answer=await read(()=>question.correct);
      await p.locator('[data-answer="'+answer+'"]').click();assert.ok(await p.isVisible('#earResult'));
      await press('hearResult');await press('newQuestion');await press('reveal');
    }
    assert.equal(await read(()=>stat.total),start+6);
    await tab('settings');await press('resetStats');assert.equal(await read(()=>stat.total),0);
    await press('resetColors');await choose('notation','de');await press('testSound');await press('stop');
    assert.equal(await p.innerText('#soundStatus'),'');
  });
  await check('piano samples, polyphony and borderless keys', async()=>{
    await p.goto(music);
    await tab('free');
    await choose('octave',48);
    await press('freePlayMode');
    await p.keyboard.press('a');
    await p.keyboard.press('d');
    await p.keyboard.press('g');
    await p.waitForFunction(()=>voices.size===3 && document.querySelector('#freeKeys .sounding'));
    const voicesNow=await read(()=>Array.from(voices,s=>[s.pitch,s instanceof AudioBufferSourceNode]));
    assert.deepEqual(voicesNow,[[60,true],[64,true],[67,true]]);
    await p.keyboard.press('a');
    assert.equal(await read(()=>voices.size),3);
    await press('stop');
    await press('freeSelectMode');
    await choose('octave',60);
    for(const n of [60,64,67]){
      const key=p.locator('#freeKeys [data-midi="'+n+'"]');
      if(mobile) await key.tap();else await key.click();
    }
    await press('playFree');
    await p.waitForFunction(()=>document.querySelectorAll('#freeKeys .sounding').length===3);
    for(const dark of [false,true]){
      if(dark)await press('theme');
      const plain=await p.locator('#freeKeys .key').evaluateAll(keys=>keys.every(k=>{
        const style=getComputedStyle(k);
        return style.outlineStyle==='none'&&style.borderTopWidth==='0px'&&style.borderLeftWidth==='0px';
      }));
      assert.ok(plain);
      await p.locator('#freeKeys').screenshot({path:out+'/keys-'+(dark?'dark':'light')+'.png'});
    }
    await press('stop');
    await p.locator('#freeKeys [data-midi="60"]').focus();
    await p.keyboard.press('Tab');
    assert.ok(await read(()=>document.activeElement.matches('.key:focus-visible')&&
      getComputedStyle(document.activeElement,'::before').height==='4px'));
    await tab('settings');
    for(const tone of ['soft','piano']){
      await choose('timbre',tone);
      await press('testSound');
      assert.equal(await read(()=>voices.size),tone==='soft'?12:3);
      await press('stop');
    }
    // Render the same passage with both engines in the browser, without a microphone.
    const demo=await read(async()=>{
      const real=audio,rate=24000;
      const result=[];
      try{
        for(const [tone,channels] of [['soft',1],['piano',1],['piano',2]]){
          const off=new OfflineAudioContext(channels,rate*6,rate);
          audio={destination:off.destination, currentTime:0, resume:()=>Promise.resolve(),
            createGain:()=>off.createGain(),createWaveShaper:()=>off.createWaveShaper(),createOscillator:()=>off.createOscillator(),
            createBuffer:(...args)=>off.createBuffer(...args),createBufferSource:()=>off.createBufferSource()};
          $('timbre').value=tone;
          $('volume').value=70;
          const groups=[[48],[55],[60],[64],[67],[64],[48,55,60,64,67],[],[],[48,55,60,63,67]];
          sound([],'block',.46,null,groups.map(ch=>ch.map(n=>noteOf(n))));
          const rendered=await off.startRendering();
          const data=rendered.getChannelData(0);
          if(channels===2){
            const right=rendered.getChannelData(1);
            let peak=0,energy=0,difference=0,pcm='';
            for(let i=0;i<data.length;i++){
              difference+=Math.abs(data[i]-right[i]);
              for(const x of [data[i],right[i]]){
                peak=Math.max(peak,Math.abs(x));
                energy+=x*x;
                const y=Math.round(x*32767);
                pcm+=String.fromCharCode(y&255,(y>>8)&255);
              }
            }
            if(!(difference>1))throw Error('Missing stereo separation');
            result.push({tone:'stereo',peak,rms:Math.sqrt(energy/(2*data.length)),pcm:btoa(pcm)});
            stop();
            continue;
          }
          let peak=0,energy=0,pcm='';
          for(const x of data){
            peak=Math.max(peak,Math.abs(x));
            energy+=x*x;
            const y=Math.round(x*32767);
            pcm+=String.fromCharCode(y&255,(y>>8)&255);
          }
          result.push({tone,peak,rms:Math.sqrt(energy/data.length),pcm:btoa(pcm)});
          stop();
        }
      }finally{audio=real}
      return result;
    });
    for(const {tone,peak,rms,pcm} of demo){
      console.log('PIANO DEMO',tone,peak,rms);
      assert.ok(peak>.02&&peak<1&&rms>.002);
      fs.writeFileSync(out+'/'+tone+'.s16le', Buffer.from(pcm,'base64'));
    }
    console.log('PASS rendered both timbres, 24000 Hz mono + stereo piano');
  });
  await check('twelve loud notes without clipping',async()=>{
    const result=await read(async()=>{
      // Same bank, levels and start times, once straight to output and once protected.
      const peaks=[];
      for(const protectedOutput of [false,true]){
        const off=new OfflineAudioContext(2,48000,48000);
        const sink=protectedOutput?outputFor(off):off.destination;
        for(let m=91;m<103;m++){
          const {source,gain,end}=pianoVoice(off,m,0,.98,.56);
          source.connect(gain);gain.connect(sink);source.start(0);source.stop(end);
        }
        const buffer=await off.startRendering();
        let peak=0;
        for(let ch=0;ch<2;ch++)for(const v of buffer.getChannelData(ch))peak=Math.max(peak,Math.abs(v));
        peaks.push(peak);
      }
      return peaks;
    });
    console.log('PIANO PEAKS',result);
    assert.ok(result[0]>1&&result[1]>.75&&result[1]<.97);
    await tab('free');await press('freePlayMode');
    await p.locator('#freePlayMode').focus();
    for(const letter of 'awsedftgyhuj')await p.keyboard.press(letter);
    assert.equal(await read(()=>voices.size),12);
    await p.keyboard.press('j');
    assert.equal(await read(()=>voices.size),12);
    await p.keyboard.press('k');
    assert.equal(await read(()=>voices.size),12);
    await press('stop');
  });
  await check('transient key colour with permanent colours off',async()=>{
    await p.goto(music);
    await tab('settings');
    await choose('notation','ru');
    await choose('timbre','piano');
    await press('resetColors');
    if(!await read(()=>document.body.classList.contains('dark')))await press('theme');
    await tab('free');
    await press('freePlayMode');
    await choose('octave',48);
    if(await read(()=>$('allColors').checked))await press('allColors');
    const key=m=>p.locator('#freeKeys [data-midi="'+m+'"]');
    const bg=m=>key(m).evaluate(e=>getComputedStyle(e).backgroundColor);
    const waitForColour=m=>p.waitForFunction(m=>{
      const k=document.querySelector('#freeKeys [data-midi="'+m+'"].sounding');
      const c=document.querySelector('#freeCircle [data-tone="'+(m%12)+'"].sounding');
      return k&&c&&getComputedStyle(k).backgroundColor===getComputedStyle(c).fill;
    },m);
    assert.equal(await bg(48),'rgb(255, 255, 255)');
    assert.equal(await bg(49),'rgb(48, 50, 56)');
    for(const m of [48,49]){
      if(mobile)await key(m).tap();else await key(m).click();
      await waitForColour(m);
      assert.equal(await key(m).getAttribute('aria-pressed'),'false');
      await p.waitForFunction(()=>!document.querySelector('#freeKeys .sounding'));
    }
    assert.equal(await bg(48),'rgb(255, 255, 255)');
    assert.equal(await bg(49),'rgb(48, 50, 56)');
    await press('freePlayMode');
    await p.locator('#freePlayMode').focus();
    await key(60).evaluate(k=>k.parentElement.parentElement.scrollLeft=k.offsetLeft);
    for(const letter of ['a','d','g'])await p.keyboard.press(letter);
    for(const m of [60,64,67])await waitForColour(m);
    await p.locator('#freeKeys').screenshot({path:out+'/keys-play.png'});
    await press('stop');
    assert.equal(await bg(60),'rgb(255, 255, 255)');
    assert.deepEqual(await held(),[]);
    await tab('settings');
    await p.locator('[data-color="1"]').evaluate(e=>{e.value='#6020ac';e.dispatchEvent(new Event('change'))});
    await p.locator('#volume').focus();await p.keyboard.press('Home');
    await tab('free');
    await p.locator('#freePlayMode').focus();await p.keyboard.press('w');
    await waitForColour(61);
    assert.equal(await bg(61),'rgb(96, 32, 172)');
    assert.equal(await key(61).evaluate(k=>getComputedStyle(k).color),'rgb(255, 255, 255)');
    assert.equal(await read(()=>voices.size),0);
    await p.reload();await tab('free');
    assert.equal(await read(()=>$('allColors').checked),false);
    await press('freeSelectMode');
    if(mobile)await key(49).tap();else await key(49).click();
    assert.equal(await bg(49),'rgb(96, 32, 172)');
    await press('freePlayMode');await press('stop');
    assert.deepEqual(await held(),[49]);
    assert.equal(await bg(49),'rgb(96, 32, 172)');
    await press('allColors');
    assert.equal(await bg(48),'rgb(229, 57, 53)');
  });
  await check('audio denied',async()=>{
    const q=await ctx.newPage();monitor(q);
    await q.addInitScript(()=>{window.AudioContext=window.webkitAudioContext=undefined});
    for(const url of [music,guitar]){
      await q.goto(url);
      if(url===music){
        await section(q,'settings');
        await q.locator('#volume').focus();await q.keyboard.press('End');
        assert.equal(await q.evaluate(()=>+$('volume').value),100);
        await section(q,'lab');
      }
      await click(q,url===music?'playChord':'playNotes');
      assert.ok(await q.innerText(url===music?'#soundStatus':'#audioStatus'));
    }
    await q.close();
  });
  await ctx.close();
  await check('persistent profile restart',async()=>{
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'harmony-'));
    for(const second of [false,true]){
      const profile=await type.launchPersistentContext(dir,{...options,...settings});
      try{
        await profile.route(/^https?:/i,route=>route.abort());
        const page=await profile.newPage();monitor(page);await page.goto(music);
        if(!second){
          await section(page,'ear');await click(page,'newQuestion');await page.locator('[data-answer]').first().click();
          await section(page,'settings');await click(page,'theme');await select(page,'timbre','organ');
          await page.locator('#tempo').fill('119');await page.keyboard.press('Tab');
          await page.locator('#volume').focus();await page.keyboard.press('Home');
          await page.locator('[data-color="6"]').evaluate(el=>{el.value='#ffffff';el.dispatchEvent(new Event('change'))});
          assert.equal(await page.innerText('#storageNotice'),'');
        }else{
          const state=await page.evaluate(()=>[stat.total,colors[6],prefs.timbre,prefs.tempo,prefs.volume,prefs.dark]);
          console.log('RESTART',state);
          assert.deepEqual(state,[1,'#ffffff','organ',119,0,true]);
          await section(page,'free');
          const contrast=await page.locator('#freeKeys [data-midi="54"]').evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el).color]);
          assert.deepEqual(contrast,['rgb(255, 255, 255)','rgb(0, 0, 0)']);
        }
      }finally{await profile.close()}
    }
    fs.rmSync(dir,{recursive:true,force:true});
  });
}
