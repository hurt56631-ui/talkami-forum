package api

import (
 "errors"
 "fmt"
 "io"
 "net/http"
 "os"
 "path/filepath"
 "strconv"
 "strings"
 "sync"
 "time"
 "unicode/utf8"

 "bbs-go/internal/handlers/render"
 "bbs-go/internal/models"
 "bbs-go/internal/models/constants"
 "bbs-go/internal/pkg/common"
 "bbs-go/internal/pkg/ginx"
 "bbs-go/internal/pkg/idcodec"
 "bbs-go/internal/services"
 "github.com/gin-gonic/gin"
 "github.com/mlogclub/simple/sqls"
 "gorm.io/gorm"
 "gorm.io/gorm/clause"
)

const dmDir = "data/direct"

func RegisterDirect(g *gin.RouterGroup) {
 g.Use(func(c *gin.Context) {
  c.Header("Cache-Control","private, no-store")
  u := common.GetCurrentUser(c)
  if u == nil || u.Status != constants.StatusOk || u.IsForbidden() ||
   (c.Request.Method == "POST" && c.GetHeader("X-Direct") != "1") ||
   c.GetHeader("Sec-Fetch-Site") == "cross-site" {
   c.AbortWithStatus(403)
   return
  }
  c.Next()
 })
 g.GET("/live", dmLive)
 g.GET("/partners", dmPartners)
 g.GET("/partner", dmPartner)
 g.POST("/partner", dmSavePartner)
 g.GET("/inbox", dmInbox)
 g.GET("/history", dmHistory)
 g.GET("/media/:id", dmMedia)
 g.GET("/count", func(c *gin.Context){
  var count int64
  err := sqls.DB().Model(&models.DirectThread{}).Where("owner = ?",common.GetCurrentUser(c).Id).Select("COALESCE(SUM(unread),0)").Scan(&count).Error
  if err != nil { c.Status(500); return }
  ginx.WriteJSON(c,gin.H{"count":count})
 })
 g.POST("/read",dmRead)
 g.POST("/send",dmWrite)
 g.POST("/block",dmWrite)
}

func dmPair(a,b int64) string {
 if a>b { a,b=b,a }
 return fmt.Sprintf("%d:%d",a,b)
}

func dmProfile(id int64) gin.H {
 u := render.BuildUserInfoDefaultIfNull(id)
 return gin.H{"id":idcodec.Encode(id),"name":u.Nickname,"avatar":u.SmallAvatar}
}

func dmNote(n models.DirectNote, me int64) gin.H {
 return gin.H{"id":n.Id,"mine":n.Sender==me,"text":n.Body,"mime":n.Mime,"time":n.Sent}
}

func dmInbox(c *gin.Context) {
 me := common.GetCurrentUser(c).Id
 var threads []models.DirectThread
 q:=sqls.DB().Where("owner = ? AND last_note > 0",me)
 if before,_:=strconv.ParseInt(c.Query("before"),10,64); before>0 { q=q.Where("last_note < ?",before) }
 if q.Order("last_note DESC").Limit(31).Find(&threads).Error!=nil { c.Status(500);return }
 more:=len(threads)>30
 if more {threads=threads[:30]}
 ids:=[]int64{}
 for _,t:=range threads { ids=append(ids,t.LastNote) }
 notes:=[]models.DirectNote{}
 if len(ids)>0 && sqls.DB().Where("id IN ? AND (sender = ? OR recipient = ?)",ids,me,me).Find(&notes).Error!=nil {c.Status(500);return}
 byID:=map[int64]models.DirectNote{}
 for _,n:=range notes { byID[n.Id]=n }
 rows:=[]gin.H{}
 for _,t:=range threads {
  n,ok:=byID[t.LastNote]
  if !ok { continue }
  if body:=[]rune(n.Body);len(body)>64 { n.Body=string(body[:64])+"…" }
  rows=append(rows,gin.H{"user":dmProfile(t.Peer),"note":dmNote(n,me),"unread":t.Unread,"blocked":t.Blocked})
 }
 ginx.WriteJSON(c,gin.H{"rows":rows,"more":more})
}

