# Voice recorder implementation

Reference reviewed: Tinode Web, commit 36ac427, src/widgets/audio-recorder.jsx
and audio-player.jsx, Apache License 2.0. The Talkami implementation uses
the same general approach (PCM amplitude via Web Audio, bounded waveform
preview, native browser recording) with independently authored TypeScript and
its own UI. No Tinode runtime dependency or copied assets.

Tap to record and tap again to finish; hold 350 ms and release to finish,
or slide left by 65 CSS px and release to discard. Both paths require an
explicit send/confirm. Maximum duration 120 s and recorded size 4 MiB.
Opus is preferred at a requested 24 kbps mono; actual encoder and processing
constraints depend on the browser. Existing audio may show a seek bar until
its real waveform is decoded. No background download for private voices.
