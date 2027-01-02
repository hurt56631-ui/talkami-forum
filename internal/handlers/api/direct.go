package api

import (
 "errors"
 "fmt"
 "io"
 "math/rand/v2"
 "net/http"
 "os"
 "path/filepath"
 "strconv"
 "strings"
 "sync"
 "regexp"
 "time"
 "unicode/utf8"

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

// Older clients omit the hint. It can only narrow access to the session user.
func dmAccountMatches(header, query, current string) bool {
 return (header=="" || header==current) && (query=="" || query==current)
}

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
  // EventSource and media elements cannot attach custom request headers.
  if !dmAccountMatches(c.GetHeader("X-Direct-Account"),c.Query("account"),idcodec.Encode(u.Id)) {
   c.AbortWithStatus(403)
   return
  }
  c.Next()
 })
 g.GET("/live", dmLive)
 g.POST("/call", dmCall)
 g.GET("/partners", dmPartners)
 g.GET("/presence", dmPresence)
 g.GET("/partner", dmPartner)
 g.POST("/partner", dmSavePartner)
 g.GET("/inbox", dmInbox)
 g.GET("/history", dmHistory)
 g.GET("/media/:id", dmMedia)
 g.GET("/count", func(c *gin.Context){
  var count int64
  err := sqls.DB().Model(&models.DirectThread{}).Where("owner = ? AND muted = ?",common.GetCurrentUser(c).Id,false).Select("COALESCE(SUM(unread),0)").Scan(&count).Error
  if err != nil { c.Status(500); return }
  ginx.WriteJSON(c,gin.H{"count":count})
 })
 g.POST("/manage",dmManage)
 g.POST("/read",dmRead)
 g.POST("/send",dmWrite)
 g.POST("/translate",dmTranslate)
 g.POST("/block",dmWrite)
}

func dmPair(a,b int64) string {
 if a>b { a,b=b,a }
 return fmt.Sprintf("%d:%d",a,b)
}

func dmNote(n models.DirectNote, me int64) gin.H {
 row:=gin.H{"id":n.Id,"mine":n.Sender==me,"text":n.Body,"mime":n.Mime,"time":n.Sent}
 row["replyId"]=n.ReplyID
 row["recalled"]=n.Recalled
 // Only the sender needs this value to reconcile an echo after a lost HTTP response.
 if n.Sender==me && n.ClientID!=nil {row["clientId"]=*n.ClientID}
 return row
}

type dmPreview struct {
 Peer, LastNote, Unread, Sender, Sent int64
 Blocked, Pinned, Muted, BlankNote, Recalled bool
 Remark, Country string
 Nickname, Avatar, Body, Mime string
}

// The extra character distinguishes an exact 64-character preview from a
// truncated message. Both SQLite and MySQL SUBSTR count characters for text.
func dmInboxPage(db *gorm.DB, me, before int64, peers ...int64) ([]dmPreview,bool,error) {
 q:=db.Table("t_direct_thread AS t").
  Select(`t.peer,t.last_note,t.unread,t.blocked,t.pinned,t.muted,t.remark,p.country,n.sender,n.sent,
   CASE WHEN t.last_note<=t.cleared OR (n.sender=t.owner AND n.sender_hidden) OR (n.recipient=t.owner AND n.recipient_hidden) THEN 1 ELSE 0 END AS blank_note,
   n.recalled, n.mime,SUBSTR(n.body,1,65) AS body,COALESCE(u.nickname,'用户') AS nickname,u.avatar`).
  Joins("LEFT JOIN t_partner_profile p ON p.user_id=t.peer AND p.visible=1").
  Joins("JOIN t_direct_note AS n ON n.id=t.last_note AND ((n.sender=t.owner AND n.recipient=t.peer) OR (n.sender=t.peer AND n.recipient=t.owner))").
  Joins("LEFT JOIN t_user AS u ON u.id=t.peer").
  Where("t.owner = ? AND t.last_note > 0",me)
 if before==-1 {q=q.Where("t.pinned = ?",true)}
 if before>0 { q=q.Where("t.last_note < ?",before) }
 if len(peers)>0 {q=q.Where("t.peer IN ?",peers)}
 var rows []dmPreview
 if err:=q.Order("t.last_note DESC").Limit(31).Find(&rows).Error;err!=nil {return nil,false,err}
 more:=len(rows)>30
 if more {rows=rows[:30]}
 for i:=range rows {
  if rows[i].BlankNote {rows[i].Body="";rows[i].Mime="";rows[i].Recalled=false}
  if body:=[]rune(rows[i].Body);len(body)>64 {rows[i].Body=string(body[:64])+"…"}
 }
 return rows,more,nil
}

