import React, { useEffect, useRef, useState } from 'react';
import {
  LearningWord,
  speakChineseChild,
  speakPhraseLearningText,
  stopLearningSpeech,
  unlockLearningAudio,
} from './TelegramLearningContent';
import { uiText, useTelegramUILanguage } from './TelegramUILanguage';
import { playRecordedWordAudio, playRecordingThenSpeech, stopRecordedWordAudio } from './TelegramWordAudio';

type Props = {
  open: boolean;
  word?: LearningWord | null;
  phrase?: { text: string; pinyin?: string } | null;
  phraseRate?: number;
  onClose: () => void;
};

export function WordPronunciationCompareIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 9v6M9 6v12M13 8v8M17 5v14M21 9v6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 10v4h3.7l4.6 3.6V6.4L8.2 10H4.5Z" fill="currentColor" />
      <path d="M16 9c1 .8 1.6 1.7 1.6 3s-.6 2.2-1.6 3M18.7 6.8c1.7 1.4 2.7 3.1 2.7 5.2s-1 3.8-2.7 5.2" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
    </svg>
  );
}

function RecordIcon({ recording }: { recording: boolean }) {
  return recording ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="7" y="7" width="10" height="10" rx="2.2" fill="currentColor" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="9" y="3.5" width="6" height="10.5" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M6 11.5a6 6 0 0 0 12 0M12 18v2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PlayIcon({ playing }: { playing: boolean }) {
  return playing ? (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 6v12M16 6v12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8.5 6.8v10.4L17 12 8.5 6.8Z" fill="currentColor" />
    </svg>
  );
}

export default function TelegramWordPronunciationCompare({ open, word, phrase, phraseRate = 0.85, onClose }: Props) {
  const uiLanguage = useTelegramUILanguage();
  const L = (zh: string, my: string) => uiText(uiLanguage, zh, my);
  const targetText = phrase?.text || word?.hanzi || '';
  const targetPinyin = phrase?.pinyin || word?.pinyin || '';
  const [recording, setRecording] = useState(false);
  const [recordedURL, setRecordedURL] = useState('');
  const [recordedPlaying, setRecordedPlaying] = useState(false);
  const [originalPlaying, setOriginalPlaying] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recordedURLRef = useRef('');
  const discardRef = useRef(false);
  const sourceRunRef = useRef(0);

  const releaseStream = () => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) stream.getTracks().forEach((track) => { try { track.stop(); } catch (_) { /* noop */ } });
    recorderRef.current = null;
  };

  const clearRecording = () => {
    try { audioRef.current?.pause(); } catch (_) { /* noop */ }
    setRecordedPlaying(false);
    const previous = recordedURLRef.current;
    recordedURLRef.current = '';
    setRecordedURL('');
    setSeconds(0);
    if (previous) {
      try { URL.revokeObjectURL(previous); } catch (_) { /* noop */ }
    }
  };

  const stopRecording = (discard = false) => {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    discardRef.current = discard;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch (_) { /* noop */ }
    } else {
      releaseStream();
    }
    setRecording(false);
  };

  const stopEverything = (discardRecording = false) => {
    sourceRunRef.current += 1;
    stopLearningSpeech();
    stopRecordedWordAudio();
    setOriginalPlaying(false);
    if (recording || recorderRef.current?.state === 'recording') stopRecording(discardRecording);
    try { audioRef.current?.pause(); } catch (_) { /* noop */ }
    setRecordedPlaying(false);
  };

  const playOriginal = async () => {
    if (!targetText || recording) return;
    const runID = sourceRunRef.current + 1;
    sourceRunRef.current = runID;
    unlockLearningAudio();
    try { audioRef.current?.pause(); } catch (_) { /* noop */ }
    setRecordedPlaying(false);
    stopLearningSpeech();
    stopRecordedWordAudio();
    setOriginalPlaying(true);
    try {
      if (phrase?.text) {
        // Phrase audio uses the exact same cached 5000-sentence recording/TTS
        // pipeline as the reader, rather than the word-only recording index.
        const played = await speakPhraseLearningText(phrase.text, phraseRate);
        if (!played && sourceRunRef.current === runID) {
          setError(L('标准音暂时无法播放', 'မူရင်းအသံ ယာယီ ဖွင့်မရပါ'));
        }
      } else if (word) {
        const played = await playRecordingThenSpeech(
          () => playRecordedWordAudio(word, 0.85),
          () => speakChineseChild(word.hanzi, 0.85),
          () => sourceRunRef.current === runID,
        );
        if (!played && sourceRunRef.current === runID) setError(L('标准音暂时无法播放', 'မူရင်းအသံ ယာယီ ဖွင့်မရပါ'));
      }
    } finally {
      if (sourceRunRef.current === runID) setOriginalPlaying(false);
    }
  };

  const startRecording = async () => {
    if (!targetText) return;
    sourceRunRef.current += 1;
    stopLearningSpeech();
    stopRecordedWordAudio();
    setOriginalPlaying(false);
    clearRecording();
    setError('');

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(L('当前环境不支持录音', 'လက်ရှိစနစ်တွင် အသံဖမ်းခြင်း မပံ့ပိုးပါ'));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;
      setSeconds(0);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        if (timerRef.current != null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRecording(false);
        releaseStream();
        const discard = discardRef.current;
        discardRef.current = false;
        const blob = new Blob(chunksRef.current, { type: chunksRef.current[0]?.type || 'audio/webm' });
        chunksRef.current = [];
        if (discard) return;
        if (!blob.size) {
          setError(L('录音太短，请重试', 'အသံဖမ်းချိန်တိုလွန်းသည်။ ထပ်စမ်းပါ'));
          return;
        }
        const url = URL.createObjectURL(blob);
        recordedURLRef.current = url;
        setRecordedURL(url);
      };

      recorder.start();
      setRecording(true);
      // Keep recorder stop outside React state updaters, which may be
      // re-evaluated during development or concurrent scheduling.
      let elapsedSeconds = 0;
      timerRef.current = window.setInterval(() => {
        elapsedSeconds += 1;
        setSeconds(elapsedSeconds);
        if (elapsedSeconds >= (phrase?.text ? 15 : 8)) stopRecording();
      }, 1000);
    } catch (err: any) {
      releaseStream();
      setRecording(false);
      setError(err?.message || L('无法使用麦克风', 'မိုက်ခရိုဖုန်း အသုံးမပြုနိုင်ပါ'));
    }
  };

  const playRecording = async () => {
    if (!recordedURL) return;
    sourceRunRef.current += 1;
    stopLearningSpeech();
    stopRecordedWordAudio();
    setOriginalPlaying(false);
    try {
      if (!audioRef.current) audioRef.current = new Audio();
      const audio = audioRef.current;
      if (recordedPlaying) {
        audio.pause();
        setRecordedPlaying(false);
        return;
      }
      audio.pause();
      audio.src = recordedURL;
      audio.currentTime = 0;
      audio.onplay = () => setRecordedPlaying(true);
      audio.onpause = () => setRecordedPlaying(false);
      audio.onended = () => setRecordedPlaying(false);
      await audio.play();
    } catch (_) {
      setRecordedPlaying(false);
      setError(L('录音回放失败', 'အသံဖမ်းထားတာ ပြန်ဖွင့်မရပါ'));
    }
  };

  const close = () => {
    stopEverything(true);
    clearRecording();
    setError('');
    onClose();
  };

  useEffect(() => () => {
    sourceRunRef.current += 1;
    stopLearningSpeech();
    stopRecordedWordAudio();
    if (timerRef.current != null) window.clearInterval(timerRef.current);
    const recorder = recorderRef.current;
    if (recorder) {
      discardRef.current = true;
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try { recorder.stop(); } catch (_) { /* noop */ }
      }
    }
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) stream.getTracks().forEach((track) => { try { track.stop(); } catch (_) { /* noop */ } });
    recorderRef.current = null;
    try { audioRef.current?.pause(); } catch (_) { /* noop */ }
    if (recordedURLRef.current) {
      try { URL.revokeObjectURL(recordedURLRef.current); } catch (_) { /* noop */ }
      recordedURLRef.current = '';
    }
  }, []);

  if (!open || !targetText) return null;

  const statusText = recording
    ? L('录音中', 'အသံဖမ်းနေသည်') + ' · 00:' + String(seconds).padStart(2, '0')
    : recordedURL
      ? L('已录好，可以反复听标准音和自己的录音', 'အသံဖမ်းပြီးပါပြီ။ မူရင်းအသံနဲ့ ကိုယ့်အသံကို ထပ်ခါတလဲလဲ နားထောင်နိုင်ပါတယ်')
      : L('听一遍，再录一遍', 'တစ်ခါနားထောင်ပြီး တစ်ခါလိုက်ဖတ်ဖမ်းပါ');

  return (
    <div className="tg-word-pronunciation-overlay" role="dialog" aria-modal="true" aria-label={L('发音对比', 'အသံထွက် နှိုင်းယှဉ်')} onClick={close}>
      <section className="tg-word-pronunciation-panel" onClick={(event) => event.stopPropagation()}>
        <header>
          <div>
            <strong>{L('发音对比', 'အသံထွက် နှိုင်းယှဉ်')}</strong>
            <span>{L('标准音 → 录自己 → 反复对比', 'မူရင်းအသံ → ကိုယ့်အသံဖမ်း → ထပ်ခါတလဲလဲ နှိုင်းယှဉ်')}</span>
          </div>
          <button type="button" onClick={close} aria-label={L('关闭', 'ပိတ်ရန်')}>×</button>
        </header>

        <div className="tg-word-pronunciation-target">
          <strong>{targetText}</strong>
          {targetPinyin && <span>{targetPinyin}</span>}
        </div>

        <div className="tg-word-pronunciation-status">{statusText}</div>

        <div className="tg-word-pronunciation-actions">
          <button type="button" className={originalPlaying ? 'is-active' : ''} onClick={() => { void playOriginal(); }} disabled={recording}>
            <SpeakerIcon />
            <span>{L('标准音', 'မူရင်းအသံ')}</span>
          </button>

          <button
            type="button"
            className={'is-primary' + (recording ? ' is-recording' : '') + (recordedPlaying ? ' is-playing' : '')}
            onClick={() => {
              if (recording) stopRecording();
              else if (recordedURL) void playRecording();
              else void startRecording();
            }}
          >
            {recordedURL && !recording ? <PlayIcon playing={recordedPlaying} /> : <RecordIcon recording={recording} />}
            <span>
              {recording
                ? L('结束', 'ရပ်ရန်')
                : recordedURL
                  ? (recordedPlaying ? L('暂停', 'ခဏရပ်') : L('我的录音', 'ကိုယ့်အသံ'))
                  : L('录音', 'အသံဖမ်း')}
            </span>
          </button>

          <button type="button" disabled={!recordedURL || recording} onClick={clearRecording}>
            <span className="tg-word-pronunciation-refresh" aria-hidden="true">↻</span>
            <span>{L('重录', 'ပြန်ဖမ်း')}</span>
          </button>
        </div>

        {error && <div className="tg-word-pronunciation-error">{error}</div>}
      </section>
    </div>
  );
}
