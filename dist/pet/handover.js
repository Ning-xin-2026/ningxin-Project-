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
// 交接报本班结束累计。同班重报只取班前基数，避免重复加当班。
function shiftTotal(previous,n){
  if([previous,n].some(v=>String(v).trim()===""||!Number.isSafeInteger(Number(v))||Number(v)<0))return null;
  const total=Number(previous)+Number(n);
  return Number.isSafeInteger(total)?total:null;
}
function handoverBase(r,info){
  if(!r?.found||r.closed||r.date>info.date||(r.date===info.date&&r.shift==="夜班"&&info.shift==="白班"))return null;
  const v=r.date===info.date&&r.shift===info.shift?r.a:r.total;
  return Number.isSafeInteger(v)&&v>=0?v:null;
}
function handoverText(date,place,work,issues){
  const blocks=work.map(([name,pending,current,ok,ng])=>{
    const short=name==="负极焊接区脏污"?"脏污":name;
    return [name+"待处理总数："+pending+"pcs",name+"当班总数："+current+"pcs",
      short+"已处理OK："+ok+"pcs",short+"已处理NG："+ng+"pcs"].join("\n");
  });
  return [date+"  "+place,"一、返工类型汇总",blocks.join("\n\n"),"",
    "二、当班批量问题汇总：",issues.length?issues.map(([name,n,previous],i)=>
      (i+1)+"."+name+"-累计数量"+shiftTotal(previous,n)+"pcs-当班数量"+n+"pcs").join("\n"):"无"].join("\n");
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
  const [year,m,d]=first.split("-");
  const showYear=date.includes("年");
  return ["❌批量问题持续跟踪❌","日期："+date+" （"+place+"）","异常类型："+name,
    "发现批量日期："+(showYear?year+"年":"")+Number(m)+"月"+Number(d)+"日"+shift,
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
    periodRows=await res.json();
    return handoverCounts(periodRows);
  }
  let counts,periodRows=[];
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
  const alert=make("p");
  alert.className="periodAlert";alert.hidden=true;alert.setAttribute("role","status");
  panel.append(date,place,alert);
  function showShift(info){
    date.textContent=info.date.slice(0,4)+"年"+info.label;
    alert.textContent=periodWarning(periodRows,info);
    alert.hidden=!alert.textContent;
  }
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
  let update,output,verify,revision=0;
  if(tracking){
    const shift=shiftPicker("当班班次",reportShift(Date.now()).shift);
    const select=make("select");select.required=true;
    select.add(new Option("请选择异常类型",""));
    field(panel,"异常类型",select);
    const modes=make("div"),note=make("small");
    modes.className="shiftGrid";
    note.setAttribute("role","status");
    const auto=button("自动",()=>switchMode(true)),manual=button("手动",()=>switchMode(false));
    modes.append(auto,manual);
    const available=["宁欣","进博","大茹","一亮","美少女","燕子"].includes(owner);
    if(available)panel.append(make("b","批量日期与往期数量"),modes,note);
    const first=field(panel,"发现批量日期",Object.assign(make("input"),{type:"date",required:true}));
    const firstShift=shiftPicker("发现时班次","白班");
    const previous=field(panel,"往期异常总数量（pcs）",qty(""));
    const n=make("b");
    panel.append(n,make("small","当班数量取本期已保存的不良数，按地点匹配往期档案。"));
    update=()=>{
      const info=reportShift(Date.now(),shift.value);
      showShift(info);first.max=info.date;
      picker(select);
      n.textContent=select.value?"当班次异常数量："+counts.get(select.value)+"pcs":counts.size?"选择异常类型后自动带入当班数量":"本期暂无已保存的不良";
    };
    let automatic=false,requestId=0,matched=null;
    function clearFields(){
      first.value=previous.value="";
      firstShift.value=automatic?"":shift.value;
    }
    // 只匹配当前地点、细分类的最新未结案记录。不把本班累计再次计入往期。
    // 生成播报只读取档案，确认保存仍在第五栏完成。
    async function lookup(recheck=false){
      const id=++requestId;
      const {date:day,shift:work}=reportShift(Date.now(),shift.value);
      const old=matched;
      matched=null;
      clearFields();
      if(!place.value||!select.value){note.textContent="请选择地点和异常类型。";return false}
      note.textContent="正在核对档案…";
      try{
        const query=new URLSearchParams({place:place.value,name:select.value});
        const res=await fetch("/api/batch-journal?"+query,{cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}});
        if(!res.ok)throw Error();
        const r=await res.json();
        if(!current()||id!==requestId)return false;
        if(!r||!r.found){note.textContent="没有匹配的在跟档案，请切换手动填写。";return false}
        if(r.date>day||(r.date===day&&r.shift==="夜班"&&work==="白班")){
          note.textContent="档案晚于所选班次，请核对班次或手动填写。";return false;
        }
        const same=r.date===day&&r.shift===work;
        const base=handoverBase(r,{date:day,shift:work});
        if(base===null){note.textContent="档案数量无效，请手动核对。";return false}
        first.value=r.found;firstShift.value=r.first;
        previous.value=String(base);
        matched=r.seq;
        note.textContent="来源："+r.date+r.shift+(same?" · 已扣除本班新增":" · 上次累计，请核对");
        if(recheck&&old!==matched){note.textContent+="。档案有更新，请核对后重新生成。";return false}
        return true;
      }catch{
        if(id===requestId)note.textContent="读取档案失败，请点自动重试或切换手动。";
        return false;
      }
    }
    function switchMode(on){
      ++requestId;if(preview.isConnected)invalidate();
      automatic=on;
      for(const b of [auto,manual]){
        const active=(b===auto)===on;
        b.setAttribute("aria-pressed",String(active));
        b.style.background=active?"#19354b":"#fff";
        b.style.color=active?"white":"#19354b";
      }
      first.disabled=firstShift.disabled=previous.disabled=on;
      if(on)lookup();
      else{
        if(!firstShift.value)firstShift.value=shift.value;
        note.textContent="可直接修改日期、班次和往期数量，仅用于本次播报。";
      }
    }
    function conditionsChanged(){
      update();
      if(automatic)lookup();
      else{clearFields();note.textContent="条件已变更，请重新填写往期数据。"}
    }
    select.onchange=place.onchange=shift.onchange=conditionsChanged;
    verify=async()=>{
      if(automatic&&!await lookup(true))return false;
      if(!first.value||!firstShift.value||previous.value===""||!Number.isSafeInteger(Number(previous.value))||
          first.value>first.max||(first.value===first.max&&firstShift.value==="夜班"&&shift.value==="白班")){
        status.textContent="请核对发现日期、班次及往期数量。";return false;
      }
      return true;
    };
    if(prior){
      place.value=prior.place;
      picker(select);
      if(counts.has(prior.name)){
        select.value=prior.name;
        const info=reportShift(Date.now(),shift.value);
        const base=handoverBase(prior,info);
        if(base===null)note.textContent="播报晚于所选班次或数量无效，未带入，请核对。";
        else{
          first.value=prior.found;
          firstShift.value=prior.first.slice(-2);previous.value=String(base);
          const same=prior.date===info.date&&prior.shift===info.shift;
          note.textContent=prior.day+(same?" · 同班重报，已带入班前数量 ":" · 已带入上班累计 ")+base+" pcs，可手动更正。";
        }
      }else note.textContent="本期未找到「"+prior.name+"」，未带入往期数量。";
    }
    const priorHint=note.textContent;
    switchMode(available&&!prior);
    if(prior)note.textContent=priorHint;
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
    const shift=shiftPicker("当班班次",reportShift(Date.now()).shift);
    const info=()=>reportShift(Date.now(),shift.value);
    place.onchange=shift.onchange=()=>{
      showShift(info());
      for(const e of entries.values())e.lookup();
    };
    verify=async()=>{
      const ok=await Promise.all([...entries.values()].map(e=>e.check()));
      return ok.every(Boolean);
    };
    function addIssue(){
      const box=make("div"),select=make("select"),n=qty();
      box.className="shiftIssue";select.required=true;
      select.add(new Option("请选择当班批量不良",""));
      picker(select);
      const sync=editable(n);
      const previous=qty(""),total=make("b"),source=make("small");
      let request=0,auto=false;
      const calculate=()=>{
        const value=shiftTotal(previous.value,n.value);
        total.textContent=value===null?"请填写往期和当班数量":"累计数量："+value+"pcs";
      };
      const show=()=>{sync(counts.get(select.value)||0);calculate()};
      async function lookup(recheck=false){
        const id=++request;
        if(!recheck){previous.value="";auto=false;calculate()}
        if(!place.value||!select.value){source.textContent="先选地点和不良名称，再核对往期数量。";return false}
        source.textContent="正在核对往期档案…";
        let r;
        try{
          const query=new URLSearchParams({place:place.value,name:select.value});
          const res=await fetch("/api/batch-journal?"+query,{cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}});
          if(!res.ok)throw Error();
          r=await res.json();
        }catch{r=null}
        if(id!==request||!current()||!entries.has(box))return false;
        const base=handoverBase(r,info()),old=previous.value;
        auto=base!==null;
        previous.value=auto?String(base):"";
        calculate();
        source.textContent=auto?"往期取自 "+r.date+r.shift+"，可手动更正。":"无可用档案，请手填往期，首次发生填 0。";
        if(recheck&&old!==previous.value){invalidate();source.textContent+=" 往期有变化，请重新核对。";return false}
        return auto;
      }
      previous.oninput=()=>{request++;auto=false;source.textContent="已手动填写往期数量。";calculate()};
      n.addEventListener("input",calculate);
      select.onchange=()=>{delete n.dataset.edited;show();lookup()};
      field(box,"不良名称",select);field(box,"往期数量（pcs）",previous);
      box.append(source);field(box,"当班数量（pcs）",n);
      box.append(total,button("移除",()=>{entries.delete(box);box.remove();invalidate()}));
      entries.set(box,{select,n,previous,show,lookup,check:()=>auto?lookup(true):shiftTotal(previous.value,n.value)!==null});
      issues.append(box);invalidate();
    }
    panel.append(hint,make("h3","二、当班批量问题汇总"),make("small","累计数量＝往期数量＋当班数量。没有批量问题时移除所有项。"),issues,button("＋ 添加批量问题",addIssue));
    update=()=>{
      hint.textContent="盖板/扣边生锈合计 "+(counts.get("盖板/扣边生锈")||0)+" 件，扣边生锈请单独填写。";
      syncDirt(counts.get(dirt)||0);
      showShift(info());
      for(const e of entries.values()){picker(e.select);e.show()}
    };
    output=()=>handoverText(date.textContent,place.value,work.map(([name,...a])=>[name,...a.map(x=>Number(x.value))]),
      [...entries.values()].map(({select,n,previous})=>[select.value,Number(n.value),Number(previous.value)]));
    if(counts.size)queueMicrotask(()=>{if(current())addIssue()});
  }
  preview.readOnly=true;preview.rows=tracking?8:14;preview.setAttribute("aria-label",title+"预览");
  const copy=button("复制"+title,async()=>{
    try{await navigator.clipboard.writeText(preview.value);status.textContent="已复制，可直接粘贴。"}
    catch{preview.focus();preview.select();status.textContent="请长按选中文本复制。"}
  });
  function invalidate(){revision++;preview.hidden=copy.hidden=true;preview.value="";status.textContent=""}
  panel.oninput=panel.onchange=invalidate;
  const generate=button("生成"+title,async()=>{
    invalidate();
    const valid=()=>[...panel.querySelectorAll("input,select")].every(input=>input.reportValidity());
    if(!valid())return;
    const stamp=revision;
    generate.disabled=true;
    try{
      const latest=await load();
      if(!current()||stamp!==revision)return;
      const changed=counts.size!==latest.size||[...latest].some(([k,v])=>counts.get(k)!==v);
      counts=latest;update();
      if(changed){status.textContent="本期数据已更新，请核对后重新生成。";return}
      if(!valid())return;
      if(verify&&(!await verify()||stamp!==revision||!current()))return;
      const names=[...entries.values()].map(e=>e.select.value);
      if(new Set(names).size!==names.length){status.textContent="请移除重复的不良名称。";return}
      if(!alert.hidden&&!window.confirm(alert.textContent+"\n仍按本期全部已保存轮次生成播报？"))return;
      if(stamp!==revision||!current())return;
      preview.value=output();
      preview.hidden=copy.hidden=false;
    }catch{status.textContent="同步失败，请重试。"}finally{generate.disabled=false}
  });
  panel.append(generate,status,preview,copy);
  update();invalidate();
};
