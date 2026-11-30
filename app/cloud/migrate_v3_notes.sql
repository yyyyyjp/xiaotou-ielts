-- v3: 新增个人笔记本表（严格按 user_id 多用户隔离，支持划词摘录、手写笔记与双向同步）
CREATE TABLE IF NOT EXISTS notes (
  user_id     TEXT    NOT NULL,
  id          TEXT    NOT NULL,
  excerpt     TEXT    NOT NULL DEFAULT '',
  content     TEXT    NOT NULL DEFAULT '',
  tags        TEXT    NOT NULL DEFAULT '[]',
  context     TEXT    NOT NULL DEFAULT '',
  context_zh  TEXT    NOT NULL DEFAULT '',
  source      TEXT    NOT NULL DEFAULT '',
  pack_id     TEXT    NOT NULL DEFAULT '',
  sentence_id TEXT    NOT NULL DEFAULT '',
  para        INTEGER NOT NULL DEFAULT 0,
  pinned      INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  deleted_at  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX IF NOT EXISTS ix_notes_user_updated ON notes(user_id, updated_at);
CREATE INDEX IF NOT EXISTS ix_notes_user_pack ON notes(user_id, pack_id);
