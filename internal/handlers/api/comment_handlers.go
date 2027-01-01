package api

import (
	"bbs-go/internal/models/req"
	"bbs-go/internal/models/constants"
	"bbs-go/internal/pkg/common"
	"bbs-go/internal/spam"
	"strconv"

	"github.com/gin-gonic/gin"

	"bbs-go/internal/pkg/ginx"
	"bbs-go/internal/pkg/params"

	"bbs-go/internal/handlers/render"
	"bbs-go/internal/services"
	"github.com/mlogclub/simple/web"
)

func CommentComments(ctx *gin.Context) {
	var (
		cursor, _     = params.GetInt64(ctx, "cursor")
		entityType, _ = params.Get(ctx, "entityType")
		entityId      = common.GetID(ctx, "entityId")
		currentUser   = common.GetCurrentUser(ctx)
	)
	var author int64
	if entityType == constants.EntityTopic && (ctx.Query("authorOnly") == "1" || ctx.Query("teacher") == "1") {
		topic := services.TopicService.Get(entityId)
		if topic == nil || topic.UserId <= 0 || topic.Status != constants.StatusOk {
			ginx.WriteJSON(ctx, ginx.CursorData([]any{}, "0", false))
			return
		}
		author = topic.UserId
	}
	comments, cursor, hasMore := services.CommentService.GetComments(entityType, entityId, cursor, author)
	ginx.WriteJSON(ctx, ginx.CursorData(render.BuildComments(comments, currentUser, author == 0, false), strconv.FormatInt(cursor, 10), hasMore))

}

func CommentReplies(ctx *gin.Context) {
	var (
		cursor, _    = params.GetInt64(ctx, "cursor")
		commentId, _ = params.GetInt64(ctx, "commentId")
	)
	currentUser := common.GetCurrentUser(ctx)
	comments, cursor, hasMore := services.CommentService.GetReplies(commentId, cursor, 10)
	ginx.WriteJSON(ctx, ginx.CursorData(render.BuildComments(comments, currentUser, false, true), strconv.FormatInt(cursor, 10), hasMore))

}

func CommentCreate(ctx *gin.Context) {
	user := common.GetCurrentUser(ctx)
	if err := services.UserService.CheckPostStatus(user); err != nil {
		ginx.WriteJSON(ctx, err)
		return
	}
	var body req.CreateCommentReq
	if err := ginx.Bind(ctx, &body); err != nil {
		ginx.WriteJSON(ctx, err)
		return
	}
	if lessonThread(body.EntityType, body.DecodedEntityId()) && len(body.ParsedImageList()) > 0 {
		if !canTeach(user) {
			ginx.WriteJSON(ctx, ginx.ErrorMessage("仅教师可在话题回复中发布图片"))
			return
		}
		if body.Content == "" {
			body.Content = "图片回复"
		}
	}
	if body.VoiceKey != "" {
		if !validReplyAudio(body.VoiceKey, user.Id, canTeach(user)) || !lessonThread(body.EntityType, body.DecodedEntityId()) {
			ginx.WriteJSON(ctx, ginx.ErrorMessage("语音只能回复有效话题"))
			return
		}
		if body.Content == "" {
			body.Content = "语音回复"
		}
	}
	body.UserAgent = web.GetUserAgent(ctx.Request)
	body.Ip = web.GetRequestIP(ctx.Request)
	if err := spam.CheckComment(user, body); err != nil {
		ginx.WriteJSON(ctx, err)
		return
	}

	comment, err := services.CommentService.Publish(user.Id, body)
	if err != nil {
		ginx.WriteJSON(ctx, err)
		return
	}

	ginx.WriteJSON(ctx, render.BuildComment(comment))

}

func validReplyAudio(key string, uid int64, teacher bool) bool {
	return validAudioKey(key, uid, "voice") || (teacher && validAudioKey(key, uid, "lesson"))
}

func CommentRemove(ctx *gin.Context) {
	id, err := strconv.ParseInt(ctx.Param("id"), 10, 64)
	if err != nil {
		ginx.WriteJSON(ctx, err)
		return
	}
	user := common.GetCurrentUser(ctx)
	if err := services.CommentService.DeleteByUser(user, id); err != nil {
		ginx.WriteJSON(ctx, err)
		return
	}
	ginx.WriteJSON(ctx, nil)

}
