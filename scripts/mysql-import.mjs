import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import mysql from "mysql2/promise";
import assert from "node:assert/strict";
const [file,database]=process.argv.slice(2);
assert(/^quality_[a-z0-9_]+$/.test(database));
const source=new DatabaseSync(file,{readOnly:true});
assert.equal(source.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
const con=await mysql.createConnection({socketPath:"/var/run/mysqld/mysqld.sock",user:"root",database,charset:"utf8mb4"});
try{
  assert.equal((await con.query("SHOW TABLES"))[0].length,0);
  const schema=readFileSync(new URL("./mysql-schema.sql",import.meta.url),"utf8");
  for(const sql of schema.split(";"))if(sql.trim())await con.query(sql);
  await con.beginTransaction();
  const tables=source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  for(const {name} of tables){
    assert(schema.includes("CREATE TABLE "+name+"("));
    const stmt=source.prepare("SELECT "+(name==="closed_days"?"rowid,":"")+"* FROM "+name);
    const cols=stmt.columns().map(c=>c.name);
    assert(cols.every(c=>/^[a-z_]+$/.test(c)));
    const rows=stmt.all().map(r=>cols.map(k=>r[k]));
    for(let i=0;i<rows.length;i+=50)await con.query("INSERT INTO "+name+" ("+cols.join()+") VALUES ?",[rows.slice(i,i+50)]);
    const [copy]=await con.query({sql:"SELECT "+cols.join()+" FROM "+name,rowsAsArray:true});
    const sorted=a=>a.map(r=>JSON.stringify(r)).sort();
    if(JSON.stringify(sorted(rows))!==JSON.stringify(sorted(copy)))throw Error("Mismatch "+name);
    console.log(name,rows.length);
  }
  await con.commit();
  console.log("VERIFIED",database);
}finally{await con.end();source.close()}
