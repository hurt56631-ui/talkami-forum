package api

import (
	"bytes"
	"crypto/rand"
	"encoding/base32"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"bbs-go/internal/models/constants"
	"bbs-go/internal/pkg/common"
	"bbs-go/internal/pkg/ginx"
	"bbs-go/internal/pkg/uploader"
	"bbs-go/internal/services"

	"github.com/gin-gonic/gin"
)

func lessonThread(kind string, id int64) bool {
	if kind == constants.EntityComment {
		parent := services.CommentService.Get(id)
		if parent == nil || parent.Status != constants.StatusOk {
			return false
		}
		kind, id = parent.EntityType, parent.EntityId
	}
	if kind != constants.EntityTopic || id <= 0 {
		return false
	}
	topic := services.TopicService.Get(id)
	return topic != nil && topic.Status == constants.StatusOk
}

func audioURL(key string) string {
	if key == "" {
		return ""
	}
	return services.UploadService.ObjectURL(key)
}

var audioFile = regexp.MustCompile(`^[A-Z2-7]{26}\.(mp3|wav|ogg|webm|m4a)$`)

func audioPrefix(uid int64, kind string) string {
	return fmt.Sprintf("classroom/%s/%d/", kind, uid)
}

func validAudioKey(key string, uid int64, kind string) bool {
	name, ok := strings.CutPrefix(key, audioPrefix(uid, kind))
	return ok && audioFile.MatchString(name)
}

// Only store known media containers with a server-selected extension and MIME.
func audioFormat(b []byte) (string, string) {
	if len(b) < 12 {
		return "", ""
	}
	switch {
	case string(b[:4]) == "RIFF" && string(b[8:12]) == "WAVE":
		return "wav", "audio/wav"
	case string(b[:4]) == "OggS" && (bytes.Contains(b, []byte("OpusHead")) || bytes.Contains(b, []byte("vorbis"))):
		return "ogg", "audio/ogg"
	case bytes.HasPrefix(b, []byte{0x1a, 0x45, 0xdf, 0xa3}) && bytes.Contains(b, []byte("webm")) && bytes.Contains(b, []byte("A_OPUS")):
		return "webm", "audio/webm"
	case string(b[4:8]) == "ftyp" && (string(b[8:12]) == "M4A " || bytes.Contains(b, []byte("mp4a")) || http.DetectContentType(b) == "video/mp4"):
		return "m4a", "audio/mp4"
	case string(b[:3]) == "ID3" || (b[0] == 0xff && b[1]&0xe6 == 0xe2):
		return "mp3", "audio/mpeg"
	}
	return "", ""
}

var audioCooldown sync.Map

func UploadLessonAudio(ctx *gin.Context) {
	user := common.GetCurrentUser(ctx)
	if err := services.UserService.CheckPostStatus(user); err != nil {
		ginx.WriteJSON(ctx, err)
		return
	}
	fail := func(msg string) { ginx.WriteJSON(ctx, ginx.ErrorMessage(msg)) }
	kind := ctx.Query("kind")
	limit := int64(4 << 20)
	if kind == "lesson" {
        if !canTeach(user) { fail("仅教师可上传教学音频"); return }
		limit = 16 << 20
	} else if kind != "voice" {
		fail("不支持该音频类型")
		return
	}
	if _, busy := audioCooldown.LoadOrStore(user.Id, true); busy {
		fail("请稍后再上传")
		return
	}
	defer func() { time.AfterFunc(2*time.Second, func() { audioCooldown.Delete(user.Id) }) }()
	ctx.Request.Body = http.MaxBytesReader(ctx.Writer, ctx.Request.Body, limit+(64<<10))
	file, header, err := ctx.Request.FormFile("audio")
	if err != nil {
		fail("无法读取音频，请检查文件大小")
		return
	}
	defer file.Close()
	if ctx.Request.MultipartForm != nil { defer ctx.Request.MultipartForm.RemoveAll() }
	if header.Size <= 0 || header.Size > limit {
		fail("音频大小超出限制")
		return
	}
	head := make([]byte, 4096)
	n, err := io.ReadFull(file, head)
	if err != nil && err != io.ErrUnexpectedEOF {
		fail("音频读取失败")
		return
	}
	ext, mime := audioFormat(head[:n])
	if ext == "" || (kind == "voice" && ext != "webm" && ext != "ogg" && ext != "m4a") {
		fail("无法识别音频，请使用支持的浏览器录音或教学音频")
		return
	}
	var nonce [16]byte
	rand.Read(nonce[:])
	name := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(nonce[:])
	key := audioPrefix(user.Id, kind) + name + "." + ext
	_, err = services.UploadService.PutObject(key, io.MultiReader(bytes.NewReader(head[:n]), file),
		&uploader.PutOptions{ContentType: mime, ContentLength: header.Size})
	if err != nil {
		fail("上传失败，请检查存储配置")
		return
	}
	ginx.WriteJSON(ctx, map[string]string{"key": key, "url": audioURL(key)})
}

 // One column retains the legacy single key; new clients join up to eight validated keys.
func validAudioList(value string, uid int64, previous string) bool {
 if value=="" {return true}
 keys:=strings.Split(value,"\n")
 if len(keys)>8 {return false}
 old:=map[string]bool{}
 for _,key:=range strings.Split(previous,"\n"){old[key]=true}
 seen:=map[string]bool{}
 for _,key:=range keys {
  if key=="" || seen[key] || (!old[key] && !validAudioKey(key,uid,"lesson")) {return false}
  seen[key]=true
 }
 return true
}
func lessonClips(value string) []map[string]string {
 clips:=[]map[string]string{}
 for _,key:=range strings.Split(value,"\n"){
  if key!="" {clips=append(clips,map[string]string{"key":key,"url":audioURL(key)})}
 }
 return clips
}
func firstAudioKey(value string) string {
 key,_,_:=strings.Cut(value,"\n")
 return key
}
