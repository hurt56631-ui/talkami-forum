package api

import (
 "strconv"
 "net/http"
 "strings"
 "unicode/utf8"
 "bbs-go/internal/models"
 "bbs-go/internal/handlers/render"
 "bbs-go/internal/pkg/idcodec"
 "gorm.io/gorm"
 "bbs-go/internal/models/constants"
 "bbs-go/internal/pkg/common"
 "bbs-go/internal/pkg/ginx"
 "bbs-go/internal/services"
 "github.com/gin-gonic/gin"
 "github.com/mlogclub/simple/sqls"
 "github.com/mlogclub/simple/common/dates"
 "gorm.io/gorm/clause"
)

func dmLanguage(s string) bool {
 switch s {case "zh","my","en","th","vi","ja","ko","id","other":return true}
 return false
}

func dmPartner(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 p:=models.PartnerProfile{UserID:me}
 if sqls.DB().Where("user_id = ?",me).Limit(1).Find(&p).Error!=nil {c.Status(500);return}
 ginx.WriteJSON(c,p)
}

func dmSavePartner(c *gin.Context) {
 u:=common.GetCurrentUser(c)
 if err:=services.UserService.CheckPostStatus(u);err!=nil {ginx.WriteJSON(c,err);return}
 c.Request.Body= http.MaxBytesReader(c.Writer,c.Request.Body,8192)
 var p models.PartnerProfile
 if c.ShouldBindJSON(&p)!=nil {c.Status(400);return}
 p.UserID=u.Id
 p.Intro=strings.TrimSpace(p.Intro)
 p.Country=strings.ToUpper(strings.TrimSpace(p.Country))
 if !dmCountry(p.Country) {ginx.WriteJSON(c,ginx.ErrorMessage("请选择有效的国家或地区"));return}
 if !utf8.ValidString(p.Intro) || utf8.RuneCountInString(p.Intro)>280 || p.HSK<0 || p.HSK>9 || (p.Visible && (!dmLanguage(p.Native)||!dmLanguage(p.Learning)||p.Native==p.Learning)) || (p.Native!=""&&!dmLanguage(p.Native)) || (p.Learning!=""&&!dmLanguage(p.Learning)) {
  ginx.WriteJSON(c,ginx.ErrorMessage("请填写不同的母语和学习语言、自我介绍（最多280字）及HSK水平"));return
 }
 if sqls.DB().Clauses(clause.OnConflict{Columns:[]clause.Column{{Name:"user_id"}},DoUpdates:clause.AssignmentColumns([]string{"visible","native","learning","hsk","intro","country","reject_strangers","show_presence"})}).Create(&p).Error!=nil {c.Status(500);return}
 ginx.WriteJSON(c,p)
}

func dmBatchUsers(db *gorm.DB,ids []int64) (map[int64]*models.User,error) {
 result:=map[int64]*models.User{}
 if len(ids)==0{return result,nil}
 var users []models.User
 if err:=db.Select("id","nickname","avatar","status","forbidden_end_time").Where("id IN ?",ids).Find(&users).Error;err!=nil{return nil,err}
 for i:=range users {result[users[i].Id]=&users[i]}
 return result,nil
}

func dmUserProfile(u *models.User) gin.H {
 return gin.H{"id":idcodec.Encode(u.Id),"name":u.Nickname,"avatar":render.HandleOssImageStyleAvatar(u.Avatar)}
}

func dmBlockedUsers(db *gorm.DB,me int64,ids []int64) (map[int64]bool,error) {
 blocked:=map[int64]bool{}
 if len(ids)==0{return blocked,nil}
 var threads []models.DirectThread
 if err:=db.Select("owner","peer").Where("blocked = ? AND ((owner = ? AND peer IN ?) OR (peer = ? AND owner IN ?))",true,me,ids,me,ids).Find(&threads).Error;err!=nil{return nil,err}
 for _,t:=range threads {if t.Owner==me {blocked[t.Peer]=true}else{blocked[t.Owner]=true}}
 return blocked,nil
}

func dmPartnerCursor(s string) (offline bool, before int64) {
 if strings.HasPrefix(s,"a:"){offline=true;s=strings.TrimPrefix(s,"a:")}else{s=strings.TrimPrefix(s,"o:")}
 before,_=strconv.ParseInt(s,10,64)
 return
}

