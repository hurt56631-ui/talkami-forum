/* Scene bank map, integrated with existing phrase access policy. */
function installScenePractice(){
 const oldPage=quizPage,oldChallenge=openChallenge;
 const KEY='talkami:scene-practice:v2',DAY=86400000;
 const pathOffsets=[0,-48,-70,-48,0,48,70,48];
 const state=load(KEY,{mastered:{},sessions:{},counts:{},last:null});
 state.mastered=state.mastered||{};state.sessions=state.sessions||{};state.counts=state.counts||{};
 const save=()=>write(KEY,state), esc=escapeHTML;
 const AUDIO_KEY='talkami:scene-practice:auto-read';
 let autoRead=load(AUDIO_KEY,false)===true;
 const toggleAudio=()=>'<button type="button" class="scene-pinyin-toggle" data-scene-auto aria-pressed="'+autoRead+'">'+T('自动朗读','အလိုအလျောက်ဖတ်')+' · '+T(autoRead?'开':'关',autoRead?'ဖွင့်':'ပိတ်')+'</button>';
 const icon='<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3zM16 9a5 5 0 0 1 0 6M19 6a9 9 0 0 1 0 12"/></svg>';
 const audioButton=(key,label)=>'<button type="button" class="scene-sound" data-scene-read="'+key+'" aria-label="'+esc(label)+'">'+icon+'</button>';
 const isListening=q=>q.type==='listen_to_zh'||q.type==='listen_to_my';
 const chinese=text=>typeof text==='string'&&/\p{Script=Han}/u.test(text)&&!/\p{Script=Myanmar}/u.test(text);
 const promptText=q=>isListening(q)?q.ttsText:q.type==='zh_to_my'?q.question:
  q.type==='dialogue_choice'&&q.questionType==='scene_my'?'':q.type==='dialogue_choice'||q.type==='fill_choice'?
  (q.ttsText||q.questionZh||q.question||'').split('\n').filter(chinese).join('。').replace(/_+/g,'，'):'';
 function play(text,key,button){
  if(!text)return;
  cancelVoice();
  if(button?.getAttribute&&!button.dataset.sceneLabel)button.dataset.sceneLabel=button.getAttribute('aria-label')||button.textContent;
  speak(text,'scene-'+key,button,null);
 }
 function autoPrompt(q){
  if(autoRead&&promptText(q))play(promptText(q),q.id,viewport.querySelector('[data-scene-listen],[data-scene-read="prompt"]'));
 }
 const PY_KEY='talkami:scene-practice:pinyin';
 let showPinyin=load(PY_KEY,true)!==false;
 const pyText=(q,t,visible=true)=>{const py=q.pinyin&&Object.prototype.hasOwnProperty.call(q.pinyin,t)?q.pinyin[t]:'';return showPinyin&&visible&&typeof py==='string'&&py?'<span class="scene-pinyin" lang="zh-Latn">'+esc(py)+'</span>':''};
 const pyToggle=()=>'<button type="button" class="scene-pinyin-toggle" data-scene-pinyin aria-pressed="'+showPinyin+'">'+T('拼音','ပင်ယင်')+' · '+T(showPinyin?'开':'关',showPinyin?'ဖွင့်':'ပိတ်')+'</button>';
 
 const topicsFor=u=>typeof phraseGroups!=='undefined'?phraseGroups.filter(g=>g.chapterId===u.id):u.topics;
 const units=()=>mapUnits.flatMap(topicsFor);
 const group=id=>units().find(g=>g.topicId===id);
 // All 97 banks are static assets. This is intentionally a UI lock, not server authorization.
 // The existing free range remains the single entry gate, including direct hash navigation.
 const allowed=id=>/^(0[1-9]|1[0-4])\.\d{2}$/.test(id)&&!!group(id)&&isFreePhraseTopic(group(id));
 const key=(id,n)=>id+':'+n;
 const unitKey=(id,review=false)=>id+':mixed'+(review?':review':'');
 const MAP_KEY='talkami:scene-practice:map-position';
 const hues=[155,215,24,278,178,344,43,237,105,8,195,310,72,259];
 const themeIcons=['💬','👤','🤝','🏠','🛍️','🍜','🚌','👥','📱','🩺','📋','📚','💼','🧰'];
 const themeIcon=u=>themeIcons[mapUnits.indexOf(u)%themeIcons.length];
 const themeStyle=u=>'--scene-hue:'+hues[mapUnits.indexOf(u)%hues.length];
 let mapPosition=load(MAP_KEY,null),mapFrame=0,restoring=false,renderVersion=0;
 const mapSections=()=>Array.from(viewport.querySelectorAll?.('[data-scene-section]')||[]);
 const mapTop=()=>viewport.getBoundingClientRect().top+8;
 function setTheme(id){
  if(activeUnit?.id!==id)selectUnit(id);
  for(const section of mapSections()){
   section.classList.toggle('in-view',section.dataset.sceneSection===id);
  }
 }
 function saveMapPosition(){
  if(route.tab!=='practice'||route.detail||restoring)return;
  const sections=mapSections();if(!sections.length)return;
  const top=mapTop();
  const section=sections.filter(el=>el.getBoundingClientRect().top<=top+2).pop()||sections[0];
  const id=section.dataset.sceneSection,offset=top-section.getBoundingClientRect().top;
  setTheme(id);
  if(mapPosition?.theme!==id||Math.abs((mapPosition?.offset||0)-offset)>2){
   mapPosition={theme:id,offset};write(MAP_KEY,mapPosition);
  }
 }
 function scrollToTheme(id,offset=0){
  setTheme(id);
  const section=mapSections().find(el=>el.dataset.sceneSection===id);
  if(!section)return;
  viewport.scrollTop+=section.getBoundingClientRect().top-mapTop()+offset;
  mapPosition={theme:id,offset};write(MAP_KEY,mapPosition);
 }
 viewport.addEventListener('scroll',()=>{
  if(restoring||route.tab!=='practice'||route.detail||mapFrame)return;
  mapFrame=requestAnimationFrame(()=>{mapFrame=0;saveMapPosition()});
 },{passive:true});
 const normalize=s=>String(s||'').normalize('NFKC').replace(/[\p{P}\p{Z}\s]/gu,'');
 const mastered=q=>{const m=state.mastered[q.id];return !!m&&m.answer===normalize(q.answer)&&Date.now()-m.at<30*DAY};
 let recognition=null,requestEpoch=0,current=null,speechWorker=null,speechIdle=0;
 function releaseSpeech(){clearTimeout(speechIdle);speechWorker?.terminate();speechWorker=null}
 function cancelVoice(){if(recognition){const r=recognition;recognition=null;try{r.abort()}catch{}releaseSpeech()}}
 window.addEventListener('message',e=>{if(e.origin===location.origin&&e.source===window.parent&&e.data?.source==='talkami-portal'&&e.data.action==='pause'){cancelVoice();releaseSpeech()}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelVoice();releaseSpeech()}});
 const stop=()=>{cancelVoice();stopAudio()};
 window.addEventListener('hashchange',()=>{cancelVoice();releaseSpeech();if(!location.hash.startsWith('#practice/scene/')){requestEpoch++;current=null}},true);
 window.addEventListener('pagehide',()=>{if(current)stop()});
 const routeTo=(id,review=false)=>{
  if(!allowed(id))return;
  if(route.tab==='practice'&&!route.detail)saveMapPosition();
  selectUnit(group(id).chapterId||id.slice(0,2));
  const h='#practice/scene/'+id+(review?'/review':'');
  if(location.hash===h)quizPage();else location.hash=h;
 };
 function summary(id){
  const aggregate=state.counts[unitKey(id)];
  const rows=aggregate?[aggregate]:[1,2,3,4,5].map(n=>state.counts[key(id,n)]).filter(Boolean);
  const total=rows.reduce((n,c)=>n+c.total,0);
  const due=rows.some(c=>c.nextDue&&Date.now()>=c.nextDue);
  const done=rows.reduce((n,c)=>n+(!c.nextDue||Date.now()<c.nextDue?c.done:0),0);
  return {total,done,due,complete:(!!aggregate||rows.length===5)&&total>0&&done===total&&!due};
 }
 function showMap(){
  const initial=mapUnits.find(u=>u.id===mapPosition?.theme)||activeUnit||mapUnits[0];
  const sections=mapUnits.map(unit=>{
  const topics=topicsFor(unit),available=topics.filter(g=>allowed(g.topicId));
  const completed=available.filter(g=>summary(g.topicId).complete).length;
  const last=state.last,focus=available.find(g=>g.topicId===last?.id&&!summary(g.topicId).complete)||available.find(g=>!summary(g.topicId).complete);
  const nodes=topics.map((g,i)=>{
   const id=g.topicId,open=allowed(id),info=summary(id),here=focus?.topicId===id;
   const status=!open?'locked':info.complete?'mastered':info.due?'review':here?'current':'available';
   const resume=last?.id===id||!!state.sessions[unitKey(id)];
   const label=!open?T('暂未开放','မဖွင့်ရသေးပါ'):info.complete?T('已掌握 · 可复习','သိပြီးသား · ပြန်လေ့ကျင့်ရန်'):info.due?T('待复习','ပြန်လေ့ကျင့်ရန်'):info.total?info.done+' / '+info.total:T('开始学习','စလေ့လာရန်');
   const icon=!open?' <span class="scene-lock" aria-hidden="true"></span>':info.complete?'✓':'<span class="scene-play" aria-hidden="true"></span>';
   return '<li class="scene-step '+status+'" style="--offset:'+pathOffsets[i%pathOffsets.length]+'px"><button type="button" class="scene-node '+status+'" data-scene-unit="'+esc(id)+'" '+(open?'':'disabled')+' '+(here?'aria-current="step"':'')+' aria-label="'+esc(mapName(g)+' · '+label)+'">'+
    (here?'<span class="scene-callout">'+(resume?T('继续学习','ဆက်လေ့လာရန်'):T('开始学习','စလေ့လာရန်'))+'</span>':'')+
    '<span class="scene-disc">'+icon+'</span><strong>'+esc(mapName(g))+'</strong><small>'+esc(label)+'</small></button></li>';
  }).join('');
  return '<section class="scene-theme'+(available.length?' playable':'')+'" data-scene-section="'+unit.id+'" style="'+themeStyle(unit)+'"><h2 class="scene-divider">'+esc(titleFor(unit))+'</h2><div class="scene-banner"><span class="scene-theme-icon" aria-hidden="true">'+themeIcon(unit)+'</span><div class="scene-theme-title"><strong>'+esc(titleFor(unit))+'</strong><small>'+T(topics.length+' 个单元 · '+available.length+' 个免费', 'သင်ခန်းစာ '+topics.length+' ခု · အခမဲ့ '+available.length+' ခု')+'</small></div><div class="scene-theme-progress"><span>'+completed+' / '+topics.length+'</span><div class="scene-meter"><i style="width:'+Math.round(completed/Math.max(1,topics.length)*100)+'%"></i></div></div></div><ol class="scene-route" aria-label="'+esc(titleFor(unit))+'">'+nodes+'</ol></section>';
  }).join('');
  restoring=true;
  const version=++renderVersion;
  viewport.innerHTML='<section class="scene-map">'+sections+'</section>';
  setTheme(initial.id);
  const restore=()=>{if(version!==renderVersion)return;if(route.tab==='practice'&&!route.detail){
    const offset=mapPosition?.theme===initial.id?mapPosition.offset||0:0;scrollToTheme(initial.id,offset);
   }restoring=false};
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(restore);else restore();
 }
 // Interleave the five source pools; the pupil sees one continuous unit.
 function mixedQuestions(bank){
  if(bank.schemaVersion>=3)return bank.questions;
  const pools=bank.stages.slice().sort((a,b)=>a.stage-b.stage).map(s=>s.questions);
  const output=[];for(let i=0;i<Math.max(...pools.map(p=>p.length));i++)for(const p of pools)if(p[i])output.push(p[i]);
  return output;
 }
 function valid(data,id){
  if(!data||data.unitId!==id||![2,3,4].includes(data.schemaVersion))throw Error('invalid bank');
  if(data.schemaVersion===2&&(!Array.isArray(data.stages)||data.stages.length!==5||data.stages.some(s=>!s.questions?.length)))throw Error('invalid legacy bank');
  const questions=mixedQuestions(data);
  if(!Array.isArray(questions)||!questions.length)throw Error('empty bank');
  const ids=new Set();
  for(const q of questions){
   if(!q.id||ids.has(q.id)||q.unitId!==id||typeof q.answer!=='string'||!q.answer||!['my_to_zh','zh_to_my','listen_to_zh','listen_to_my','fill_choice','dialogue_choice','speaking','word_order','match'].includes(q.type))throw Error('invalid question');
   ids.add(q.id);
   if(q.type==='speaking'){if(!Array.isArray(q.acceptedAnswers))throw Error('invalid speaking')}
   else if(q.type==='word_order'){
    if(!Array.isArray(q.tokens)||q.tokens.length<(data.schemaVersion>=3?2:3)||q.tokens.some(t=>typeof t!=='string'||!t)||Array.from(normalize(q.tokens.join(''))).sort().join('')!==Array.from(normalize(q.answer)).sort().join('')||!Array.isArray(q.acceptedAnswers))throw Error('invalid order');
   }else if(q.type==='match'){
    if(!Array.isArray(q.pairs)||q.pairs.length<(data.schemaVersion===4?2:3)||q.pairs.length>5||q.pairs.some(p=>typeof p.zh!=='string'||!p.zh||typeof p.my!=='string'||!p.my)||new Set(q.pairs.map(p=>p.zh)).size!==q.pairs.length||new Set(q.pairs.map(p=>p.my)).size!==q.pairs.length)throw Error('invalid pairs');
   }else if(!Array.isArray(q.options)||!q.options.includes(q.answer)||new Set(q.options).size!==q.options.length)throw Error('invalid options');
   if(isListening(q)&&!chinese(q.ttsText))throw Error('missing audio');
  }
  return data;
 }
 async function getBank(id){
  if(!allowed(id))throw Error('locked');
  const url='./learning/practice/'+id.slice(0,2)+'/'+id+'.json';
  const res=await fetch(url,{cache:'no-cache'});if(!res.ok)throw Error('bank unavailable');
  return valid(await res.json(),id);
 }
 function counts(id,bank){
  const questions=mixedQuestions(bank),done=questions.filter(mastered);
  state.counts[unitKey(id)]={total:questions.length,done:done.length,nextDue:done.length?Math.min(...done.map(q=>state.mastered[q.id].at+30*DAY)):0};
  save();
 }
 async function start(){
  stop();current=null;const epoch=++requestEpoch;
  const [,mode,id,segment,legacyReview]=location.hash.slice(1).split('/');
  const review=segment==='review'||legacyReview==='review';
  if(mode!=='scene'||!allowed(id)){navigate('practice');return}
  selectUnit(group(id).chapterId||id.slice(0,2));
  const header=readerHeader(mapName(group(id)),false);
  viewport.innerHTML=header+'<div class="scene-screen" role="status">'+T('正在加载题库…','မေးခွန်းများ ရယူနေပါတယ်…')+'</div>';
  try{
   const bank=await getBank(id);if(epoch!==requestEpoch||route.tab!=='practice'||route.detail!=='scene')return;
   counts(id,bank);const questions=mixedQuestions(bank),k=unitKey(id,review);
   const prev=state.sessions[k];
   // Old stage answers remain mastered by question ID; unfinished, wrong and
   // skipped questions stay eligible in the new mixed session.
   const eligible=questions.filter(q=>review||!mastered(q));
   let queue=eligible.map(q=>q.id);
   if(prev&&Array.isArray(prev.queue)){
    const available=new Set(queue);
    const remain=prev.queue.filter(x=>available.has(x)),fresh=queue.filter(x=>!prev.queue.includes(x)&&!prev.seen?.includes(x));
    // Keep the next unanswered ID, but insert newly added formats between existing items.
    queue=[];for(let i=0;i<Math.max(remain.length,fresh.length);i++){if(i<remain.length)queue.push(remain[i]);if(i<fresh.length)queue.push(fresh[i])}
   }
   const byId=new Map(questions.map(q=>[q.id,q]));
   current={id,k,review,bank,questions,header,byId,queue,index:0,seen:prev?.seen||[],correct:prev?.correct||0,wrong:prev?.wrong||0,skipped:prev?.skipped||0,result:null};
   state.last={id,review};persist();draw();
  }catch(e){if(epoch===requestEpoch&&route.tab==='practice')viewport.innerHTML=header+'<div class="scene-screen"><p>'+T('题库暂时无法加载，请重试。','မေးခွန်းများ ဖွင့်မရပါ။ ထပ်စမ်းကြည့်ပါ။')+'</p><button class="quiz-primary" data-scene-retry>'+T('重试','ထပ်စမ်းရန်')+'</button></div>'}
 }
 function persist(){
  if(!current)return;const s=current;
  state.sessions[s.k]={queue:s.queue.slice(s.index),seen:s.seen,correct:s.correct,wrong:s.wrong,skipped:s.skipped};
  save();
 }
 function orderUI(s,q,answered){
  if(!s.order||s.order.id!==q.id)s.order={id:q.id,bank:shuffle(q.tokens.map((text,id)=>({text,id}))),used:[]};
  const o=s.order,complete=o.used.length===q.tokens.length;
  const selected=o.used.map(id=>o.bank.find(t=>t.id===id));
  return '<div class="scene-order"><div class="scene-order-answer" aria-label="'+T('已选择的词语','ရွေးထားတဲ့ စကားလုံးများ')+'">'+
    (selected.length?selected.map(t=>'<button type="button" class="scene-tile selected" data-scene-order-remove="'+t.id+'" '+(answered?'disabled':'')+'>'+esc(t.text)+pyText(q,t.text)+'</button>').join(''):'<span class="scene-order-placeholder">'+T('点击下方词块组句','အောက်က စကားလုံးတွေကို ရွေးပါ။')+'</span>')+
    '</div><div class="scene-order-bank">'+o.bank.map(t=>'<span class="scene-word-item"><button type="button" class="scene-tile '+(o.used.includes(t.id)?'used':'')+'" data-scene-order-add="'+t.id+'" '+(answered||o.used.includes(t.id)?'disabled':'')+'>'+esc(t.text)+pyText(q,t.text)+'</button>'+(answered||o.used.includes(t.id)?'':audioButton('word:'+t.id,T('朗读 ','အသံဖွင့်ရန် ')+t.text))+'</span>').join('')+'</div>'+
    (answered?'':'<button class="quiz-primary" data-scene-order-submit '+(complete?'':'disabled')+'>'+T('检查答案','အဖြေစစ်ရန်')+'</button>')+'</div>';
 }
 function matchUI(s,q,answered){
  if(!s.match||s.match.id!==q.id)s.match={id:q.id,left:shuffle(q.pairs.map((_,i)=>i)),right:shuffle(q.pairs.map((_,i)=>i)),selected:null,matched:[],hadError:false,wrong:null};
  const m=s.match;
  const col=(side,lang,field)=>'<div class="scene-match-column">'+m[side].map(i=>{
   const done=m.matched.includes(i),selected=m.selected?.side===side&&m.selected.i===i,bad=m.wrong?.[side]===i;
   return '<div class="scene-match-item"><button type="button" lang="'+lang+'" class="scene-match-tile'+(done?' matched':'')+(selected?' active':'')+(bad?' mistake':'')+'" data-scene-match-side="'+side+'" data-scene-match-index="'+i+'" '+(done||answered?'disabled':'')+'>'+esc(q.pairs[i][field])+(field==='zh'?pyText(q,q.pairs[i].zh):'')+'</button>'+(field==='zh'?audioButton('pair:'+i,T('朗读 ','အသံဖွင့်ရန် ')+q.pairs[i].zh):'')+'</div>';
  }).join('')+'</div>';
  return '<div class="scene-match"><div class="scene-match-progress" role="status">'+m.matched.length+' / '+q.pairs.length+' · '+(m.wrong?T('再试一次','ထပ်စမ်းကြည့်ပါ။'):T('选择相同意思的两项','အဓိပ္ပာယ်တူတာ နှစ်ခုရွေးပါ။'))+'</div><div class="scene-match-grid">'+col('left','zh-CN','zh')+col('right','my','my')+'</div></div>';
 }
 function matchPick(side,i){
  const s=current,q=s?.byId.get(s.queue[s.index]),m=s?.match;
  if(!q||q.type!=='match'||s.result||!m||!['left','right'].includes(side)||!Number.isInteger(i)||i<0||i>=q.pairs.length||m.matched.includes(i))return;
  m.wrong=null;
  if(!m.selected||m.selected.side===side){m.selected=m.selected?.side===side&&m.selected.i===i?null:{side,i};draw();return}
  const other=m.selected;m.selected=null;
  if(other.i===i){m.matched.push(i);if(m.matched.length===q.pairs.length){answer(q.answer,!m.hadError);return}}
  else{m.hadError=true;m.wrong={[other.side]:other.i,[side]:i}}
  draw();
 }
 function draw(){
  const s=current;if(!s)return;
  const q=s.byId.get(s.queue[s.index]);
  if(!q){
   delete state.sessions[s.k];state.last=null;counts(s.id,s.bank);save();
   const c=summary(s.id);
   viewport.innerHTML=s.header+'<div class="scene-screen scene-result"><h2>'+T('本轮练习完成','ဒီအကြိမ် လေ့ကျင့်ပြီးပါပြီ')+'</h2><strong>'+c.done+' / '+c.total+'</strong><p>'+T('已掌握','သိပြီးသား')+'</p><p>'+T('本轮答对','အဖြေမှန်')+' '+s.correct+' · '+T('答错','အဖြေမှား')+' '+s.wrong+' · '+T('跳过','ကျော်သွား')+' '+s.skipped+'</p>'+
   (c.done<c.total?'<button class="quiz-primary" data-scene-unit="'+s.id+'">'+T('继续未掌握题','မသိသေးတာ ဆက်လေ့ကျင့်ရန်')+'</button>':'')+
   '<button class="quiz-secondary" data-scene-unit="'+s.id+'" data-scene-review="1">'+T('全部复习','အားလုံး ပြန်လေ့ကျင့်ရန်')+'</button><button class="quiz-secondary" data-back>'+T('返回地图','မြေပုံသို့ ပြန်ရန်')+'</button></div>';return;
  }
  const answered=s.result!==null,listen=isListening(q),speech=q.type==='speaking',ordering=q.type==='word_order',matching=q.type==='match';
  if(!s.options||s.options.id!==q.id)s.options={id:q.id,values:shuffle(q.options||[])};
  const total=s.questions.length,done=total-s.queue.length+s.index;
  const fresh=s.readIndex!==s.index;s.readIndex=s.index;
  const line=matching?'':listen?'<button class="scene-audio" data-scene-listen aria-label="'+T('播放中文','အသံဖွင့်ရန်')+'">'+icon+'</button>': '<div class="scene-prompt" lang="'+(chinese(q.question)?'zh-CN':'my')+'">'+esc(q.question||'')+pyText(q,q.question)+(promptText(q)?audioButton('prompt',T('朗读题目','မေးခွန်းကို ဖတ်ရန်')):'')+'</div>';
  viewport.innerHTML=s.header+'<div class="scene-screen"><div class="scene-progress"><span>'+T('单元进度','တိုးတက်မှု')+' '+Math.max(0,done)+' / '+total+'</span><span>'+T('答对','မှန်')+' '+s.correct+'</span>'+'<div class="scene-prefs">'+pyToggle()+toggleAudio()+'</div>'+'</div><div class="quiz-track"><i style="width:'+Math.min(100,done/total*100)+'%"></i></div><section class="scene-question"><small>'+esc(q.prompt||T('选择正确答案','အဖြေမှန်ကို ရွေးပါ။'))+'</small>'+line+'</section>'+
   (ordering?orderUI(s,q,answered):matching?matchUI(s,q,answered):speech?(answered?'':voicePanel()):
   '<div class="quiz-options">'+s.options.values.map((v,i)=>'<div class="scene-choice-row"><button type="button" class="quiz-option '+(answered?(v===q.answer?'correct':s.result.value===v?'wrong':''):'')+'" data-scene-choice="'+i+'" '+(answered?'disabled':'')+'><span>'+String.fromCharCode(65+i)+'</span><strong>'+esc(v)+pyText(q,v,!listen||answered)+'</strong></button>'+(listen||!chinese(v)?'':audioButton('choice:'+i,T('朗读选项 ','အသံဖွင့်ရန် ')+String.fromCharCode(65+i)))+'</div>').join('')+'</div>')+
   (answered?'<div class="scene-feedback '+(s.result.ok?'ok':'bad')+'" role="status"><strong>'+T(s.result.ok?'回答正确':matching?'配对完成，下轮再练':'正确答案',s.result.ok?'အဖြေမှန်ပါတယ်':matching?'တွဲပြီးပါပြီ။ နောက်တစ်ကြိမ် ထပ်လေ့ကျင့်ပါ။':'အဖြေမှန်')+'</strong>'+(matching?'<div class="scene-pair-solution">'+q.pairs.map(p=>'<div>'+esc(p.zh)+pyText(q,p.zh)+' — '+esc(p.my)+'</div>').join('')+'</div>':'<div>'+esc(q.answer)+pyText(q,q.answer)+'</div><p>'+esc(q.explanation||'')+'</p>')+'</div><button class="quiz-primary" data-scene-next>'+T('继续','ဆက်ရန်')+'</button>':
   ((speech||listen)?'<button class="'+(speech?'scene-skip':'quiz-secondary')+'" data-scene-skip>'+T('跳过','ကျော်မယ်')+'</button>':'') )+'</div>';
  if(fresh&&!answered)autoPrompt(q);
 }
 function answer(value,ok){
  const s=current,q=s?.byId.get(s.queue[s.index]);if(!q||s.result)return;
  stop();s.result={ok,value};if(ok){state.mastered[q.id]={at:Date.now(),answer:normalize(q.answer)};s.correct++}else{delete state.mastered[q.id];s.wrong++}
  s.seen.push(q.id);counts(s.id,s.bank);
  // Persist the next unanswered position immediately, even if closing during feedback.
  state.sessions[s.k]={queue:s.queue.slice(s.index+1),seen:s.seen,correct:s.correct,wrong:s.wrong,skipped:s.skipped};save();draw();
 }
 function next(skip=false){
  const s=current;if(!s)return;stop();if(skip){s.skipped++;s.seen.push(s.queue[s.index])}
  s.index++;s.result=null;s.options=null;s.order=null;s.match=null;persist();draw();viewport.scrollTop=0;
 }
 function voicePanel(){
  return '<section class="scene-voice"><button type="button" data-scene-mic class="scene-mic">'+
   '<span class="scene-mic-disc"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="11" y="3" width="10" height="17" rx="5"/><path d="M6 14a10 10 0 0 0 20 0M16 24v5m-5 0h10"/></svg></span>'+
   '<span id="scene-mic-label">'+T('点击说中文','နှိပ်ပြီး တရုတ်လိုပြောပါ')+'</span></button>'+
   '<p id="scene-voice-note" role="status">'+T('TinyASR 本地识别，首次需要下载中文语言包。','TinyASR နဲ့ စက်ထဲမှာ အသံစစ်ပေးမယ်။ ပထမဆုံး တရုတ်ဘာသာဖိုင် ဒေါင်းရပါမယ်။')+'</p></section>';
 }
 function mic(){
  const s=current,q=s?.byId.get(s.queue[s.index]);
  if(q?.type!=='speaking'||s.result)return;
  const btn=viewport.querySelector('[data-scene-mic]'),label=viewport.querySelector('#scene-mic-label'),note=viewport.querySelector('#scene-voice-note');
  const status=(mode,title,message)=>{
   btn.dataset.state=mode;label.textContent=title;note.textContent=message;
  };
  const retry=msg=>status('retry',T('再说一次','ထပ်ပြောပါ'),msg);
  if(recognition?.finish){recognition.finish();return}
  if(recognition){cancelVoice();retry(T('录音已取消。','အသံဖမ်းတာ ရပ်လိုက်ပါပြီ။'));return}
  if(!window.isSecureContext||!window.MediaRecorder||!navigator.mediaDevices?.getUserMedia||!window.WebAssembly||!window.DecompressionStream){
   retry(T('本地语音识别需要 HTTPS 和支持录音的新版浏览器，可以跳过本题。','HTTPS နဲ့ အသံဖမ်းလို့ရတဲ့ ဘရောက်ဇာအသစ် လိုပါတယ်။ ဒီမေးခွန်းကို ကျော်လို့ရပါတယ်။'));return;
  }
  stopAudio();clearTimeout(speechIdle);
  let recorder,stream,timeout=0;
  const release=()=>{clearTimeout(timeout);stream?.getTracks().forEach(t=>t.stop());stream=null};
  const r={abort(){if(recorder?.state==='recording'){recorder.onstop=null;recorder.stop()}release()}};
  recognition=r;
  const active=()=>recognition===r&&current===s&&s.byId.get(s.queue[s.index])===q;
  const fail=msg=>{if(active()){cancelVoice();retry(msg)}};
  const idle=()=>{speechIdle=setTimeout(releaseSpeech,45000)};
  async function record(){
   if(!active())return;
   try{
    status('starting',T('正在连接麦克风','မိုက် ဖွင့်နေပါတယ်'),T('首次使用请允许访问麦克风。','မိုက် သုံးခွင့်ပေးပါ။'));
    const media=await navigator.mediaDevices.getUserMedia({audio:true});
    if(!active()){media.getTracks().forEach(t=>t.stop());return}
    stream=media;recorder=new MediaRecorder(stream);const chunks=[];
    recorder.ondataavailable=e=>chunks.push(e.data);
    recorder.onerror=()=>fail(T('录音失败，请重试。','အသံဖမ်းမရပါ။ ထပ်စမ်းပါ။'));
    recorder.onstop=async()=>{
     release();if(!active())return;
     status('processing',T('正在识别…','စစ်နေပါတယ်…'),T('点击可取消','နှိပ်ပြီး ရပ်မယ်'));
     try{
      const ctx=new OfflineAudioContext(1,1,16000);
      const audio=await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
      if(!active())return;
      const pcm=audio.getChannelData(0).slice();
      speechWorker.postMessage({file:'zh',lang:'zh-Hans',pcm},[pcm.buffer]);
     }catch{fail(T('录音无法识别，请重试。','အသံကို မစစ်နိုင်ပါ။ ထပ်စမ်းပါ။'))}
    };
    // A second tap while listening submits the recording rather than discarding it.
    r.finish=()=>{if(recorder.state==='recording'){r.finish=null;recorder.stop()}};
    recorder.start();timeout=setTimeout(()=>r.finish?.(),15000);
    status('listening',T('正在听，请说中文','နားထောင်နေပါတယ်'),T('说完点击停止并识别。','ပြောပြီးရင် နှိပ်ပြီး စစ်ပါ။'));
   }catch{fail(T('无法启动麦克风，请检查权限。','မိုက် သုံးခွင့်ကို စစ်ပါ။'))}
  }
  try{
   speechWorker||=new Worker('/tiny-asr.worker.js',{type:'module'});
   speechWorker.onerror=()=>fail(T('语音引擎启动失败，请重试。','အသံစနစ် ဖွင့်မရပါ။ ထပ်စမ်းပါ။'));
   speechWorker.onmessage=({data})=>{
    if(!active())return;
    if(data.error){fail(T('语言包加载或识别失败，请重试。','ဘာသာစကားဖိုင် သို့မဟုတ် အသံစစ်တာ မအောင်မြင်ပါ။ ထပ်စမ်းပါ။'));return}
    if(data.progress){status('starting',T('下载语言包','ဘာသာစကားဖိုင် ဒေါင်းရန်'),data.progress);return}
    if(data.ready){void record();return}
    if(typeof data.text==='string'){
     release();recognition=null;idle();
     const expected=[q.answer,...(q.acceptedAnswers||[])].map(normalize);
     if(data.text&&expected.includes(normalize(data.text)))answer(data.text,true);
     else retry(T('听到的是「','ကြားလိုက်တာက «')+(data.text||'…')+T('」，请再试一次。','» ပါ။ ထပ်စမ်းပါ။'));
    }
   };
   status('starting',T('正在加载中文语言包…','တရုတ်ဘာသာဖိုင် ဖွင့်နေတယ်…'),T('点击可取消','နှိပ်ပြီး ရပ်မယ်'));
   speechWorker.postMessage({file:'zh'});
  }catch{fail(T('语音引擎启动失败，请重试。','အသံစနစ် ဖွင့်မရပါ။ ထပ်စမ်းပါ။'))}

 }
 practiceHome=function(){showMap()};
 quizPage=function(){if(route.detail==='scene')void start();else oldPage()};
 openChallenge=function(id){const g=units().find(g=>g.id===id);if(g&&allowed(g.topicId)){routeTo(g.topicId);return}oldChallenge(id)};
 viewport.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset,s=current,q=s?.byId.get(s.queue[s.index]);

  if(d.sceneUnit){routeTo(d.sceneUnit,d.sceneReview==='1');return}
  if(b.hasAttribute('data-scene-retry')){void start();return}
  if(!q)return;
  if(recognition&&(b.hasAttribute('data-scene-auto')||b.hasAttribute('data-scene-pinyin')))cancelVoice();
  if(b.hasAttribute('data-scene-auto')){
   autoRead=!autoRead;write(AUDIO_KEY,autoRead);stopAudio();draw();
   if(!s.result)autoPrompt(q);
   return;
  }
  if(d.sceneRead!==undefined){
   const [kind,id]=d.sceneRead.split(':'),i=Number(id);
   if(isListening(q)||(kind==='word'&&(s.result||s.order?.used.includes(i))))return;
   const text=kind==='prompt'?promptText(q):kind==='choice'?s.options.values[i]:
    kind==='pair'?q.pairs?.[i]?.zh:kind==='word'?q.tokens?.[i]:'';
   if(!chinese(text))return;
   play(text,kind==='prompt'?q.id:q.id+'-'+d.sceneRead,b);return;
  }
  if(b.hasAttribute('data-scene-pinyin')){showPinyin=!showPinyin;write(PY_KEY,showPinyin);draw();return}
  if(q.type==='word_order'&&!s.result&&d.sceneOrderAdd!==undefined){const i=Number(d.sceneOrderAdd),o=s.order;if(o?.bank.some(t=>t.id===i)&&!o.used.includes(i)){o.used.push(i);draw()}}
  else if(q.type==='word_order'&&!s.result&&d.sceneOrderRemove!==undefined){s.order.used=s.order.used.filter(i=>i!==Number(d.sceneOrderRemove));draw()}
  else if(q.type==='word_order'&&!s.result&&b.hasAttribute('data-scene-order-submit')){const o=s.order;if(o?.used.length===q.tokens.length){const value=o.used.map(i=>o.bank.find(t=>t.id===i).text).join('');answer(value,[q.answer,...q.acceptedAnswers].map(normalize).includes(normalize(value)))}}
  else if(q.type==='match'&&!s.result&&d.sceneMatchSide){matchPick(d.sceneMatchSide,Number(d.sceneMatchIndex))}
  else if(d.sceneChoice!==undefined&&!s.result&&!['match','word_order','speaking'].includes(q.type)){const value=s.options.values[Number(d.sceneChoice)];if(value!==undefined)answer(value,value===q.answer)}
  else if(b.hasAttribute('data-scene-listen')&&isListening(q))play(q.ttsText,q.id,b);
  else if(b.hasAttribute('data-scene-mic'))mic();
  else if(b.hasAttribute('data-scene-next')&&s.result)next();
  else if(b.hasAttribute('data-scene-skip')&&!s.result)next(true);
 });
}

