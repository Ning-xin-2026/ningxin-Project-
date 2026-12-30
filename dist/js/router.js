"use strict";

// 根据地址片段解析页面；权限检查在展示和写入两个环节执行。
let allowEntryExit=false;
const entryPath=path=>/^(?:editor|scan\/\d+(?:\/\d+)?|damage(?:\/\d+)?)$/.test(path||"");
function confirmEntryExit(){
  return confirm("是否退出填入不良？已录入的草稿会保留在本机。");
}
function route() {
  const previousPath=pageTrail.at(-1), nextPath=location.hash.slice(1);
  const leaving=canWrite() && entryPath(previousPath) && !entryPath(nextPath);
  if(leaving && !allowEntryExit && !confirmEntryExit()){
    history.replaceState(null,"","#"+previousPath);
    return;
  }
  if(leaving || (canWrite() && previousPath?.startsWith("edit/") && !nextPath.startsWith("edit/")))keepDraftLease("release");
  allowEntryExit=false;
  if (el("deleteDialog").open) el("deleteDialog").close("cancel");
  if (el("saveDialog").open) el("saveDialog").close("cancel");
  if(el("damagePrompt").open)el("damagePrompt").close("cancel");
  if (classifyDialog.open) classifyDialog.close();
  const address = location.hash.slice(1);
  const editRoute = canWrite() && address.match(/^edit\/([^/]+)(?:\/(.*))?$/);
  const editKey = editRoute ? rowPrefix + editRoute[1] : null;
  if (editKey && editing?.key !== editKey) {
    const raw = roundRaw(editKey);
    editing = raw ? {key:editKey, raw, record:JSON.parse(raw)} : null;
    if (editing) editing.draft = {
      ...structuredClone(editing.record),
      counts:names.map((_, i) => editing.record.counts[i] || 0),
    };
  } else if (!editKey) {
    editing = null;
  }
  draft = editing?.draft || entryDraft;
  const hash = editRoute ? editRoute[2] || "editor" : address;
  let page = ["board", "editor", "records"].includes(hash) ? hash : "home";
  if(el("endDialog").open)el("endDialog").close("cancel");
  el("endDay").hidden=username!=="宁欣";
  el("endNotice").hidden=page!=="home" || username!=="宁欣";
  el("manageCatalog").hidden=username!=="宁欣";
  if(hash==="catalog" && username==="宁欣")page="catalog";
  const summaryOnly = username === "建军";
  const tablesOnly = username === "丁工";
  if (hash === "tables" && (username === "宁欣" || tablesOnly)) page = "tables";
  el("viewShellAudit").hidden = username !== "宁欣";
  if (hash === "shell-audit" && username === "宁欣") page = "shell-audit";
  el("viewTables").hidden = username !== "宁欣" && !tablesOnly;
  stopCamera();
  mountScanner(page === "shell-audit");
  scanLookup = Boolean(editing && hash === "lookup");
  locatedCode = "";
  scanId = /^scan\/\d+$/.test(hash) ? Number(hash.slice(5)) : 0;
  const subtype=hash.match(/^scan\/(\d+)\/([1-9]\d*)$/);
  damageType=0;
  if(subtype && subtypeNames[subtype[1]]?.[Number(subtype[2])-1]){
    scanId=Number(subtype[1]);
    damageType=Number(subtype[2]);
  }
  const choices=hash.match(/^damage(?:\/(\d+))?$/);
  if(choices && canWrite()){
    classificationParent=Number(choices[1]||14);
    if(subtypeNames[classificationParent] && isEnabled(classificationParent)){
      page="damage";
      showSubtypeChoices(classificationParent);
    }
  }
  if (scanLookup || ((!editRoute || editing) && canWrite() && scanId >= 1 && scanItemAvailable(scanId))) page = "scanner";
  else scanId = 0;
  if(scanId===14)setupPositionTools();
  selectPosition("");
  el("positionTools").hidden=page!=="scanner"||scanId!==14;
  const severity=page==="scanner"&&!scanLookup?severityGroup(scanId,damageType):null;
  resetSeverity(severity);
  if (page === "scanner") {
    document.querySelector(".scanFooter a").href = editing ? "#edit/" + editRoute[1] : "#editor";
    el("scanName").textContent = scanLookup ? "扫码定位本轮不良件" : severity?scanId+". "+itemName(scanId,draft)+"（"+severity.name+"）":damageType?damageTitle(damageType):scanId + ". " + itemName(scanId, draft);
    if (!scanLookup) updateScanTotal();
    el("scanCount").closest(".scanTotals").hidden = scanLookup;
    el("scanInput").value = "";
    el("lastReceipt").hidden=true;
    el("scanMessage").textContent =
      editing ? "重扫本轮已有条码，会显示原不良项和删除按钮。"
        : "同一轮每颗电池只计一次。跨项重扫时，请选择最终归属。";
  }

  if (editRoute && !editing) page = "records";
  if (!username) page = "login";
  else if (!canWrite() && (page === "editor" || address.startsWith("edit/")))
    page = "home";
  if (summaryOnly) page = "board";
  if (tablesOnly) page = "tables";
  if (username && address === "fish") page = "fish";
  rotateLandscape(editing && page === "editor" ? address : page);
  if (page === "login") pageTrail.length = 0;
  else trackPage(editing || scanId || page==="damage" ? address : page);
  el("backButton").disabled = page === "home" && pageTrail.length <= 1;
  el("workspaceHeader").hidden = !username;
  el("logout").textContent = username + " · 退出";

  // 依据身份调整主页入口。
  const writable = canWrite();
  const add = el("addEntry");
  if (writable) add.href = "#editor";
  else add.removeAttribute("href");
  add.setAttribute("aria-disabled", String(!writable));
  el("recordTitle").textContent = el("recordLinkTitle").textContent = writable
    ? "修改不良"
    : "查看记录";
  el("recordHint").textContent = writable
    ? "查找并修改已保存的记录"
    : "只读查看已保存的轮次";
  el("newRecord").hidden = !writable;
  for (const id of ["login", "home", "fish", "board", "editor", "records", "scanner","tables","catalog","damage","shell-audit"])
    el(id).hidden = page !== id;
  window.auroraRoute?.(page,hash);
  if (page === "scanner") {
    setScanMode(false);
  }
  if(page==="editor" && !entryPath(previousPath))keepDraftLease("claim");
  if(page==="catalog")renderCatalog();
  if(page==="catalog" || page==="board")syncRings();
  if (page === "tables") openTables();
  else clearTables();
  if (page === "shell-audit") openShellAudit();
  else clearShellAudit();
  if (page === "records") renderRecords();
  if (page === "board") renderBoard();
  if (page === "records" || page === "board" || page === "home" || (batchNoticePending && !tablesOnly)) refreshShared();
  if (page === "editor") {
    const lookup = el("editLookup");
    lookup.hidden = !editing;
    if (editing) lookup.href = "#edit/" + editRoute[1] + "/lookup";
    el("entryHint").textContent = editing
      ? "点「扫码找问题件」定位本轮条码，或点不良项的「填入」。"
      : "选择不良项，点击「填入」开始扫码。";
    el("editorTitle").textContent = editing ? "修改本轮记录" : "填入不良";
    el("submit").textContent = editing ? "保存修改" : "保存本轮记录";
    el("status").textContent = editing
      ? "修改后请保存"
      : "草稿保存在当前浏览器";
    build();
    updateClock();
  }
  if(username && !tablesOnly)syncCatalog();
  window.scrollTo(0, 0);
  if (page === "editor" && address === "editor" && username === "进博") {
    const heading = Array.from(el("fields").querySelectorAll("section > h3"))
      .find(node => node.textContent.trim().startsWith("壳体类"));
    if (heading) {
      const headerHeight = el("workspaceHeader").getBoundingClientRect().height;
      window.scrollTo(0, window.scrollY + heading.getBoundingClientRect().top - headerHeight - 12);
    }
  }

}

