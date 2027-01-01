package api

import (
 "testing"
 "strings"
 "bbs-go/internal/models"
 "github.com/glebarez/sqlite"
 "gorm.io/gorm"
 "gorm.io/gorm/schema"
)

func TestDirectStrangerLinks(t *testing.T) {
 for _, sample:=range []string{"https://example.com", "WWW.EXAMPLE.COM", "example.com/path", "访问 https://example.org"} {
  if !dmLinkPattern.MatchString(sample) {t.Errorf("expected link to be restricted: %q",sample)}
 }
 for _, sample:=range []string{"你好，一起学中文吗？", "Hello, can we practice?", "မင်္ဂလာပါ"} {
  if dmLinkPattern.MatchString(sample) {t.Errorf("unexpected link match: %q",sample)}
 }
}

func TestDirectStrangerLimits(t *testing.T) {
 for _,test:=range []struct{remaining int; rejected bool; text string; recent int64; want error}{
  {3,false,"你好",9,nil},
  {3,false,"你好",10,dmNewLimit},
  {2,false,"你好",10,nil},
  {1,false,"你好",0,nil},
  {0,false,"你好",0,dmStrangerLimit},
  {3,true,"你好",0,dmRejected},
  {1,true,"你好",0,dmRejected},
  {3,false,"https://example.com",0,dmLink},
  {-1,true,"https://example.com",100,nil},
 } {
  if got:=dmCheckStranger(test.remaining,test.rejected,test.text,test.recent);got!=test.want {
   t.Errorf("remaining %d, rejected %v, recent %d: got %v want %v",test.remaining,test.rejected,test.recent,got,test.want)
  }
 }
}

func TestDirectRequestIdempotency(t *testing.T) {
 t.Run("request account must match active session",func(t *testing.T) {
  for _,tc:=range []struct{header,query string;ok bool}{
   {"","",true},{"a","",true},{"","a",true},{"a","a",true},
   {"b","",false},{"","b",false},{"b","a",false},{"a","b",false},
  } {
   if dmAccountMatches(tc.header,tc.query,"a")!=tc.ok {t.Errorf("wrong account match: %+v",tc)}
  }
 })
 db,err:=gorm.Open(sqlite.Open(":memory:"),&gorm.Config{NamingStrategy:schema.NamingStrategy{TablePrefix:"t_",SingularTable:true}})
 if err!=nil {t.Fatal(err)}
 conn,err:=db.DB();if err!=nil {t.Fatal(err)};defer conn.Close();conn.SetMaxOpenConns(1)
 // Simulate upgrading a database already containing legacy messages.
 if err:=db.Exec("CREATE TABLE t_direct_note (id INTEGER PRIMARY KEY AUTOINCREMENT, pair TEXT NOT NULL, sender INTEGER NOT NULL, recipient INTEGER, body TEXT, media TEXT, mime TEXT, sent INTEGER)").Error;err!=nil {t.Fatal(err)}
 if err:=db.Exec("INSERT INTO t_direct_note(pair,sender,recipient,body) VALUES ('1:2',1,2,'old'),('1:2',1,2,'old2')").Error;err!=nil {t.Fatal(err)}
 if err:=db.AutoMigrate(&models.DirectNote{});err!=nil {t.Fatal(err)}
 key:="0123456789abcdef0123456789abcdef"
 first:=models.DirectNote{Pair:"1:2",Sender:1,Recipient:2,Body:"new",ClientID:&key}
 if err:=db.Create(&first).Error;err!=nil {t.Fatal(err)}
 var saved models.DirectNote
 if err:=db.Select("id","sender","body","mime","sent","client_id").Where("id = ?",first.Id).Take(&saved).Error;err!=nil {t.Fatal(err)}
 if dmNote(saved,1)["clientId"]!=key {t.Fatal("sender cannot match history to request")}
 if _,ok:=dmNote(saved,2)["clientId"];ok {t.Fatal("recipient saw sender request ID")}
 if _,ok:=dmNote(models.DirectNote{Sender:1},1)["clientId"];ok {t.Fatal("legacy note has request ID")}
 if got,err:=dmLookupClientID(db,1,2,&key);err!=nil||got!=first.Id {t.Fatalf("retry returned %d %v, want %d",got,err,first.Id)}
 if _,err:=dmLookupClientID(db,1,3,&key);err!=dmClientIDConflict {t.Fatalf("cross-peer key accepted: %v",err)}
 if got,err:=dmLookupClientID(db,2,1,&key);err!=nil||got!=0 {t.Fatalf("sender scope leaked: %d %v",got,err)}
 second:=models.DirectNote{Pair:"1:2",Sender:1,Recipient:2,Body:"duplicate",ClientID:&key}
 if err:=db.Create(&second).Error;err==nil {t.Fatal("duplicate key accepted")}
 other:=models.DirectNote{Pair:"1:2",Sender:2,Recipient:1,Body:"other",ClientID:&key}
 if err:=db.Create(&other).Error;err!=nil {t.Fatal(err)}
 for i:=0;i<2;i++ {if err:=db.Create(&models.DirectNote{Pair:"1:2",Sender:1,Recipient:2}).Error;err!=nil {t.Fatal("legacy client rejected",err)}}
 var count int64
 if err:=db.Model(&models.DirectNote{}).Where("sender=1 AND client_id=?",key).Count(&count).Error;err!=nil||count!=1 {t.Fatalf("duplicate row: %d %v",count,err)}
}

