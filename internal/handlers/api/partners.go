package api

import (
 "strconv"
 "bbs-go/internal/cache"
 "bbs-go/internal/pkg/validate"
 "bbs-go/internal/pkg/config"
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

// Private editing fields never enter the public directory projection.
type partnerIdentity struct {
 Username string `json:"username"`
 Nickname string `json:"nickname"`
 Gender string `json:"gender"`
 Description string `json:"description"`
}
type partnerEdit struct {
 models.PartnerProfile
 Identity *partnerIdentity `json:"identity,omitempty"`
}
func dmPartner(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 p:=models.PartnerProfile{UserID:me}
 if sqls.DB().Where("user_id = ?",me).Limit(1).Find(&p).Error!=nil {c.Status(500);return}
 u:=common.GetCurrentUser(c)
 gender:=""
 switch u.Gender {case constants.GenderMale:gender="m";case constants.GenderFemale:gender="f"}
 ginx.WriteJSON(c,partnerEdit{p,&partnerIdentity{u.Username.String,u.Nickname,gender,u.Description}})
}

func dmSavePartner(c *gin.Context) {
 u:=common.GetCurrentUser(c)
 if err:=services.UserService.CheckPostStatus(u);err!=nil {ginx.WriteJSON(c,err);return}
 c.Request.Body= http.MaxBytesReader(c.Writer,c.Request.Body,8192)
 var edit partnerEdit
 if c.ShouldBindJSON(&edit)!=nil {c.Status(400);return}
 p:=edit.PartnerProfile
 p.UserID=u.Id
 p.Intro=strings.TrimSpace(p.Intro)
 p.Country=strings.ToUpper(strings.TrimSpace(p.Country))
 if !dmCountry(p.Country) {ginx.WriteJSON(c,ginx.ErrorMessage("请选择国籍"));return}
 if !utf8.ValidString(p.Intro) || utf8.RuneCountInString(p.Intro)>280 || p.HSK<0 || p.HSK>9 || (p.Visible && (!dmLanguage(p.Native)||!dmLanguage(p.Learning)||p.Native==p.Learning)) || (p.Native!=""&&!dmLanguage(p.Native)) || (p.Learning!=""&&!dmLanguage(p.Learning)) {
  ginx.WriteJSON(c,ginx.ErrorMessage("请填写不同的母语和学习语言、自我介绍（最多280字）及HSK水平"));return
 }
 if len(services.ForbiddenWordService.Check(p.Intro))>0 {ginx.WriteJSON(c,ginx.ErrorMessage("内容包含违禁词，请修改后重试"));return}
 fields:=map[string]any{}
 if info:=edit.Identity;info!=nil {
  info.Username=strings.TrimSpace(info.Username)
  info.Nickname=strings.TrimSpace(info.Nickname)
  if info.Username!=u.Username.String {
   if info.Username=="" || len(info.Username)>32 || validate.IsUsername(info.Username)!=nil || services.UserService.GetByUsername(info.Username)!=nil {
    ginx.WriteJSON(c,ginx.ErrorMessage("用户名无效或已被使用"));return
   }
   fields["username"]=info.Username
  }
  if info.Nickname!=u.Nickname {
   min,max:=constants.NicknameMinLengthEnUS,constants.NicknameMaxLengthEnUS
   if config.Instance.Language==config.LanguageZhCN || config.Instance.Language==config.LanguageZhTW {min,max=constants.NicknameMinLengthZhCN,constants.NicknameMaxLengthZhCN}
   if n:=utf8.RuneCountInString(info.Nickname);n<min||n>max||n>16 {ginx.WriteJSON(c,ginx.ErrorMessage("昵称长度不合适"));return}
   fields["nickname"]=info.Nickname
  }
  if info.Description!=u.Description {
   if utf8.RuneCountInString(info.Description)>280 {ginx.WriteJSON(c,ginx.ErrorMessage("简介最多280字"));return}
   fields["description"]=info.Description
  }
  for _,value:=range fields {if len(services.ForbiddenWordService.Check(value.(string)))>0 {ginx.WriteJSON(c,ginx.ErrorMessage("内容包含违禁词，请修改后重试"));return}}
  switch info.Gender {
  case "m":fields["gender"]=constants.GenderMale
  case "f":fields["gender"]=constants.GenderFemale
  case "":fields["gender"]=""
  default:c.Status(400);return
  }
 }
 err:=sqls.DB().Transaction(func(tx *gorm.DB) error {
  if len(fields)>0 {
   if err:=tx.Model(&models.User{}).Where("id = ?",u.Id).Updates(fields).Error;err!=nil{return err}
  }
  return tx.Clauses(clause.OnConflict{Columns:[]clause.Column{{Name:"user_id"}},DoUpdates:clause.AssignmentColumns([]string{"visible","native","learning","hsk","intro","country","reject_strangers","show_presence"})}).Create(&p).Error
 })
 if err!=nil {c.Status(500);return}
 if len(fields)>0 {cache.UserCache.Invalidate(u.Id)}
 ginx.WriteJSON(c,edit)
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

func dmPartnerCursor(s string) (offline bool, before int64) {
 if strings.HasPrefix(s,"a:"){offline=true;s=strings.TrimPrefix(s,"a:")}else{s=strings.TrimPrefix(s,"o:")}
 before,_=strconv.ParseInt(s,10,64)
 return
}

type dmPartnerRow struct {
 models.PartnerProfile
 Nickname string
 Avatar string
}

// Exclude blocked, deleted and forbidden accounts BEFORE applying LIMIT. A
// full page of inaccessible profiles must not trigger another empty-page request.
func dmPartnerCandidates(db *gorm.DB, me int64, native, learning string, hsk int, now int64) *gorm.DB {
 outgoing:=db.Model(&models.DirectThread{}).Select("1").Where("owner = ? AND peer = p.user_id AND blocked = ?",me,true)
 incoming:=db.Model(&models.DirectThread{}).Select("1").Where("peer = ? AND owner = p.user_id AND blocked = ?",me,true)
 q:=db.Table("t_partner_profile AS p").
  Joins("JOIN t_user AS u ON u.id = p.user_id").
  Select("p.user_id","p.native","p.learning","p.intro","p.country","p.hsk","p.show_presence","u.nickname","u.avatar").
  Where("u.status = ? AND u.forbidden_end_time <> -1 AND u.forbidden_end_time <= ?",constants.StatusOk,now).
  Where("p.visible = ? AND p.country <> '' AND p.user_id <> ?",true,me).
  Where("NOT EXISTS (?) AND NOT EXISTS (?)",outgoing,incoming)
 if native!="" {q=q.Where("p.native = ?",native)}
 if learning!="" {q=q.Where("p.learning = ?",learning)}
 if hsk>0 {q=q.Where("p.hsk = ?",hsk)}
 return q
}

type dmDirectoryEntry struct {profile dmPartnerRow; offline bool}

// Fetch only the public projection in the same statement as eligibility.
// Each section reads at most one lookahead row, never one query per user.
func dmDirectoryPage(db *gorm.DB, me int64, native, learning string, hsk int, now int64, onlineIDs []int64, offline bool, before int64, onlineOnly bool) ([]dmDirectoryEntry,bool,error) {
 base:=func()*gorm.DB{return dmPartnerCandidates(db,me,native,learning,hsk,now)}
 candidates:=make([]dmDirectoryEntry,0,25)
 if eligible:=onlineBefore(onlineIDs,before);!offline&&len(eligible)>0 {
  q:=base().Where("p.show_presence = ? AND p.user_id IN ?",true,eligible)
  var profiles []dmPartnerRow
  if err:=q.Order("p.user_id DESC").Limit(25).Find(&profiles).Error;err!=nil {return nil,false,err}
  for _,p:=range profiles {candidates=append(candidates,dmDirectoryEntry{p,false})}
 }
 if !onlineOnly&&len(candidates)<25 {
  q:=base()
  if offline {onlineIDs=onlineBefore(onlineIDs,before)}
  if len(onlineIDs)>0 {q=q.Where("(p.show_presence = ? OR p.user_id NOT IN ?)",false,onlineIDs)}
  if offline&&before>0 {q=q.Where("p.user_id < ?",before)}
  var profiles []dmPartnerRow
  if err:=q.Order("p.user_id DESC").Limit(25-len(candidates)).Find(&profiles).Error;err!=nil {return nil,false,err}
  for _,p:=range profiles {candidates=append(candidates,dmDirectoryEntry{p,true})}
 }
 more:=len(candidates)>24
 if more {candidates=candidates[:24]}
 return candidates,more,nil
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
 candidates,more,err:=dmDirectoryPage(db,me,native,learning,hsk,now,onlineIDs,offline,before,onlineOnly)
 if err!=nil {c.Status(500);return}
 ids:=make([]int64,0,len(candidates))
 for _,p:=range candidates {ids=append(ids,p.profile.UserID)}
 states:=dmPresenceFor(ids)
 rows:=[]gin.H{}
 cursor:=""
 for _,entry:=range candidates {
  p:=entry.profile
  prefix:="o:";if entry.offline {prefix="a:"}
  cursor=prefix+strconv.FormatInt(p.UserID,10)
  u:=&models.User{Model:models.Model{Id:p.UserID},Nickname:p.Nickname,Avatar:p.Avatar}
  row:=gin.H{"user":dmUserProfile(u),"profile":gin.H{"native":p.Native,"learning":p.Learning,"hsk":p.HSK,"intro":p.Intro,"country":p.Country}}
  if onlineOnly&&!states[p.UserID].Online {continue}
  if p.ShowPresence {row["presence"]=states[p.UserID]}
  rows=append(rows,row)
 }
 ginx.WriteJSON(c,gin.H{"rows":rows,"cursor":cursor,"more":more})
}

// A flag is only displayed from a user-selected, validated country code.
func dmCountry(s string) bool {
 switch s {case "MM","CN","TH","SG","MY","JP","KR","VN","ID","LA","KH","US","IN","BD","GB","AU":return true}
 return false
}
