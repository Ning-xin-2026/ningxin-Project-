// 一次性迁移。按北京时间扫码时刻，无码时刻的旧条码按所属轮次首次保存时刻。
import {randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
const kinds=new Map([["上","单点"],["中","线条"],["下","密集"]]);
const begin=Date.parse("2026-12-26T00:00:00+08:00"),end=begin+12*3600000;
export function convert(r){
  const changed=[];
  if(!r.deleted)for(const code of r.codes?.[14]||[]){
    const key="code:"+code,at=r.codeTimes?.[key]||r.time;
    const next=kinds.get(r.positions?.[key]);
    if(next&&r.damageTypes?.[key]===1&&at>=begin&&at<end){
      r.positions[key]=next;
      changed.push(next);
    }
  }
  return changed;
}
async function migrate(apply){
  const mysql=(await import("mysql2/promise")).default;
  const c=await mysql.createConnection({socketPath:"/var/run/mysqld/mysqld.sock",user:"root",database:"quality_live",charset:"utf8mb4"});
  try{
    await c.beginTransaction();
    const [lock]=await c.query("SELECT id FROM write_lock WHERE id=1 FOR UPDATE");
    if(!lock.length)throw Error("no lock");
    const [[{period}]]=await c.query("SELECT COALESCE(MAX(rowid),0) period FROM closed_days");
    const counts={单点:0,线条:0,密集:0,深度:0,未分类:0,旧位置:0};
    let rounds=0,changed=0;
    for(const table of ["closed_logs","live_rounds"]){
      const [rows]=await c.query("SELECT * FROM "+table+" WHERE JSON_EXTRACT(payload,'$.time') >= ?",[begin]);
      for(const old of rows){
        const r=JSON.parse(old.payload);
        if(r.deleted)continue;
        const changes=convert(r);
        for(const code of r.codes?.[14]||[]){
          const k="code:"+code;
          if(r.damageTypes?.[k]!==1)continue;
          const p=r.positions?.[k];
          counts[kinds.has(p)?"旧位置":p||"未分类"]++;
        }
        if(!changes.length)continue;
        if(table!=="live_rounds"||old.revision!==r.revision)throw Error("archive or revision conflict");
        changed+=changes.length;rounds++;
        if(!apply)continue;
        const actor="系统·点状分类";
        await c.query("INSERT INTO round_revisions(id,revision,payload) VALUES(?,?,?)",[old.id,old.revision,old.payload]);
        await c.query("INSERT INTO round_changes(id,revision,changed_at,actor,action,period) VALUES(?,?,?,?,?,?)",[old.id,old.revision,Date.now(),actor,"修改",period]);
        Object.assign(r,{actor,revision:randomUUID(),operation:randomUUID()});
        const [result]=await c.query("UPDATE live_rounds SET payload=?,revision=? WHERE id=? AND revision=?",[JSON.stringify(r),r.revision,old.id,old.revision]);
        if(result.affectedRows!==1)throw Error("write conflict");
        const [[check]]=await c.query("SELECT payload FROM live_rounds WHERE id=?",[old.id]);
        if(check.payload!==JSON.stringify(r))throw Error("verification failed");
      }
    }
    if(apply)await c.commit();else await c.rollback();
    console.log(JSON.stringify({apply,rounds,changed,counts}));
  }catch(err){await c.rollback();throw err}finally{await c.end()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await migrate(process.argv[2]==="--apply");
