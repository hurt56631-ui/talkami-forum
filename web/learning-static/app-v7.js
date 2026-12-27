/* Talkami independent learning UI: flat topics, grouped readers, practice and PWA. */
const navShapes={
 learn:'<path d="M3 4h6c2 0 3 1 3 3 0-2 1-3 3-3h6v15h-6c-2 0-3 1-3 2 0-1-1-2-3-2H3z"/>',
 classroom:'<path d="M12 2 1 8l11 6 11-6zm-7 10v6l7 4 7-4v-6l-7 4z"/>',
 messages:'<path d="M3 4h18v13H9l-6 4z"/>',
 words:'<path d="M2.2 5.1c3.3-.9 6.2-.2 9.1 1.7v14c-2.9-1.9-5.8-2.6-9.1-1.7V5.1ZM21.8 5.1c-3.3-.9-6.2-.2-9.1 1.7v14c2.9-1.9 5.8-2.6 9.1-1.7V5.1Z"/>',
 phrases:'<path d="M10 3C4.7 3 1 6.3 1 10.1c0 2.2 1.2 4.1 3.2 5.3l-1.1 3.1 4.1-1.8c.9.2 1.9.4 2.8.4 5.2 0 9-3.3 9-7S15.2 3 10 3Z"/><path d="M20.2 8.5c.2.6.3 1.2.3 1.8 0 4.1-3.6 7.5-8.7 8.2 1.2.8 2.8 1.3 4.5 1.3.8 0 1.5-.1 2.3-.3l3.6 1.7-.9-2.8c1.7-1.1 2.7-2.7 2.7-4.6 0-2.2-1.5-4.2-3.8-5.3Z"/>',
 grammar:'<path fill-rule="evenodd" d="M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm2.2 5h9.6v2H7.2V7Zm0 4h9.6v2H7.2v-2Zm0 4h6.2v2H7.2v-2Z"/>',
 practice:'<path fill-rule="evenodd" d="M8 4a4 4 0 0 1 8 0h2a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h2Zm2 0v2h4V4a2 2 0 0 0-4 0Zm-1 8 2.4 2.4 4.8-5 1.5 1.4-6.3 6.4-3.9-3.9L9 12Zm-1 7h8v1.4H8V19Z"/>',
 me:'<path fill-rule="evenodd" d="M12 .9a11.1 11.1 0 1 0 0 22.2A11.1 11.1 0 0 0 12 .9Zm0 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0 15.3a8.2 8.2 0 0 1-6-2.6c.8-2.3 3.2-3.5 6-3.5s5.2 1.2 6 3.5a8.2 8.2 0 0 1-6 2.6Z"/>'
};
function navSvg(id){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">'+navShapes[id]+'</svg>'}
const quickFilters=[
 ['all','全部','အားလုံး',[]],
 ['communication','沟通交往','ဆက်သွယ်မှု',['01','02','03','08']],
 ['life','日常生活','နေ့စဉ်ဘဝ',['04','05','06']],
 ['travel','交通出行','ခရီးသွား',['07']],
 ['digital','手机网络','ဖုန်းနှင့်ကွန်ရက်',['09']],
 ['services','医疗办事','ဆေးရုံနှင့်ကိစ္စများ',['10','11']],
 ['study','学习校园','သင်ယူမှု',['12']],
 ['work','求职职场','အလုပ်အကိုင်',['13']],
 ['jobs','岗位中文','လုပ်ငန်းသုံး',['14']]
];
const phraseGroups=TALKAMI_PHRASES.groups,phraseByTopic=new Map(phraseGroups.map(g=>[g.id,g]));
const isFreePhraseTopic=g=>g?.access==='free';
let phraseFilter='all',phraseQuery='',phraseListScroll=0,pendingPhraseFocus='';
const libNorm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
function filterTopics(key){const filter=quickFilters.find(f=>f[0]===key)||quickFilters[0];return filter[0]==='all'?phraseGroups:phraseGroups.filter(g=>filter[3].includes(g.chapterId))}
let wordSearchPromise=null,wordSearchRows=null,wordSearchError=false;
const searchText=v=>libNorm(v).replace(/\s+/g,'');
function searchPublicPhrases(q){const k=searchText(q);return k?phraseGroups.flatMap(g=>g.items).filter(i=>[i.cn,i.tr,i.py,i.phonetic].some(v=>searchText(v).includes(k))):[]}
function loadWordSearch(){if(!wordSearchPromise){wordSearchError=false;wordSearchPromise=fetch('./learning/words/search-index.json?v=20261220-1').then(r=>{if(!r.ok)throw Error('word search');return r.json()}).then(rows=>{if(!Array.isArray(rows)||rows.length!==7939)throw Error('word index');wordSearchRows=rows;return rows}).catch(()=>{wordSearchPromise=null;wordSearchError=true;return null})}return wordSearchPromise}
function searchWordRows(q){const k=searchText(q);return k&&wordSearchRows?wordSearchRows.filter(w=>[w.cn,w.py,w.tr,w.phonetic].some(v=>searchText(v).includes(k))).sort((a,b)=>Number(searchText(b.cn)===k||searchText(b.py)===k)-Number(searchText(a.cn)===k||searchText(a.py)===k)):[]}
function wordSearchRow(w){return '<button type="button" class="lib-search-hit" data-word-hit="'+escapeHTML(w.pack+'@'+w.id)+'"><span class="lib-hit-copy"><strong lang="zh-CN">'+escapeHTML(w.cn)+'</strong>'+(w.py?'<span class="lib-hit-py">'+escapeHTML(w.py)+'</span>':'')+'<span lang="my">'+escapeHTML(w.tr)+'</span><small>'+escapeHTML(w.label)+'</small></span><span class="lib-chevron">'+svg('chevron')+'</span></button>'}
function phraseTopicRow(g){const seen=seenCount(g);const primary=T(g.zh,g.my||g.zh),secondary=T(g.my||'',g.zh);return '<button class="topic-row" type="button" data-kind="phrases" data-group="'+escapeHTML(g.id)+'"><span class="topic-number">'+String(g.number)+'</span><span class="topic-copy"><strong>'+escapeHTML(primary)+'</strong>'+(secondary&&secondary!==primary?'<small>'+escapeHTML(secondary)+'</small>':'')+(isFreePhraseTopic(g)?'<span class="topic-read">'+T('免费 · ','အခမဲ့ · ')+g.totalCount+T(' 句',' ကြောင်း')+(seen?' · '+readLabel(g):'')+'</span>':'<span class="topic-access-locked">'+T('未开放','မဖွင့်ရသေးပါ')+'</span>')+'</span><span class="lib-chevron">'+svg('chevron')+'</span></button>'}
function phraseSearchRow(i){const g=phraseByTopic.get(i.group);return '<button class="lib-search-hit" type="button" data-phrase-hit="'+escapeHTML(i.id)+'" data-kind="phrases" data-group="'+escapeHTML(i.group)+'"><span class="lib-hit-copy"><strong lang="zh-CN">'+escapeHTML(i.cn)+'</strong>'+(i.py?'<span class="lib-hit-py">'+escapeHTML(i.py)+'</span>':'')+'<span lang="my">'+escapeHTML(i.tr)+'</span><small>'+escapeHTML(T(g.zh,g.my||g.zh))+'</small></span><span class="lib-chevron">'+svg('chevron')+'</span></button>'}
let resultTab='all',resultLimit=30;
function searchResults(q) {
 const hits=searchPublicPhrases(q),unique=new Map();
 for(const row of searchWordRows(q)){
   // Preserve distinctions between tones, Burmese senses and different phonetics.
   const key=JSON.stringify([row.cn,row.py,row.tr,row.phonetic]);
   if(!unique.has(key))unique.set(key,row);
 }
 const words=[...unique.values()];
 const tabs=[['all',T('全部','အားလုံး')],['phrases',T('短句','ဝါကျတို')+' '+hits.length],
   ['words',T('单词','ဝေါဟာရ')+' '+(wordSearchRows?words.length:'…')]];
 let html='<div class="search-tabs">'+tabs.map(([id,name])=>'<button type="button" data-results="'+id+'" aria-pressed="'+(resultTab===id)+'">'+name+'</button>').join('')+'</div>';
 let empty=true;
 for(const [type,rows,renderer,title] of [['phrases',hits,phraseSearchRow,T('短句','ဝါကျတို')],['words',words,wordSearchRow,T('单词','ဝေါဟာရ')]]){
   if((resultTab!=='all'&&resultTab!==type)||!rows.length)continue;
   empty=false;
   const max=resultTab==='all'?5:resultLimit;
   html+='<div class="lib-result-label">'+title+' · '+rows.length+'</div><div class="lib-hit-list">'+rows.slice(0,max).map(renderer).join('')+'</div>';
   if(rows.length>max)html+='<button type="button" class="more-results" data-more="'+type+'">'+(resultTab==='all'?T('查看全部','အားလုံးကြည့်ရန်'):T('显示更多','ထပ်ကြည့်ရန်'))+' ›</button>';
 }
 if(!wordSearchRows){
   if(resultTab!=='phrases'){
     empty=false;
     html+=wordSearchError?'<button type="button" class="more-results" data-word-search-retry>'+T('单词加载失败，点击重试','ဝေါဟာရများ ဖွင့်မရပါ။ ထပ်နှိပ်ပါ။')+'</button>':'<p class="directory-note">'+T('正在加载单词…','ဝေါဟာရများ ရှာနေပါတယ်…')+'</p>';
   }
   const body=$('#phrase-directory');
   if(!wordSearchError && !body.dataset.awaiting){
     body.dataset.awaiting='1';
     loadWordSearch().then(()=>{
       delete body.dataset.awaiting;
       if(body.isConnected && libNorm(phraseQuery))renderPhraseDirectory();
     });
   }
 }
 return html+(empty?'<div class="empty-state">'+T('没有找到相关内容','ကိုက်ညီသော အကြောင်းအရာ မရှိပါ')+'</div>':'');
}
function folioPreviewLink(){
 return '<a class="folio-preview-link" href="./reader/?v=5"><span class="folio-preview-icon">'+svg('book')+'</span><span class="folio-preview-copy"><strong>'+T('3D 电子书阅读器','3D စာအုပ်ဖတ်စက်')+'</strong><small>'+T('PDF · TXT · 图片','PDF · TXT · ပုံများ')+'</small></span><span class="folio-preview-arrow" aria-hidden="true">'+svg('chevron')+'</span></a>';
}
function renderPhraseDirectory(){
 const body=$('#phrase-directory');if(!body)return;
 const q=libNorm(phraseQuery),topics=q?[]:filterTopics(phraseFilter);
 body.innerHTML=q?searchResults(q):
   (phraseFilter==='all'?continueCard():'')+'<div class="topic-list">'+topics.map(phraseTopicRow).join('')+'</div>'+
   '<p class="directory-note">'+T('第 1–3 课免费完整学习，其余课程暂未开放。','သင်ခန်းစာ ၁–၃ ကို အခမဲ့ အပြည့်အစုံ လေ့လာနိုင်ပါတယ်။ ကျန်သင်ခန်းစာတွေ မဖွင့်ရသေးပါ။')+'</p>';
 const filters=$('.quick-filters',viewport);if(filters)filters.hidden=!!q;
 $$('.quick-chip',viewport).forEach(b=>{const on=b.dataset.filter===phraseFilter;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))});
}
function phraseHome(){
 const hint=T('搜索单词或短句','ဝေါဟာရနှင့် ဝါကျတို ရှာရန်');
 viewport.innerHTML='<header class="lib-search-header"><div class="lib-search">'+svg('search')+'<input id="phrase-search" type="search" autocomplete="off" enterkeyhint="search" aria-label="'+escapeHTML(hint)+'" placeholder="'+escapeHTML(hint)+'" value="'+escapeHTML(phraseQuery)+'"><button id="phrase-search-clear" type="button" aria-label="'+T('清除搜索','ရှာဖွေမှု ဖျက်ရန်')+'">×</button></div><div class="quick-filters" aria-label="'+T('场景筛选','အကြောင်းအရာ ရွေးချယ်ရန်')+'">'+quickFilters.map(f=>'<button type="button" class="quick-chip" data-filter="'+f[0]+'" aria-pressed="false">'+escapeHTML(T(f[1],f[2]))+'</button>').join('')+'</div></header><section id="phrase-directory" class="lib-directory" aria-live="polite"></section>';
 const input=$('#phrase-search'),clear=$('#phrase-search-clear'),directory=$('#phrase-directory');
 function refresh(reset){if(reset){resultTab='all';resultLimit=30}phraseQuery=input.value;clear.hidden=!phraseQuery;if(phraseQuery.trim())phraseFilter='all';renderPhraseDirectory();if(reset){phraseListScroll=0;directory.scrollTop=0}}
 input.addEventListener('input',()=>refresh(true));clear.addEventListener('click',()=>{input.value='';refresh(true);input.focus()});
 $$('.quick-chip',viewport).forEach(b=>b.addEventListener('click',()=>{phraseFilter=b.dataset.filter;input.value='';refresh(true);revealActiveTopicChip()}));
 refresh(false);bindTopicSwipe(directory);const epoch=renderEpoch;requestAnimationFrame(()=>{if(epoch===renderEpoch&&route.tab==='phrases'&&!route.detail)directory.scrollTop=phraseListScroll});
}
function phraseNotes(data){
 if(!data)return null;
 const primary=pref.lang==='zh'?data.notesZh:data.notesMy;
 const fallback=pref.lang==='zh'?data.notesMy:data.notesZh;
 const own=Array.isArray(primary)&&primary.length;
 const notes=own?primary:fallback;
 if(!Array.isArray(notes)||!notes.some(Boolean))return null;
 const block=document.createElement('div');block.className='phrase-context-notes';
 block.lang=(own?pref.lang==='zh':pref.lang!=='zh')?'zh-CN':'my';
 for(const value of notes){if(!value)continue;const p=document.createElement('p');p.textContent=value;block.append(p)}
 return block;
}
function topicReader(g){
 if(!isFreePhraseTopic(g)){
  viewport.innerHTML=readerHeader(T(g.zh,g.my||g.zh),false)+'<div class="page phrase-locked"><span class="phrase-lock-icon" aria-hidden="true">🔒</span><h2>'+T('本课暂未开放','ဒီသင်ခန်းစာ မဖွင့်ရသေးပါ')+'</h2><p>'+T('第 1–3 课可免费完整学习。','သင်ခန်းစာ ၁–၃ ကို အခမဲ့ အပြည့်အစုံ လေ့လာနိုင်ပါတယ်။')+'</p><button type="button" data-back class="quiz-primary">'+T('返回课程目录','သင်ခန်းစာစာရင်းသို့ ပြန်သွားရန်')+'</button></div>';
  return;
 }
 reader(g.items,T(g.zh,g.my||g.zh),g);
 const list=$('#list'),firstByScene=new Set();
 for(const a of $$('article[data-item]',list)){
  const i=byId.get(a.dataset.item);if(!i||firstByScene.has(i.sceneId))continue;
  firstByScene.add(i.sceneId);
  const scene=g.scenes.find(s=>s.id===i.sceneId);if(!scene)continue;
  const label=document.createElement('h2');label.className='scene-heading';label.textContent=scene.zh;list.insertBefore(label,a);
  const notes=phraseNotes(scene);if(notes)list.insertBefore(notes.textContent.length>105 && g.mode!=='listening_only' ? noteDisclosure([notes],T('场景提示','မှတ်သားရန်')):notes,a);
 }
 addStudyTools(g,list);
 scheduleFit();
}
function isLegacyWordDetail(detail){
 return /^pinyin-(initials|finals|whole|tones)$/.test(detail||'')||/^pack:(?:hsk[1-4](?:_upper|_lower)?_3_0|practical_v5_(?:0[1-9]|1[0-6])|local:[\w\u3400-\u9fff-]{1,100})(?:@\d{1,12})?$/.test(detail||'');
}
function legacyWordFavoriteCount(){
 const rows=load('talkami_tg_word_favorites_v1',[]);
 return Array.isArray(rows)?rows.filter(x=>x&&x.word?.hanzi).length:0;
}
let persistentWordLibrary=null,wordReturn=null;
function syncWordLibraryVisibility(){
 const show=route.tab==='words'&&!route.detail;
 if(persistentWordLibrary) persistentWordLibrary.hidden=!show;const entry=document.getElementById('word-folio-entry');if(entry)entry.hidden=!show;
}
function legacyWordPage(mode,value){
 if(mode==='library'){
  if(!persistentWordLibrary){
   const frame=document.createElement('iframe');
   frame.id='legacy-learning-library';frame.setAttribute('allow','microphone; clipboard-write');
   frame.title=T('单词与拼音','ဝေါဟာရနှင့် ပင်ယင်');
   frame.src='./word-learning.html?'+new URLSearchParams({mode:'library',lang:pref.lang});
   frame.dataset.lang=pref.lang;
   document.getElementById('app').append(frame);persistentWordLibrary=frame;
  }
  if(persistentWordLibrary.dataset.lang!==pref.lang){
   persistentWordLibrary.dataset.lang=pref.lang;
   persistentWordLibrary.src='./word-learning.html?'+new URLSearchParams({mode:'library',lang:pref.lang});
  }
  viewport.replaceChildren();persistentWordLibrary.hidden=false;
  let entry=document.getElementById('word-folio-entry');if(!entry){entry=document.createElement('div');entry.id='word-folio-entry';entry.style.cssText='position:absolute;top:0;left:0;right:0;z-index:3;padding:8px 12px;background:var(--surface,#fff)';document.getElementById('app').append(entry);}
  entry.innerHTML=folioPreviewLink();entry.hidden=false;
  const adjust=()=>{if(!entry.hidden){persistentWordLibrary.style.top=entry.offsetHeight+'px';persistentWordLibrary.style.height='calc(100% - '+entry.offsetHeight+'px)'}};adjust();requestAnimationFrame(adjust);return;
 }
 const frame=document.createElement('iframe');frame.id='legacy-learning-frame';frame.title=T('单词与拼音','ဝေါဟာရနှင့် ပင်ယင်');frame.setAttribute('allow','microphone; clipboard-write');
 const q=new URLSearchParams({mode,lang:pref.lang});if(mode==='pack'){const [pack,word]=value.split('@');q.set('pack',pack);if(word)q.set('word',word)}if(mode==='pinyin')q.set('group',value);
 frame.src='./word-learning.html?'+q.toString();viewport.replaceChildren(frame);
}