// 识别四个填写人，其余名称作为只读访客。
function signIn(name) {
  username = accounts.includes(name) || ["建军","丁工"].includes(name) ? name : "访客";
  const portal=el("qualityAdmin");
  if(portal){
    const railLink=el("adminRail");
    portal.hidden=true;if(railLink)railLink.hidden=true;
    if(username!=="访客")fetch("/api/admin/me",{headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}})
      .then(r=>r.ok?r.json():{}).then(me=>{if(username===me.name){portal.hidden=!me.level;if(railLink)railLink.hidden=portal.hidden}}).catch(()=>{});
  }
  batchNoticePending = true;
  sharedRows.clear();
  sessionStorage.setItem(sessionKey, username);
  entryDraft = readDraft();
  route();
}

// 姓名只用于显示；登录恢复和高权限操作均向服务端验证签名会话。
async function currentSession(){
  const token=sessionStorage.getItem(tokenKey);
  if(!token)return null;
  const response=await fetch("/api/session",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  return response.ok ? response.json() : null;
}
async function authorizeWrite(deletion=false){
  const name=username, token=sessionStorage.getItem(tokenKey);
  try{
    const session=await currentSession();
    if(session && session.name===name && username===name && sessionStorage.getItem(tokenKey)===token && (!deletion || session.deleteAllowed))return true;
    alert("身份验证已失效，请退出并重新登录。");
  }catch{alert("无法验证身份，请联网后再试。");}
  return false;
}
let loginAttempt=0;
el("loginForm").onsubmit=async event=>{
  event.preventDefault();
  const attempt=++loginAttempt;
  el("loginNotice").textContent="正在验证…";
  try{
    const response=await fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:el("username").value.trim(),password:el("password").value})});
    if(attempt!==loginAttempt)return;
    if(!response.ok){el("loginNotice").textContent="账号或密码不正确，或账号尚未启用。";return;}
    const session=await response.json();
    if(attempt!==loginAttempt)return;
    sessionStorage.setItem(tokenKey,session.token);
    el("password").value="";el("loginNotice").textContent="";signIn(session.name);
  }catch{if(attempt===loginAttempt)el("loginNotice").textContent="无法连接登录服务，请稍后再试。";}
};
el("guestLogin").hidden=true;
el("guestLogin").onclick=()=>{loginAttempt++;sessionStorage.removeItem(tokenKey);el("loginForm").reset();el("loginNotice").textContent="";signIn("访客");};
async function restoreLogin(){
  const attempt=loginAttempt;
  try{
    const session=await currentSession();
    if(attempt!==loginAttempt)return;
    if(session)signIn(session.name);
    else if(sessionStorage.getItem(sessionKey)==="访客")signIn("访客");
    else route();
  }catch{if(attempt===loginAttempt)route();}
}

// 退出时清除会话与页面状态，下一位用户单独恢复草稿。
el("logout").onclick = async () => {
  if(canWrite() && entryPath(pageTrail.at(-1)) && !confirmEntryExit())return;
  keepDraftLease("release");
  try { const reply = await fetch("/api/trial/logout", {method:"POST"}); if (!reply.ok) throw Error(); } catch { alert("退出失败，请重试。"); return; }
  loginAttempt++; sessionStorage.removeItem(tokenKey);
  sessionStorage.removeItem(sessionKey);
  batchNoticePending = false;
  el("batchNotice").close();
  username = "";
  editing = null;
  entryDraft = fresh();
  el("loginForm").reset();
  el("recordNotice").textContent = "";
  history.replaceState(null, "", "#home");
  route();
};
