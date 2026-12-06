"use strict";
// 14.1～14.4 是条码附加信息，始终沿用第 14 项的计数与去重。
let classificationParent=14;
let damageType=0;
let selectedPosition="";
function selectPosition(value){
  selectedPosition=value;
  for(const button of el("positionTools").querySelectorAll("button"))
    button.setAttribute("aria-pressed",String(button.textContent===value));
}
el("positionTools").onclick=event=>{
  const value=event.target.textContent;
  if(scanId===14 && filmPositions.includes(value)){
    selectPosition(selectedPosition===value?"":value);
    if(!manual)el("gunInput").focus();
  }
};
function savePosition(code,value){
  if(value)(draft.positions ||= {})["code:"+code]=value;
  else if(draft.positions)delete draft.positions["code:"+code];
}
const damageTitle=(type,id=scanId)=>id+"."+type+" "+names[id-1]+"（"+subtypeNames[id][type-1]+"）";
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
      if(parts.length && remaining)parts.push("未记位置 "+remaining);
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
  el("scanCountLabel").textContent=damageType?"本轮"+subtypeNames[scanId][damageType-1]+"已扫码":"本轮本项已扫码";
  el("scanCount").textContent=damageType?(draft.codes?.[scanId]||[]).filter(code=>typeOfDamage(draft,code)===damageType).length:draft.counts[scanId-1];
}
// 用户只在进入第 14 项时选择一次，之后沿用原有连续扫码页面。
el("damagePrompt").addEventListener("close",()=>{
  if(!canWrite()||!isEnabled(classificationParent)||location.hash!=="#editor")return;
  const choice=el("damagePrompt").returnValue;
  if(choice==="yes")location.hash="damage/"+classificationParent;
  if(choice==="no")location.hash="scan/"+classificationParent;
});
function showSubtypeChoices(id){
  el("damageHeading").textContent=names[id-1]+"分类";
  el("damageChoices").replaceChildren(...subtypeNames[id].map((_,i)=>{
    const link=boardNode("a",damageTitle(i+1,id),"scanLink");
    link.href="#scan/"+id+"/"+(i+1);
    return link;
  }));
}
// 同一码在不同细类下重扫时，确认归属后只改标签，不增加父项件数。
function chooseDamageType(code){
  const old=typeOfDamage(draft,code),target=damageType||old;
  const previous=draft.positions?.["code:"+code]||"";
  const next=scanId===14?(selectedPosition||previous):"";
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
