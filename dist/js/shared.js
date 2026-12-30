"use strict";
// 云端轮次和本机旧记录按相同轮次编号合并，草稿继续留在设备上。
// 只比较业务字段，服务端产生的版本、补录人和时间单独保存。
// 公告只取本次登录后首次同步的本期数据。只读账号继续使用各自有权访问的接口。
let batchNoticePending = false;
function batchAlerts(rows, logSheets) {
  const totals = new Map();
  function add(id, name, value) {
    if (!Number.isFinite(value) || value <= 0) return;
    const item = totals.get(id) || {id, name, count:0};
    item.count += value;
    if (item.name !== name) item.name = "自定义项（多个名称）";
    totals.set(id,item);
  }
  if (logSheets) {
    // 丁工的日志含类别小计，仅读取带编号的不良项列。
    for (const [, [header,...records]] of logSheets) {
      header.forEach((label,i) => {
        const match = /^(\d+)\.\s*(.+)$/.exec(label);
        if (match) for (const record of records) add(Number(match[1]),match[2],record[i]);
      });
    }
  } else {
    for (const row of rows) {
      if (row.deleted || row.archived) continue;
      row.counts?.forEach((count,i)=>add(i+1,row.labels?.[i+1] || catalogItems[i]?.name || "不良项",count));
    }
  }
  return [...totals.values()].filter(item=>item.count>=50)
    .sort((a,b)=>b.count-a.count || a.id-b.id);
}
function showBatchNotice(rows, logSheets) {
  if (!batchNoticePending || !username) return;
  const alerts = batchAlerts(rows, logSheets);
  batchNoticePending = false;
  if (!alerts.length) return;
  const dialog = el("batchNotice");
  const body = el("batchItems");
  body.replaceChildren();
  body.scrollTop = 0;
  el("batchSummary").textContent = "本期共 " + alerts.length + " 项异常";
  for (const high of [true,false]) {
    const items = alerts.filter(item=>(item.count>=100)===high);
    if (!items.length) continue;
    const block = boardNode("section",null,high ? "batchHigh" : "batchWatch");
    const heading = boardNode("h3",high ? "重点关注" : "异常提醒");
    heading.append(boardNode("small", high ? "100 件及以上" : "50–99 件"));
    block.append(heading);
    for(const item of items) {
      const line = boardNode("div");
      const label = boardNode("span");
      label.append(boardNode("small",String(item.id).padStart(2,"0")), boardNode("span",item.name));
      line.append(label,boardNode("strong",item.count+" 件"));
      block.append(line);
    }
    body.append(block);
  }
  dialog.showModal();
}

function roundContents(r){
  return JSON.stringify([r.counts,r.codes||{},r.damageTypes||{},r.positions||{},r.codeTimes||{},
    r.scanHits||{},r.scanStarted||{},r.labels||{},r.note||"",r.filmOverkill,r.shellOverkill,r.pointOverkill??null,r.blackBoxLine??null,r.originArea??null]);
}
let sharedRows = new Map();
let refreshSequence = 0;
function roundRaw(key) {
  return sharedRows.has(key) ? sharedRows.get(key) : localStorage.getItem(key);
}
async function refreshShared(poll=false) {
  const sequence = ++refreshSequence;
  const identity = username;
  try {
    const options = {cache:"no-store"};
    if(identity==="建军")options.headers={Authorization:"Bearer "+sessionStorage.getItem(tokenKey)};
    const response = await fetch("/api/rounds", options);
    if (!response.ok) throw Error();
    const rows = await response.json();
    if (sequence !== refreshSequence || username !== identity) return;
    const nextRows=new Map(rows.map(r => [rowPrefix+r.id, r.deleted ? null : JSON.stringify(r)]));
    const unchanged=poll===true && nextRows.size===sharedRows.size &&
      [...nextRows].every(([key,value])=>sharedRows.get(key)===value);
    sharedRows=nextRows;
    window.wecomSync?.(rows);
    if(unchanged)return;
    window.auroraUpdate?.(rows);
    showBatchNotice(rows);
    updatePeriodAlert(rows);
    el("syncNotice").textContent = "共享记录已更新。Excel 包含已同步轮次。";
    if (!el("records").hidden) renderRecords();
    if (!el("board").hidden) renderBoard();
  } catch {
    if(sequence!==refreshSequence || username!==identity)return;
    window.wecomSync?.(null);
    window.auroraUpdate?.(null);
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
function draftLease(round){
  if(!round.barcodeLease){
    round.barcodeLease=crypto.randomUUID();
    if(round===draft && !editing)persist();
  }
  return round.barcodeLease;
}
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
    if(!response.ok)throw Error("无法查询本期条码");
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
    body:record?JSON.stringify({...record,lineVersion:2,blackBoxLine:record.blackBoxLine??null}):undefined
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

// 用首次保存时间提示可能混班的轮次。重叠时段按所选班次判断，不代替人工归档。
function periodWarning(rows,info){
  const night=info.shift==="夜班";
  const start=Date.parse(info.date+(night?"T20:00:00+08:00":"T08:00:00+08:00"));
  const outside=rows.filter(r=>!r.deleted&&!r.archived&&Number.isFinite(r.time)&&
    (r.time<start||r.time>=start+13*3600000));
  if(!outside.length)return "";
  const pieces=outside.reduce((n,r)=>n+r.counts.reduce((a,b)=>a+b,0),0);
  return "跨班提醒：本期有 "+outside.length+" 轮（"+pieces+" 件）保存于所选班次之外，仍计入本期。请核对是否需要先结束上一班不良。";
}
function updatePeriodAlert(rows){
  const box=el("periodAlert");
  box.textContent=canWrite()&&typeof reportShift==="function"?periodWarning(rows,reportShift(Date.now())):"";
  box.hidden=!box.textContent;
}
