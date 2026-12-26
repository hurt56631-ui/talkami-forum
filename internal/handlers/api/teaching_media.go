package api

import (
 "strings"
 "sort"
 "io"
 "bbs-go/internal/models"
 "bbs-go/internal/models/constants"
 "bbs-go/internal/pkg/markdown"
 "golang.org/x/net/html"
)

// Staff with the teacher role, the administrator role or the owner role can publish teaching media.
func canTeach(u *models.User) bool {
 if u==nil{return false}
 for _,role:=range u.GetRoles(){if role=="teacher"||role=="admin"||role==constants.RoleOwner{return true}}
 return false
}

// Compare media tokens to preserve legacy images when a student's post is edited.
// Render Markdown before inspection so reference-style images are also checked.
func topicMediaRefs(content string, markdownContent bool) map[string]int {
 if markdownContent {content=markdown.ToHTML(content)}
 refs:=map[string]int{}
 z:=html.NewTokenizer(strings.NewReader(content))
 for {
  tt:=z.Next()
  if tt==html.ErrorToken {if z.Err()==io.EOF {break};break}
  if tt!=html.StartTagToken && tt!=html.SelfClosingTagToken {continue}
  t:=z.Token()
  switch t.Data {
  case "img","picture","audio","video","source","iframe","object","embed","svg","image":
   attrs:=[]string{}
   for _,a:=range t.Attr {switch a.Key {case "src","srcset","data","poster","href","xlink:href":attrs=append(attrs,a.Key+"="+a.Val)}}
   sort.Strings(attrs)
   refs[t.Data+"|"+strings.Join(attrs,"|")]++
  }
 }
 return refs
}
func addsTopicMedia(next,previous string, isMarkdown bool) bool {
 old:=topicMediaRefs(previous,isMarkdown)
 for key,count:=range topicMediaRefs(next,isMarkdown){if count>old[key]{return true}}
 return false
}
func validTopicAudio(value string, uid int64, previous string, teacher bool) bool {
 if value=="" {return true}
 keys:=strings.Split(value,"\n")
 if len(keys)>8{return false}
 old:=map[string]bool{}
 for _,key:=range strings.Split(previous,"\n"){old[key]=true}
 seen:=map[string]bool{}
 for _,key:=range keys{
  if key==""||seen[key]||(!old[key]&&!validAudioKey(key,uid,"voice")&&!(teacher&&validAudioKey(key,uid,"lesson"))){return false}
  seen[key]=true
 }
 return true
}
