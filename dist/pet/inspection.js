"use strict";
// 本期排名由汇总盘计算，分组只作用于选定轮次的该小项。
function inspectionRanks(records){
  const rows=records.filter(r=>r&&!r.deleted&&!r.archived)
    .sort((a,b)=>a.time-b.time).map(record=>({record}));
  return boardStats(rows).top.slice(0,3).map(item=>{
    const rounds=[];
    rows.forEach(({record:r},i)=>{
      const codes=(r.codes?.[item.id]||[]).filter(code=>typeof code==="string"&&code.trim());
      if(!codes.length)return;
      // 新码按扫码时间排序。同毫秒或旧数据缺少时间时保留原录入顺序。
      const time=code=>r.codeTimes?.["code:"+code];
      if(codes.every(code=>Number.isFinite(time(code))))codes.sort((a,b)=>time(a)-time(b));
      const groups=[];
      for(let j=0;j<codes.length;j+=10)groups.push(codes.slice(j,j+10));
      const stamp=new Date(r.time+28800000).toISOString().slice(5,16).replace("T"," ");
      rounds.push({label:"第 "+(i+1)+" 轮 · "+stamp+" "+(r.person||"")+" · "+codes.length+" 码",groups});
    });
    return {...item,rounds,r:0,g:0};
  });
}
function inspectionText(item,index,shift,place,now){
  const rank="TOP"+(index+1);
  const day=reportShift(now,shift).label.replace("日","日  ");
  const codes=item.rounds[item.r]?.groups[item.g]||[];
  return [day+" （"+place+"）",rank+"："+item.name,rank+" 数量:"+item.count+"pcs","条码:",...codes].join("\n");
}
window.openInspection=async function(host){
  const owner=username;
  if(!canWrite())return;
  const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
  const button=(label,onclick)=>Object.assign(node("button",label),{type:"button",onclick});
  const panel=node("section","正在读取本期排名…");
  panel.className="inspectPanel";
  host.replaceChildren(panel);
  const valid=()=>owner===username&&host.contains(panel);
  const refresh=button("刷新",()=>window.openInspection(host));
  let ranks;
  try{
    const response=await fetch("/api/rounds",{cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}});
    if(!response.ok)throw Error();
    ranks=inspectionRanks(await response.json());
  }catch{
    if(valid())panel.replaceChildren(node("small","读取失败，请重试。"),refresh);
    return;
  }
  if(!valid())return;
  if(!ranks.length){panel.replaceChildren(node("small","本期暂无已保存的不良。"),refresh);return}
  const line=(...children)=>{const box=node("div");box.className="inspectLine";box.append(...children);return box};
  function select(label,choices){
    const s=node("select");s.setAttribute("aria-label",label);
    choices.forEach(x=>s.add(new Option(x,x)));
    return s;
  }
  let active=0;
  const date=node("b"),shift=select("班次",["白班","夜班"]),place=select("地点",["中心库","BBA"]);
  shift.value=reportShift(Date.now()).shift;
  const tabs=line(),round=select("选择轮次",[]),groups=line(),preview=node("article");
  const title=node("b"),note=node("small"),text=node("pre");
  preview.append(line(title,note),text);
  const copy=button("",async()=>{
    const value=text.textContent,idx=active;
    try{
      await navigator.clipboard.writeText(value);
      if(idx===active&&text.textContent===value)copy.textContent="已复制 TOP"+(idx+1);
    }catch{
      const range=document.createRange();range.selectNodeContents(text);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      copy.textContent="已选中，请长按复制";
    }
  });
  copy.className="inspectCopy";
  panel.replaceChildren(line(date,shift,place),tabs,line(node("b","选择轮次"),refresh),round,
    line(node("b","选择条码组"),node("small","按扫码顺序，每组 10 个")),groups,preview,copy);
  function option(label,on,fn){
    const b=button(label,fn);b.setAttribute("aria-pressed",String(on));return b;
  }
  function render(){
    const now=Date.now(),item=ranks[active],rank="TOP"+(active+1);
    date.textContent=reportShift(now,shift.value).label.slice(0,-2);
    tabs.replaceChildren(...ranks.map((x,i)=>{
      const b=option("",active===i,()=>{active=i;render()});
      b.append(node("b","TOP"+(i+1)),node("span",x.name),node("strong",x.count+" 件"));return b;
    }));
    round.replaceChildren(...item.rounds.map((r,i)=>new Option(r.label,String(i))));
    round.disabled=!item.rounds.length;
    if(round.disabled)round.add(new Option("本项暂无已录入条码",""));
    else round.value=String(item.r);
    const batches=item.rounds[item.r]?.groups||[];
    groups.replaceChildren(...batches.map((a,i)=>option((i*10+1)+"–"+(i*10+a.length)+" 个",item.g===i,()=>{item.g=i;render()})));
    const n=batches[item.g]?.length||0;
    title.textContent=rank+" 播报预览";
    note.textContent="共 "+item.count+" 件 · 选中 "+n+" 个码";
    text.textContent=inspectionText(item,active,shift.value,place.value,now);
    copy.textContent=n?"复制 "+rank+" 播报":"暂无条码可复制";copy.disabled=!n;
  }
  round.onchange=()=>{ranks[active].r=Number(round.value);ranks[active].g=0;render()};
  shift.onchange=place.onchange=render;
  render();
};