// Practical words share the same continuous card reader as short phrases.
// Keep word IDs in their original pack namespace; never add examples to cards.
function isPracticalDetail(detail){return /^pack:practical_v5_(?:0[1-9]|1[0-6])(?:@\d{1,12})?$/.test(detail||'')}
const practicalRequests=new Map();
const PRACTICAL_FAVORITES_KEY='talkami_tg_word_favorites_v1';
let practicalFavoriteKeys=new Set();
function practicalFavoriteKey(item){return item.group+'::'+String(item.word.id)}
function refreshPracticalFavorites(){const rows=load(PRACTICAL_FAVORITES_KEY,[]);practicalFavoriteKeys=new Set((Array.isArray(rows)?rows:[]).map(row=>row.key))}
function setPracticalSaved(item,btn){
 const key=practicalFavoriteKey(item),rows=load(PRACTICAL_FAVORITES_KEY,[]);
 const current=Array.isArray(rows)?rows:[],next=!current.some(row=>row.key===key);
 const updated=current.filter(row=>row.key!==key);
 if(next)updated.unshift({key,packId:item.group,packTitle:item.packTitle,savedAt:Date.now(),word:item.word});
 write(PRACTICAL_FAVORITES_KEY,updated);refreshPracticalFavorites();
 const on=practicalFavoriteKeys.has(key);
 btn.classList.toggle('saved',on);btn.setAttribute('aria-pressed',String(on));
 btn.setAttribute('aria-label',on?T('取消收藏','သိမ်းထားမှု ပယ်ရန်'):T('收藏','သိမ်းရန်'));
 window.dispatchEvent(new CustomEvent('talkami-learning-favorites-changed',{detail:{key:PRACTICAL_FAVORITES_KEY}}));
}
function practicalCards(items){
 let previous=null;
 return items.map(item=>{
  const changed=item.subcategory!==previous;previous=item.subcategory;
  return (changed&&item.subcategory?'<h2 class="scene-heading">'+escapeHTML(item.subcategory)+'</h2>':'')+card(item);
 }).join('');
}
function practicalJSON(path){
 return fetch(path).then(response=>{if(!response.ok)throw Error('Practical word data '+response.status);return response.json()});
}
async function practicalReader(detail){
 const [pack,target]=detail.slice(5).split('@'),suffix=pack.slice(-2),epoch=renderEpoch;
 viewport.innerHTML=readerHeader(T('分类词汇','အမျိုးအစားခွဲ ဝေါဟာရ'),false)+'<p class="directory-note" role="status">'+T('正在加载词汇…','ဝေါဟာရများ ဖွင့်နေပါတယ်…')+'</p>';
 try{
  let pending=practicalRequests.get(pack);
  if(!pending){
   pending=Promise.all([practicalJSON('./learning/words/catalog.json?v=20261220-1'),practicalJSON('./learning/words/practical_16_v5/category_'+suffix+'.json?v=20261220-1')]);
   practicalRequests.set(pack,pending);pending.catch(()=>practicalRequests.delete(pack));
  }
  const [catalog,rows]=await pending;
  if(epoch!==renderEpoch||route.detail!==detail)return;
  const meta=catalog.items.find(x=>x.id===pack);
  if(!meta||!Array.isArray(rows)||rows.length!==meta.item_count)throw Error('Invalid practical pack');
  const title=T(meta.title,meta.title_my||meta.title);
  const items=rows.map((w,index)=>{
   const word={id:w.id,hanzi:w.hanzi,pinyin:w.pinyin||'',burmese:w.burmese||'',phonetic_my:w.phonetic_my||'',level:'practical',category_id:w.category_id,category:w.category,subcategory_id:w.subcategory_id,subcategory:w.subcategory,examples:[],collocations:[],collocations_pinyin:[],collocations_my:[],collocation_ids:{}};
   return {id:'practical:'+pack+':'+String(w.id),kind:'words',practical:true,group:pack,packTitle:meta.title,word,originalIndex:index,cn:word.hanzi,py:word.pinyin,tr:word.burmese,phonetic:word.phonetic_my,subcategory:w.subcategory||'',subcategoryID:w.subcategory_id||''};
  });
  for(const item of items)byId.set(item.id,item);
  refreshPracticalFavorites();reader(items,title,{practical:true});
  const savedIndex=Number(load('talkami_tg_word_progress_'+pack,-1));
  const focus=target?items.find(i=>String(i.word.id)===target):items.find(i=>i.originalIndex===savedIndex);
  if(focus)requestAnimationFrame(()=>{if(epoch!==renderEpoch)return;const el=Array.from(viewport.querySelectorAll('[data-item]')).find(a=>a.dataset.item===focus.id);el?.scrollIntoView({block:'center'});$('#reader-header')?.classList.remove('hidden')});
 }catch(_){
  if(epoch!==renderEpoch||route.detail!==detail)return;
  practicalRequests.delete(pack);viewport.innerHTML=readerHeader(T('分类词汇','အမျိုးအစားခွဲ ဝေါဟာရ'),false)+'<div class="empty-state"><p>'+T('词汇加载失败','ဝေါဟာရ ဖွင့်မရပါ')+'</p><button type="button" data-practical-retry>'+T('重试','ပြန်ကြိုးစားရန်')+'</button></div>';
 }
}