func dmHistory(c *gin.Context) {
 me,peer:=common.GetCurrentUser(c).Id,idcodec.Decode(c.Query("peer"))
 if peer<=0 || peer==me || services.UserService.Get(peer)==nil { c.Status(404);return }
 var t models.DirectThread
 if sqls.DB().Where("owner = ? AND peer = ?",me,peer).Limit(1).Find(&t).Error!=nil { c.Status(500);return }
 q:=sqls.DB().Where("pair = ?",dmPair(me,peer))
 after,_:=strconv.ParseInt(c.Query("after"),10,64)
 if after>0 {
  // Within a pair, sends serialize on both thread rows before allocating IDs.
  var notes []models.DirectNote
  if q.Where("id > ?",after).Order("id ASC").Limit(51).Find(&notes).Error!=nil {c.Status(500);return}
  more:=len(notes)>50
  if more {notes=notes[:50]}
  rows:=[]gin.H{}
  for _,n:=range notes {rows=append(rows,dmNote(n,me))}
  ginx.WriteJSON(c,gin.H{"user":dmProfile(peer),"blocked":t.Blocked,"unread":t.Unread,"last":t.LastNote,"rows":rows,"more":more})
  return
 }
 if before,_:=strconv.ParseInt(c.Query("before"),10,64);before>0 {q=q.Where("id < ?",before)}
 var notes []models.DirectNote
 if q.Order("id DESC").Limit(21).Find(&notes).Error!=nil {c.Status(500);return}
 more:=len(notes)>20
 if more { notes=notes[:20] }
 rows:=[]gin.H{}
 for i:=len(notes)-1;i>=0;i-- {rows=append(rows,dmNote(notes[i],me))}
 ginx.WriteJSON(c,gin.H{"user":dmProfile(peer),"blocked":t.Blocked,"unread":t.Unread,"last":t.LastNote,"rows":rows,"more":more})
}

func dmRead(c *gin.Context) {
 me,peer:=common.GetCurrentUser(c).Id,idcodec.Decode(c.Query("peer"))
 last,_:=strconv.ParseInt(c.Query("last"),10,64)
 res:=sqls.DB().Model(&models.DirectThread{}).Where("owner = ? AND peer = ? AND last_note = ? AND unread > 0",me,peer,last).Update("unread",0)
 if res.Error!=nil {c.Status(500);return}
 if res.RowsAffected>0 {dmNotify(me)}
 ginx.WriteJSON(c,gin.H{"ok":true})
}

func dmMedia(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 id,_:=strconv.ParseInt(c.Param("id"),10,64)
 var n models.DirectNote
 if id<1 || sqls.DB().Where("id = ? AND (sender = ? OR recipient = ?)",id,me,me).Take(&n).Error!=nil || n.Media=="" {
  c.Status(404);return
 }
 c.Header("X-Content-Type-Options","nosniff")
 c.Header("Content-Security-Policy","default-src 'none'; media-src 'self'; img-src 'self'; sandbox")
 c.Header("Cross-Origin-Resource-Policy","same-origin")
 c.Header("Content-Type",n.Mime)
 c.File(filepath.Join(dmDir,filepath.Base(n.Media)))
}

func dmStore(n *models.DirectNote, data []byte) error {
 n.Mime=http.DetectContentType(data)
 switch n.Mime {
 case "image/jpeg","image/png","image/webp","image/gif":
 default:
  _,n.Mime=audioFormat(data)
  if n.Mime=="" { return errors.New("unsupported") }
 }
 if err:=os.MkdirAll(dmDir,0700);err!=nil{return err}
 f,err:=os.CreateTemp(dmDir,"msg-")
 if err!=nil{return err}
 _,err=f.Write(data)
 closeErr:=f.Close()
 if err!=nil || closeErr!=nil {os.Remove(f.Name());return errors.New("write")}
 n.Media=filepath.Base(f.Name())
 return nil
}

var dmSending sync.Map
var dmBlocked=errors.New("blocked")

