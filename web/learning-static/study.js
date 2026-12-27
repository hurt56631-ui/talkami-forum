// Reading position, viewed phrases and exercise results are independent.
const studyKey = 'talkami-independent:study:v1';
const studyState = (() => {
  const raw = loadStudy();
  function loadStudy() {
    try { return JSON.parse(localStorage.getItem(studyKey)) || {}; } catch { return {}; }
  }
  const seen = new Set(Array.isArray(raw.seen) ? raw.seen : []);
  const results = new Map();
  for (const [id, r] of Object.entries(raw.results || {})) {
    if (phraseByTopic.has(id) && Number.isInteger(r?.total) && r.total > 0 &&
        Number.isInteger(r.correct) && r.correct >= 0 && r.correct <= r.total) results.set(id, r);
  }
  const positions = new Map();
  for (const g of phraseGroups) {
    const id = raw.positions?.[g.id];
    if (id && g.items.some(i=>i.id===id)) positions.set(g.id,id);
  }
  return {seen,results,positions};
})();
function persistStudy() {
  const {seen,results,positions}=studyState;
  write(studyKey,{seen:[...seen],results:Object.fromEntries(results),positions:Object.fromEntries(positions)});
}
function seenCount(g) {
  return g.items.reduce((n,i)=>n+Number(studyState.seen.has(i.id)),0);
}
function progressLine(n,total) {
  return '<span class="study-meter" aria-hidden="true"><i style="width:'+ (total ? 100*n/total : 0) +'%"></i></span>';
}
function readLabel(g) {
  const count=seenCount(g)+' / '+g.items.length;
  return T('已看 '+count+' 句',count+' ကြောင်း ဖတ်ပြီး');
}
function continueCard() {
  const last = history.phrases;
  const previous=phraseByTopic.get(last?.group);
  const g=isFreePhraseTopic(previous)?previous:phraseGroups.find(isFreePhraseTopic);
  if (!g) return '';
  const next = g.items.find(i=>i.id===last?.item) || g.items.find(i=>i.id===studyState.positions.get(g.id)) || g.items[0];
  const started = last?.group===g.id;
  const label = started ? T('继续学习','ဆက်လေ့လာရန်') : T('从这里开始','ဒီကနေ စလေ့လာပါ');
  return '<button type="button" class="study-continue" data-kind="phrases" data-group="'+escapeHTML(g.id)+'" data-phrase-hit="'+escapeHTML(next.id)+'">'+
    '<span class="continue-meta">'+label+'<span>'+readLabel(g)+'</span></span>'+
    '<strong lang="zh-CN">'+escapeHTML(next.cn)+'</strong><span lang="my">'+escapeHTML(next.tr.split('\n')[0])+'</span>'+
    progressLine(seenCount(g),g.items.length)+'<span class="go-arrow">'+svg('chevron')+'</span></button>';
}
function refreshReading(g) {
  const status=$('[data-study-status]',viewport);
  if (status) status.textContent=readLabel(g);
  const mark=$('[data-mark-read]',viewport);
  if (mark && seenCount(g)===g.items.length) {
    mark.disabled=true;
    mark.textContent='✓ '+T('本课已读完','ဖတ်ပြီးပါပြီ');
  }
}
function setPosition(item) {
  if(!item || item.kind!=='phrases')return;
  saveHistory(item);
  studyState.positions.set(item.group,item.id);
}
function sawPhrase(item) {
  setPosition(item);
  studyState.seen.add(item.id);
  persistStudy();
  if(route.tab==='phrases' && currentGroup())refreshReading(currentGroup());
}
let stopWatchingReader=null;
function watchReader(g,list) {
  const cards=$$('article[data-item]',list);
  const first=studyState.positions.get(g.id) || (history.phrases?.group===g.id && history.phrases.item);
  setPosition(g.items.find(i=>i.id===pendingPhraseFocus) || g.items.find(i=>i.id===first)||g.items[0]);
  // Require a quiet dwell and adequate visibility. Passing a card while flicking doesn't count.
  let timer,scrolled=false;
  function inspect() {
    if(document.hidden || !list.isConnected)return;
    const top=$('#reader-header').getBoundingClientRect().bottom;
    const bottom=viewport.getBoundingClientRect().bottom;
    const inView=cards.filter(el=>{
      const b=el.getBoundingClientRect();
      return Math.min(b.bottom,bottom)-Math.max(b.top,top)>=.75*Math.min(b.height,bottom-top) && bottom>top;
    }).map(el=>byId.get(el.dataset.item)).filter(Boolean);
    if(!inView.length)return;
    if(scrolled && !inView.some(i=>i.id===studyState.positions.get(g.id)))setPosition(inView[0]);
    scrolled=false;
    for(const item of inView) studyState.seen.add(item.id);
    persistStudy();
    refreshReading(g);
  }
  const schedule=e=>{
    if(e?.type==='scroll')scrolled=true;
    if(e?.type==='click'&&e.target.closest('article,[data-mark-read]'))scrolled=false;
    clearTimeout(timer);
    if(!document.hidden)timer=setTimeout(inspect,1600);
  };
  viewport.addEventListener('scroll',schedule,{passive:true});
  list.addEventListener('toggle',schedule,true);
  list.addEventListener('click',schedule);
  document.addEventListener('visibilitychange',schedule);
  schedule();
  stopWatchingReader=()=>{
    clearTimeout(timer);
    viewport.removeEventListener('scroll',schedule);
    list.removeEventListener('toggle',schedule,true);
    list.removeEventListener('click',schedule);
    document.removeEventListener('visibilitychange',schedule);
    stopWatchingReader=null;
  };
}
function noteDisclosure(notes, title) {
  const d=document.createElement('details');
  d.className='study-note';
  const summary=document.createElement('summary');
  summary.textContent=title;
  d.append(summary,...notes);
  return d;
}
function addStudyTools(g,list) {
  const head=document.createElement('div');
  head.className='study-info';
  const count=g.items.length+' / '+g.totalCount;
  head.innerHTML='<span>'+T('免费完整 · '+g.items.length+' 句','အခမဲ့ အပြည့်အစုံ · '+g.items.length+' ကြောင်း')+'</span><span data-study-status></span>';
  const notes=[phraseNotes(g.chapterNotes),phraseNotes(g)].filter(Boolean);
  if(g.mode==='listening_only')head.append(...notes);
  else if(notes.length)head.append(noteDisclosure(notes,T('本课提示','မှတ်သားရန်')));
  list.prepend(head);
  const foot=document.createElement('div');
  foot.className='study-end';
  const listening=g.mode==='listening_only';
  if(listening){
    const warning=document.createElement('div');
    warning.className='reader-preview-note listen-warning';
    warning.textContent=T('仅听辨，用于识别冒犯和危险信号，不建议模仿。','နားလည်ရန်သာ။ စော်ကားမှုနှင့် အန္တရာယ်ကို သိရှိရန် ဖြစ်ပြီး အတုယူမပြောသင့်ပါ။');
    list.prepend(warning);
  }
  foot.innerHTML='<button type="button" class="quiz-secondary" data-mark-read>'+T('标记本课已读','ဖတ်ပြီးကြောင်း မှတ်ရန်')+'</button>'+
    (listening?'':'<button type="button" class="quiz-primary" data-challenge="'+escapeHTML(g.id)+'">'+T('练一练本课短句','ဒီသင်ခန်းစာကို လေ့ကျင့်မယ်')+' →</button>');
  list.append(foot);
  refreshReading(g);
  watchReader(g,list);
}
function profileStudy() {
  const completed=mapTopics.filter(g=>isFreePhraseTopic(g)&&studyState.results.has(g.id)).length;
  const read=phraseGroups.reduce((n,g)=>n+seenCount(g),0);
  const total=phraseGroups.reduce((n,g)=>n+g.items.length,0);
  const result=load(PRACTICE_KEY,{});
  const rate=result.answered? Math.round(100*result.correct/result.answered)+'%' : '—';
  return '<div class="study-summary">'+[[read+' / '+total,T('已看短句','ဖတ်ပြီးသော ဝါကျ')],[completed+' / '+mapTopics.filter(isFreePhraseTopic).length,T('练过的主题','လေ့ကျင့်ပြီး')],[rate,T('练习正确率','အဖြေမှန်နှုန်း')]].map(([v,k])=>'<div><strong>'+v+'</strong><span>'+k+'</span></div>').join('')+'</div>';
}

