"use strict";
// 发布时把新条目放在最前面。相同日期的不同版本分别列出。
(() => {
  const releases = [
    ["2026-12-14","负极焊接区凹坑分三类","点状、圆形、弧形均可选轻中重，汇总盘、条码复制和 Excel 同步更新。顶部可展开更新记录。"],
    ["2026-12-14","工作台桌宠","单击互动，双击预览，拖动松手可抛出。扫码和录入时自动隐藏，顶栏可关闭。"],
    ["2026-12-13","公告背景联动","公告随工作台切换海浪、云朵、沙丘。"],
    ["2026-12-13","透明玻璃公告","缩小字号，保留红橙两档件数提示。"],
    ["2026-12-13","公告分组显示","异常清单可滚动，底部增加关闭按钮。"],
    ["2026-12-13","批量异常提醒","本期同一不良项累计达到 50 件或 100 件时，进入工作台可见提醒。"],
    ["2026-12-13","条码逐轮全扫","蓝膜与壳体分别计数，完成后列出漏扫和多余条码。"],
    ["2026-12-13","点状破损位置分布","只计算点状破损的上、中、下位置。"],
    ["2026-12-13","条码核查相机","蓝膜和壳体核查共用横屏扫码框及相机工具。"],
    ["2026-12-13","汇总盘图表开关","在不良项与图表管理中按本期件数选择显示哪些圆环。"]
  ];
  const header=document.getElementById("workspaceHeader");
  const nav=document.createElement("nav");
  nav.id="releaseNav";
  nav.setAttribute("aria-label","版本更新");
  const details=document.createElement("details");
  const summary=document.createElement("summary");
  summary.append(boardNode("b","更新记录"),boardNode("time",releases[0][0].slice(5).replace("-",".")),boardNode("span",releases[0][1]));
  const list=document.createElement("ol");
  for(const [date,title,note] of releases){
    const row=document.createElement("li");
    const stamp=boardNode("time",date.slice(5).replace("-","."));
    stamp.dateTime=date;
    const description=document.createElement("div");
    description.append(boardNode("strong",title),boardNode("p",note));
    row.append(stamp,description);
    list.append(row);
  }
  details.append(summary,list);
  nav.append(details);
  header.after(nav);
  window.addEventListener("hashchange",()=>{details.open=false});
  document.getElementById("logout").addEventListener("click",()=>{details.open=false});
})();
