"use strict";
// 只读本期已保存数据。与汇总盘共用分类编号，不按日期再次截断跨夜记录。
function handoverCounts(rows){
  const totals=new Map();
  function add(name,n){if(name&&n>0)totals.set(name,(totals.get(name)||0)+n)}
  for(const r of rows){
    if(!r||r.deleted||r.archived)continue;
    r.counts.forEach((n,i)=>{
      if(!n)return;
      const id=i+1,name=r.labels?.[id]||catalogItems[i]?.name;
      add(name,n);
      if(!subtypeNames[id])return;
      const parts=(id===14?r.filmTotals?.forms:r.shellTotals?.[id])?.slice()||[];
      if(!r.filmTotals&&!r.shellTotals){
        for(const code of r.codes?.[id]||[]){
          const k=r.damageTypes?.["code:"+code]-1;
          if(k>=0)parts[k]=(parts[k]||0)+1;
        }
      }
      parts.forEach((qty,k)=>{
        const part=subtypeNames[id][k];
        if(!part||!qty)return;
        const title=shellSubtypeTitles[id]?.[k]||name+"（"+part+"）";
        add(title,qty);
        if(part.includes(" · "))add(title.split(" · ")[0]+"）",qty);
      });
    });
  }
  return totals;
}
function handoverDate(now){
  const d=new Date(now+28800000);
  return (d.getUTCMonth()+1)+"月"+d.getUTCDate()+"日白班";
}
function handoverText(date,place,work,issues){
  const blocks=work.map(([name,pending,current,ok,ng])=>{
    const short=name==="负极焊接区脏污"?"脏污":name;
    return [name+"待处理总数："+pending+"pcs",name+"当班总数："+current+"pcs",
      short+"已处理OK："+ok+"pcs",short+"已处理NG："+ng+"pcs"].join("\n");
  });
  return [date+"  "+place,"一、返工类型汇总",blocks.join("\n\n"),"",
    "二、当班批量问题汇总：",issues.length?issues.map(([name,n],i)=>
      (i+1)+"."+name+"-累计数量    pcs-当班数量"+n+"pcs").join("\n"):"无"].join("\n");
}
window.openHandover=async function(host){
  const owner=username;
  const make=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
  const panel=make("section","正在读取本期数据…");
  panel.className="shiftReport";
  host.replaceChildren(panel);
  const current=()=>owner===username&&host.contains(panel);
  const button=(title,onclick)=>Object.assign(make("button",title),{type:"button",onclick});
  async function load(){
    const res=await fetch("/api/rounds",{cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}});
    if(!res.ok)throw Error();
    return handoverCounts(await res.json());
  }
  let counts;
  try{counts=await load()}catch{
    if(current())panel.replaceChildren(make("small","读取失败，请重试。"),button("重试",()=>window.openHandover(host)));
    return;
  }
  if(!current())return;
  panel.replaceChildren();
  function field(parent,title,input){
    const label=make("label",title);
    label.append(input);parent.append(label);return input;
  }
  function qty(v=0){
    return Object.assign(make("input"),{type:"number",inputMode:"numeric",min:"0",step:"1",required:true,value:String(v)});
  }
  const place=make("select");
  for(const p of ["","BBA","中心库"])place.add(new Option(p||"请选择地点",p));
  place.required=true;
  const date=make("strong",handoverDate(Date.now()));
  panel.append(date,place,make("h3","一、返工类型汇总"),make("small","当班取本期已保存数据。地点仅用于标题，返工进度请核实后填写。"));
  const dirt="负极焊接区脏污",rust="扣边生锈";
  const work=[dirt,rust].map(name=>{
    const grid=make("div");grid.className="shiftGrid";
    panel.append(make("b",name),grid);
    const inputs=["待处理总数","当班总数","已处理 OK","已处理 NG"].map((label,i)=>field(grid,label,qty(i===1?counts.get(name)||0:0)));
    inputs[1].readOnly=name===dirt;
    return [name,...inputs];
  });
  const hint=make("small"),issues=make("div"),status=make("small"),preview=make("textarea");
  preview.readOnly=true;preview.rows=14;preview.setAttribute("aria-label","交接班汇总预览");
  const entries=new Map();
  function addIssue(){
    const box=make("div"),select=make("select"),n=make("b");
    box.className="shiftIssue";select.required=true;
    select.add(new Option("请选择当班批量不良",""));
    for(const [name,count] of [...counts].sort((a,b)=>b[1]-a[1]))select.add(new Option(name+" · "+count+"件",name));
    const show=()=>{n.textContent="当班 "+(counts.get(select.value)||0)+" pcs"};
    select.onchange=show;show();
    field(box,"不良名称",select);
    box.append(n,button("移除",()=>{entries.delete(box);box.remove();invalidate()}));
    entries.set(box,{select,show});issues.append(box);invalidate();
  }
  const copy=button("复制交接班汇总",async()=>{
    try{await navigator.clipboard.writeText(preview.value);status.textContent="已复制，可直接粘贴。"}
    catch{preview.focus();preview.select();status.textContent="请长按选中文本复制。"}
  });
  function invalidate(){preview.hidden=copy.hidden=true;preview.value="";status.textContent=""}
  panel.oninput=panel.onchange=invalidate;
  function update(){
    hint.textContent="盖板/扣边生锈合计 "+(counts.get("盖板/扣边生锈")||0)+" 件，扣边生锈请单独填写。";
    work[0][2].value=counts.get(dirt)||0;
    date.textContent=handoverDate(Date.now());
    for(const e of entries.values())e.show();
  }
  const generate=button("生成交接班汇总",async()=>{
    invalidate();
    for(const input of panel.querySelectorAll("input,select"))if(!input.reportValidity())return;
    const names=[...entries.values()].map(e=>e.select.value);
    if(new Set(names).size!==names.length){status.textContent="请移除重复的不良名称。";return}
    generate.disabled=true;
    try{
      const latest=await load();
      if(!current())return;
      if(counts.size!==latest.size||[...latest].some(([k,v])=>counts.get(k)!==v)){
        counts=latest;
        for(const {select} of entries.values()){
          const old=select.value;select.options.length=1;
          for(const [name,count] of counts)select.add(new Option(name+" · "+count+"件",name));
          select.value=counts.has(old)?old:"";
        }
        update();status.textContent="本期数据已更新，请核对后重新生成。";return;
      }
      update();
      for(const input of panel.querySelectorAll("input,select"))if(!input.reportValidity())return;
      preview.value=handoverText(date.textContent,place.value,work.map(([name,...a])=>[name,...a.map(x=>Number(x.value))]),
        [...entries.values()].map(({select})=>[select.value,counts.get(select.value)]));
      preview.hidden=copy.hidden=false;
    }catch{status.textContent="同步失败，请重试。"}finally{generate.disabled=false}
  });
  panel.append(hint,make("h3","二、当班批量问题汇总"),make("small","选择当班不良，可添加多项，累计数量留空。没有批量问题时移除所有项。"),issues,
    button("＋ 添加批量问题",addIssue),generate,status,preview,copy);
  update();if(counts.size)addIssue();invalidate();
};
