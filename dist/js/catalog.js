"use strict";
// 同步公共目录；原轮次和草稿始终按编号读取，新增项目自动补零。
let catalogRevision="", catalogVersion=0, changingCatalog=false;
function applyCatalog(data){
  if(catalogRevision===data.revision)return;
  catalogRevision=data.revision;
  catalogItems=data.items;
  names.splice(0,names.length,...catalogItems.map(item=>item.name));
  loadLabels();
  for(const group of groups)group.ids=catalogItems.filter(item=>item.group===group.title).map(item=>item.id);
  for(const round of [entryDraft,draft])while(round.counts.length<names.length)round.counts.push(0);
  if(!el("catalog").hidden)renderCatalog();
  if(!el("editor").hidden)build();
  if(!el("records").hidden)renderRecords();
  if(!el("board").hidden)renderBoard();
  if(location.hash.startsWith("#scan/") && el("scanner").hidden && isEnabled(Number(location.hash.slice(6))))route();
  else if((!el("damage").hidden&&!isEnabled(classificationParent))||(scanId&&!scanItemAvailable(scanId)))location.hash=editing ? "#edit/"+editing.key.slice(rowPrefix.length) : "#editor";
}
async function syncCatalog(){
  const version=++catalogVersion;
  try{
    const response=await fetch("/api/catalog",{cache:"no-store"});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(version===catalogVersion&&!changingCatalog)applyCatalog(data);
  }catch{if(!el("catalog").hidden)el("catNotice").textContent="目录读取失败，请重新进入";}
}
// 所有账号共用同一套编号，只有宁欣可提交目录变更。
async function changeCatalog(change){
  if(username!=="宁欣"||changingCatalog||!catalogRevision)return;
  changingCatalog=true;
  renderCatalog();
  try{
    const response=await fetch("/api/catalog",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+sessionStorage.getItem(tokenKey)},body:JSON.stringify({...change,revision:catalogRevision})});
    const data=await response.json();
    if(!response.ok)throw Error(data.message||"操作失败，请重新登录后再试");
    catalogVersion++;
    applyCatalog(data);
    if(change.action==="add")el("catName").value="";
    el("catNotice").textContent=change.action==="add"?"新项目已启用":change.enabled?"项目已启用":"项目已停用，历史记录已保留";
  }catch(error){el("catNotice").textContent=error.message;}
  finally{changingCatalog=false;renderCatalog();syncCatalog();}
}
function renderCatalog(){
  el("catalogForm").querySelector("button").disabled=changingCatalog||!catalogRevision;
  el("catList").replaceChildren(...groups.map(group=>{
    const section=boardNode("section");
    section.append(boardNode("h2",group.title));
    for(const id of group.ids){
      const item=catalogItems[id-1],row=boardNode("div",null,"item");
      const toggle=boardNode("button",item.enabled?"已启用":"已停用");
      toggle.setAttribute("role","switch");
      toggle.setAttribute("aria-checked",String(item.enabled));
      toggle.setAttribute("aria-label",id+". "+names[id-1]+" 启用状态");
      toggle.disabled=changingCatalog||!catalogRevision;
      toggle.onclick=()=>changeCatalog({action:"toggle",id,enabled:!item.enabled});
      row.append(boardNode("span",id+". "+names[id-1]),toggle);section.append(row);
    }
    return section;
  }));
}
el("catalogForm").onsubmit=event=>{
  event.preventDefault();
  changeCatalog({action:"add",name:el("catName").value,group:el("catGroup").value});
};
window.addEventListener("focus",()=>{if(username)syncCatalog();});
// 长时间停留在扫码页时同步其他设备修改的启用状态。
setInterval(()=>{if(username && !document.hidden && (!el("scanner").hidden || !el("editor").hidden))syncCatalog();},15000);

// 只在管理页加载实数，样例预览不会进入开关计数。
let ringRevision="",ringBusy=false,ringSeq=0;
function drawRings(changedId){
  const rows=readRows(),{total,top}=boardStats(rows);
  el("ringList").replaceChildren(...ringSpecs(rows,total,top).map(({title,count,id})=>{
    const row=boardNode("div"),visible=!hiddenRings.has(id);
    const button=boardNode("button",visible?"ON":"OFF","ringSwitch");
    if(id===changedId)button.classList.add("switched");
    button.type="button";
    button.setAttribute("role","switch");
    button.setAttribute("aria-checked",String(visible));
    button.setAttribute("aria-label",title+" "+count+" 件，显示圆环");
    button.disabled=ringBusy||!ringRevision;
    button.onclick=()=>syncRings({id,visible:!visible});
    row.append(boardNode("span",title),boardNode("strong",count+" 件"),button);
    return row;
  }));
}
async function syncRings(change){
  if(ringBusy)return;
  const admin=!el("catalog").hidden&&username==="宁欣";
  if(change&&!admin)return;
  const seq=++ringSeq,notice=el("ringNotice");
  const headers={Authorization:"Bearer "+sessionStorage.getItem(tokenKey)};
  const options={headers,cache:"no-store"};
  if(admin)notice.textContent=change?"正在保存…":"正在核对本期件数…";
  if(change){
    ringBusy=true;
    options.method="POST";
    headers["Content-Type"]="application/json";
    options.body=JSON.stringify({...change,action:"ring",revision:ringRevision});
    drawRings();
  }
  try{
    const [reply]=await Promise.all([fetch("/api/catalog?rings=1",options),admin&&!change?refreshShared():null]);
    if(seq!==ringSeq)return;
    if(!reply.ok)throw Error();
    const data=await reply.json();
    if(seq!==ringSeq)return;
    if(!Array.isArray(data.hidden)||!data.revision)throw Error();
    const changed=ringRevision!==data.revision;
    ringRevision=data.revision;
    hiddenRings=new Set(data.hidden);
    if(changed&&!el("board").hidden)renderBoard();
    notice.textContent=change?"已保存，"+(change.visible?"显示":"隐藏")+"该圆环。":el("syncNotice").textContent.includes("失败")?"共享数据未更新，请刷新件数。":"本期件数已更新";
  }catch{
    if(seq!==ringSeq)return;
    ringRevision="";
    notice.textContent=change?"未确认保存，请刷新件数后重试。":"开关读取失败，请刷新重试。";
  }finally{
    if(change)ringBusy=false;
    if(seq===ringSeq&&!el("catalog").hidden)drawRings(ringRevision && change?.id);
  }
}
el("refreshRings").onclick=()=>syncRings();
setInterval(()=>{if(username&&!document.hidden&&!el("board").hidden)syncRings();},15000);
