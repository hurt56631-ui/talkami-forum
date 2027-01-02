package services

import (
	"bbs-go/internal/models/constants"
	"bbs-go/internal/models/req"
	"bbs-go/internal/permissions"
	"bbs-go/internal/pkg/errs"
	"bbs-go/internal/pkg/event"
	"bbs-go/internal/pkg/iplocator"
	"bbs-go/internal/pkg/locales"
	"errors"
	"log/slog"
	"strings"

	"bbs-go/internal/pkg/params"

	"github.com/mlogclub/simple/common/dates"
	"github.com/mlogclub/simple/common/jsons"
	"github.com/mlogclub/simple/common/strs"
	"github.com/mlogclub/simple/sqls"
	"github.com/sirupsen/logrus"
	"github.com/spf13/cast"
	"gorm.io/gorm"

	"bbs-go/internal/models"
	"bbs-go/internal/repositories"
)

var CommentService = newCommentService()

func newCommentService() *commentService {
	return &commentService{}
}

type commentService struct {
}

func (s *commentService) Get(id int64) *models.Comment {
	return repositories.CommentRepository.Get(sqls.DB(), id)
}

func (s *commentService) Take(where ...interface{}) *models.Comment {
	return repositories.CommentRepository.Take(sqls.DB(), where...)
}

func (s *commentService) Find(cnd *sqls.Cnd) []models.Comment {
	return repositories.CommentRepository.Find(sqls.DB(), cnd)
}

func (s *commentService) FindOne(cnd *sqls.Cnd) *models.Comment {
	return repositories.CommentRepository.FindOne(sqls.DB(), cnd)
}

func (s *commentService) FindPageByParams(params *params.QueryParams) (list []models.Comment, paging *sqls.Paging) {
	return repositories.CommentRepository.FindPageByParams(sqls.DB(), params)
}

func (s *commentService) FindPageByCnd(cnd *sqls.Cnd) (list []models.Comment, paging *sqls.Paging) {
	return repositories.CommentRepository.FindPageByCnd(sqls.DB(), cnd)
}

func (s *commentService) Count(cnd *sqls.Cnd) int64 {
	return repositories.CommentRepository.Count(sqls.DB(), cnd)
}

func (s *commentService) Create(t *models.Comment) error {
	return repositories.CommentRepository.Create(sqls.DB(), t)
}

func (s *commentService) Update(t *models.Comment) error {
	return repositories.CommentRepository.Update(sqls.DB(), t)
}

func (s *commentService) Updates(id int64, columns map[string]interface{}) error {
	return repositories.CommentRepository.Updates(sqls.DB(), id, columns)
}

func (s *commentService) UpdateColumn(id int64, name string, value interface{}) error {
	return repositories.CommentRepository.UpdateColumn(sqls.DB(), id, name, value)
}

func (s *commentService) Delete(id int64) error {
	comment := s.Get(id)
	if comment == nil || comment.Status == constants.StatusDeleted {
		return nil
	}
	if err := repositories.CommentRepository.UpdateColumn(sqls.DB(), id, "status", constants.StatusDeleted); err != nil {
		return err
	}
	// 用户跟帖计数 -1
	UserService.DecrCommentCount(comment.UserId)
	return nil
}

func (s *commentService) DeleteByUser(user *models.User, id int64) error {
	if user == nil {
		return errs.NotLogin()
	}
	comment := s.Get(id)
	if comment == nil || comment.Status == constants.StatusDeleted {
		return errors.New("comment not found")
	}
	if !PermissionService.CanManageOwnedResource(user, comment.UserId, permissions.PermissionCommentDelete.Code) {
		return errs.NoPermission()
	}
	return s.Delete(id)
}

// Publish 发表评论
func (s *commentService) Publish(userId int64, form req.CreateCommentReq) (*models.Comment, error) {
	form.Content = strings.TrimSpace(form.Content)
	entityId := form.DecodedEntityId()
	if strs.IsBlank(form.EntityType) {
		return nil, errors.New(locales.Get("comment.invalid_params"))
	}
	if entityId <= 0 {
		return nil, errors.New(locales.Get("comment.invalid_params"))
	}
	if strs.IsBlank(form.Content) {
		return nil, errors.New(locales.Get("comment.content_required"))
	}

	comment := &models.Comment{
		UserId:      userId,
		EntityType:  form.EntityType,
		EntityId:    entityId,
		Content:     form.Content,
		VoiceKey:    form.VoiceKey,
		ContentType: constants.ContentTypeText,
		QuoteId:     form.QuoteId,
		Status:      constants.StatusOk,
		UserAgent:   form.UserAgent,
		Ip:          form.Ip,
		IpLocation:  iplocator.IpLocation(form.Ip),
		CreateTime:  dates.NowTimestamp(),
	}

	imageList := form.ParsedImageList()
	if len(imageList) > 0 {
		imageListStr, err := jsons.ToStr(imageList)
		if err == nil {
			comment.ImageList = imageListStr
		} else {
			slog.Error(err.Error(), slog.Any("err", err))
		}
	}
	err := sqls.DB().Transaction(func(tx *gorm.DB) error {
		if err := AntiAbuseService.CheckComment(tx, userId, form.Ip); err != nil {
			return err
		}
		if err := repositories.CommentRepository.Create(tx, comment); err != nil {
			return err
		}

		switch form.EntityType {
		case constants.EntityTopic:
			if err := TopicService.onComment(tx, entityId, comment); err != nil {
				return err
			}
		case constants.EntityComment: // 二级评论
			if err := s.onComment(tx, comment); err != nil {
				return err
			}
		}
		return nil
	})

	if err != nil {
		return nil, err
	}

	// 用户跟帖计数
	UserService.IncrCommentCount(userId)
	// 发送事件
	event.Send(event.CommentCreateEvent{
		UserId:    userId,
		CommentId: comment.Id,
	})

	return comment, nil
}