// A trail through the existing curriculum. The highlighted next stop is a
// recommendation, so people who need workplace Chinese can jump straight in.
const mapTopics=phraseGroups.filter(g=>g.mode!=='listening_only');
const mapUnits=[
 ['基础沟通','အခြေခံစကားပြော'],['认识彼此','မိတ်ဆက်ခြင်း'],['交谈与情绪','စကားပြောနှင့် ခံစားချက်'],
 ['日常生活','နေ့စဉ်ဘဝ'],['吃饭与点餐','စားသောက်ခြင်း'],['购物与支付','ဈေးဝယ်ခြင်း'],['交通出行','ခရီးသွားခြင်း'],
 ['休闲社交','အပန်းဖြေခြင်း'],['手机与网络','ဖုန်းနှင့် အင်တာနက်'],['看病买药','ကျန်းမာရေး'],
 ['求助与办事','အကူအညီတောင်းခြင်း'],['学习校园','ကျောင်းနှင့် ပညာရေး'],['求职与工作','အလုပ်အကိုင်'],['岗位中文','လုပ်ငန်းသုံး တရုတ်စကား']
].map(([zh,my],i)=>{
  const id=String(i+1).padStart(2,'0');
  return {zh,my,id,topics:mapTopics.filter(t=>t.chapterId===id)};
});
const mapPref='talkami-independent:unit:v1';
let activeUnit=mapUnits.find(u=>u.id===localStorageUnit()) || mapUnits[0];
function localStorageUnit(){
  try{return JSON.parse(localStorage.getItem(mapPref));}catch{return null;}
}
function selectUnit(id) {
 const unit=mapUnits.find(u=>u.id===id);
 if(unit){activeUnit=unit;write(mapPref,id);}
}
// Short bilingual trail labels are keyed by curriculum topic. The dialog
// and reader keep the complete titles from the phrase data.
const mapNames = {
 '01.01':['见面问候','နှုတ်ဆက်ခြင်း'],
 '01.02':['感谢与道歉','ကျေးဇူးတင်၊ တောင်းပန်'],
 '01.03':['日常应答','တုံ့ပြန်ခြင်း'],
 '01.04':['承诺与确认','ကတိပေး၊ အတည်ပြု'],
 '01.05':['拒绝与选择','ငြင်းပယ်၊ ရွေးချယ်'],
 '01.06':['提问与追问','မေးမြန်းခြင်း'],
 '01.07':['请求帮助','အကူအညီတောင်း'],
 '01.08':['没听懂怎么办','နားမလည်တဲ့အခါ'],
 '01.09':['等待与提醒','စောင့်ဆိုင်း၊ သတိပေး'],
 '01.10':['计划与准备','အစီအစဉ်ဆွဲခြင်း'],
 '02.01':['自我介绍','ကိုယ်တိုင် မိတ်ဆက်'],
 '02.02':['住址与联系方式','လိပ်စာနှင့် ဆက်သွယ်ရန်'],
 '02.03':['家人与朋友','မိသားစုနှင့် သူငယ်ချင်း'],
 '02.04':['恋爱与婚姻','အချစ်နှင့် အိမ်ထောင်ရေး'],
 '03.01':['开口与接话','စကားစ၊ စကားဆက်'],
 '03.02':['表达看法','အမြင်ပြောပြခြင်း'],
 '03.03':['安慰与鼓励','နှစ်သိမ့်၊ အားပေး'],
 '03.04':['分享心情','ခံစားချက် ပြောပြ'],
 '03.05':['生气与抱怨','စိတ်ဆိုး၊ ညည်းညူ'],
 '03.06':['玩笑与和解','နောက်ပြောင်၊ ပြန်တည့်'],
 '04.01':['日期与时间','ရက်စွဲနှင့် အချိန်'],
 '04.02':['日常起居','နေ့စဉ်နေထိုင်မှု'],
 '04.03':['天气与穿衣','ရာသီဥတုနှင့် အဝတ်အစား'],
 '04.04':['打扫与洗衣','သန့်ရှင်းရေး၊ အဝတ်လျှော်'],
 '04.05':['找东西与借还','ပစ္စည်းရှာ၊ ငှား၊ ပြန်ပေး'],
 '04.06':['租房与搬家','အိမ်ငှား၊ အိမ်ပြောင်း'],
 '04.07':['水电与报修','ရေမီး ပြင်ခိုင်းခြင်း'],
 '05.01':['日常饮食','နေ့စဉ်စားသောက်မှု'],
 '05.02':['买菜做饭','ဈေးဝယ်၊ ထမင်းချက်'],
 '05.03':['餐厅点餐','စားစရာမှာခြင်း'],
 '05.04':['口味与忌口','အရသာနှင့် ရှောင်ရမည့်အစာ'],
 '05.05':['结账与打包','ငွေရှင်း၊ ပါဆယ်ထုပ်'],
 '05.06':['点外卖','အစားအသောက် မှာယူ'],
 '06.01':['询价与讲价','ဈေးမေး၊ ဈေးဆစ်'],
 '06.02':['买衣服试鞋','အဝတ်အစား၊ ဖိနပ်စမ်းဝတ်'],
 '06.03':['付款与找零','ငွေချေ၊ အမ်းငွေယူ'],
 '06.04':['退换与退款','ပစ္စည်းလဲ၊ ငွေပြန်အမ်း'],
 '06.05':['银行与汇款','ဘဏ်နှင့် ငွေလွှဲခြင်း'],
 '06.06':['生活服务','နေ့စဉ် ဝန်ဆောင်မှု'],
 '06.07':['理发与美容','ဆံပင်ညှပ်၊ အလှပြင်'],
 '06.08':['网购与快递','အွန်လိုင်းဈေးဝယ်၊ ပို့ဆောင်'],
 '06.09':['借钱与还钱','ငွေချေး၊ ငွေပြန်ဆပ်'],
 '07.01':['问路与方向','လမ်းမေးခြင်း'],
 '07.02':['公交与地铁','ဘတ်စ်ကားနှင့် မြေအောက်ရထား'],
 '07.03':['打车与车费','တက္ကစီနှင့် ကားခ'],
 '07.04':['火车与长途车','ရထားနှင့် အဝေးပြေးကား'],
 '07.05':['在机场','လေဆိပ်မှာ'],
 '07.06':['酒店入住','ဟိုတယ်တည်းခိုခြင်း'],
 '07.07':['景点与门票','လည်ပတ်စရာနှင့် ဝင်ခွင့်လက်မှတ်'],
 '07.08':['骑车与开车','စက်ဘီးစီး၊ ကားမောင်း'],
 '08.01':['聊天与爱好','စကားစမြည်နှင့် ဝါသနာ'],
 '08.02':['邀请与赴约','ဖိတ်ခေါ်၊ ချိန်းဆို'],
 '08.03':['聚会与祝福','ပွဲတက်၊ ဆုတောင်းပေး'],
 '08.04':['休闲与运动','အပန်းဖြေ၊ အားကစားလုပ်'],
 '09.01':['手机与上网','ဖုန်းနှင့် အင်တာနက်'],
 '09.02':['微信聊天','WeChat မှာ စကားပြော'],
 '09.03':['电话与视频','ဖုန်းခေါ်၊ ဗီဒီယိုခေါ်'],
 '09.04':['下载与登录','ဒေါင်းလုဒ်ဆွဲ၊ အကောင့်ဝင်'],
 '09.05':['常用软件','အသုံးများတဲ့ အက်ပ်များ'],
 '09.06':['识别诈骗','လိမ်လည်မှု သတိထား'],
 '10.01':['描述不适','ရောဂါလက္ခဏာ ပြောပြ'],
 '10.02':['挂号看病','စာရင်းပေး၊ ဆရာဝန်ပြ'],
 '10.03':['检查与治疗','ဆေးစစ်၊ ကုသ'],
 '10.04':['买药与用药','ဆေးဝယ်၊ ဆေးသုံး'],
 '11.01':['紧急求助','အရေးပေါ် အကူအညီတောင်း'],
 '11.02':['人身与财物安全','လူနှင့် ပစ္စည်းလုံခြုံရေး'],
 '11.03':['预约与办事','ရက်ချိန်းယူ၊ ရုံးကိစ္စလုပ်'],
 '11.04':['护照与签证','ပတ်စ်ပို့နှင့် ဗီဇာ'],
 '11.05':['居留与工作许可','နေထိုင်ခွင့်၊ အလုပ်လုပ်ခွင့်'],
 '12.01':['练习中文','တရုတ်စာ လေ့ကျင့်'],
 '12.02':['课堂交流','အတန်းထဲမှာ စကားပြော'],
 '12.03':['作业与考试','အိမ်စာနှင့် စာမေးပွဲ'],
 '12.04':['校园生活','ကျောင်းသားဘဝ'],
 '13.01':['找工作','အလုပ်ရှာခြင်း'],
 '13.02':['面试与入职','အင်တာဗျူး၊ အလုပ်ဝင်'],
 '13.03':['打卡与加班','အလုပ်ချိန်၊ အချိန်ပို'],
 '13.04':['请假与返岗','ခွင့်တောင်း၊ အလုပ်ပြန်ဆင်း'],
 '13.05':['工资与福利','လစာနှင့် ခံစားခွင့်'],
 '13.06':['分工与进度','အလုပ်ခွဲ၊ တိုးတက်မှု'],
 '13.07':['检查与返工','အလုပ်စစ်၊ ပြန်လုပ်'],
 '13.08':['汇报与交接','အစီရင်ခံ၊ အလုပ်လွှဲ'],
 '13.09':['欠薪与工伤','လစာကြွေး၊ အလုပ်ခွင်ဒဏ်ရာ'],
 '13.10':['辞职与结算','အလုပ်ထွက်၊ လစာရှင်း'],
 '14.01':['餐厅服务','စားသောက်ဆိုင် ဝန်ဆောင်မှု'],
 '14.02':['厨房工作','မီးဖိုချောင်အလုပ်'],
 '14.03':['门店销售','ဆိုင်အရောင်း'],
 '14.04':['工厂车间','စက်ရုံအလုပ်'],
 '14.05':['仓库物流','ဂိုဒေါင်နှင့် ပို့ဆောင်ရေး'],
 '14.06':['服装厂','အထည်ချုပ်စက်ရုံ'],
 '14.07':['酒店服务','ဟိုတယ် ဝန်ဆောင်မှု'],
 '14.08':['家政保洁','အိမ်မှုကိစ္စ၊ သန့်ရှင်းရေး'],
 '14.09':['快递与外卖员','ချောပို့နှင့် အစားအသောက်ပို့သူ'],
 '14.10':['建筑装修','ဆောက်လုပ်၊ ပြုပြင်'],
 '14.11':['门卫保安','ဂိတ်စောင့်၊ လုံခြုံရေး'],
 '14.12':['办公室与客服','ရုံးနှင့် ဖောက်သည်ဝန်ဆောင်မှု'],
 '14.13':['中缅翻译','တရုတ်-မြန်မာ စကားပြန်']
};
function mapName(g) {
 return mapNames[g.topicId] ? T(...mapNames[g.topicId]) : titleFor(g);
}
function mapMark(key){
 const shapes={
  lock:'<rect x="6" y="13" width="20" height="15" rx="3"/><path d="M10 13V8a6 6 0 0 1 12 0v5"/>',
  star:'<path fill="currentColor" stroke="none" d="M15.2 3.4a1 1 0 0 1 1.8 0l3.6 7.3 8.1 1.2a1 1 0 0 1 .6 1.7l-5.8 5.7 1.3 8a1 1 0 0 1-1.5 1.1l-7.2-3.8-7.2 3.8a1 1 0 0 1-1.5-1.1l1.4-8-5.9-5.7a1 1 0 0 1 .6-1.7l8.1-1.2z"/>',
  done:'<path stroke-width="4.2" d="m6 16 7 7L26 9"/>',
  flag:'<path d="M7 28V5m0 1c8-6 12 5 19 0v13c-8 5-11-6-19 0"/>',
  book:'<path d="M16 9c-4-3-8-4-13-3v18c5-1 9 0 13 3 4-3 8-4 13-3V6c-5-1-9 0-13 3v18"/>',
  chat:'<path d="M5 23a11 11 0 0 1-2-7C3 9 9 5 16 5s13 4 13 11-6 11-13 11q-3 0-6-1l-6 2zM10 14h12M10 19h7"/>',
  cup:'<path d="M9 5h14v8c0 11-14 11-14 0zM9 8H3q0 9 8 9m12-9h6q0 9-8 9m-5 4v6m-6 0h12"/>',
  play:'<path d="M10 6v20l16-10z" fill="currentColor"/>',
  mix:'<path d="M4 8h4c7 0 9 16 16 16h5l-4-4m4 4-4 4M4 24h4c3 0 4-3 5-4m6-8c2-3 3-4 6-4h4l-4-4m4 4-4 4"/>'
 };
 return '<svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">'+shapes[key]+'</svg>';
}
function trailArt() {
 // Paper glider, morning sun and three layers of hills.
 return `<svg class="trail-art" preserveAspectRatio="xMaxYMax meet" viewBox="0 0 192 136" fill="none" aria-hidden="true">
 <circle cx="141" cy="64" r="51" fill="#fff" opacity=".09"/>
 <circle cx="142" cy="59" r="36" fill="#ffd48c"/>
 <path d="M98 44h58a9 9 0 0 0-12-8 14 14 0 0 0-26 1 15 15 0 0 0-20 7" fill="#fff" opacity=".5"/>
 <path d="M25 136Q68 96 82 100L137 64l17 15 38-36v93Z" fill="#b8b9ff"/>
 <path d="m116 78 21-14 17 15-12-3-5 5-8-7z" fill="#e6e5ff"/>
 <path d="M0 136Q46 94 93 112q42-39 99-25v49" fill="#888fea"/>
 <path d="M39 136q50-31 88-16 33-19 65-18v34" fill="#4f57bb"/>
 <path d="M15 98c38-19 52 3 48-17-3-11-19-5-11 5 7 9 27-1 34-18" stroke="white" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 5"/>
 <path d="M56 48 130 15 96 72 82 56Z" fill="#fbfdff"/><path d="M82 56 130 15 88 62 78 70Z" fill="#b6cafc"/><path d="m78 70 4-14 48-41-54 38z" fill="#8696eb"/>
 <path d="m160 12 2 6 6 2-6 2-2 6-2-6-6-2 6-2ZM49 56l1.5 4.5L55 62l-4.5 1.5L49 68l-1.5-4.5L43 62l4.5-1.5Z" fill="#fff3b8"/></svg>`;
}
function trailDecoration(i) {
 if(i%4===1)return `<svg class="trail-decor" viewBox="0 0 60 70" aria-hidden="true"><path d="M25 46l3 11h6l3-11" stroke="#c3b7dc" fill="none" stroke-width="1.7"/><path d="M26 56h10l-1 6h-8z" fill="#e7b78d"/><path d="M24 48C-15-3 73-3 37 48Z" fill="#ffd7c3"/><path d="M28 48C12-2 50-2 33 48Z" fill="#f7a89b"/><path d="M1 38q0-6 6-5 6-14 15 0 6-1 7 5z" fill="#d9e5ff"/></svg>`;
 if(i%4===3)return `<svg class="trail-decor" viewBox="0 0 60 70" aria-hidden="true"><ellipse cx="30" cy="58" rx="30" ry="5" fill="#e3ecfa"/><path d="M21 55v-8m21 10v-6" stroke="#9c95b3" stroke-width="4"/><path d="m21 6 13 29h-6l9 14H5l9-14H8z" fill="#9ad7cd"/><path d="M42 21 29 53h26z" fill="#76c4bc"/><path d="M21 6v43H5l9-14H8Z" fill="#c0e9dd"/></svg>`;
 return '';
}
function trailNodes(unit,next) {
 const x=[32,63,71,36,26,64,72,37,26,63,71,37,26];
 return unit.topics.map((g,i)=>{
   const done=studyState.results.get(g.id),here=g===next,end=i===unit.topics.length-1;
   const locked=!isFreePhraseTopic(g);
   const status=locked?'locked':done?'done':here?'here':'open';
   const icon=locked?'lock':done?'done':here?'star':end?'cup':i%2?'chat':'book';
   const label=locked?T('未开放','မဖွင့်ရသေးပါ'):done? T('最佳 ','အကောင်းဆုံး ')+done.correct+' / '+done.total : here?T('开始练习','စလေ့ကျင့်မယ်'):T('第 '+(i+1)+' 关','အဆင့် '+(i+1));
   const point=x[i% x.length],other=x[(i+1)%x.length];
   const line=end?'':`<svg class="trail-link" viewBox="0 0 360 126" preserveAspectRatio="none" aria-hidden="true">
    <path d="M${point*3.6} 0 C${point*3.6} 74 ${other*3.6} 52 ${other*3.6} 126"/></svg>`;
   return `<div class="trail-stop ${status} ${point<50?'left':'right'}" style="--x:${point}%">
     ${line}${trailDecoration(i)}
     <button type="button" data-challenge="${escapeHTML(g.id)}" aria-label="${escapeHTML((i+1)+' · '+titleFor(g)+' · '+label)}" ${here?'aria-current="step"':''}>
       <span class="island">${mapMark(icon)}</span>
       <span class="stop-caption"><strong>${escapeHTML(mapName(g))}</strong><small>${label}${here?' ›':''}</small></span>
     </button></div>`;
 }).join('');
}
function practiceHome(){
 const unit=activeUnit;
 const free=unit.topics.filter(isFreePhraseTopic);
 const n=free.filter(g=>studyState.results.has(g.id)).length;
 const next=free.find(g=>!studyState.results.has(g.id));
 const after=mapUnits[mapUnits.indexOf(unit)+1];
 const options=mapUnits.map(u=>'<option value="'+u.id+'" '+(unit===u?'selected':'')+'>'+u.id+' · '+escapeHTML(titleFor(u))+'</option>').join('');
 viewport.innerHTML=`<section class="trail">
   <div class="trail-top"><h1>${T('练习地图','လေ့ကျင့်ရေးမြေပုံ')}</h1>
    <button class="trail-mix" type="button" data-challenge="all">${mapMark('mix')}${T('自由练习','စိတ်ကြိုက်')}</button></div>
   <label class="unit-banner">${trailArt()}
    <span class="unit-index">${T('第 '+unit.id+' 章','အခန်း '+unit.id)} <span>⌄</span></span>
    <strong>${escapeHTML(titleFor(unit))}</strong>
    <span class="unit-score">${n} / ${free.length} ${T('免费关已练习','အခမဲ့အဆင့် လေ့ကျင့်ပြီး')}</span>
    ${progressLine(n,free.length)}
    <select id="trail-unit" aria-label="${T('切换章节','အခန်းရွေးရန်')}">${options}</select>
   </label>
   ${resumeRoundButton()}<div class="trail-route">${trailNodes(unit,next)}</div>
   ${after?`<button type="button" class="unit-next" data-unit="${after.id}">${T('下一章','နောက်အခန်း')} · ${escapeHTML(titleFor(after))} →</button>`:''}
   </section>`;
 $('#trail-unit').addEventListener('change',e=>{selectUnit(e.target.value);practiceHome();viewport.scrollTop=0});
 const epoch=renderEpoch;
 requestAnimationFrame(()=>{
   if(epoch!==renderEpoch)return;
   const node=$('.trail-stop.here');
   if(node && !$('.resume-round') && node.getBoundingClientRect().bottom>viewport.clientHeight-92)node.scrollIntoView({block:'center'});
 });
}
function openChallenge(id){
 const topic=mapTopics.find(g=>g.id===id);
 if(!topic && id!=='all')return;
 if(topic&&!isFreePhraseTopic(topic)){navigate('phrases',topic.id);return;}
 const d=document.createElement('dialog');
 d.className='challenge-picker';
 d.setAttribute('aria-labelledby','challenge-title');
 const select=topic?'':`<label class="practice-label" for="practice-topic">${T('选择主题','ခေါင်းစဉ်ရွေးပါ')}</label>
   <select class="practice-select" id="practice-topic"><option value="all">${T('全部主题','ခေါင်းစဉ်အားလုံး')}</option>
   ${mapTopics.filter(isFreePhraseTopic).map(g=>`<option value="${g.id}">${g.number} · ${escapeHTML(titleFor(g))}</option>`).join('')}</select>`;
 d.innerHTML=`<div class="picker-top"><strong id="challenge-title">${escapeHTML(topic?titleFor(topic):T('自由练习','စိတ်ကြိုက် လေ့ကျင့်ရန်'))}</strong>
 <button type="button" data-close aria-label="${T('关闭','ပိတ်ရန်')}">×</button></div>
 ${select}<div class="practice-modes">${practiceModes.map(m=>`<button type="button" class="practice-mode" data-topic="${id}" data-quiz-start="${m[0]}">
 <span class="group-icon">${svg(m[3])}</span><span><strong>${T(m[1],m[2])}</strong><small data-size="${m[0]}"></small></span><span class="lib-chevron">${svg('chevron')}</span></button>`).join('')}</div>
 ${topic && route.tab==='practice'?`<button type="button" class="quiz-secondary" data-kind="phrases" data-group="${id}">${T('先学本课短句','စာအရင်ဖတ်မယ်')}</button>`:''}`;
 viewport.append(d);
 const updateSizes=()=>{
   const target=$('#practice-topic',d)?.value || id;
   for(const el of $$('[data-size]',d)){
     const size=quizCandidates(el.dataset.size,target).length;
     el.textContent=T(Math.min(size,10)+' 题','မေးခွန်း '+Math.min(size,10)+' ခု');
     el.closest('button').disabled=!size;
   }
 };
 updateSizes();
 $('#practice-topic',d)?.addEventListener('change',updateSizes);
 d.addEventListener('close',()=>d.remove(),{once:true});
 d.addEventListener('click',e=>{
   if(e.target===d || e.target.closest('[data-close]'))d.close();
 });
 d.showModal();
}
function handleStudyClick(e){
 const b=e.target.closest('button');
 if(!b)return false;
 if(b.dataset.results||b.dataset.more){
   const dir=$('#phrase-directory');
   const append=b.dataset.more===resultTab;
   resultTab=b.dataset.results||b.dataset.more;
   resultLimit=append?resultLimit+30:30;
   const y=dir.scrollTop;
   renderPhraseDirectory();
   dir.scrollTop=append?y:0;
   return true;
 }
 if(b.hasAttribute('data-mark-read')){
   const g=currentGroup();
   if(g){for(const i of g.items)studyState.seen.add(i.id);setPosition(g.items.at(-1));persistStudy();refreshReading(g)}
   return true;
 }
 if(b.dataset.unit){selectUnit(b.dataset.unit);practiceHome();viewport.scrollTop=0;return true}
 if(b.dataset.challenge){openChallenge(b.dataset.challenge);return true}
 return false;
}

