// 首次读取时复制旧共享轮次。成功写入全部批次后才标记完成，失败可重试。
async function ensureRoundStore(env){
  const db=env.DB;
  if(await db.prepare("SELECT id FROM import_flags WHERE id='r2-v1'").first())return;
  const old=await cloudRows(env.BUCKET);
  for(let i=0;i<old.length;i+=40){
    await db.batch(old.slice(i,i+40).map(r=>db.prepare(
      "INSERT OR IGNORE INTO live_rounds SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM closed_logs WHERE id=?)"
    ).bind(r.id,r.revision,JSON.stringify(r),r.id)));
  }
  await db.prepare("INSERT OR IGNORE INTO import_flags VALUES ('r2-v1')").run();
}
async function liveRows(env){
  await ensureRoundStore(env);
  const rows=await env.DB.prepare("SELECT payload FROM live_rounds").all();
  return rows.results.map(r=>JSON.parse(r.payload));
}
// 核对时固定轮次及版本，确认后新保存的轮次自动留在下一期。
async function endDay(request,env){
  const session=await auth(new Request(request.url,{headers:request.headers}),env,"/api/session");
  if(!session.ok)return session;
  if((await session.json()).name!=="宁欣")return json({},403);
  await ensureRoundStore(env);
  const db=env.DB;
  if(request.method==="GET"){
    const rows=(await liveRows(env)).filter(r=>!r.deleted);
    return json({versions:rows.map(r=>[r.id,r.revision]),pieces:rows.reduce((s,r)=>s+r.counts.reduce((a,b)=>a+b,0),0),
      codes:rows.reduce((s,r)=>s+Object.values(r.codes||{}).reduce((a,b)=>a+b.length,0),0)});
  }
  if(request.method!=="POST")return json({},405);
  const {id,versions}=await request.json();
  if(typeof id!=="string"||!/^[a-f0-9-]{36}$/.test(id)||!Array.isArray(versions)||!versions.length)return json({},400);
  const receipt=()=>db.prepare("SELECT * FROM closed_days WHERE id=?").bind(id).first();
  const prior=await receipt();if(prior)return json(prior);
  // 用一个数据库事务归档日志、抽取原码、核对轮数、清空已归档的活动记录。
  // 任一版本改变都会触发 CHECK 失败，整个事务回滚。
  try{
    await db.batch([
      db.prepare("INSERT INTO closed_logs SELECT r.id,?,r.payload FROM live_rounds r JOIN json_each(?) v ON r.id=json_extract(v.value,'$[0]') AND r.revision=json_extract(v.value,'$[1]') WHERE coalesce(json_extract(r.payload,'$.deleted'),0)=0").bind(id,JSON.stringify(versions)),
      db.prepare("INSERT INTO closed_codes SELECT l.id,CAST(g.key AS INTEGER),c.value FROM closed_logs l,json_each(l.payload,'$.codes') g,json_each(g.value) c WHERE l.day_id=?").bind(id),
      db.prepare("INSERT INTO closed_days SELECT ?,?,'宁欣',CASE WHEN count(*)=? THEN count(*) ELSE 0 END,coalesce(sum((SELECT sum(value) FROM json_each(l.payload,'$.counts'))),0),coalesce(sum((SELECT count(*) FROM closed_codes c WHERE c.round_id=l.id)),0) FROM closed_logs l WHERE l.day_id=?").bind(id,Date.now(),versions.length,id),
      db.prepare("DELETE FROM live_rounds WHERE id IN(SELECT id FROM closed_logs WHERE day_id=?)").bind(id)
    ]);
  }catch{
    const done=await receipt();if(done)return json(done);
    return json({message:"未完成归档，请重新核对轮次后再试。"},409);
  }
  return json(await receipt());
}

// 归属日按首轮有效日志的首次保存时间计算，保留真实结转时间及原有期次。
async function archiveDates(db,days){
  const {results}=await db.prepare(`SELECT day_id,MIN(json_extract(payload,'$.time')) AS first_at
    FROM closed_logs WHERE coalesce(json_extract(payload,'$.deleted'),0)=0
    AND json_extract(payload,'$.time')>0 GROUP BY day_id`).all();
  const first=new Map(results.map(r=>[r.day_id,Number(r.first_at)]));
  for(const d of days){
    const t=first.get(d.id);
    d.date=new Date((Number.isSafeInteger(t)&&t>0&&t<8640000000000000-28800000?t:Number(d.closed_at))+28800000).toISOString().slice(0,10);
  }
  return days;
}
