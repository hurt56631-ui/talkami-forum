package api

import "testing"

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
