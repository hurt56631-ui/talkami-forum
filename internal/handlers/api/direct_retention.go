package api

import (
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"bbs-go/internal/models"
	"github.com/mlogclub/simple/sqls"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	dmMediaLife = 72 * time.Hour
	dmTextLife  = 240 * time.Hour
	dmBatchSize = 128
)

var retentionOnce sync.Once

// Match the Asia/Shanghai deployment even on UTC-only container images.
var retentionZone = time.FixedZone("UTC+8", 8*60*60)

func nextDirectCleanup(now time.Time) time.Time {
	local := now.In(retentionZone)
	next := time.Date(local.Year(), local.Month(), local.Day(), 2, 30, 0, 0, retentionZone)
	if !next.After(now) {
		next = next.AddDate(0, 0, 1)
	}
	return next
}

// Start only after the database has been migrated. One worker per server.
func StartDirectRetention() {
	retentionOnce.Do(func() {
		go func() {
			for {
				time.Sleep(time.Until(nextDirectCleanup(time.Now())))
				now := time.Now()
				if err := purgeDirect(sqls.DB(), dmDir, now, func(id int64) { dmNotify(id, "update") }); err != nil {
					slog.Error("private message cleanup will retry next night", "error", err)
				}

			}
		}()
	})
}

func purgeDirect(db *gorm.DB, dir string, now time.Time, notify func(int64)) error {
	mediaCut, textCut := now.Add(-dmMediaLife).UnixMilli(), now.Add(-dmTextLife).UnixMilli()
	var lastTime, lastID int64
	var firstErr error
	for {
		var rows []models.DirectNote
		err := db.Select("id", "pair", "sent").Where("sent > 0 AND sent <= ? AND (sent <= ? OR media <> '')", mediaCut, textCut).
			Where("(sent > ? OR (sent = ? AND id > ?))", lastTime, lastTime, lastID).
			Order("sent ASC, id ASC").Limit(dmBatchSize).Find(&rows).Error
		if err != nil {
			return err
		}
		if len(rows) == 0 {
			return firstErr
		}
		groups := make(map[string][]int64)
		for _, n := range rows {
			groups[n.Pair] = append(groups[n.Pair], n.Id)
		}
		for pair, ids := range groups {
			var changed []int64
			err = db.Transaction(func(tx *gorm.DB) error {
				var sample models.DirectNote
				if err := tx.Select("sender", "recipient").Where("id IN ? AND pair = ?", ids, pair).Limit(1).Find(&sample).Error; err != nil {
					return err
				}
				a, b := sample.Sender, sample.Recipient
				if a == 0 || b == 0 || dmPair(a, b) != pair {
					return nil
				}
				var threads []models.DirectThread
				lock := clause.Locking{Strength: "UPDATE"}
				if err := tx.Clauses(lock).Where("(owner=? AND peer=?) OR (owner=? AND peer=?)", a, b, b, a).Order("owner").Find(&threads).Error; err != nil {
					return err
				}
				var notes []models.DirectNote
				if err := tx.Clauses(lock).Where("pair=? AND id IN ?", pair, ids).Find(&notes).Error; err != nil {
					return err
				}
				var remove, strip []int64
				expired := map[int64]int{}
				for _, n := range notes {
					if n.Sent <= 0 || n.Sent > mediaCut {
						continue
					}
					if n.Media != "" {
						// Never unlink outside the private chat directory. Keep the database
						// reference on failure so the next run can retry. Missing is idempotent.
						if filepath.Base(n.Media) != n.Media || !strings.HasPrefix(n.Media, "msg-") {
							firstErr = errors.New("invalid private media key")
							if n.Sent <= textCut && n.Body != "" {
								if err := tx.Model(&n).Update("body", "").Error; err != nil {
									return err
								}
							}
							continue
						}
						if err := os.Remove(filepath.Join(dir, n.Media)); err != nil && !errors.Is(err, os.ErrNotExist) {
							firstErr = errors.New("failed to remove private media")
							if n.Sent <= textCut && n.Body != "" {
								if err := tx.Model(&n).Update("body", "").Error; err != nil {
									return err
								}
							}
							continue
						}
					}
					if n.Sent <= textCut || (n.Media != "" && n.Body == "") {
						remove = append(remove, n.Id)
						expired[n.Sender]++
					} else if n.Media != "" {
						strip = append(strip, n.Id)
					}
				}
				if len(remove)+len(strip) == 0 {
					return nil
				}
				if len(strip) > 0 {
					if err := tx.Model(&models.DirectNote{}).Where("id IN ?", strip).Updates(map[string]any{"media": "", "mime": ""}).Error; err != nil {
						return err
					}
				}
				for _, t := range threads {
					changes := map[string]any{"revision": gorm.Expr("revision + 1")}
					if len(remove) > 0 {
						// Only the newest Unread visible incoming rows are still unread.
						if t.Unread > 0 {
							unread := tx.Model(&models.DirectNote{}).Select("id").Where("pair=? AND recipient=? AND recipient_hidden=? AND id>?", pair, t.Owner, false, t.Cleared).Order("id DESC").Limit(int(t.Unread))
							var gone int64
							if err := tx.Table("(?) AS unseen", unread).Where("id IN ?", remove).Count(&gone).Error; err != nil {
								return err
							}
							changes["unread"] = t.Unread - gone
						}
						for _, id := range remove {
							if id != t.LastNote {
								continue
							}
							var prev []int64
							if err := dmVisible(tx.Model(&models.DirectNote{}), t.Owner, t.Cleared).Where("pair=? AND id NOT IN ?", pair, remove).Order("id DESC").Limit(1).Pluck("id", &prev).Error; err != nil {
								return err
							}
							changes["last_note"] = int64(0)
							if len(prev) > 0 {
								changes["last_note"] = prev[0]
							}
							break
						}
						changes["expired_sent"] = min(3, t.ExpiredSent+expired[t.Owner])
					}
					if err := tx.Model(&models.DirectThread{}).Where("owner=? AND peer=?", t.Owner, t.Peer).Updates(changes).Error; err != nil {
						return err
					}
					changed = append(changed, t.Owner)
				}
				if len(remove) == 0 {
					return nil
				}
				if err := tx.Model(&models.DirectNote{}).Where("pair=? AND reply_id IN ?", pair, remove).Update("reply_id", 0).Error; err != nil {
					return err
				}
				return tx.Unscoped().Where("pair=? AND id IN ?", pair, remove).Delete(&models.DirectNote{}).Error
			})
			if err != nil {
				firstErr = err
				continue
			}
			if notify != nil {
				for _, id := range changed {
					notify(id)
				}
			}
		}
		last := rows[len(rows)-1]
		lastTime, lastID = last.Sent, last.Id
		if len(rows) < dmBatchSize {
			return firstErr
		}
		time.Sleep(20 * time.Millisecond)
	}
}
