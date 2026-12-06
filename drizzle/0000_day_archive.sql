CREATE TABLE live_rounds (id TEXT PRIMARY KEY NOT NULL, revision TEXT NOT NULL, payload TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE closed_days (id TEXT PRIMARY KEY NOT NULL, closed_at INTEGER NOT NULL, person TEXT NOT NULL, rounds INTEGER NOT NULL CHECK(rounds>0), pieces INTEGER NOT NULL, codes INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE closed_logs (id TEXT PRIMARY KEY NOT NULL, day_id TEXT NOT NULL, payload TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX closed_logs_day ON closed_logs(day_id);
--> statement-breakpoint
CREATE TABLE closed_codes (round_id TEXT NOT NULL, item_id INTEGER NOT NULL, code TEXT NOT NULL, PRIMARY KEY(round_id,code));
--> statement-breakpoint
CREATE TABLE import_flags (id TEXT PRIMARY KEY NOT NULL);
