package models

// DirectNote stores one copy of each message. Media lives outside the static tree.
type DirectNote struct {
 ReplyID int64 `gorm:"not null;default:0"`
 SenderHidden bool `gorm:"not null;default:false"`
 RecipientHidden bool `gorm:"not null;default:false"`
 Recalled bool `gorm:"not null;default:false"`
	Id int64 `gorm:"primaryKey;autoIncrement;index:idx_dm_history,priority:2;index:idx_dm_pair_sender,priority:3"`
	Pair string `gorm:"size:48;not null;index:idx_dm_history,priority:1;index:idx_dm_pair_sender,priority:1"`
	Sender int64 `gorm:"not null;index:idx_dm_sender,priority:1;index:idx_dm_pair_sender,priority:2;uniqueIndex:idx_dm_client_id,priority:1"`
	// NULL for older clients and legacy rows; non-NULL IDs are unique per sender.
	ClientID *string `gorm:"size:32;uniqueIndex:idx_dm_client_id,priority:2" json:"-"`
	Recipient int64
	Body string `gorm:"type:text"`
	Media string `gorm:"size:80"`
	Mime string `gorm:"size:64"`
	Sent int64 `gorm:"index:idx_dm_sender,priority:2;index:idx_dm_expire"`
}

// One row per participant, including an independent block setting.
type DirectThread struct {
 ExpiredSent int `gorm:"not null;default:0" json:"-"` // Capped at three to preserve stranger limits without storing content.
 Remark string `gorm:"size:60;not null;default:''"`
 Pinned bool `gorm:"not null;default:false"`
 Muted bool `gorm:"not null;default:false"`
 Cleared int64 `gorm:"not null;default:0"`
 Revision int64 `gorm:"not null;default:0"`
	Owner int64 `gorm:"primaryKey;autoIncrement:false;index:idx_dm_inbox,priority:1"`
	Peer int64 `gorm:"primaryKey;autoIncrement:false;index:idx_dm_peer_block,priority:1"`
	LastNote int64 `gorm:"index:idx_dm_inbox,priority:2"`
	Unread int64 `gorm:"not null;default:0"`
	Blocked bool `gorm:"not null;default:false;index:idx_dm_peer_block,priority:2"`
}

 // PartnerProfile is an explicit opt-in directory entry, independent of account data.
type PartnerProfile struct {
 UserID int64 `gorm:"primaryKey;autoIncrement:false;index:idx_partner_visible,priority:2;index:idx_partner_native,priority:3;index:idx_partner_learning,priority:3;index:idx_partner_hsk,priority:3" json:"-"`
 Visible bool `gorm:"not null;default:false;index:idx_partner_visible,priority:1;index:idx_partner_native,priority:1;index:idx_partner_learning,priority:1;index:idx_partner_hsk,priority:1" json:"visible"`
 Native string `gorm:"size:12;index:idx_partner_native,priority:2" json:"native"`
 Learning string `gorm:"size:12;index:idx_partner_learning,priority:2" json:"learning"`
 HSK int `gorm:"not null;default:0;index:idx_partner_hsk,priority:2" json:"hsk"`
 Country string `gorm:"size:2;not null;default:''" json:"country"`
 Intro string `gorm:"size:280" json:"intro"`
 ShowPresence bool `gorm:"not null;default:false" json:"showPresence"`
 RejectStrangers bool `gorm:"not null;default:false" json:"rejectStrangers"`
}


