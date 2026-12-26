package api
import "testing"
func TestParseTranslation(t *testing.T){
 for _,tc:=range []struct{in,want string}{
 {`[[["hello","你好"],[" world","世界"]],null,"zh-CN"]`,"hello world"},
 {`{"translatedText":"你好"}`,"你好"},
 }{got,err:=parseTranslation([]byte(tc.in));if err!=nil||got!=tc.want{t.Fatalf("got %q %v",got,err)}}
 if _,err:=parseTranslation([]byte("[]"));err==nil{t.Fatal("expected invalid reply")}
}

func TestValidAudioList(t *testing.T){
 const a="classroom/lesson/12/AAAAAAAAAAAAAAAAAAAAAAAAAA.mp3"
 const b="classroom/lesson/12/BBBBBBBBBBBBBBBBBBBBBBBBBB.ogg"
 if !validAudioList(a+"\n"+b,12,"") || !validAudioList(a,12,"") || !validAudioList("",12,a) {t.Fatal("valid new or legacy clips rejected")}
 if validAudioList(a+"\n"+a,12,"") || validAudioList(a,13,"") || validAudioList(a+"\n",12,""){t.Fatal("invalid clips accepted")}
 if !validAudioList(a,13,a) {t.Fatal("legacy clip rejected")}
 if firstAudioKey(a+"\n"+b)!=a {t.Fatal("legacy key mismatch")}
}
