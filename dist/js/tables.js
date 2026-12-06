"use strict";
// 切换页面、账号或表格时，忽略先前请求的响应。
let viewVersion=0, viewKind="log", viewSheets=[];
function clearTables(){
  viewVersion++;
  viewSheets=[];
  el("viewGrid").replaceChildren();
  el("viewShift").replaceChildren();
  el("shiftPicker").hidden=true;
}
function renderSheet(){
  const [title,rows]=viewSheets[Number(el("viewShift").value)||0];
  const table=document.createElement("table");
  table.setAttribute("aria-label",title);
  const head=table.createTHead().insertRow();
  for(const label of rows[0]){
    const th=boardNode("th",label);
    th.scope="col";
    head.append(th);
  }
  const body=table.createTBody();
  for(const cells of rows.slice(1)){
    const row=body.insertRow();
    for(const value of cells)row.insertCell().textContent=value??"";
  }
  el("viewGrid").replaceChildren(table);
  el("viewGrid").scrollLeft=0;
  el("viewGrid").scrollTop=0;
  el("viewStatus").textContent=rows.length===1?"暂无已同步数据":title+" · "+(rows.length-1)+" 行";
}
// 读取后端与 Excel 导出共用的行列数据。默认显示最新班次。
async function openTables(kind="log"){
  clearTables();
  const version=viewVersion;
  viewKind=kind;
  el("viewLog").setAttribute("aria-pressed",String(kind==="log"));
  el("viewCodes").setAttribute("aria-pressed",String(kind==="codes"));
  el("viewStatus").textContent="正在读取共享数据…";
  try{
    const response=await fetch("/api/table-view?kind="+kind,{cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}});
    if(!response.ok)throw Error(response.status===401||response.status===403?"请用宁欣账号重新登录":"读取失败，请点刷新重试");
    const sheets=await response.json();
    if(version!==viewVersion)return;
    viewSheets=sheets.sort((a,b)=>b[0].localeCompare(a[0],"zh-CN"));
    const select=el("viewShift");
    viewSheets.forEach(([title],i)=>select.add(new Option(title,String(i))));
    el("shiftPicker").hidden=kind==="log"||!viewSheets[0][1][1];
    renderSheet();
  }catch(error){if(version===viewVersion)el("viewStatus").textContent=error.message;}
}
el("viewShift").onchange=renderSheet;
el("viewLog").onclick=()=>openTables("log");
el("viewCodes").onclick=()=>openTables("codes");
el("reloadTables").onclick=()=>openTables(viewKind);
