"use strict";
// 兼容两种历史播报名称。编号和原始条码不变。
function reportName(name){
  return ["普通盖板划伤","盖板划伤普通","盖板划伤(普通)"].includes(name)?"盖板划伤（普通）":name;
}
function parsePrevious(s,allowed,now=Date.now()){
 const example=["❌批量问题持续跟踪❌","日期：12月14日白班 （中心库）","异常类型：绝缘膜破损（点状）","发现批量日期：11月13日白班","往期异常总数量：7480pcs","当班次异常数量：300pcs"];
 const lines=s.replace(/\r\n?/g,"\n").replace(/\n$/,"").split("\n");
 if(lines.length!==6)throw Error("需要完整的 6 行，当前 "+lines.length+" 行。每次只粘贴一条播报。");
 function get(i,re){const m=lines[i].match(re);if(!m)throw Error("第 "+(i+1)+" 行格式不符，参考「"+example[i]+"」。");return m}
 get(0,/^❌批量问题持续跟踪❌$/);
 const [,day,place]=get(1,/^日期：((?:20\d{2}年)?\d{1,2}月\d{1,2}日(?:白班|夜班)) （(中心库|BBA)）$/);
 const raw=reportName(get(2,/^异常类型：(.+)$/)[1].trim());
 if(raw.includes("残缺")&&/探针|划痕/.test(raw))throw Error("探针划痕归第 3 项，极柱残缺归第 6 项。合并播报请先核实各自数量，分开粘贴。");
 const name=["极柱探针划痕","极柱划痕探针"].includes(raw.replace(/[（）()\s·]/g,""))?"极柱划痕探针":raw;
 if(!allowed.has(name))throw Error("第 3 行异常类型与工作台目录不匹配，请核对名称及细分类。");
 const first=get(3,/^发现批量日期：((?:20\d{2}年)?\d{1,2}月\d{1,2}日(?:白班|夜班))$/)[1];
 // 无年份只在一月接上年十二月时推断跨年。其他倒序日期要求补写年份。
 let inferred=false;
 function resolve(v,limit,line){
   const nums=v.match(/\d+/g).map(Number);
   const explicit=nums.length===3;
   let year=explicit?nums.shift():Number(limit.slice(0,4));
   const [m,d]=nums;
   if(!explicit&&m===12&&limit.slice(5,7)==="01"){year--;inferred=true}
   const date=new Date(Date.UTC(year,m-1,d));
   if(date.getUTCMonth()!==m-1||date.getUTCDate()!==d)throw Error("第 "+line+" 行日期无效。");
   const iso=date.toISOString().slice(0,10);
   if(iso>limit)throw Error("第 "+line+" 行日期晚于 "+limit+"，请核对。跨年请写明年份，如 2025年12月18日白班。");
   return iso;
 }
 const date=resolve(day,new Date(now+28800000).toISOString().slice(0,10),2);
 const found=resolve(first,date,4);
 if(found===date&&first.endsWith("夜班")&&day.endsWith("白班"))throw Error("发现班次晚于播报班次，请核对第 4 行。");
 const a=Number(get(4,/^往期异常总数量：(\d+)pcs$/)[1]),b=Number(get(5,/^当班次异常数量：(\d+)pcs$/)[1]);
 if(!Number.isSafeInteger(a+b))throw Error("数量超出可准确计算的范围。");
 const key=[place,name,found,first.slice(-2),date,day.slice(-2)].join("|");
 return {date,found,day,place,name,first,a,b,total:a+b,key,shift:day.slice(-2),inferred};
}
// 只提取两份原文中的结构化字段。条码、图片占位和返工明细留在本机。
function pairReports(text,allowed,now=Date.now()){
  const rows=text.normalize("NFKC").split(/[\r\n]+/).map(s=>s.replace(/[\s\u200b\ufeff]/g,"").replace(/bba/ig,"BBA")).filter(Boolean);
  function one(re,tip){
    const hits=rows.map(s=>s.match(re)).filter(Boolean);
    if(hits.length>1)throw Error("发现多条"+tip+"，请每次核对一组。");
    return hits[0];
  }
  const head=one(/^((?:20\d{2}年)?\d{1,2}月\d{1,2}日(?:白班|夜班))\(?((?:中心库|BBA))\)?$/,"交接班标题");
  const date=one(/^日期:((?:20\d{2}年)?\d{1,2}月\d{1,2}日(?:白班|夜班))\(?((?:中心库|BBA))\)?$/,"持续跟踪日期");
  const type=one(/^异常类型:(.+)$/,"跟踪异常类型");
  const found=one(/^发现批量日期:((?:20\d{2}年)?\d{1,2}月\d{1,2}日(?:白班|夜班))$/,"发现日期");
  const canon=s=>{
    const name=reportName(s.replace(/\(/g,"（").replace(/\)/g,"）"));
    if(["极柱探针划痕","极柱划痕探针"].includes(name.replace(/[（）·]/g,"")))return "极柱划痕探针";
    return [...allowed].find(x=>x.replace(/\s/g,"")===name)||name;
  };
  const issues=rows.map(s=>s.match(/^(?:\d+[.、)])?(.+?)[—-]累计数量:?(\d+)pcs[—-]当班数量:?(\d+)pcs$/i)).filter(Boolean);
  if(!head){
    if(issues.length)throw Error("请保留交接班首行的日期、班次和地点。");
    if(date&&type&&found)throw Error("已识别"+canon(type[1])+"，发现于"+found[1]+"。再粘贴交接班汇总取累计数量。");
    throw Error("请粘贴交接班汇总和批量问题持续跟踪原文。");
  }
  if(!issues.length)throw Error("未找到交接班的累计数量，请保留批量问题汇总明细。");
  if(!date||!type||!found)throw Error("已识别交接班："+issues.map(m=>canon(m[1])+" "+m[2]+" pcs").join("、")+"。再粘贴持续跟踪原文取发现日期。");
  if(date[2]!==head[2])throw Error("两份播报地点不同，请核对。");
  const name=canon(type[1]);
  if(name.includes("残缺")&&/探针|划痕/.test(name))throw Error("探针划痕和极柱残缺请分开核对。");
  const matches=issues.filter(m=>canon(m[1])===name);
  if(matches.length!==1)throw Error("交接班中「"+name+"」"+(matches.length?"有多条":"未找到")+"，请核对。");
  const [, ,total,current]=matches[0];
  if(![total,current].every(s=>Number.isSafeInteger(Number(s))))throw Error("数量超出范围。");
  // 复用档案原有的期初、当班两列。传给下一班的数始终直接取交接班累计。
  if(Number(current)>Number(total))throw Error("交接班当班数量超过累计，请核对。");
  const x=parsePrevious(["❌批量问题持续跟踪❌","日期："+head[1]+" （"+head[2]+"）","异常类型："+name,
    "发现批量日期："+found[1],"往期异常总数量："+(Number(total)-Number(current))+"pcs","当班次异常数量："+current+"pcs"].join("\n"),allowed,now);
  // 交接班决定累计归属，持续跟踪标题提供原报日期，发现时间单独保存。
  const tracking=parsePrevious(["❌批量问题持续跟踪❌","日期："+date[1]+" （"+date[2]+"）","异常类型："+name,
    "发现批量日期："+found[1],"往期异常总数量：0pcs","当班次异常数量：0pcs"].join("\n"),allowed,now);
  if(tracking.found!==x.found)throw Error("两份播报的发现年份不同，请补写年份。");
  x.source=tracking.date;
  x.sourceShift=tracking.shift;
  x.trackingDay=date[1];
  x.crossShift=x.date!==x.source||x.shift!==x.sourceShift;
  x.inferred=x.inferred||tracking.inferred;
  return x;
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
    const second=node("textarea");
    const rawText=()=>input.value+"\n"+second.value;
    for(const [box,label] of [[input,"交接班汇总"],[second,"批量问题持续跟踪"]]){
      box.rows=4;box.spellcheck=false;box.placeholder="长按粘贴"+label+"原文";
      box.setAttribute("aria-label",label+"原文");
      box.style.cssText="user-select:text;-webkit-user-select:text;-webkit-touch-callout:default";
    }
    info.style.whiteSpace="pre-line";hint.setAttribute("role","status");
    let resetProgress=()=>{};
    function check(){
      resetProgress();
      info.textContent=math.textContent=hint.textContent="";
      confirm.hidden=true;
      if(!rawText().trim())return;
      try{
        const x=pairReports(rawText(),allowed);
        const key=owner+"|"+x.key,old=checked.get(key);
        info.textContent=x.name+" · "+x.place+"\n对班播报　"+x.date+" "+x.day.slice(-2)+"\n发现日期　"+x.found+" "+x.first.slice(-2);
        info.textContent+="\n持续跟踪　"+x.source+x.sourceShift+(x.crossShift?" · 跨班核对":"");
        if(x.inferred)info.textContent+="\n已按跨年推算，请核对完整年份。";
        if(x.name==="极柱划痕探针")info.textContent+="\n第 3 项 · 极柱划痕，仅取探针数量";
        if(x.name==="极柱残缺")info.textContent+="\n第 6 项 · 极柱残缺";
        math.textContent="交接班累计　"+x.total+" pcs（同班带入班前 "+x.a+" pcs）";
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
      if(x.inferred&&!window.confirm("跨年核对：交接 "+x.date+"，跟踪 "+x.source+"，发现 "+x.found+"。确认带入？"))return;
      checked.set(key,{a:x.a,b:x.b,total:x.total});
      apply(x);
    });
    function controls(box){
      const group=node("div");group.className="shiftGrid";
      group.append(button("清空",()=>{box.value="";check()}),button("粘贴并核对",async()=>{
        const before=box.value;
        try{
          const text=await navigator.clipboard.readText();
          if(owner!==username||!host.contains(panel)||before!==box.value)return;
          if(!text.trim())throw Error();
          box.value=text;check();
        }catch{box.focus();hint.textContent="请在输入框长按并选择粘贴。"}
      }));
      return group;
    }
    panel.append(node("b","对班播报核对"),node("small","分两次粘贴，也可把两份原文一起贴进任一框。条码和图片占位会自动忽略。"),
      node("b","交接班汇总 · 取累计数量"),input,controls(input),
      node("b","持续跟踪 · 取发现日期和班次"),second,controls(second),info,math,hint,confirm);
    if(owner==="宁欣"){
      const list=node("div"),status=node("small"),bar=node("progress");
      bar.max=4;bar.value=0;bar.setAttribute("aria-label","档案保存进度");
      bar.style.cssText="width:100%;height:12px;accent-color:#187967";
      function stage(step,text){
        bar.value=step;status.textContent=step+" / 4 · "+text;
      }
      resetProgress=()=>stage(0,"等待核对两份播报");
      status.setAttribute("role","status");
      list.style.whiteSpace="pre-line";
      const active=()=>owner===username&&host.contains(panel);
      async function api(body){
        if(!active())throw Error("请重新进入。");
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),15000);
        try{
        const res=await fetch("/api/batch-journal",{signal:controller.signal,method:body?"POST":"GET",cache:"no-store",
          headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey),"Content-Type":"application/json"},
          body:body&&JSON.stringify(body)});
        const data=await res.json();
        if(!res.ok)throw Error(data.error||"读取失败，请重新登录。");
        return data;
        }finally{clearTimeout(timer)}
      }
      function action(label,fn){
        const b=button(label,async()=>{
          b.disabled=true;
          try{await fn()}catch(e){status.textContent=e.message}finally{b.disabled=false}
        });return b;
      }
      async function refresh(){
        const rows=await api();
        showRows(rows);
      }
      function showRows(rows){
        const seen=new Set();
        list.replaceChildren();
        if(!rows.length)list.textContent="暂无已确认播报";
        for(const r of rows){
          const latest=!seen.has(r.id);seen.add(r.id);
          const line=node("details");
          line.style.padding="12px 0";
          line.append(node("summary",r.place+" · "+r.name+" · "+r.total+" pcs "+(r.closed?"已结案":latest?"跟踪中":"历史")),
            node("p","发现 "+r.found+r.first+"（持续跟踪 "+(r.sourceShift?r.source+r.sourceShift:"旧档未单独记录")+"）\n播报 "+r.date+r.shift+"\n"+r.a+" ＋ "+r.b+" ＝ "+r.total+" pcs\n"+new Date(r.at).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})));
          if(latest&&!r.closed)line.append(action("结案",async()=>{
            if(!window.confirm("确认结案 "+r.place+" · "+r.name+"？历史仍保留。"))return;
            await api({close:r.seq,version:rows[0].seq});await refresh();
          }));
          list.append(line);
        }
      }
      const save=action("核对并保存档案",async()=>{
        const v=check();
        if(!v){stage(0,hint.textContent||"请先粘贴两份播报。");return}
        const x=v.x;
        const controls=[...panel.querySelectorAll("button,textarea")].filter(b=>b!==save&&!b.disabled);
        controls.forEach(b=>b.disabled=true);
        let sending=false;
        try{
        stage(1,"原文已核对，正在读取档案…");
        const rows=await api();
        if(!active())return;
        const old=rows.find(r=>r.name===x.name&&r.place===x.place);
        const first=x.first.slice(-2),shift=x.day.slice(-2);
        let warning=x.crossShift?"跨班核对：交接班 "+x.day+" 取累计，持续跟踪 "+x.trackingDay+" 取发现日期。":"";
        const matches=r=>r&&!r.closed&&r.name===x.name&&r.place===x.place&&r.date===x.date&&r.shift===shift&&r.found===x.found&&r.first===first&&r.source===x.source&&r.sourceShift===x.sourceShift&&r.total===x.total&&r.a===x.a&&r.b===x.b;
        if(matches(old)){showRows(rows);stage(4,"已核实相同档案，无需重复保存。");return}
        if(old&&!old.closed){
          if(old.found!==x.found||old.first!==first)throw Error("发现批次锁定为 "+old.found+old.first+"，请核对。新批次请先核实旧批次已结案。");
          if(old.date===x.date&&old.shift===shift)warning+="同班次更正。";
          if((old.date!==x.date||old.shift!==shift)&&old.total!==x.a)warning+="往期与上次累计 "+old.total+" pcs 不一致。";
          if(x.total<old.total)warning+="累计数量下降！";
        }
        stage(2,"档案已核对，等待确认。");
        if(!window.confirm(warning+"\n"+x.place+" · "+x.name+"\n发现 "+x.found+first+"\n播报 "+x.date+shift+"，持续跟踪 "+x.source+x.sourceShift+"，累计 "+x.total+" pcs。确认保存？")){
          stage(2,"已取消，未保存。");return;
        }
        sending=true;
        stage(2,"已确认，正在保存…");
        await api({version:rows[0]?.seq||0,name:x.name,place:x.place,date:x.date,shift,source:x.source,sourceShift:x.sourceShift,found:x.found,first,a:x.a,b:x.b,correct:!!warning});
        stage(3,"服务器已接收，正在回读核对…");
        const latest=await api();
        if(!active())return;
        showRows(latest);
        if(!matches(latest.find(r=>r.name===x.name&&r.place===x.place))){
          stage(3,"回读结果与本次内容不一致，请查看档案。");return;
        }
        stage(4,"已保存并核实 · "+x.name+" "+x.total+" pcs");
        }catch(e){
          const msg=e.name==="AbortError"?"请求超时":e.message;
          stage(bar.value,msg+(sending?"。请刷新档案确认保存结果。":"。未保存。"));
        }finally{controls.forEach(b=>b.disabled=false)}

      });
      panel.append(node("b","批量异常档案"),node("small","仅确认保存时提交播报字段，保留更正历史，不修改条码和轮次。"),save,bar,status,action("查看 / 刷新档案",refresh),list);
    }
    host.replaceChildren(panel);
    input.oninput=second.oninput=check;check();
  };
})();
