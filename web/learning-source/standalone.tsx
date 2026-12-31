import React, { useEffect, useRef } from 'react';
import {createRoot} from 'react-dom/client';
import './telegram_miniapp.css';
import './telegram_product_polish.css';
import './talkami_telegram_learning_v9.css';
import TelegramWordLearning from './TelegramWordLearning';
import TelegramPinyinLearning, { type PinyinGroupKey } from './TelegramPinyinLearning';
import { writeTelegramUILanguage, useTelegramUILanguage, uiText } from './TelegramUILanguage';
import { PINYIN_INITIALS, PINYIN_FINALS, PINYIN_SYLLABLES, PINYIN_TONES } from './TelegramPinyinData';
import { stopLearningSpeech } from './TelegramLearningContent';
import { stopRecordedWordAudio } from './TelegramWordAudio';
import { setBrowserRouterActive } from './TalkamiBrowserRoutes';
import './standalone.css';

const params = new URLSearchParams(location.search);
const mode = ['library','pack','pinyin','favorites'].includes(params.get('mode') || '') ? params.get('mode')! : 'library';
const groups: PinyinGroupKey[] = ['initials','finals','whole','tones'];
const selectedGroup = groups.includes(params.get('group') as PinyinGroupKey) ? params.get('group') as PinyinGroupKey : 'initials';
const packID = params.get('pack') || '';
const wordID = /^\d{1,12}$/.test(params.get('word')||'') ? params.get('word')! : '';
const lang = params.get('lang') === 'zh' ? 'zh' : 'my';
writeTelegramUILanguage(lang);
setBrowserRouterActive(false);
document.documentElement.dataset.wordMode = mode;
function notify(action: string, value?: string) {
  if (window.parent !== window) {
    window.parent.postMessage({source:'talkami-word-ui',action,value},location.origin);
  } else {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('lang',lang);
    if (action === 'pack') {url.searchParams.set('mode','pack');url.searchParams.set('pack',value || '');}
    if (action === 'pinyin') {url.searchParams.set('mode','pinyin');url.searchParams.set('group',value || 'initials');}
    if (action === 'back' && mode === 'favorites') {location.href='/#me';return;}
    if (action === 'home') {location.href='/#words';return;}
    location.href=url.toString();
  }
}
function PinyinEntry() {
  const l = useTelegramUILanguage();
  const L=(z:string,m:string)=>uiText(l,z,m);
  const items: [PinyinGroupKey,string,string,string,number][] = [
    ['initials','声母','ဗျည်း','b p m f',PINYIN_INITIALS.length],
    ['finals','韵母','သရ','a o e',PINYIN_FINALS.length],
    ['whole','整体认读','တစ်လုံးတည်းဖတ်','zhi chi',PINYIN_SYLLABLES.length],
    ['tones','声调','အသံအတက်အကျ','ā á ǎ à',PINYIN_TONES.length]
  ];
  return <section className="standalone-pinyin-entry" aria-label={L('拼音','ပင်ယင်')}>
    <h2 className="tg-word-category-group-title">{L('拼音','ပင်ယင်')}</h2>
    <div className="standalone-pinyin-grid">{items.map(([id,zh,my,mark,n])=><button key={id} type="button" data-pinyin-group={id} onClick={()=>notify('pinyin',id)}>
      <span className="standalone-pinyin-mark">{mark}</span><strong>{L(zh,my)}</strong><small>{n}</small>
    </button>)}</div>
  </section>;
}
function App(){
  const language=useTelegramUILanguage();
  const L=(z:string,m:string)=>uiText(language,z,m);
  const backRef=useRef<(()=>boolean)|null>(null);
  const goBack=()=>notify('back');
  const handleBack=()=>{if(!backRef.current?.())goBack()};
  useEffect(()=>{
    const onMessage=(e:MessageEvent)=>{if(e.origin!==location.origin||e.source!==window.parent||e.data?.source!=='talkami-host')return;if(e.data.action==='pause'){stopLearningSpeech();stopRecordedWordAudio();return;}
      if(e.data.action==='back')handleBack();
    };
    const home=()=>notify('home');
    const onKey=(e:KeyboardEvent)=>{if(mode==='pinyin'&&e.key==='Escape'){e.preventDefault();goBack();}};
    window.addEventListener('keydown',onKey);
    const cleanupAudio=()=>{stopLearningSpeech();stopRecordedWordAudio()};
    window.addEventListener('message',onMessage);window.addEventListener('talkami:learning-go-home',home);
    window.addEventListener('pagehide',cleanupAudio);
    return ()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('message',onMessage);window.removeEventListener('talkami:learning-go-home',home);window.removeEventListener('pagehide',cleanupAudio);cleanupAudio()};
  },[]);
  return <div className={'tg-shell tg-shell-web standalone-shell'+(mode==='library'?' is-library':' is-detail')}>
    {mode!=='library'&&<header className="standalone-back-bar"><button type="button" onClick={handleBack} aria-label={L('返回','ပြန်သွားရန်')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><span>{mode==='favorites'?L('收藏的单词','သိမ်းထားသော ဝေါဟာရ'):mode==='pinyin'?L('拼音','ပင်ယင်'):''}</span></header>}
    <section className="tg-shell-content tg-shell-content-learn standalone-content">
      {mode==='pinyin'?<TelegramPinyinLearning initialGroup={selectedGroup} onBack={goBack}/>:
        <TelegramWordLearning onBack={goBack} favoritesOnly={mode==='favorites'} initialPackID={mode==='pack'?packID:undefined} initialWordID={mode==='pack'?wordID:undefined}
          catalogHeader={mode==='library'?<PinyinEntry/>:undefined}
          registerBackHandler={handler=>{backRef.current=handler}}
          onSelectPack={id=>notify('pack',id)} onAskTutor={window.parent!==window?value=>window.parent.postMessage({source:'talkami-word-ui',action:'tutor',value},location.origin):undefined}/>}
    </section>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);