// Exclude blocked, deleted and forbidden accounts BEFORE applying LIMIT. A
// full page of inaccessible profiles must not trigger another empty-page request.
func dmPartnerCandidates(db *gorm.DB, me int64, native, learning string, hsk int, now int64) *gorm.DB {
 active:=db.Model(&models.User{}).Select("1").Where("id = p.user_id AND status = ? AND forbidden_end_time <> -1 AND forbidden_end_time <= ?",constants.StatusOk,now)
 outgoing:=db.Model(&models.DirectThread{}).Select("1").Where("owner = ? AND peer = p.user_id AND blocked = ?",me,true)
 incoming:=db.Model(&models.DirectThread{}).Select("1").Where("peer = ? AND owner = p.user_id AND blocked = ?",me,true)
 q:=db.Model(&models.PartnerProfile{}).Table("t_partner_profile AS p").
  Select("p.user_id","p.native","p.learning","p.intro","p.country","p.hsk","p.show_presence").
  Where("p.visible = ? AND p.user_id <> ?",true,me).
  Where("EXISTS (?) AND NOT EXISTS (?) AND NOT EXISTS (?)",active,outgoing,incoming)
 if native!="" {q=q.Where("p.native = ?",native)}
 if learning!="" {q=q.Where("p.learning = ?",learning)}
 if hsk>0 {q=q.Where("p.hsk = ?",hsk)}
 return q
}

func dmPartners(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 native,learning:=c.Query("native"),c.Query("learning")
 offline,before:=dmPartnerCursor(c.Query("before"))
 onlineOnly:=c.Query("online")=="1"
 hsk,err:=strconv.Atoi(c.DefaultQuery("hsk","0"))
 if err!=nil||hsk<0||hsk>9||(native!=""&&!dmLanguage(native))||(learning!=""&&!dmLanguage(learning)){c.Status(400);return}
 db:=sqls.DB().WithContext(c.Request.Context())
 onlineIDs:=dmOnlineIDs()
 now:=dates.NowTimestamp()
 base:=func()*gorm.DB{return dmPartnerCandidates(db,me,native,learning,hsk,now)}
 type candidate struct{profile models.PartnerProfile;offline bool}
 candidates:=make([]candidate,0,25)
 if eligible:=onlineBefore(onlineIDs,before);!offline&&len(eligible)>0 {
  q:=base().Where("show_presence = ? AND user_id IN ?",true,eligible)
  var profiles []models.PartnerProfile
  if q.Order("user_id DESC").Limit(25).Find(&profiles).Error!=nil {c.Status(500);return}
  for _,p:=range profiles {candidates=append(candidates,candidate{p,false})}
 }
 if !onlineOnly&&len(candidates)<25 {
  q:=base()
  if offline {onlineIDs=onlineBefore(onlineIDs,before)}
  if len(onlineIDs)>0 {q=q.Where("(show_presence = ? OR user_id NOT IN ?)",false,onlineIDs)}
  if offline&&before>0 {q=q.Where("user_id < ?",before)}
  var profiles []models.PartnerProfile
  if q.Order("user_id DESC").Limit(25-len(candidates)).Find(&profiles).Error!=nil {c.Status(500);return}
  for _,p:=range profiles {candidates=append(candidates,candidate{p,true})}
 }
 more:=len(candidates)>24
 if more {candidates=candidates[:24]}
 ids:=make([]int64,0,len(candidates))
 for _,p:=range candidates {ids=append(ids,p.profile.UserID)}
 blocked,err:=dmBlockedUsers(db,me,ids)
 if err!=nil {c.Status(500);return}
 users,err:=dmBatchUsers(db,ids)
 if err!=nil {c.Status(500);return}
 states:=dmPresenceFor(ids)
 rows:=[]gin.H{}
 cursor:=""
 for _,entry:=range candidates {
  p:=entry.profile
  prefix:="o:";if entry.offline {prefix="a:"}
  cursor=prefix+strconv.FormatInt(p.UserID,10)
  u,ok:=users[p.UserID]
  if blocked[p.UserID]||!ok||u.Status!=constants.StatusOk||u.IsForbidden(){continue}
  row:=gin.H{"user":dmUserProfile(u),"profile":gin.H{"native":p.Native,"learning":p.Learning,"hsk":p.HSK,"intro":p.Intro,"country":p.Country}}
  if onlineOnly&&!states[p.UserID].Online {continue}
  if p.ShowPresence {row["presence"]=states[p.UserID]}
  rows=append(rows,row)
 }
 ginx.WriteJSON(c,gin.H{"rows":rows,"cursor":cursor,"more":more})
}

// A flag is only displayed from a user-selected, validated country code.
func dmCountry(s string) bool {
 switch s {case "", "MM","CN","TH","SG","MY","JP","KR","VN","ID","LA","KH","US","IN","BD","GB","AU":return true}
 return false
}