// Store IDs only. Rebuild from the current public corpus and discard a draft
// if either its source revision or any of its question/answer pairs changed.
const draftKey='talkami-independent:active-quiz:v1';
function saveRound(s) {
 const key=s.mode==='zh-my'?'tr':'cn';
 const rows=s.questions.map(q=>[q.item.id,...q.options.map(value=>practicePool.find(i=>i[key]===value)?.id)]);
 write(draftKey,{source:TALKAMI_PHRASES.source.revision,release:TALKAMI_PHRASES.release,topic:s.topic,mode:s.mode,index:s.index,
   score:s.score,selected:s.selected,rows});
}
function readRound() {
 const d=load(draftKey,null);
 if(!d || d.source!==TALKAMI_PHRASES.source.revision || d.release!==TALKAMI_PHRASES.release || !quizMode(d.mode) ||
   !(d.topic==='all'||mapTopics.some(g=>g.id===d.topic&&isFreePhraseTopic(g))) || !Array.isArray(d.rows) ||
   !Number.isInteger(d.index) || d.index<0 || d.index>=d.rows.length ||
   !(d.selected===null || Number.isInteger(d.selected) && d.selected>=0 && d.selected<4) ||
   !Number.isInteger(d.score) || d.score<0 || d.score>d.index+Number(d.selected!==null))return null;
 const candidates=quizCandidates(d.mode,d.topic);
 if(d.rows.length!==Math.min(10,candidates.length))return null;
 const questions=[],key=d.mode==='zh-my'?'tr':'cn';
 for(const row of d.rows){
   if(!Array.isArray(row)||row.length!==5)return null;
   const item=candidates.find(i=>i.id===row[0]);
   const options=row.slice(1).map(id=>practicePool.find(i=>i.id===id)?.[key]);
   if(!item||options.some(v=>!v)||new Set(options).size!==4||!options.includes(item[key]))return null;
   questions.push({item,options,correct:item[key]});
 }
 return {mode:d.mode,topic:d.topic,index:d.index,score:d.score,selected:d.selected,questions,finished:false,recorded:false};
}
function resumeRoundButton(){
 const d=readRound();
 if(!d)return '';
 const g=phraseByTopic.get(d.topic);
 return `<button type="button" class="resume-round" data-quiz-start="${d.mode}" data-topic="${d.topic}">
  <span>${T('继续练习','ဆက်လေ့ကျင့်ရန်')} · ${escapeHTML(g?mapName(g):T('自由练习','စိတ်ကြိုက်'))}</span>
  <strong>${d.index+1} / ${d.questions.length} ›</strong></button>`;
}
