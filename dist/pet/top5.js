"use strict";
// 保留本期每条已录入的产品码，子类标记不影响主项编号。
function shipmentStats(records){
  const batches=new Map();
  const counts=names.map(()=>0);
  for(const r of records){
    if(!r||r.deleted||r.archived)continue;
    for(let i=0;i<counts.length;i++){
      for(const raw of r.codes?.[i+1]||[]){
        if(typeof raw!=="string")continue;
        const code=raw.trim().toUpperCase();
        if(!code||code==="未知")continue;
        counts[i]++;
        const batch=code.slice(14,17);
        if(/^[A-Z0-9]{3}$/.test(batch))batches.set(batch,(batches.get(batch)||0)+1);
      }
    }
  }
  const {total,top}=boardStats([{record:{counts}}]);
  const lots=[...batches].sort(([a,n],[b,m])=>m-n||a.localeCompare(b)).slice(0,3).map(([key])=>key);
  return {total,top,lots,over:overkillTotals(records.filter(Boolean))};
}
function shipmentText({total,top,lots},destination,shift,good,now){
  const input=Number(good)+total;
  if(!/^\d+$/.test(good)||!Number.isSafeInteger(input)||input<=0)return "";
  const ppm=n=>Math.round(n*1000000/input);
  // 本模板使用北京时间当天，夜班标签不回退日期。
  const day=new Date(now+28800000);
  return ["G11-"+destination+"出货电芯目检不良品统计",
    (day.getUTCMonth()+1)+"月"+day.getUTCDate()+"日"+shift,
    "批次:"+(lots.join("/")||"未识别"),"清洁度结果: 【OK】",
    "投入数: "+input+"pcs","良品翻包数: "+Number(good)+"pcs",
    "不良总数："+total+"pcs","不良率: "+ppm(total)+"ppm","一、外观不良：",
    ...top.map(({name,count},i)=>"TOP"+(i+1)+name.replace("/非脏污类暗痕","")+count+"pcs不良率"+ppm(count)+"PPM")].join("\n");
}
// 过杀报表使用同一份本期快照，分项与总数分别取整。
function overkillReport({total,over},destination,shift,now){
  const rejected=over.film+over.shell;
  const sampled=total+rejected;
  if(!sampled)return "";
  const ppm=n=>Math.round(n*1000000/sampled)+"ppm";
  const day=reportShift(now,shift).label.replace(shift,"  "+shift);
  return ["G11-"+destination+"出货电芯目检过杀数据统计（目检翻包）",
    "日期："+day,
    "抽检不良总数："+sampled+"pcs",
    "抽检过杀总数: "+rejected+"pcs",
    "过杀类型",
    "绝缘膜不良过杀:"+over.film+"pcs /"+ppm(over.film),
    "壳体类不良过杀:"+over.shell+"pcs /"+ppm(over.shell),
    "总过杀率："+ppm(rejected)].join("\n");
}
window.openShipment=function(host){
  if(!canWrite()){host.textContent="当前账号无条码报表权限。";return}
  const owner=username;
  const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
  const panel=node("section"),line=node("div"),preview=node("article"),text=node("pre");
  panel.className="inspectPanel";
  line.className="inspectLine";
  function select(title,values){
    const field=node("select");
    field.setAttribute("aria-label",title);
    values.forEach(value=>field.add(new Option(value,value)));
    field.onchange=render;
    return field;
  }
  const destination=select("出货方向",["BBA","欧洲"]),shift=select("班次",["白班","夜班"]);
  shift.value=reportShift(Date.now()).shift;
  const good=node("input"),label=node("label","良品翻包数（pcs）");
  good.inputMode="numeric";
  good.placeholder="请输入良品数量";
  good.oninput=render;
  label.append(good);
  const refresh=node("button","刷新"),copy=node("button","复制报表"),note=node("small");
  copy.type=refresh.type="button";
  copy.className="inspectCopy";
  line.append(destination,shift,refresh);
  preview.append(note,text);
  const tabs=node("div"),ranking=node("button","TOP5"),overkill=node("button","过杀");
  tabs.className="inspectLine";
  ranking.type=overkill.type="button";
  tabs.append(ranking,overkill);
  panel.append(tabs,line,label,preview,copy);
  let showOverkill=false;
  ranking.onclick=()=>{showOverkill=false;render()};
  overkill.onclick=()=>{showOverkill=true;render()};
  host.replaceChildren(panel);
  let stats;
  const valid=()=>owner===username&&host.contains(panel);
  function render(){
    copy.textContent=showOverkill?"复制过杀报表":"复制报表";
    label.hidden=showOverkill;
    ranking.setAttribute("aria-pressed",String(!showOverkill));
    overkill.setAttribute("aria-pressed",String(showOverkill));
    let value="";
    if(stats){
      const args=[stats,destination.value,shift.value];
      value=showOverkill?overkillReport(...args,Date.now()):shipmentText(...args,good.value.trim(),Date.now());
    }
    text.textContent=value;
    text.hidden=copy.disabled=!value;
    if(stats&&showOverkill){
      const missing=stats.over.missing;
      note.textContent="本期扫码不良 "+stats.total+" 件 · 班次不筛选记录"+
        (missing?"。"+missing+" 轮未填过杀，仅合计已知数量。":"")+
        (value?"":" 抽检总数为 0，暂无法计算过杀率。");
    }else if(stats)note.textContent="本期已保存条码 "+stats.total+" 件 · 班次仅用于标题"+(value?"":"。请输入非负整数，投入数须大于 0。");
  }
  refresh.onclick=async()=>{
    refresh.disabled=true;
    stats=null;
    render();
    note.textContent="正在读取本期条码…";
    try{
      const response=await fetch("/api/rounds",{cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}});
      if(!response.ok)throw Error();
      const rows=await response.json();
      if(!valid())return;
      stats=shipmentStats(rows);
      render();
    }catch{note.textContent="读取失败，请点击刷新重试。"}
    finally{refresh.disabled=false}
  };
  copy.onclick=async()=>{
    if(!valid())return;
    render();
    const value=text.textContent;
    if(!value)return;
    try{
      await navigator.clipboard.writeText(value);
      if(text.textContent===value)copy.textContent="已复制";
    }catch{
      if(!valid()||text.textContent!==value)return;
      const range=document.createRange(),selection=window.getSelection();
      range.selectNodeContents(text);
      selection.removeAllRanges();
      selection.addRange(range);
      copy.textContent="请长按报表复制";
      try{if(document.execCommand("copy"))copy.textContent="已复制"}catch{}
    }
  };
  refresh.onclick();
};
