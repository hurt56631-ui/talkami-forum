package migrations

import (
	"testing"

	"bbs-go/internal/models"
	"github.com/glebarez/sqlite"
	"github.com/mlogclub/simple/sqls"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

func TestQuestionBoard(t *testing.T) {
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: "t_", SingularTable: true}})
	if err != nil {
		t.Fatal(err)
	}
	conn, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	sqls.SetDB(db)
	if err := db.AutoMigrate(&models.Category{}); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := seedQuestions(); err != nil {
			t.Fatal(err)
		}
	}
	var rows []models.Category
	if err := db.Find(&rows).Error; err != nil || len(rows) != 1 || rows[0].Type != "qa" {
		t.Fatalf("%v: %+v", err, rows)
	}
}
