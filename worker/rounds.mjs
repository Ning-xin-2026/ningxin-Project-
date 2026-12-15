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
// 以结束当日不良为界，跨零点继续查重，归档仅供核查。
const barcodeMatchesSql = `
  SELECT wanted.value AS code, r.id, c.item_id AS itemId,
         json_extract(r.payload,'$.time') AS time, 0 AS archived
    FROM json_each(?) wanted
    JOIN live_code_lookup c ON c.code=wanted.value
    JOIN live_rounds r ON r.id=c.round_id AND r.id<>?`;

function barcodeQueryArgs(codes,id){
  const values=JSON.stringify(codes);
  return [values,id];
}
async function findBarcodeMatches(db,codes,id){
  if(!codes.length)return [];
  const rows=await db.prepare(barcodeMatchesSql).bind(...barcodeQueryArgs(codes,id)).all();
  return rows.results;
}
const barcodeLeaseMs=5*60*1000;
const validBarcodeLease=value=>typeof value==="string" && /^[0-9a-f-]{36}$/.test(value);
async function ensureBarcodeLeases(db){
  await db.prepare("CREATE TABLE IF NOT EXISTS barcode_leases (code TEXT PRIMARY KEY, owner TEXT NOT NULL, draft_id TEXT NOT NULL, expires INTEGER NOT NULL)").run();
}
const barcodeLeaseMatchesSql=`
  SELECT lease.code, lease.owner AS pendingOwner
    FROM json_each(?) wanted JOIN barcode_leases lease ON lease.code=wanted.value
   WHERE lease.expires>? AND NOT(lease.owner=? AND lease.draft_id=?)`;
async function checkBarcodes(request,env){
  if(request.method!=="POST")return json({},405);
  const session=await auth(new Request(request.url,{headers:request.headers}),env,"/api/session");
  if(!session.ok)return session;
  const {name}=await session.json();
  if(!["宁欣","大茹","进博","一亮"].includes(name))return json({},403);
  let data;
  try{data=await request.json();}catch{return json({},400);}
  const {codes,id="",lease="",action="claim"}=data||{};
  if(!Array.isArray(codes)||codes.length>500||
     !codes.every(code=>typeof code==="string"&&code.trim()&&code.length<=2048)||
     typeof id!=="string"||(id&&!validBarcodeLease(id)) ||
     (lease&&!validBarcodeLease(lease)) || !["claim","renew","release"].includes(action) || (!lease&&action!=="claim"))return json({},400);
  await ensureRoundStore(env);
  const db=env.DB;
  if(!lease)return json(await findBarcodeMatches(db,[...new Set(codes)],id));
  await ensureBarcodeLeases(db);
  const now=Date.now(), values=JSON.stringify([...new Set(codes)]);
  if(action==="release"){
    await db.prepare("DELETE FROM barcode_leases WHERE owner=? AND draft_id=? AND code IN (SELECT value FROM json_each(?))")
      .bind(name,lease,values).run();
    return json([]);
  }
  if(action==="renew"){
    await db.prepare("UPDATE barcode_leases SET expires=? WHERE expires>? AND owner=? AND draft_id=? AND code IN (SELECT value FROM json_each(?))")
      .bind(now+barcodeLeaseMs,now,name,lease,values).run();
    return json([]);
  }
  // 条码唯一键与保存查重条件在同一条 SQL 中生效，跨设备同时扫码也只会占用一次。
  const claim=db.prepare(`
    INSERT INTO barcode_leases (code,owner,draft_id,expires)
    SELECT value,?,?,? FROM json_each(?)
     WHERE value NOT IN (SELECT code FROM (${barcodeMatchesSql}))
    ON CONFLICT(code) DO UPDATE SET owner=excluded.owner,draft_id=excluded.draft_id,expires=excluded.expires
    WHERE barcode_leases.expires<=? OR (barcode_leases.owner=excluded.owner AND barcode_leases.draft_id=excluded.draft_id)
  `).bind(name,lease,now+barcodeLeaseMs,values,...barcodeQueryArgs(codes,id),now);
  await db.batch([
    db.prepare("DELETE FROM barcode_leases WHERE expires<=?").bind(now),
    claim
  ]);
  const saved=await db.prepare(barcodeMatchesSql).bind(...barcodeQueryArgs(codes,id)).all();
  const busy=await db.prepare(barcodeLeaseMatchesSql).bind(values,now,name,lease).all();
  return json([...saved.results,...busy.results]);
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
  let next, lease="";
  if(request.method==="PUT"){
    let r;try{r=await request.json();}catch{return json({},400);}
    lease=validBarcodeLease(r?.barcodeLease)?r.barcodeLease:"";
    const catalog=(await readCatalog(bucket)).items;
    if(![r?.filmOverkill,r?.shellOverkill].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=999999999))
      return json({message:"蓝膜和壳体过杀均须填写非负整数，没有请填 0。未显示输入框请保留草稿后刷新。"},400);
    if(!validRound(r,catalog,previous))return json({message:"请核对数量、条码和项目启用状态"},400);
    const now=Date.now();
    next={id,filmOverkill:r.filmOverkill,shellOverkill:r.shellOverkill,note:r.note||"",unknown:unknownBatches(r,previous,user.name,now),person:previous?.person||user.name,time:previous?.time||Date.now(),counts:r.counts,damageTypes:r.damageTypes||{},positions:r.positions||{},codes:r.codes||{},labels:r.labels||{},codeTimes:r.codeTimes||{},scanHits:r.scanHits||{},scanStarted:r.scanStarted||{}};
  }else if(request.method==="DELETE"&&previous){next={id,deleted:true};}
  else return json({},405);
  next.revision=crypto.randomUUID();next.operation=op;next.actor=user.name;
  // 旧数据已存在的重复码不会阻止修订，只检查此次新增的条码。
  const oldCodes=new Set(Object.values(previous?.codes||{}).flat());
  const addedCodes=Object.values(next.codes||{}).flat().filter(code=>!oldCodes.has(code));
  await ensureBarcodeLeases(env.DB);
  const guard=addedCodes.length ? " AND NOT EXISTS ("+barcodeMatchesSql+") AND NOT EXISTS ("+barcodeLeaseMatchesSql+")" : "";
  const leaseArgs=[JSON.stringify(addedCodes),Date.now(),user.name,lease];
  const guardArgs=addedCodes.length ? [...barcodeQueryArgs(addedCodes,id),...leaseArgs] : [];
  const statement=previous
    ? env.DB.prepare("UPDATE live_rounds SET revision=?,payload=? WHERE id=? AND revision=?"+guard)
        .bind(next.revision,JSON.stringify(next),id,version,...guardArgs)
    : env.DB.prepare("INSERT OR IGNORE INTO live_rounds SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM closed_logs WHERE id=?)"+guard)
        .bind(id,next.revision,JSON.stringify(next),id,...guardArgs);
  // 原始版本、活动轮次和新版本在同一事务内写入。删除也保留删除前的原码。
  const retain = revision => env.DB.prepare(
    "INSERT OR IGNORE INTO round_revisions SELECT id, revision, payload FROM live_rounds WHERE id=? AND revision=?"
  ).bind(id, revision);
  const clean=env.DB.prepare(`
    DELETE FROM barcode_leases WHERE owner=? AND draft_id=?
      AND code IN (SELECT value FROM json_each(?))
      AND EXISTS (SELECT 1 FROM live_rounds WHERE id=? AND revision=?)
  `).bind(user.name,lease,JSON.stringify(Object.values(next.codes||{}).flat()),id,next.revision);
  const [, writeResult] = await env.DB.batch([retain(version), statement, retain(next.revision), clean]);
  const written = writeResult.meta.changes;
  if(written)return json(next);
  const duplicates=await findBarcodeMatches(env.DB,addedCodes,id);
  if(duplicates.length)return json({message:"条码已在其他轮次录入，未保存",duplicates},409);
  const busy=await env.DB.prepare(barcodeLeaseMatchesSql).bind(...leaseArgs).all();
  if(busy.results.length)return json({message:"条码正在其他草稿中录入，未保存",duplicates:busy.results},409);
  return json({message:"记录已变动，请刷新后再操作"},409);
}

