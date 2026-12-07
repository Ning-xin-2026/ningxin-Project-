"use strict";

// 摄像头会话编号用来忽略已经离开的页面发起的异步请求。
let scanId = 0,
  cameraSession = 0,
  stream = null,
  frame = 0;
const video = el("scanVideo");
let digitalZoom = 1;
let manual = false;

// 浏览器未开放镜头变焦时，对预览和解码帧作同样的中央裁切。
function resetLens() {
  digitalZoom = 1;
  video.style.transform = "";
  el("zoom").textContent = "1×";
  el("zoom").disabled = el("refocus").disabled = true;
}
el("zoom").onclick = async () => {
  const track = stream?.getVideoTracks()[0];
  if (!track) return;
  const scale = el("zoom").textContent === "1×" ? 2 : 1;
  el("zoom").disabled = true;
  const range = track.getCapabilities?.().zoom;
  let applied = false;
  if (range && range.min <= scale && range.max >= scale) {
    try {
      await track.applyConstraints({advanced:[{zoom:scale}]});
      applied = Math.abs((track.getSettings().zoom ?? 0)-scale)<0.05;
    } catch {}
  }
  if (stream?.getVideoTracks()[0] !== track) return;
  digitalZoom = applied ? 1 : scale;
  video.style.transform = "scale("+digitalZoom+")";
  el("zoom").textContent = scale+"×";
  el("zoom").disabled = false;
};

// 优先启用连续对焦；主动对焦时尝试设备公开的单次对焦能力。
async function focusLens(interactive) {
  const track = stream?.getVideoTracks()[0];
  if (!track) return;
  const modes = track.getCapabilities?.().focusMode || [];
  const mode = interactive && modes.includes("single-shot") ? "single-shot" :
    modes.includes("continuous") ? "continuous" : null;
  if (mode) {
    try {
      await track.applyConstraints({advanced:[{focusMode:mode}]});
      if (interactive && track===stream?.getVideoTracks()[0]) el("scanMessage").textContent="已请求镜头对焦";
      return;
    } catch {}
  }
  if (interactive) el("scanMessage").textContent="此浏览器由系统控制对焦，请将二维码居中并稍微调整距离。";
}
el("refocus").onclick = () => focusLens(true);
video.onclick = () => focusLens(true);

// 次数统计包含首次识别；唯一件数仍由本项的产品码归属决定。
function recordHit(code) {
  const hits=draft.scanHits ||= {};
  const key="code:"+code;
  hits[key]=(hits[key] || 1)+1;
}
// 一键复制与列表共用当前父项、细类和显示顺序，始终保留原码。
function visibleCodes(){
  const codes=draft.codes?.[scanId]||[];
  return codes.filter(code=>!damageType || typeOfDamage(draft,code)===damageType).reverse();
}
el("copyCodes").onclick=async()=>{
  const codes=visibleCodes();
  if(!codes.length)return;
  const text=codes.join("\n");
  const field=el("copyFallback"), notice=el("copyNotice");
  const rememberId=scanId, rememberType=damageType;
  try{
    await navigator.clipboard.writeText(text);
  }catch{
    if(rememberId!==scanId || rememberType!==damageType)return;
    field.value=text;field.hidden=false;field.focus();field.select();
    let copied=false;
    try{copied=document.execCommand("copy");}catch{}
    if(!copied){notice.textContent="请长按下方已选中的产品码复制";return;}
    field.hidden=true;
  }
  if(rememberId===scanId && rememberType===damageType){
    notice.textContent="已复制 "+codes.length+" 个产品码";
    if(!manual)el("gunInput").focus({preventScroll:true});
  }
};
function renderCodes() {
  const list=el("codeList");
  list.replaceChildren();
  const started=draft.scanStarted?.[scanId];
  el("codeCreated").textContent=started ? "创建时间 "+clockFormat.format(started) : "";
  const codes=draft.codes?.[scanId] || [];
  const visible=visibleCodes();
  el("copyCodes").disabled=!visible.length;
  el("copyNotice").textContent="";
  el("copyFallback").hidden=true;
  for(const code of visible){
    const row=boardNode("div",null,"codeRow");
    const copy=boardNode("button","复制");
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(code);el("scanMessage").textContent="已复制产品码";}catch{el("scanMessage").textContent="请长按产品码复制";}};
    row.append(boardNode("span",scanId===14?filmCodeText(draft,code):code),boardNode("small","扫码次数 "+(draft.scanHits?.["code:"+code] || 1)),copy);
    if(scanId!==14 && subtypeNames[scanId] && typeOfDamage(draft,code))row.append(boardNode("small",subtypeNames[scanId][typeOfDamage(draft,code)-1]));
    if(canDelete()){
      const remove=boardNode("button","删除","removeRound");
      remove.onclick=async()=>{
        if(!canDelete() || !codes.includes(code) || !await confirmDelete("从本轮本项删除此码？\n"+code))return;
        if(!await authorizeWrite(true) || draft.codes?.[scanId]!==codes || !codes.includes(code))return;
        codes.splice(codes.indexOf(code),1);draft.counts[scanId-1]--;
        setDamageType(code,0);savePosition(code,"");
        if(draft.scanHits)delete draft.scanHits["code:"+code];
        persist(); renderCodes();updateScanTotal();
        showReceipt("已删除",code);
      };
      row.append(remove);
    }
    list.append(row);
  }
}
function markStarted(){
  const started=draft.scanStarted ||= {};
  started[scanId] ||= Date.now();
}

