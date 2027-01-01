package migrations

import (
	"bbs-go/internal/models"
	"bbs-go/internal/models/constants"
	"github.com/mlogclub/simple/common/dates"
	"github.com/mlogclub/simple/sqls"
	"gorm.io/gorm/clause"
)

func seedQuestions() error {
	db := sqls.DB()
	var count int64
	// Respect existing boards, including ones intentionally disabled.
	if err := db.Model(&models.Category{}).Where("type = ?", constants.CategoryTypeQA).Count(&count).Error; err != nil || count > 0 {
		return err
	}
	return db.Clauses(clause.OnConflict{DoNothing: true}).Create(&models.Category{
		Name: "学习问答 · အမေးအဖြေ", Type: constants.CategoryTypeQA, Status: constants.StatusOk, CreateTime: dates.NowTimestamp(), SortNo: 100,
	}).Error
}
