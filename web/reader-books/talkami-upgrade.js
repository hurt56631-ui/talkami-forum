import * as THREE from 'three';
import { PDFDocument } from '../vendor/pdf-lib/pdf-lib.esm.min.js';
import * as store from './store.js';

const KEY='talkami-reader-settings-v2';
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const initial={language:'auto',wall:'original',size:20,line:1.7,ratio:'9:16',encoding:'auto',font:'sans-serif',wallScale:100,wallMode:'tile',binding:'soft',stack:'thick',tilt:45,shade:55,volume:40,simulation:'custom',quality:'auto'};
let prefs={...initial,...get(KEY,{})};
export function renderRatio(){
 const mobile=window.innerWidth<700;const cap=({auto:mobile?1.5:2,low:1,balanced:1.5,high:2.5})[prefs.quality]||1.5;
 return Math.min(window.devicePixelRatio||1,cap);
}
export function bookStyle(){
 return {binding:prefs.binding, factor:({thin:1,normal:1.5,thick:2.35,extra:3.0})[prefs.stack]||1,
   tilt:bounded(prefs.tilt,45,0,100)/100, shade:bounded(prefs.shade,55,0,100)/100};
}
import { pageSound } from './page-sound.js';
let flipAudio,buffer,loading,lastFlip=-Infinity,pendingFlip=-Infinity;
const activeFlips=new Set();
function enableSound(){
 const Context=window.AudioContext||window.webkitAudioContext;
 if(!prefs.volume||!Context||document.hidden)return;
 try{
  if(!flipAudio)flipAudio=new Context();
  if(flipAudio.state==='suspended')flipAudio.resume().then(flushFlip).catch(()=>{});
  if(!buffer&&!loading){
   loading=true;
   flipAudio.decodeAudioData(Uint8Array.from(atob(pageSound),c=>c.charCodeAt(0)).buffer)
    .then(b=>{buffer=b;flushFlip()}).catch(()=>{}).finally(()=>{loading=false});
  }
 }catch{}
}
function flushFlip(){
 if(performance.now()-pendingFlip>280){pendingFlip=-Infinity;return}
 if(!buffer||flipAudio?.state!=='running')return;
 pendingFlip=-Infinity;
 turnSound();
}
export function turnSound(){
 const now=performance.now();
 if(!prefs.volume||document.hidden||now-lastFlip<110)return;
 if(!buffer||flipAudio?.state!=='running'){pendingFlip=now;enableSound();return}
 if(activeFlips.size>=2)return;
 try{
  const src=flipAudio.createBufferSource(),gain=flipAudio.createGain();
  const rate=.94+Math.random()*.12,t=flipAudio.currentTime;
  src.buffer=buffer;src.playbackRate.value=rate;
  gain.gain.setValueAtTime(0,t);
  gain.gain.linearRampToValueAtTime(bounded(prefs.volume,40,0,100)/100,t+.008);
  gain.gain.setTargetAtTime(0,t+Math.max(.018,buffer.duration*.76/rate),.035);
  activeFlips.add(src);
  src.onended=()=>{activeFlips.delete(src);try{src.disconnect();gain.disconnect()}catch{}};
  src.connect(gain).connect(flipAudio.destination);
  try{src.start();lastFlip=now}catch(e){src.onended();throw e}
 }catch{}
}
const presets={
 modern:{paper:{type:'bright',gsm:90},wear:false,through:false,light:'sun'},
 classic:{paper:{type:'wove',gsm:100},wear:true,through:false,light:'sun'},
 antique:{paper:{type:'antique',gsm:80,age:0.3},wear:true,through:false,light:'desk'},
 evening:{paper:{type:'wove',gsm:90},wear:false,through:false,light:'desk'}
};
function applyPreset(key){
 const p=presets[key];if(!p||!app)return;
 app.setLibraryPaper(p.paper);app.setLivingWear(p.wear);app.setStrongThrough(p.through);
 app.lighting.toggle(p.light,true);app.ui.syncLight(app.lighting);app.invalidate();
}
const save=()=>localStorage.setItem(KEY,JSON.stringify(prefs));
const lang=()=>prefs.language==='auto'?(({zh:'zh',my:'my',en:'en'}[get('talkami-independent:prefs:v1',{}).lang]||'my')):prefs.language;
const L=(zh,my,en)=>({zh,my,en}[lang()]||en);
const t=(zh,my,en)=>L(zh,my,en);
const bounded=(v,d,min,max)=>Number.isFinite(+v)?Math.max(min,Math.min(max,+v)):d;
const ratios={'9:16':16/9,'3:4':4/3,'2:3':1.5,'A5':210/148};
const fonts={'sans-serif':'sans-serif','serif':'serif','Noto Sans Myanmar':'"Noto Sans Myanmar", sans-serif'};
const assetPaths={oak:'assets/oak.webp',leather:'assets/bindings/leather.webp',cloth:'assets/bindings/cloth.webp',paper:'assets/paper/wove.webp'};
let app=null, wallTexture=null,wallToken=0,player=null,wallImage=null;
export const retired=new Set(['topic-01.01','topic-01.02','topic-01.03','talkami-chinese-starter-v1']);
export async function removeRetired(){for(const m of await store.listBooks())if(retired.has(m.talkamiBuiltin)) await store.deleteBook(m.id);}
function report(msg){if(app?.ui)app.ui.toast(msg,4000)}
function textError(e){report(String(e?.message||e))}
function pick(accept,multiple=false){return new Promise(resolve=>{let input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=multiple;input.onchange=()=>{resolve([...input.files]);input.remove()};input.oncancel=()=>{resolve([]);input.remove()};input.click()})}
async function canvasImage(file,max=1600){
 const img=await createImageBitmap(file);try{const c=document.createElement('canvas'),scale=Math.min(1,max/Math.max(img.width,img.height));c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);return c}finally{img.close()}
}
function jpeg(canvas){return new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('Image conversion failed')),'image/jpeg',.87))}
function dataURL(blob){return new Promise((res,rej)=>{let r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(blob)})}
function drawWall(){
 if(!app||!wallImage)return;
 const w=Math.max(1,Math.round(app.width||innerWidth)),h=Math.max(1,Math.round(app.height||innerHeight));
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const g=c.getContext('2d');g.fillStyle='#dedbd2';g.fillRect(0,0,w,h);
 const img=wallImage;const scale=Math.min(1,w/img.naturalWidth,h/img.naturalHeight)*bounded(prefs.wallScale,100,25,100)/100;
 const iw=Math.max(1,Math.round(img.naturalWidth*scale)),ih=Math.max(1,Math.round(img.naturalHeight*scale));
 if(prefs.wallMode==='tile'){const tile=document.createElement('canvas');tile.width=iw;tile.height=ih;tile.getContext('2d').drawImage(img,0,0,iw,ih);g.fillStyle=g.createPattern(tile,'repeat');g.fillRect(0,0,w,h)}
 else g.drawImage(img,(w-iw)/2,(h-ih)/2,iw,ih);
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;wallTexture?.dispose();wallTexture=tex;app.scene.background=tex;app.invalidate();
}
async function applyWall(){
 const token=++wallToken;
 const source=prefs.wall==='custom'?get(KEY+'-wall',''):assetPaths[prefs.wall];
 if(!source){wallImage=null;app.scene.background=null;wallTexture?.dispose();wallTexture=null;app.invalidate();return}
 try{const img=new Image();img.src=source;await img.decode();if(token!==wallToken)return;wallImage=img;drawWall()}catch(e){textError(e)}
}
async function wallUpload(){const [file]=await pick('image/*');if(!file)return;const canvas=await canvasImage(file,1100);localStorage.setItem(KEY+'-wall',JSON.stringify(await dataURL(await jpeg(canvas))));prefs.wall='custom';save();await applyWall()}
export async function decodeTXT(file,encoding=prefs.encoding){
 const bytes=new Uint8Array(await file.arrayBuffer());let code=encoding;
 if(code==='auto'){
  if(bytes[0]===255&&bytes[1]===254)code='utf-16le';else if(bytes[0]===254&&bytes[1]===255)code='utf-16be';
  else{try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{code='gb18030'}}
 }
 return new TextDecoder(code).decode(bytes);
}
export function paginate(text,measure,maxWidth,maxLines){
 const out=[],lines=[];let row='';
 const flush=()=>{lines.push(row);row='';if(lines.length===maxLines)out.push(lines.splice(0).join('\n'))};
 for(const paragraph of text.replace(/\r\n?/g,'\n').split('\n')){
  const units=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'word'}).segment(paragraph)].map(x=>x.segment):Array.from(paragraph);
  for(const unit of units){
   if(row&&measure(row+unit)>maxWidth)flush();
   if(measure(unit)<=maxWidth){row+=unit;continue}
   const gs=typeof Intl.Segmenter==='function'?[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(unit)].map(x=>x.segment):Array.from(unit);
   for(const ch of gs){if(row&&measure(row+ch)>maxWidth)flush();row+=ch}
  }
  flush();
 }
 if(lines.length)out.push(lines.join('\n'));return out;
}
async function putCanvas(pdf,c,w,h){const image=await pdf.embedJpg(await (await jpeg(c)).arrayBuffer());const p=pdf.addPage([w,h]);p.drawImage(image,{x:0,y:0,width:w,height:h})}
export async function convertFile(file){
 if(/\.pdf$/i.test(file.name)||file.type==='application/pdf')return file;
 if(/\.(jpe?g|png|webp)$/i.test(file.name)||/^image\//.test(file.type)){
  const c=await canvasImage(file,1800), pdf=await PDFDocument.create(),scale=Math.min(1,800/Math.max(c.width,c.height));
  pdf.setTitle(file.name.replace(/\.[^.]+$/,''));await putCanvas(pdf,c,c.width*scale,c.height*scale);
  let f=new File([await pdf.save()],file.name+'.pdf',{type:'application/pdf'});f.talkamiSource='images';return f
 }
 if(!/\.txt$/i.test(file.name))return file;
 if(file.size>1024*1024)throw Error(t('TXT 最大 1 MB，请分卷导入。','TXT ကို 1 MB အောက် ခွဲပြီး ထည့်ပါ။','TXT limit: 1 MB per volume'));
 const text=await decodeTXT(file);
 if(!text.trim())throw Error(t('空的 TXT','TXT ထဲမှာ စာမရှိပါ','Empty TXT'));
 const width=420,height=Math.round(width*(ratios[prefs.ratio]||ratios['9:16'])),size=bounded(prefs.size,20,14,32),line=size*bounded(prefs.line,1.7,1.2,2.3),margin=28;
 const c=document.createElement('canvas');c.width=width*2;c.height=height*2;const ctx=c.getContext('2d');
 ctx.scale(2,2);ctx.font=size+'px '+(fonts[prefs.font]||fonts['sans-serif']);
 const pages=paginate(text,s=>ctx.measureText(s).width,width-margin*2,Math.max(1,Math.floor((height-82)/line)));
 if(pages.length>350)throw Error(t('超过 350 页，请分卷导入。','စာမျက်နှာ 350 ကျော်ရင် ခွဲပြီး ထည့်ပါ။','Over 350 pages. Split the volume.'));
 const pdf=await PDFDocument.create();pdf.setTitle(file.name.replace(/\.txt$/i,''));
 for(let i=0;i<pages.length;i++){
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);ctx.fillStyle='#222222';ctx.textBaseline='top';ctx.font=size+'px '+(fonts[prefs.font]||fonts['sans-serif']);
  pages[i].split('\n').forEach((row,j)=>ctx.fillText(row,margin,margin+j*line));
  ctx.font='12px sans-serif';ctx.fillStyle='#777';ctx.textAlign='center';ctx.fillText(String(i+1),width/2,height-22);ctx.textAlign='left';
  await putCanvas(pdf,c,width,height);if(i%10===0)await new Promise(r=>setTimeout(r,0));
 }
 let f=new File([await pdf.save()],file.name+'.pdf',{type:'application/pdf'});f.talkamiTextPages=pages;f.talkamiSource='txt';return f;
}
async function importImages(){
 const files=await pick('image/jpeg,image/png,image/webp',true);if(!files.length)return;
 const pdf=await PDFDocument.create();pdf.setTitle(files[0].name.replace(/\.[^.]+$/,'')+(files.length>1?' ('+files.length+')':''));
 for(const file of files){const c=await canvasImage(file,1800),scale=Math.min(1,800/Math.max(c.width,c.height));await putCanvas(pdf,c,c.width*scale,c.height*scale)}
 const f=new File([await pdf.save()],files[0].name+'.pdf',{type:'application/pdf'});f.talkamiSource='images';await app.addFiles([f])
}
async function chooseCover(){const m=app.currentMeta();if(!m)return report(t('请先选择一本书','စာအုပ် ရွေးပါ','Select a book first'));if(app.reader.isOpen)return report(t('请先返回书架再修改封面','စာအုပ်စင်သို့ ပြန်ပြီးမှ ပြောင်းပါ','Return to the shelf before changing cover'));const [file]=await pick('image/*');if(!file)return;await store.putCustomCover(m,await jpeg(await canvasImage(file,1200)));app.shelf.refreshEntry(m);app.invalidate();report(t('封面已保存，下次打开时生效','မျက်နှာဖုံး သိမ်းပြီးပါပြီ','Cover saved; reopen to see it'))}
function make(tag,text,fn){let el=document.createElement(tag);if(text)el.textContent=text;if(fn)el.addEventListener('click',fn);return el}
function control(parent,label,values,key){const row=make('label');row.className='line talkami-option';row.append(make('span',label));const select=make('select');select.setAttribute('aria-label',label);for(const [value,name] of values){const o=make('option',name);o.value=value;select.append(o)}select.value=String(prefs[key]);select.onchange=()=>{prefs[key]=select.value;save();if(key==='simulation')applyPreset(select.value);if(key==='quality')app.resize();if(key==='wall')void applyWall();if(key==='wallScale'||key==='wallMode')drawWall();if(key==='language'){mountSettings(parent);refreshLanguage();if(!app.reader.isOpen)app.arrange(app.currentMeta()?.id);}};row.append(select);parent.append(row)}
function slider(d,label,key){
 const row=make('label'),input=make('input'),out=make('output');
 row.className='line talkami-option';input.type='range';input.style.width='40%';
 input.min=0;input.max=100;input.step=5;input.value=prefs[key];input.setAttribute('aria-label',label);
 out.textContent=input.value+'%';
 input.oninput=()=>{prefs[key]=Number(input.value);out.textContent=input.value+'%'};
 input.onchange=()=>{save();if(key==='volume'){enableSound();turnSound()}};
 row.append(make('span',label),input,out);d.append(row);
}
export function mountSettings(d){
 d.replaceChildren();d.dataset.talkamiSettings='true';
 control(d,t('界面语言','ဘာသာစကား','Language'),[['auto',t('跟随网站','ဝက်ဘ်ဆိုက်အတိုင်း','Follow website')],['zh','中文'],['my','မြန်မာ'],['en','English']],'language');
 d.append(make('h3',t('纸书仿真','စာအုပ်ပုံစံ','Book realism')));
 control(d,t('仿真预设','အသင့်သုံးပုံစံ','Realism preset'),[['custom',t('自定义／保持现有','လက်ရှိအတိုင်း','Custom / keep current')],['modern',t('现代教材','ခေတ်သစ်သင်ရိုး','Modern textbook')],['classic',t('经典纸质书','ပုံမှန်စာအုပ်','Classic paperback')],['antique',t('复古藏书','ရှေးဟောင်းစာအုပ်','Vintage library')],['evening',t('暖灯夜读','ညဘက်မီးရောင်','Evening reading')]],'simulation');
 const hint=make('p',t('预设调整默认纸张与光源；已打开的书重新打开后更新厚度。','ပုံစံက စက္ကူနှင့် အလင်းကို ပြောင်းပေးပါတယ်။ အထူအသစ်အတွက် စာအုပ်ကို ပြန်ဖွင့်ပါ။','Presets set default paper and lighting. Reopen the book to update its thickness.'));hint.className='quiet';d.append(hint);
 control(d,t('渲染画质','ပုံရိပ်အရည်အသွေး','Render quality'),[['auto',t('自动','အလိုအလျောက်','Auto')],['low',t('流畅','ချောမွေ့','Performance')],['balanced',t('均衡','မျှတ','Balanced')],['high',t('高清','အရည်အသွေးမြင့်','High')]],'quality');
 control(d,t('装帧方式','အဖုံးပုံစံ','Binding'),[['hard',t('精装','အဖုံးမာ','Hardcover')],['soft',t('平装','အဖုံးပျော့','Paperback')],['bare',t('裸纸','အဖုံးမပါ','Pages only')]],'binding');
 control(d,t('书籍厚度','စာအုပ်အထူ','Book thickness'),[['thin',t('薄','ပါး','Thin')],['normal',t('标准','ပုံမှန်','Standard')],['thick',t('厚','ထူ','Thick')],['extra',t('加厚','ပိုထူ','Extra thick')]],'stack');
 slider(d,t('立体程度','မြင်ကွင်းစောင်းထောင့်','Perspective'),'tilt');
 slider(d,t('投影强度','အရိပ်ပြင်းအား','Shadow depth'),'shade');
 const note=make('p',t('装帧、厚度、视角和投影在重新打开书籍后生效。','အဖုံး၊ အထူ၊ မြင်ကွင်းနဲ့ အရိပ်ကို စာအုပ်ပြန်ဖွင့်ရင် မြင်ရပါမယ်။','Reopen the book to apply binding, thickness, perspective and shadows.'));note.className='quiet';d.append(note);
 slider(d,t('翻页音量','စာမျက်နှာလှန်သံ','Page sound'),'volume');
 control(d,t('桌面壁纸','နောက်ခံပုံ','Desk wallpaper'),[['original',t('原版','မူလ','Original')],['oak',t('木纹','သစ်သား','Oak')],['leather',t('皮革','သားရေ','Leather')],['cloth',t('布纹','အထည်','Cloth')],['paper',t('纸纹','စက္ကူ','Paper')],['custom',t('自定义','ကိုယ်ပိုင်','Custom')]],'wall');
 control(d,t('壁纸显示','နောက်ခံပုံ ပြသပုံ','Wallpaper layout'),[['tile',t('平铺','ထပ်ခင်း','Tile')],['contain',t('居中原比例','အလယ်မှာ မူလအချိုး','Centered')]],'wallMode');
 control(d,t('壁纸缩放','နောက်ခံပုံ အရွယ်','Wallpaper scale'),[25,50,75,100].map(x=>[x,x+'%']),'wallScale');
 const button=(label,fn)=>{const b=make('button',label,fn);b.type='button';b.className='btn';d.append(b)};
 button(t('上传壁纸','နောက်ခံပုံ ထည့်ရန်','Upload wallpaper'),()=>wallUpload().then(()=>mountSettings(d)).catch(textError));
 d.append(make('h3',t('TXT 排版（下次导入生效）','TXT ပုံစံ (နောက်တစ်ကြိမ် ထည့်ချိန်)','TXT layout (next import)')));
 control(d,t('竖屏比例','စာမျက်နှာ အချိုး','Page ratio'),Object.keys(ratios).map(x=>[x,x]),'ratio');
 control(d,t('字号','စာလုံးအရွယ်','Font size'),[14,16,18,20,22,24,28,32].map(x=>[x,x+' px']),'size');
 control(d,t('行距','စာကြောင်းအကွာ','Line spacing'),[1.2,1.5,1.7,2,2.3].map(x=>[x,x+'×']),'line');
 control(d,t('字体','ဖောင့်','Font'),[['sans-serif',t('无衬线','Sans','Sans')],['serif',t('衬线','Serif','Serif')],['Noto Sans Myanmar','Myanmar']],'font');
 control(d,t('编码','ကုဒ်စနစ်','Encoding'),[['auto',t('自动','အလိုအလျောက်','Auto')],['utf-8','UTF-8'],['gb18030','GB18030'],['utf-16le','UTF-16 LE'],['utf-16be','UTF-16 BE']],'encoding');
 button(t('导入 TXT','TXT ထည့်ရန်','Import TXT'),()=>pick('.txt,text/plain',true).then(f=>{if(f.length){app.ui.closePanel();return app.addFiles(f)}}).catch(textError));
 button(t('多张图片合成一本书','ပုံများကို စာအုပ်တစ်အုပ်လုပ်ရန်','Import images as a book'),()=>importImages().catch(textError));
 button(t('修改当前书籍封面','စာအုပ်မျက်နှာဖုံး ပြောင်းရန်','Change current cover'),()=>chooseCover().catch(textError));
 const v=make('p','Talkami Folio v5');v.className='quiet';d.append(v);
}
async function readAloud(text){
 if(!text?.trim())return report(t('此页无可朗读文字','ဖတ်လို့ရတဲ့စာ မရှိပါ','No readable text on this page'));
 if(player){player.cancel();player=null;return}
 if(!window.TalkamiLibreTTS)return report('LibreTTS unavailable');
 const p=player=window.TalkamiLibreTTS.play(text.slice(0,1000));
 if(!await p.done)report(t('朗读失败，请检查网络或中文文本','အသံဖတ်မရပါ၊ အင်တာနက် စစ်ပါ','Speech unavailable'));
 if(player===p)player=null;
}
async function currentText(){
 const r=app.reader;if(!r.isOpen)return '';
 const picked=r.pickedText?.();if(picked)return picked;
 const m=r.meta,spread=r.spreadPages(),nums=[spread.left,spread.right].filter(n=>Number.isInteger(n)&&n>0&&n<=m.pages);
 if(m.talkamiTextPages)return nums.map(n=>m.talkamiTextPages[n-1]||'').join('\n\n');
 return (await Promise.all(nums.map(async n=>{const p=await r.doc.getPage(n),{items}=await p.getTextContent();return items.map(x=>x.str).join(' ')}))).join('\n\n');
}
let dictionary={};
export function setDictionary(d){dictionary=d}
export const localize=(zh,my,en)=>t(zh,my,en);
const translate=s=>{const key=s.trim();return (dictionary[key]?.[lang()]||key)};
let observer;
function refreshLanguage(){
 document.documentElement.lang=lang()==='my'?'my':lang()==='zh'?'zh-CN':'en';
 const root=document.body;
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walk.nextNode()){const n=walk.currentNode;if(n.parentElement?.closest('script,style,textarea,input,[data-talkami-settings]'))continue;const original=n.__talkamiOriginal&&n.nodeValue===n.__talkamiLast?n.__talkamiOriginal:n.nodeValue;if(dictionary[original.trim()]){n.__talkamiOriginal=original;let v=translate(original);n.__talkamiLast=v;if(n.nodeValue!==v)n.nodeValue=v}}
 for(const el of root.querySelectorAll('[title],[aria-label],[placeholder],[data-n]'))for(const attr of ['title','aria-label','placeholder','data-n'])if(el.hasAttribute(attr)){
 const old=el.getAttribute(attr),key='talkamiOld'+attr;let original=el[key]||old;if(dictionary[old]&&old!==translate(original))original=old;
 if(dictionary[original]){el[key]=original;const v=translate(original);if(old!==v)el.setAttribute(attr,v)}}
}
export function mountUpgrade(instance){
 app=instance;
 for(const event of ['pointerdown','pointerup','keydown'])window.addEventListener(event,enableSound,{capture:true,passive:true});
 const picked=document.getElementById('picked');if(picked){const b=make('button',t('朗读','အသံဖတ်ရန်','Read aloud'));b.className='ib';b.title='Read aloud';picked.append(b);b.onclick=e=>{e.stopImmediatePropagation();readAloud(app.reader.pickedText()||'').catch(textError)}}
 document.getElementById('talkami-read')?.addEventListener('click',()=>currentText().then(readAloud).catch(textError));
 window.addEventListener('storage',()=>{const settings=document.getElementById('talkami-settings');if(settings)mountSettings(settings);refreshLanguage()});window.addEventListener('resize',()=>{if(wallImage)drawWall()});refreshLanguage();
 let tick=0;const opts={subtree:true,childList:true,characterData:true};
 observer=new MutationObserver(()=>{if(tick)return;tick=requestAnimationFrame(()=>{tick=0;observer.disconnect();refreshLanguage();observer.observe(document.body,opts)})});observer.observe(document.body,opts);
 void applyWall();
}
