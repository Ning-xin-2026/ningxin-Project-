"use strict";
// 14.1～14.4 是条码附加信息，始终沿用第 14 项的计数与去重。
let classificationParent=14;
let damageType=0;
let severityBase=0;
const severityTools=el("severityTools");
const severityButtons=[...severityTools.querySelectorAll("button")];
function severityGroup(id,type){
  if(id===6)return {base:1,name:"轻中重"};
  if(id===28 && type>=7 && type<=9)return {base:7,name:"开裂"};
  if(id===28 && (type===2 || (type>=4 && type<=6)))return {base:4,name:"点状"};
  if((id===35 || id===36) && type)return pitShapes.find(shape=>shape.types.includes(type)) || null;
  return null;
}
function resetSeverity(group){
  severityBase=group?.base||0;
  if(severityBase)damageType=0;
  severityTools.hidden=!severityBase;
  for(const button of severityButtons)button.setAttribute("aria-pressed","false");
}
severityTools.addEventListener("pointerdown",event=>{
  if(event.target.closest("button"))event.preventDefault();
});
severityButtons.forEach((button,index)=>{
  button.onclick=()=>{
    if(!severityBase)return;
    damageType=severityBase+index;
    for(const option of severityButtons)option.setAttribute("aria-pressed",String(option===button));
    el("addUnknown").hidden=true;
    el("scanMessage").textContent="当前程度："+button.textContent;
    updateScanTotal();renderCodes();
  };
});
function needsPointKind(){
  return !scanLookup && scanId===14 && damageType===1 && !pointKinds.includes(selectedPosition);
}
function requireSeverity(){
  if(needsPointKind()){
    el("scanMessage").textContent="请先选择单点、密集或线状，再录入条码。";
    return false;
  }
  if(!severityBase || damageType || scanLookup)return true;
  el("scanMessage").textContent="请先选择轻、中或重，再录入条码。";
  return false;
}
let selectedPosition="";
function selectPosition(value){
  selectedPosition=value;
  for(const button of el("positionTools").querySelectorAll("button"))
    button.setAttribute("aria-pressed",String(button.textContent===value));
}
const positionTools = el("positionTools");
function setupPositionTools(){
  const point=damageType===1;
  const label=point?"点状分类（必选）":"记录位置";
  positionTools.dataset.point=String(point);
  positionTools.setAttribute("aria-label",label);
  positionTools.replaceChildren(boardNode("span",label),...(point?pointKinds:legacyPositions).map(name=>{
    const button=boardNode("button",name);
    button.type="button";
    button.setAttribute("aria-pressed","false");
    return button;
  }));
}
positionTools.addEventListener("pointerdown", event => {
  if (event.target.closest("button")) event.preventDefault();
});
positionTools.onclick = event => {
  const button = event.target.closest("button");
  const value = button?.textContent.trim();
  if (scanId === 14 && (damageType===1?pointKinds:legacyPositions).includes(value)) {
    selectPosition(damageType!==1 && selectedPosition === value ? "" : value);
    if(damageType===1)el("scanMessage").textContent="当前分类："+value+"，可连续录入同类条码。";
  }
};
function savePosition(code,value){
  if(value)(draft.positions ||= {})["code:"+code]=value;
  else if(draft.positions)delete draft.positions["code:"+code];
}
const damageTitle=(type,id=scanId)=>{
  const title=shellSubtypeTitles[id]?.[type-1] ?? names[id-1]+"（"+subtypeNames[id][type-1]+"）";
  return id+"."+type+" "+title;
};
const typeOfDamage=(round,code)=>round.damageTypes?.["code:"+code]||0;
function setDamageType(code,type){
  if(type)(draft.damageTypes ||= {})["code:"+code]=type;
  else if(draft.damageTypes)delete draft.damageTypes["code:"+code];
}
function damageDetail(round,id){
  const damageNames=subtypeNames[id];
  const tally=Array(damageNames.length+1).fill(0);
  for(const code of round.codes?.[id]||[])tally[typeOfDamage(round,code)]++;
  if(id===14 && (round.codes?.[14]||[]).some(code=>round.positions?.["code:"+code])){
    const detail=[];
    for(let type=0;type<tally.length;type++){
      const codes=(round.codes?.[14]||[]).filter(code=>typeOfDamage(round,code)===type);
      const count=type?tally[type]:round.counts[13]-tally.slice(1).reduce((a,b)=>a+b,0);
      if(!count)continue;
      const parts=[];
      let remaining=count;
      for(const pos of filmPositions){
        const n=codes.filter(code=>round.positions?.["code:"+code]===pos).length;
        if(n)parts.push(pos+" "+n);
        remaining-=n;
      }
      if(parts.length && remaining)parts.push((type===1?"未分类 ":"未记位置 ")+remaining);
      detail.push((damageNames[type-1]||"未分类")+" "+count+" 件"+(parts.length?"（"+parts.join("、")+"）":""));
    }
    return detail.join(" · ");
  }
  if(!tally.slice(1).some(Boolean))return "";
  const details=damageNames.flatMap((name,i)=>tally[i+1]?[name+" "+tally[i+1]+" 件"]:[]);
  const plain=round.counts[id-1]-tally.slice(1).reduce((a,b)=>a+b,0);
  if(plain>0)details.push("未分类 "+plain+" 件");
  return details.join(" · ");
}
function updateScanTotal(){
  const codes = draft.codes?.[scanId] || [];
  const missing = Math.max(0, (draft.counts[scanId - 1] || 0) - codes.length);
  el("scanCountLabel").textContent = damageType
    ? "本轮" + subtypeNames[scanId][damageType - 1] + "已扫码"
    : "本轮本项已扫码" + (missing ? "（另有无码 " + missing + " 件）" : "");
  el("scanCount").textContent = damageType
    ? codes.filter(code => typeOfDamage(draft, code) === damageType).length
    : codes.length;
}
// 用户只在进入第 14 项时选择一次，之后沿用原有连续扫码页面。
el("damagePrompt").addEventListener("close",()=>{
  if(!canWrite()||!isEnabled(classificationParent)||el("editor").hidden)return;
  const choice=el("damagePrompt").returnValue;
  if(choice==="yes")location.hash=scanPath("damage/"+classificationParent);
  if(choice==="no")location.hash=scanPath("scan/"+classificationParent);
});
function showSubtypeChoices(id){
  el("damageHeading").textContent=names[id-1]+"分类";
  const choices=id===28?[2,7,1]:(id===35||id===36)?pitShapes.filter(shape=>!shape.legacy).map(shape=>shape.base):subtypeNames[id].map((_,i)=>i+1);
  el("damageChoices").replaceChildren(...choices.map(type=>{
    const title=id===28?(severityGroup(id,type)?.name||"普通"):(id===35||id===36)?severityGroup(id,type).name:damageTitle(type,id);
    const link=boardNode("a",title,"scanLink");
    link.href=scanPath("scan/"+id+"/"+type);
    return link;
  }));
}
// 同一码在不同细类下重扫时，确认归属后只改标签，不增加父项件数。
function chooseDamageType(code){
  const old=typeOfDamage(draft,code),target=damageType||old;
  const previous=draft.positions?.["code:"+code]||"";
  const next=scanId===14?(selectedPosition||(old===target?previous:"")):"";
  const options=el("classifyOptions");
  options.replaceChildren();
  el("classifyCode").textContent="产品码："+code;
  for(const [keep,type,pos] of [[true,old,previous],[false,target,next]]){
    const title=type?damageTitle(type):scanId+". "+names[scanId-1]+"（未分类）";
    const button=boardNode("button",(keep?"保留":"改为")+"「"+title+(pos?" · "+pos:"")+"」");
    button.onclick=()=>{
      if(!canWrite()||!subtypeNames[scanId]||!isEnabled(scanId)||!classifyDialog.open)return;
      setDamageType(code,type);
      if(scanId===14)savePosition(code,pos);
      recordHit(code);persist();renderCodes();updateScanTotal();
      showReceipt("重复码 · 件数不变",code);acknowledgeScan(false,true);
      classifyDialog.close();
      (manual?el("scanInput"):el("gunInput")).focus();
    };
    options.append(button);
  }
  classifyDialog.showModal();
  el("classifyTitle").focus();
}
