package api

import (
	"bbs-go/internal/handlers/render"
	"bbs-go/internal/models"
	"bbs-go/internal/models/constants"
	"bbs-go/internal/pkg/common"
	"bbs-go/internal/pkg/ginx"
	"bbs-go/internal/pkg/idcodec"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"github.com/gin-gonic/gin"
	"github.com/mlogclub/simple/common/dates"
	"github.com/mlogclub/simple/sqls"
	"gorm.io/gorm"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"
)

type telegramIdentity struct {
	ID    int64  `json:"id"`
	First string `json:"first_name"`
	Last  string `json:"last_name"`
	Photo string `json:"photo_url"`
}

// https://core.telegram.org/bots/webapps#validating-data-for-third-party-use
func verifyTelegram(raw, bot string, now int64, key ed25519.PublicKey) (telegramIdentity, bool) {
	var u telegramIdentity
	v, err := url.ParseQuery(raw)
	if err != nil {
		return u, false
	}
	ts, err := strconv.ParseInt(v.Get("auth_date"), 10, 64)
	if err != nil || ts < now-300 || ts > now+30 {
		return u, false
	}
	fields := []string{}
	for k, vs := range v {
		if len(vs) != 1 || k == "" || strings.ContainsAny(k, "=\r\n") || strings.ContainsAny(vs[0], "\r\n") {
			return u, false
		}
		if k != "signature" && k != "hash" {
			fields = append(fields, k+"="+vs[0])
		}
	}
	sort.Strings(fields)
	sig, err := base64.RawURLEncoding.DecodeString(strings.TrimRight(v.Get("signature"), "="))
	if err != nil || !ed25519.Verify(key, []byte(bot+":WebAppData\n"+strings.Join(fields, "\n")), sig) {
		return u, false
	}
	if json.Unmarshal([]byte(v.Get("user")), &u) != nil || u.ID <= 0 {
		return u, false
	}
	return u, true
}

// Older WebViews may omit Fetch Metadata. Still require an exact HTTPS origin.
func telegramOrigin(site, origin, host string) bool {
	if site != "" {
		return site == "same-origin"
	}
	return host != "" && strings.EqualFold(origin, "https://"+host)
}

func LoginTelegram(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if c.GetHeader("X-Talkami-Mini") != "1" || !telegramOrigin(c.GetHeader("Sec-Fetch-Site"), c.GetHeader("Origin"), c.Request.Host) {
		c.Status(403)
		return
	}
	bot := strings.TrimSpace(os.Getenv("TELEGRAM_BOT_ID"))
	if id, e := strconv.ParseInt(bot, 10, 64); e != nil || id <= 0 {
		c.Status(503)
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 16384)
	var req struct {
		Data string
		Bind string
	}
	if c.ShouldBindJSON(&req) != nil {
		c.Status(400)
		return
	}
	key, _ := hex.DecodeString("e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d")
	if v, _ := url.ParseQuery(req.Data); v.Get("signature") == "" {
		c.Status(422)
		return
	}
	profile, ok := verifyTelegram(req.Data, bot, time.Now().Unix(), key)
	if !ok {
		c.Status(401)
		return
	}
	me := common.GetCurrentUserID(c)
	open := strconv.FormatInt(profile.ID, 10)
	name := []rune(strings.TrimSpace(profile.First + " " + profile.Last))
	if len(name) > 16 {
		name = name[:16]
	}
	if len(name) == 0 {
		name = []rune("Telegram")
	}
	avatar := ""
	if a, e := url.Parse(profile.Photo); e == nil && a.Scheme == "https" && a.Host == "t.me" && a.User == nil && strings.HasPrefix(a.Path, "/i/userpic/") && len(profile.Photo) <= 500 {
		avatar = profile.Photo
	}
	var user models.User
	var link models.ThirdUser
	confirm := false
	err := sqls.DB().WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		e := tx.Where("third_type=? AND open_id=?", "telegram", open).Take(&link).Error
		if e == nil {
			if me != 0 && me != link.UserId {
				return errors.New("different account")
			}
			return tx.Where("id=?", link.UserId).Take(&user).Error
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		now := dates.NowTimestamp()
		if me != 0 {
			if req.Bind != idcodec.Encode(me) {
				confirm = true
				return nil
			}
			if e := tx.Where("id=? AND status=?", me, constants.StatusOk).Take(&user).Error; e != nil {
				return e
			}
		} else {
			if req.Bind != "" {
				return errors.New("session changed")
			}
			user = models.User{Nickname: string(name), Avatar: avatar, Status: constants.StatusOk, CreateTime: now, UpdateTime: now}
			if e := tx.Create(&user).Error; e != nil {
				return e
			}
		}
		return tx.Create(&models.ThirdUser{UserId: user.Id, ThirdType: "telegram", OpenId: open, Nickname: string(name), Avatar: avatar, CreateTime: now, UpdateTime: now}).Error
	})
	if err != nil {
		c.Status(409)
		return
	}
	if confirm {
		ginx.WriteJSON(c, gin.H{"confirm": true, "name": string(name), "account": idcodec.Encode(me)})
		return
	}
	if me != 0 {
		ginx.WriteJSON(c, gin.H{"existing": true})
		return
	}
	ginx.WriteJSON(c, render.BuildLoginSuccess(c, &user, ""))
}
