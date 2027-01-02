// Lightweight AI entry points. The chat and Markdown renderer are not loaded on the learning home.
const phraseTutor = (() => {
  const spark='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3c.8 6 2.7 8 8 9-5.3 1-7.2 3-8 9-.8-6-2.7-8-8-9 5.3-1 7.2-3 8-9ZM19 2v6m-3-3h6"/></svg>';
  function askButton(){return '<button type="button" class="ask-ai" data-ask-ai aria-label="'+T('问 AI','AI ကိုမေးမယ်')+'"><span>'+spark+T('问 AI','AI')+'</span></button>';}
  function settingsRow(){return '<button type="button" class="setting-row" data-tutor-settings><span class="tiny-icon">'+spark+'</span><span class="setting-label">'+T('AI 老师设置','AI ဆရာ ဆက်တင်များ')+'</span><span class="chevron">'+svg('chevron')+'</span></button>';}
  let pending;
  function loadModule(){
    if(window.talkamiTutorChat)return Promise.resolve(window.talkamiTutorChat);
    return pending??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='./tutor-chat.js';
      const timer=setTimeout(()=>{script.remove();reject(Error('timeout'));},15000);
      script.onload=()=>{clearTimeout(timer);if(window.talkamiTutorChat)resolve(window.talkamiTutorChat);else reject(Error('module'));};
      script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('module'));};
      document.head.append(script);
    }).catch(error=>{pending=null;throw error;});
  }
  let opening=false;
  function invoke(action,item){
    if(document.querySelector('dialog.ta-dialog[open]'))return;
    if(window.talkamiTutorChat){window.talkamiTutorChat[action](item);return;}
    if(opening)return;opening=true;
    const route=location.hash;
    toast(T('正在打开 AI…','AI ဖွင့်နေပါတယ်…'));
    void loadModule().then(api=>{if(location.hash===route)api[action](item);})
      .catch(()=>toast(T('AI 模块未加载，请联网后重试。','AI ဖွင့်မရပါ။ အင်တာနက် ပြန်ချိတ်ပြီး ထပ်စမ်းပါ။')))
      .finally(()=>{opening=false;});
  }
  // Direct handoff stays synchronous. Clipboard mode never includes questions in URLs.
  const prefKey='talkami-independent:tutor:v1';
  const aiPrefs=()=>{const p=load(prefKey,{});return {...p,provider:p.provider||(p.custom===true?'custom':'google')}};
  const externalServices=Object.freeze({
    duck:{name:'Duck.ai',home:'https://duck.ai/',direct:'https://duck.ai/'},
    chatgpt:{name:'ChatGPT',home:'https://chatgpt.com/',direct:'https://chatgpt.com/'},
    copilot:{name:'Microsoft Copilot',home:'https://copilot.cloud.microsoft/'},
    google:{name:'Google AI Mode',home:'https://www.google.com/ai',direct:'https://www.google.com/search'},
    perplexity:{name:'Perplexity',home:'https://www.perplexity.ai/',direct:'https://www.perplexity.ai/search'},
    gemini:{name:'Gemini',home:'https://gemini.google.com/app'},
    deepseek:{name:'DeepSeek',home:'https://chat.deepseek.com/'}
  });
  const isExternal=provider=>Object.hasOwn(externalServices,provider);
  const service=provider=>isExternal(provider)?externalServices[provider]:null;
  function webMode(provider,prefs={}){
    if(!service(provider)?.direct)return 'paste';
    return (provider==='google'?prefs.googleOpen:prefs.webModes?.[provider])==='paste'?'paste':'direct';
  }
  function webModes(prefs={}){
    return Object.fromEntries(Object.keys(externalServices).filter(p=>p!=='google'&&service(p).direct).map(p=>[p,webMode(p,prefs)]));
  }
  function accountHint(provider){
    switch(provider){
      case 'chatgpt':return T('支持地区可免费免登录聊天；访问和使用限制因网络而异，未登录不保存记录。','အသုံးပြုလို့ရတဲ့ ဒေသတွေမှာ Login မလိုဘဲ အခမဲ့ မေးနိုင်ပါတယ်။ ကန့်သတ်ချက်တွေက အင်တာနက်ပေါ် မူတည်နိုင်ပြီး Login မလုပ်ရင် မှတ်တမ်း မသိမ်းနိုင်ပါဘူး။');
      case 'gemini':return T('基础网页聊天可尝试免登录；部分设备或功能需要 Google 账号。','ဝက်ဘ်မှာ အခြေခံမေးခွန်းတွေကို Login မလုပ်ဘဲ စမ်းမေးနိုင်ပါတယ်။ တချို့စက်နဲ့ လုပ်ဆောင်ချက်တွေမှာ Google အကောင့် လိုပါတယ်။');
      case 'copilot':return T('基础聊天免登录；功能随地区变化。','အခြေခံ စကားပြောဖို့ Login မလိုပါဘူး။ ဒေသအလိုက် လုပ်ဆောင်ချက်တွေ ကွာနိုင်ပါတယ်။');
      case 'perplexity':return T('免费基础搜索；可能要求登录。','အခြေခံ ရှာဖွေမှု အခမဲ့ပါ။ Login လုပ်ခိုင်းတာ ရှိနိုင်ပါတယ်။');
      case 'duck':return T('免登录免费使用，每日有额度，可在 Duck.ai 选择不同模型。','Login မလိုဘဲ အခမဲ့ သုံးလို့ရပါတယ်။ တစ်နေ့အသုံးပြုခွင့်မှာ ကန့်သတ်ချက်ရှိပြီး Duck.ai မှာ မော်ဒယ် ရွေးလို့ရပါတယ်။');
      case 'deepseek':return T('免费聊天，通常需要登录。','အခမဲ့ မေးလို့ရပါတယ်။ အများအားဖြင့် Login လုပ်ရပါတယ်။');
      default:return T('免费 AI 搜索；账号与可用性由 Google 决定。','AI ရှာဖွေမှု အခမဲ့ပါ။ Google အကောင့်နဲ့ အသုံးပြုနိုင်မှုက Google ပေါ် မူတည်ပါတယ်။');
    }
  }
  const googleTasks={
    phrases:['的意思、词组拆解、用法和两种类似说法（附拼音）','ရဲ့ အဓိပ္ပာယ်၊ စကားစုခွဲပုံ၊ သုံးပုံနဲ့ အလားတူပြောပုံ ၂ မျိုးကို ပင်ယင်ပါ ထည့်ပြီး'],
    words:['的常用义和搭配','ရဲ့ အဓိပ္ပာယ်နဲ့ တွဲသုံးပုံကို'],
    practical:['在该生活或工作场景中的意思、常用搭配及一个口语例句（附拼音和缅语译文）','ကို ဒီအခြေအနေမှာ ဘာအဓိပ္ပာယ်နဲ့ သုံးလဲ၊ တွဲသုံးလေ့ရှိတဲ့ စကားလုံးနဲ့ နေ့စဉ်သုံး ဝါကျတိုတစ်ကြောင်း (ပင်ယင်နဲ့ မြန်မာပြန်ပါ)'],
    grammar:['的用法','ဆိုတဲ့ ဝါကျပုံစံကို']
  };
  const clip=(value,n)=>typeof value==='string'?[...value.replace(/\s+/gu,' ').trim()].slice(0,n).join(''):'';
  const teachingKind=item=>item.kind==='words'&&item.practical?'practical':item.kind;
  function teachingTarget(item){
    const category=teachingKind(item)==='practical'?clip(item.subcategory||item.packTitle,60):'';
    return '“'+clip(item.cn,120)+'”'+(category?'（'+category+'）':'');
  }
  // Practical vocabulary has its own scene-oriented teaching brief, shared by web and in-app AI.
  const practicalPrompt=lang=>lang==='zh'
    ? '结合所给分类或场景，解释这个词在现实生活或工作中的常用意思，以及什么时候、怎么用。若是物品名词，说明是什么、有什么用途；若是动作或状态词，说明自然用法。给一至两种最常见的搭配；只有易混淆时才简短区分近义词。不展开低频义项、书面用法或无关背景。搭配附简体汉字、带声调拼音和自然缅语译文。'
    : 'ဒီစကားလုံးကို ပေးထားတဲ့ အမျိုးအစားနဲ့ အခြေအနေမှာ ဘာကိုဆိုလိုလဲ၊ နေ့စဉ်ဘဝ ဒါမှမဟုတ် အလုပ်မှာ ဘယ်လိုသုံးလဲဆိုတာ ရှင်းပြပါ။ ပစ္စည်းအမည်ဆို ဘာပစ္စည်းလဲ၊ ဘာအတွက်သုံးလဲဆိုတာ ပြောပါ။ လုပ်ဆောင်ချက် ဒါမှမဟုတ် အခြေအနေကို ဖော်ပြတဲ့စကားလုံးဆို သဘာဝကျတဲ့ သုံးပုံကို ပြပါ။ တွဲသုံးလေ့ရှိတဲ့ စကားစု ၁ ခု ဒါမှမဟုတ် ၂ ခု ပေးပါ။ အဓိပ္ပာယ်ဆင်တူတဲ့ စကားလုံးနဲ့ မှားလွယ်မှ ကွာပုံပြပါ။ အသုံးနည်းတဲ့ အဓိပ္ပာယ်၊ စာရေးဟန်နဲ့ မဆိုင်တဲ့ အကြောင်းအရာတွေ မထည့်ပါနဲ့။ စကားစုတိုင်းမှာ တရုတ်စာ၊ အသံအမှတ်ပါတဲ့ Pinyin နဲ့ သဘာဝကျတဲ့ မြန်မာပြန် ထည့်ပါ။';
  function googleQuestion(item,prefs){
    const [zh,my]=googleTasks[teachingKind(item)];
    const target=teachingTarget(item);
    // Google receives a compact teaching question, not the full private chat context.
    const question=prefs.lang==='zh'
      ? '用简单中文解释'+target+zh+'。以缅语为母语的中文初学者为对象，讲真实用法、汉缅语序或表达差异和易错点；例句用简体中文、带声调拼音和自然缅语译文，不编造差异。'
      : target+' '+my+' မြန်မာလို တိုတိုရှင်းပြပေးပါ။ မြန်မာကျောင်းသားတွေ တရုတ်စာ စလေ့လာတဲ့အဆင့်အတွက် သဘာဝကျတဲ့ စကားပြောဟန်နဲ့ ရှင်းပြပါ။ လက်တွေ့သုံးပုံနဲ့ မြန်မာစကားနဲ့ ကွာလို့ မှားလွယ်တာရှိရင် ပြောပါ။ ဥပမာမှာ တရုတ်စာ၊ အသံအမှတ်ပါတဲ့ Pinyin နဲ့ မြန်မာပြန် ထည့်ပါ။';
    const extra=clip(prefs.prompt,180);
    return extra?question+'\n'+extra:question;
  }
  function teachingQuestion(item,prefs){
    const target=teachingTarget(item);
    const context=prefs.lang==='zh'
      ? '面向缅甸中文初学者，用简洁自然的中文口语讲解'+target+'。'
      : 'တရုတ်စာ စလေ့လာနေတဲ့ မြန်မာကျောင်းသားတွေ နားလည်လွယ်အောင် '+target+' ကို သဘာဝကျတဲ့ မြန်မာစကားပြောပုံစံနဲ့ တိုတိုရှင်းပြပေးပါ။';
    const tasks=prefs.lang==='zh'?{
      phrases:'按以下顺序讲解：① 实际意思、语气与使用场合（对谁说、有无礼貌区别）；② 按有意义的词或词组拆解，解释各部分的意思、语序和关键助词，不要机械逐字翻译；③ 给出两种最常用的类似说法并简短说明区别；只有一种自然的说法时就给一种；④ 若是问句或需要回应的表达，给一个常见自然回应；否则给一个实用的使用场景。类似说法和回应均附简体汉字、带声调拼音和自然缅语译文。只讲实用知识，不编造用法，不重复教材或写长篇结论。',
      words:'说明最常用的意思和搭配，有易混淆用法时简短区分。',
      practical:practicalPrompt('zh'),
      grammar:'说明使用条件和词序，必要时指出汉缅语序差别或常见错误。'
    }:{
      phrases:'ဒီဝါကျရဲ့ တကယ့်အဓိပ္ပာယ်၊ ဘယ်သူ့ကို ဘယ်အချိန်မှာ ပြောလေ့ရှိလဲ၊ ယဉ်ကျေးတဲ့အသုံးလားဆိုတာ ပြောပါ။ အဓိပ္ပာယ်ရှိတဲ့ စကားလုံး၊ စကားစုအလိုက် ခွဲပြီး တစ်ပိုင်းချင်းစီရဲ့ အဓိပ္ပာယ်၊ စကားလုံးအစီအစဉ်နဲ့ အရေးကြီးတဲ့ ဝါကျအဆုံးသတ်စကားလုံးတွေကို ရှင်းပြပါ။ စာလုံးတိုင်း အတင်းခွဲမရှင်းပါနဲ့။ လက်တွေ့အသုံးများတဲ့ အလားတူပြောပုံ ၂ မျိုး (သဘာဝကျတဲ့ ပြောပုံတစ်မျိုးပဲ ရှိရင် တစ်မျိုး) ပေးပြီး ကွာခြားပုံကို တိုတိုပြောပါ။ ပြန်ဖြေဖို့လိုရင် သဘာဝကျတဲ့ အဖြေတစ်ကြောင်း ပေးပါ။ ဥပမာတိုင်းမှာ တရုတ်စာ၊ အသံအမှတ်ပါတဲ့ Pinyin၊ သဘာဝကျတဲ့ မြန်မာပြန် ထည့်ပါ။ မသေချာတာနဲ့ မလိုတာတွေ မရေးပါနဲ့။',
      words:'အသုံးအများဆုံး အဓိပ္ပာယ်နဲ့ တွဲသုံးလေ့ရှိတဲ့ စကားလုံးတွေကို ရှင်းပြပါ။ မှားလွယ်တဲ့ အသုံးရှိရင် ကွာခြားပုံကို တိုတိုပြောပါ။',
      practical:practicalPrompt('my'),
      grammar:'ဒီဝါကျပုံစံကို ဘယ်အချိန်မှာ သုံးလဲ၊ စကားလုံးတွေ ဘယ်လိုစီရလဲဆိုတာ ရှင်းပြပါ။ မြန်မာစကားနဲ့ ကွာလို့ မှားလွယ်ရင် တိုတိုပြောပြပါ။'
    };
    const example=prefs.lang==='zh'?'给一个日常自然例句，附带声调的拼音和缅语译文。':'နေ့စဉ်သုံး ဥပမာတိုတိုတစ်ခုကို တရုတ်စာ၊ အသံအမှတ်ပါတဲ့ Pinyin နဲ့ မြန်မာပြန်ပါ ထည့်ပေးပါ။';
    const extra=clip(prefs.prompt,180);
    return [context,tasks[teachingKind(item)],item.kind==='phrases'?'':example,extra].filter(Boolean).join(' ');
  }
  function googleHint(copy){
    return copy
      ? T('「问 AI」会复制问题，请到 Google AI 粘贴并发送。','AI ကိုနှိပ်ရင် မေးခွန်းကို ကူးပေးမယ်။ Google AI မှာ ကူးထည့်ပြီး ပို့ပါ။')
      : T('Google AI 可能在几秒后请你确认搜索。','Google AI မှာ စက္ကန့်အနည်းငယ်ကြာမှ ရှာဖွေမှုကို အတည်ပြုခိုင်းနိုင်ပါတယ်။');
  }
  function webHint(provider,copy){
    if(provider==='google')return googleHint(copy);
    if(provider==='duck'&&!copy)return T('预填问题打开 Duck.ai（实验），请在网页点击 Ask 发送。','Duck.ai မှာ မေးခွန်း ကြိုထည့်ပေးမယ် (စမ်းသပ်ဆဲ)။ Ask ကိုနှိပ်ပြီး ပို့ပါ။');
    const name=service(provider)?.name||'AI';
    return copy
      ? T('「问 AI」会复制问题，请到 '+name+' 粘贴并发送。','AI ကိုနှိပ်ရင် မေးခွန်းကို ကူးပေးမယ်။ '+name+' မှာ ကူးထည့်ပြီး ပို့ပါ။')
      : T('带问题打开 '+name+'（实验）；可能需要登录或手动发送。','မေးခွန်းနဲ့ '+name+' ဖွင့်မယ် (စမ်းသပ်ဆဲ)။ Login လုပ်ဖို့၊ ကိုယ်တိုင်ပို့ဖို့ လိုနိုင်ပါတယ်။');
  }
  // The quick selector changes only the provider, keeping API, language and web-mode settings.
  function readerProviderOptions(prefs=aiPrefs()){
    const options=[['internal',prefs.custom===true?T('自定义 API','ကိုယ်ပိုင် API'):'Kilo'],...Object.keys(externalServices).map(p=>[p,p==='google'?'Google AI':p==='copilot'?'Copilot':service(p).name])];
    const selected=isExternal(prefs.provider)?prefs.provider:'internal';
    return options.map(([p,name])=>'<option value="'+p+'"'+(selected===p?' selected':'')+'>'+escapeHTML(name)+'</option>').join('');
  }
  function readerProvider(){
    return '<label class="control ai-provider-control"><span>AI</span><select id="reader-ai-provider" aria-label="'+escapeHTML(T('选择 AI 服务','AI ဝန်ဆောင်မှု ရွေးရန်'))+'">'+readerProviderOptions()+'</select></label>';
  }
  function setReaderProvider(value){
    if(value!=='internal'&&!isExternal(value))return;
    const prefs=aiPrefs();
    const provider=value==='internal'?(prefs.custom===true?'custom':'kilo'):value;
    try{localStorage.setItem(prefKey,JSON.stringify({...prefs,provider}));}
    catch{toast(T('无法保存 AI 选择，请允许本地存储。','AI ရွေးချယ်မှုကို မသိမ်းနိုင်ပါ။ စက်ထဲမှာ သိမ်းဖို့ ခွင့်ပြုပါ။'));}
    refreshReaderHint();
  }
  function readerHint(){
    const prefs=aiPrefs();
    return isExternal(prefs.provider)?'<p class="ta-google-hint">'+webHint(prefs.provider,webMode(prefs.provider,prefs)==='paste')+'</p>':'';
  }
  function refreshReaderHint(){
    const selector=document.querySelector('#reader-ai-provider');
    if(selector)selector.innerHTML=readerProviderOptions();
    const list=document.querySelector('#list');
    document.querySelectorAll('.ta-google-hint').forEach(el=>el.remove());
    if(list?.querySelector('[data-ask-ai]'))list.insertAdjacentHTML('beforebegin',readerHint());
  }
  function visitWeb(url){
    const tg=window.Telegram?.WebApp;
    if(tg?.initData&&typeof tg.openLink==='function'){
      try{tg.openLink(url);return;}catch{}
    }
    const link=document.createElement('a');link.href=url;link.rel='noreferrer';link.referrerPolicy='no-referrer';link.hidden=true;
    document.body.append(link);link.click();link.remove();
  }
  let copying=false;
  async function openExternal(item,prefs=aiPrefs(),status){
    const provider=prefs.provider,info=service(provider);
    if(!item?.cn||!Object.hasOwn(googleTasks,item.kind)||!info||copying)return;
    const question=provider==='google'?googleQuestion(item,prefs):teachingQuestion(item,prefs);
    const show=message=>{if(status)status.textContent=message;else toast(message);};
    if(webMode(provider,prefs)==='direct'){
      show(provider==='google'
        ? T('正在打开 Google AI，稍后可能需要确认搜索。','Google AI ဖွင့်နေပါတယ်။ ခဏနေရင် အတည်ပြုခိုင်းနိုင်ပါတယ်။')
        : T('正在打开 '+info.name+'，可能需要登录或手动发送。',info.name+' ဖွင့်နေပါတယ်။ Login လုပ်ဖို့၊ ကိုယ်တိုင်ပို့ဖို့ လိုနိုင်ပါတယ်။'));
      const url=new URL(info.direct);
      if(provider==='google')url.searchParams.set('udm','50');
      url.searchParams.set('q',question);
      visitWeb(url.href);
      return;
    }
    const route=location.href;
    copying=true;
    try{
      await navigator.clipboard.writeText(question);
    }catch{
      show(service(provider).direct
        ? T('无法复制，请在 AI 老师设置里改用「带问题打开」。','ကူးမရပါ။ AI ဆရာ ဆက်တင်မှာ မေးခွန်းနဲ့ဖွင့်ဖို့ ရွေးပါ။')
        : T('无法复制，请允许浏览器访问剪贴板后重试。','ကူးမရပါ။ ဘရောက်ဇာမှာ Clipboard ကို ခွင့်ပြုပြီး ပြန်စမ်းပါ။'));
      return;
    }finally{copying=false;}
    if(location.href!==route||document.hidden||(status&&!status.isConnected))return;
    show(T('问题已复制，请在 '+info.name+' 粘贴并发送。','မေးခွန်း ကူးပြီးပါပြီ။ '+info.name+' မှာ ကူးထည့်ပြီး ပို့ပါ။'));
    visitWeb(info.home);
  }
  function open(item){
    const prefs=aiPrefs();
    if(isExternal(prefs.provider)){
      if(!document.querySelector('dialog.ta-dialog[open]'))openExternal(item,prefs);
      return;
    }
    invoke('open',item);
  }
  function click(e){
    const btn=e.target.closest('[data-ask-ai],[data-tutor-settings]');if(!btn)return false;
    if(btn.hasAttribute('data-tutor-settings'))invoke('settings');
    else{const item=byId.get(btn.closest('article')?.dataset.item);if(item&&['phrases','words','grammar'].includes(item.kind))open(item);}
    return true;
  }
  window.loadTeacherChat=loadModule;
  return {practicalPrompt,askButton,settingsRow,click,open,openExternal,readerProvider,setReaderProvider,readerHint,refreshReaderHint,googleHint,webHint,webMode,webModes,isExternal,service,accountHint,externalProviders:Object.keys(externalServices)};
})();

// Keep the teacher's local practice list independent of paid lesson loading.
window.teacherCourses=()=>TALKAMI_PHRASES.groups.filter(g=>g.access==='free'&&g.items?.length).map(g=>({
  id:g.id,zh:g.zh,my:g.my,items:g.items.map(({id,cn,py,tr})=>({id,cn,py,tr}))
}));
