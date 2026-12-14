// Проверка исходных HTML без зависимостей. Запуск из корня доверенной копии проекта:
// node chromatic-qa.cjs [путь-к-корню-проекта]
// Не заменяет браузер: минимальные заглушки DOM, localStorage и Web Audio.
// vm не является границей безопасности. Используйте только проверенные исходники.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=process.argv[2]||'.';
let fails=0,passed=0;
function check(id,ok,details=''){
  if(!ok) fails++; else passed++;
  console.log(ok?'PASS':'FAIL',id,JSON.stringify(details));
}
function load(file,storage=new Map()){
  const html=fs.readFileSync(path.join(root,file),'utf8'), fields={},events={},tones=[];
  function element(tag='div'){
    let classes=new Set();
    return {tagName:tag.toUpperCase(),value:'',checked:false,style:{setProperty(){}},
      dataset:{},children:[],innerHTML:'',textContent:'',setAttribute(k,v){this[k]=v},
      append(n){this.children.push(n)},replaceChildren(...a){this.children=a},
      classList:{toggle(k,v=!classes.has(k)){if(v)classes.add(k);else classes.delete(k)},contains:k=>classes.has(k),add:k=>classes.add(k)},
      get selectedOptions(){return [{text:this.value}]},
      querySelectorAll(){return []}};
  }
  for(const [,tag,id,rest] of html.matchAll(/<(\w+)\b[^>]*?\bid="([^"]+)"([^>]*)>/g)){
    let e=fields[id]=element(tag);e.checked=/\bchecked\b/.test(rest);e.value=rest.match(/value="([^"]*)"/)?.[1]||'';
  }
  for(const [,id,opts] of html.matchAll(/<select id="([^"]+)"[^>]*>(.*?)<\/select>/gs)){
    const o=[...opts.matchAll(/<option value="([^"]*)"([^>]*)>/g)];
    fields[id].value=(o.find(m=>m[2].includes('selected'))||o[0])?.[1]||'';
  }
  const document={body:element('body'),getElementById:id=>fields[id],createElement:element,
      querySelectorAll:()=>[],addEventListener:(k,fn)=>events[k]=fn};
  class AudioContext{
    currentTime=0; resume(){return Promise.resolve()}
    createGain(){return {connect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}}
    createOscillator(){return {frequency:{},connect(){},start(t){tones.push([this.frequency.value,t])},stop(){}}}
  }
  const ctx=vm.createContext({console,check,events,tones,document,window:{AudioContext},confirm:()=>true,
    alert:m=>{throw Error(m)},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)}});
  const run=s=>vm.runInContext(s,ctx,{filename:file});
  for(const [,s] of html.matchAll(/<script>([\s\S]*?)<\/script>/gi))run(s);
  return run;
}
const file1='01-guitar-chords/akkordoschitalka.html',file2='02-color-music/tsvetomuzyka.html';
async function main(){
const guitar=load(file1);
guitar(`
function enter(f){
 $('clearBoard').onclick();
 f.forEach((v,i)=>{if(v>=0)$('analyzeBoard').children[0].children.find(b=>b['aria-label']?.startsWith((6-i)+'-я струна, лад '+v+',' )).onclick()});
 return $('analysisResult').innerHTML.match(/class="big">([^<]+)/)?.[1]
}
for(const [f,label,midi] of [[[-1,3,2,0,1,0],'C','48,52,55,60,64'],[[-1,3,5,5,5,3],'C','48,55,60,64,67'],[[-1,3,5,5,4,3],'Cm','48,55,60,63,67']]){
 let got=enter(f);check('README '+label,got===label&&String(boardMidi())===midi,[got,boardMidi()]);
}
$('clearBoard').onclick();check('clear',!selected.size&&$('playBoard').disabled&&$('playNotes').disabled);
let combos=0,shapes=0,invalid=0,notFound=0,noShapes=[];
for(let r=0;r<12;r++)for(let q=0;q<Q.length;q++){
 const notes=Q[q][2].map(n=>(n+r)%12);
 if(!recognize(notes,r).some(x=>x.r===r&&x.q===q&&!x.omitted))notFound++;
 for(let max of [5,9,12,15])for(let only of [true,false]){
  combos++;
  let a=getShapes(r,q,max,only);if(!a.length)noShapes.push([P[r]+Q[q][0],max,only]);
  let seen=new Set();
  for(let {f} of a){
   shapes++;const fretted=f.filter(n=>n>0),ms=f.flatMap((v,i)=>v<0?[]:[[40,45,50,55,59,64][i]+v]),ps=ms.map(n=>n%12);
   const essential=Q[q][2].filter(v=>!(Q[q][2].length>=5&&v===7)&&!(['13','maj13'].includes(Q[q][0])&&[14,17].includes(v)));
   if(f.length!==6||f.some(x=>x>max||x< -1)||ms.length<(notes.length===2?2:3)||Math.max(...fretted)-Math.min(...fretted)>4||ps.some(p=>!notes.includes(p))||essential.some(v=>!ps.includes((v+r)%12))||(only&&Math.min(...ms)%12!==r)||seen.has(String(f)))invalid++;
   seen.add(String(f))
  }
 }
}
check('guitar: full chord present in candidates',!notFound,{cases:12*Q.length,notFound});
check('guitar: displayed shapes',!invalid,{combos,shapes,invalid,noShapes});
const slash=enter([3,3,2,0,1,0]);
$('analysisResult').querySelectorAll=()=>[go];const [,gr,gq]=$('analysisResult').innerHTML.match(/data-r="(\\d+)" data-q="(\\d+)"/);const go={dataset:{r:gr,q:gq}};
renderAnalyze();$('range').value='12';go.onclick();
let cards=[...$('voicings').innerHTML.matchAll(/class="shape">([^<]+)/g)].map(z=>z[1]);
let bassOf=s=>Math.min(...s.split(' ').flatMap((f,i)=>f==='x'?[]:[T[i]+Number(f)]))%12;
check('G1 C/G -> matching bass',slash==='C/G'&&cards.length&&cards.every(s=>bassOf(s)===7),{slash,first:cards[0],bass:P[bassOf(cards[0])],withG:cards.filter(s=>bassOf(s)===7).length,total:cards.length});
$('range').value='5';renderFind();
let lit=$('findBoard').children[0].children.filter(b=>b.classList.contains('root')||b.classList.contains('target'));
check('G2 map limited to 0–5 (UX proposal)',lit.length===[40,45,50,55,59,64].flatMap(n=>[0,1,2,3,4,5].filter(f=>[0,4,7].includes((n+f)%12))).length,{highlighted:lit.length,within:[40,45,50,55,59,64].flatMap(n=>[0,1,2,3,4,5].filter(f=>[0,4,7].includes((n+f)%12))).length});
`);
await guitar(`(async()=>{
 enter([-1,3,5,5,4,3]);tones.length=0;await play(boardMidi(),true);
 let a=tones.filter((_,i)=>!(i%3));
 check('guitar: Cm, MIDI and 45 ms offsets',a.length===5&&a.every(([f,t],i)=>Math.abs(f-440*2**(([48,55,60,63,67][i]-69)/12))<1e-6&&Math.abs(t-.025-i*.045)<1e-8),a);
})()`);
const memory=new Map(),music=load(file2,memory);
music(`
function select(id,v){$(id).value=String(v);$(id).onchange()}
function build(r,q,i,b=''){select('root',r);select('quality',q);select('inv',i);if(b)select('bass',b)}
function visibleKeys(id){return [...$(id).innerHTML.matchAll(/data-midi="(\\d+)"[^>]*aria-pressed="true"/g)].map(z=>+z[1])}
function midi(ns){return ns.map(n=>n.m)}
function same(a,b){return String(a)===String(b)}
setTab('free');$('freeSelectMode').onclick();[60,64,67].forEach(freeClick);
for(let [n,notes] of [['C',[60,64,67]],['Cm',[60,63,67]]]){
 if(n==='Cm'){freeClick(64);freeClick(63)}
 tones.length=0;$('playFree').onclick();
 let actual=tones.filter((_,i)=>!(i%4)).map(([f])=>Math.round(69+12*Math.log2(f/440)));
 check('README free '+n,$('matches').innerHTML.includes('>'+n+' ·')&&same(visibleKeys('freeKeys'),notes)&&same(actual,notes)&&new Set(tones.map(a=>a[1])).size===1,actual);
}
freeClick(72);check('octave duplication',pcs(freeNotes()).length===3&&freeNotes().length===4&&$('freeCircle').innerHTML.includes('3 звука'));
$('clearFree').onclick();freeClick(48);select('octave',60);
check('M1 free octave change',same(visibleKeys('freeKeys'),midi(freeNotes())),{selected:midi(freeNotes()),visible:visibleKeys('freeKeys')});
$('clearFree').onclick();select('octave',48);
function key(tag){events.keydown({target:{tagName:tag},code:'KeyA',preventDefault(){}})}
key('BUTTON');let afterButton=freeSet.size;freeSet.clear();key('BODY');check('M2 KeyA with button focus',afterButton===1,{afterButton,afterBody:freeSet.size});
let bad=0,total=0,hidden=0,first;
for(let r of rootNames)for(let t of TYPES)for(let i=0;i<t[3].length;i++){
 let ns=chord(r,t,i);total++;
 if(ns.some((n,k)=>parse(n.s).pc!==n.m%12||k&&n.m<=ns[k-1].m)||parse(r).pc+t[3][i]+60!==ns[0].m)bad++;
 build(r,t[0],i);$('toFree').onclick();
 if(!same(visibleKeys('freeKeys'),midi(ns))){hidden++;first??=[r,t[0],i,midi(ns)]}
}
check('spelling, bass and order of inversions',!bad,{total,bad});
build('C♯','maj9',4);$('toFree').onclick();
check('M1 lab -> free',!hidden&&same(visibleKeys('freeKeys'),midi(freeNotes())),{hidden,total,first,CsharpMaj9:midi(freeNotes()),visible:visibleKeys('freeKeys')});
build('B','9',0,'C');check('M1 slash in lab',same(visibleKeys('labKeys'),midi(currentChord())),{B9_C:midi(currentChord()),visible:visibleKeys('labKeys')});
let wrong=0,scaleCount=0;
for(let [k] of KEYS)for(let mode of ['major','minor','harmonic']){
 $('keySelect').value=k;$('mode').value=mode;let s=scaleData();scaleCount++;
 let expected={major:[2,2,1,2,2,2,1],minor:[2,1,2,2,1,2,2],harmonic:[2,1,2,2,1,3,1]}[mode];
 if(s.ns.some((n,i)=>parse(n.s).pc!==n.m%12||(s.ns[i+1]?.m??s.ns[0].m+12)-n.m!==expected[i])||mode==='harmonic'&&triadType(scaleTriad(s,4))[0]!=='maj')wrong++;
}
check('scales and harmonic V',!wrong,{scaleCount,wrong});
select('keySelect','C♯');select('mode','major');
check('M3 circle spells selected key', $('fifthCircle').innerHTML.includes('data-key="C♯"'),[scaleData().r,$('signature').textContent,$('fifthCircle').innerHTML.match(/data-key="D♭".*?fill-opacity="([.0-9]+)"/)?.[1]]);
setTab('ear');select('earRoot','fixed');
for(let ex of ['triad','triad4','seventh','all','interval','note']){
 select('exercise',ex);let before=stat.total,correct0=stat.correct;
 newQuestion();let hide=$('earResult').hidden;answer(question.correct);answer(question.correct);
 let shown=!$('earResult').hidden;newQuestion();answer(question.answers.find(x=>x[0]!==question.correct)[0]);newQuestion();$('reveal').onclick();
 check('quiz '+ex,hide&&shown&&stat.total===before+2&&stat.correct===correct0+1&&stat.streak===0,[stat.correct,stat.total]);
}
select('exercise','interval');select('earRoot','random');let seq=[1.1/12,3.1/12];Math.random=()=>seq.shift();
newQuestion();answer(question.correct);check('M4 major third from C♯',question.ns[1].s==='E♯',[question.ns,$('feedback').innerHTML]);
let byInterval={},pairs=0;
for(let p=0;p<12;p++)for(let iv=1;iv<=12;iv++){
 seq=[(p+.1)/12,(iv-.9)/12];newQuestion();
 let [a,b]=question.ns;let steps=[0,1,1,2,2,3,null,4,5,5,6,6,7][iv];
 if(iv===6)continue;
 pairs++;
 if(b.m-a.m!==iv||mod(parse(b.s).l-parse(a.s).l,7)!==steps%7)byInterval[iv]=(byInterval[iv]||0)+1;
}
check('M4 interval letter distance excluding tritone',Object.keys(byInterval).length===0,{pairs,mismatches:Object.values(byInterval).reduce((a,b)=>a+b,0),byInterval});
select('volume',33);
select('octave',48);$('allColors').checked=true;renderFree();
function lum(hex){
 const a=hex.slice(1).match(/../g).map(c=>parseInt(c,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return .2126*a[0]+.7152*a[1]+.0722*a[2]
}
let low=[],measured=0;
for(const [,bg,fg,m] of $('freeKeys').innerHTML.matchAll(/background:(#[0-9a-f]{6});color:([^;]+);[^>]*data-midi="([0-9]+)"/gi)){
 if(+m>=60)continue;measured++;
 let a=lum(bg),b=lum(fg==='white'?'#ffffff':fg==='#222'?'#222222':fg);
 let ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 if(ratio<4.5)low.push([canonical[m%12],bg,fg,+ratio.toFixed(2)]);
}
check('M6 default key label contrast (target 4.5)',measured===12&&!low.length,{measured,low});
function energy(tone){
 $('timbre').value=tone;let peaks=[];audio.createGain=()=>({connect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(v,t){if(Math.abs(t-.065)<1e-6)peaks.push(v)}}});
 sound([noteOf(60)]);return Math.sqrt(peaks.reduce((sum,v)=>sum+v*v,0))
}
let pure=energy('sine'),piano=energy('piano');
console.log('INFO piano/sine, theoretical relative harmonic amplitude (dB)',(20*Math.log10(piano/pure)).toFixed(2));
`);
load(file2,memory)(`check('reload',stat.total===13&&stat.correct===7&&+$('volume').value===33,[stat,$('volume').value])`);
load(file2,{get(){throw Error()},set(){throw Error()}})(`newQuestion();answer(question.correct);check('storage denied',stat.correct===1&&!!$('storageNotice').textContent)`);
for(const key of ['prefs','stats']){
 try{load(file2,new Map([['colorMusic1:'+key,'null']]))(`newQuestion();answer(question.correct);check('M5 '+ '${key}',stat.correct===1)`)}
 catch(e){check('M5 '+key,false,e.message)}
}
console.log({passed,fails});process.exitCode=fails?1:0;

}
main().catch(e=>{console.error(e);process.exitCode=2});