func dmWrite(c *gin.Context) {
 u:=common.GetCurrentUser(c)
 me,peer:=u.Id,idcodec.Decode(c.Query("peer"))
 fail:=func(msg string){ginx.WriteJSON(c,ginx.ErrorMessage(msg))}
 if peer<=0 || peer==me {fail("请选择其他用户");return}
 other:=services.UserService.Get(peer)
 blocking:=strings.HasSuffix(c.FullPath(),"/block")
 if other==nil || (!blocking && (other.Status!=constants.StatusOk || other.IsForbidden())) {fail("暂时无法联系该用户");return}
 if _,busy:=dmSending.LoadOrStore(me,true);busy {fail("请稍后再试");return}
 defer dmSending.Delete(me)
 n:=models.DirectNote{Sender:me,Recipient:peer,Pair:dmPair(me,peer),Sent:time.Now().UnixMilli()}
 if !blocking {
  if err:=services.UserService.CheckPostStatus(u);err!=nil {ginx.WriteJSON(c,err);return}
  var count int64
  if sqls.DB().Model(&models.DirectNote{}).Where("sender = ? AND sent > ?",me,n.Sent-60000).Count(&count).Error!=nil || count>=40 {fail("发送过快，请稍后再试");return}
  c.Request.Body=http.MaxBytesReader(c.Writer,c.Request.Body,(4<<20)+(32<<10))
  if c.Request.ParseMultipartForm(4<<20)!=nil {fail("请发送文字或 4 MB 以内的文件");return}
  defer c.Request.MultipartForm.RemoveAll()
  n.Body=strings.TrimSpace(c.PostForm("text"))
  if !utf8.ValidString(n.Body) || utf8.RuneCountInString(n.Body)>2000 {fail("最多 2000 字");return}
  if len(c.Request.MultipartForm.File["file"])>0 {
   if sqls.DB().Model(&models.DirectNote{}).Where("sender = ? AND sent > ? AND media <> ''",me,n.Sent-3600000).Count(&count).Error!=nil || count>=60 {fail("本小时媒体发送已达上限");return}
   f,_,err:=c.Request.FormFile("file")
   if err!=nil {fail("无法读取附件");return}
   defer f.Close()
   data,err:=io.ReadAll(io.LimitReader(f,(4<<20)+1))
   if err!=nil || len(data)>4<<20 || dmStore(&n,data)!=nil {fail("仅支持 4 MB 以内的图片和音频");return}
  }
  if n.Body=="" && n.Media=="" {fail("消息不能为空");return}
 }
 err:=sqls.DB().Transaction(func(tx *gorm.DB)error{
  a,b:=me,peer
  if a>b {a,b=b,a}
  // Acquire both rows in stable order, including concurrent first contact.
  for _,t:=range []models.DirectThread{{Owner:a,Peer:b},{Owner:b,Peer:a}} {
   if err:=tx.Clauses(clause.OnConflict{DoNothing:true}).Create(&t).Error;err!=nil{return err}
   var locked models.DirectThread
   if err:=tx.Clauses(clause.Locking{Strength:"UPDATE"}).Where("owner = ? AND peer = ?",t.Owner,t.Peer).Take(&locked).Error;err!=nil{return err}
   if !blocking && locked.Blocked {return dmBlocked}
  }
  own:=tx.Model(&models.DirectThread{}).Where("owner = ? AND peer = ?",me,peer)
  if blocking {return own.Update("blocked",c.Query("value")=="1").Error}
  if err:=tx.Create(&n).Error;err!=nil{return err}
  if err:=own.Update("last_note",n.Id).Error;err!=nil{return err}
  return tx.Model(&models.DirectThread{}).Where("owner = ? AND peer = ?",peer,me).Updates(map[string]any{"last_note":n.Id,"unread":gorm.Expr("unread + 1")}).Error
 })
 if err!=nil {
  if n.Media!="" {os.Remove(filepath.Join(dmDir,n.Media))}
  if errors.Is(err,dmBlocked){fail("当前会话无法发送消息")}else{fail("保存失败，请重试")}
  return
 }
 dmNotify(me)
 dmNotify(peer)
 ginx.WriteJSON(c,gin.H{"ok":true})
}

// SSE carries invalidations only. History and media always recheck the session.
var dmMu sync.Mutex
var dmSubs=map[int64]map[chan struct{}]bool{}
func dmNotify(id int64) {
 dmMu.Lock()
 defer dmMu.Unlock()
 for ch:=range dmSubs[id] {select {case ch<-struct{}{}:default:}}
}
func dmLive(c *gin.Context) {
 id:=common.GetCurrentUser(c).Id
 ch:=make(chan struct{},1)
 dmMu.Lock()
 if dmSubs[id]==nil {dmSubs[id]=map[chan struct{}]bool{}}
 if len(dmSubs[id])>=6 {dmMu.Unlock();c.Status(429);return}
 dmSubs[id][ch]=true
 dmMu.Unlock()
 defer func(){dmMu.Lock();delete(dmSubs[id],ch);if len(dmSubs[id])==0{delete(dmSubs,id)};dmMu.Unlock()}()
 c.Header("Content-Type","text/event-stream")
 c.Header("X-Accel-Buffering","no")
 ticker:=time.NewTicker(25*time.Second)
 defer ticker.Stop()
 msg:="retry: 5000\ndata: update\n\n"
 for {
  if _,err:=io.WriteString(c.Writer,msg);err!=nil{return}
  c.Writer.Flush()
  select {
  case <-c.Request.Context().Done():return
  case <-ch:msg="data: update\n\n"
  case <-ticker.C:msg=": pulse\n\n"
  }
 }
}

func ReviewLessonReply(c *gin.Context) {
 u:=common.GetCurrentUser(c)
 if u==nil || u.IsForbidden() || u.Status!=constants.StatusOk || c.GetHeader("X-Direct")!="1" || c.GetHeader("Sec-Fetch-Site")=="cross-site" {c.Status(403);return}
 id,_:=strconv.ParseInt(c.Query("id"),10,64)
 comment:=services.CommentService.Get(id)
 if id<=0 || comment==nil || comment.Status!=constants.StatusOk || comment.EntityType!=constants.EntityTopic || comment.UserId==u.Id {c.Status(404);return}
 topic:=services.TopicService.Get(comment.EntityId)
 if topic==nil || topic.UserId!=u.Id || topic.Status!=constants.StatusOk || topic.LessonAudio=="" {c.Status(403);return}
 if sqls.DB().Model(comment).Update("reviewed",c.Query("done")=="1").Error!=nil {c.Status(500);return}
 ginx.WriteJSON(c,gin.H{"ok":true})
}
