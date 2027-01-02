package api

import (
	"bbs-go/internal/models"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestDirectRetention(t *testing.T) {
	db := setupTopicHandlerCategoryTestDB(t)
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	check(db.AutoMigrate(&models.DirectNote{}, &models.DirectThread{}, &models.PartnerProfile{}))
	dir := t.TempDir()
	now := time.Now()
	pair := dmPair(1, 2)
	add := func(age time.Duration, body, key string) int64 {
		n := models.DirectNote{Pair: pair, Sender: 1, Recipient: 2, Sent: now.Add(-age).UnixMilli(), Body: body, Media: key}
		if key != "" {
			n.Mime = "audio/webm"
			check(os.WriteFile(filepath.Join(dir, key), []byte("media"), 0600))
		}
		check(db.Create(&n).Error)
		return n.Id
	}
	for i := 0; i < dmBatchSize+1; i++ {
		add(dmTextLife, "old", "")
	}
	mixed := add(dmMediaLife, "keep", "msg-mixed")
	audio := add(dmMediaLife, "", "msg-old")
	check(db.Create(&[]models.DirectThread{{Owner: 1, Peer: 2, LastNote: audio, Pinned: true}, {Owner: 2, Peer: 1, LastNote: audio, Unread: 2, Blocked: true}}).Error)
	check(purgeDirect(db, dir, now, nil))
	var notes []models.DirectNote
	check(db.Unscoped().Find(&notes).Error)
	if len(notes) != 1 || notes[0].Body != "keep" || notes[0].Media != "" || notes[0].Mime != "" {
		t.Fatal(notes)
	}
	files, err := os.ReadDir(dir)
	check(err)
	if len(files) != 0 {
		t.Fatal(files)
	}
	var threads []models.DirectThread
	check(db.Order("owner").Find(&threads).Error)
	if len(threads) != 2 || threads[0].LastNote != mixed || threads[1].LastNote != mixed || threads[1].Unread != 1 || !threads[0].Pinned || !threads[1].Blocked {
		t.Fatal(threads)
	}
	for i, want := range []int{0, -1} {
		got, _, err := dmStrangerState(db, int64(i+1), int64(2-i))
		check(err)
		if got != want {
			t.Fatal(got)
		}
	}
	add(dmMediaLife-time.Millisecond, "", "msg-new")
	check(purgeDirect(db, dir, now, nil))
	_, err = os.Stat(filepath.Join(dir, "msg-new"))
	check(err)
	check(purgeDirect(db, dir, now.Add(dmTextLife-dmMediaLife), nil))
	check(db.Unscoped().Find(&notes).Error)
	if len(notes) != 0 {
		t.Fatal(notes)
	}
	id := add(dmTextLife, "expired", "msg-retry")
	path := filepath.Join(dir, "msg-retry")
	check(os.Remove(path))
	check(os.Mkdir(path, 0700))
	check(os.WriteFile(filepath.Join(path, "block"), nil, 0600))
	if purgeDirect(db, dir, now, nil) == nil {
		t.Fatal("expected unlink failure")
	}
	var pending models.DirectNote
	check(db.First(&pending, id).Error)
	if pending.Media == "" || pending.Body != "" {
		t.Fatal(pending)
	}
	check(os.Remove(filepath.Join(path, "block")))
	check(os.Remove(path))
	check(purgeDirect(db, dir, now, nil))
	check(db.Unscoped().Find(&notes).Error)
	if len(notes) != 0 {
		t.Fatal(notes)
	}
}

func TestNextDirectCleanup(t *testing.T) {
	target := time.Date(2027, 1, 1, 18, 30, 0, 0, time.UTC)
	for _, d := range []time.Duration{-23 * time.Hour, -time.Second, 0, time.Second, 23 * time.Hour} {
		now := target.Add(d)
		want := target
		if d >= 0 {
			want = want.AddDate(0, 0, 1)
		}
		if got := nextDirectCleanup(now); !got.Equal(want) {
			t.Fatalf("after %v: got %v want %v", now, got, want)
		}
	}
}
