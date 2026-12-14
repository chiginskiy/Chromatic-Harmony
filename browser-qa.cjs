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
      const ctx=await b.newContext({offline:true,viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,locale:'ru-RU'});
      const p=await ctx.newPage(); monitor(p);
      try{await gallery(p,width)}catch(e){errors.push(String(e));console.error(e)}
      await ctx.close();
    }
    if(!before && typeof interactions==='function') await interactions(b,type,options);
  } finally{
    await b.close();
    fs.writeFileSync(out+'/results.json',JSON.stringify({metrics,errors},null,2));
    console.log('SCREENS',metrics.length,'ERRORS',errors);
  }
  assert.deepEqual(errors,[]);
}
run().catch(e=>{console.error(e);process.exitCode=1});