// onComment 评论被回复（二级评论）
func (s *commentService) onComment(tx *gorm.DB, comment *models.Comment) error {
	if err := repositories.CommentRepository.UpdateColumn(tx, comment.EntityId, "comment_count", gorm.Expr("comment_count + 1")); err != nil {
		return err
	}
	// A nested reply changes activity without increasing the top-level count.
	parent := tx.Model(&models.Comment{}).Select("entity_id").
		Where("id = ? AND entity_type = ?", comment.EntityId, constants.EntityTopic)
	return tx.Model(&models.Topic{}).Where("id IN (?) AND last_comment_time < ?", parent, comment.CreateTime).
		Updates(map[string]interface{}{"last_comment_time": comment.CreateTime, "last_comment_user_id": comment.UserId}).Error
}

// // 统计数量
// func (s *commentService) Count(entityType string, entityId int64) int64 {
// 	var count int64 = 0
// 	sqls.DB().Model(&model.Comment{}).Where("entity_type = ? and entity_id = ?", entityType, entityId).Count(&count)
// 	return count
// }

// GetComments 列表
func (s *commentService) GetComments(entityType string, entityId int64, cursor int64, author ...int64) (comments []models.Comment, nextCursor int64, hasMore bool) {
	limit := 20
	cnd := sqls.NewCnd().Eq("status", constants.StatusOk).Limit(limit + 1)
	if entityType == constants.EntityTopic && len(author) > 0 && author[0] > 0 {
		// Include the author's nested replies under other users' comments.
		parents := sqls.DB().Model(&models.Comment{}).Select("id").
			Where("entity_type = ? AND entity_id = ? AND status = ?", entityType, entityId, constants.StatusOk)
		cnd.Eq("user_id", author[0]).Where("((entity_type = ? AND entity_id = ?) OR (entity_type = ? AND entity_id IN (?)))",
			entityType, entityId, constants.EntityComment, parents)
	} else {
		cnd.Eq("entity_type", entityType).Eq("entity_id", entityId)
	}
	if entityType == constants.EntityTopic {
		cnd.Asc("id")
		if cursor > 0 {
			cnd.Gt("id", cursor)
		}
	} else {
		cnd.Desc("id")
		if cursor > 0 {
			cnd.Lt("id", cursor)
		}
	}
	comments = repositories.CommentRepository.Find(sqls.DB(), cnd)
	hasMore = len(comments) > limit
	if hasMore {
		comments = comments[:limit]
	}
	nextCursor = cursor
	if len(comments) > 0 {
		nextCursor = comments[len(comments)-1].Id
	}
	return
}

// GetReplies 二级回复列表
func (s *commentService) GetReplies(commentId int64, cursor int64, limit int) (comments []models.Comment, nextCursor int64, hasMore bool) {
	cnd := sqls.NewCnd().Eq("entity_type", constants.EntityComment).Eq("entity_id", commentId).Eq("status", constants.StatusOk).Asc("id").Limit(limit)
	if cursor > 0 {
		cnd.Gt("id", cursor)
	}
	comments = s.Find(cnd)
	if len(comments) > 0 {
		nextCursor = comments[len(comments)-1].Id
		hasMore = len(comments) >= limit
	} else {
		nextCursor = cursor
	}
	return
}

// ScanByUser 按照用户扫描数据
func (s *commentService) ScanByUser(userId int64, callback func(comments []models.Comment)) {
	var cursor int64 = 0
	for {
		list := repositories.CommentRepository.Find(sqls.DB(), sqls.NewCnd().
			Eq("user_id", userId).Gt("id", cursor).Asc("id").Limit(1000))
		if len(list) == 0 {
			break
		}
		cursor = list[len(list)-1].Id
		callback(list)
	}
}

// ScanByUser 按照用户扫描数据
func (s *commentService) Scan(callback func(comments []models.Comment)) {
	var cursor int64 = 0
	for {
		logrus.Info("scan comments, cursor:" + cast.ToString(cursor))
		list := repositories.CommentRepository.Find(sqls.DB(), sqls.NewCnd().
			Gt("id", cursor).Asc("id").Limit(1000))
		if len(list) == 0 {
			break
		}
		cursor = list[len(list)-1].Id
		callback(list)
	}
}

func (s *commentService) IsCommented(userId int64, entityType string, entityId int64) bool {
	return s.FindOne(sqls.NewCnd().Where("user_id = ? and entity_id = ? and entity_type = ? and status = ?", userId, entityId, entityType, constants.StatusOk)) != nil
}

// FirstUnread finds the first visible comment or nested reply after the last visit.
// Return the root row as well so the client can load one page around the reply.
func (s *commentService) FirstUnread(topicID, since int64) (rootID, replyID int64) {
	if topicID <= 0 || since <= 0 {
		return
	}
	db := sqls.DB()
	parents := db.Model(&models.Comment{}).Select("id").
		Where("entity_type = ? AND entity_id = ? AND status = ?", constants.EntityTopic, topicID, constants.StatusOk)
	var first models.Comment
	err := db.Select("id", "entity_type", "entity_id").
		Where("status = ? AND create_time > ?", constants.StatusOk, since).
		Where("((entity_type = ? AND entity_id = ?) OR (entity_type = ? AND entity_id IN (?)))",
			constants.EntityTopic, topicID, constants.EntityComment, parents).
		Order("create_time ASC, id ASC").Limit(1).Find(&first).Error
	if err != nil || first.Id == 0 {
		return
	}
	if first.EntityType == constants.EntityComment {
		return first.EntityId, first.Id
	}
	return first.Id, first.Id
}
