"use strict";
function parsePrevious(s,allowed,now=Date.now()){
 const example=["❌批量问题持续跟踪❌","日期：12月14日白班 （中心库）","异常类型：绝缘膜破损（点状）","发现批量日期：11月13日白班","往期异常总数量：7480pcs","当班次异常数量：300pcs"];
 const lines=s.replace(/\r\n?/g,"\n").replace(/\n$/,"").split("\n");
 if(lines.length!==6)throw Error("需要完整的 6 行，当前 "+lines.length+" 行。每次只粘贴一条播报。");
 function get(i,re){const m=lines[i].match(re);if(!m)throw Error("第 "+(i+1)+" 行格式不符，参考「"+example[i]+"」。");return m}
 get(0,/^❌批量问题持续跟踪❌$/);
 const [,day,place]=get(1,/^日期：(\d{1,2}月\d{1,2}日(?:白班|夜班)) （(中心库|BBA)）$/);
 const raw=get(2,/^异常类型：(.+)$/)[1].trim();
 if(raw.includes("残缺")&&/探针|划痕/.test(raw))throw Error("探针划痕归第 3 项，极柱残缺归第 6 项。合并播报请先核实各自数量，分开粘贴。");
 const name=["极柱探针划痕","极柱划痕探针"].includes(raw.replace(/[（）()\s·]/g,""))?"极柱划痕探针":raw;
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
        // TODO(batch-autofill) 暂缓。下方日期是临时口径，确认后再调整，保留原始发现日期。
        x.source=x.found;
        if(["绝缘膜破损（点状）","绝缘膜破损（线状）"].includes(x.name)&&x.date>="2026-11-10"&&x.date<="2026-12-31"&&x.source.startsWith("2026-11-"))x.found="2026-11-10";
        const key=owner+"|"+x.key,old=checked.get(key);
        info.textContent=x.name+" · "+x.place+"\n对班播报　"+x.date+" "+x.day.slice(-2)+"\n发现日期　"+x.found+" "+x.first.slice(-2);
        if(x.source!==x.found)info.textContent+="\n原播报日期 "+x.source+"，暂按 11 月 10 日核对。";
        if(x.name==="极柱划痕探针")info.textContent+="\n第 3 项 · 极柱划痕，仅取探针数量";
        if(x.name==="极柱残缺")info.textContent+="\n第 6 项 · 极柱残缺";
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
    if(owner==="宁欣"){
      const list=node("div"),status=node("small");
      status.setAttribute("role","status");
      list.style.whiteSpace="pre-line";
      const active=()=>owner===username&&host.contains(panel);
      async function api(body){
        if(!active())throw Error("请重新进入。");
        const res=await fetch("/api/batch-journal",{method:body?"POST":"GET",cache:"no-store",
          headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey),"Content-Type":"application/json"},
          body:body&&JSON.stringify(body)});
        const data=await res.json();
        if(!res.ok)throw Error(data.error||"读取失败，请重新登录。");
        return data;
      }
      function action(label,fn){
        const b=button(label,async()=>{
          b.disabled=true;status.textContent="";
          try{await fn()}catch(e){status.textContent=e.message}finally{b.disabled=false}
        });return b;
      }
      async function refresh(){
        const rows=await api(),seen=new Set();
        list.replaceChildren();
        if(!rows.length)list.textContent="暂无已确认播报";
        for(const r of rows){
          const latest=!seen.has(r.id);seen.add(r.id);
          const line=node("details");
          line.style.padding="12px 0";
          line.append(node("summary",r.place+" · "+r.name+" · "+r.total+" pcs "+(r.closed?"已结案":latest?"跟踪中":"历史")),
            node("p","发现 "+r.found+r.first+"（原报 "+r.source+"）\n播报 "+r.date+r.shift+"\n"+r.a+" ＋ "+r.b+" ＝ "+r.total+" pcs\n"+new Date(r.at).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})));
          if(latest&&!r.closed)line.append(action("结案",async()=>{
            if(!window.confirm("确认结案 "+r.place+" · "+r.name+"？历史仍保留。"))return;
            await api({close:r.seq,version:rows[0].seq});await refresh();
          }));
          list.append(line);
        }
      }
      const save=action("核对并保存档案",async()=>{
        const v=check();if(!v)return;
        const before=input.value,rows=await api(),x=v.x;
        if(before!==input.value||!active())return;
        const old=rows.find(r=>r.name===x.name&&r.place===x.place);
        const first=x.first.slice(-2),shift=x.day.slice(-2);
        let warning="";
        if(old&&!old.closed){
          if(old.found!==x.found||old.first!==first)throw Error("发现批次锁定为 "+old.found+old.first+"，请核对。新批次请先核实旧批次已结案。");
          if(old.date===x.date&&old.shift===shift)warning="同班次更正。";
          if(old.total!==x.a)warning+="往期与上次累计 "+old.total+" pcs 不一致。";
          if(x.total<old.total)warning+="累计数量下降！";
        }
        if(!window.confirm(warning+"\n"+x.place+" · "+x.name+"\n发现 "+x.found+first+"\n播报 "+x.date+shift+"，累计 "+x.total+" pcs。确认保存？"))return;
        await api({version:rows[0]?.seq||0,name:x.name,place:x.place,date:x.date,shift,source:x.source,found:x.found,first,a:x.a,b:x.b,correct:!!warning});
        status.textContent="档案已保存。";await refresh();
      });
      panel.append(node("b","批量异常档案"),node("small","仅确认保存时提交播报字段，保留更正历史，不修改条码和轮次。"),save,action("查看 / 刷新档案",refresh),status,list);
    }
    host.replaceChildren(panel);
    input.oninput=check;check();
  };
})();
