package api

import (
	"encoding/json"
	"net/http"
	"regexp"
	"time"

	"bbs-go/internal/models"
	"bbs-go/internal/pkg/common"
	"bbs-go/internal/pkg/ginx"
	"bbs-go/internal/pkg/idcodec"
	"github.com/gin-gonic/gin"
	"github.com/mlogclub/simple/sqls"
)

// Protected by dmMu. Never persist SDP, device addresses or invitations.
var dmCalls = map[chan string]chan string{}
var callID = regexp.MustCompile("^[a-f0-9]{32}$")
var lastDial = map[int64]time.Time{}

type callPacket struct {
	ID    string `json:"id"`
	Kind  string `json:"kind"`
	Video bool   `json:"video"`
	SDP   string `json:"sdp,omitempty"`
	From  string `json:"from"`
	Name  string `json:"name"`
}

func (p callPacket) valid() bool {
	if !callID.MatchString(p.ID) {
		return false
	}
	switch p.Kind {
	case "invite", "accept", "end", "busy":
		return p.SDP == ""
	case "offer", "answer":
		return len(p.SDP) > 0 && len(p.SDP) <= 32768
	}
	return false
}

func dmCall(c *gin.Context) {
	u := common.GetCurrentUser(c)
	peer := idcodec.Decode(c.Query("peer"))
	var p callPacket
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 40960)
	if peer <= 0 || peer == u.Id || c.ShouldBindJSON(&p) != nil || !p.valid() {
		c.Status(400)
		return
	}
	p.From = idcodec.Encode(u.Id)
	p.Name = u.Nickname
	db := sqls.DB().WithContext(c.Request.Context())
	var threads []models.DirectThread
	if db.Where("(owner=? AND peer=?) OR (owner=? AND peer=?)", u.Id, peer, peer, u.Id).Find(&threads).Error != nil || len(threads) != 2 {
		c.Status(403)
		return
	}
	for _, t := range threads {
		if t.Blocked || (p.Kind == "invite" && t.Owner == peer && t.Muted) {
			c.Status(403)
			return
		}
	}
	for _, sender := range []int64{u.Id, peer} {
		var n models.DirectNote
		if db.Select("id").Where("pair=? AND sender=?", dmPair(u.Id, peer), sender).Take(&n).Error != nil {
			c.Status(403)
			return
		}
	}
	packet, _ := json.Marshal(p)
	if !deliverCall(u.Id, peer, p.Kind, string(packet)) {
		c.Status(409)
		return
	}
	ginx.WriteJSON(c, gin.H{"ok": true})
}

func deliverCall(from, to int64, kind, packet string) bool {
	dmMu.Lock()
	defer dmMu.Unlock()
	if kind == "invite" {
		now := time.Now()
		if now.Sub(lastDial[from]) < 10*time.Second {
			return false
		}
		if len(lastDial) >= presenceLimit {
			for k, v := range lastDial {
				if now.Sub(v) >= 10*time.Second {
					delete(lastDial, k)
				}
			}
			if len(lastDial) >= presenceLimit {
				return false
			}
		}
		lastDial[from] = now
	}
	sent := false
	for ch := range dmSubs[to] {
		select {
		case dmCalls[ch] <- packet:
			sent = true
		default:
		}
	}
	return sent
}
