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
  rows[0].forEach((label,column)=>{
    const th=boardNode("th",label);
    th.scope="col";
    if(viewKind==="codes"){
      const itemId=Number(label.split(".")[0]);
      const subtypes=shellSubtypeTitles[itemId]||[];
      const values=rows.slice(1).map(row=>row[column]).filter(value=>
        typeof value==="string" && value.trim() && !/^未知\s+\d{2}:\d{2}\s/.test(value.trim())
      );
      const codes=values.map(value=>{
        const subtype=subtypes.find(title=>title && value.endsWith("（"+title+"）"));
        if(subtype)return value.slice(0,-subtype.length-2);
        return itemId===14?value.replace(/（(?:[^（）]|（[小大]）)*）$/u,""):value;
      });
      const copy=boardNode("button","复制整列");
      copy.type="button";
      copy.disabled=!codes.length;
      copy.setAttribute("aria-label","复制整列："+label);
      copy.style.marginInlineStart="0.5em";
      copy.onclick=async()=>{
        try{
          await navigator.clipboard.writeText(codes.join("\n"));
          copy.textContent="已复制 "+codes.length+" 个";
        }catch{
          copy.textContent="复制失败，点此重试";
        }
      };
      th.append(copy);
      const pit=itemId===35||itemId===36;
      const copyTypes=pit ? pitShapes.flatMap(shape=>[
        shape.name,...shape.types.map(type=>subtypes[type-1])
      ]) : itemId===28?[subtypes[1],...subtypes.slice(3),subtypes[0]]:subtypes;
      for(const subtype of copyTypes.filter(Boolean)){
        const suffix="（"+subtype+"）";
        const shape=pit&&pitShapes.find(s=>s.name===subtype);
        const suffixes=shape?shape.types.map(type=>"（"+subtypes[type-1]+"）"):itemId===28&&subtype===subtypes[1]?[suffix,...subtypes.slice(3,6).map(title=>"（"+title+"）")]:[suffix];
        const matching=values.flatMap(value=>{
          const matched=suffixes.find(end=>value.endsWith(end));
          return matched?[value.slice(0,-matched.length)]:[];
        });
        if(pit&&!matching.length)continue;
        const caption="复制"+(pit?subtype.replace(/^负极焊接区凹坑（(.+)）$/,"$1"):subtype);
        const button=boardNode("button",caption);
        button.type="button";
        button.disabled=!matching.length;
        button.style.marginInlineStart="0.5em";
        button.onclick=async()=>{
          try{
            await navigator.clipboard.writeText(matching.join("\n"));
            button.textContent=caption+" · 已复制 "+matching.length+" 个";
          }catch{
            button.textContent=caption+" · 重试";
          }
        };
        th.append(button);
      }
      if (itemId === 28 && canWrite() && isEnabled(itemId)) {
        const paste = boardNode("a", "去粘贴开裂条码");
        paste.href = "#scan/28/7";
        th.append(document.createTextNode(" "), paste);
      }
      if (/^14\./.test(label)) {
        const matches = rows.slice(1).map(row => typeof row[column] === "string"
          ? row[column].match(/^(.+)（点状 ([^（） ]+(?:（[小大]）)?)）$/u)
          : null).filter(Boolean);
        for (const position of [...pointKinds,...[...priorKinds,...legacyPositions].filter(name=>matches.some(m=>m[2]===name))]) {
          const positionCodes = matches.filter(match => pointGroup(match[2]) === position).map(match => match[1]);
          const caption = "复制" + (pointKinds.includes(position)?"":priorKinds.includes(position)?"旧分类 · ":"旧位置 · ") + position;
          const button = boardNode("button", caption);
          button.type = "button";
          button.disabled = !positionCodes.length;
          button.style.marginInlineStart = "0.5em";
          button.onclick = async () => {
            try {
              await navigator.clipboard.writeText(positionCodes.join("\n"));
              button.textContent = caption + " · 已复制 " + positionCodes.length + " 个";
            } catch {
              button.textContent = caption + " · 重试";
            }
          };
          th.append(button);
        }
      }
    }
    head.append(th);
  });
  const body=table.createTBody();
  for(const cells of rows.slice(1)){
    const row=body.insertRow();
    for(const value of cells)row.insertCell().textContent=value??"";
  }
  el("viewGrid").replaceChildren(table);
  el("viewGrid").scrollLeft=0;
  el("viewGrid").scrollTop=0;
  if (viewKind === "codes") {
    const count = rows.slice(1).reduce((total, row) => total + row.filter(value =>
      typeof value === "string" && value.trim() && !/^未知\s+\d{2}:\d{2}\s/.test(value.trim())
    ).length, 0);
    el("viewStatus").textContent = title + " · 现有条码 " + count + " 个";
  } else {
    el("viewStatus").textContent=rows.length===1?"暂无已同步数据":title+" · "+(rows.length-1)+" 行";
  }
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
    if(username==="丁工" && kind==="log") showBatchNotice([],sheets);
    viewSheets=sheets.sort((a,b)=>b[0].localeCompare(a[0],"zh-CN"));
    const select=el("viewShift");
    viewSheets.forEach(([title],i)=>select.add(new Option(title,String(i))));
    el("shiftPicker").hidden=true;
    renderSheet();
  }catch(error){if(version===viewVersion)el("viewStatus").textContent=error.message;}
}
el("viewShift").onchange=renderSheet;
el("viewLog").onclick=()=>openTables("log");
el("viewCodes").onclick=()=>openTables("codes");
el("reloadTables").onclick=()=>openTables(viewKind);

document.querySelectorAll('a[download][href="/api/excel/log"], a[download][href="/api/excel/codes"]').forEach(link => {
  link.addEventListener("click", async event => {
    event.preventDefault();
    if (link.getAttribute("aria-busy") === "true") return;
    link.setAttribute("aria-busy", "true");
    try {
      const token = sessionStorage.getItem(tokenKey);
      if (!token) throw new Error("请重新登录后下载。");
      const response = await fetch(link.href, {
        cache: "no-store",
        redirect: "error",
        headers: { Authorization: "Bearer " + token }
      });
      if (response.status === 401) throw new Error("请重新登录后下载。");
      if (response.status === 403) throw new Error("当前账号没有下载这张表的权限。");
      if (!response.ok) throw new Error("下载失败，请稍后重试。");
      const body = await response.blob();
      const signature = new Uint8Array(await body.slice(0, 4).arrayBuffer());
      if (signature.join(",") !== "80,75,3,4") throw new Error("服务器未返回 Excel 文件，请稍后重试。");
      const url = URL.createObjectURL(body);
      const download = document.createElement("a");
      download.href = url;
      download.download = link.pathname.endsWith("/log") ? "不良品合集汇总日志表.xlsx" : "不良品条码收集.xlsx";
      document.body.append(download);
      download.click();
      download.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (error) {
      alert(error.message || "下载失败，请稍后重试。");
    } finally {
      link.removeAttribute("aria-busy");
    }
  });
});