func dmInbox(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 before,_:=strconv.ParseInt(c.Query("before"),10,64)
 var peers []int64
 if raw:=c.Query("peers");raw!="" {
  if before!=0 || len(raw)>12*129 {c.Status(400);return}
  for _,value:=range strings.Split(raw,",") {
   if len(peers)>=12 || value=="" || len(value)>128 {c.Status(400);return}
   peer:=idcodec.Decode(value)
   if peer<=0 || peer==me {c.Status(400);return}
   peers=append(peers,peer)
  }
 }
 if before<0 {c.Status(400);return}
 page,more,err:=dmInboxPage(sqls.DB().WithContext(c.Request.Context()),me,before,peers...)
 if err!=nil {c.Status(500);return}
 if before==0 && len(peers)==0 && more {
  pins,_,e:=dmInboxPage(sqls.DB().WithContext(c.Request.Context()),me,-1)
  if e!=nil {c.Status(500);return}
  boundary:=page[len(page)-1].LastNote
  for _,pin:=range pins {if pin.LastNote<boundary {page=append(page,pin)}}
 }
 rows:=make([]gin.H,0,len(page))
 for _,t:=range page {
  n:=models.DirectNote{Id:t.LastNote,Sender:t.Sender,Body:t.Body,Mime:t.Mime,Sent:t.Sent,Recalled:t.Recalled}
  user:=models.User{Model:models.Model{Id:t.Peer},Nickname:t.Nickname,Avatar:t.Avatar}
  person:=dmUserProfile(&user)
  person["country"]=t.Country
  person["remark"]=t.Remark
  if t.Remark!="" {person["name"]=t.Remark}
  rows=append(rows,gin.H{"user":person,"pinned":t.Pinned,"muted":t.Muted,"note":dmNote(n,me),"unread":t.Unread,"blocked":t.Blocked})
 }
 ginx.WriteJSON(c,gin.H{"rows":rows,"more":more,"partial":len(peers)>0})
}

type dmThreadInfo struct {
 Nickname, Avatar, Country, Remark string
 LastNote, Unread, Cleared, Revision int64
 Blocked bool
}

func dmLoadThread(db *gorm.DB,me,peer int64) (dmThreadInfo,error) {
 var info dmThreadInfo
 err:=db.Table("t_user AS u").
  Select("u.nickname,u.avatar,p.country,t.remark,t.last_note,t.unread,t.blocked,t.cleared,t.revision").
  Joins("LEFT JOIN t_partner_profile p ON p.user_id=u.id AND p.visible=1").
  Joins("LEFT JOIN t_direct_thread AS t ON t.owner=? AND t.peer=u.id",me).
  Where("u.id=?",peer).Take(&info).Error
 return info,err
}

// Only probe if the global ID gap could contain more than four 50-row
// pages. IDs can be sparse, so check the 201st note in this pair's index.
func dmNeedsTail(db *gorm.DB,pair string,after,last int64) (bool,error) {
 if after<=0 || last-after<=200 {return false,nil}
 var ids []int64
 err:=db.Model(&models.DirectNote{}).Where("pair = ? AND id > ? AND id <= ?",pair,after,last).
  Order("id ASC").Offset(200).Limit(1).Pluck("id",&ids).Error
 return len(ids)>0,err
}

