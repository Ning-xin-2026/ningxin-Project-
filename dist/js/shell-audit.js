"use strict";

let shellAuditRequest, shellAuditData;
const auditGroups = {
  film: {label:"蓝膜", button:el("auditFilm"), scans:new Map(), rounds:[], finished:false, input:""},
  shell: {label:"壳体", button:el("auditShell"), scans:new Map(), rounds:[], finished:false, input:""},
};
let auditGroup = "film";
let shellScans = auditGroups.film.scans;
const shellInput = el("shellScanInput");
let auditManual = false;
// 每轮只计首次出现的实物码，切轮保留总清单，供跨轮比对。
function updateAuditCount() {
  const {label, rounds, finished} = auditGroups[auditGroup];
  const count = shellScans.size - rounds.reduce((a,b)=>a+b,0);
  el("auditCountLabel").textContent = label + " · 第" + (rounds.length+1) + "轮新增";
  el("auditCount").textContent = String(count);
  el("auditRounds").textContent = [...rounds,count].map((n,i)=>`第${i+1}轮  ${n} 件`).join("　") +
    "\n" + label + "累计 " + shellScans.size + " 件" + (finished ? " · 已全扫" : "");
  el("nextAuditRound").disabled = !count || finished;
  el("finishAudit").textContent = finished ? "继续复扫" : "全扫完成";
  return count;
}

el("nextAuditRound").onclick = () => {
  const count = updateAuditCount();
  if (!count || auditGroups[auditGroup].finished) return;
  auditGroups[auditGroup].rounds.push(count);
  updateAuditCount();
  el("scanMessage").textContent = "已切换到下一轮。";
  if (!cameraOnMobile && !auditManual) el("auditGun").focus({preventScroll:true});
};
el("finishAudit").onclick = () => {
  const group = auditGroups[auditGroup];
  group.finished = !group.finished;
  if (group.finished) stopCamera();
  else setAuditMode(auditManual);
  updateAuditCount();
  if (shellAuditData) renderShellAudit();
};

function setAuditMode(manual) {
  auditManual = manual;
  el("auditAuto").setAttribute("aria-pressed",String(!manual));
  el("auditManual").setAttribute("aria-pressed",String(manual));
  el("auditGunForm").hidden = manual;
  el("shellScanForm").hidden = !manual;
  cameraWindow.hidden = el("auditLens").hidden = manual || !cameraOnMobile;
  if (!manual && auditGroups[auditGroup].finished) return;
  if (manual) {
    stopCamera();
    shellInput.focus({preventScroll:true});
  } else if (cameraOnMobile) {
    if (!stream && !el("camera").disabled) void startCamera();
  } else el("auditGun").focus({preventScroll:true});
}
el("auditAuto").onclick = () => setAuditMode(false);
el("auditManual").onclick = () => setAuditMode(true);
el("auditGunForm").onsubmit = event => {
  event.preventDefault();
  const gun = el("auditGun");
  addShellScans(gun.value);
  gun.value = "";
  gun.focus({preventScroll:true});
};

function selectAuditGroup(key) {
  if (key !== auditGroup) {
    el("auditGun").value = "";
    auditGroups[auditGroup].input = shellInput.value;
    auditGroup = key;
    shellScans = auditGroups[key].scans;
    shellInput.value = auditGroups[key].input;
    el("scanMessage").textContent = "";
  }
  for (const [id, group] of Object.entries(auditGroups)) {
    group.button.setAttribute("aria-pressed", String(key === id));
  }
  updateAuditCount();
  el("clearShellScans").textContent = "清空" + auditGroups[key].label + "复扫";
  if (shellAuditData) renderShellAudit();
}
for (const [id, group] of Object.entries(auditGroups)) {
  group.button.onclick = () => {
    selectAuditGroup(id);
    if (auditGroups[id].finished) stopCamera();
    else if (cameraOnMobile && !auditManual) setAuditMode(false);
    if (!cameraOnMobile && !auditManual) el("auditGun").focus({preventScroll:true});
  };
}
selectAuditGroup("film");

// 复扫记录仅供比对，整轮记录不会因此增加件数。
function addShellScans(raw) {
  if (auditGroups[auditGroup].finished) {
    el("scanMessage").textContent = "本次已结束，请先点继续复扫。";
    return;
  }
  const codes = splitManualCodes(raw);
  const feedback = el("scanMessage");
  if (!codes.length) return;
  if (codes.some(code => !isProductCode(code))) {
    feedback.textContent = "有格式不符的条码，请核对后重试。";
    void acknowledgeScan(false, false, true);
    return;
  }
  let duplicate = false;
  for (const rawCode of codes) {
    const code = rawCode.toUpperCase();
    const hits = shellScans.get(code) || 0;
    if (hits) duplicate = true;
    shellScans.set(code, hits + 1);
  }
  if (auditManual) shellInput.value = "";
  updateAuditCount();
  feedback.textContent = duplicate ? "本次复扫有重复码，已标记次数。" : "已加入复扫清单。";
  void acknowledgeScan(false, duplicate);
  if (shellAuditData) renderShellAudit();
}

function clearShellAudit() {
  shellAuditRequest?.abort();
  el("auditGun").value = "";
  shellAuditData = null;
  el("shellAuditResults").replaceChildren();
  if (username !== "宁欣") {
    for (const group of Object.values(auditGroups)) {
      group.scans.clear();
      group.rounds.length = 0;
      group.finished = false;
      group.input = "";
    }
    shellInput.value = "";
    el("shellAuditScope").value = "current";
    selectAuditGroup("film");
  }
}

function auditLocation(row) {
  return row.item + " · " + clockFormat.format(row.time) + " · " + row.person +
    (row.archived ? " · 已归档" : " · 本期");
}