function basicPage(){
 const detail=route.detail||'';
 if(detail.startsWith('pinyin-'))legacyWordPage('pinyin',detail.slice(7));
 else if(isPracticalDetail(detail))void practicalReader(detail);
 else if(detail.startsWith('pack:'))legacyWordPage('pack',detail.slice(5));
 else legacyWordPage('library');
}
function bindLegacyWordMessages(){
 window.addEventListener('message',event=>{
  const frame=$('#legacy-learning-frame')||((persistentWordLibrary&&!persistentWordLibrary.hidden)?persistentWordLibrary:null);if(event.origin!==location.origin||!frame||event.source!==frame.contentWindow||event.data?.source!=='talkami-word-ui')return;
  const {action,value}=event.data;
  if(action==='pack'&&typeof value==='string'&&isLegacyWordDetail('pack:'+value))navigate('words','pack:'+value);
  else if(action==='pinyin'&&['initials','finals','whole','tones'].includes(value))navigate('words','pinyin-'+value);
  else if(action==='back'){if(wordReturn && route.detail===wordReturn){wordReturn=null;navigate('phrases')}else navigate(route.tab==='me'?'me':'words')}
  else if(action==='home')navigate('words');
  else if(action==='tutor'&&route.tab!=='phrases'&&value&&typeof value==='object'&&typeof value.cn==='string'&&value.cn.length<=120&&typeof value.id==='string'&&value.id.length<=180){
   const clean=(text,max)=>typeof text==='string'?text.slice(0,max):'';
   phraseTutor.open({id:'legacy-word:'+value.id,kind:'words',cn:value.cn,py:clean(value.py,180),tr:clean(value.tr,1200),packTitle:clean(value.packTitle,180),examples:Array.isArray(value.examples)?value.examples.slice(0,4).map(x=>({中文:clean(x?.hanzi,180),拼音:clean(x?.pinyin,300),缅语:clean(x?.burmese,800)})):[]});
  }
 });
}
const PRACTICE_KEY='talkami-independent:practice:v1';
const practiceModes=[['zh-my','看中文选缅语','တရုတ်စာဖတ်ပြီး မြန်မာအဖြေရွေးပါ','book'],['my-zh','看缅语选中文','မြန်မာစာဖတ်ပြီး တရုတ်အဖြေရွေးပါ','phrases'],['listen','听音选中文','အသံနားထောင်ပြီး တရုတ်အဖြေရွေးပါ','speaker']];
let practiceTopic='all',quizSession=null;
const practicePool=phraseGroups.filter(g=>g.mode!=='listening_only').flatMap(g=>g.items).filter(i=>i.cn&&i.tr);
const shuffle=a=>{const b=a.slice();for(let j=b.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[b[j],b[k]]=[b[k],b[j]]}return b};
function quizCandidates(mode,topic){
 const key=mode==='zh-my'?'tr':'cn',prompt=mode==='my-zh'?'tr':'cn';
 const mapping=new Map(),used=new Set();
 for(const i of practicePool){
   const k=libNorm(i[prompt]);
   if(!mapping.has(k))mapping.set(k,new Set());
   mapping.get(k).add(libNorm(i[key]));
 }
 return practicePool.filter(i=>{
   const k=libNorm(i[prompt]);
   if((topic!=='all' && i.group!==topic)||used.has(k)||mapping.get(k)?.size!==1)return false;
   used.add(k);
   return true;
 });
}
function makeQuiz(mode,topic){
 const key=mode==='zh-my'?'tr':'cn',questions=[];
 for(const i of shuffle(quizCandidates(mode,topic))){
  const values=new Set([libNorm(i[key])]),choices=[i[key]];
  // Prefer unrelated scenes to reduce ambiguous near-synonyms.
  for(const d of shuffle(practicePool.filter(x=>x.group!==i.group))){const v=libNorm(d[key]);if(values.has(v))continue;values.add(v);choices.push(d[key]);if(choices.length===4)break}
  if(choices.length!==4)continue;questions.push({item:i,options:shuffle(choices),correct:i[key]});if(questions.length===10)break
 }
 return {mode,topic,questions,index:0,score:0,selected:null,finished:false,recorded:false};
}
function quizMode(mode){return practiceModes.find(m=>m[0]===mode)}
function quizResults(s,heading) {
 const i=mapTopics.findIndex(g=>g.id===s.topic);
 const next=i>=0 && isFreePhraseTopic(mapTopics[i+1]) && mapTopics[i+1];
 const unit=i>=0?mapTopics[i]:null;
 return readerHeader(heading,false)+`<div class="page"><div class="quiz-result">
   <div class="quiz-result-icon">${mapMark(s.score===s.questions.length?'cup':'done')}</div>
   <h2>${T('练习完成','လေ့ကျင့်ပြီးပါပြီ')}</h2>
   ${unit?'<div class="result-topic">'+escapeHTML(titleFor(unit))+'</div>':''}
   <strong>${s.score} / ${s.questions.length}</strong><p>${T('正确题数','မှန်ကန်သော အဖြေ')}</p>
   ${next?`<button type="button" class="quiz-primary" data-challenge="${next.id}">${T('下一关','နောက်အဆင့်')} · ${escapeHTML(mapName(next))} →</button>`:''}
   <button type="button" class="${next?'quiz-secondary':'quiz-primary'}" data-quiz-restart>${T('再练一次','ထပ်လေ့ကျင့်ပါ')}</button>
   <button type="button" class="quiz-secondary" data-back>${T('返回练习地图','မြေပုံသို့ ပြန်သွားရန်')}</button></div></div>`;
}
function quizPage(){
 const m=quizMode(route.detail);if(!m){practiceHome();return}
 const id=location.hash.split('/')[2]||'all';
 const group=mapTopics.find(g=>g.id===id);
 if(!group && id!=='all'){navigate('practice');return}
 if(group&&!isFreePhraseTopic(group)){navigate('phrases',group.id);return}
 practiceTopic=id;
 if(group)selectUnit(group.chapterId);
 if(!quizSession||quizSession.mode!==m[0]||quizSession.topic!==practiceTopic){
   const draft=readRound();
   quizSession=draft?.mode===m[0]&&draft.topic===id?draft:makeQuiz(m[0],id);
 }
 const s=quizSession,n=s.questions.length,heading=group?mapName(group):T(m[1],m[2]);
 if(!n){viewport.innerHTML=readerHeader(heading,false)+'<div class="empty-state">'+T('本主题暂无足够题目','မေးခွန်း မလုံလောက်သေးပါ')+'</div>';return}
 if(s.finished){viewport.innerHTML=quizResults(s,heading);return}
 const q=s.questions[s.index],answered=s.selected!==null,listen=s.mode==='listen';
 const prompt=listen?'<button class="quiz-listen" type="button" data-quiz-listen aria-label="'+T('播放题目','အသံဖွင့်ရန်')+'">'+svg('speaker')+'</button><p class="quiz-instruction">'+T('点击播放，再选择听到的句子','အသံဖွင့်ပြီး ကြားရသည့် ဝါကျကို ရွေးပါ')+'</p>':'<div class="quiz-prompt" lang="'+(s.mode==='my-zh'?'my':'zh-CN')+'">'+escapeHTML(s.mode==='my-zh'?q.item.tr:q.item.cn)+'</div>';
 viewport.innerHTML=readerHeader(heading,false)+'<div class="page quiz-page"><div class="quiz-progress"><span>'+(s.index+1)+' / '+n+'</span><span>'+T('答对','မှန်')+' '+s.score+'</span></div><div class="quiz-track"><i style="width:'+((s.index+1)/n*100)+'%"></i></div><section class="quiz-question"><div class="quiz-instruction">'+T(m[1],m[2])+'</div>'+prompt+'</section><div class="quiz-options">'+q.options.map((v,i)=>'<button type="button" data-quiz-choice="'+i+'" class="quiz-option'+(answered?(v===q.correct?' correct':s.selected===i?' wrong':''):'')+'" '+(answered?'disabled':'')+'><span>'+String.fromCharCode(65+i)+'</span><strong>'+escapeHTML(v)+'</strong></button>').join('')+'</div>'+(answered?'<div class="quiz-feedback" role="status"><strong>'+T(q.options[s.selected]===q.correct?'回答正确':'正确答案',q.options[s.selected]===q.correct?'အဖြေမှန်ပါသည်':'အဖြေမှန်')+'</strong><div>'+escapeHTML(q.item.cn)+'</div><div class="answer-py">'+escapeHTML(q.item.py)+'</div>'+phraseTranslation(q.item)+(q.item.usage?'<div class="answer-usage">'+escapeHTML(q.item.usage)+'</div>':'')+'</div><button type="button" data-quiz-next class="quiz-primary">'+T(s.index===n-1?'查看结果':'下一题',s.index===n-1?'ရလဒ်ကြည့်ရန်':'နောက်မေးခွန်း')+'</button>':'')+'</div>';
}
function recordQuiz(s){if(s.recorded)return;s.recorded=true;
 if(s.topic!=='all'){
   const old=studyState.results.get(s.topic);
   if(!old||s.score*old.total>old.correct*s.questions.length){
     studyState.results.set(s.topic,{correct:s.score,total:s.questions.length});
     persistStudy();
   }
 }
 const o=load(PRACTICE_KEY,{sets:0,correct:0,answered:0})||{};write(PRACTICE_KEY,{sets:Number(o.sets||0)+1,correct:Number(o.correct||0)+s.score,answered:Number(o.answered||0)+s.questions.length})}