func TestDirectReadPages(t *testing.T) {
 db:=setupTopicHandlerCategoryTestDB(t)
 if err:=db.AutoMigrate(&models.DirectNote{},&models.DirectThread{},&models.PartnerProfile{});err!=nil {t.Fatal(err)}
 exec:=func(sql string,args ...any){
  t.Helper()
  if err:=db.Exec(sql,args...).Error;err!=nil {t.Fatal(err)}
 }
 exec("CREATE TABLE t_user(id INTEGER PRIMARY KEY,nickname TEXT,avatar TEXT)")
 exec("INSERT INTO t_user VALUES (2,'two','pic'),(90,'new','')")
 info,err:=dmLoadThread(db,1,90)
 if err!=nil||info.Nickname!="new"||info.LastNote!=0||info.Blocked {t.Fatalf("new thread %+v %v",info,err)}
 if _,err:=dmLoadThread(db,1,88);err!=gorm.ErrRecordNotFound {t.Fatalf("missing user %v",err)}
 check:=func(want int,blocked bool){
  t.Helper()
  n,rejected,err:=dmStrangerState(db,1,2)
  if err!=nil||n!=want||blocked!=rejected {t.Fatalf("state %d %v %v",n,rejected,err)}
 }
 for i:=1;i<=201;i++ {
  exec("INSERT INTO t_direct_note(id,pair,sender,recipient) VALUES (?,?,?,?)",1000+i*5,"7:8",7,8)
 }
 for _,tc:=range []struct{pair string;after,last int64;want bool}{
  {"7:8",1000,2005,true},{"7:8",1000,2000,false},{"7:8",1005,2005,false},
  {"7:8",0,2005,false},{"1:2",1000,2005,false},{"7:8",2000,2005,false},
 } {
  got,err:=dmNeedsTail(db,tc.pair,tc.after,tc.last)
  if err!=nil||got!=tc.want {t.Fatalf("tail check %+v: %v %v",tc,got,err)}
 }
 check(3,false)
 exec("INSERT INTO t_partner_profile(user_id,reject_strangers) VALUES (2,1)")
 check(3,true)
 for i:=1;i<=4;i++ {
  exec("INSERT INTO t_direct_note(pair,sender,recipient) VALUES ('1:2',1,2)")
  check(max(0,3-i),true)
 }
 body:=strings.Repeat("中က",32)
 for peer:=int64(2);peer<=32;peer++ {
  text:=body
  if peer==32 {text+=strings.Repeat("缅",1900)}
  exec("INSERT INTO t_direct_note(id,pair,sender,recipient,body) VALUES (?,?,?,?,?)",100+peer,dmPair(1,peer),peer,1,text)
  exec("INSERT INTO t_direct_thread(owner,peer,last_note,unread,blocked) VALUES (1,?,?,2,1)",peer,100+peer)
 }
 check(-1,false)
 exec("INSERT INTO t_direct_note(id,pair,sender,recipient,body) VALUES (500,'2:3',2,3,'other')")
 exec("INSERT INTO t_direct_thread(owner,peer,last_note) VALUES (1,80,500),(2,3,500),(1,81,132)")
 info,err=dmLoadThread(db,1,2)
 if err!=nil||info.Unread!=2||!info.Blocked||info.LastNote!=102 {t.Fatalf("thread %+v %v",info,err)}
 queries:=0
 if err:=db.Callback().Query().After("gorm:query").Register("test:dm_page",func(tx *gorm.DB){if !tx.DryRun {queries++}});err!=nil {t.Fatal(err)}
 rows,more,err:=dmInboxPage(db,1,0)
 if err!=nil||queries!=1||len(rows)!=30||!more {t.Fatalf("head %d %d %v %v",queries,len(rows),more,err)}
 if rows[0].Body!=body+"…"||rows[0].Nickname!="用户"||rows[1].Body!=body||rows[29].Peer!=3 {t.Fatal("incorrect preview or boundary")}
 subset,extra,err:=dmInboxPage(db,1,0,2,32,80,81,90)
 if err!=nil||queries!=2||extra||len(subset)!=2||subset[0].Peer!=32||subset[1].Peer!=2||subset[1].Unread!=2 {t.Fatalf("scoped inbox %+v %v",subset,err)}
 other,_,err:=dmInboxPage(db,2,0,32)
 if err!=nil||queries!=3||len(other)!=0 {t.Fatal("cross-account inbox leak")}
 rows,more,err=dmInboxPage(db,1,rows[29].LastNote)
 if err!=nil||queries!=4||len(rows)!=1||more||rows[0].Nickname!="two"||rows[0].Avatar!="pic"||rows[0].Peer!=2 {t.Fatalf("tail %+v %v",rows,err)}
}