// 一次读取活动和归档轮次，避免归档中途把同一轮读两次。
async function shellAudit(request, env, both = false) {
  if (request.method !== "GET") return json({}, 405);
  const session = await auth(request, env, "/api/session");
  if (!session.ok) return session;
  if ((await session.json()).name !== "宁欣") return json({}, 403);
  await ensureRoundStore(env);
  const {items} = await readCatalog(env.BUCKET);
  const catalog = new Map(items.map(item => [Number(item.id), item]));
  const {results} = await env.DB.prepare(
    "SELECT payload, 0 AS archived FROM live_rounds WHERE coalesce(json_extract(payload,'$.deleted'),0)=0 " +
    "UNION ALL SELECT payload, 1 AS archived FROM closed_logs"
  ).all();
  const codes = new Map(), missing = [];
  for (const {payload, archived} of results) {
    const round = JSON.parse(payload);
    for (let index = 0; index < round.counts.length; index++) {
      const id = index + 1;
      const item = catalog.get(id);
      const shell = item?.group === "壳体类";
      const film = item?.group === "蓝膜类";
      const entries = round.codes?.[id] || [];
      if (!entries.length && !shell && !film) continue;
      const location = {
        id: round.id, time: round.time, person: round.person, archived, shell, film,
        item: id + ". " + (round.labels?.[id] || item?.name || "未知项目"),
      };
      for (const raw of entries) {
        const code = raw.trim().toUpperCase();
        if (!code) continue;
        if (!codes.has(code)) codes.set(code, []);
        codes.get(code).push(location);
      }
      const gap = round.counts[index] - entries.filter(code => code.trim()).length;
      if ((shell || film) && gap > 0) missing.push({...location, gap});
    }
  }
  // 两类共用同一份查询结果。保留跨类别重复位置，缺码按所属类别单独统计。
  const groups = {shell: [], film: []}, duplicates = [];
  for (const [code, locations] of codes) {
    locations.sort((a, b) => b.time - a.time);
    for (const group of ["shell", "film"]) {
      const selected = locations.filter(row => row[group]);
      if (selected.length) groups[group].push({code, locations: selected});
    }
    if (locations.length > 1 && locations.some(row => row.shell || (both && row.film))) {
      duplicates.push({code, locations});
    }
  }
  missing.sort((a, b) => b.time - a.time);
  if (both) return json({groups, duplicates, missing});
  // 兼容未刷新的旧版工作台。
  return json({shellCodes: groups.shell, duplicates, missing: missing.filter(row => row.shell)});
}

// 数据表仅供宁欣和丁工查看，服务端独立校验角色。
async function tableView(request,env){
  if(request.method!=="GET")return json({},405);
  const session=await auth(request,env,"/api/session");
  if(!session.ok)return session;
  if(!["宁欣","丁工"].includes((await session.json()).name))return json({},403);
  if(!env.BUCKET)return json({},503);
  const kind=new URL(request.url).searchParams.get("kind");
  if(!["log","codes"].includes(kind))return json({},400);
  const rows=await liveRows(env);
  return json(workbookSheets(rows.filter(row=>!row.deleted),kind,(await readCatalog(env.BUCKET)).items));
}
