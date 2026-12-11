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
