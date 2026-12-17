import mysql from "mysql2/promise";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fishRead} from "./fish-read.mjs";

const rows=async(c,sql,args=[])=>(await c.query(sql,args))[0];
const active="COALESCE(JSON_UNQUOTE(JSON_EXTRACT(payload,'$.deleted')),'0') NOT IN ('true','1')";
const counts="JSON_TABLE(v.payload,'$.counts[*]' COLUMNS(qty BIGINT PATH '$')) amounts";
function selectSql(sql){
  if(sql.startsWith("SELECT CAST(c.key"))return `SELECT c.pos id,SUM(c.qty) n FROM live_rounds r,
    JSON_TABLE(r.payload,'$.counts[*]' COLUMNS(pos FOR ORDINALITY,qty BIGINT PATH '$')) c
    WHERE ${active} AND c.qty>0 GROUP BY c.pos ORDER BY n DESC LIMIT 150`;
  return sql.replaceAll("coalesce(json_extract(r.payload,'$.deleted'),0)=0",active.replace("payload","r.payload"))
    .replaceAll("coalesce(json_extract(payload,'$.deleted'),0)=0",active)
    .replaceAll("json_extract(v.payload,'$.person')","JSON_UNQUOTE(JSON_EXTRACT(v.payload,'$.person'))")
    .replaceAll("json_extract(r.payload,'$.deleted')","IF("+active.replace("payload","r.payload")+",0,1)")
    .replace(/json_extract\(([rv]\.)?payload,'\$\.time'\)/g,"CAST($& AS UNSIGNED)")
    .replace("SELECT sum(value) FROM json_each(v.payload,'$.counts')",()=>"SELECT SUM(qty) FROM "+counts)
    .replace("json_each(payload,'$.codeTimes')",()=>"JSON_TABLE(payload,'$.codeTimes.*' COLUMNS(value BIGINT PATH '$')) timeset")
    .replace(/\) WHERE COALESCE\(JSON_UNQUOTE/gi,") AS combined WHERE COALESCE(JSON_UNQUOTE")
    .replace("SELECT * FROM closed_days","SELECT id,closed_at,person,rounds,pieces,codes FROM closed_days");
}
async function matches(c,codes,id){
  if(!codes.length)return [];
  return rows(c,`SELECT UPPER(c.code) code,r.id,c.item_id itemId,CAST(JSON_EXTRACT(r.payload,'$.time') AS UNSIGNED) time,0 archived
    FROM live_code_lookup c JOIN live_rounds r ON c.round_id=r.id WHERE UPPER(c.code) IN (?) AND r.id<>?`,[codes.map(x=>x.toUpperCase()),id]);
}
async function busy(c,codes,now,owner,draft){
  if(!codes.length)return [];
  return rows(c,"SELECT code,owner pendingOwner FROM barcode_leases WHERE UPPER(code) IN (?) AND expires>? AND NOT(owner=? AND draft_id=?)",[codes.map(x=>x.toUpperCase()),now,owner,draft]);
}
async function select(c,{sql,args}){
  if(sql.startsWith("SELECT wanted.value"))return matches(c,JSON.parse(args[0]),args[1]);
  if(sql.startsWith("SELECT lease.code"))return busy(c,JSON.parse(args[0]),...args.slice(1));
  return rows(c,selectSql(sql),args);
}
function codesOf(id,r){
  return Object.entries(r.codes||{}).flatMap(([item,list])=>list.map(code=>[code,id,Number(item)]));
}
// 所有写入先锁定同一行。并发请求在锁内复核版本、归档状态、条码和草稿。
async function save(c,sql,a){
  const edit=sql.startsWith("UPDATE"),restore=edit&&sql.includes("max(rowid)");
  const [id,rev,payload]=edit?[a[2],a[0],a[1]]:a;
  const [old]=await rows(c,"SELECT revision,payload FROM live_rounds WHERE id=?",[id]);
  if(edit?old?.revision!==a[3]:!!old)return 0;
  if((await rows(c,"SELECT id FROM closed_logs WHERE id=?",[id])).length)return 0;
  const prev=old&&JSON.parse(old.payload),next=JSON.parse(payload);
  const [{period}]=await rows(c,"SELECT COALESCE(MAX(rowid),0) period FROM closed_days");
  if(restore&&prev.deleted&&period!==a[5])return 0;
  const guard=a.slice(restore?6:4);
  if(guard.length){
    const [wanted,exclude,leases,now,user,draft]=guard;
    if((await matches(c,JSON.parse(wanted),exclude)).length||
       (await busy(c,JSON.parse(leases),now,user??"",draft??"")).length)return 0;
  }
  if(edit&&!prev.deleted){
    await rows(c,"INSERT INTO round_revisions VALUES(?,?,?)",[id,old.revision,old.payload]);
    await rows(c,"INSERT INTO round_changes(id,revision,changed_at,actor,action,period) VALUES(?,?,?,?,?,?)",
      [id,old.revision,Date.now(),next.actor||"未知",next.deleted?"删除":next.restoredFrom?"回档":"修改",period]);
  }
  if(edit)await rows(c,"UPDATE live_rounds SET revision=?,payload=? WHERE id=?",[rev,payload,id]);
  else await rows(c,"INSERT INTO live_rounds VALUES(?,?,?)",[id,rev,payload]);
  await rows(c,"DELETE FROM live_code_lookup WHERE round_id=?",[id]);
  const codes=next.deleted?[]:codesOf(id,next);
  if(codes.length)await rows(c,"INSERT INTO live_code_lookup VALUES ?",[codes]);
  return 1;
}
async function archive(c,statements){
  const [day,versions]=statements[0].args;
  const live=new Map((await rows(c,"SELECT * FROM live_rounds")).map(r=>[r.id,r]));
  const logs=[],codes=[];
  let pieces=0;
  for(const [id,revision] of JSON.parse(versions)){
    const row=live.get(id);
    if(!row||row.revision!==revision)throw Error("stale");
    live.delete(id);
    const r=JSON.parse(row.payload);
    if(r.deleted)throw Error("deleted");
    logs.push([id,day,row.payload]);
    pieces+=r.counts.reduce((s,n)=>s+n,0);
    for(const [code,key,item] of codesOf(id,r))codes.push([key,item,code]);
  }
  await rows(c,"INSERT INTO closed_logs VALUES ?",[logs]);
  if(codes.length)await rows(c,"INSERT INTO closed_codes VALUES ?",[codes]);
  await rows(c,"INSERT INTO closed_days(id,closed_at,person,rounds,pieces,codes) VALUES(?,?,?,?,?,?)",[day,statements[2].args[1],"宁欣",logs.length,pieces,codes.length]);
  const ids=logs.map(r=>r[0]);
  await rows(c,"DELETE FROM live_code_lookup WHERE round_id IN (?)",[ids]);
  await rows(c,"DELETE FROM live_rounds WHERE id IN (?)",[ids]);
  return [logs.length,codes.length,1,logs.length].map(changes=>({meta:{changes}}));
}
async function write(c,{sql,args:a}){
  if(sql.startsWith("CREATE TABLE IF NOT EXISTS"))return 0;
  if(/^(UPDATE live_rounds|INSERT OR IGNORE INTO live_rounds)/.test(sql))return save(c,sql,a);
  if(sql.startsWith("INSERT INTO barcode_leases")){
    const [owner,draft,expires,list,,id]=a,codes=JSON.parse(list);
    const skip=new Set((await matches(c,codes,id)).map(r=>r.code));
    const values=codes.filter(x=>!skip.has(x.toUpperCase())).map(x=>[x,owner,draft,expires]);
    if(!values.length)return 0;
    return (await rows(c,"INSERT INTO barcode_leases VALUES ? ON DUPLICATE KEY UPDATE expires=IF(owner=VALUES(owner) AND draft_id=VALUES(draft_id),VALUES(expires),expires)",[values])).affectedRows;
  }
  if(sql.startsWith("INSERT INTO batch_journal")){
    if((await rows(c,"SELECT COALESCE(MAX(seq),0) seq FROM batch_journal"))[0].seq!==a[1])return 0;
    return (await rows(c,"INSERT INTO batch_journal(entry) VALUES(?)",[a[0]])).affectedRows;
  }
  if(sql.includes("json_each(?)")){
    const list=JSON.parse(a.at(-1));
    if(!list.length)return 0;
    sql=sql.replace("SELECT value FROM json_each(?)","?");
    a=[...a.slice(0,-1),list];
  }
  return (await rows(c,sql.replace("INSERT OR IGNORE","INSERT IGNORE"),a)).affectedRows;
}

