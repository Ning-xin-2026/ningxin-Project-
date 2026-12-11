-- 活动轮次仍是原始数据。以下索引用于加速跨轮次查重。
CREATE TABLE IF NOT EXISTS live_code_lookup (code TEXT NOT NULL, round_id TEXT NOT NULL, item_id INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS live_code_match ON live_code_lookup(code);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS live_code_round ON live_code_lookup(round_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS closed_code_match ON closed_codes(code);
--> statement-breakpoint
DELETE FROM live_code_lookup;
--> statement-breakpoint
INSERT INTO live_code_lookup
SELECT code.value, round.id, CAST(item.key AS INTEGER)
FROM live_rounds round, json_each(round.payload, '$.codes') item, json_each(item.value) code
WHERE coalesce(json_extract(round.payload, '$.deleted'), 0) = 0;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS quality_lookup_insert AFTER INSERT ON live_rounds BEGIN
  INSERT INTO live_code_lookup
  SELECT code.value, NEW.id, CAST(item.key AS INTEGER)
  FROM json_each(NEW.payload, '$.codes') item, json_each(item.value) code
  WHERE coalesce(json_extract(NEW.payload, '$.deleted'), 0) = 0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS quality_lookup_update AFTER UPDATE OF payload ON live_rounds BEGIN
  DELETE FROM live_code_lookup WHERE round_id = OLD.id;
  INSERT INTO live_code_lookup
  SELECT code.value, NEW.id, CAST(item.key AS INTEGER)
  FROM json_each(NEW.payload, '$.codes') item, json_each(item.value) code
  WHERE coalesce(json_extract(NEW.payload, '$.deleted'), 0) = 0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS quality_lookup_delete AFTER DELETE ON live_rounds BEGIN
  DELETE FROM live_code_lookup WHERE round_id = OLD.id;
END;
