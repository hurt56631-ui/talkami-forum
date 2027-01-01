package api

import (
    "container/list"
    "testing"
    "time"

    "bbs-go/internal/models"
    "bbs-go/internal/models/constants"
    "github.com/glebarez/sqlite"
    "gorm.io/gorm"
    "gorm.io/gorm/schema"
)

func TestPartnerLanguage(t *testing.T) {
 for _,v:=range []string{"zh","my","en","th","vi","ja","ko","id","other"} {
  if !dmLanguage(v){t.Fatalf("expected supported language %q",v)}
 }
 for _,v:=range []string{"","english","zh; DROP TABLE","MY","x"} {
  if dmLanguage(v){t.Fatalf("accepted unsupported language %q",v)}
 }
}
func TestDirectPairStable(t *testing.T) {
 if dmPair(4,11)!="4:11" || dmPair(11,4)!="4:11" || dmPair(4,12)==dmPair(4,11){t.Fatal("pair keys invalid")}
}


func TestPartnerCursor(t *testing.T) {
 for _,v:=range []struct{input string; offline bool; id int64}{{"",false,0},{"o:123",false,123},{"a:456",true,456},{"invalid",false,0}} {
  off,id:=dmPartnerCursor(v.input)
  if off!=v.offline||id!=v.id {t.Fatalf("bad cursor: %s",v.input)}
 }
}

func TestPartnerPresence(t *testing.T) {
 dmMu.Lock()
 oldSubs,oldSeen,oldSnapshot:=dmSubs,dmLastSeen,dmOnlineSnapshot
 dmOnlineSnapshot=nil
 dmSubs=map[int64]map[chan string]bool{1:{make(chan string,1):true}}
 dmLastSeen=&dmVisits{byID: make(map[int64]*list.Element)}
 dmRememberSeen(2,time.Now().Add(-time.Minute))
 dmRememberSeen(3,time.Now().Add(-25*time.Hour))
 dmMu.Unlock()
 defer func(){dmMu.Lock();dmSubs,dmLastSeen,dmOnlineSnapshot=oldSubs,oldSeen,oldSnapshot;dmMu.Unlock()}()
 states:=dmPresenceFor([]int64{1,2,3,4})
 if !states[1].Online||states[2].Online||states[2].LastActive==0||states[3].LastActive!=0||states[4].LastActive!=0 {t.Fatalf("unexpected states: %#v",states)}
 if ids:=dmOnlineIDs();len(ids)!=1||ids[0]!=1 {t.Fatalf("bad online IDs: %v",ids)}
 dmMu.Lock()
 for i:=int64(10);i<10+presenceLimit+10;i++ {dmRememberSeen(i,time.Now())}
 dmRememberSeen(99,time.Now())
 size:=len(dmLastSeen.byID)
 nodes:=dmLastSeen.order.Len()
 dmMu.Unlock()
 if size!=nodes || size!=presenceLimit {t.Fatalf("unbounded presence map: %d",size)}
}

func TestDirectQueue(t *testing.T) {
    ch := make(chan string, 1)
    for i:=0; i<100; i++ { dmQueueUpdate(ch,"thread:one") }
    if got:=<-ch; got!="thread:one" {t.Fatal(got)}
    dmQueueUpdate(ch,"thread:one")
    dmQueueUpdate(ch,"read")
    dmQueueUpdate(ch,"thread:two")
    if got:=<-ch; got!="update" {t.Fatal(got)}
    ids:=[]int64{1,4,7}
    for before,want:=range map[int64]int{0:3,1:0,3:1,4:1,8:3} {
        if got:=len(onlineBefore(ids,before));got!=want {t.Fatalf("before %d: got %d want %d",before,got,want)}
    }
}

func TestPresenceBatchPrivacy(t *testing.T) {
    db,err:=gorm.Open(sqlite.Open(":memory:"),&gorm.Config{
        NamingStrategy:schema.NamingStrategy{TablePrefix:"t_",SingularTable:true},
    })
    if err!=nil { t.Fatal(err) }
    conn,err:=db.DB()
    if err!=nil { t.Fatal(err) }
    defer conn.Close()
    conn.SetMaxOpenConns(1)
    if err:=db.Exec("CREATE TABLE t_user(id INTEGER PRIMARY KEY, status INTEGER, forbidden_end_time INTEGER)").Error;err!=nil { t.Fatal(err) }
    if err:=db.AutoMigrate(&models.PartnerProfile{},&models.DirectThread{});err!=nil { t.Fatal(err) }
    ids:=make([]int64,24)
    for i:=range ids {
        id:=int64(i+1)
        ids[i]=id
        status:=constants.StatusOk
        if id==6 {status++}
        end:=int64(0)
        if id==7 {end=-1}
        if id==8 {end=time.Now().Add(time.Hour).UnixMilli()}
        if err:=db.Exec("INSERT INTO t_user VALUES (?,?,?)",id,status,end).Error;err!=nil {t.Fatal(err)}
        if id==9 {continue}
        profile:=models.PartnerProfile{UserID:id,Visible:id!=2,ShowPresence:id!=3}
        if err:=db.Create(&profile).Error;err!=nil {t.Fatal(err)}
    }
    for _,pair:=range [][2]int64{{1,4},{5,1},{11,12}} {
        if err:=db.Create(&models.DirectThread{Owner:pair[0],Peer:pair[1],Blocked:true}).Error;err!=nil {t.Fatal(err)}
    }
    queries:=0
    err=db.Callback().Query().After("gorm:query").Register("test:count",func(tx *gorm.DB){
        if !tx.DryRun {queries++}
    })
    if err!=nil {t.Fatal(err)}
    for _,batch:=range [][]int64{ids,ids[9:10],nil} {
        queries=0
        allowed,err:=dmAllowedPresence(db,1,batch)
        if err!=nil {t.Fatal(err)}
        expected:=0
        if len(batch)>0 {expected=1}
        if queries!=expected {t.Fatalf("queries %d want %d",queries,expected)}
        for _,id:=range allowed {if id<10 {t.Fatalf("private account %d leaked",id)}}
        want:=len(batch)
        if want==24 {want=15}
        if len(allowed)!=want {t.Fatalf("allowed %v, want %d",allowed,want)}
    }
}

