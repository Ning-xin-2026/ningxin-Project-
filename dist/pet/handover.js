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
// 夜班跨零点时沿用开班日，交接重叠时段可手选班次。
function reportShift(now,shift){
  const d=new Date(now+28800000);
  const hour=d.getUTCHours();
  shift=shift||(hour>=8&&hour<20?"白班":"夜班");
  if(shift==="夜班"&&hour<9)d.setUTCDate(d.getUTCDate()-1);
  return {shift,date:d.toISOString().slice(0,10),label:(d.getUTCMonth()+1)+"月"+d.getUTCDate()+"日"+shift};
}
function followText(date,place,name,first,shift,previous,n){
  const [,m,d]=first.split("-");
  return ["❌批量问题持续跟踪❌","日期："+date+" （"+place+"）","异常类型："+name,
    "发现批量日期："+Number(m)+"月"+Number(d)+"日"+shift,
    "往期异常总数量："+previous+"pcs","当班次异常数量："+n+"pcs"].join("\n");
}
window.openHandover=async function(host,tracking=false,prior){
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
    if(current())panel.replaceChildren(make("small","读取失败，请重试。"),button("重试",()=>window.openHandover(host,tracking,prior)));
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
  const date=make("strong",tracking?reportShift(Date.now()).label:handoverDate(Date.now()));
  const status=make("small"),preview=make("textarea"),entries=new Map();
  const title=tracking?"批量问题持续跟踪":"交接班汇总";
  panel.append(date,place);
  function shiftPicker(label,value){
    const s=make("select");
    for(const name of ["白班","夜班"])s.add(new Option(name,name));
    s.value=value;return field(panel,label,s);
  }
  function picker(select){
    const old=select.value;
    select.options.length=1;
    for(const [name,count] of [...counts].sort((a,b)=>b[1]-a[1]))select.add(new Option(name+" · "+count+"件",name));
    select.value=counts.has(old)?old:"";
  }
  function editable(input){
    input.oninput=()=>{input.dataset.edited="1"};
    return value=>{if(!input.dataset.edited)input.value=value};
  }
  let update,output;
  if(tracking){
    const shift=shiftPicker("当班班次",reportShift(Date.now()).shift);
    const select=make("select");select.required=true;
    select.add(new Option("请选择异常类型",""));
    field(panel,"异常类型",select);
    const first=field(panel,"发现批量日期",Object.assign(make("input"),{type:"date",required:true}));
    const firstShift=shiftPicker("发现时班次","白班");
    const previous=field(panel,"往期异常总数量（pcs）",qty(""));
    const n=make("b");
    panel.append(n,make("small","当班数量取本期已保存的不良数，地点仅用于标题。"));
    update=()=>{
      const info=reportShift(Date.now(),shift.value);
      date.textContent=info.label;first.max=info.date;
      picker(select);
      n.textContent=select.value?"当班次异常数量："+counts.get(select.value)+"pcs":counts.size?"选择异常类型后自动带入当班数量":"本期暂无已保存的不良";
    };
    if(prior){
      place.value=prior.place;
      first.value=prior.found;
      firstShift.value=prior.first.slice(-2);
      picker(select);
      const sourceNote=make("small");panel.append(sourceNote);
      if(counts.has(prior.name)){
        select.value=prior.name;
        previous.value=prior.total;
        sourceNote.textContent="已带入对班播报 · "+prior.day+" · "+prior.name+"。请核对本班数据。";
      }else{
        sourceNote.textContent="本期未找到「"+prior.name+"」，未带入往期数量。请核对后重新合算。";
      }
      for(const control of [select,place,first,firstShift]){
        control.addEventListener("change",()=>{previous.value="";sourceNote.textContent="跟踪条件已变更，请重新核对往期数量。"});
      }
    }
    select.onchange=shift.onchange=update;
    output=()=>followText(date.textContent,place.value,select.value,first.value,firstShift.value,Number(previous.value),counts.get(select.value));
  }else{
    panel.append(make("h3","一、返工类型汇总"),make("small","当班取本期已保存数据。手动修改只影响本次交接内容。"));
    const dirt="负极焊接区脏污",rust="扣边生锈";
    const work=[dirt,rust].map(name=>{
      const grid=make("div");grid.className="shiftGrid";
      panel.append(make("b",name),grid);
      const inputs=["待处理总数","当班总数","已处理 OK","已处理 NG"].map((label,i)=>field(grid,label,qty(i===1?counts.get(name)||0:0)));
      return [name,...inputs];
    });
    const syncDirt=editable(work[0][2]);
    const hint=make("small"),issues=make("div");
    function addIssue(){
      const box=make("div"),select=make("select"),n=qty();
      box.className="shiftIssue";select.required=true;
      select.add(new Option("请选择当班批量不良",""));
      picker(select);
      const sync=editable(n);
      const show=()=>sync(counts.get(select.value)||0);
      select.onchange=()=>{delete n.dataset.edited;show()};
      field(box,"不良名称",select);field(box,"当班数量（pcs）",n);
      box.append(button("移除",()=>{entries.delete(box);box.remove();invalidate()}));
      entries.set(box,{select,n,show});issues.append(box);invalidate();
    }
    panel.append(hint,make("h3","二、当班批量问题汇总"),make("small","选择当班不良，可添加多项，累计数量留空。没有批量问题时移除所有项。"),issues,button("＋ 添加批量问题",addIssue));
    update=()=>{
      hint.textContent="盖板/扣边生锈合计 "+(counts.get("盖板/扣边生锈")||0)+" 件，扣边生锈请单独填写。";
      syncDirt(counts.get(dirt)||0);
      date.textContent=handoverDate(Date.now());
      for(const e of entries.values()){picker(e.select);e.show()}
    };
    output=()=>handoverText(date.textContent,place.value,work.map(([name,...a])=>[name,...a.map(x=>Number(x.value))]),
      [...entries.values()].map(({select,n})=>[select.value,Number(n.value)]));
    if(counts.size)queueMicrotask(()=>{if(current())addIssue()});
  }
  preview.readOnly=true;preview.rows=tracking?8:14;preview.setAttribute("aria-label",title+"预览");
  const copy=button("复制"+title,async()=>{
    try{await navigator.clipboard.writeText(preview.value);status.textContent="已复制，可直接粘贴。"}
    catch{preview.focus();preview.select();status.textContent="请长按选中文本复制。"}
  });
  function invalidate(){preview.hidden=copy.hidden=true;preview.value="";status.textContent=""}
  panel.oninput=panel.onchange=invalidate;
  const generate=button("生成"+title,async()=>{
    invalidate();
    const valid=()=>[...panel.querySelectorAll("input,select")].every(input=>input.reportValidity());
    if(!valid())return;
    generate.disabled=true;
    try{
      const latest=await load();
      if(!current())return;
      const changed=counts.size!==latest.size||[...latest].some(([k,v])=>counts.get(k)!==v);
      counts=latest;update();
      if(changed){status.textContent="本期数据已更新，请核对后重新生成。";return}
      if(!valid())return;
      const names=[...entries.values()].map(e=>e.select.value);
      if(new Set(names).size!==names.length){status.textContent="请移除重复的不良名称。";return}
      preview.value=output();
      preview.hidden=copy.hidden=false;
    }catch{status.textContent="同步失败，请重试。"}finally{generate.disabled=false}
  });
  panel.append(generate,status,preview,copy);
  update();invalidate();
};
