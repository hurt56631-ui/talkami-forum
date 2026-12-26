package api

import "testing"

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