func TestPartnerCountry(t *testing.T) {
 for _,value:=range []string{"MM","CN","TH","MY","US"} {
  if !dmCountry(value){t.Fatalf("valid country rejected: %q",value)}
 }
 for _,value:=range []string{"","ZZ","my","CN<script>","🇲🇲","中国","123"} {
  if dmCountry(value){t.Fatalf("invalid country accepted: %q",value)}
 }
}

func TestPartnerFiltersBeforePagination(t *testing.T) {
 db,err:=gorm.Open(sqlite.Open(":memory:"),&gorm.Config{
  NamingStrategy:schema.NamingStrategy{TablePrefix:"t_",SingularTable:true},
 })
 if err!=nil {t.Fatal(err)}
 conn,err:=db.DB();if err!=nil {t.Fatal(err)}
 defer conn.Close()
 conn.SetMaxOpenConns(1)
 if err:=db.Exec("CREATE TABLE t_user(id INTEGER PRIMARY KEY, status INTEGER, forbidden_end_time INTEGER,nickname TEXT,avatar TEXT)").Error;err!=nil {t.Fatal(err)}
 if err:=db.AutoMigrate(&models.PartnerProfile{},&models.DirectThread{});err!=nil {t.Fatal(err)}
 now:=time.Now().UnixMilli()
 for id:=int64(1);id<=60;id++ {
  status,end:=constants.StatusOk,int64(0)
  if id>=31 {status++}
  if id==28 {end=-1}
  if id==29 {end=now+60000}
  if err:=db.Exec("INSERT INTO t_user VALUES (?,?,?,'partner','portrait')",id,status,end).Error;err!=nil {t.Fatal(err)}
  if err:=db.Create(&models.PartnerProfile{UserID:id,Visible:id!=27,Country:"MM",Native:"my",Learning:"zh",HSK:2,ShowPresence:true}).Error;err!=nil {t.Fatal(err)}
 }
 for _,pair:=range [][2]int64{{1,30},{26,1}} {
  if err:=db.Create(&models.DirectThread{Owner:pair[0],Peer:pair[1],Blocked:true}).Error;err!=nil {t.Fatal(err)}
 }
 var rows []dmPartnerRow
 err=dmPartnerCandidates(db,1,"my","zh",2,now).Order("p.user_id DESC").Limit(25).Find(&rows).Error
 if err!=nil {t.Fatal(err)}
 if len(rows)!=24 || rows[0].UserID!=25 || rows[len(rows)-1].UserID!=2 {
  t.Fatalf("filtered rows before limit: length=%d rows=%#v",len(rows),rows)
 }
 var none []dmPartnerRow
 if err:=dmPartnerCandidates(db,1,"en","zh",2,now).Limit(25).Find(&none).Error;err!=nil||len(none)!=0 {t.Fatalf("language filter: %v %v",none,err)}
 queries:=0
 if err:=db.Callback().Query().After("gorm:query").Register("test:partner_count",func(tx *gorm.DB){if !tx.DryRun {queries++}});err!=nil{t.Fatal(err)}
 for _,tc:=range []struct{online []int64; only bool; count,want int}{
  {nil,false,1,24},{[]int64{1,2,3,26,27,28,29,30,31},false,2,24},
  {[]int64{1,2,3,26,27,28,29,30,31},true,1,2},{nil,true,0,0},
 }{
  queries=0
  entries,more,err:=dmDirectoryPage(db,1,"my","zh",2,now,tc.online,false,0,tc.only)
  if err!=nil||more||len(entries)!=tc.want||queries!=tc.count {t.Fatalf("got rows %d queries %d more %v err %v",len(entries),queries,more,err)}
  seen:=map[int64]bool{}
  for i,entry:=range entries{
   p:=entry.profile
   if seen[p.UserID]||p.UserID<2||p.UserID>25||p.Nickname!="partner"||p.Avatar!="portrait"||!p.ShowPresence {t.Fatalf("bad directory projection %+v",p)}
   if len(tc.online)>0 && i<2 && (entry.offline || p.UserID!=int64(3-i)){t.Fatal("online priority lost")}
   seen[p.UserID]=true
  }
 }
}