function handleV3Click(e){
 if(e.target.closest('[data-practical-retry]')&&isPracticalDetail(route.detail)){void practicalReader(route.detail);return true;}
 if(handleStudyClick(e)||handleGrammarClick(e))return true;
 const wordHit=e.target.closest('[data-word-hit]');if(wordHit){const detail='pack:'+wordHit.dataset.wordHit;if(isLegacyWordDetail(detail)){phraseListScroll=$('#phrase-directory')?.scrollTop||0;wordReturn=detail;navigate('words',detail)}return true}
 if(e.target.closest('[data-word-search-retry]')){wordSearchError=false;renderPhraseDirectory();return true}
 const b=e.target.closest('[data-favorite-kind],[data-basic-mode],[data-quiz-start],[data-quiz-choice],[data-quiz-next],[data-quiz-listen],[data-quiz-restart],[data-pwa-install],[data-pwa-update]');if(!b)return false;
 if(b.hasAttribute('data-favorite-kind'))navigate('me','saved-'+b.dataset.favoriteKind);
 else if(b.hasAttribute('data-basic-mode'))navigate(b.dataset.basicMode);
 else if(b.hasAttribute('data-quiz-start')){const id=$('#practice-topic')?.value || b.dataset.topic;
   if(!quizMode(b.dataset.quizStart) || (id!=='all'&&!mapTopics.some(g=>g.id===id)))return true;
   b.closest('dialog')?.close();
   quizSession=null;
   const hash='#practice/'+b.dataset.quizStart+'/'+id;
   if(location.hash===hash)render();else location.hash=hash}
 else if(b.hasAttribute('data-quiz-choice')&&quizSession&&!quizSession.finished&&quizSession.selected===null){const s=quizSession,q=s.questions[s.index],i=Number(b.dataset.quizChoice);if(Number.isInteger(i)&&i>=0&&i<q.options.length){s.selected=i;if(q.options[i]===q.correct)s.score++;saveRound(s);stopAudio();quizPage();
   $('[data-quiz-next]')?.scrollIntoView({block:'nearest'})}}
 else if(b.hasAttribute('data-quiz-next')&&quizSession&&quizSession.selected!==null&&!quizSession.finished){const s=quizSession;if(s.index+1>=s.questions.length){s.finished=true;recordQuiz(s);write(draftKey,null)}else{s.index++;s.selected=null;saveRound(s)}stopAudio();quizPage();viewport.scrollTop=0}
 else if(b.hasAttribute('data-quiz-listen')&&quizSession){const i=quizSession.questions[quizSession.index]?.item;if(i)speak(i.cn,'quiz-'+i.id,b,null)}
 else if(b.hasAttribute('data-quiz-restart')){quizSession=null;stopAudio();quizPage();viewport.scrollTop=0}
 else if(b.hasAttribute('data-pwa-install'))installPWA();
 else if(b.hasAttribute('data-pwa-update'))checkPWAUpdate();
 return true;
}
let deferredInstall=null,pwaReg=null,pwaReady=false,pwaInstalling=false;
function standalone(){return (window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||navigator.standalone===true}
function addInstallPanel(){
 const page=$('.page',viewport);if(!page||$('#pwa-panel'))return;
 page.insertAdjacentHTML('beforeend','<section id="pwa-panel" class="pwa-panel"><div class="pwa-title">'+svg('home')+'<strong>'+T('安装 Talkami','Talkami ထည့်သွင်းရန်')+'</strong></div><p id="pwa-status"></p><div class="pwa-actions"><button type="button" data-pwa-install>'+T('添加到主屏幕','ပင်မမျက်နှာပြင်သို့ ထည့်ရန်')+'</button><button type="button" data-pwa-update>'+T('检查更新','အပ်ဒိတ် စစ်ရန်')+'</button></div><p class="pwa-help">'+T('在 Chrome 或 Safari 中打开，使用浏览器菜单添加到主屏幕。Telegram 内置浏览器可能不支持安装。离线仅支持已缓存的已开放教材，不保证设备朗读离线可用。','Chrome သို့မဟုတ် Safari တွင် ဖွင့်၍ ပင်မမျက်နှာပြင်သို့ ထည့်နိုင်ပါသည်။ သိမ်းထားသော နမူနာသင်ခန်းစာများသာ အော့ဖ်လိုင်း အသုံးပြုနိုင်ပါသည်။')+'</p></section>');updatePWAStatus()
}
function updatePWAStatus(){const status=$('#pwa-status');if(!status)return;status.textContent=standalone()?T('已在独立应用模式运行','အက်ပ်ပုံစံဖြင့် အသုံးပြုနေပါသည်'):pwaReady?T('已开放教材已准备离线使用','အော့ဖ်လိုင်း သင်ခန်းစာများ အဆင်သင့်ဖြစ်ပါပြီ'):T('首次联网打开后准备离线教材','အင်တာနက်ဖြင့် ပထမဆုံးဖွင့်ပါ');const b=$('[data-pwa-install]',viewport);if(b)b.hidden=standalone()}
async function installPWA(){if(deferredInstall){try{await deferredInstall.prompt();await deferredInstall.userChoice}catch(_){}deferredInstall=null;updatePWAStatus()}else toast(T('请在浏览器菜单中选择“添加到主屏幕”或“安装应用”。','ဘရောက်ဇာမီနူးမှ ပင်မမျက်နှာပြင်သို့ ထည့်ပါ။'))}
async function checkPWAUpdate(){if(!pwaReg){toast(T('请在支持 PWA 的浏览器中打开。','PWA ထောက်ပံ့သော ဘရောက်ဇာဖြင့် ဖွင့်ပါ။'));return}try{await pwaReg.update();toast(T('已检查更新；重新打开应用可获取新版。','အပ်ဒိတ် စစ်ဆေးပြီးပါပြီ။ အက်ပ်ကို ပြန်ဖွင့်ပါ။'))}catch(_){toast(T('暂时无法检查更新，请检查网络。','အင်တာနက် စစ်ဆေးပါ။'))}}
function initPWA(){
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;updatePWAStatus()});window.addEventListener('appinstalled',()=>{deferredInstall=null;updatePWAStatus()});
 if(!('serviceWorker' in navigator)||!(location.protocol==='https:'||location.hostname==='localhost'))return;
 navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(r=>{pwaReg=r;return navigator.serviceWorker.ready}).then(()=>{pwaReady=true;updatePWAStatus()}).catch(()=>{pwaReady=false;updatePWAStatus()});
}

