package services

import (
	"bbs-go/internal/models"
	"bbs-go/internal/models/constants"
	"bbs-go/internal/permissions"
	"bbs-go/internal/pkg/config"
	"bbs-go/internal/repositories"
	"testing"

	"github.com/mlogclub/simple/common/dates"
	"github.com/mlogclub/simple/sqls"
)

func setupCommentServiceTestDB(t *testing.T) {
	t.Helper()
	config.Instance = &config.Config{Language: config.DefaultLanguage}
	db := setupTestDB(t)
	if err := db.AutoMigrate(&models.Comment{}, &models.Role{}, &models.UserRole{}, &models.Permission{}, &models.RolePermission{}); err != nil {
		t.Fatalf("auto migrate comment: %v", err)
	}
	PermissionService.ClearCache()
}

func mustCreateComment(t *testing.T, comment *models.Comment) *models.Comment {
	t.Helper()
	if comment.Status == 0 {
		comment.Status = constants.StatusOk
	}
	if err := repositories.CommentRepository.Create(sqls.DB(), comment); err != nil {
		t.Fatalf("create comment: %v", err)
	}
	return comment
}

func TestCommentService_DeleteByUserRejectsNonAuthorWithoutPermission(t *testing.T) {
	setupCommentServiceTestDB(t)
	comment := mustCreateComment(t, &models.Comment{
		UserId:      10,
		EntityType:  constants.EntityTopic,
		EntityId:    20,
		Content:     "hello",
		ContentType: constants.ContentTypeText,
	})

	regularUser := &models.User{Roles: ""}
	if err := CommentService.DeleteByUser(regularUser, comment.Id); err == nil {
		t.Fatalf("expected permission error for regular user")
	}

	got := CommentService.Get(comment.Id)
	if got == nil {
		t.Fatalf("expected comment to still exist")
	}
	if got.Status != constants.StatusOk {
		t.Fatalf("expected comment status ok, got %d", got.Status)
	}
}

func TestCommentService_DeleteByUserAllowsAuthor(t *testing.T) {
	setupCommentServiceTestDB(t)
	comment := mustCreateComment(t, &models.Comment{
		UserId:      10,
		EntityType:  constants.EntityTopic,
		EntityId:    20,
		Content:     "hello",
		ContentType: constants.ContentTypeText,
	})

	author := &models.User{Model: models.Model{Id: 10}}
	if err := CommentService.DeleteByUser(author, comment.Id); err != nil {
		t.Fatalf("delete by author: %v", err)
	}

	got := CommentService.Get(comment.Id)
	if got == nil {
		t.Fatalf("expected comment to still exist")
	}
	if got.Status != constants.StatusDeleted {
		t.Fatalf("expected comment status deleted, got %d", got.Status)
	}
}

func TestCommentService_DeleteByUserAllowsCommentDeletePermission(t *testing.T) {
	setupCommentServiceTestDB(t)
	comment := mustCreateComment(t, &models.Comment{
		UserId:      10,
		EntityType:  constants.EntityTopic,
		EntityId:    20,
		Content:     "hello",
		ContentType: constants.ContentTypeText,
	})
	now := dates.NowTimestamp()
	moderator := mustCreateUser(t, now)
	role := mustCreateRole(t, "comment-moderator", constants.StatusOk)
	permission := mustCreatePermission(t, permissions.PermissionCommentDelete.Code, constants.StatusOk)
	mustAssignRole(t, moderator, role)
	mustGrantPermission(t, role, permission)

	if err := CommentService.DeleteByUser(moderator, comment.Id); err != nil {
		t.Fatalf("delete with comment permission: %v", err)
	}

	got := CommentService.Get(comment.Id)
	if got == nil {
		t.Fatalf("expected comment to still exist")
	}
	if got.Status != constants.StatusDeleted {
		t.Fatalf("expected comment status deleted, got %d", got.Status)
	}
}

func TestCommentService_DeleteByUserAllowsOwner(t *testing.T) {
	setupCommentServiceTestDB(t)
	comment := mustCreateComment(t, &models.Comment{
		UserId:      10,
		EntityType:  constants.EntityComment,
		EntityId:    20,
		Content:     "reply",
		ContentType: constants.ContentTypeText,
	})

	ownerUser := &models.User{Roles: constants.RoleOwner}
	if err := CommentService.DeleteByUser(ownerUser, comment.Id); err != nil {
		t.Fatalf("delete by owner: %v", err)
	}

	got := CommentService.Get(comment.Id)
	if got == nil {
		t.Fatalf("expected comment to still exist")
	}
	if got.Status != constants.StatusDeleted {
		t.Fatalf("expected comment status deleted, got %d", got.Status)
	}
}