// 退出扫描页时停止解码循环并释放所有摄像头轨道。
function stopCamera() {
  resetLens();
  cameraSession++;
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  video.srcObject = null;
  video.hidden = true;
  el("camera").disabled = false;
  el("camera").textContent = "开启相机";
  el("cameraState").textContent = "相机已暂停";
}

// 跨项冲突交给填写人选择，弹窗打开前不修改数量。
const classifyDialog = el("classifyDialog");
function chooseCategory(code, owners) {
  const options = el("classifyOptions");
  options.replaceChildren();
  el("classifyCode").textContent = "产品码：" + code;
  for (const id of new Set([...owners, scanId])) {
    const label =
      (owners.includes(id) ? "保留" : "改为") + "「" + itemName(id, draft) + "」";
    const button = boardNode("button", label);
    button.onclick = () => {
      if (!classifyDialog.open || !canWrite() || !scanId) return;

      // 移除旧归属和对应件数。
      for (const old of owners) {
        if (old === id) continue;
        draft.codes[old] = draft.codes[old].filter((value) => value !== code);
        draft.counts[old - 1] = Math.max(0, draft.counts[old - 1] - 1);
      }
      if (!owners.includes(id)) {
        (draft.codes[id] ||= []).push(code);
        draft.counts[id - 1]++;
      }
      if(!owners.includes(id)){
        setDamageType(code,subtypeNames[id]?damageType:0);
        savePosition(code,id===14?selectedPosition:"");
      }
      recordHit(code); if (id===scanId) markStarted();
      persist(); renderCodes(); showReceipt("已归入"+itemName(id, draft),code); acknowledgeScan(false,true);
      updateScanTotal();
      el("scanMessage").textContent =
        "此码已归入「" +
        itemName(id, draft) +
        "」 · " +
        code +
        " · " +
        el("status").textContent;
      classifyDialog.close();
      if (manual) el("scanInput").focus(); else el("gunInput").focus();
    };
    options.append(button);
  }
  classifyDialog.showModal();
  el("classifyTitle").focus();
}

// 扫码枪和相机共用计数入口；先检查整轮归属，再处理同项重复。
function countCode(raw, {batch = false} = {}) {
  const code = raw.trim();
  if (!code || !isEnabled(scanId) || !canWrite() || classifyDialog.open || el("deleteDialog").open) return;
  const codes = (draft.codes ||= {});
  const owners = names.flatMap((_, i) =>
    codes[i + 1]?.includes(code) ? [i + 1] : [],
  );
  if (owners.some((id) => id !== scanId)) {
    chooseCategory(code, owners);
    return;
  }
  const seen = (codes[scanId] ||= []);
  if (seen.includes(code)) {
    if((damageType && typeOfDamage(draft,code)!==damageType) ||
       (scanId===14 && selectedPosition && draft.positions?.["code:"+code]!==selectedPosition)){
      chooseDamageType(code);
      return;
    }
    recordHit(code);persist();renderCodes(); showReceipt("重复码 · 件数不变",code); acknowledgeScan(false,true);
    el("scanMessage").textContent = "本项已扫过此码：" + code;
    return;
  }
  markStarted();
  (draft.codeTimes ||= {})["code:"+code] = Date.now();
  if(subtypeNames[scanId])setDamageType(code,damageType);
  if(scanId===14)savePosition(code,selectedPosition);
  seen.push(code);
  draft.counts[scanId - 1]++;
  if (batch) return;
  persist();renderCodes();showReceipt("已计入 +1",code); acknowledgeScan();
  updateScanTotal();
  el("scanMessage").textContent =
    "已计入 1 件 · " + code + " · " + el("status").textContent;
}

