// 每轮独立存储，使用版本号拒绝覆盖他人已经修改的记录。
const roundKey=id=>"quality-rounds/"+id;
async function cloudRows(bucket){
  const records=[];let cursor;
  do {
    const page=await bucket.list({prefix:"quality-rounds/",cursor});
    for(let i=0;i<page.objects.length;i+=16){
      const batch=await Promise.all(page.objects.slice(i,i+16).map(async o=>{
        const data=await bucket.get(o.key);return data?data.json():null;
      }));records.push(...batch.filter(Boolean));
    }
    cursor=page.truncated?page.cursor:null;
  }while(cursor);
  return records;
}
function validRound(r,catalog,previous){
  if(!r||!Array.isArray(r.counts)||(!r.counts.length||r.counts.length>catalog.length)||!r.counts.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999))return false;
  if(r.note!=null && (typeof r.note!=="string"||r.note.length>500))return false;
  const seen=new Set();
  for(const [key,codes] of Object.entries(r.codes||{})){
    if((!/^[1-9]\d*$/.test(key)||Number(key)>r.counts.length)||!Array.isArray(codes)||codes.length>r.counts[Number(key)-1])return false;
    for(const code of codes){if(typeof code!=="string"||!code.trim()||code.length>2048||seen.has(code))return false;seen.add(code);}
  }
  // 停用前已扫入草稿的条码仍可提交；历史已存数量允许保留或调减。
  for(const item of catalog.filter(item=>!item.enabled)){
    const prior=previous?.codes?.[item.id]||[];
    const added=(r.codes?.[item.id]||[]).filter(code=>!prior.includes(code));
    if(added.some(code=>{
      const scanned=r.codeTimes?.["code:"+code]??r.scanStarted?.[item.id];
      return !(scanned>0 && scanned<=item.disabledAt);
    }))return false;
    if((r.counts[item.id-1]||0)>(previous?.counts[item.id-1]||0)+added.length)return false;
  }
  // 父项决定可用的细类，重扫改判后仍只保存一个产品码。
  const filmKeys=new Set((r.codes?.[14]||[]).map(code=>"code:"+code));
  if(Object.entries(r.positions||{}).some(([key,pos])=>!filmKeys.has(key)||!filmPositions.includes(pos)))return false;
  const typeLimits=new Map();
  for(const [id,labels] of Object.entries(subtypeNames)){
    for(const code of r.codes?.[id]||[])typeLimits.set("code:"+code,labels.length);
  }
  if(Object.entries(r.damageTypes||{}).some(([key,value])=>
    !Number.isInteger(value)||value<1||!typeLimits.has(key)||value>typeLimits.get(key)))return false;
  return Object.entries(r.labels||{}).every(([key,v])=>["30","31","32","33"].includes(key)&&typeof v==="string"&&v.length<=40)
    &&Object.values(r.codeTimes||{}).concat(Object.values(r.scanStarted||{})).every(t=>Number.isSafeInteger(t)&&t>0&&t<8640000000000000-28800000);
}
async function rounds(request,env,path){
  if(!request.headers.get("oai-authenticated-user-id"))return json({},403);
  const bucket=env.BUCKET;
  if(!bucket)return json({message:"共享存储尚未就绪"},503);
  if(request.method==="GET"){
    const records=await liveRows(env);
    if(path==="/api/rounds"){
      const closed=await env.DB.prepare("SELECT id FROM closed_logs").all();
      return json(records.concat(closed.results.map(r=>({id:r.id,deleted:true}))));
    }
    const kind=path==="/api/excel/log"?"log":"codes";
    const filename=kind==="log"?"不良品合集汇总日志表.xlsx":"不良品条码收集.xlsx";
    return new Response(excelFile(records.filter(r=>!r.deleted),kind,(await readCatalog(bucket)).items),{headers:{"Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(filename),"Cache-Control":"no-store"}});
  }
  const session=await auth(new Request(request.url,{headers:request.headers}),env,"/api/session");
  if(!session.ok)return session;
  const user=await session.json();
  const id=path.split("/").pop();
  if(!/^[0-9a-f-]{36}$/.test(id))return json({},400);
  await ensureRoundStore(env);
  const old=await env.DB.prepare("SELECT payload FROM live_rounds WHERE id=?").bind(id).first();
  const previous=old?JSON.parse(old.payload):null;
  if(request.method==="DELETE"&&!user.deleteAllowed)return json({},403);
  const version=request.headers.get("If-Match")||"";
  const op=request.headers.get("X-Operation-Id");
  if(!op||op.length>80)return json({},400);
  if(previous?.operation===op&&previous.actor===user.name)return json(previous);
  if((previous?.revision||"")!==version||previous?.deleted)return json({message:"记录已变动，请刷新后再操作"},409);
  let next;
  if(request.method==="PUT"){
    let r;try{r=await request.json();}catch{return json({},400);}
    const catalog=(await readCatalog(bucket)).items;
    if(!validRound(r,catalog,previous))return json({message:"请核对数量、条码和项目启用状态"},400);
    const now=Date.now();
    next={id,note:r.note||"",unknown:unknownBatches(r,previous,user.name,now),person:previous?.person||user.name,time:previous?.time||Date.now(),counts:r.counts,damageTypes:r.damageTypes||{},positions:r.positions||{},codes:r.codes||{},labels:r.labels||{},codeTimes:r.codeTimes||{},scanHits:r.scanHits||{},scanStarted:r.scanStarted||{}};
  }else if(request.method==="DELETE"&&previous){next={id,deleted:true};}
  else return json({},405);
  next.revision=crypto.randomUUID();next.operation=op;next.actor=user.name;
  const statement=previous?env.DB.prepare("UPDATE live_rounds SET revision=?,payload=? WHERE id=? AND revision=?").bind(next.revision,JSON.stringify(next),id,version):
    env.DB.prepare("INSERT OR IGNORE INTO live_rounds SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM closed_logs WHERE id=?)").bind(id,next.revision,JSON.stringify(next),id);
  const written=(await statement.run()).meta.changes;
  return written?json(next):json({message:"记录已变动，请刷新后再操作"},409);
}

// 在线表格入口独立校验宁欣的工作台会话。
async function tableView(request,env){
  if(request.method!=="GET")return json({},405);
  const session=await auth(request,env,"/api/session");
  if(!session.ok)return session;
  if((await session.json()).name!=="宁欣")return json({},403);
  if(!env.BUCKET)return json({},503);
  const kind=new URL(request.url).searchParams.get("kind");
  if(!["log","codes"].includes(kind))return json({},400);
  const rows=await liveRows(env);
  return json(workbookSheets(rows.filter(row=>!row.deleted),kind,(await readCatalog(env.BUCKET)).items));
}
