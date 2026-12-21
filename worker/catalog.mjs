// 目录独立于轮次保存。并发管理依靠对象版本，避免覆盖另一台设备的改动。
const catalogKey="quality-settings/defects";
async function readCatalog(bucket){
  const object=await bucket.get(catalogKey);
  return object?{items:await object.json(),revision:object.etag}:{items:seedItems,revision:"initial"};
}
async function catalogApi(request,env){
  if(!request.headers.get("oai-authenticated-user-id"))return json({},403);
  if(!env.BUCKET)return json({},503);
  if(request.method==="GET" && new URL(request.url).searchParams.has("rings"))return json(await readRings(env.BUCKET));
  if(request.method==="GET")return json(await readCatalog(env.BUCKET));
  if(request.method!=="POST")return json({},405);
  const session=await auth(new Request(request.url,{headers:request.headers}),env,"/api/session");
  if(!session.ok)return session;
  if((await session.json()).name!=="宁欣")return json({},403);
  let change;try{change=await request.json();}catch{return json({},400);}
  if(change?.action==="ring")return saveRing(env.BUCKET,change);
  const {items,revision}=await readCatalog(env.BUCKET);
  if(change?.revision!==revision)return json({message:"目录已更新，请核对后重试"},409);
  const next=items.map(item=>({...item}));
  if(change.action==="add"){
    const name=typeof change.name==="string"?change.name.trim():"";
    if(!name||name.length>40||!["蓝膜类","壳体类","其他类"].includes(change.group))return json({message:"请填写名称并选择分类"},400);
    if(items.some(item=>item.group===change.group&&item.name===name))return json({message:"该分类已有同名项目"},409);
    next.push({id:next.length+1,name,group:change.group,enabled:true});
  }else if(change.action==="toggle"){
    const item=next.find(item=>item.id===change.id);
    if(!item||typeof change.enabled!=="boolean")return json({},400);
    item.enabled=change.enabled;item.disabledAt=item.enabled?null:Date.now();
  }else return json({},400);
  const result=await env.BUCKET.put(catalogKey,JSON.stringify(next),{onlyIf:revision==="initial"?{etagDoesNotMatch:"*"}:{etagMatches:revision}});
  return result?json({items:next,revision:result.etag}):json({message:"目录已更新，请核对后重试"},409);
}

// 图表偏好独立于不良项目录，避免开关影响扫码和历史记录。
const ringKey="quality-settings/hidden-rings";
async function readRings(bucket){
  const obj=await bucket.get(ringKey);
  return obj?{hidden:await obj.json(),revision:obj.etag}:{hidden:[],revision:"initial"};
}
async function saveRing(bucket,change){
  const ids="ringTop ringFilmShape ringFilmPosition ringLineSource ringLinePosition ringPoleGrade ringEdgeType ringShell28 ringEdgeCrack ringPitForm ringPitPoint ringPitCircle ringPitArc ringPitNormal".split(" ");
  if(!ids.includes(change.id)||typeof change.visible!=="boolean")return json({},400);
  const {hidden,revision}=await readRings(bucket);
  if(change.revision!==revision)return json({},409);
  const next=new Set(hidden);
  if(change.visible)next.delete(change.id);
  else next.add(change.id);
  const result=await bucket.put(ringKey,JSON.stringify([...next]),{onlyIf:revision==="initial"?{etagDoesNotMatch:"*"}:{etagMatches:revision}});
  return result?json({hidden:[...next],revision:result.etag}):json({},409);
}