func TestDirectUploadBounds(t *testing.T) {
 for _,size:=range []int64{-1,0,11,dmMaxAudio+1} {
  if _,err:=dmReadAudio(nil,size);err==nil {t.Fatalf("accepted %d",size)}
 }
 if _,err:=dmReadAudio(strings.NewReader("short"),50);err==nil {t.Fatal("accepted truncated audio")}
 src:="OggS"+strings.Repeat("x",dmMaxAudio-12)+"OpusHead"
 data,err:=dmReadAudio(strings.NewReader(src),dmMaxAudio)
 if err!=nil||len(data)!=dmMaxAudio||cap(data)!=dmMaxAudio {t.Fatalf("audio buffer %d %d %v",len(data),cap(data),err)}
 if _,mime:=audioFormat(data);mime!="audio/ogg" {t.Fatal("lost codec marker")}
 db:=setupTopicHandlerCategoryTestDB(t)
 if err:=db.AutoMigrate(&models.DirectNote{});err!=nil {t.Fatal(err)}
 for peer:=int64(2);peer<=15;peer++ {
  for i:=0;i<2;i++ {
   n:=models.DirectNote{Sender:1,Recipient:peer,Pair:dmPair(1,peer),Sent:peer}
   if err:=db.Create(&n).Error;err!=nil {t.Fatal(err)}
  }
 }
 for since,want:=range map[int64]int64{1:10,6:10,7:9,15:1,16:0} {
  if got,err:=dmRecentContactCount(db,1,since);err!=nil||got!=want {t.Fatalf("since %d: %d %v",since,got,err)}
 }
}

