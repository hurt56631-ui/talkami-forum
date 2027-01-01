package api

import (
 "testing"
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