function renderShellAudit() {
  const {groups, duplicates, missing} = shellAuditData;
  const label = auditGroups[auditGroup].label;
  const shellCodes = groups[auditGroup];
  const includeArchive = el("shellAuditScope").value === "all";
  const inScope = row => includeArchive || !row.archived;
  const stored = new Map();
  for (const {code, locations} of shellCodes) {
    const visible = locations.filter(inScope);
    if (visible.length) stored.set(code, visible);
  }
  const duplicateCodes = new Map(duplicates.filter(({locations}) =>
    locations.filter(inScope).length > 1 &&
    locations.some(location => location[auditGroup] && inScope(location)))
    .map(({code, locations}) => [code, locations.filter(inScope)]));

  const storedList = boardNode("ul"), scannedList = boardNode("ul"), missingList = boardNode("ul");
  const {finished} = auditGroups[auditGroup];
  const extra = [], missed = [];
  let rescanned = 0, noCodeCount = 0;
  for (const [code, locations] of stored) {
    const absent = !shellScans.has(code);
    if (absent) extra.push(code);
    const tags = [absent ? (finished ? "多余条码" : "待复扫") : "已对上"];
    if (duplicateCodes.has(code)) tags.push("系统重复");
    const row = boardNode("li");
    row.append(boardNode("strong", code + " · " + tags.join("、")));
    const details = boardNode("ul");
    const matches = duplicateCodes.get(code) || locations;
    for (const location of matches) details.append(boardNode("li", auditLocation(location)));
    row.append(details);
    storedList.append(row);
  }
  for (const [code, hits] of shellScans) {
    if (hits > 1) rescanned++;
    if (!stored.has(code)) missed.push(code);
    scannedList.append(boardNode("li", code + " · " + (stored.has(code) ? "已对上" : "系统" + label + "未登记") +
      (hits > 1 ? " · 重复扫 " + hits + " 次" : "")));
  }
  for (const row of missing.filter(row => row[auditGroup] && inScope(row))) {
    noCodeCount += row.gap;
    missingList.append(boardNode("li", auditLocation(row) + " · 缺 " + row.gap + " 个条码"));
  }
  const metric = (name,value) => {
    const line = boardNode("div", null, "auditMetric");
    line.append(boardNode("span",name),boardNode("strong",value));
    return line;
  };
  el("shellAuditStatus").replaceChildren(
    metric("系统条码数量",stored.size+" 码"),
    metric("实物数量",shellScans.size+" 件"),
    metric("已核对数量",(shellScans.size-missed.length)+" 件"),
    metric("漏扫条码",missed.length+" 码"),
    metric("多余条码",finished ? extra.length+" 码" : extra.length+" 码待复扫"),
    metric("剩余差异",(missed.length+extra.length)+" 码"+(finished ? "" : "（暂计）")),
    boardNode("p",label+" · 系统重复 "+duplicateCodes.size+" 码 · 现场重复 "+rescanned+" 码 · 计数缺码 "+noCodeCount+" 件")
  );
  const listDiff = (title,codes) => {
    if (!codes.length) return [];
    const list = boardNode("ul");
    for (const code of codes) list.append(boardNode("li",code));
    return [boardNode("h2",title),list];
  };
  el("shellAuditResults").replaceChildren(
    ...listDiff("漏扫条码 · 实物有，系统无",missed),
    ...(finished ? listDiff("多余条码 · 系统有，实物未扫到",extra) : []),
    boardNode("h2", "系统里的" + label + "条码"), stored.size ? storedList : boardNode("p", "所选范围暂无" + label + "条码"),
    boardNode("h2", "这次扫到的" + label + "条码"), shellScans.size ? scannedList : boardNode("p", "等待读取条码"),
    boardNode("h2", "已计数但缺条码"), noCodeCount ? missingList : boardNode("p", "未发现计数缺码"),
  );
}

async function openShellAudit(resetMode = true) {
  if (resetMode) setAuditMode(false);
  shellAuditRequest?.abort();
  const request = shellAuditRequest = new AbortController();
  const status = el("shellAuditStatus");
  shellAuditData = null;
  el("shellAuditResults").replaceChildren();
  status.textContent = "正在核查…";
  if (!cameraOnMobile && !auditManual) el("auditGun").focus({preventScroll:true});
  try {
    const response = await fetch("/api/barcode-audit", {
      cache:"no-store",
      signal:request.signal,
      headers:{Authorization:"Bearer " + sessionStorage.getItem(tokenKey)},
    });
    if (!response.ok) throw new Error("核查请求失败");
    const data = await response.json();
    if (request.signal.aborted) return;
    shellAuditData = data;
    renderShellAudit();
  } catch {
    if (!request.signal.aborted) status.textContent = "核查失败，请确认已登录宁欣账号后重试。";
  }
}

el("reloadShellAudit").onclick = () => openShellAudit(false);
el("shellAuditScope").onchange = () => { if (shellAuditData) renderShellAudit(); };
el("clearShellScans").onclick = () => {
  const group = auditGroups[auditGroup];
  if (shellScans.size && !window.confirm("清空"+group.label+"所有轮次的复扫记录？")) return;
  group.rounds.length = 0;
  group.finished = false;
  shellScans.clear();
  updateAuditCount();
  shellInput.value = "";
  el("scanMessage").textContent = "本次复扫清单已清空。";
  setAuditMode(auditManual);
  if (shellAuditData) renderShellAudit();
  if (auditManual) shellInput.focus({preventScroll:true});
};
el("shellScanForm").onsubmit = event => {
  event.preventDefault();
  addShellScans(shellInput.value);
  shellInput.focus({preventScroll:true});
};
shellInput.onkeydown = event => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  el("shellScanForm").requestSubmit();
};
