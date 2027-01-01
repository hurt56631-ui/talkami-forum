package api

import (
	"testing"

	"bbs-go/internal/models"
	"bbs-go/internal/models/constants"
	"bbs-go/internal/services"
)

func TestVIPMembershipRole(t *testing.T) {
	db := setupTopicHandlerCategoryTestDB(t)
	if err := db.AutoMigrate(&models.Role{}); err != nil {
		t.Fatal(err)
	}
	for _, now := range []int64{100, 200} {
		if err := services.EnsureVIPRole(db, now); err != nil {
			t.Fatal(err)
		}
	}
	var roles []models.Role
	if err := db.Where("code = ?", services.VIPRoleCode).Find(&roles).Error; err != nil {
		t.Fatal(err)
	}
	if len(roles) != 1 || roles[0].Type != constants.RoleTypeSystem || roles[0].Status != constants.StatusOk ||
		roles[0].Name != "VIP" || roles[0].CreateTime != 100 {
		t.Fatalf("unexpected membership role after restart: %+v", roles)
	}
}