// 产品码在复制时可能丢掉换行。只有整段符合 24 位产品码格式才按长度拆分。
function splitManualCodes(text) {
  return text.trim().split(/[\s,，;；、]+/u).filter(Boolean).flatMap(part => {
    if (/^(?:0ZZ[A-Z0-9]{21}){2,}$/i.test(part)) {
      return part.match(/.{24}/g);
    }
    return [part];
  });
}

// 整轮已录入的原码和本次粘贴内的重复码都保留原有归属。
el("scanForm").onsubmit = (e) => {
  e.preventDefault();
  if (!isEnabled(scanId) || !canWrite() || classifyDialog.open || el("deleteDialog").open) return;
  const input = el("scanInput");
  const incoming = splitManualCodes(input.value);
  if (!incoming.length) return;
  if (incoming.some(code => code.length > 2048 || (/^0ZZ/i.test(code) && code.slice(3).toUpperCase().includes("0ZZ") && code.length !== 24))) {
    el("scanMessage").textContent = "有一段无法拆成完整的产品码，请每行放一个码后重试。";
    return;
  }
  if (incoming.length === 1) {
    countCode(incoming[0]);
  } else {
    const seen = new Set(Object.values(draft.codes || {}).flat());
    const freshCodes = [];
    for (const code of incoming) {
      if (seen.has(code)) continue;
      seen.add(code);
      freshCodes.push(code);
    }
    for (const code of freshCodes) countCode(code, {batch: true});
    if (freshCodes.length) {
      persist();
      renderCodes();
      updateScanTotal();
      showReceipt("批量录入 +" + freshCodes.length, freshCodes.at(-1));
      acknowledgeScan();
    } else {
      acknowledgeScan(false,true);
    }
    el("scanMessage").textContent = "新增 " + freshCodes.length + " 条，跳过重复 " +
      (incoming.length - freshCodes.length) + " 条。";
  }
  input.value = "";
  if (!classifyDialog.open) input.focus();
};

// 使用同一个媒体元素预热并重复播放本地双音文件；播放失败时给出可操作的状态。
const scanChime = el("scanChime");
let feedbackSequence = 0;
let audioPrimed = false;
document.addEventListener("click", async event => {
  if (audioPrimed || !event.target.closest(".scanLink")) return;
  const turn = ++feedbackSequence;
  try {
    scanChime.volume = 0;
    await scanChime.play();
    if (turn !== feedbackSequence) return;
    scanChime.pause(); scanChime.currentTime = 0;
    audioPrimed = true;
  } catch {} finally {
    if (turn === feedbackSequence) scanChime.volume = 1;
  }
}, true);

async function acknowledgeScan(test = false, duplicate = false) {
  const turn = ++feedbackSequence;
  let vibration = "当前浏览器未提供网页震动接口";
  try {
    if (typeof navigator.vibrate === "function") {
      vibration = navigator.vibrate(duplicate ? [55,65,55] : 120) ? "已发送震动请求" : "浏览器未接受震动请求";
    }
  } catch {}
  try {
    // 复用已解锁的播放器，重扫时切换到低音下降音色。
    const source = duplicate ? "audio/scan-repeat.wav" : "audio/scan-ok-chime.wav";
    if (scanChime.getAttribute("src") !== source) scanChime.src = source;
    scanChime.volume = 1;
    scanChime.currentTime = 0;
    await scanChime.play();
    if (turn !== feedbackSequence) return;
    audioPrimed = true;
    el("feedbackState").textContent = test ? "提示音已开始播放 · "+vibration : "";
  } catch {
    if (turn === feedbackSequence) el("feedbackState").textContent =
      "提示音未能播放，请点击试听按钮 · "+vibration;
  }
}
el("testFeedback").onclick = () => acknowledgeScan(true);
el("testRepeat").onclick = () => acknowledgeScan(true,true);
// 最近一次识别单独显示，避免被对焦和权限提示覆盖。
function showReceipt(label,code) {
  const receipt=el("lastReceipt");
  receipt.replaceChildren(boardNode("b",label),boardNode("span",code));
  receipt.hidden=false;
}

