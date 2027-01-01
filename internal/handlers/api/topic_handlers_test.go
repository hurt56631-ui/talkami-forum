package api

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"bbs-go/internal/models"
	"bbs-go/internal/models/constants"
	"bbs-go/internal/models/resp"
	"bbs-go/internal/pkg/config"
	"bbs-go/internal/services"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/mlogclub/simple/sqls"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
	"gorm.io/gorm/schema"
)

func TestCategoryNavsReturnsOnlyRealTopLevelCategories(t *testing.T) {
	previousConfig := config.Instance
	config.Instance = &config.Config{Language: config.DefaultLanguage}
	t.Cleanup(func() {
		config.Instance = previousConfig
	})

	db := setupTopicHandlerCategoryTestDB(t)
	mustCreateTopicHandlerCategory(t, db, &models.Category{
		Model:  models.Model{Id: 1},
		Name:   "real-root",
		Status: constants.StatusOk,
	})
	mustCreateTopicHandlerCategory(t, db, &models.Category{
		Model:    models.Model{Id: 2},
		Name:     "real-child",
		ParentId: 1,
		Status:   constants.StatusOk,
	})

	data := getCategoryNavs(t)
	if len(data) != 1 {
		t.Fatalf("expected one real top-level category, got %#v", data)
	}
	if data[0].Id != 1 {
		t.Fatalf("expected real category id 1, got %#v", data[0])
	}
	for _, item := range data {
		if item.Id <= 0 {
			t.Fatalf("category navs should not include built-in feed category %#v", item)
		}
	}
}

func setupTopicHandlerCategoryTestDB(t *testing.T) *gorm.DB {
	t.Helper()

	dsn := fmt.Sprintf("file:topic_handler_category_test_%d?mode=memory&cache=shared&_fk=1", time.Now().UnixNano())
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{
		NamingStrategy: schema.NamingStrategy{
			TablePrefix:   "t_",
			SingularTable: true,
		},
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("open sqlite db: %v", err)
	}

	sqlDB, err := db.DB()
	if err != nil {
		t.Fatalf("get sql db: %v", err)
	}
	sqlDB.SetMaxOpenConns(1)
	sqlDB.SetMaxIdleConns(1)
	t.Cleanup(func() {
		_ = sqlDB.Close()
	})

	sqls.SetDB(db)
	if err := db.AutoMigrate(&models.Category{}); err != nil {
		t.Fatalf("auto migrate categories: %v", err)
	}
	return db
}

func mustCreateTopicHandlerCategory(t *testing.T, db *gorm.DB, category *models.Category) {
	t.Helper()

	if err := db.Create(category).Error; err != nil {
		t.Fatalf("create category: %v", err)
	}
}

func getCategoryNavs(t *testing.T) []resp.CategoryResponse {
	t.Helper()

	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(w)
	ctx.Request = httptest.NewRequest(http.MethodGet, "/api/topic/category_navs", nil)

	CategoryNavs(ctx)

	if w.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", w.Code)
	}

	var result struct {
		Success bool                    `json:"success"`
		Data    []resp.CategoryResponse `json:"data"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
		t.Fatalf("decode response %q: %v", w.Body.String(), err)
	}
	if !result.Success {
		t.Fatalf("expected success response, got %s", w.Body.String())
	}
	return result.Data
}

func TestTopicCursorPages(t *testing.T) {
	for _, raw := range []string{"1:0", "-1", "x", "1:2:3", "1:", "1:-2"} {
		if _, ok := parseTopicPosition(raw); ok {
			t.Fatalf("accepted broken cursor %q", raw)
		}
	}
	for _, raw := range []string{"0", "123", "0:7", "1780000000000:91"} {
		if pos, ok := parseTopicPosition(raw); !ok || topicPositionString(pos) != raw {
			t.Fatalf("cursor round trip %q: %+v", raw, pos)
		}
	}
	db := setupTopicHandlerCategoryTestDB(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if err := db.Exec(sql, args...).Error; err != nil {
			t.Fatal(err)
		}
	}
	exec("CREATE TABLE t_topic(id INTEGER PRIMARY KEY, status INTEGER, last_comment_time INTEGER, recommend INTEGER)")
	exec("CREATE TABLE t_topic_tag(id INTEGER PRIMARY KEY, topic_id INTEGER, tag_id INTEGER, status INTEGER, last_comment_time INTEGER)")
	exec("CREATE TABLE t_user_feed(id INTEGER PRIMARY KEY, user_id INTEGER, data_type TEXT, data_id INTEGER, create_time INTEGER)")
	for id := 1; id <= 65; id++ {
		// Two exact pages, identical timestamps, including untouched tag rows.
		status := constants.StatusOk
		if id > 60 { status++ }
		exec("INSERT INTO t_topic VALUES (?,?,?,?)", id, status, 100, id%2==0)
		exec("INSERT INTO t_topic_tag VALUES (?,?,?,?,?)", id+100, id, 8, constants.StatusOk, 0)
		exec("INSERT INTO t_user_feed VALUES (?,?,?,?,?)", id+200, 1, constants.EntityTopic, id, 100)
	}
	exec("INSERT INTO t_topic_tag VALUES (1000,1,8,?,0)", constants.StatusOk+1)
	exec("INSERT INTO t_topic_tag VALUES (1001,1,9,?,0)", constants.StatusOk)
	exec("INSERT INTO t_user_feed VALUES (1000,2,?,1,100)", constants.EntityTopic)
	user := &models.User{Model:models.Model{Id:1}}
	queries := 0
	if err := db.Callback().Query().After("gorm:query").Register("test:topic_queries",func(tx *gorm.DB){
		if !tx.DryRun { queries++ }
	}); err != nil { t.Fatal(err) }
	for _, mode := range []string{"latestReply","latestPublish","follow","tag","recommend"} {
		var pos services.TopicPosition
		want, step := int64(60), int64(1)
		if mode=="recommend" {step=2}
		for want>0 {
			queries=0
			var page services.TopicPage
			var err error
			if mode=="tag" {
				page,err=services.TopicService.TagTopicPage(db,8,pos,30)
			} else {
				category:=constants.CategoryIdNewest
				if mode=="follow" { category=constants.CategoryIdFollow }
				if mode=="recommend" { category=constants.CategoryIdRecommend }
				page,err=services.TopicService.TopicListPage(db,user,category,pos,"",mode,30)
			}
			if err!=nil || len(page.Topics)!=30 || queries!=1 {
				t.Fatalf("%s: rows %d queries %d error %v",mode,len(page.Topics),queries,err)
			}
			for _, topic:=range page.Topics {
				if topic.Id!=want { t.Fatalf("%s: id %d want %d",mode,topic.Id,want) }
				want-=step
			}
			if page.More!=(want>0) { t.Fatalf("%s: incorrect more flag %+v",mode,page.Next) }
			pos=page.Next
		}
	}
}
