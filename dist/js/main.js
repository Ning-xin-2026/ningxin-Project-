"use strict";

// 先更新时钟，再注册路由与跨标签页刷新事件。
updateClock();
setInterval(updateClock, 1000);
function renewVisibleDraft(action){
  if(document.visibilityState==="visible" && (entryPath(location.hash.slice(1)) || editing))keepDraftLease(action);
}
setInterval(()=>renewVisibleDraft("renew"),60000);
document.addEventListener("visibilitychange",()=>{
  updateClock();
  renewVisibleDraft("claim");
});
window.addEventListener("hashchange", route);
window.addEventListener("storage", (event) => {
  if (event.key === null || event.key.startsWith(rowPrefix)) {
    if (!el("board").hidden) renderBoard();
    if (!el("records").hidden) renderRecords();
  }
});

// 全部脚本加载并完成事件绑定后才呈现当前页面。
restoreLogin();
