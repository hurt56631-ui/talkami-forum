package api

import (
 "encoding/json"
 "errors"
 "net/http"
 "net/url"
 "os"
 "strings"
 "sync"
 "time"
 "unicode/utf8"
 "io"

 "bbs-go/internal/pkg/common"
 "bbs-go/internal/pkg/ginx"
 "github.com/gin-gonic/gin"
)

var translateSlots = make(chan struct{},4)
var translateMu sync.Mutex
var translateLast = map[int64]time.Time{}
var translateClient = &http.Client{Timeout:6*time.Second}
var translateLanguages = map[string]bool{"zh-CN":true,"zh-TW":true,"my":true,"en":true,"th":true,"vi":true,"ja":true,"ko":true,"id":true,"ms":true,"fr":true,"es":true,"hi":true}

func parseTranslation(body []byte)(string,error){
 var v []json.RawMessage
 if json.Unmarshal(body,&v)==nil && len(v)>0 {
  var rows [][]json.RawMessage
  if json.Unmarshal(v[0],&rows)==nil {
   var out strings.Builder
   for _,row:=range rows {if len(row)>0 {var s string;if json.Unmarshal(row[0],&s)==nil {out.WriteString(s)}}}
   if s:=out.String();strings.TrimSpace(s)!="" {return s,nil}
  }
 }
 var simple struct {Text string `json:"translatedText"`}
 if json.Unmarshal(body,&simple)==nil && strings.TrimSpace(simple.Text)!="" {return simple.Text,nil}
 return "",errors.New("invalid translation")
}

func dmTranslate(c *gin.Context){
 var in struct {Text string `json:"text"`; Target string `json:"target"`}
 c.Request.Body=http.MaxBytesReader(c.Writer,c.Request.Body,16384)
 if c.ShouldBindJSON(&in)!=nil || strings.TrimSpace(in.Text)=="" || utf8.RuneCountInString(in.Text)>2000 || !translateLanguages[in.Target] {c.Status(400);return}
 select {case translateSlots<-struct{}{}:defer func(){<-translateSlots}();default:c.Status(429);return}
 id:=common.GetCurrentUser(c).Id
 now:=time.Now()
 translateMu.Lock()
 if t,ok:=translateLast[id];ok && now.Sub(t)<time.Second {translateMu.Unlock();c.Status(429);return}
 for uid,t:=range translateLast {if now.Sub(t)>time.Minute {delete(translateLast,uid)}}
 if len(translateLast)>=4096 {translateMu.Unlock();c.Status(429);return}
 translateLast[id]=now
 translateMu.Unlock()
 endpoint:=os.Getenv("TALKAMI_TRANSLATE_URL")
 if endpoint=="" {endpoint="https://translate.googleapis.com/translate_a/single"}
 parsed,err:=url.Parse(endpoint)
 if err!=nil || parsed.Host=="" || (parsed.Scheme!="https" && parsed.Scheme!="http") {c.Status(503);return}
 q:=parsed.Query();q.Set("client","gtx");q.Set("sl","auto");q.Set("tl",in.Target);q.Set("dt","t");q.Set("q",in.Text);parsed.RawQuery=q.Encode()
 req,err:=http.NewRequestWithContext(c.Request.Context(),http.MethodGet,parsed.String(),nil)
 if err!=nil {c.Status(503);return}
 res,err:=translateClient.Do(req)
 if err!=nil {c.Status(502);return}
 defer res.Body.Close()
 if res.StatusCode!=200 {c.Status(502);return}
 body,err:=io.ReadAll(io.LimitReader(res.Body,131073))
 if err!=nil || len(body)>131072 {c.Status(502);return}
 translated,err:=parseTranslation(body)
 if err!=nil {c.Status(502);return}
 ginx.WriteJSON(c,gin.H{"text":translated})
}
