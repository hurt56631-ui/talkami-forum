package api

import (
 "strconv"
 "net/http"
 "strings"
 "unicode/utf8"
 "bbs-go/internal/models"
 "bbs-go/internal/models/constants"
 "bbs-go/internal/pkg/common"
 "bbs-go/internal/pkg/ginx"
 "bbs-go/internal/services"
 "github.com/gin-gonic/gin"
 "github.com/mlogclub/simple/sqls"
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
 if !utf8.ValidString(p.Intro) || utf8.RuneCountInString(p.Intro)>280 || p.HSK<0 || p.HSK>9 || (p.Visible && (!dmLanguage(p.Native)||!dmLanguage(p.Learning)||p.Native==p.Learning)) || (p.Native!=""&&!dmLanguage(p.Native)) || (p.Learning!=""&&!dmLanguage(p.Learning)) {
  ginx.WriteJSON(c,ginx.ErrorMessage("请填写不同的母语和学习语言、自我介绍（最多280字）及HSK水平"));return
 }
 if sqls.DB().Clauses(clause.OnConflict{Columns:[]clause.Column{{Name:"user_id"}},DoUpdates:clause.AssignmentColumns([]string{"visible","native","learning","hsk","intro","reject_strangers"})}).Create(&p).Error!=nil {c.Status(500);return}
 ginx.WriteJSON(c,p)
}

func dmPartners(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 native,learning:=c.Query("native"),c.Query("learning")
 before,_:=strconv.ParseInt(c.Query("before"),10,64)
 if (native!=""&&!dmLanguage(native)) || (learning!=""&&!dmLanguage(learning)) {c.Status(400);return}
 q:=sqls.DB().Where("visible = ? AND user_id <> ?",true,me)
 if before>0 {q=q.Where("user_id < ?",before)}
 if native!="" {q=q.Where("native = ?",native)}
 if learning!="" {q=q.Where("learning = ?",learning)}
 var profiles []models.PartnerProfile
 if q.Order("user_id DESC").Limit(25).Find(&profiles).Error!=nil {c.Status(500);return}
 more:=len(profiles)>24
 if more {profiles=profiles[:24]}
 ids:=[]int64{}
 for _,p:=range profiles {ids=append(ids,p.UserID)}
 blocked:=map[int64]bool{}
 followed:=map[int64]bool{}
 if len(ids)>0 {
  var threads []models.DirectThread
  if sqls.DB().Where("blocked = ? AND ((owner = ? AND peer IN ?) OR (peer = ? AND owner IN ?))",true,me,ids,me,ids).Find(&threads).Error!=nil {c.Status(500);return}
  for _,t:=range threads {if t.Owner==me {blocked[t.Peer]=true}else{blocked[t.Owner]=true}}
  var follows []models.UserFollow
  if sqls.DB().Where("user_id = ? AND other_id IN ? AND status IN ?",me,ids,[]int{constants.FollowStatusFollow,constants.FollowStatusBoth}).Find(&follows).Error!=nil {c.Status(500);return}
  for _,f:=range follows {followed[f.OtherId]=true}
 }
 rows:=[]gin.H{}
 var cursor int64
 for _,p:=range profiles {
  cursor=p.UserID
  if blocked[p.UserID] {continue}
  u:=services.UserService.Get(p.UserID)
  if u==nil || u.Status!=constants.StatusOk || u.IsForbidden(){continue}
  rows=append(rows,gin.H{"user":dmProfile(p.UserID),"profile":p,"followed":followed[p.UserID]})
 }
 ginx.WriteJSON(c,gin.H{"rows":rows,"cursor":strconv.FormatInt(cursor,10),"more":more})
}
