"use strict";
function parsePrevious(s,allowed,now=Date.now()){
 const example=["❌批量问题持续跟踪❌","日期：12月14日白班 （中心库）","异常类型：绝缘膜破损（点状）","发现批量日期：11月13日白班","往期异常总数量：7480pcs","当班次异常数量：300pcs"];
 const lines=s.replace(/\r\n?/g,"\n").replace(/\n$/,"").split("\n");
 if(lines.length!==6)throw Error("需要完整的 6 行，当前 "+lines.length+" 行。每次只粘贴一条播报。");
 function get(i,re){const m=lines[i].match(re);if(!m)throw Error("第 "+(i+1)+" 行格式不符，参考「"+example[i]+"」。");return m}
 get(0,/^❌批量问题持续跟踪❌$/);
 const [,day,place]=get(1,/^日期：(\d{1,2}月\d{1,2}日(?:白班|夜班)) （(中心库|BBA)）$/);
 const name=get(2,/^异常类型：(.+)$/)[1];
 if(!allowed.has(name))throw Error("第 3 行异常类型与工作台目录不匹配，请核对名称及细分类。");
 const first=get(3,/^发现批量日期：(\d{1,2}月\d{1,2}日(?:白班|夜班))$/)[1];
 // 原文无年份。先定位最近一次播报日，再以该日为界确定发现年份。
 function resolve(v,limit,line){
   const [m,d]=v.match(/\d+/g).map(Number);
   let year=Number(limit.slice(0,4));
   if(m*100+d>Number(limit.slice(5,7))*100+Number(limit.slice(8)))year--;
   const date=new Date(Date.UTC(year,m-1,d));
   if(date.getUTCMonth()!==m-1||date.getUTCDate()!==d)throw Error("第 "+line+" 行日期无效。");
   return date.toISOString().slice(0,10);
 }
 const date=resolve(day,new Date(now+28800000).toISOString().slice(0,10),2);
 const found=resolve(first,date,4);
 if(found===date&&first.endsWith("夜班")&&day.endsWith("白班"))throw Error("发现班次晚于播报班次，请核对第 4 行。");
 const a=Number(get(4,/^往期异常总数量：(\d+)pcs$/)[1]),b=Number(get(5,/^当班次异常数量：(\d+)pcs$/)[1]);
 if(!Number.isSafeInteger(a+b))throw Error("数量超出可准确计算的范围。");
 const key=[place,name,found,first.slice(-2),date,day.slice(-2)].join("|");
 return {date,found,day,place,name,first,a,b,total:a+b,key};
}
// 同一页面只保留核对过的数字，不持久化群消息。重复带入始终覆盖输入框，不追加。
(()=>{
  const checked=new Map();
  window.openPrevious=(host,apply)=>{
    const owner=username;
    const allowed=new Set(catalogItems.map(x=>x.name).filter(x=>x&&x!=="未知"));
    for(const [id,parts] of Object.entries(subtypeNames)){
      parts.forEach((part,i)=>{
        const label=shellSubtypeTitles[id]?.[i]||catalogItems[id-1]?.name+"（"+part+"）";
        allowed.add(label);
        if(part.includes(" · "))allowed.add(label.split(" · ")[0]+"）");
      });
    }
    if(owner!=="丁工"){
      try{
        const rows=[...sharedRows.values()].filter(Boolean).map(raw=>JSON.parse(raw));
        for(const name of handoverCounts(rows).keys())if(name!=="未知")allowed.add(name);
      }catch{/* 目录仍可用于核对 */}
    }
    const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
    const button=(caption,onclick)=>Object.assign(node("button",caption),{type:"button",onclick});
    const panel=node("section"),input=node("textarea"),hint=node("small"),info=node("div"),math=node("b");
    panel.className="shiftReport";
    input.rows=7;input.spellcheck=false;input.placeholder="长按粘贴一条完整的六行播报";
    input.setAttribute("aria-label","对班播报");
    info.style.whiteSpace="pre-line";hint.setAttribute("role","status");
    function check(){
      info.textContent=math.textContent=hint.textContent="";
      confirm.hidden=true;
      if(!input.value)return;
      try{
        const x=parsePrevious(input.value,allowed);
        const key=owner+"|"+x.key,old=checked.get(key);
        info.textContent=x.name+" · "+x.place+"\n对班播报　"+x.date+" "+x.day.slice(-2)+"\n发现日期　"+x.found+" "+x.first.slice(-2);
        math.textContent="本班往期　"+x.a+" ＋ "+x.b+" ＝ "+x.total+" pcs";
        const changed=old&&(old.a!==x.a||old.b!==x.b);
        if(old)hint.textContent=changed?"同班次上次合算为 "+old.total+" pcs，数字有变动，请核实更正。":"已核对过这条播报，再次带入不会重复累加。";
        if(owner==="丁工"){hint.textContent="当前账号仅可试算。";return}
        confirm.textContent=changed?"确认更正并带入":"确认并带入批量异常汇总";
        confirm.hidden=false;
        return {x,key};
      }catch(error){hint.textContent=error.message}
    }
    const confirm=button("确认并带入批量异常汇总",()=>{
      const data=check();
      if(!data||owner!==username||!host.contains(panel))return;
      const {x,key}=data;
      checked.set(key,{a:x.a,b:x.b,total:x.total});
      apply(x);
    });
    const controls=node("div");controls.className="shiftGrid";
    controls.append(button("清空",()=>{input.value="";check()}),button("粘贴并核对",async()=>{
      try{
        const text=await navigator.clipboard.readText();
        if(owner!==username||!host.contains(panel))return;
        input.value=text;check();
      }catch{input.focus();hint.textContent="请在输入框长按并选择粘贴。"}
    }));
    panel.append(node("b","对班播报核对"),node("small","仅在本机解析。年份按最近一次对应日期推算，请核对。"),input,controls,info,math,hint,confirm);
    host.replaceChildren(panel);
    input.oninput=check;check();
  };
})();
