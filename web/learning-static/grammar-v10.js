/* Chinese and Burmese grammar: stable lesson IDs and lazy level data. */
const grammarLevels=[['1',30],['2',32],['3',37],['4',40],['5',40],['6',38],['7-9',52]];
const grammarCache=new Map();
let grammarLanguage='my';
try{const saved=localStorage.getItem('talkami.grammar.language');if(['my','zh-CN'].includes(saved))grammarLanguage=saved}catch{}
function grammarLanguageControls(){return '<div class="grammar-language" role="group" aria-label="'+escapeHTML(T('教材语言','သင်ခန်းစာဘာသာစကား'))+'">'+[['my','မြန်မာ'],['zh-CN','中文']].map(([value,label])=>'<button type="button" data-grammar-language="'+value+'" aria-pressed="'+(value===grammarLanguage)+'">'+label+'</button>').join('')+'</div>'}
function grammarSetLanguage(value){
 if(!['my','zh-CN'].includes(value)||value===grammarLanguage)return;
 stopGrammarTracking?.();grammarLanguage=value;
 try{localStorage.setItem('talkami.grammar.language',value)}catch{}
 renderEpoch++;grammarPage();
}
function grammarDetailValid(d){return (typeof patternRoute==='function'&&patternRoute(d))||grammarLevels.some(([level,count])=>(d==='hsk-'+level||d==='hsk-'+level+'-guide')||Array.from({length:count},(_,i)=>'HSK'+level.replace('-','')+'-'+String(i+1).padStart(3,'0')).includes(d))}
function grammarLevelFor(d){return grammarLevels.find(([level])=>(d==='hsk-'+level||d==='hsk-'+level+'-guide')||d.startsWith('HSK'+level.replace('-','')+'-'))?.[0]}
function grammarLevelTitle(level){return 'HSK '+level.replace('-','–')+T(' 语法',' သဒ္ဒါ')}
function grammarBack(){if(typeof patternRoute==='function'&&patternRoute(route.detail)){patternBack();return}const level=grammarLevelFor(route.detail||'');if(level&&route.detail!=='hsk-'+level)navigate('grammar','hsk-'+level);else navigate('grammar')}
// Reading size is a local preference, not browser zoom: tables and text reflow.
const grammarZoomLevels=['small','medium','large'];
let grammarZoom='medium';
try{const savedSize=localStorage.getItem('talkami.grammar.zoom');if(grammarZoomLevels.includes(savedSize))grammarZoom=savedSize}catch(_){}
function grammarZoomControls(){
 const labels=T(['小','中','大'],['A−','A','A+']);
 return '<div class="grammar-zoom" role="group" aria-label="语法阅读字号">'+grammarZoomLevels.map((size,i)=>'<button type="button" data-grammar-zoom="'+size+'" aria-label="'+labels[i]+T('号字',' စာလုံးအရွယ်')+'" aria-pressed="'+String(grammarZoom===size)+'">'+labels[i]+'</button>').join('')+'</div>';
}
function grammarSetZoom(size){
 if(!grammarZoomLevels.includes(size))return;
 const article=viewport.querySelector('article.grammar-markdown');
 const sticky=viewport.querySelector('.grammar-v10-header');
 const edge=sticky?sticky.getBoundingClientRect().bottom:viewport.getBoundingClientRect().top;
 const anchor=article&&[...article.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,.grammar-study-row,.grammar-table-wrap,summary')].find(el=>el.getBoundingClientRect().bottom>edge);
 const before=anchor?.getBoundingClientRect().top;
 grammarZoom=size;viewport.dataset.grammarZoom=size;
 try{localStorage.setItem('talkami.grammar.zoom',size)}catch(_){}
 viewport.querySelectorAll('button[data-grammar-zoom]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.grammarZoom===size)));
 grammarUpdateTableScroll();
 if(anchor&&Number.isFinite(before))viewport.scrollTop+=anchor.getBoundingClientRect().top-before;
}
function grammarHeader(title,reading=false){
 return '<header class="grammar-v10-header"><button type="button" class="back-btn" data-grammar-back aria-label="'+escapeHTML(T('返回','ပြန်သွားရန်'))+'">'+svg('back')+'</button><h1>'+escapeHTML(title)+'</h1>'+(reading?grammarZoomControls():'')+grammarLanguageControls()+'</header>';
}
function grammarRow(title,detail,sub,num){return '<button type="button" class="grammar-v10-row" data-grammar-detail="'+escapeHTML(detail)+'"><span class="grammar-v10-number">'+escapeHTML(num)+'</span><span class="grammar-v10-row-copy"><strong>'+escapeHTML(title)+'</strong>'+(sub?'<small>'+escapeHTML(sub)+'</small>':'')+'</span><span class="lib-chevron">'+svg('chevron')+'</span></button>'}
function grammarSearchBox(global=false){const label=global?T('搜索全部语法','သဒ္ဒါအားလုံး ရှာရန်'):T('搜索本级语法','သဒ္ဒါ ရှာရန်');return '<div class="grammar-v10-search"><label class="grammar-search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.3 4.3"/></svg><input type="search" id="grammar-search" aria-label="'+escapeHTML(label)+'" placeholder="'+escapeHTML(label)+'" autocomplete="off"></label></div>'}
// Use the proportion scrolled so a change in font size or screen width does not
// restore a raw pixel offset from the previous device layout.
const grammarReadingKey='talkami.grammar.reading.v1';
let stopGrammarTracking=null;
function grammarReadingFor(language) {
 try{
   const r=JSON.parse(localStorage.getItem(grammarReadingKey+':'+language)||localStorage.getItem(grammarReadingKey));
   if(r && typeof r.id==='string' && r.id.startsWith('HSK') && grammarDetailValid(r.id) &&
      typeof r.title==='string' && Number.isFinite(r.ratio) && r.ratio>=0 && r.ratio<=1)return r;
 }catch{}
 return null;
}
function grammarReading(){return grammarReadingFor(grammarLanguage)}
function grammarResume(level) {
 const last=grammarReading();
 if(!last || (level && grammarLevelFor(last.id)!==level))return '';
 return '<button type="button" class="grammar-resume" data-grammar-detail="'+escapeHTML(last.id)+'"><strong>'+
   T('继续阅读','ဆက်ဖတ်ရန်')+' · '+escapeHTML(last.title)+'</strong><span>'+Math.round(last.ratio*100)+'% ›</span></button>';
}
function trackGrammar(lesson) {
 const language=grammarLanguage;
 const prev=grammarReadingFor(language);
 if(prev?.id===lesson.id)viewport.scrollTop=Math.round(prev.ratio*Math.max(0,viewport.scrollHeight-viewport.clientHeight));
 let timer;
 const store=()=>{
   const h=viewport.scrollHeight-viewport.clientHeight;
   const ratio=h<=0?0:Math.min(1,Math.max(0,viewport.scrollTop/h));
   try{const data=JSON.stringify({id:lesson.id,title:lesson.title,ratio});localStorage.setItem(grammarReadingKey,data);localStorage.setItem(grammarReadingKey+':'+language,data)}catch{}
 };
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(store,180)};
 store();
 viewport.addEventListener('scroll',schedule,{passive:true});
 window.addEventListener('pagehide',store);
 stopGrammarTracking=()=>{
   clearTimeout(timer);
   store();
   viewport.removeEventListener('scroll',schedule);
   window.removeEventListener('pagehide',store);
   stopGrammarTracking=null;
 };
}
function grammarHomeTabs(active){
 return '<header class="grammar-directory-header"><div class="quick-filters grammar-directory-tabs" role="group" aria-label="'+escapeHTML(T('学习内容','သင်ယူရန်'))+'">'+[['grammar',T('语法','သဒ္ဒါ')],['patterns',T('实用句型','အသုံးများတဲ့ ဝါကျပုံစံ')]].map(([id,label])=>'<button type="button" class="quick-chip'+(active===id?' active':'')+'" data-grammar-tab="'+id+'" aria-pressed="'+String(active===id)+'">'+escapeHTML(label)+'</button>').join('')+'</div></header>';
}
function bindGrammarDirectorySwipe(active){
 if(typeof bindDirectorySwipe!=='function')return;
 const surface=$('.grammar-directory-scroll',viewport);
 const enabled=()=>route.tab==='grammar'&&(active==='grammar'?!route.detail:route.detail==='patterns')&&!surface?.querySelector('input[type=search]')?.value.trim();
 const change=direction=>{
  if(active==='grammar'&&direction===1)navigate('grammar','patterns');
  if(active==='patterns'&&direction===-1)navigate('grammar');
 };
 bindDirectorySwipe(surface,enabled,change);
 bindDirectorySwipe($('.grammar-directory-header',viewport),enabled,change);
}
function grammarHome(){const epoch=renderEpoch;viewport.innerHTML=grammarHomeTabs('grammar')+'<section class="grammar-v10-home grammar-directory-scroll">'+grammarSearchBox(true)+'<section id="grammar-v10-list" aria-live="polite"></section></section>';const input=$('#grammar-search'),list=$('#grammar-v10-list'),levels=()=>grammarResume()+grammarLevels.map(([level,count],i)=>grammarRow(grammarLevelTitle(level),'hsk-'+level,count+T(' 课',' ခန်း'),String(i+1))).join('');let serial=0;const language=grammarLanguage;list.innerHTML=levels();bindGrammarDirectorySwipe('grammar');
 const draw=async()=>{const n=++serial,q=grammarNorm(input.value);if(!q){list.innerHTML=levels();return}list.innerHTML='<p class="grammar-v10-note">'+escapeHTML(T('正在搜索…','ရှာဖွေနေသည်…'))+'</p>';const results=await Promise.allSettled(grammarLevels.map(async ([level])=>{const d=await loadGrammarLevel(level);return d.lessons.filter(l=>grammarNorm(grammarLevelTitle(level)).includes(q)||grammarSearchText(l).includes(q)).map(l=>({level,l}))}));if(epoch!==renderEpoch||language!==grammarLanguage||n!==serial||!list.isConnected)return;const matches=results.flatMap(r=>r.status==='fulfilled'?r.value:[]),failed=results.some(r=>r.status==='rejected');list.innerHTML=matches.map(({level,l})=>grammarRow(l.title,l.id,'HSK '+level.replace('-','–')+' · '+l.pinyin,String(l.n))).join('')||(!failed?'<p class="grammar-v10-note">'+escapeHTML(T('没有匹配内容','ကိုက်ညီသော အကြောင်းအရာ မရှိပါ'))+'</p>':'');if(failed)list.insertAdjacentHTML('beforeend','<p class="grammar-v10-note">'+escapeHTML(T('部分语法未能加载，请联网后重试。','သဒ္ဒါအချို့ ဖွင့်မရပါ။ အင်တာနက်ချိတ်ဆက်ပြီး ထပ်ရှာပါ။'))+'</p><button type="button" class="grammar-v10-retry" data-grammar-home-retry>'+escapeHTML(T('重试','ထပ်ကြိုးစားရန်'))+'</button>')};input.addEventListener('input',draw);list.addEventListener('click',e=>{if(e.target.closest('[data-grammar-home-retry]'))draw()})}
async function loadGrammarLevel(level){
 const language=grammarLanguage,key=language+':'+level;
 let p=grammarCache.get(key);
 if(!p){p=fetch('./learning/grammar/markdown-'+(language==='my'?'my-':'')+'hsk-'+level+'.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('grammar '+r.status);return r.json()}).then(data=>{if(data.schemaVersion!==4||data.language!==language||data.level!==level||data.lessons.length!==grammarLevels.find(x=>x[0]===level)[1])throw Error('invalid grammar data');return data}).catch(e=>{grammarCache.delete(key);throw e});grammarCache.set(key,p)}return p;
}
function grammarSpeak(text,btn){speak(text,'grammar:'+text,btn,null)}
// The build emits ordered semantic blocks, never executes authored HTML.
function grammarBlockSpeech(zh,extra=''){
 return '<button type="button" class="grammar-md-speak '+extra+'" data-grammar-speak="'+escapeHTML(zh)+'" aria-label="朗读 '+escapeHTML(zh)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9H3Zm12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg></button>';
}
// Only literal Chinese targets. Skip descriptive headings and complex markup.
function grammarFocus(title){
 const parts=String(title||'').replace(/（[^）]*）$/u,'').split(/[／、…]+/u).filter(Boolean);
 if(!parts.length||parts.some(t=>!/^\p{Script=Han}{1,6}$/u.test(t)||/补语|结构|句式|用法|动词|形容词|字句|语序|疑问句|量词|语气词|对比/.test(t)))return null;
 return new RegExp(parts.sort((a,b)=>b.length-a.length).join('|'),'gu');
}
function grammarEmphasis(html,focus){
 if(!focus)return html;
 if(!html.includes('<'))return html.replace(focus,'<mark>$&</mark>');
 return html.replace(/<strong>([^<]*)<\/strong>/g,(_,text)=>'<strong>'+text.replace(focus,'<mark>$&</mark>')+'</strong>') || html;
}
function grammarBlockRows(rows,dialogue=false,focus=null){
 const label=dialogue?T('情景对话','စကားပြောနမူနာ'):T('例句','ဥပမာ');
 // The annotations belong to their own sentence, not to the next example.
 const items=rows.map(r=>{
  const sentence='<div class="grammar-study-zh" lang="zh-CN">'+grammarEmphasis(r.zhHtml,focus)+'</div>';
  const reading='<div class="grammar-md-pinyin" lang="zh-Latn">'+r.pinyinHtml+'</div>';
  const translation=r.tailHtml?'<div class="grammar-study-extra">'+r.tailHtml+'</div>':'';
  const annotation=dialogue?reading+translation:
   '<ul class="grammar-annotations"><li>'+reading+translation+'</li></ul>';
  return '<li role="listitem" class="grammar-study-row'+(dialogue?' grammar-study-turn':'')+'">'+
   '<div class="grammar-study-line"><div class="grammar-study-copy">'+sentence+annotation+'</div>'+
   grammarBlockSpeech(r.zh)+'</div></li>';
 });
 return '<ul class="grammar-study-group '+(dialogue?'grammar-study-dialogue':'grammar-study-examples')+'" role="list" aria-label="'+escapeHTML(label)+'">'+items.join('')+'</ul>';
}
// A rule owns the following explanations, table and examples, but never
// a new heading or the commentary after the examples. Keep authored order.
function grammarGroupPatterns(blocks){
 const out=[];
 for(let i=0;i<blocks.length;i++){
  const b=blocks[i];
  if(b.type!=='formula'){out.push(b);continue}
  let end=i+1;
  while(['paragraph','table'].includes(blocks[end]?.type))end++;
  const next=blocks[end];
  const hasExamples=next?.type==='examples'||
   (next?.type==='rich'&&/^<ul>\s*<li class="grammar-md-example"/.test(next.html));
  if(!hasExamples)end=i+1;
  else end++;
  out.push({type:'pattern',formula:b.html,children:blocks.slice(i+1,end)});
  i=end-1;
 }
 return out;
}
// Previously compiled lessons also contain inline contrasts in prose.
// Keep the original separator in textContent for source checks, but don't
// display it or announce it. Ordinary arrows (directions, sequences) survive.
function grammarContrast(html){
 if(!html.includes('→'))return html;
 return html.replace(/<[^>]*>|[^<]+/g,text=>text.startsWith('<')?text:text.replace(
  /([✗×][^✗×✓→]*?)(\s*→\s*)(✓[^✗×✓။。！？!?\u1000-\u109F]*[။。！？!?]?)/gu,
  (_,wrong,arrow,right)=>'<span class="grammar-inline-pair"><span class="grammar-md-wrong">'+wrong+
   '</span><span class="grammar-md-correction-arrow" hidden>'+arrow+'</span><span class="grammar-md-correct">'+right+'</span></span>'
 ));
}
// Keep paired cells in the authored order for accessibility and content checks;
// visually place the already-authored pinyin above its Chinese text.
function grammarTableStack(zhHtml,pyHtml,speech=''){
 return '<div class="grammar-table-entry"><span class="grammar-table-annotation"><span class="grammar-table-hanzi">'+zhHtml+'</span><span class="grammar-table-reading" lang="zh-Latn">'+pyHtml+'</span></span>'+(speech?grammarBlockSpeech(speech,'grammar-md-table-speak'):'')+'</div>';
}
function grammarInlineTableReading(html){
 // Only split plain-text cells ending in clearly tone-marked Latin pinyin.
 // Preserve all other content, including Burmese and unfamiliar markup.
 const m=html.match(/^([^<>&A-Za-z]+[\u3400-\u9fff][^<>&A-Za-z]*?)\s+([A-Za-z\u00c0-\u024f][A-Za-z\u00c0-\u024f\u0300-\u036f\s.,!?;:'’\-–]+)$/u);
 if(!m||!/[\u00c0-\u024f\u0300-\u036f]/u.test(m[2]))return null;
 return {zh:m[1].trim(),py:m[2].trim()};
}
function grammarBlockTable(b){
 const headers=b.rows.slice(0,b.headerRows),body=b.rows.slice(b.headerRows);
 const wordCol=body[0]?.findIndex(c=>c.word)??-1,pyCol=body[0]?.findIndex(c=>c.pinyin)??-1;
 // The source's explicit adjacent word/pinyin columns can be combined only
 // when every row is compatible; otherwise keep the original columns.
 const pair=wordCol>=0&&pyCol===wordCol+1&&headers.length===1&&body.length>0&&body.every(r=>r.length===headers[0].length&&r[wordCol]?.word&&r[pyCol]?.pinyin);
 const makeRows=(rows,isHeader)=>rows.map(r=>'<tr>'+r.map((c,i)=>{
  if(pair&&i===pyCol)return '';
  const tag=c.head?'th':'td',attr=c.head?' scope="col"':'',align=['left','center','right'].includes(c.align)?' style="text-align:'+c.align+'"':'';
  if(pair&&i===wordCol){
   if(isHeader)return '<th scope="col"'+align+'>'+c.html+'<span class="grammar-visually-hidden">'+r[pyCol].html+'</span></th>';
   return '<td class="grammar-md-table-word grammar-table-paired"'+align+'>'+grammarTableStack(c.html,r[pyCol].html,c.speech)+'</td>';
  }
  const mixed=!isHeader&&!c.head&&!c.pinyin?grammarInlineTableReading(c.html):null;
  if(mixed)return '<td class="grammar-table-paired"'+align+'>'+grammarTableStack(escapeHTML(mixed.zh),escapeHTML(mixed.py),c.speech||mixed.zh)+'</td>';
  return '<'+tag+attr+align+(c.word?' class="grammar-md-table-word"':c.pinyin?' class="grammar-md-table-pinyin" lang="zh-Latn"':'')+'>'+c.html+(c.speech?grammarBlockSpeech(c.speech,'grammar-md-table-speak'):'')+'</'+tag+'>';
 }).join('')+'</tr>').join('');
 const columns=Math.max(1,...b.rows.map(r=>r.length))-(pair?1:0);
 return '<div class="grammar-table-shell"><div class="grammar-table-wrap" tabindex="0" role="region" aria-label="'+escapeHTML(T('语法表格，可横向滚动','သဒ္ဒါဇယား၊ ဘေးတိုက်ရွှေ့ကြည့်နိုင်သည်'))+'"><table data-grammar-columns="'+columns+'" class="grammar-table'+(pair?' grammar-table-compact':'')+'">'+(headers.length?'<thead>'+makeRows(headers,true)+'</thead>':'')+'<tbody>'+makeRows(body,false)+'</tbody></table></div><div class="grammar-table-hint" aria-hidden="true" data-label="'+escapeHTML(T('左右滑动查看','ဘေးတိုက်ရွှေ့ကြည့်ပါ'))+'"></div></div>';
}
// Measure each real column's unwrapped content using the browser's text shaping.
// Bound the preferred width, then distribute available space without squeezing
// longer Burmese/Chinese cells below their readable floor. No fixed column count.
function grammarUpdateTableScroll(){
 const article=viewport.querySelector('.grammar-markdown');
 if(!article||!article.clientWidth)return;
 const scale=parseFloat(getComputedStyle(article).fontSize)/16||1;
 for(const shell of article.querySelectorAll('.grammar-table-shell')){
  const scroller=shell.querySelector('.grammar-table-wrap'),table=scroller?.querySelector('table');
  if(!table)continue;
  scroller.style.removeProperty('width');
  if(!scroller.clientWidth)continue;
  const count=Number(table.dataset.grammarColumns)||0;
  if(!count)continue;
  const min=Math.round(80*scale),max=Math.round(200*scale);
  const probe=document.createElement('div');
  probe.style.cssText='position:absolute;visibility:hidden;pointer-events:none;inset-inline-start:0;top:0;width:0;height:0;overflow:hidden;';
  probe.setAttribute('aria-hidden','true');
  const items=[];
  for(const row of table.rows)for(const [i,cell] of [...row.cells].entries()){
   const clone=cell.cloneNode(true);
   const style=getComputedStyle(cell);
   clone.style.cssText='display:block;box-sizing:border-box;width:max-content;max-width:none;min-width:0;white-space:normal;overflow-wrap:normal;';
   for(const prop of ['fontFamily','fontSize','fontWeight','lineHeight','paddingInlineStart','paddingInlineEnd'])clone.style[prop]=style[prop];
   probe.append(clone);items.push([i,clone]);
  }
  article.append(probe);
  const preferred=Array(count).fill(min);
  for(const [i,clone] of items)if(i<count)preferred[i]=Math.max(preferred[i],Math.min(max,Math.ceil(clone.getBoundingClientRect().width+2)));
  probe.remove();
  const floors=preferred.map(w=>Math.max(min,Math.ceil(w*.58)));
  const sum=a=>a.reduce((x,y)=>x+y,0);
  const room=scroller.clientWidth;
  const target=Math.min(max*count,Math.max(sum(floors),room));
  const natural=sum(preferred);
  const widths=preferred.map((w,i)=>{
   if(natural>target)return floors[i]+(w-floors[i])*(target-sum(floors))/Math.max(1,natural-sum(floors));
   return w+(max-w)*(target-natural)/Math.max(1,max*count-natural);
  }).map(Math.floor);
  // The wrapper stays full width, but columns remain genuinely bounded.
  let cols=table.querySelector('colgroup');
  if(!cols){cols=document.createElement('colgroup');table.prepend(cols);}
  cols.replaceChildren(...widths.map(w=>{const col=document.createElement('col');col.style.width=w+'px';return col}));
  table.style.tableLayout='fixed';
  table.style.width=sum(widths)+'px';
  // Keep short tables snug on wide screens rather than leaving an empty frame.
  scroller.style.width=Math.min(room+2,sum(widths)+2)+'px';
  // Reset the explicit width when recomputing for a different viewport/zoom.
  shell.dataset.overflow=String(scroller.scrollWidth-scroller.clientWidth>1);
 }
}
function grammarRelayoutTables(){
 const root=document.getElementById('viewport');
 if(!root?.querySelector('.grammar-markdown'))return;
 for(const el of root.querySelectorAll('.grammar-table-wrap'))el.style.removeProperty('width');
 grammarUpdateTableScroll();
}
window.addEventListener('resize',grammarRelayoutTables,{passive:true});
document.addEventListener('toggle',e=>{if(e.target.matches('.grammar-markdown details'))grammarRelayoutTables()},true);
if(document.fonts?.ready)document.fonts.ready.then(grammarRelayoutTables);
function grammarRenderBlocks(blocks,title){
 const focus=grammarFocus(title);
 // Maintain a stack: H4–H6 belong to the nearest preceding parent rather
 // than closing the H3 body. All authored headings and blocks remain in order.
 const stack=[];
 const closeTo=level=>{let html='';while(stack.length&&stack.at(-1)>=level){stack.pop();html+='</section>'}return html};
 function render(b){
  switch(b.type){
   case 'heading':{
    const level=Math.max(1,Math.min(6,Number(b.level)||3)),tag='h'+level;
    const role=['intro','dialogue','summary','note','topic','comparison'].includes(b.role)?b.role:'topic';
    const close=closeTo(level),heading='<'+tag+' class="grammar-study-heading grammar-heading-'+role+'">'+b.html+'</'+tag+'>';
    if(level<3)return close+heading;
    stack.push(level);
    return close+heading+'<section class="grammar-section-body grammar-section-'+role+' grammar-depth-'+level+(role==='topic'?' grammar-topic-body':'')+'">';
   }
   case 'pattern':return '<ul class="grammar-patterns"><li class="grammar-pattern">'+
    '<p class="grammar-md-formula">'+b.formula+'</p>'+
    b.children.map(render).join('')+'</li></ul>';
   case 'examples':return grammarBlockRows(b.rows,false,focus);
   case 'dialogue':return grammarBlockRows(b.rows,true,focus);
   case 'table':return grammarBlockTable(b);
   case 'formula':return '<p class="grammar-md-formula">'+b.html+'</p>';
   case 'context':return '<p class="grammar-md-context">'+b.html+'</p>';
   case 'correction':return '<p class="grammar-md-correction">'+b.html+'</p>';
   case 'note':return '<blockquote class="grammar-study-note">'+b.html+'</blockquote>';
   case 'list':{const tag=b.ordered?'ol':'ul';return '<'+tag+(b.ordered&&b.start?' start="'+escapeHTML(b.start)+'"':'')+'>'+grammarContrast(b.html)+'</'+tag+'>'}
   case 'divider':return '<hr>';
   case 'paragraph':return '<p>'+grammarContrast(b.html)+'</p>';
   case 'rich':return grammarContrast(b.html.includes('grammar-md-example')?grammarEmphasis(b.html,focus):b.html);
   default:return '';
  }
 }
 return grammarGroupPatterns(blocks).map(render).join('')+closeTo(1);
}
function grammarLessonNav(lesson,lessons){
 const i=lessons.findIndex(l=>l.id===lesson.id);
 const item=(l,previous)=>l?'<button type="button" data-grammar-detail="'+escapeHTML(l.id)+'"><small>'+escapeHTML(previous?T('← 上一课','← အရင်သင်ခန်းစာ'):T('下一课 →','နောက်သင်ခန်းစာ →'))+'</small><strong>'+escapeHTML(l.title)+'</strong></button>':'<span></span>';
 return '<nav class="grammar-lesson-nav" aria-label="'+escapeHTML(T('课程导航','သင်ခန်းစာများ'))+'">'+item(lessons[i-1],true)+item(lessons[i+1],false)+'</nav>';
}
function grammarLesson(l,lessons=[]){
 const level=grammarLevelFor(l.id),count=grammarLevels.find(x=>x[0]===level)?.[1]||0;
 return grammarHeader(grammarLevelTitle(level),true)+'<div class="grammar-study-meta"><span>'+T('第 '+String(l.n).padStart(2,'0')+' 课','သင်ခန်းစာ '+l.n)+'</span><span>'+T('共 '+count+' 课','စုစုပေါင်း '+count+' ခန်း')+'</span></div><article class="grammar-v10-lesson grammar-markdown grammar-study" lang="'+grammarLanguage+'">'+grammarRenderBlocks(l.blocks,l.titleZh||l.title)+'</article>'+grammarLessonNav(l,lessons);
}
function grammarNorm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,'').replace(/／/g,'/')}
function grammarSearchText(l){return grammarNorm([l.title,l.titleZh,l.pinyin,l.id,l.n,l.search].join(' '))}
// Original public examples, independent of private course IDs and progress.
function grammarPreview(level){
 const [title,zh,my,example,py,translation]={
 '1':['也','“也”放在动词前，表示两个人的情况相同。','လူနှစ်ယောက် အခြေအနေတူရင် ကြိယာရှေ့မှာ “也” ထည့်ပါ။','我也想去。','Wǒ yě xiǎng qù.','ကျွန်တော်လည်း သွားချင်တယ်။'],
 '2':['正在','用“正在”表示动作还在进行。','အခု လုပ်နေတုန်းဆိုရင် “正在” ကို သုံးပါ။','我正在做饭。','Wǒ zhèngzài zuò fàn.','ထမင်းချက်နေတယ်။'],
 '3':['一边……一边……','表示两个动作同时进行。','အလုပ်နှစ်ခု တစ်ပြိုင်တည်း လုပ်တာကို ပြောတာပါ။','她一边听歌，一边做饭。','Tā yìbiān tīng gē, yìbiān zuò fàn.','သူက သီချင်းနားထောင်ရင်း ထမင်းချက်နေတယ်။'],
 '4':['只要……就……','前面说条件，后面说满足条件就能得到的结果。','ရှေ့မှာ လိုအပ်တဲ့အချက်၊ နောက်မှာ ရလာမယ့်ရလဒ်ကို ပြောပါ။','只要你有空，我们就能见面。','Zhǐyào nǐ yǒu kòng, wǒmen jiù néng jiànmiàn.','မင်း အားရင် ငါတို့ တွေ့လို့ရတယ်။'],
 '5':['与其……不如……','比较两种做法，更推荐后面一种。','ရွေးစရာနှစ်ခုမှာ နောက်တစ်ခုက ပိုကောင်းတယ်လို့ ပြောတာပါ။','与其在这儿等，不如先回家。','Yǔqí zài zhèr děng, bùrú xiān huí jiā.','ဒီမှာစောင့်နေမယ့်အစား အိမ်အရင်ပြန်တာ ပိုကောင်းတယ်။'],
 '6':['未必','表示事情不一定像想象的那样。','ထင်ထားသလို ဖြစ်ချင်မှဖြစ်မယ်လို့ ဆိုလိုတာပါ။','贵的未必适合你。','Guì de wèibì shìhé nǐ.','ဈေးကြီးတာက မင်းနဲ့ လိုက်ဖက်ချင်မှ လိုက်ဖက်မယ်။'],
 '7-9':['何尝不','用反问的语气表达肯定。','မေးခွန်းပုံစံနဲ့ အလေးပေးပြီး အတည်ပြုတာပါ။','我何尝不想回家呢？','Wǒ hécháng bù xiǎng huí jiā ne?','ကျွန်တော်လည်း အိမ်ပြန်ချင်တာပေါ့။']
 }[level];
 return '<article class="grammar-v10-lesson grammar-markdown grammar-study"><h2>'+T('公开示例','နမူနာ')+' · '+title+'</h2><p>'+(grammarLanguage==='my'?my:zh)+'</p>'+grammarBlockRows([{zh:example,zhHtml:example,pinyinHtml:py,tailHtml:translation}])+'</article>';
}
function grammarPage(){stopGrammarTracking?.();viewport.dataset.grammarZoom=grammarZoom;const detail=route.detail||'';if(!detail){grammarHome();return}if(typeof patternRoute==='function'&&patternRoute(detail)){void patternPage();return}const level=grammarLevelFor(detail);if(!level){grammarHome();return}const epoch=renderEpoch;viewport.innerHTML=grammarHeader(grammarLevelTitle(level))+'<p class="grammar-v10-note">'+escapeHTML(T('正在加载…','ဖွင့်နေသည်…'))+'</p>';loadGrammarLevel(level).then(data=>{if(epoch!==renderEpoch)return;if(detail==='hsk-'+level){viewport.innerHTML=grammarHeader(grammarLevelTitle(level))+grammarSearchBox()+'<section id="grammar-v10-list"></section>';const list=$('#grammar-v10-list'),rows=data.lessons.map(l=>({l,key:grammarSearchText(l)}));const draw=q=>{list.innerHTML=(!q?grammarResume(level)+'<button type="button" class="grammar-v10-guide-link" data-grammar-detail="hsk-'+level+'-guide">'+escapeHTML(T('使用说明与基础知识','အသုံးပြုပုံနှင့် အခြေခံအချက်များ'))+'</button>':'')+(rows.filter(r=>r.key.includes(q)).map(({l})=>grammarRow(l.title,l.id,l.pinyin,String(l.n))).join('')||'<p class="grammar-v10-note">'+escapeHTML(T('没有匹配内容','ကိုက်ညီသော အကြောင်းအရာ မရှိပါ'))+'</p>')};draw('');$('#grammar-search').addEventListener('input',e=>draw(grammarNorm(e.target.value)))}else if(detail==='hsk-'+level+'-guide'){viewport.innerHTML=grammarHeader(grammarLevelTitle(level),true)+'<article class="grammar-v10-lesson grammar-markdown" lang="'+grammarLanguage+'">' +grammarRenderBlocks(data.guide.blocks)+'</article>'}else{const lesson=data.lessons.find(x=>x.id===detail);viewport.innerHTML=lesson?grammarLesson(lesson,data.lessons):grammarHeader(grammarLevelTitle(level));grammarUpdateTableScroll();viewport.scrollTop=0;if(lesson)trackGrammar(lesson);return}grammarUpdateTableScroll();viewport.scrollTop=0}).catch(()=>{if(epoch!==renderEpoch)return;viewport.innerHTML=grammarHeader(grammarLevelTitle(level))+(detail==='hsk-'+level?grammarPreview(level):'')+'<p class="grammar-v10-note">'+escapeHTML(T('完整课程暂时无法加载。','သင်ခန်းစာအပြည့်အစုံကို လောလောဆယ် ဖွင့်မရပါ။'))+'</p><button type="button" class="grammar-v10-retry" data-grammar-retry>'+escapeHTML(T('重试','ထပ်ကြိုးစားရန်'))+'</button>'})}
function handleGrammarClick(e){const tab=e.target.closest('[data-grammar-tab]');if(tab){navigate('grammar',tab.dataset.grammarTab==='patterns'?'patterns':undefined);return true}if(typeof handlePatternClick==='function'&&handlePatternClick(e))return true;const b=e.target.closest('button[data-grammar-language],button[data-grammar-zoom],[data-grammar-detail],[data-grammar-back],[data-grammar-speak],[data-grammar-retry]');if(!b)return false;if(b.hasAttribute('data-grammar-language'))grammarSetLanguage(b.dataset.grammarLanguage);else if(b.hasAttribute('data-grammar-zoom'))grammarSetZoom(b.dataset.grammarZoom);else if(b.hasAttribute('data-grammar-detail'))navigate('grammar',b.dataset.grammarDetail);else if(b.hasAttribute('data-grammar-back'))grammarBack();else if(b.hasAttribute('data-grammar-speak'))grammarSpeak(b.dataset.grammarSpeak,b);else grammarPage();return true}
