-- 旧生产库只有活动轮次和归档。历史快照和修改在同一个事务中完成。
CREATE TABLE IF NOT EXISTS round_revisions (
  id TEXT NOT NULL, revision TEXT NOT NULL, payload TEXT NOT NULL,
  PRIMARY KEY(id,revision)
);
CREATE TABLE IF NOT EXISTS round_changes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, revision TEXT NOT NULL,
  changed_at INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
  period INTEGER NOT NULL, UNIQUE(id,revision)
);
CREATE INDEX IF NOT EXISTS quality_code_nocase ON live_code_lookup(code COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS barcode_leases (code TEXT PRIMARY KEY, owner TEXT NOT NULL, draft_id TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS quality_lease_nocase ON barcode_leases(code COLLATE NOCASE);
CREATE TRIGGER IF NOT EXISTS quality_capture_round BEFORE UPDATE OF payload ON live_rounds
WHEN coalesce(json_extract(OLD.payload,'$.deleted'),0)=0 AND NEW.revision<>OLD.revision
BEGIN
  INSERT OR IGNORE INTO round_revisions(id,revision,payload) VALUES(OLD.id,OLD.revision,OLD.payload);
  INSERT INTO round_changes(id,revision,changed_at,actor,action,period)
  VALUES(OLD.id,OLD.revision,CAST(strftime('%s','now') AS INTEGER)*1000,
    coalesce(json_extract(NEW.payload,'$.actor'),'未知'),
    CASE WHEN json_extract(NEW.payload,'$.deleted') THEN '删除'
      WHEN json_extract(NEW.payload,'$.restoredFrom') IS NOT NULL THEN '回档' ELSE '修改' END,
    coalesce((SELECT max(rowid) FROM closed_days),0));
END;
