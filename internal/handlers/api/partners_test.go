package api

import ("testing";"time")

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
 oldSubs,oldSeen:=dmSubs,dmLastSeen
 dmSubs=map[int64]map[chan struct{}]bool{1:{make(chan struct{},1):true}}
 dmLastSeen=map[int64]time.Time{}
 dmRememberSeen(2,time.Now().Add(-time.Minute))
 dmRememberSeen(3,time.Now().Add(-25*time.Hour))
 dmMu.Unlock()
 defer func(){dmMu.Lock();dmSubs,dmLastSeen=oldSubs,oldSeen;dmMu.Unlock()}()
 states:=dmPresenceFor([]int64{1,2,3,4})
 if !states[1].Online||states[2].Online||states[2].LastActive==0||states[3].LastActive!=0||states[4].LastActive!=0 {t.Fatalf("unexpected states: %#v",states)}
 if ids:=dmOnlineIDs();len(ids)!=1||ids[0]!=1 {t.Fatalf("bad online IDs: %v",ids)}
 dmMu.Lock()
 for i:=int64(10);i<10+presenceLimit+10;i++ {dmRememberSeen(i,time.Now())}
 size:=len(dmLastSeen)
 dmMu.Unlock()
 if size>presenceLimit {t.Fatalf("unbounded presence map: %d",size)}
}
