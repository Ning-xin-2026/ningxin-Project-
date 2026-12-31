"use strict";

// 页面内确认框适用于嵌入式浏览器；返回或取消均保留原记录。
function confirmDelete(description) {
  const dialog = el("deleteDialog");
  if (dialog.open) return Promise.resolve(false);
  el("deleteInfo").textContent = description;
  dialog.returnValue = "cancel";
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener("close",
    () => resolve(dialog.returnValue === "delete"), {once:true}));
}

// 仅宁欣可删除；确认后比较原始记录，避免误删已更新的数据。
async function removeRound(key, raw, description) {
  if (!canDelete() || !key.startsWith(rowPrefix)) return;
  if (
    !await confirmDelete(
      "删除这条轮次记录？\n" +
        description +
        "\n删除后将从数据汇总盘扣除本轮数量。",
    )
  )
    return;
  if (!await authorizeWrite(true)) return;
  const notice = el("recordNotice");
  try {
    if (roundRaw(key) === raw) {
      const row=JSON.parse(raw);
      if(row.revision)await writeShared(key.slice(rowPrefix.length),null,row.revision,crypto.randomUUID());
      localStorage.removeItem(key);
      notice.textContent = "已删除本轮记录。";
    } else {
      notice.textContent = "记录已变动，请重新核对。";
    }
    renderRecords();
  } catch {
    notice.textContent = "删除失败，请重新打开记录后重试。";
  }
}

// 横向手势控制删除按钮，垂直方向保留列表滚动。
function enableDeleteSwipe(row, front) {
  let open = false;
  let startX = 0;
  let startY = 0;
  let dragging = false;
  let horizontal = false;
  let moved = false;
  const reveal = 94;

  // 移动前景卡片，露出左侧玻璃按钮。
  function position(value, animate = false) {
    front.style.transition = animate
      ? "transform .28s cubic-bezier(.2,.75,.25,1)"
      : "none";
    front.style.transform = `translate3d(${value}px,0,0)`;
    row.classList.toggle("deleteOpen", value > reveal / 2);
  }

  // 松手后吸附到完全打开或关闭的位置。
  function finish(nextOpen) {
    open = nextOpen;
    position(open ? reveal : 0, true);
  }
  front.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || event.target.closest("a,button,input,select"))
      return;
    startX = event.clientX;
    startY = event.clientY;
    dragging = true;
    horizontal = false;
    moved = false;

  });
  front.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!horizontal && Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
    if (!horizontal && Math.abs(dy) >= Math.abs(dx)) {
      dragging = false;
      return;
    }
    if (!horizontal) front.setPointerCapture(event.pointerId);
    horizontal = true;
    moved = true;
    const base = open ? reveal : 0;
    position(Math.max(0, Math.min(reveal, base + dx)));
  });
  const end = (event) => {
    if (!dragging) return;
    dragging = false;
    if (front.hasPointerCapture(event.pointerId))
      front.releasePointerCapture(event.pointerId);
    if (!horizontal) return;
    const dx = event.clientX - startX;
    finish(open ? dx > -36 : dx > 42);
  };
  front.addEventListener("pointerup", end);
  front.addEventListener("pointercancel", () => {
    if (dragging) finish(open);
    dragging = false;
  });
  front.addEventListener(
    "click",
    (event) => {
      if (!moved) return;
      event.preventDefault();
      event.stopPropagation();
      moved = false;
    },
    true,
  );
}

