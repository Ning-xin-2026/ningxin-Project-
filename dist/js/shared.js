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
    const response = await fetch("/api/rounds", {cache:"no-store"});
    if (!response.ok) throw Error();
    const rows = await response.json();
    if (sequence !== refreshSequence || username !== identity) return;
    sharedRows = new Map(rows.map(r => [rowPrefix+r.id, r.deleted ? null : JSON.stringify(r)]));
    el("syncNotice").textContent = "共享记录已更新。Excel 包含已同步轮次。";
    if (!el("records").hidden) renderRecords();
    if (!el("board").hidden) renderBoard();
  } catch {
    if(sequence===refreshSequence)el("syncNotice").textContent = "共享记录读取失败，请刷新重试。";
  }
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
  if(!response.ok)throw Error(result.message||"保存失败，请检查连接和登录状态");
  refreshSequence++;
  sharedRows.set(rowPrefix+id,result.deleted?null:JSON.stringify(result));
  return result;
}
