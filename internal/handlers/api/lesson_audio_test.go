package api

import "testing"

func TestLessonAudioFormat(t *testing.T) {
	for data, want := range map[string]string{
		"RIFF0000WAVEfmt ": "wav",
		"OggS0000OpusHead": "ogg",
		"ID3abcdefghijk": "mp3",
		"\xff\xfb1234567890": "mp3",
		"\x1a\x45\xdf\xa3webmA_OPUS": "webm",
		"0000ftypM4A ": "m4a",
		"<html>invalid audio</html>": "",
		"": "",
	} {
		if ext, _ := audioFormat([]byte(data)); ext != want {
			t.Errorf("format %q = %q, want %q", data, ext, want)
		}
	}
}

func TestLessonAudioScope(t *testing.T) {
	key := "classroom/voice/7/ABCDEFGHIJKLMNOPQRSTUVWXYZ.webm"
	if !validAudioKey(key, 7, "voice") || validAudioKey(key, 8, "voice") ||
		validAudioKey(key, 7, "lesson") || validAudioKey(key+".html", 7, "voice") ||
		validAudioKey("classroom/voice/7/../"+key, 7, "voice") {
		t.Fatal("voice key scope mismatch")
	}
}
