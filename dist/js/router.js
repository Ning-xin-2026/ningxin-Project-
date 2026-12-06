"use strict";

// 根据地址片段解析页面；权限检查在展示和写入两个环节执行。
function route() {
  if (el("deleteDialog").open) el("deleteDialog").close("cancel");
  if (el("saveDialog").open) el("saveDialog").close("cancel");
  if(el("damagePrompt").open)el("damagePrompt").close("cancel");
  if (classifyDialog.open) classifyDialog.close();
  const hash = location.hash.slice(1);
  let page = ["board", "editor", "records"].includes(hash) ? hash : "home";
  if(el("endDialog").open)el("endDialog").close("cancel");
  el("endDay").hidden=username!=="宁欣";
  el("endNotice").hidden=page!=="home" || username!=="宁欣";
  el("manageCatalog").hidden=username!=="宁欣";
  if(hash==="catalog" && username==="宁欣")page="catalog";
  if (hash === "tables" && username === "宁欣") page = "tables";
  el("viewTables").hidden = username !== "宁欣";
  stopCamera();
  editing = null;
  draft = entryDraft;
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
  if (canWrite() && scanId >= 1 && isEnabled(scanId)) page = "scanner";
  else scanId = 0;
  selectPosition("");
  el("positionTools").hidden=page!=="scanner"||scanId!==14;
  if (page === "scanner") {
    el("scanName").textContent = damageType?damageTitle(damageType):scanId + ". " + itemName(scanId, draft);
    updateScanTotal();
    el("scanInput").value = "";
    el("lastReceipt").hidden=true;
    el("scanMessage").textContent =
      "同一轮每颗电池只计一次。跨项重扫时，请选择最终归属。";
  }

  // 打开历史轮次时复制数量数组。
  if (canWrite() && hash.startsWith("edit/")) {
    page = "records";
    const key = rowPrefix + hash.slice(5);
    const raw = roundRaw(key);
    if (raw) {
      const record = JSON.parse(raw);
      editing = { key, raw, record };
      draft = { ...record, counts: names.map((_, i) => record.counts[i] || 0) };
      page = "editor";
    }
  }
  if (!username) page = "login";
  else if (!canWrite() && (page === "editor" || hash.startsWith("edit/")))
    page = "home";
  rotateLandscape(editing && page === "editor" ? hash : page);
  if (page === "login") pageTrail.length = 0;
  else trackPage(editing || scanId || page==="damage" ? hash : page);
  el("backButton").disabled = page === "home" && pageTrail.length <= 1;
  el("workspaceHeader").hidden = !username;
  el("logout").textContent = (canWrite() ? username : "访客") + " · 退出";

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
  for (const id of ["login", "home", "board", "editor", "records", "scanner","tables","catalog","damage"])
    el(id).hidden = page !== id;
  if (page === "scanner") {
    setScanMode(false);
  }
  if(page==="catalog")renderCatalog();
  if (page === "tables") openTables();
  else clearTables();
  if (page === "records") renderRecords();
  if (page === "board") renderBoard();
  if (page === "records" || page === "board" || page === "home") refreshShared();
  if (page === "editor") {
    el("entryHint").textContent = editing
      ? "可修正已保存的数量。"
      : "选择不良项，点击「填入」开始扫码。";
    el("editorTitle").textContent = editing ? "修改本轮记录" : "填入不良";
    el("submit").textContent = editing ? "保存修改" : "保存本轮记录";
    el("status").textContent = editing
      ? "修改后请保存"
      : "草稿保存在当前浏览器";
    build();
    updateClock();
  }
  if(username)syncCatalog();
  window.scrollTo(0, 0);
}

// 识别四个填写人，其余名称作为只读访客。
function signIn(name) {
  username = accounts.includes(name) ? name : "访客";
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
el("logout").onclick = () => {
  loginAttempt++; sessionStorage.removeItem(tokenKey);
  sessionStorage.removeItem(sessionKey);
  username = "";
  entryDraft = fresh();
  el("loginForm").reset();
  el("recordNotice").textContent = "";
  history.replaceState(null, "", "#home");
  route();
};
