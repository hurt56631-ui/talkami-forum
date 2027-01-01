package render

import (
	"bbs-go/internal/models"
	"bbs-go/internal/models/constants"
	"bbs-go/internal/models/resp"
	"bbs-go/internal/pkg/common"
	html2 "bbs-go/internal/pkg/html"
	"bbs-go/internal/pkg/idcodec"
	"bbs-go/internal/pkg/markdown"
	"bbs-go/internal/pkg/text"
	"bbs-go/internal/services"
	"html"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/mlogclub/simple/sqls"
	"github.com/mlogclub/simple/common/arrays"
	"github.com/mlogclub/simple/common/strs"
)

func BuildTopic(ctx *gin.Context, topic *models.Topic) *resp.TopicResponse {
	rsp := _buildTopic(topic, true)
	if rsp == nil {
		return nil
	}

	if currentUser := common.GetCurrentUser(ctx); currentUser != nil {
		rsp.Liked = services.UserLikeService.Exists(currentUser.Id, constants.EntityTopic, topic.Id)
		rsp.Favorited = services.FavoriteService.IsFavorited(currentUser.Id, constants.EntityTopic, topic.Id)
	}

	if vote := services.VoteService.Get(topic.VoteId); vote != nil {
		rsp.Vote = BuildVote(ctx, vote)
	}

	// 附件仅在帖子详情接口返回。
	list := services.AttachmentService.ListByTopicId(topic.Id)
	if len(list) > 0 {
		var currentUser *models.User
		if u := common.GetCurrentUser(ctx); u != nil {
			currentUser = u
		}
		rsp.Attachments = BuildAttachmentResponses(list, currentUser)
	}

	return rsp
}

// BuildAttachmentResponses 将附件列表转为 AttachmentResponse 列表；currentUser 为 nil 时 downloaded 均为 false（如编辑表单）
func BuildAttachmentResponses(list []models.Attachment, currentUser *models.User) []resp.AttachmentResponse {
	if len(list) == 0 {
		return nil
	}
	atts := make([]resp.AttachmentResponse, 0, len(list))
	downloadedMap := make(map[string]bool)
	if currentUser != nil && len(list) > 0 {
		attachmentIds := make([]string, 0, len(list))
		for _, att := range list {
			attachmentIds = append(attachmentIds, att.Id)
		}
		for _, attachmentId := range services.AttachmentService.FindDownloadedAttachmentIds(currentUser.Id, attachmentIds) {
			downloadedMap[attachmentId] = true
		}
	}

	for _, att := range list {
		atts = append(atts, resp.AttachmentResponse{
			Id:            att.Id,
			FileName:      att.FileName,
			FileSize:      att.FileSize,
			DownloadScore: att.DownloadScore,
			DownloadCount: att.DownloadCount,
			Downloaded:    downloadedMap[att.Id],
		})
	}
	return atts
}

func BuildSimpleTopic(topic *models.Topic) *resp.TopicResponse {
	buildContent := constants.IsTweetTopicType(topic.Type) // 动态时渲染内容
	return _buildTopic(topic, buildContent)
}

func BuildSimpleTopics(ctx *gin.Context, topics []models.Topic) []resp.TopicResponse {
	if len(topics) == 0 {
		return nil
	}

	topicIds := make([]int64, 0, len(topics))
	var categoryIds []int64
	seen := make(map[int64]bool)
	for _, topic := range topics {
		topicIds = append(topicIds, topic.Id)
		if topic.CategoryId > 0 && !seen[topic.CategoryId] {
			seen[topic.CategoryId] = true
			categoryIds = append(categoryIds, topic.CategoryId)
		}
	}
	categories, tags := services.TopicService.LoadListMetadata(topicIds, categoryIds)
	var likedTopicIds []int64
	if currentUser := common.GetCurrentUser(ctx); currentUser != nil {
		likedTopicIds = services.UserLikeService.IsLiked(currentUser.Id, constants.EntityTopic, topicIds)
	}

	responses := make([]resp.TopicResponse, 0, len(topics))
	for _, topic := range topics {
		item := buildTopicFields(&topic, constants.IsTweetTopicType(topic.Type))
		item.Category = BuildCategory(categories[topic.CategoryId])
		item.Tags = BuildTags(tags[topic.Id])
		item.Liked = arrays.Contains(topic.Id, likedTopicIds)
		if vote := services.VoteService.Get(topic.VoteId); vote != nil {
			item.Vote = BuildVote(ctx, vote)
		}
		responses = append(responses, *item)
	}
    authors := make([]**resp.UserInfo,0,len(responses))
    for i := range responses {
        authors=append(authors,&responses[i].User)
    }
    attachPublicFlags(authors)
    return responses
}