func dmHistory(c *gin.Context) {
 me,peer:=common.GetCurrentUser(c).Id,idcodec.Decode(c.Query("peer"))
 if peer<=0 || peer==me { c.Status(404);return }
 db:=sqls.DB().WithContext(c.Request.Context())
 t,err:=dmLoadThread(db,me,peer)
 if err!=nil {
  if errors.Is(err,gorm.ErrRecordNotFound){c.Status(404)}else{c.Status(500)}
  return
 }
 user:=models.User{Model:models.Model{Id:peer},Nickname:t.Nickname,Avatar:t.Avatar}
 remaining,rejected,err:=dmStrangerState(db,me,peer)
 if err!=nil {c.Status(500);return}
 canGreet,err:=dmCanGreet(db,me,remaining)
 if err!=nil {c.Status(500);return}
 person:=dmUserProfile(&user)
 person["country"]=t.Country
 person["remark"]=t.Remark
 if t.Remark!="" {person["name"]=t.Remark}
 revision,_:=strconv.ParseInt(c.Query("revision"),10,64)
 changed:=revision!=t.Revision
 last:=t.LastNote
 if last<=t.Cleared {last=0}
 // A reader browsing an older window needs only the latest cursor and permissions.
 if c.Query("meta")=="1" && !changed {ginx.WriteJSON(c,gin.H{"user":person,"revision":t.Revision,"blocked":t.Blocked,"unread":t.Unread,"last":last,"rows":[]gin.H{},"more":false,"strangerRemaining":remaining,"strangerRejected":rejected,"needsProfile":!canGreet});return}
 q:=db.Select("id","sender","body","mime","sent","client_id","reply_id","recalled").Where("pair = ?",dmPair(me,peer))
 q=dmVisible(q,me,t.Cleared)
 after,_:=strconv.ParseInt(c.Query("after"),10,64)
 reset:=changed
 if !changed && c.Query("catchup")=="1" && c.Query("before")=="0" {
  reset,err=dmNeedsTail(db,dmPair(me,peer),after,t.LastNote)
  if err!=nil {c.Status(500);return}
 }
 if after>0 && !reset {
  // Within a pair, sends serialize on both thread rows before allocating IDs.
  var notes []models.DirectNote
  if after!=t.LastNote && q.Where("id > ?",after).Order("id ASC").Limit(51).Find(&notes).Error!=nil {c.Status(500);return}
  more:=len(notes)>50
  if more {notes=notes[:50]}
  rows:=[]gin.H{}
  for _,n:=range notes {rows=append(rows,dmNote(n,me))}
  ginx.WriteJSON(c,gin.H{"user":person,"revision":t.Revision,"blocked":t.Blocked,"unread":t.Unread,"last":last,"rows":rows,"more":more,"strangerRemaining":remaining,"strangerRejected":rejected,"needsProfile":!canGreet})
  return
 }
 if before,_:=strconv.ParseInt(c.Query("before"),10,64);before>0 && !changed {q=q.Where("id < ?",before)}
 var notes []models.DirectNote
 if q.Order("id DESC").Limit(21).Find(&notes).Error!=nil {c.Status(500);return}
 more:=len(notes)>20
 if more { notes=notes[:20] }
 rows:=[]gin.H{}
 for i:=len(notes)-1;i>=0;i-- {rows=append(rows,dmNote(notes[i],me))}
 ginx.WriteJSON(c,gin.H{"user":person,"revision":t.Revision,"blocked":t.Blocked,"unread":t.Unread,"last":last,"rows":rows,"more":more,"strangerRemaining":remaining,"strangerRejected":rejected,"needsProfile":!canGreet,"reset":reset})
}

func dmRead(c *gin.Context) {
 me,peer:=common.GetCurrentUser(c).Id,idcodec.Decode(c.Query("peer"))
 last,_:=strconv.ParseInt(c.Query("last"),10,64)
 res:=sqls.DB().Model(&models.DirectThread{}).Where("owner = ? AND peer = ? AND last_note = ? AND unread > 0",me,peer,last).Update("unread",0)
 if res.Error!=nil {c.Status(500);return}
 if res.RowsAffected>0 {dmNotify(me,"read:"+idcodec.Encode(peer))}
 ginx.WriteJSON(c,gin.H{"ok":true})
}