// 按时间列出本机轮次，并依据当前身份生成操作入口。
function renderRecords() {
  el("openHistory").hidden=!canDelete();
  const list = el("list");
  list.replaceChildren();
  try {
    const rows = readRows();
    if (!rows.length) list.textContent = "还没有已保存的轮次。";
    for (const { key, raw, record: r } of rows) {
      const details = document.createElement("details"),
        title = document.createElement("summary"),
        info = document.createElement("p");
      details.className = "record";
      title.textContent =
        (r.period || clockFormat.format(r.time)) +
        " · " +
        r.person +
        " · " +
        sum(r.counts) +
        " 件";
      title.textContent+=" · "+roundOrigin(r)+" · "+roundLineLabel(r);
      info.textContent =
        clockFormat.format(r.time) +
        "\n" +
        (groups
          .flatMap((group) => {
            const items = group.ids
              .filter((id) => r.counts[id - 1])
              .map(
                (id) =>
                  id + ". " + itemName(id, r) + "　" + r.counts[id - 1] + " 件"+(subtypeNames[id] && damageDetail(r,id)?"（"+damageDetail(r,id)+"）":""),
              );
            return items.length ? [group.title, ...items] : [];
          })
          .join("\n") || "本轮各项均为 0");
      const over=roundOverkill(r);
      info.textContent+="\n蓝膜过杀："+(over.film==null?"未填":over.film+" 件")+" · 壳体过杀："+(over.shell==null?"未填":over.shell+" 件");
      if(r.pointOverkill!=null)info.textContent+="\n点状放行数量："+r.pointOverkill+" 件";
      if(r.note)info.textContent+="\n备注："+r.note;
      const edit = document.createElement("a");
      edit.href = "#edit/" + key.slice(rowPrefix.length);
      edit.textContent = "修改此轮";
      details.append(title, info);
      if (canWrite()) details.append(edit);
      if (canDelete()) {
        const row = boardNode("div", null, "swipeRecord");
        const front = boardNode("div", null, "swipeFront");
        const remove = boardNode("button", "删除", "swipeDelete");
        remove.type = "button";
        remove.setAttribute(
          "aria-label",
          "删除 " + clockFormat.format(r.time) + " 的记录",
        );
        remove.onclick = () =>
          removeRound(
            key,
            raw,
            clockFormat.format(r.time) +
              " · " +
              r.person +
              " · " +
              sum(r.counts) +
              " 件",
          );
        // 支持轻点展开后的删除，作为手势操作的等价入口。
        const inlineDelete = boardNode("button","删除此轮","removeRound");
        inlineDelete.onclick = remove.onclick;
        if(r.revision){
          const history=boardNode("button","查看历史版本","historyLink");
          history.type="button";
          history.onclick=()=>openRoundHistory(r.id);
          details.append(history);
        }
        details.append(inlineDelete);
        front.append(details);
        row.append(remove, front);
        enableDeleteSwipe(row, front);
        list.append(row);
      } else {
        list.append(details);
      }
    }
  } catch {
    list.textContent = "无法读取本机记录。";
  }
}

