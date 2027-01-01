package api

import (
 "strings"
 "time"

 "bbs-go/internal/models"
 "bbs-go/internal/models/constants"
 "bbs-go/internal/pkg/common"
 "bbs-go/internal/pkg/ginx"
 "bbs-go/internal/pkg/idcodec"
 "github.com/gin-gonic/gin"
 "github.com/mlogclub/simple/sqls"
)

const presenceLimit = 4096
const presenceRetention = 24*time.Hour

// Guarded by the existing SSE subscription mutex. No database writes.
var dmLastSeen = map[int64]time.Time{}

// Called with dmMu held, only when the last connection closes.
func dmRememberSeen(id int64, now time.Time) {
 if len(dmLastSeen)>=presenceLimit {
  var oldestID int64
  oldest:=now
  for key,seen:=range dmLastSeen {
   if now.Sub(seen)>=presenceRetention {delete(dmLastSeen,key);continue}
   if seen.Before(oldest) {oldest,oldestID=seen,key}
  }
  if len(dmLastSeen)>=presenceLimit {if oldestID==0{return};delete(dmLastSeen,oldestID)}
 }
 dmLastSeen[id]=now
}

type dmPresenceState struct {
 Online bool `json:"online"`
 LastActive int64 `json:"lastActive,omitempty"`
}

func dmOnlineIDs() []int64 {
 dmMu.Lock()
 defer dmMu.Unlock()
 ids:=make([]int64,0,len(dmSubs))
 for id,subs:=range dmSubs {if len(subs)>0 {ids=append(ids,id)}}
 return ids
}

// Only callers which checked show_presence and blocking may expose this.
func dmPresenceFor(ids []int64) map[int64]dmPresenceState {
 dmMu.Lock()
 defer dmMu.Unlock()
 result:=make(map[int64]dmPresenceState,len(ids))
 now:=time.Now()
 for _,id:=range ids {
  state:=dmPresenceState{Online:len(dmSubs[id])>0}
  if !state.Online {if seen,ok:=dmLastSeen[id];ok&&now.Sub(seen)<presenceRetention {state.LastActive=seen.Truncate(time.Minute).UnixMilli()}}
  result[id]=state
 }
 return result
}

func dmPresence(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 keys:=strings.Split(c.Query("ids"),",")
 if len(keys)>24 {c.Status(400);return}
 ids:=make([]int64,0,len(keys))
 for _,key:=range keys {id:=idcodec.Decode(key);if id>0&&id!=me {ids=append(ids,id)}}
 rows:=map[string]dmPresenceState{}
 if len(ids)==0 {ginx.WriteJSON(c,rows);return}
 var profiles []models.PartnerProfile
 if sqls.DB().Where("user_id IN ? AND visible = ? AND show_presence = ?",ids,true,true).Find(&profiles).Error!=nil {c.Status(500);return}
 blocked,err:=dmBlockedUsers(me,ids)
 if err!=nil {c.Status(500);return}
 users,err:=dmBatchUsers(ids)
 if err!=nil {c.Status(500);return}
 states:=dmPresenceFor(ids)
 for _,p:=range profiles {
  u,ok:=users[p.UserID]
  if ok&&!blocked[p.UserID]&&u.Status==constants.StatusOk&&!u.IsForbidden(){rows[idcodec.Encode(p.UserID)]=states[p.UserID]}
 }
 ginx.WriteJSON(c,rows)
}