// Stable scene-based colors; these colors are decorative, not difficulty labels.
// Full-height, independent directory scroller. Horizontal swipes never move the header.
function revealActiveTopicChip(){
 const chip=$('.quick-chip.active',viewport),bar=$('.quick-filters',viewport);
 if(!chip||!bar)return;const a=chip.getBoundingClientRect(),b=bar.getBoundingClientRect();
 if(a.left<b.left||a.right>b.right)bar.scrollBy({left:a.left-b.left-(b.width-a.width)/2,behavior:'smooth'});
}
function swipeDirection(dx,dy,elapsed,vertical){
 if(vertical||elapsed>2000||Math.abs(dx)<48||Math.abs(dx)<Math.abs(dy)*1.35)return 0;
 return dx<0?1:-1;
}
function bindTopicSwipe(surface){
 let start=null,suppressClick=false;
 const enabled=()=>route.tab==='phrases'&&!route.detail&&!phraseQuery.trim();
 function begin(id,x,y){suppressClick=false;start=enabled()?{id,x,y,at:Date.now(),axis:''}:null}
 function move(id,x,y){if(!start||start.id!==id)return false;const dx=x-start.x,dy=y-start.y;
  if(!start.axis&&Math.max(Math.abs(dx),Math.abs(dy))>=12){
   if(Math.abs(dx)>Math.abs(dy)*1.25)start.axis='x';
   else if(Math.abs(dy)>Math.abs(dx)*1.1)start.axis='y';
  }
  return start.axis==='x';
 }
 function finish(id,x,y,event){
  const a=start;if(!a||a.id!==id)return;start=null;
  if(!enabled())return;
  const direction=swipeDirection(x-a.x,y-a.y,Date.now()-a.at,a.axis==='y');
  if(!direction)return;
  suppressClick=true;if(event.cancelable)event.preventDefault();
  const n=quickFilters.findIndex(f=>f[0]===phraseFilter)+direction;
  if(n<0||n>=quickFilters.length)return;
  phraseFilter=quickFilters[n][0];phraseListScroll=0;renderPhraseDirectory();surface.scrollTop=0;revealActiveTopicChip();
 }
 surface.addEventListener('click',e=>{if(suppressClick){suppressClick=false;e.preventDefault();e.stopImmediatePropagation()}},true);
 if('PointerEvent' in window){
  surface.addEventListener('pointerdown',e=>{if(!e.isPrimary||!['touch','pen'].includes(e.pointerType)){start=null;suppressClick=false;return}begin(e.pointerId,e.clientX,e.clientY)});
  surface.addEventListener('pointermove',e=>{if(move(e.pointerId,e.clientX,e.clientY)){try{if(!surface.hasPointerCapture(e.pointerId))surface.setPointerCapture(e.pointerId)}catch(_){}if(e.cancelable)e.preventDefault()}},{passive:false});
  surface.addEventListener('pointerup',e=>finish(e.pointerId,e.clientX,e.clientY,e));
  surface.addEventListener('pointercancel',()=>{start=null});
 }else{
  surface.addEventListener('touchstart',e=>{if(e.touches.length!==1){start=null;return}const t=e.touches[0];begin(t.identifier,t.clientX,t.clientY)},{passive:true});
  surface.addEventListener('touchmove',e=>{if(e.touches.length!==1){start=null;return}const t=e.touches[0];if(move(t.identifier,t.clientX,t.clientY)&&e.cancelable)e.preventDefault()},{passive:false});
  surface.addEventListener('touchend',e=>{const t=e.changedTouches[0];if(t)finish(t.identifier,t.clientX,t.clientY,e)},{passive:false});
  surface.addEventListener('touchcancel',()=>{start=null},{passive:true});
 }
}

