"use strict";
// 预览只读，确认才提交。丢失回执时以相同请求编号重试。
el("endDay").onclick=async()=>{
  const button=el("endDay"),notice=el("endNotice"),dialog=el("endDialog");
  if(username!=="宁欣"||button.disabled)return;
  const token=sessionStorage.getItem(tokenKey),headers={Authorization:"Bearer "+token,"Content-Type":"application/json"};
  button.disabled=true;
  try{
    notice.textContent="正在核对共享记录…";
    if(window.flushQualityReports&&!await window.flushQualityReports())throw Error("报表未保存，请核对报表后再归档。");
    const response=await fetch("/api/end-day",{headers,cache:"no-store"});
    if(!response.ok)throw Error("读取失败，请检查登录状态或网络");
    const preview=await response.json();
    if(token!==sessionStorage.getItem(tokenKey)||el("home").hidden)return;
    if(!preview.versions.length){notice.textContent="当前没有已同步的轮次可归档。";return;}
    const localOnly=Object.keys(localStorage).filter(k=>k.startsWith(rowPrefix)&&!sharedRows.has(k)).length;
    el("endSummary").textContent=preview.versions.length+" 轮 · "+preview.pieces+" 件 · "+preview.codes+" 个产品码"+(localOnly?"。本机另有待核对记录，仅归档已同步数据。":"");
    // 两次弹窗共用同一份核对结果；取消、离开主页或切换账号均终止。
    async function confirmStep(title, explanation, action){
      el("endTitle").textContent=title;
      el("endExplanation").textContent=explanation;
      el("endConfirm").textContent=action;
      dialog.returnValue="cancel";
      dialog.showModal();
      await new Promise(resolve=>dialog.addEventListener("close",resolve,{once:true}));
      return dialog.returnValue==="confirm" && !el("home").hidden && token===sessionStorage.getItem(tokenKey);
    }
    notice.textContent="";
    if(!await confirmStep("核对当日不良","请核对本期轮数、件数和产品码数量。","核对无误，继续"))return;
    if(!await confirmStep("最终确认：归档并清空？","以上日志和条码将存入数据库，并从本期列表和汇总盘清除。未提交草稿保留。","确认归档并清空"))return;
    const body=JSON.stringify({id:crypto.randomUUID(),versions:preview.versions});
    const send=()=>fetch("/api/end-day",{method:"POST",headers,body});
    const result=await send().catch(send);
    if(!result.ok)throw Error("归档未确认，请刷新并重新核对。");
    const saved=await result.json();
    await refreshShared();
    notice.textContent="已归档 "+saved.rounds+" 轮、"+saved.pieces+" 件、"+saved.codes+" 个产品码。";
  }catch(error){notice.textContent=error.message;}
  finally{button.disabled=false;}
};