export async function mysqlStore(config){
  const pool=mysql.createPool({socketPath:"/var/run/mysqld/mysqld.sock",charset:"utf8mb4",decimalNumbers:true,connectionLimit:5,...config});
  await rows(pool,"SELECT id FROM write_lock WHERE id=1");
  async function transaction(work,lock=true){
    const c=await pool.getConnection();
    try{
      await c.beginTransaction();
      if(lock)await rows(c,"SELECT id FROM write_lock WHERE id=1 FOR UPDATE");
      const result=await work(c);
      await c.commit();
      return result;
    }catch(e){await c.rollback();console.error("MySQL",e.code||e.name);throw e}
    finally{c.release()}
  }
  const batch=list=>transaction(async c=>{
    if(list[0]?.sql.startsWith("INSERT INTO closed_logs"))return archive(c,list);
    const out=[];
    for(const stmt of list)out.push({meta:{changes:await write(c,stmt)}});
    return out;
  });
  return {batch,close:()=>pool.end(),prepare(sql){
    const build=args=>{
      const stmt={sql:sql.trim(),args};
      return {...stmt,bind:(...a)=>build(a),all:async()=>({results:await select(pool,stmt)}),
        first:async()=>(await select(pool,stmt))[0]||null,run:async()=>(await batch([stmt]))[0]};
    };
    return build([]);
  },async fishRead(sql){
    // 旧问答使用 SQLite 方言。每次从 MySQL 的同一事务生成临时只读副本，沿用查询白名单。
    const dir=mkdtempSync(join(tmpdir(),"fish-")),file=join(dir,"data.sqlite");
    try{
      const db=new DatabaseSync(file);
      try{
        db.exec("BEGIN");
        await transaction(async c=>{
          for(const table of ["live_rounds","closed_logs","closed_days","closed_codes","live_code_lookup","barcode_leases","round_revisions","round_changes","batch_journal"]){
            const [data,fields]=await c.query({sql:"SELECT * FROM "+table,rowsAsArray:true});
            db.exec("CREATE TABLE "+table+"("+fields.map(f=>f.name+(f.columnType===8||f.columnType===3?" INTEGER":" TEXT")).join()+")");
            const insert=db.prepare("INSERT INTO "+table+" VALUES("+fields.map(()=>"?").join()+")");
            for(const row of data)insert.run(...row);
          }
        },false);
        db.exec("COMMIT");
      }finally{db.close()}
      return await fishRead(file,sql);
    }finally{rmSync(dir,{recursive:true,force:true})}
  }};
}