func _buildTopic(topic *models.Topic, buildContent bool) *resp.TopicResponse {
	if topic == nil {
		return nil
	}

	rsp := buildTopicFields(topic, buildContent)
	attachPublicFlags([]**resp.UserInfo{&rsp.User})
	if topic.CategoryId > 0 {
		rsp.Category = BuildCategory(services.CategoryService.Get(topic.CategoryId))
	}
	rsp.Tags = BuildTags(services.TopicService.GetTopicTags(topic.Id))
	return rsp
}

func buildTopicFields(topic *models.Topic, buildContent bool) *resp.TopicResponse {
	rsp := &resp.TopicResponse{}

	rsp.Id = idcodec.Encode(topic.Id)
	rsp.Type = topic.Type
	if topic.LessonAudio != "" {
		for _,key:=range strings.Split(topic.LessonAudio,"\n") {if key!="" {rsp.LessonAudioURLs=append(rsp.LessonAudioURLs,services.UploadService.ObjectURL(key))}}
		if len(rsp.LessonAudioURLs)>0 {rsp.LessonAudioURL=rsp.LessonAudioURLs[0]}
	}
	rsp.QaStatus = topic.QaStatus
	rsp.AcceptedCommentId = topic.AcceptedCommentId
	rsp.SolvedAt = topic.SolvedAt
	rsp.BountyScore = topic.BountyScore
	rsp.Title = topic.Title
	rsp.User = BuildUserInfoDefaultIfNull(topic.UserId)
	rsp.LastCommentTime = topic.LastCommentTime
	rsp.CreateTime = topic.CreateTime
	rsp.ViewCount = topic.ViewCount
	rsp.CommentCount = topic.CommentCount
	rsp.LikeCount = topic.LikeCount
	rsp.Recommend = topic.Recommend
	rsp.RecommendTime = topic.RecommendTime
	rsp.Sticky = topic.Sticky
	rsp.StickyTime = topic.StickyTime
	rsp.Status = topic.Status

	// 构建内容
	if buildContent {
		if !constants.IsTweetTopicType(topic.Type) && topic.ContentType != constants.ContentTypeText {
			contentHtml := topic.Content
			if topic.ContentType == constants.ContentTypeMarkdown {
				contentHtml = markdown.ToHTML(topic.Content)
			}
			rsp.Content, rsp.Toc = handleTopicHtmlContent(contentHtml)
		} else {
			rsp.Content = strings.ReplaceAll(html.EscapeString(topic.Content), "\n", "<br>")
		}
	} else {
		if !constants.IsTweetTopicType(topic.Type) && topic.ContentType != constants.ContentTypeText {
			contentHtml := topic.Content
			if topic.ContentType == constants.ContentTypeMarkdown {
				contentHtml = markdown.ToHTML(topic.Content)
			}
			rsp.Summary = html2.GetSummary(contentHtml, 128)
		} else {
			rsp.Summary = text.GetSummary(topic.Content, 128)
		}
	}

	if constants.IsTweetTopicType(topic.Type) {
		if strs.IsBlank(topic.Content) {
			rsp.Content = "分享图片"
		} else {
			rsp.Content = html.EscapeString(topic.Content)
		}
	}
	if buildContent {
		rsp.ImageList = BuildImageList(topic.ImageList)
	}

	return rsp
}

// Load only opted-in country codes, once per page. Copy the response user
// before decorating it so cached account objects remain untouched.
func attachPublicFlags(authors []**resp.UserInfo) {
    slots:=make(map[int64][]**resp.UserInfo)
    var ids []int64
    for _,slot:=range authors {
        if *slot==nil || (*slot).Id=="" {continue}
        id:=idcodec.Decode((*slot).Id)
        if id<=0 {continue}
        if len(slots[id])==0 {ids=append(ids,id)}
        slots[id]=append(slots[id],slot)
    }
    if len(ids)==0 {return}
    var profiles []models.PartnerProfile
    if err:=sqls.DB().Select("user_id","country").
        Where("visible = ? AND country <> '' AND user_id IN ?",true,ids).
        Find(&profiles).Error;err!=nil {return}
    for _,profile:=range profiles {
        for _,slot:=range slots[profile.UserID] {
            user:=**slot
            user.Country=profile.Country
            *slot=&user
        }
    }
}
