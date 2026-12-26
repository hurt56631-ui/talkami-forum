package api
import("testing";"bbs-go/internal/models")
func TestTeachingMedia(t *testing.T){
 if canTeach(nil)||canTeach(&models.User{Roles:"user"})||!canTeach(&models.User{Roles:"teacher"})||!canTeach(&models.User{Roles:"owner"}){t.Fatal("role guard")}
 if !addsTopicMedia("<p><IMG SRC='x'></p>","",false)||!addsTopicMedia("![a][ref]\n\n[ref]: https://example.com/a.png","",true)||addsTopicMedia("<p>edit</p><img src='x'>","<img src='x'>",false){t.Fatal("media guard")}
 const voice="classroom/voice/12/AAAAAAAAAAAAAAAAAAAAAAAAAA.webm"
 const lesson="classroom/lesson/12/AAAAAAAAAAAAAAAAAAAAAAAAAA.mp3"
 if !validTopicAudio(voice,12,"",false)||validTopicAudio(lesson,12,"",false)||!validTopicAudio(lesson,12,lesson,false)||!validTopicAudio(lesson,12,"",true)||validTopicAudio(voice,13,"",false){t.Fatal("audio guard")}
}

func TestReplyAudioPermissions(t *testing.T) {
 const name = "ABCDEFGHIJKLMNOPQRSTUVWXYZ.webm"
 const lesson = "classroom/lesson/42/" + name
 const voice = "classroom/voice/42/" + name
 if !validReplyAudio(voice,42,false) || !validReplyAudio(voice,42,true) || !validReplyAudio(lesson,42,true) { t.Fatal("allowed audio rejected") }
 if validReplyAudio(lesson,42,false) || validReplyAudio(lesson,43,true) || validReplyAudio(voice,43,false) || validReplyAudio("../"+voice,42,true) { t.Fatal("unauthorized audio accepted") }
}