func TestDirectManage(t *testing.T) {
 db:=setupTopicHandlerCategoryTestDB(t)
 if err:=db.AutoMigrate(&models.DirectNote{},&models.DirectThread{},&models.PartnerProfile{});err!=nil {t.Fatal(err)}
 exec:=func(sql string){
  t.Helper()
  if err:=db.Exec(sql).Error;err!=nil {t.Fatal(err)}
 }
 exec("CREATE TABLE t_user(id INTEGER PRIMARY KEY,nickname TEXT,avatar TEXT)")
 exec("INSERT INTO t_user VALUES (1,'one',''),(2,'two',''),(3,'three','')")
 exec("INSERT INTO t_partner_profile(user_id,visible,country) VALUES (2,1,'MM'),(1,0,'CN')")
 exec("INSERT INTO t_direct_thread(owner,peer,last_note,unread) VALUES (1,2,12,1),(2,1,12,0)")
 exec("INSERT INTO t_direct_note(id,pair,sender,recipient,body) VALUES (11,'1:2',1,2,'hello'),(12,'1:2',2,1,'world'),(13,'1:3',1,3,'private')")
 edit:=func(action,value string,id int64){
  t.Helper()
  if err:=dmEdit(db,1,2,action,value,id);err!=nil {t.Fatal(action,err)}
 }
 for _,tc:=range []struct{me int64; remaining int; want bool}{{1,3,false},{1,2,false},{1,-1,true},{2,3,false},{3,3,false}} {
  if ok,err:=dmCanGreet(db,tc.me,tc.remaining);err!=nil||ok!=tc.want {t.Fatal("greeting visibility",tc,err)}
 }
 exec("UPDATE t_partner_profile SET native='my',learning='zh' WHERE user_id=2")
 if ok,err:=dmCanGreet(db,2,3);err!=nil||!ok {t.Fatal("public greeting",err)}
 exec("UPDATE t_partner_profile SET country='' WHERE user_id=2")
 if ok,err:=dmCanGreet(db,2,3);err!=nil||ok {t.Fatal("missing nationality allowed",err)}
 exec("UPDATE t_partner_profile SET country='MM' WHERE user_id=2")
 edit("remark","小明",0);edit("mute","1",0);edit("pin","1",0)
 rows,_,err:=dmInboxPage(db,1,-1)
 if err!=nil||len(rows)!=1||!rows[0].Muted||!rows[0].Pinned||rows[0].Country!="MM"||rows[0].Remark!="小明"{t.Fatalf("settings %+v %v",rows,err)}
 other,err:=dmLoadThread(db,2,1)
 if err!=nil||other.Country!=""||other.Remark!="" {t.Fatalf("privacy %+v %v",other,err)}
 if dmEdit(db,1,2,"recall","",12)==nil||dmEdit(db,1,2,"delete","",13)==nil {t.Fatal("invalid message ownership")}
 edit("delete","",12)
 mine,err:=dmLoadThread(db,1,2)
 if err!=nil||mine.LastNote!=11||mine.Unread!=0 {t.Fatalf("delete %+v %v",mine,err)}
 var notes []models.DirectNote
 if err:=dmVisible(db,2,0).Where("pair=?","1:2").Find(&notes).Error;err!=nil||len(notes)!=2 {t.Fatal("peer lost message")}
 edit("recall","",11)
 var note models.DirectNote
 if err:=db.Take(&note,11).Error;err!=nil||!note.Recalled||note.Body!="" {t.Fatal("recall failed")}
 other,err=dmLoadThread(db,2,1)
 if err!=nil||other.Revision!=1 {t.Fatal("other device not invalidated")}
 edit("clear","",0)
 rows,_,err=dmInboxPage(db,1,0)
 if err!=nil||len(rows)!=1||rows[0].Body!=""||!rows[0].BlankNote {t.Fatal("clear preview")}
 edit("remove","",0)
 rows,_,err=dmInboxPage(db,1,0)
 if err!=nil||len(rows)!=0 {t.Fatal("remove failed")}
 exec("INSERT INTO t_direct_note(id,pair,sender,recipient,body) VALUES (14,'1:2',2,1,'new')")
 exec("UPDATE t_direct_thread SET last_note=14 WHERE owner=1 AND peer=2")
 mine,err=dmLoadThread(db,1,2)
 if err!=nil {t.Fatal(err)}
 if err:=dmVisible(db,1,mine.Cleared).Where("pair=?","1:2").Find(&notes).Error;err!=nil||len(notes)!=1||notes[0].Id!=14 {t.Fatal("old history restored")}
}
