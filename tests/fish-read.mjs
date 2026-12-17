import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {fishRead} from "../scripts/fish-read.mjs";

test("归档查询聚合不限年份或明细页数，拒绝多句、系统表和修改",async t=>{
  const dir=mkdtempSync(join(tmpdir(),"fish-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"test.sqlite"),db=new DatabaseSync(file);
  db.exec("CREATE TABLE closed_logs(id,payload);CREATE TABLE import_flags(id)");
  const insert=db.prepare("INSERT INTO closed_logs VALUES(?,?)");
  for(let i=0;i<211;i++)insert.run(i,JSON.stringify({counts:[2],time:1000}));
  db.close();
  const read=q=>fishRead(file,q);
  assert.equal((await read("SELECT id FROM closed_logs")).truncated,true);
  assert.deepEqual((await read("WITH r AS (SELECT payload FROM closed_logs) SELECT sum(c.value) FROM r,json_each(r.payload,'$.counts') c")).rows,[[422]]);
  for(const q of ["SELECT * FROM sqlite_master","SELECT count(*) FROM import_flags","SELECT load_extension('x')","SELECT 1; DELETE FROM closed_logs","WITH t AS (SELECT 1) DELETE FROM closed_logs","PRAGMA table_info(closed_logs)"])await assert.rejects(read(q));
  assert.deepEqual((await read("SELECT count(*) FROM closed_logs")).rows,[[211]]);
});