// Hold a short-sentence card for 520 ms, then release to copy Chinese only.
// Keep the browser's clipboard operation in the release event, not a timer.
const PHRASE_HOLD_MS=520;
let phraseHold=null,phraseHoldTimer=0,phraseBlockedClick=null;
function cancelPhraseHold(){
 clearTimeout(phraseHoldTimer);phraseHoldTimer=0;
 if(phraseHold)phraseHold.card.classList.remove('copy-ready');
 phraseHold=null;
}
function phraseHoldMoved(dx,dy){return Math.hypot(dx,dy)>10}
function copyFallback(text){
 const input=document.createElement('textarea');input.value=text;input.setAttribute('readonly','');
 input.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px';
 document.body.append(input);const prior=document.activeElement;input.focus({preventScroll:true});input.select();input.setSelectionRange(0,text.length);
 let ok=false;try{ok=!!document.execCommand('copy')}catch(_){}input.remove();try{prior?.focus({preventScroll:true})}catch(_){}return ok;
}
function manualCopy(text){
 const existing=$('#phrase-copy-dialog');if(existing)existing.remove();
 const dlg=document.createElement('dialog');dlg.id='phrase-copy-dialog';dlg.className='phrase-copy-dialog';
 dlg.innerHTML='<form method="dialog"><h2>'+T('复制中文','တရုတ်စာ ကူးယူရန်')+'</h2><textarea readonly aria-label="'+T('中文原句','တရုတ်ဝါကျ')+'"></textarea><p>'+T('请选中文字并复制。','စာသားကို ရွေး၍ ကူးယူပါ။')+'</p><button>'+T('关闭','ပိတ်ရန်')+'</button></form>';
 dlg.querySelector('textarea').value=text;document.body.append(dlg);
 dlg.addEventListener('close',()=>dlg.remove(),{once:true});
 if(typeof dlg.showModal==='function'){dlg.showModal();dlg.querySelector('textarea').select()}else{dlg.remove();window.prompt(T('请复制中文','တရုတ်စာ ကူးယူရန်'),text)}
}
async function copyPhraseText(text){
 let ok=false;
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);ok=true}}catch(_){}
 if(!ok)ok=copyFallback(text);
 if(ok)toast(T('已复制中文','တရုတ်စာ ကူးယူပြီးပါပြီ'));else manualCopy(text);
}
function bindPhraseCardPress(){
 function begin(target,id,x,y){
  cancelPhraseHold();phraseBlockedClick=null;
  const card=target.closest('article[data-phrase-card]');
  if(!card||target.closest('button,input,select,a,textarea'))return;
  const item=byId.get(card.dataset.item);if(!item?.cn)return;
  phraseHold={card,item,id,x,y,at:Date.now()};
  phraseHoldTimer=setTimeout(()=>{if(phraseHold?.card===card)card.classList.add('copy-ready')},PHRASE_HOLD_MS);
 }
 function move(id,x,y){const a=phraseHold;if(a&&a.id===id&&phraseHoldMoved(x-a.x,y-a.y))cancelPhraseHold()}
 function finish(id,x,y,e){const a=phraseHold;if(!a||a.id!==id)return;cancelPhraseHold();
  if(!a.card.isConnected||phraseHoldMoved(x-a.x,y-a.y)||Date.now()-a.at<PHRASE_HOLD_MS)return;
  phraseBlockedClick={id:a.item.id,until:Date.now()+900};if(e.cancelable)e.preventDefault();void copyPhraseText(a.item.cn);
 }
 viewport.addEventListener('click',e=>{
  const blocked=phraseBlockedClick,card=e.target.closest('article[data-phrase-card]');
  if(blocked&&Date.now()<=blocked.until&&card?.dataset.item===blocked.id){phraseBlockedClick=null;e.preventDefault();e.stopImmediatePropagation()}
 },true);
 viewport.addEventListener('contextmenu',e=>{const card=e.target.closest('article[data-phrase-card]');if(card&&phraseHold?.card===card)e.preventDefault()});
 if('PointerEvent' in window){
  viewport.addEventListener('pointerdown',e=>{if(e.isPrimary&&e.button===0)begin(e.target,e.pointerId,e.clientX,e.clientY);else cancelPhraseHold()});
  window.addEventListener('pointermove',e=>move(e.pointerId,e.clientX,e.clientY),{passive:true});
  window.addEventListener('pointerup',e=>finish(e.pointerId,e.clientX,e.clientY,e),{passive:false});
  window.addEventListener('pointercancel',cancelPhraseHold,{passive:true});
 }else{
  viewport.addEventListener('touchstart',e=>{if(e.touches.length!==1){cancelPhraseHold();return}const t=e.touches[0];begin(e.target,t.identifier,t.clientX,t.clientY)},{passive:true});
  window.addEventListener('touchmove',e=>{if(e.touches.length!==1){cancelPhraseHold();return}const t=e.touches[0];move(t.identifier,t.clientX,t.clientY)},{passive:true});
  window.addEventListener('touchend',e=>{const t=e.changedTouches[0];if(t)finish(t.identifier,t.clientX,t.clientY,e)},{passive:false});
  window.addEventListener('touchcancel',cancelPhraseHold,{passive:true});
 }
 viewport.addEventListener('scroll',cancelPhraseHold,{passive:true});
 window.addEventListener('blur',cancelPhraseHold);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelPhraseHold()});
}
function initViewportHeight(){const sync=()=>{const h=Math.min(window.innerHeight||Infinity,window.visualViewport?.height||Infinity);if(Number.isFinite(h)&&h>100)document.documentElement.style.setProperty('--app-height',Math.floor(h)+'px')};sync();window.addEventListener('resize',sync,{passive:true});window.visualViewport?.addEventListener('resize',sync,{passive:true})}


