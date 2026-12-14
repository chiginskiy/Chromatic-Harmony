'use strict';
// Run next to the unchanged independent QA script, on trusted project files only.
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/chromatic-qa.cjs','utf8');
const fixture=source.slice(source.indexOf('function load('),source.indexOf('async function main('));
const {load,file1,file2}=vm.runInNewContext(fixture+';({load,file1,file2})',{
  fs,vm,root:__dirname,path:require('node:path'),console,check:assert.ok
});
let passed=0;
function test(name,fn){
  const summary=fn();
  console.log('PASS',name,summary??'');
  passed++;
}
const g=load(file1),m=load(file2);
test('G1 inversion, open strings, external bass and minimum pitch',()=>g(`
  let checked=0,crossed=0;
  for(let root=0;root<12;root++)for(const quality of [0,1,9,10])for(const base of chord(root,quality)){
    const list=getShapes(root,quality,12,base);
    check(list.length>0&&list.length<=16);
    for(const {f} of list){
      const ns=f.flatMap((v,i)=>v<0?[]:[[40,45,50,55,59,64][i]+v]);
      check(Math.min(...ns)%12===base);
      if(ns[0]!==Math.min(...ns))crossed++;
      checked++;
    }
  }
  for(const [b,size] of [[7,16],[4,16],[0,16],[2,1]]){
    const list=getShapes(0,0,12,b);
    check(list.length>=size);
    for(const {f} of list){
      const notes=boardMidi(f);
      check(Math.min(...notes)%12===b);
      check([0,4,7].every(p=>notes.some(n=>n%12===p)));
      if(b===2)check(notes.filter(n=>n%12===b).length===1);
    }
  }
  check(crossed>0);
  ({checked,crossed})
`));
test('G2 map vs range, all positions',()=>g(`
  let cells=0;
  for(const max of [5,9,12,15])for(let r=0;r<12;r++){
    renderBoard($('findBoard'),false,r,0,max);
    const buttons=$('findBoard').children[0].children.filter(b=>b.tagName==='DIV'&&b.className?.startsWith('fret'));
    check(buttons.length===96);
    buttons.forEach((b,i)=>{
      const f=i%16,n=([64,59,55,50,45,40][Math.floor(i/16)]+f)%12;
      check(b.classList.contains('outside')===(f>max));
      check(b.classList.contains('root')===(f<=max&&n===r));
      check(b.classList.contains('target')===(f<=max&&[(r+4)%12,(r+7)%12].includes(n)));
      cells++;
    });
  }
  cells
`));
test('M4 144 questions, answer views, audio, extra enharmonics',()=>m(`
  const letters='CDEFGAB', steps=[0,1,1,2,2,3,3,4,5,5,6,6,7];
  function verify([a,b],iv){
    check(b.m-a.m===iv);
    check((letters.indexOf(b.s[0])-letters.indexOf(a.s[0])+7)%7===steps[iv]%7);
    for(const n of [a,b]){
      const pc=[0,2,4,5,7,9,11][letters.indexOf(n.s[0])]+[...n.s.slice(1)].reduce((v,c)=>v+(c==='♯'?1:-1),0);
      check((pc+12)%12===n.m%12);
    }
  }
  $('notation').value='en';$('notation').onchange();
  $('exercise').value='interval';$('earRoot').value='random';$('timbre').value='sine';
  const original=Math.random;
  let tritones=0;
  for(let root=0;root<12;root++)for(let iv=1;iv<=12;iv++){
    const random=[(root+.1)/12,(iv-.9)/12];Math.random=()=>random.shift();
    tones.length=0;newQuestion();answer(question.correct);
    verify(question.ns,iv);
    if(iv===6){check($('feedback').innerHTML.includes('увеличенная кварта'));tritones++}
    check(tones.length===2);
    question.ns.forEach(({m,s},i)=>{
      check(Math.abs(tones[i][0]-440*2**((m-69)/12))<1e-6);
      for(const id of ['earStaff','earCircle','earNotes'])check($(id).innerHTML.includes('>'+s+'<'),id+' '+s);
      check($('earKeys').innerHTML.includes('data-midi="'+m+'" aria-label="'+s+' '));
    });
  }
  Math.random=original;
  const roots=[...rootNames,'C♭','F♭','E♯','B♯'];
  for(const r of roots)for(let iv=1;iv<=12;iv++)verify(intervalNotes(r,iv),iv);
  check(intervalNotes('F♭',1)[1].s==='G♭♭'&&intervalNotes('G♯',4)[1].s==='B♯'&&intervalNotes('B',6)[1].s==='E♯');
  check(intervalNotes('C♯',6)[1].s==='F♯♯');
  ({tritones,additional:roots.length*12})
`));
test('M1 exact keys, spelling, removable chips and audio for every transfer',()=>m(`
  const keys=id=>[...$(id).innerHTML.matchAll(/data-midi="(\\d+)"[^>]*aria-pressed="true"/g)].map(x=>+x[1]);
  let transfers=0;
  function transfer(root,t,i,base){
    $('root').value=root;$('quality').value=t[0];$('inv').value=String(i);$('bass').value=base;
    renderLab();
    const ns=currentChord(),expected=ns.map(n=>n.m);
    check(String(keys('labKeys'))===String(expected));
    $('toFree').onclick();
    check(JSON.stringify(ns)===JSON.stringify(freeNotes()));
    check(String(keys('freeKeys'))===String(expected));
    check(expected.every(v=>$('freeNotes').innerHTML.includes('data-remove="'+v+'"')));
    tones.length=0;$('playFree').onclick();
    check(String(tones.map(([v])=>Math.round(69+12*Math.log2(v/440))))===String(expected));
    transfers++;
  }
  for(const r of rootNames)for(const t of TYPES)for(let i=0;i<t[3].length;i++){
    transfer(r,t,i,'');transfer(r,t,i,'C');
  }
  transfer('B',typ('9'),0,'C');
  for(const o of [36,48,60]){
    $('octave').value=String(o);renderFree();
    check(String(keys('freeKeys'))==='48,71,75,78,81,85');
  }
  check((staff(Array.from({length:36},(_,i)=>noteOf(48+i))).match(/<ellipse/g)||[]).length===36);
  transfers
`));
test('M2 keyboard, native keys, modifiers, composition, forms',()=>m(`
  $('clearFree').onclick();setFreeMode('select');
  const codes='AWSEDFTGYHUJK',ru='ФЦЫУВАЕПНРГОЛ';
  function send(tag,code,key,opts={}){
    let handled=false;
    events.keydown({target:{tagName:tag},key,code,...opts,preventDefault(){handled=true}});
    return handled;
  }
  for(const layout of [codes,ru]){
    for(let i=0;i<codes.length;i++)check(send('BUTTON','Key'+codes[i],layout[i])&&freeSet.has(72+i));
    check(freeSet.size===13);$('clearFree').onclick();
  }
  for(const tag of ['INPUT','SELECT','TEXTAREA'])check(!send(tag,'KeyA','a'));
  for(const opt of ['repeat','isComposing','metaKey','altKey','ctrlKey','defaultPrevented'])check(!send('BUTTON','KeyA','a',{[opt]:true}));
  check(!send('DIV','KeyA','a',{target:{isContentEditable:true}}));
  for(const code of ['Space','Enter','Tab'])check(!send('BUTTON',code,code));
  setTab('lab');check(!send('BODY','KeyA','a')&&!freeSet.size);
`));
test('M3 major and relative minor, spellings and signatures',()=>m(`
  const pairs=[['C♯','A♯',7],['D♭','B♭',-5],['C♭','A♭',-7],['B','G♯',5],['G♭','E♭',-6],['F♯','D♯',6]];
  for(const [k,minor,n] of pairs)for(const mode of ['major','minor','harmonic']){
    $('keySelect').value=k;$('mode').value=mode;renderScale();
    const mark=n>0?'♯':'♭',order=n>0?'FCGDAEB':'BEADGCF';
    const sig=[...order.slice(0,Math.abs(n))].map(l=>l+mark).join(', ');
    check($('signature').textContent.startsWith(Math.abs(n)+' '+mark+' — '+sig));
    const active=$('fifthCircle').innerHTML.split('<g ').filter(x=>x.startsWith('data-key="'+k+'"'));
    check(active.length===2&&active[0].includes('>'+Math.abs(n)+mark+'<')&&active[1].includes('>'+minor+'m<'));
    check(active[Number(mode!=='major')].includes('aria-pressed="true"'));
    check(scaleData().r===(mode==='major'?k:minor));
  }
  pairs.length*3
`));
test('M5 malformed, partial, denied storage, reload after answer',()=>{
  let cases=0;
  for(const field of ['stats','prefs','colors'])for(const raw of ['null','{}','[]','false','42','"bad"','{','']){
    const data=new Map([['colorMusic1:stats','{"total":7,"correct":5,"best":3,"streak":2}'],
      ['colorMusic1:prefs','{"volume":0,"notation":"en","tempo":160,"dark":true}'],
      ['colorMusic1:colors','["#abcdef","bad","#123456"]']]);
    data.set('colorMusic1:'+field,raw);
    const run=load(file2,data);
    if(field!=='prefs')assert.ok(run("notation==='en' && +$('volume').value===0 && prefs.dark && prefs.tempo===160"));
    if(field!=='colors')assert.ok(run("colors[0]==='#abcdef'&&colors[1]===defaultColors[1]&&colors[2]==='#123456'"));
    run('newQuestion();answer(question.correct);storePrefs()');
    assert.equal(load(file2,data)('stat.correct'),field==='stats'?1:6);
    cases++;
  }
  const bad=new Map([['colorMusic1:stats','{"total":8,"correct":5,"best":4,"streak":-1}'],
    ['colorMusic1:prefs','{"volume":101,"tempo":35,"notation":"de","dark":"false","timbre":"organ"}']]);
  assert.ok(load(file2,bad)("stat.correct===5&&stat.best===4&&!stat.streak&&notation==='de'&&prefs.timbre==='organ'&&!prefs.dark&&prefs.volume===45&&prefs.tempo===80"));
  assert.ok(load(file2,{get(){return null},set(){throw Error()}})("newQuestion();answer(question.correct);stat.correct===1&&!!$('storageNotice').textContent"));
  return cases+2;
});
test('M6 default, custom and extremes in both themes',()=>m(`
  const luminance=c=>c.slice(1).match(/../g).map(h=>parseInt(h,16)/255).reduce((a,x,i)=>a+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4),0);
  let min=21,labels=0;
  for(const dark of [true,false]){
    document.body.classList.toggle('dark',dark);
    for(const palette of [defaultColors,...['#ffffff','#000000','#757575','#767676','#777777','#20a99a','#ea3051'].map(c=>Array(12).fill(c))]){
      colors=palette;keyboard($('freeKeys'),[],48,true);
      for(const [,bg,fg] of $('freeKeys').innerHTML.matchAll(/background:(#\\w{6});color:(#\\w{6});/g)){
        const a=luminance(bg)+.05,b=luminance(fg)+.05;
        min=Math.min(min,Math.max(a/b,b/a));labels++;
      }
    }
  }
  check(min>=4.5&&labels===576);({min,labels})
`));
test('Audio mute, interruption, release and missing API',()=>m(`
  $('volume').value='0';tones.length=0;sound([noteOf(60)]);check(!tones.length);
  $('volume').value='45';$('timbre').value='organ';sound(chord('C',TYPES[0]),'arp');
  check(voices.size===9);
  let stopped=0,released=0;
  for(const o of voices)o.stop=()=>stopped++;
  setTab('scale');check(stopped===9&&!voices.size);
  audio.createGain=()=>({connect(){},disconnect(){released++},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}});
  sound([noteOf(60)]);
  for(const o of voices){o.disconnect=()=>released++;o.onended()}
  check(released===6&&!voices.size);
  audio=null;window.AudioContext=null;sound([noteOf(60)]);check(!!$('soundStatus').textContent);
`));
test('Embedded piano bank, tuning, decay and cache',()=>{
  const html=fs.readFileSync(__dirname+'/'+file2,'utf8');
  const bank=html.match(/<script type="application\/json" id="pianoBank">([\s\S]*?)<\/script>/)[1];
  assert.equal(Object.keys(JSON.parse(bank)).length,24);
  const api=html.slice(html.indexOf('const pianoCache'),html.indexOf('const spectra'));
  const {pianoVoice,pianoCache}=vm.runInNewContext(api+';({pianoVoice,pianoCache})',{
    atob,$:()=>({textContent:bank})
  });
  const ctx={
    createBuffer(ch,n,sr){
      assert.equal(ch,2);assert.equal(sr,24000);
      const data=[new Float32Array(n),new Float32Array(n)];
      return {duration:n/sr,getChannelData:i=>data[i]};
    },
    createBufferSource:()=>({playbackRate:{}}),
    createGain:()=>({gain:{setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}}})
  };
  const references=JSON.parse(bank);
  for(let m=36;m<=107;m++){
    const {source,end}=pianoVoice(ctx,m,1,2.4,.4);
    const anchor=Math.min(105,Math.round(m/3)*3);
    assert.ok(Math.abs(source.playbackRate.value*references[anchor][0]-440*2**((m-69)/12))<1e-8);
    assert.ok(end>2&&end<=3.4);
    const rms=a=>Math.sqrt(a.reduce((s,n)=>s+n*n,0)/a.length);
    const [left,right]=[0,1].map(i=>source.buffer.getChannelData(i));
    for(const data of [left,right]){
      assert.ok(rms(data.slice(0,6000))>.06);
      assert.ok(rms(data.slice(-2400))<.01);
      assert.ok(data.every(v=>Number.isFinite(v)&&Math.abs(v)<.95));
    }
    const mono=left.slice(0,6000).map((v,i)=>(v+right[i])/2);
    const stereo=Math.hypot(rms(left.slice(0,6000)),rms(right.slice(0,6000)))/Math.SQRT2;
    assert.ok(rms(mono)>.70*stereo);
    if(m===anchor){
      const pcm=Buffer.from(references[m][1],'base64');
      assert.equal(left.length*4,pcm.length);
      for(let i=0;i<left.length;i++){
        assert.equal(left[i],pcm.readInt16LE(4*i)/32768);
        assert.equal(right[i],pcm.readInt16LE(4*i+2)/32768);
      }
    }
  }
  assert.equal(pianoCache.size,24);
  return '72 pitches, 24 decoded samples';
});
test('Transient colours and stored display mode',()=>{
  const storage=new Map();
  load(file2,storage)(`
    $('allColors').checked=false;
    $('allColors').onchange();
    for(let i=0;i<12;i++){
      check($('freeKeys').innerHTML.includes('--note-bg:'+colors[i]+';--note-ink:'+ink(colors[i])+';'));
    }
  `);
  assert.equal(load(file2,storage)("$('allColors').checked"),false);
});
console.log({passed});
