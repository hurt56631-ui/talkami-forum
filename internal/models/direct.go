package models

// DirectNote stores one copy of each message. Media lives outside the static tree.
type DirectNote struct {
	Id int64 `gorm:"primaryKey;autoIncrement;index:idx_dm_history,priority:2"`
	Pair string `gorm:"size:48;not null;index:idx_dm_history,priority:1"`
	Sender int64 `gorm:"not null;index:idx_dm_sender,priority:1"`
	Recipient int64
	Body string `gorm:"type:text"`
	Media string `gorm:"size:80"`
	Mime string `gorm:"size:64"`
	Sent int64 `gorm:"index:idx_dm_sender,priority:2"`
}

// One row per participant, including an independent block setting.
type DirectThread struct {
	Owner int64 `gorm:"primaryKey;autoIncrement:false;index:idx_dm_inbox,priority:1"`
	Peer int64 `gorm:"primaryKey;autoIncrement:false"`
	LastNote int64 `gorm:"index:idx_dm_inbox,priority:2"`
	Unread int64 `gorm:"not null;default:0"`
	Blocked bool `gorm:"not null;default:false"`
}