// 保存前按固定编号展示非零项目，重名项也能逐一核对。
function roundLineLabel(r){
  return r.blackBoxLine===true?"黑色不良品箱所属线体":r.blackBoxLine===false?"正常线体":"线体未分类";
}
function reviewRound(round) {
  const dialog = el("saveDialog");
  el("saveTotal").textContent = round.person + " · 合计 " + sum(round.counts) + " 件";
  const areas=["repackArea","warehouseArea"].map(el);
  for(const input of areas){
    input.checked=input.value===roundOrigin(round);
    input.onchange=()=>{round.originArea=input.value;persist();};
  }
  el("roundNote").value=round.note||"";
  el("roundNote").oninput=()=>{round.note=el("roundNote").value;persist();};
  // 两项都由本轮录入者填写。仅修改旧轮次时预填能从旧备注确定的那项。
  const legacy=editing?roundOverkill(editing.record):{};
  for(const [key,source] of [["filmOverkill","film"],["shellOverkill","shell"]]){
    const input=el(key);
    input.value=Object.hasOwn(round,key)?round[key]??"":legacy[source]??"";
    input.oninput=()=>{
      input.setCustomValidity("");
      round[key]=/^[0-9]{1,9}$/.test(input.value)?Number(input.value):null;
      persist();
    };
    input.oninvalid=()=>input.setCustomValidity("请填写 0 到 999999999 的整数，没有请填 0。");
    input.setCustomValidity("");
  }
  // 沿用存储键以兼容旧草稿和归档。放行只记件数，与蓝膜过杀独立。
  const point=el("pointOverkill");
  point.value=round.pointOverkill??"";
  point.setCustomValidity("");
  point.oninvalid=()=>point.setCustomValidity("放行数请填写 0 到 999999999 的整数，或留空。");
  point.oninput=()=>{
    point.setCustomValidity("");
    round.pointOverkill=/^[0-9]{1,9}$/.test(point.value)?Number(point.value):null;
    persist();
  };
  el("roundConfirm").onsubmit=event=>{
    if(event.submitter?.value==="save"){
      round.pointOverkill=point.value===""?null:Number(point.value);
      round.originArea=areas.find(input=>input.checked).value;
      for(const key of ["filmOverkill","shellOverkill"])round[key]=Number(el(key).value);
      persist();
    }
  };
  const body = el("saveGroups");
  body.replaceChildren();
  // 老草稿可直接补分类，避免删码重录。
  for(const code of round.codes?.[14]||[]){
    const key="code:"+code;
    if(round.damageTypes?.[key]!==1||round.positions?.[key])continue;
    const label=boardNode("label","14.1 点状 · "+code);
    const select=document.createElement("select");
    select.required=true;
    select.setAttribute("form","roundConfirm");
    select.add(new Option("请选择分类（必填）",""));
    for(const kind of pointKinds)select.add(new Option(kind,kind));
    select.onchange=()=>{
      if(select.value)(round.positions ||= {})[key]=select.value;
      else if(round.positions)delete round.positions[key];
      persist();
    };
    label.append(select);body.append(label);
  }
  for (const group of groups) {
    const ids = group.ids.filter(id => round.counts[id - 1] > 0);
    if (!ids.length) continue;
    const section = boardNode("section");
    section.append(boardNode("h3", group.title));
    for (const id of ids) {
      const row = boardNode("div", null, "reviewRow");
      row.append(boardNode("span", id + ". " + itemName(id, round)),
        boardNode("strong", round.counts[id - 1] + " 件"));
      section.append(row);
      const missing=round.counts[id-1]-(round.codes?.[id]?.length||0);
      if(missing>0)section.append(boardNode("small","其中未知 "+missing+" 件"));
      if(subtypeNames[id] && damageDetail(round,id))section.append(boardNode("small",damageDetail(round,id)));
    }
    body.append(section);
  }
  if (!body.childElementCount) body.textContent = "本轮各项均为 0";
  dialog.returnValue = "cancel";
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener("close",
    () => resolve(dialog.returnValue === "save"), {once: true}));
}

// 新建使用独立键；修改保留原始时间，并先核对旧记录。
el("submit").onclick = async () => {
  const button=el("submit");
  if(button.disabled)return;
  const original=draft;button.disabled=true;
  try {
    if (!canWrite() || !await reviewRound(original) || !await authorizeWrite() ||
        original !== draft || el("editor").hidden) return;
    const labels=Object.fromEntries([30,31,32,33].map(id=>[id,itemName(id,draft)]));
    const savedEdit=editing;
    const owner=username;
    if(savedEdit && roundRaw(savedEdit.key)!==savedEdit.raw)throw Error("记录已变动，请重新打开");
    const id=savedEdit?savedEdit.key.slice(rowPrefix.length):(draft.cloudId ||= crypto.randomUUID());
    if(!savedEdit)persist();
    await leaseRequests;
    if(original!==draft || owner!==username)return;
    const record={...draft,labels,barcodeLease:draftLease(draft)};
    const base=savedEdit?.record.revision || draft.retryRevision;
    const operation=savedEdit?crypto.randomUUID():(base||id);
    const expected=roundContents(record);
    const result=await writeShared(id,record,base,operation);
    if(original!==draft || owner!==username)return;
    if(roundContents(result)!==expected || roundContents({...draft,labels})!==expected){
      if(!savedEdit){draft.retryRevision=result.revision;persist();}
      throw Error("服务器已收到上一版。草稿已保留，请核对新增内容并再次确认保存。");
    }
    if(!savedEdit){
      try{localStorage.setItem(labelKey,JSON.stringify(labels));loadLabels();}catch{}
      draft={...fresh(),person:owner};
      entryDraft=draft;
      persist();
    }
    el("recordNotice").textContent="本轮已同步，可以下载两份 Excel。";
    allowEntryExit=true;
    pageTrail.pop();
    location.hash="records";
  }catch(error){
    el("status").textContent=error.message||"未能同步，请重试";
  }finally{button.disabled=false;}
};

