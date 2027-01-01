package api

import (
	"crypto/ed25519"
	"encoding/base64"
	"net/url"
	"testing"
)

func TestTelegramProof(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(nil)
	user := `{"id":42,"first_name":"小 明"}`
	sig := ed25519.Sign(priv, []byte("777:WebAppData\nauth_date=1000\nuser="+user))
	raw := "user=" + url.QueryEscape(user) + "&auth_date=1000&hash=x&signature=" + base64.RawURLEncoding.EncodeToString(sig)
	if u, ok := verifyTelegram(raw, "777", 1001, pub); !ok || u.ID != 42 {
		t.Fatal("valid proof rejected")
	}
	for _, bad := range []string{raw + "&user=x", raw + "&foo=bar", raw + "&auth_date=1000", ""} {
		if _, ok := verifyTelegram(bad, "777", 1001, pub); ok {
			t.Fatal("accepted invalid payload")
		}
	}
	for _, now := range []int64{500, 1301} {
		if _, ok := verifyTelegram(raw, "777", now, pub); ok {
			t.Fatal("stale or future")
		}
	}
	if _, ok := verifyTelegram(raw, "778", 1001, pub); ok {
		t.Fatal("wrong bot")
	}
}

func TestTelegramWebViewOrigin(t *testing.T) {
	for _, test := range []struct {
		site, origin string
		want         bool
	}{
		{"same-origin", "", true}, {"", "https://talkami.example", true}, {"", "", false}, {"", "http://talkami.example", false}, {"cross-site", "https://talkami.example", false}, {"", "https://talkami.example.evil.test", false},
	} {
		if telegramOrigin(test.site, test.origin, "talkami.example") != test.want {
			t.Fatal(test)
		}
	}
}