func TestTopicAuthorOnly(t *testing.T) {
	setupCommentServiceTestDB(t)
	add := func(kind string, id, user int64) int64 {
		return mustCreateComment(t, &models.Comment{EntityType: kind, EntityId: id, UserId: user, Content: "hello", ContentType: constants.ContentTypeText}).Id
	}
	parent := add(constants.EntityTopic, 50, 2)
	first := add(constants.EntityComment, parent, 1)
	add(constants.EntityComment, add(constants.EntityTopic, 51, 2), 1)
	last := add(constants.EntityTopic, 50, 1)
	add(constants.EntityComment, last, 2)
	items, cursor, more := CommentService.GetComments(constants.EntityTopic, 50, 0, 1)
	if len(items) != 2 || items[0].Id != first || cursor != last || more {
		t.Fatalf("unexpected author results: %+v", items)
	}
	items, _, _ = CommentService.GetComments(constants.EntityTopic, 50, first, 1)
	if len(items) != 1 || items[0].Id != last {
		t.Fatal("incorrect author pagination")
	}
}

func TestTeacherRoleSync(t *testing.T) {
	setupCommentServiceTestDB(t)
	for i := 0; i < 2; i++ {
		if err := PermissionService.SyncDefinitions(); err != nil {
			t.Fatal(err)
		}
	}
	var roles []models.Role
	if err := sqls.DB().Where("code = ?", "teacher").Find(&roles).Error; err != nil || len(roles) != 1 || roles[0].Name != "老师" || roles[0].Type != constants.RoleTypeSystem {
		t.Fatalf("teacher registration: %+v %v", roles, err)
	}
	var grants int64
	if err := sqls.DB().Model(&models.RolePermission{}).Where("role_id = ?", roles[0].Id).Count(&grants).Error; err != nil || grants != 0 {
		t.Fatal("unexpected teacher grants")
	}
}

func TestNestedReplyUpdatesActivityWithoutDoubleCounting(t *testing.T) {
	setupCommentServiceTestDB(t)
	db := sqls.DB()
	if err := db.AutoMigrate(&models.Topic{}); err != nil {
		t.Fatal(err)
	}
	topic := &models.Topic{LastCommentTime: 100, CommentCount: 1}
	if err := db.Create(topic).Error; err != nil {
		t.Fatal(err)
	}
	parent := mustCreateComment(t, &models.Comment{EntityType: constants.EntityTopic, EntityId: topic.Id, UserId: 2, Content: "parent"})
	reply := &models.Comment{EntityId: parent.Id, UserId: 3, CreateTime: 200}
	if err := CommentService.onComment(db, reply); err != nil {
		t.Fatal(err)
	}
	got := TopicService.Get(topic.Id)
	if got == nil || got.LastCommentTime != 200 || got.CommentCount != 1 || got.LastCommentUserId != 3 {
		t.Fatalf("unexpected activity: %+v", got)
	}
}

func TestFirstUnreadAcrossThreads(t *testing.T) {
	setupCommentServiceTestDB(t)
	add := func(kind string, id, stamp int64) int64 {
		return mustCreateComment(t, &models.Comment{EntityType: kind, EntityId: id, UserId: 3,
			CreateTime: stamp, Content: "ok", ContentType: constants.ContentTypeText}).Id
	}
	for i := int64(1); i <= 25; i++ {
		add(constants.EntityTopic, 51, i)
	}
	parent := add(constants.EntityTopic, 51, 26)
	add(constants.EntityComment, add(constants.EntityTopic, 52, 27), 28)
	for i := int64(30); i < 42; i++ {
		add(constants.EntityComment, parent, i)
	}
	nested := add(constants.EntityComment, parent, 42)
	last := add(constants.EntityTopic, 51, 43)
	for _, test := range [][3]int64{{25,parent,parent},{41,parent,nested},{42,last,last},{43,0,0}} {
		root, reply := CommentService.FirstUnread(51,test[0])
		if root != test[1] || reply != test[2] {
			t.Fatalf("since %d: got %d/%d",test[0],root,reply)
		}
	}
}
