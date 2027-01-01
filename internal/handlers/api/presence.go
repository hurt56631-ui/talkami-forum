package api

import (
    "container/list"
    "sort"
    "strings"
    "time"

    "bbs-go/internal/models"
    "bbs-go/internal/models/constants"
    "bbs-go/internal/pkg/common"
    "bbs-go/internal/pkg/ginx"
    "bbs-go/internal/pkg/idcodec"
    "github.com/gin-gonic/gin"
    "github.com/mlogclub/simple/sqls"
    "gorm.io/gorm"
)

const presenceLimit = 4096
const presenceRetention = 24*time.Hour

// Protected by dmMu. A disconnect never scans the entire map under the SSE lock.
type dmVisit struct {
    id int64
    at time.Time
}
type dmVisits struct {
    order list.List
    byID map[int64]*list.Element
}

var dmLastSeen = &dmVisits{byID: make(map[int64]*list.Element)}
var dmOnlineSnapshot []int64

func dmRememberSeen(id int64, now time.Time) {
    visits := dmLastSeen
    if entry := visits.byID[id]; entry != nil {
        visits.order.Remove(entry)
    }
    visits.byID[id] = visits.order.PushBack(dmVisit{id, now})
    for first := visits.order.Front(); first != nil; first = visits.order.Front() {
        visit := first.Value.(dmVisit)
        if len(visits.byID) <= presenceLimit && now.Sub(visit.at) < presenceRetention {
            break
        }
        visits.order.Remove(first)
        delete(visits.byID, visit.id)
    }
}

type dmPresenceState struct {
    Online bool `json:"online"`
    LastActive int64 `json:"lastActive,omitempty"`
}

// Immutable snapshots are shared across concurrent directory requests. Membership
// changes invalidate the slice, never mutate it while a SQL query is using it.
func dmOnlineIDs() []int64 {
    dmMu.Lock()
    if dmOnlineSnapshot != nil {
        ids := dmOnlineSnapshot
        dmMu.Unlock()
        return ids
    }
    ids := make([]int64, 0, len(dmSubs))
    for id, subs := range dmSubs {
        if len(subs)>0 { ids=append(ids,id) }
    }
    sort.Slice(ids,func(i,j int)bool{return ids[i]<ids[j]})
    dmOnlineSnapshot = ids
    dmMu.Unlock()
    return ids
}

func onlineBefore(ids []int64, before int64) []int64 {
    if before<=0 {return ids}
    return ids[:sort.Search(len(ids),func(i int)bool{return ids[i]>=before})]
}

// Callers check directory visibility, opt-in, account status and both block directions.
func dmPresenceFor(ids []int64) map[int64]dmPresenceState {
    result := make(map[int64]dmPresenceState,len(ids))
    now := time.Now()
    dmMu.Lock()
    defer dmMu.Unlock()
    for _, id := range ids {
        state := dmPresenceState{Online:len(dmSubs[id])>0}
        if entry:=dmLastSeen.byID[id]; !state.Online && entry!=nil {
            seen:=entry.Value.(dmVisit).at
            if now.Sub(seen)<presenceRetention {state.LastActive=seen.Truncate(time.Minute).UnixMilli()}
        }
        result[id]=state
    }
    return result
}

// One bounded SQL statement. Never read a password, avatar, intro or private
// account field to decide whether to display a green dot.
func dmAllowedPresence(db *gorm.DB, me int64, ids []int64) ([]int64,error) {
    if len(ids)==0 { return nil,nil }
    profiles := db.Model(&models.PartnerProfile{}).Select("user_id").
        Where("user_id IN ? AND visible = ? AND show_presence = ?",ids,true,true)
    outgoing := db.Model(&models.DirectThread{}).Select("peer").
        Where("owner = ? AND blocked = ? AND peer IN ?",me,true,ids)
    incoming := db.Model(&models.DirectThread{}).Select("owner").
        Where("peer = ? AND blocked = ? AND owner IN ?",me,true,ids)
    var users []models.User
    err:=db.Select("id", "forbidden_end_time").
        Where("id <> ? AND status = ?",me,constants.StatusOk).
        Where("id IN (?) AND id NOT IN (?) AND id NOT IN (?)",profiles,outgoing,incoming).
        Find(&users).Error
    if err!=nil {return nil,err}
    allowed:=make([]int64,0,len(users))
    for i:=range users {
        if !users[i].IsForbidden() {allowed=append(allowed,users[i].Id)}
    }
    return allowed,nil
}

func dmPresence(c *gin.Context) {
    me:=common.GetCurrentUser(c).Id
    keys:=strings.SplitN(c.Query("ids"),",",25)
    if len(keys)>24 {c.Status(400);return}
    ids:=make([]int64,0,len(keys))
    for _,key:=range keys {
        if key==""||len(key)>32 {continue}
        id:=idcodec.Decode(key)
        if id>0&&id!=me {ids=append(ids,id)}
    }
    allowed,err:=dmAllowedPresence(sqls.DB().WithContext(c.Request.Context()),me,ids)
    if err!=nil {c.Status(500);return}
    rows:=map[string]dmPresenceState{}
    for id,state:=range dmPresenceFor(allowed) { rows[idcodec.Encode(id)]=state }
    ginx.WriteJSON(c,rows)
}