// 蓝膜会降低常规灰度图的黑白对比。失败时再取中心区域的蓝通道解码。
function decodeProduct(pixels) {
  const {data,width,height}=pixels;
  const primary=jsQR(data,width,height);
  if(primary)return primary.data;
  const side=Math.min(width,height), left=Math.floor((width-side)/2), top=Math.floor((height-side)/2);
  const crop=new Uint8ClampedArray(side*side*4);
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
    const value=data[((top+y)*width+left+x)*4+2],offset=(y*side+x)*4;
    crop[offset]=crop[offset+1]=crop[offset+2]=value;
    crop[offset+3]=255;
  }
  return jsQR(crop,side,side)?.data || "";
}
// 请求后置相机，用户切页后即使授权返回也要释放相机。
async function startCamera() {
  if (!scanId || !canWrite() || stream) return;
  const session = ++cameraSession;
  el("camera").disabled = true;
  el("cameraState").textContent = "正在打开后置相机…";
  try {
    const cam = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width:{ideal:1920},height:{ideal:1080} },
      audio: false,
    });
    if (session !== cameraSession) {
      cam.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = cam;
    video.srcObject = cam;
    video.hidden = false;
    await video.play();
    if (session !== cameraSession) return;
    el("camera").disabled = false;
    el("zoom").disabled = el("refocus").disabled = false;
    focusLens(false);
    el("camera").textContent = "暂停相机";
    el("cameraState").textContent = "连续扫码中";
    el("scanMessage").textContent = "将产品二维码对准镜头";
    const canvas = document.createElement("canvas"),
      ctx = canvas.getContext("2d", { willReadFrequently: true });
    let last = 0,
      previous = "", lastSeen = 0;

    // 限制识别频率；镜头停留在同一码时只提交一次。
    function decode(now) {
      if (session !== cameraSession) return;
      if (
        !classifyDialog.open && !el("deleteDialog").open &&
        now - last > 150 &&
        video.readyState >= 2 &&
        video.videoWidth && video.clientWidth && video.clientHeight
      ) {
        last = now;
        // 与 object-fit:cover 共用居中裁切范围；数字变焦只在此额外应用一次。
        const aspect=video.clientWidth/video.clientHeight;
        const w=Math.min(video.videoWidth,video.videoHeight*aspect)/digitalZoom;
        const h=w/aspect;
        canvas.width=Math.max(1,Math.round(Math.min(960,w)));
        canvas.height=Math.max(1,Math.round(canvas.width/aspect));
        ctx.drawImage(video,(video.videoWidth-w)/2,(video.videoHeight-h)/2,w,h,0,0,canvas.width,canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = decodeProduct(pixels);
        if (code && code !== previous && /^0ZZ/i.test(code)) countCode(code);
        if(code){ previous=code;lastSeen=now; } else if(now-lastSeen>650)previous="";
      }
      frame = requestAnimationFrame(decode);
    }
    frame = requestAnimationFrame(decode);
  } catch {
    if (session !== cameraSession) return;
    stopCamera();
    el("cameraState").textContent = "相机未开启";
    el("scanMessage").textContent =
      "相机未能启动，请检查相机权限，或使用扫码枪输入。";
  }
}

// 手动录入时释放镜头；两种输入共用计数、去重和归属选择逻辑。
function setScanMode(isManual){
  manual=isManual;
  el("scanForm").hidden=!manual;
  el("addUnknown").hidden=Boolean(damageType);
  el("autoTools").hidden=manual;
  el("autoMode").setAttribute("aria-pressed",String(!manual));
  el("manualMode").setAttribute("aria-pressed",String(manual));
  document.querySelector(".cameraWindow").hidden=manual;
  renderCodes();
  if(manual){stopCamera();el("scanInput").focus();}
  else {startCamera();el("gunInput").focus();}
}
// 缺少产品码的实物按父项计数，服务端在确认时记录补录人和时间。
el("addUnknown").onclick=()=>{
  if(!manual||damageType||!canWrite()||!isEnabled(scanId))return;
  draft.counts[scanId-1]++;
  persist();updateScanTotal();
  const missing=draft.counts[scanId-1]-(draft.codes?.[scanId]?.length||0);
  el("scanMessage").textContent="本项无码 "+missing+" 件，确认时登记填写人和时间";
};
el("autoMode").onclick=()=>{if(manual)setScanMode(false);};
el("manualMode").onclick=()=>{if(!manual)setScanMode(true);};
el("camera").onclick=()=>stream ? stopCamera() : startCamera();
el("gunForm").onsubmit=e=>{
  e.preventDefault();
  countCode(el("gunInput").value);
  el("gunInput").value="";
};
// 浏览器离开当前文档时也释放摄像头。
window.addEventListener("pagehide", stopCamera);
