"""Run one bounded business query on an existing read-only SQLite database."""
import json
import re
import sqlite3 as db
import sys
import time
from pathlib import Path

tables = set("""live_rounds closed_logs closed_days closed_codes live_code_lookup
round_changes round_revisions batch_journal barcode_leases json_each json_tree""".split())
functions = set("""count sum avg min max total abs round coalesce nullif ifnull iif
lower upper length substr substring instr trim ltrim rtrim replace like glob typeof
json json_valid json_type json_extract json_array_length json_object json_array
json_group_array json_group_object -> ->> date datetime time julianday strftime
unixepoch group_concat row_number rank dense_rank lag lead first_value last_value""".split())


def authorize(action, table, field, schema, source):
    if action == db.SQLITE_SELECT:
        return db.SQLITE_OK
    if action == db.SQLITE_READ and table in tables:
        return db.SQLITE_OK
    if action == db.SQLITE_FUNCTION and field.lower() in functions:
        return db.SQLITE_OK
    return db.SQLITE_DENY


def query():
    sql = sys.stdin.read(10001).strip()
    if not re.match(r'^(SELECT|WITH)\b', sql, re.I) or len(sql) > 9000:
        raise ValueError()
    con = db.connect(Path(sys.argv[1]).resolve().as_uri() + '?mode=ro', uri=True, timeout=1)
    con.execute('PRAGMA query_only=ON')
    con.execute('PRAGMA trusted_schema=OFF')
    con.execute('PRAGMA temp_store=MEMORY')
    con.execute('PRAGMA hard_heap_limit=67108864')
    for name in ('json_each', 'json_tree'):
        con.execute("SELECT * FROM " + name + "('[]')")
    con.setlimit(db.SQLITE_LIMIT_LENGTH, 4000000)
    con.setlimit(db.SQLITE_LIMIT_COLUMN, 80)
    con.setlimit(db.SQLITE_LIMIT_EXPR_DEPTH, 80)
    con.setlimit(db.SQLITE_LIMIT_COMPOUND_SELECT, 12)
    con.set_authorizer(authorize)
    deadline = time.monotonic() + 5
    con.set_progress_handler(lambda: time.monotonic() > deadline, 5000)
    cursor = con.execute(sql)
    columns = [c[0] for c in cursor.description]
    size = len(json.dumps(columns, ensure_ascii=False))
    rows = []
    for row in cursor:
        size += len(json.dumps(row, ensure_ascii=False))
        if len(rows) >= 200 or size > 30000:
            return dict(columns=columns, rows=rows, truncated=True)
        rows.append(row)
    return dict(columns=columns, rows=rows, truncated=False)


try:
    print(json.dumps(query(), ensure_ascii=False))
except (db.Error, ValueError, TypeError):
    sys.exit(1)
