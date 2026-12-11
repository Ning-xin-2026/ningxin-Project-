"use strict";
// 云端轮次和本机旧记录按相同轮次编号合并，草稿继续留在设备上。
// 只比较业务字段，服务端产生的版本、补录人和时间单独保存。
function roundContents(r){
  return JSON.stringify([r.counts,r.codes||{},r.damageTypes||{},r.positions||{},r.codeTimes||{},
    r.scanHits||{},r.scanStarted||{},r.labels||{},r.note||""]);
}
let sharedRows = new Map();
let refreshSequence = 0;
function roundRaw(key) {
  return sharedRows.has(key) ? sharedRows.get(key) : localStorage.getItem(key);
}
async function refreshShared() {
  const sequence = ++refreshSequence;
  const identity = username;
  try {
    const options = {cache:"no-store"};
    if(identity==="建军")options.headers={Authorization:"Bearer "+sessionStorage.getItem(tokenKey)};
    const response = await fetch("/api/rounds", options);
    if (!response.ok) throw Error();
    const rows = await response.json();
    if (sequence !== refreshSequence || username !== identity) return;
    sharedRows = new Map(rows.map(r => [rowPrefix+r.id, r.deleted ? null : JSON.stringify(r)]));
    el("syncNotice").textContent = "共享记录已更新。Excel 包含已同步轮次。";
    if (!el("records").hidden) renderRecords();
    if (!el("board").hidden) renderBoard();
  } catch {
    if(sequence!==refreshSequence || username!==identity)return;
    el("syncNotice").textContent = "共享记录读取失败，请刷新重试。";
    if(identity==="建军" && !el("board").hidden){
      el("breakdown").replaceChildren();
      el("boardTotal").textContent = "共享汇总读取失败，请刷新重试。";
    }
  }
}
function barcodeMatchText(match){
  if(match.pendingOwner)return match.code+" · "+match.pendingOwner+" 正在录入，尚未保存";
  const time=Number.isFinite(match.time) ? clockFormat.format(match.time)+" · " : "";
  return match.code+" · "+time+itemName(match.itemId,draft)+" · 轮次 "+match.id+
    (match.archived ? "（已归档）" : "");
}
let leaseRequests=Promise.resolve();
// 每份草稿使用独立标识，同一个人的两个草稿也可以分别占用条码。
function draftLease(round){
  if(!round.barcodeLease){
    round.barcodeLease=crypto.randomUUID();
    if(round===draft && !editing)persist();
  }
  return round.barcodeLease;
}
// 同一浏览器按顺序处理占用、续期和释放，避免较慢的请求覆盖后续操作。
function requestBarcodeLease(codes,roundId,round,action="claim"){
  if(!codes.length)return Promise.resolve([]);
  const token=sessionStorage.getItem(tokenKey), lease=draftLease(round);
  const task=leaseRequests.then(()=>checkBarcodeHistory(codes,roundId,token,lease,action));
  leaseRequests=task.catch(()=>{});
  return task;
}
function keepDraftLease(action="renew"){
  if(!canWrite())return;
  const round=draft;
  requestBarcodeLease(Object.values(round.codes||{}).flat(),editing?.record.id||"",round,action).then(matches=>{
    if(draft===round && matches.length && action==="claim")el("status").textContent="草稿有重复码，保存前请核对："+barcodeMatchText(matches[0]);
  }).catch(()=>{});
}
async function checkBarcodeHistory(codes,roundId,token,lease,action){
  const matches=[];
  for(let start=0;start<codes.length;start+=500){
    const response=await fetch("/api/barcode-check",{
      method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      signal:AbortSignal.timeout(5000),
      body:JSON.stringify({codes:codes.slice(start,start+500),id:roundId,lease,action}),
    });
    if(!response.ok)throw Error("无法查询历史条码");
    matches.push(...await response.json());
  }
  return matches;
}
// 只有服务器确认后才更新页面，断线保留草稿；同一次提交可以安全重试。
async function writeShared(id, record, revision, operation) {
  const response = await fetch("/api/rounds/"+id,{
    method:record?"PUT":"DELETE",
    headers:{"Authorization":"Bearer "+sessionStorage.getItem(tokenKey),"Content-Type":"application/json",
      "If-Match":revision||"", "X-Operation-Id":operation},
    body:record?JSON.stringify(record):undefined
  });
  const result=await response.json();
  if(!response.ok){
    if(result.duplicates?.length){
      throw Error("未保存，发现 "+new Set(result.duplicates.map(match=>match.code)).size+
        " 个重复码。首个重复："+barcodeMatchText(result.duplicates[0]));
    }
    throw Error(result.message||"保存失败，请检查连接和登录状态");
  }
  refreshSequence++;
  sharedRows.set(rowPrefix+id,result.deleted?null:JSON.stringify(result));
  return result;
}
