/* Practical patterns V2. Only the public projection is available in the browser. */
const PATTERN_PROGRESS='talkami.patterns.progress.v1',PATTERN_FAVORITES='talkami.patterns.favorites.v1';
let patternCatalog=null,patternRequest=null;
const patternRoute=d=>d==='patterns'||d==='patterns-saved'||/^pattern_cat_\d{2}$/.test(d)||/^pattern_\d{3}$/.test(d);
const patternTitle=()=>T('实用句型500','အသုံးများတဲ့ ဝါကျပုံစံ ၅၀၀');
function patternEntry(){return '<button type="button" class="pattern-entry" data-grammar-detail="patterns"><span class="pattern-entry-icon" aria-hidden="true">句</span><span><strong>'+patternTitle()+'</strong><small>'+T('16 类 · 500 个句型 · 2500 句例句','အမျိုးအစား ၁၆ မျိုး · ဝါကျပုံစံ ၅၀၀ · နမူနာ ၂၅၀၀')+'</small></span><span class="lib-chevron">'+svg('chevron')+'</span></button>'}
function patternHeader(title){return '<header class="grammar-v10-header pattern-header"><button class="back-btn" type="button" data-grammar-back aria-label="'+T('返回','ပြန်သွားရန်')+'">'+svg('back')+'</button><h1>'+escapeHTML(title)+'</h1></header>'}
function patternBack(){const d=route.detail;if(d==='patterns'){navigate('grammar');return}const cat=patternCatalog?.categories.find(c=>c.items.some(p=>p.id===d));navigate('grammar',cat?.id||'patterns')}
async function loadPatternCatalog(){
 if(patternCatalog)return patternCatalog;
 if(!patternRequest)patternRequest=fetch('./learning/patterns/catalog.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('Pattern catalog unavailable');return r.json()}).then(d=>{
  const items=d.categories?.flatMap(c=>c.items)||[];
  const starter=d.release==='free-starter-v1';
  if(d.schemaVersion!==2||(starter?(d.totalCount!==3||d.exampleCount!==15||items.length!==3):(d.totalCount!==500||d.exampleCount!==2500||d.release!=='free-first-three-v1'||d.categories?.length!==16||items.length!==500))||new Set(items.map(p=>p.id)).size!==items.length||items.some((p,i)=>i<3?(p.access!=='free'||p.examples?.length!==5||!p.usage_my||!p.pattern):(p.access!=='locked'||'examples' in p||'usage_my' in p||'pattern' in p)))throw Error('Invalid public pattern catalog');
  return patternCatalog=d;
 }).finally(()=>{patternRequest=null});
 return patternRequest;
}
const patternItems=()=>patternCatalog?.categories.flatMap(c=>c.items)||[];
const patternPublicExamples=()=>patternItems().filter(p=>p.access==='free').flatMap(p=>p.examples.map(e=>({...e,patternId:p.id})));
function patternProgress(){const r=load(PATTERN_PROGRESS,{});return {last:typeof r?.last==='string'?r.last:'',completed:Array.isArray(r?.completed)?r.completed.filter(id=>typeof id==='string'):[]}}
function patternFavorites(){const r=load(PATTERN_FAVORITES,[]);return new Set(Array.isArray(r)?r.filter(id=>typeof id==='string'):[])}
function patternRow(p){const done=patternProgress().completed.includes(p.id);return grammarRow(p.title,p.id,p.access==='free'?(done?T('已学完','လေ့လာပြီး')+' · ':'')+T('免费 · 5 句','အခမဲ့ · ၅ ကြောင်း'):T('未开放','မဖွင့်ရသေးပါ'),String(p.number))}
function patternSearch(){return '<div class="grammar-v10-search pattern-search"><input type="search" id="pattern-search" aria-label="'+T('搜索句型','ဝါကျပုံစံ ရှာရန်')+'" placeholder="'+T('搜索句型、例句或拼音','ဝါကျပုံစံ၊ နမူနာ၊ ပင်ယင် ရှာရန်')+'" autocomplete="off"></div>'}
function patternHome(){
 const state=patternProgress(),last=patternItems().find(p=>p.id===state.last&&p.access==='free'),fav=patternFavorites(),done=patternItems().filter(p=>p.access==='free'&&state.completed.includes(p.id)).length;
 viewport.innerHTML=grammarHomeTabs('patterns')+'<section class="pattern-shell grammar-directory-scroll"><div class="pattern-summary"><strong>'+T(patternCatalog.totalCount+' 个句型',patternCatalog.totalCount+' ဝါကျပုံစံ')+'</strong><span>'+T('已学完 '+done+'/'+patternCatalog.totalCount+' · 前 3 个免费','လေ့လာပြီး '+done+'/'+patternCatalog.totalCount+' · ပထမ ၃ ခု အခမဲ့')+'</span><div class="pattern-summary-actions">'+(last?'<button type="button" data-grammar-detail="'+last.id+'">'+T('继续学习','ဆက်လေ့လာရန်')+' ›</button>':'<button type="button" data-grammar-detail="'+patternItems()[0].id+'">'+T('开始学习','စလေ့လာရန်')+' ›</button>')+'<button type="button" data-grammar-detail="patterns-saved">'+T('收藏','သိမ်းထားတာ')+' '+patternPublicExamples().filter(e=>fav.has(e.id)).length+'</button></div></div>'+patternSearch()+'<section id="pattern-results" aria-live="polite"></section></section>';
 const list=$('#pattern-results'),input=$('#pattern-search');
 const draw=()=>{const q=grammarNorm(input.value);if(!q){list.innerHTML=patternCatalog.categories.map((c,i)=>grammarRow(T(c.zh,c.my),c.id,c.items.length+T(' 个句型',' ပုံစံ'),String(i+1))).join('');return}
 const results=patternItems().filter(p=>grammarNorm([p.id,p.title,p.pattern,p.usage_my,...(p.examples||[]).flatMap(e=>[e.hanzi,e.pinyin,e.burmese])].join(' ')).includes(q));list.innerHTML=results.map(patternRow).join('')||'<p class="grammar-v10-note">'+T('没有匹配内容','ကိုက်ညီတာ မရှိပါ')+'</p>'};draw();input.addEventListener('input',draw);bindGrammarDirectorySwipe('patterns');
}
function patternCategory(c){viewport.innerHTML=patternHeader(T(c.zh,c.my))+'<section class="pattern-shell"><p class="pattern-meta">'+c.items.length+T(' 个句型',' ပုံစံ')+'</p><section>'+c.items.map(patternRow).join('')+'</section></section>'}
function patternExample(e,savedView=false){
 const saved=patternFavorites().has(e.id);
 return '<article class="pattern-example" data-pattern-example="'+escapeHTML(e.id)+'"><div class="pattern-example-text"><div class="pattern-hanzi" lang="zh-CN">'+escapeHTML(e.hanzi)+'</div><div class="pattern-pinyin"'+(pref.pinyin?'':' hidden')+'>'+escapeHTML(e.pinyin)+'</div><div class="pattern-my" lang="my">'+escapeHTML(e.burmese)+'</div>'+(savedView?'<button class="pattern-source-link" type="button" data-grammar-detail="'+escapeHTML(e.patternId)+'">'+T('查看原句型','မူရင်းဝါကျပုံစံ ကြည့်ရန်')+' ›</button>':'')+'</div><div class="pattern-example-actions"><button class="play" type="button" data-pattern-speak="'+escapeHTML(e.id)+'" aria-pressed="false" aria-label="'+T('朗读','အသံဖွင့်ရန်')+'">'+svg('speaker')+'</button><button class="pattern-save" type="button" data-pattern-save="'+escapeHTML(e.id)+'" aria-pressed="'+saved+'" aria-label="'+T('收藏例句','နမူနာ သိမ်းရန်')+'">'+svg('bookmark')+'</button></div></article>';
}
function patternPinyinToggle(){return '<button class="pattern-pinyin-toggle" type="button" aria-pressed="'+String(pref.pinyin)+'" data-pattern-pinyin>'+T('拼音','ပင်ယင်')+' '+(pref.pinyin?T('开','ဖွင့်'):T('关','ပိတ်'))+'</button>'}
function patternLesson(p){
 if(p.access!=='free'){viewport.innerHTML=patternHeader(p.title)+'<div class="page phrase-locked"><span class="phrase-lock-icon" aria-hidden="true">🔒</span><h2>'+T('本句型暂未开放','ဒီဝါကျပုံစံ မဖွင့်ရသေးပါ')+'</h2><p>'+T('前 3 个句型可免费完整学习。','ပထမ ဝါကျပုံစံ ၃ ခုကို အခမဲ့ လေ့လာနိုင်ပါတယ်။')+'</p><button type="button" data-grammar-detail="patterns" class="quiz-primary">'+T('返回课程目录','သင်ခန်းစာစာရင်းသို့ ပြန်သွားရန်')+'</button></div>';return}
 const state=patternProgress();state.last=p.id;write(PATTERN_PROGRESS,state);
 const done=state.completed.includes(p.id),next=patternItems().find(x=>x.number===p.number+1);
 viewport.innerHTML=patternHeader(p.title)+'<section class="pattern-shell pattern-lesson"><div class="pattern-lesson-intro"><span class="pattern-meta">'+p.number+' / 500</span><h2 lang="zh-CN">'+escapeHTML(p.pattern)+'</h2><h3>'+T('用法','အသုံးပြုပုံ')+'</h3><p lang="my">'+escapeHTML(p.usage_my)+'</p></div><div class="pattern-section-bar"><h2>'+T('口语例句','စကားပြော နမူနာ')+'</h2>'+patternPinyinToggle()+'</div><div class="pattern-examples">'+p.examples.map(e=>patternExample(e)).join('')+'</div><div class="pattern-lesson-footer"><button type="button" data-pattern-complete="'+escapeHTML(p.id)+'" aria-pressed="'+done+'">'+(done?T('已学完','လေ့လာပြီး'):T('标记为已学完','လေ့လာပြီးဟု မှတ်ရန်'))+'</button>'+(next?'<button type="button" data-grammar-detail="'+next.id+'">'+T('下一个句型','နောက်ဝါကျပုံစံ')+' ›</button>':'')+'</div></section>';
}
function patternSaved(){const favorites=patternFavorites(),items=patternPublicExamples().filter(e=>favorites.has(e.id));viewport.innerHTML=patternHeader(T('句型收藏','သိမ်းထားတဲ့ နမူနာဝါကျများ'))+'<section class="pattern-shell"><div class="pattern-section-bar"><h2>'+items.length+T(' 条例句',' ကြောင်း')+'</h2>'+patternPinyinToggle()+'</div><div id="pattern-saved-list">'+(items.map(e=>patternExample(e,true)).join('')||'<p class="grammar-v10-note">'+T('还没有收藏例句','နမူနာ မသိမ်းရသေးပါ')+'</p>')+'</div></section>'}
async function patternPage(){
 const epoch=renderEpoch,d=route.detail;
 const home=d==='patterns';
 const header=home?grammarHomeTabs('patterns'):patternHeader(patternTitle());
 viewport.innerHTML=header+'<section class="'+(home?'grammar-directory-scroll':'')+'"><p class="grammar-v10-note">'+T('正在加载…','ဖွင့်နေသည်…')+'</p></section>';if(home)bindGrammarDirectorySwipe('patterns');
 try{await loadPatternCatalog();if(epoch!==renderEpoch)return;const c=patternCatalog.categories.find(c=>c.id===d),p=patternItems().find(p=>p.id===d);if(c)patternCategory(c);else if(p)patternLesson(p);else if(d==='patterns-saved')patternSaved();else patternHome();viewport.scrollTop=0}
 catch{if(epoch!==renderEpoch)return;viewport.innerHTML=header+'<section class="'+(home?'grammar-directory-scroll':'')+'"><p class="grammar-v10-note">'+T('句型加载失败，请联网后重试。','ဖွင့်မရပါ။ အင်တာနက်ချိတ်ပြီး ထပ်ကြိုးစားပါ။')+'</p><button type="button" class="grammar-v10-retry" data-pattern-retry>'+T('重试','ထပ်ကြိုးစားရန်')+'</button></section>';if(home)bindGrammarDirectorySwipe('patterns')}
}
function handlePatternClick(e){
 const b=e.target.closest('[data-pattern-retry],[data-pattern-pinyin],[data-pattern-speak],[data-pattern-save],[data-pattern-complete]');if(!b)return false;
 if(b.hasAttribute('data-pattern-retry')){void patternPage();return true}
 if(b.hasAttribute('data-pattern-pinyin')){pref.pinyin=!pref.pinyin;persistPrefs();viewport.querySelectorAll('.pattern-pinyin').forEach(el=>el.hidden=!pref.pinyin);b.setAttribute('aria-pressed',String(pref.pinyin));b.textContent=T('拼音','ပင်ယင်')+' '+(pref.pinyin?T('开','ဖွင့်'):T('关','ပိတ်'));return true}
 const example=patternPublicExamples().find(x=>x.id===(b.dataset.patternSpeak||b.dataset.patternSave));
 if(example&&b.dataset.patternSpeak){speak(example.hanzi,'pattern:'+example.id,b,b.closest('article'));return true}
 if(example&&b.dataset.patternSave){const f=patternFavorites(),on=!f.has(example.id);if(on)f.add(example.id);else f.delete(example.id);write(PATTERN_FAVORITES,[...f]);if(route.detail==='patterns-saved'){stopAudio();patternSaved()}else b.setAttribute('aria-pressed',String(on));return true}
 const id=b.dataset.patternComplete;if(patternItems().some(p=>p.id===id&&p.access==='free')){const state=patternProgress(),done=new Set(state.completed);if(done.has(id))done.delete(id);else done.add(id);state.completed=[...done];write(PATTERN_PROGRESS,state);b.setAttribute('aria-pressed',String(done.has(id)));b.textContent=done.has(id)?T('已学完','လေ့လာပြီး'):T('标记为已学完','လေ့လာပြီးဟု မှတ်ရန်')}
 return true;
}