func dmMedia(c *gin.Context) {
 me:=common.GetCurrentUser(c).Id
 id,_:=strconv.ParseInt(c.Param("id"),10,64)
 var n models.DirectNote
 if id<1 || sqls.DB().WithContext(c.Request.Context()).Table("t_direct_note n").Select("n.media,n.mime").Joins("JOIN t_direct_thread t ON t.owner=? AND t.peer=CASE WHEN n.sender=? THEN n.recipient ELSE n.sender END",me,me).Where("n.id=? AND n.id>t.cleared AND n.recalled=0 AND ((n.sender=? AND n.sender_hidden=0) OR (n.recipient=? AND n.recipient_hidden=0))",id,me,me).Where("n.sent > ?",time.Now().Add(-dmMediaLife).UnixMilli()).Take(&n).Error!=nil || n.Media=="" {
  c.Status(404);return
 }
 c.Header("X-Content-Type-Options","nosniff")
 c.Header("Content-Security-Policy","default-src 'none'; media-src 'self'; img-src 'self'; sandbox")
 c.Header("Cross-Origin-Resource-Policy","same-origin")
 c.Header("Content-Type",n.Mime)
 c.File(filepath.Join(dmDir,filepath.Base(n.Media)))
}

const dmMaxAudio = 4 << 20

// Multipart parsing already validated the part length. Allocate once for
// format checks that may inspect codec markers near the end of a recording.
func dmReadAudio(src io.Reader, size int64) ([]byte,error) {
 if size<12 || size>dmMaxAudio {return nil,errors.New("invalid audio size")}
 data:=make([]byte,size)
 if _,err:=io.ReadFull(src,data);err!=nil {return nil,err}
 return data,nil
}

