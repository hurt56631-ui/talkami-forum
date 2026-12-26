package services

import (
	"testing"

	"bbs-go/internal/cache"
	"bbs-go/internal/models"

	"gorm.io/gorm"
)

func TestLoadListMetadataBatchesRelations(t *testing.T) {
	db := setupTestDB(t)
	check := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	check(db.AutoMigrate(&models.Category{}, &models.Tag{}, &models.TopicTag{}))
	category := &models.Category{Name: "lessons"}
	tag := &models.Tag{Name: "shared"}
	check(db.Create(category).Error)
	check(db.Create(tag).Error)
	cache.TagCache.Invalidate(tag.Id)
	t.Cleanup(func() { cache.TagCache.Invalidate(tag.Id) })
	ids := make([]int64, 20)
	for i := range ids {
		ids[i] = int64(i + 1)
		if i%2 == 0 {
			check(db.Create(&models.TopicTag{TopicId: ids[i], TagId: tag.Id}).Error)
		}
	}

	queries := 0
	check(db.Callback().Query().Before("gorm:query").Register("test:count_relations", func(tx *gorm.DB) {
		switch tx.Statement.Model.(type) {
		case *[]models.Category, *[]models.TopicTag:
			queries++
		}
	}))
	TopicService.LoadListMetadata(nil, nil)
	if queries != 0 {
		t.Fatal("empty list queried relations")
	}
	categories, tags := TopicService.LoadListMetadata(ids, []int64{category.Id})
	if queries != 2 || categories[category.Id] == nil || categories[category.Id].Name != category.Name {
		t.Fatalf("queries=%d categories=%v", queries, categories)
	}
	for i, id := range ids {
		got := tags[id]
		if i%2 == 0 {
			if len(got) != 1 || got[0].Id != tag.Id {
				t.Fatalf("missing tag for topic %d", id)
			}
		} else if len(got) != 0 {
			t.Fatalf("unexpected tag for topic %d", id)
		}
	}
}