// 版本列表仅加载摘要。选定后再取快照及当前版本，回档只提交版本标识。
const historyDialog=el("roundHistory");
let historyRequest=0,historyObserver;
function historyDiff(a,b){
  if(!b)return "缺少修改后记录，无法比较";
  if(b.deleted)return "整轮删除 · 原有不良 "+sum(a.counts)+" 件";
  if(a.deleted)return "恢复整轮 · 不良 "+sum(b.counts)+" 件";
  const lines=[],x=roundOverkill(a),y=roundOverkill(b);
  function change(label,v,w){
    if((v??null)!==(w??null))lines.push(label+"  "+(v??"未填")+" → "+(w??"未填"));
  }
  change("不良总数",sum(a.counts),sum(b.counts));
  change("蓝膜过杀",x.film,y.film);
  change("壳体过杀",x.shell,y.shell);
  change("点状放行",a.pointOverkill,b.pointOverkill);
  if(a.pointOverkill!=null && a.pointOverkill===b.pointOverkill && x.film!==y.film)
    lines.push("点状放行  "+a.pointOverkill+" 件（不变）");
  for(let i=0;i<Math.max(a.counts.length,b.counts.length);i++)
    change(itemName(i+1,a),a.counts[i]||0,b.counts[i]||0);
  if(a.note!==b.note)lines.push("备注有变更");
  return lines.join("\n")||"汇总数量不变，查看明细";
}
// 下一次变更前的快照是本次变更后的状态，只有最后一条才取当前值。
async function historyAfter(h,entry,request){
  if(h.action==="删除")return {deleted:true};
  const list=await request({id:entry.snapshot.id});
  const i=list.findIndex(row=>Number(row.seq)===Number(h.seq));
  if(i<0)return null;
  if(!i)return entry.current;
  const next=await request({seq:list[i-1].seq});
  return next.snapshot.id===entry.snapshot.id?next.snapshot:null;
}
el("openHistory").onclick=()=>openRoundHistory();
el("closeHistory").onclick=()=>historyDialog.close();
historyDialog.onclose=()=>{
  historyObserver?.disconnect();
  historyRequest++;
  el("historyBody").replaceChildren();
  el("historyStatus").textContent="";
};
window.addEventListener("hashchange",()=>{if(historyDialog.open)historyDialog.close()});
function describeSnapshot(r){
  if(r.deleted)return "本轮目前已删除";
  const over=roundOverkill(r);
  const lines=[clockFormat.format(r.time)+" · "+r.person+" · "+sum(r.counts)+" 件",
    "蓝膜过杀 "+(over.film??"未填")+" · 壳体过杀 "+(over.shell??"未填")];
  if(r.pointOverkill!=null)lines.push("点状放行数量 "+r.pointOverkill+" 件（不计入过杀）");
  r.counts.forEach((n,i)=>{
    if(!n)return;
    const id=i+1,codes=r.codes?.[id]||[];
    lines.push(id+". "+itemName(id,r)+"  "+n+" 件");
    if(n>codes.length)lines.push("未知 "+(n-codes.length)+" 件");
    for(const code of codes){
      const k="code:"+code;
      lines.push([code,subtypeNames[id]?.[(r.damageTypes?.[k]||0)-1],r.positions?.[k]].filter(Boolean).join(" "));
    }
  });
  lines.push(roundOrigin(r)+" · "+roundLineLabel(r));
  if(r.note)lines.push("备注："+r.note);
  return lines.join("\n");
}
async function openRoundHistory(id="",seq=0){
  if(!canDelete()||el("records").hidden)return;
  const version=++historyRequest,token=sessionStorage.getItem(tokenKey);
  const current=()=>version===historyRequest&&historyDialog.open&&canDelete()&&sessionStorage.getItem(tokenKey)===token;
  const body=el("historyBody"),status=el("historyStatus");
  function action(label,fn,style){
    const b=boardNode("button",label,style);
    b.type="button";b.onclick=()=>fn(b);body.append(b);
  }
  async function request(params,data){
    const response=await fetch("/api/round-history?"+new URLSearchParams(params),{
      method:data?"POST":"GET",cache:"no-store",body:data?JSON.stringify(data):undefined,
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"}});
    const result=await response.json().catch(()=>null);
    if(!response.ok||!result)throw Error(result?.message||"请求未确认，请刷新轮次后核对。");
    return result;
  }
  if(!historyDialog.open)historyDialog.showModal();
  historyObserver?.disconnect();historyDialog.scrollTop=0;
  body.replaceChildren();status.textContent="正在读取本期版本…";
  try{
    const result=await request(seq?{seq}:{id});
    if(!current())return;
    if(!seq){
      status.textContent=result.length?"修改前 → 修改后（件） · 点击查看回档预览":"暂无可恢复版本。首次修改或删除时自动留存。";
      const load=new Map();
      const observer=historyObserver=new IntersectionObserver(entries=>{
        for(const e of entries)if(e.isIntersecting&&current()){
          observer.unobserve(e.target);
          load.get(e.target)?.();
          load.delete(e.target);
        }
      },{root:historyDialog});
      for(const h of result){
        const card=boardNode("button",null,"versionCard");
        card.type="button";card.onclick=()=>openRoundHistory(id,h.seq);
        const diff=boardNode("span","正在核对…","versionDiff");
        const type=String(h.actor).includes("放行修正")?"放行修正":h.action;
        card.append(boardNode("strong",h.person+" · "+clockFormat.format(Number(h.time)).split(" ").pop()+" 录入"),
          boardNode("small","#"+h.seq+" · "+type+" · "+clockFormat.format(Number(h.at))),
          diff,boardNode("small","原轮次 "+clockFormat.format(Number(h.time)).split(" ")[0]+" · 不良 "+h.pieces+" 件"+(Number(h.deleted)?" · 当前已删除":"")+"　查看 ›"));
        body.append(card);
        load.set(card,async()=>{
          try{
            const entry=await request({seq:h.seq});
            if(!current())return;
            const after=await historyAfter(h,entry,request);
            if(current())diff.textContent=historyDiff(entry.snapshot,after);
          }catch{if(current())diff.textContent="暂时无法比较，点击查看详情"}
        });
        observer.observe(card);
      }
      return;
    }
    const {snapshot,current:before,base}=result;
    status.textContent="版本 #"+seq+" · "+snapshot.person+" · "+clockFormat.format(snapshot.time)+" 录入";
    action("返回版本列表",()=>openRoundHistory(id));
    body.append(boardNode("strong","回档预览 · 当前 → 恢复后（件）"),boardNode("pre",historyDiff(before,snapshot),"versionDiff"));
    for(const [title,r] of [["当前记录",before],["恢复后",snapshot]])
      body.append(boardNode("strong",title),boardNode("pre",describeSnapshot(r)));
    action("恢复此版本",async b=>{
      if(!current()||b.disabled||!confirm("确认将 "+clockFormat.format(snapshot.time)+" 的轮次恢复为 "+sum(snapshot.counts)+" 件？本期汇总将同步更新。"))return;
      b.disabled=true;
      try{
        const restored=await request({},{seq,base,confirm:true});
        if(!canDelete()||sessionStorage.getItem(tokenKey)!==token)return;
        if(current())historyDialog.close();
        refreshSequence++;
        sharedRows.set(rowPrefix+restored.id,JSON.stringify(restored));
        el("recordNotice").textContent="已恢复版本 #"+seq+"，本轮 "+sum(restored.counts)+" 件。";
        renderRecords();await refreshShared();
      }catch(e){
        if(current()){status.textContent=e.message+" 请返回列表重新核对。";historyDialog.scrollTop=0;}
      }
    },"restoreAction");
    historyDialog.scrollTop=0;
  }catch(e){if(current())status.textContent=e.message}
}