func dmStore(n *models.DirectNote, data []byte) error {
 _,n.Mime=audioFormat(data)
 if n.Mime=="" {return errors.New("unsupported")}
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
var dmClientIDConflict=errors.New("消息编号已被使用")
var dmClientIDPattern=regexp.MustCompile("^[0-9a-f]{32}$")

// The lookup is scoped to the authenticated sender; a key cannot be reused
// for a different recipient. Legacy requests have no client ID.
func dmLookupClientID(db *gorm.DB, sender, peer int64, id *string) (int64,error) {
 if id==nil {return 0,nil}
 var note models.DirectNote
 err:=db.Select("id","recipient").Where("sender = ? AND client_id = ?",sender,*id).Take(&note).Error
 if errors.Is(err,gorm.ErrRecordNotFound){return 0,nil}
 if err!=nil{return 0,err}
 if note.Recipient!=peer{return 0,dmClientIDConflict}
 return note.Id,nil
}
var dmStrangerLimit=errors.New("最多发送3条消息，等待对方回复后可继续")
var dmProfileRequired=errors.New("请先公开语伴资料并填写国籍、母语和学习语言")

func dmCanGreet(db *gorm.DB, me int64, remaining int) (bool,error) {
 if remaining<0 {return true,nil}
 var p models.PartnerProfile
 err:=db.Select("visible","country","native","learning").Where("user_id=?",me).Limit(1).Find(&p).Error
 return p.Visible && dmCountry(p.Country) && dmLanguage(p.Native) && dmLanguage(p.Learning) && p.Native!=p.Learning,err
}

var dmNewLimit=errors.New("24小时内最多主动联系10位新语伴")
var dmRejected=errors.New("对方不接收陌生人消息")
var dmLink=errors.New("对方回复前不能发送链接")
var dmLinkPattern=regexp.MustCompile("(?i)(https?://|www\\.|[a-z0-9-]+\\.(?:com|net|org|xyz|cn|me|io|app|link|best|top|cc|site|vip|co|ly)(?:[/:?#]|\\b))")

// Negative remaining means that the other participant has already replied.
// Queries use the pair/sender index; no scans of the recipient's whole inbox.
func dmStrangerState(tx *gorm.DB, me, peer int64) (remaining int, rejected bool, err error) {
 pair:=dmPair(me,peer)
 var state struct {
  Remaining int
  Replied bool
  Rejected bool
 }
 // Bound both probes even for very long threads. Keep the caller's
 // transaction so sends still check permissions under the thread locks.
 err=tx.Raw(`SELECT CASE WHEN EXISTS (
   SELECT 1 FROM t_direct_note WHERE pair=? AND sender=?
  ) OR EXISTS (SELECT 1 FROM t_direct_thread WHERE owner=? AND peer=? AND expired_sent>0) THEN 1 ELSE 0 END AS replied, 3 - COALESCE((SELECT expired_sent FROM t_direct_thread WHERE owner=? AND peer=?),0) - (SELECT COUNT(*) FROM (
   SELECT id FROM t_direct_note WHERE pair=? AND sender=? LIMIT 3
  ) AS sent) AS remaining,
  COALESCE((SELECT reject_strangers FROM t_partner_profile WHERE user_id=?),0) AS rejected`,
  pair,peer,peer,me,me,peer,pair,me,peer).Scan(&state).Error
 if err!=nil {return 0,false,err}
 if state.Replied {return -1,false,nil}
 return max(0,state.Remaining),state.Rejected,nil
}

func dmCheckStranger(remaining int, rejected bool, text string, recent int64) error {
 if remaining<0 {return nil}
 if rejected {return dmRejected}
 if remaining==0 {return dmStrangerLimit}
 if dmLinkPattern.MatchString(text) {return dmLink}
 if remaining==3 && recent>=10 {return dmNewLimit}
 return nil
}

func dmRecentContactCount(tx *gorm.DB, me, since int64) (int64,error) {
 var ids []int64
 // Only the first note in each pair is a new contact. The sender/sent
 // and pair/id indexes bound this check to recent outgoing messages.
 err:=tx.Table("t_direct_note AS recent").
  Where("recent.sender = ? AND recent.sent >= ?",me,since).
  Where("NOT EXISTS (SELECT 1 FROM t_direct_note AS prior WHERE prior.pair = recent.pair AND prior.id < recent.id)").
  Limit(10).Pluck("recent.id",&ids).Error
 return int64(len(ids)),err
}

func dmWrite(c *gin.Context) {
 u:=common.GetCurrentUser(c)
 me,peer:=u.Id,idcodec.Decode(c.Query("peer"))
 fail:=func(msg string){ginx.WriteJSON(c,ginx.ErrorMessage(msg))}
 if peer<=0 || peer==me {fail("请选择其他用户");return}
 blocking:=strings.HasSuffix(c.FullPath(),"/block")
 var clientID *string
 if !blocking {
  if raw:=c.GetHeader("X-Direct-Request");raw!="" {
   if !dmClientIDPattern.MatchString(raw){fail("消息编号无效");return}
   clientID=&raw
   // Retry after a lost response, even if account limits have since changed.
   id,err:=dmLookupClientID(sqls.DB(),me,peer,clientID)
   if err!=nil {if errors.Is(err,dmClientIDConflict){fail(err.Error())}else{c.Status(500)};return}
   if id>0 {ginx.WriteJSON(c,gin.H{"ok":true,"id":id});return}
  }
 }
 other:=services.UserService.Get(peer)
 if other==nil || (!blocking && (other.Status!=constants.StatusOk || other.IsForbidden())) {fail("暂时无法联系该用户");return}
 if _,busy:=dmSending.LoadOrStore(me,true);busy {fail("请稍后再试");return}
 defer dmSending.Delete(me)
 n:=models.DirectNote{Sender:me,Recipient:peer,Pair:dmPair(me,peer),Sent:time.Now().UnixMilli(),ClientID:clientID}
 if !blocking {
  if err:=services.UserService.CheckPostStatus(u);err!=nil {ginx.WriteJSON(c,err);return}
  var count int64
  if sqls.DB().Model(&models.DirectNote{}).Where("sender = ? AND sent > ?",me,n.Sent-60000).Count(&count).Error!=nil || count>=40 {fail("发送过快，请稍后再试");return}
  c.Request.Body=http.MaxBytesReader(c.Writer,c.Request.Body,(4<<20)+(32<<10))
  if c.Request.ParseMultipartForm(128<<10)!=nil || c.Request.MultipartForm==nil {fail("请发送文字或 4 MB 以内的文件");return}
  defer c.Request.MultipartForm.RemoveAll()
  n.ReplyID,_=strconv.ParseInt(c.PostForm("replyId"),10,64)
  n.Body=strings.TrimSpace(c.PostForm("text"))
  if !utf8.ValidString(n.Body) || utf8.RuneCountInString(n.Body)>2000 {fail("最多 2000 字");return}
  if len(services.ForbiddenWordService.Check(n.Body))>0 {fail("内容包含违禁词，请修改后重试");return}
  if len(c.Request.MultipartForm.File["file"])>0 {
   if sqls.DB().Model(&models.DirectNote{}).Where("sender = ? AND sent > ? AND media <> ''",me,n.Sent-3600000).Count(&count).Error!=nil || count>=60 {fail("本小时媒体发送已达上限");return}
   f,header,err:=c.Request.FormFile("file")
   if err!=nil {fail("无法读取附件");return}
   defer f.Close()
   data,err:=dmReadAudio(f,header.Size)
   if err!=nil || dmStore(&n,data)!=nil {fail("仅支持 4 MB 以内的音频");return}
  }
  if n.Body=="" && n.Media=="" {fail("消息不能为空");return}
 }
 var duplicate int64
 err:=sqls.DB().Transaction(func(tx *gorm.DB)error{
  // Serialize first-contact checks across processes using the sender's existing account row.
  if !blocking {
   var sender models.User
   if err:=tx.Clauses(clause.Locking{Strength:"UPDATE"}).Select("id").Where("id = ?",me).Take(&sender).Error;err!=nil{return err}
   // Recheck under the sender lock for concurrent requests on different processes.
   id,err:=dmLookupClientID(tx,me,peer,clientID)
   if err!=nil{return err}
   if id>0 {duplicate=id;return nil}
  }
  a,b:=me,peer
  if a>b {a,b=b,a}
  // Acquire both rows in stable order, including concurrent first contact.
  for _,t:=range []models.DirectThread{{Owner:a,Peer:b},{Owner:b,Peer:a}} {
   if err:=tx.Clauses(clause.OnConflict{DoNothing:true}).Create(&t).Error;err!=nil{return err}
   var locked models.DirectThread
   if err:=tx.Clauses(clause.Locking{Strength:"UPDATE"}).Where("owner = ? AND peer = ?",t.Owner,t.Peer).Take(&locked).Error;err!=nil{return err}
   if t.Owner==me && n.ReplyID!=0 {
    var original models.DirectNote
    if dmVisible(tx,me,locked.Cleared).Select("id").Where("pair=? AND id=? AND recalled=0",n.Pair,n.ReplyID).Take(&original).Error!=nil {return dmBlocked}
   }
   if !blocking && locked.Blocked {return dmBlocked}
  }
  own:=tx.Model(&models.DirectThread{}).Where("owner = ? AND peer = ?",me,peer)
  if blocking {return own.Update("blocked",c.Query("value")=="1").Error}
  remaining,rejected,err:=dmStrangerState(tx,me,peer)
  if err!=nil {return err}
  // Reject invalid messages before any daily-contact lookup.
  if err:=dmCheckStranger(remaining,rejected,n.Body,0);err!=nil{return err}
  ok,err:=dmCanGreet(tx,me,remaining)
  if err!=nil{return err}
  if !ok{return dmProfileRequired}
  if remaining==3 {
   count,err:=dmRecentContactCount(tx,me,n.Sent-24*60*60*1000)
   if err!=nil {return err}
   if err:=dmCheckStranger(remaining,rejected,n.Body,count);err!=nil{return err}
  }
  if err:=tx.Create(&n).Error;err!=nil{return err}
  if err:=own.Update("last_note",n.Id).Error;err!=nil{return err}
  return tx.Model(&models.DirectThread{}).Where("owner = ? AND peer = ?",peer,me).Updates(map[string]any{"last_note":n.Id,"unread":gorm.Expr("unread + 1")}).Error
 })
 if err!=nil {
  if n.Media!="" {os.Remove(filepath.Join(dmDir,n.Media))}
  if errors.Is(err,dmBlocked){fail("当前会话无法发送消息")}else if errors.Is(err,dmClientIDConflict){fail(err.Error())}else if errors.Is(err,dmProfileRequired)||errors.Is(err,dmStrangerLimit)||errors.Is(err,dmRejected)||errors.Is(err,dmNewLimit)||errors.Is(err,dmLink){fail(err.Error())}else{fail("保存失败，请重试")}
  return
 }
 if duplicate>0 {
  if n.Media!="" {os.Remove(filepath.Join(dmDir,n.Media))}
  ginx.WriteJSON(c,gin.H{"ok":true,"id":duplicate});return
 }
 if blocking {
  // Keep block notifications generic.
  dmNotify(me,"update")
  dmNotify(peer,"update")
 } else {
  dmNotify(me,"thread:"+idcodec.Encode(peer))
  dmNotify(peer,"thread:"+idcodec.Encode(me))
 }
 if blocking {ginx.WriteJSON(c,gin.H{"ok":true})}else{ginx.WriteJSON(c,gin.H{"ok":true,"id":n.Id})}
}

// SSE separates transient calling from invalidations. History and media always recheck the session.
var dmMu sync.Mutex
var dmSubs=map[int64]map[chan string]bool{}
// A single pending signal per subscriber. If the pending event was for
// another thread, widen it so no conversation misses an invalidation.
func dmQueueUpdate(ch chan string, event string) {
 select {
 case ch<-event: return
 default:
 }
 select {
 case pending:=<-ch:
  if pending!=event {event="update"}
 default:
 }
 // Only dmNotify writes and it owns dmMu; readers can only free space.
 ch<-event
}
func dmNotify(id int64, event string) {
 dmMu.Lock()
 defer dmMu.Unlock()
 for ch:=range dmSubs[id] {dmQueueUpdate(ch,event)}
}
func dmLive(c *gin.Context) {
 id:=common.GetCurrentUser(c).Id
 ch:=make(chan string,1)
 dmMu.Lock()
 if dmSubs[id]==nil {if len(dmSubs)>=presenceLimit {dmMu.Unlock();c.Status(429);return};dmSubs[id]=map[chan string]bool{};dmOnlineSnapshot=nil}
 if len(dmSubs[id])>=6 {dmMu.Unlock();c.Status(429);return}
 dmSubs[id][ch]=true
 calls:=make(chan string,8); dmCalls[ch]=calls
 dmMu.Unlock()
 defer func(){dmMu.Lock();delete(dmCalls,ch);delete(dmSubs[id],ch);if len(dmSubs[id])==0{delete(dmSubs,id);dmOnlineSnapshot=nil;dmRememberSeen(id,time.Now())};dmMu.Unlock()}()
 c.Header("Content-Type","text/event-stream")
 c.Header("X-Accel-Buffering","no")
 ticker:=time.NewTicker(25*time.Second)
 defer ticker.Stop()
 // Stagger native EventSource reconnects after a deploy or network outage.
 msg:=fmt.Sprintf("retry: %d\ndata: update\n\n",4000+rand.IntN(4001))
 for {
  if _,err:=io.WriteString(c.Writer,msg);err!=nil{return}
  c.Writer.Flush()
  select {
  case <-c.Request.Context().Done():return
  case event:=<-ch:msg="data: "+event+"\n\n"
  case packet:=<-calls:msg="event: call\ndata: "+packet+"\n\n"
  case <-ticker.C:msg="event: presence\ndata: tick\n\n"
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


func dmVisible(db *gorm.DB, me, cleared int64) *gorm.DB {
 return db.Where("id > ? AND ((sender=? AND sender_hidden=0) OR (recipient=? AND recipient_hidden=0))",cleared,me,me)
}

func dmManage(c *gin.Context) {
 me,peer:=common.GetCurrentUser(c).Id,idcodec.Decode(c.Query("peer"))
 if peer<=0 || peer==me {c.Status(400);return}
 c.Request.Body=http.MaxBytesReader(c.Writer,c.Request.Body,8192)
 if c.Request.ParseMultipartForm(8192)!=nil {c.Status(400);return}
 defer c.Request.MultipartForm.RemoveAll()
 action:=c.PostForm("action")
 id,_:=strconv.ParseInt(c.PostForm("id"),10,64)
 if err:=dmEdit(sqls.DB().WithContext(c.Request.Context()),me,peer,action,c.PostForm("value"),id);err!=nil {c.Status(400);return}
 dmNotify(me,"update")
 if action=="recall" {dmNotify(peer,"update")}
 ginx.WriteJSON(c,gin.H{"ok":true})
}

func dmEdit(db *gorm.DB,me,peer int64,action,value string,id int64) error {
 var media string
 err:=db.Transaction(func(tx *gorm.DB)error{
  var thread models.DirectThread
  lock:=clause.Locking{Strength:"UPDATE"}
  if action=="remark" || action=="pin" {
   var user models.User
   if err:=tx.Clauses(lock).Select("id").Where("id=?",me).Take(&user).Error;err!=nil{return err}
   if action=="remark" {
    var target models.User
    if err:=tx.Select("id").Where("id=?",peer).Take(&target).Error;err!=nil{return err}
    if err:=tx.Clauses(clause.OnConflict{DoNothing:true}).Create(&models.DirectThread{Owner:me,Peer:peer}).Error;err!=nil{return err}
   }
  }
  if action=="recall" {
   var pair []models.DirectThread
   if err:=tx.Clauses(lock).Where("(owner=? AND peer=?) OR (owner=? AND peer=?)",me,peer,peer,me).Order("owner").Find(&pair).Error;err!=nil{return err}
   if len(pair)!=2 {return dmBlocked}
  }
  if err:=tx.Clauses(lock).Where("owner=? AND peer=?",me,peer).Take(&thread).Error;err!=nil{return err}
  own:=func()*gorm.DB{return tx.Model(&models.DirectThread{}).Where("owner=? AND peer=?",me,peer)}
  rev:=gorm.Expr("revision + 1")
  switch action {
  case "remark":
   value=strings.TrimSpace(value)
   if !utf8.ValidString(value)||utf8.RuneCountInString(value)>60 {return dmBlocked}
   return own().Update("remark",value).Error
  case "mute":
   return own().Update("muted",value=="1").Error
  case "pin":
   if !thread.Pinned && value=="1" {
    var count int64
    if err:=tx.Model(&models.DirectThread{}).Where("owner=? AND pinned=1",me).Count(&count).Error;err!=nil{return err}
    if count>=30 {return dmBlocked}
   }
   return own().Update("pinned",value=="1").Error
  case "clear","remove":
   changes:=map[string]any{"cleared":max(thread.LastNote,thread.Cleared),"unread":0,"revision":rev}
   if action=="remove" {changes["last_note"]=0;changes["pinned"]=false}
   return own().Updates(changes).Error
  case "delete","recall":
   var n models.DirectNote
   if err:=dmVisible(tx,me,thread.Cleared).Where("id=? AND pair=?",id,dmPair(me,peer)).Take(&n).Error;err!=nil{return err}
   if action=="recall" {
    if n.Sender!=me || n.Recalled {return dmBlocked}
    media=n.Media
    if err:=tx.Model(&n).Updates(map[string]any{"body":"","mime":"","media":"","recalled":true,"reply_id":0}).Error;err!=nil{return err}
    return tx.Model(&models.DirectThread{}).Where("(owner=? AND peer=?) OR (owner=? AND peer=?)",me,peer,peer,me).Update("revision",rev).Error
   }
   field:="recipient_hidden"
   if n.Sender==me {field="sender_hidden"}
   if err:=tx.Model(&n).Update(field,true).Error;err!=nil{return err}
   changes:=map[string]any{"revision":rev}
   if thread.LastNote==id {
    var prev []models.DirectNote
    if err:=dmVisible(tx,me,thread.Cleared).Select("id").Where("pair=?",n.Pair).Order("id DESC").Limit(1).Find(&prev).Error;err!=nil{return err}
    if len(prev)>0 {changes["last_note"]=prev[0].Id} else {changes["cleared"]=id}
   }
   if n.Recipient==me && thread.Unread>0 {
    var newer int64
    if err:=tx.Model(&models.DirectNote{}).Where("pair=? AND recipient=? AND recipient_hidden=0 AND id>?",n.Pair,me,id).Count(&newer).Error;err!=nil{return err}
    if newer<thread.Unread {changes["unread"]=thread.Unread-1}
   }
   return own().Updates(changes).Error
  }
  return dmBlocked
 })
 if err==nil && media!="" {os.Remove(filepath.Join(dmDir,filepath.Base(media)))}
 return err
}
