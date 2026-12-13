"use strict";

let shellAuditRequest, shellAuditData, shellCamera, shellCameraRun = 0;
const auditGroups = {
  film: {label:"蓝膜", button:el("auditFilm"), scans:new Map(), input:""},
  shell: {label:"壳体", button:el("auditShell"), scans:new Map(), input:""},
};
let auditGroup = "film";
let shellScans = auditGroups.film.scans;
const shellInput = el("shellScanInput");
const shellVideo = el("shellScanVideo");
const shellCameraButton = el("shellScanCamera");
shellCameraButton.hidden = !cameraOnMobile;

function selectAuditGroup(key) {
  if (key !== auditGroup) {
    stopShellCamera();
    auditGroups[auditGroup].input = shellInput.value;
    auditGroup = key;
    shellScans = auditGroups[key].scans;
    shellInput.value = auditGroups[key].input;
    el("shellScanFeedback").textContent = "";
  }
  for (const [id, group] of Object.entries(auditGroups)) {
    group.button.setAttribute("aria-pressed", String(key === id));
  }
  el("clearShellScans").textContent = "清空" + auditGroups[key].label + "复扫";
  if (shellAuditData) renderShellAudit();
}
for (const [id, group] of Object.entries(auditGroups)) {
  group.button.onclick = () => {
    selectAuditGroup(id);
    if (!cameraOnMobile) shellInput.focus({preventScroll:true});
  };
}
selectAuditGroup("film");

// 复扫记录仅供比对，整轮记录不会因此增加件数。
function addShellScans(raw) {
  const codes = splitManualCodes(raw);
  const feedback = el("shellScanFeedback");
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
  shellInput.value = "";
  feedback.textContent = duplicate ? "本次复扫有重复码，已标记次数。" : "已加入复扫清单。";
  void acknowledgeScan(false, duplicate);
  if (shellAuditData) renderShellAudit();
}

function stopShellCamera() {
  shellCameraRun++;
  shellCamera?.getTracks().forEach(track => track.stop());
  shellCamera = null;
  shellVideo.srcObject = null;
  shellVideo.hidden = true;
  shellCameraButton.textContent = "打开手机相机";
}

shellCameraButton.onclick = async () => {
  if (shellCamera) {
    stopShellCamera();
    return;
  }
  const run = ++shellCameraRun;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
    if (run !== shellCameraRun) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    shellCamera = stream;
    shellVideo.srcObject = stream;
    shellVideo.hidden = false;
    shellCameraButton.textContent = "关闭手机相机";
    await shellVideo.play();
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", {willReadFrequently:true});
    let lastFrame = 0, lastSeen = 0, previous = "";
    function scanFrame(now) {
      if (run !== shellCameraRun) return;
      if (now - lastFrame >= 140 && shellVideo.videoWidth && shellVideo.readyState >= 2) {
        lastFrame = now;
        canvas.width = Math.min(720, shellVideo.videoWidth);
        canvas.height = Math.round(canvas.width * shellVideo.videoHeight / shellVideo.videoWidth);
        context.drawImage(shellVideo, 0, 0, canvas.width, canvas.height);
        const code = decodeProduct(context.getImageData(0, 0, canvas.width, canvas.height));
        if (code) {
          if (code !== previous || now - lastSeen > 650) addShellScans(code);
          previous = code;
          lastSeen = now;
        }
      }
      requestAnimationFrame(scanFrame);
    }
    requestAnimationFrame(scanFrame);
  } catch {
    if (run !== shellCameraRun) return;
    stopShellCamera();
    el("shellScanFeedback").textContent = "相机未能开启，可以改用扫码枪或粘贴。";
  }
};
window.addEventListener("pagehide", stopShellCamera);

function clearShellAudit() {
  shellAuditRequest?.abort();
  stopShellCamera();
  shellAuditData = null;
  el("shellAuditResults").replaceChildren();
  if (username !== "宁欣") {
    for (const group of Object.values(auditGroups)) {
      group.scans.clear();
      group.input = "";
    }
    shellInput.value = "";
    el("shellAuditScope").value = "current";
    selectAuditGroup("film");
    el("shellScanFeedback").textContent = "";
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
  let expectedMissing = 0, unregistered = 0, rescanned = 0, noCodeCount = 0;
  for (const [code, locations] of stored) {
    const absent = !shellScans.has(code);
    if (absent) expectedMissing++;
    const tags = [absent ? "本次未扫到" : "已对上"];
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
    if (!stored.has(code)) unregistered++;
    scannedList.append(boardNode("li", code + " · " + (stored.has(code) ? "已对上" : "系统" + label + "未登记") +
      (hits > 1 ? " · 重复扫 " + hits + " 次" : "")));
  }
  for (const row of missing.filter(row => row[auditGroup] && inScope(row))) {
    noCodeCount += row.gap;
    missingList.append(boardNode("li", auditLocation(row) + " · 缺 " + row.gap + " 个条码"));
  }
  el("shellAuditStatus").textContent = label + "系统 " + stored.size + " 码，已复扫 " + shellScans.size +
    " 码，本次未扫到 " + expectedMissing + " 码，系统" + label + "未登记 " + unregistered +
    " 码。系统重复 " + duplicateCodes.size + " 码，现场重复 " + rescanned + " 码，计数缺码 " + noCodeCount + " 件。";
  el("shellAuditResults").replaceChildren(
    boardNode("h2", "系统里的" + label + "条码"), stored.size ? storedList : boardNode("p", "所选范围暂无" + label + "条码"),
    boardNode("h2", "这次扫到的" + label + "条码"), shellScans.size ? scannedList : boardNode("p", "等待读取条码"),
    boardNode("h2", "已计数但缺条码"), noCodeCount ? missingList : boardNode("p", "未发现计数缺码"),
  );
}

async function openShellAudit() {
  shellAuditRequest?.abort();
  const request = shellAuditRequest = new AbortController();
  const status = el("shellAuditStatus");
  shellAuditData = null;
  el("shellAuditResults").replaceChildren();
  status.textContent = "正在核查…";
  if (!cameraOnMobile) shellInput.focus({preventScroll:true});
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

el("reloadShellAudit").onclick = openShellAudit;
el("shellAuditScope").onchange = () => { if (shellAuditData) renderShellAudit(); };
el("clearShellScans").onclick = () => {
  shellScans.clear();
  shellInput.value = "";
  el("shellScanFeedback").textContent = "本次复扫清单已清空。";
  if (shellAuditData) renderShellAudit();
  shellInput.focus({preventScroll:true});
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
