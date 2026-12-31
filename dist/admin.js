"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=n=>n==null||!Number.isFinite(n)?"—":n.toLocaleString("en-US",{maximumFractionDigits:2});
const sum=(list,f)=>list.reduce((s,x)=>s+(f(x)||0),0);
const pct=(n,d)=>d?(100*n/d).toFixed(2)+"%":"—";
const ppm=(n,d)=>d?Math.round(n*1e6/d):null;
const day=t=>new Date(t).toISOString().slice(0,10);
const clock=t=>new Date(Number(t)+28800000).toISOString().slice(0,19).replace("T"," ");
const shift=(date,n)=>day(Date.parse(date)+86400000*n);
const beijingToday=()=>day(Date.now()+28800000);
const labels=["数据概览","历史归档","不良分析","线体分析","区域分析","条码追溯","报表导出","权限管理"];
const paths=["M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z","M3 4h18v4H3z M5 8v12h14V8 M10 12h4","M4 20V9m7 11V4m7 16v-7","m2 8 10-5 10 5-10 5z M2 12l10 5 10-5M2 16l10 5 10-5","M12 22S4 14 4 9a8 8 0 0 1 16 0c0 5-8 13-8 13 M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0","M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M7 8v8m4-8v8m3-8v8m3-8v8","M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5","M12 2 4 5v7q0 6 8 10 8-4 8-10V5z M8 11l3 3 5-6","M3 12l6 6L21 5","M12 3 2 21h20zM12 10v4m0 3v.2"];
const icon=(i,color="currentColor")=>'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="'+color+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[i]+'"/></svg>';
const button=(text,action,value="",cls="link")=>'<button class="'+cls+'" data-act="'+action+'" data-val="'+esc(value)+'">'+esc(text)+'</button>';
const empty=(text="所选范围没有归档记录")=>'<div class="empty">'+esc(text)+'</div>';
const table=(head,rows)=>rows.length?'<div class="scroll"><table><thead><tr>'+head.split(" ").map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':empty();
const card=(title,html,extra="")=>'<article><div class="row"><h2>'+esc(title)+'</h2><div class="push">'+extra+'</div></div>'+html+'</article>';
let me,page=0,range=0,mode=0,days=[],previous=[],items=[],ticket=0,detailTicket=0,detailArgs={},detailPage=0,timer;
let single=true,selectedDay=beijingToday();
function settings(){
  const from=single?selectedDay:$("from").value,to=single?selectedDay:$("to").value;
  if(from&&to&&from>to)throw Error("开始日期不能晚于结束日期");
  return {from,to,direction:$("direction").value};
}
function showMode(one){
  single=one;
  for(const [id,active] of [["singleMode",one],["rangeMode",!one]]){
    $(id).classList.toggle("active",active);
    $(id).setAttribute("aria-pressed",String(active));
  }
  $("dayPicker").hidden=!one;
  $("spanDates").hidden=$("periods").hidden=one;
  $("beforeTo").hidden=one;
  $("beforeFrom").value="";
  $("compare").disabled=!one&&range===5;
}
function selectDay(value){
  selectedDay=value||selectedDay;
  $("chosenDay").value=selectedDay;
  $("dayBack").disabled=selectedDay<="0001-01-01";
  $("dayNext").disabled=selectedDay>="9999-12-31";
  showMode(true);
  return reload();
}
$("chosenDay").max="9999-12-31";
$("chosenDay").min="0001-01-01";
$("chosenDay").onchange=e=>selectDay(e.target.validity.valid?e.target.value:selectedDay);
$("dayBack").onclick=()=>selectDay(shift(selectedDay,-1));
$("dayNext").onclick=()=>selectDay(shift(selectedDay,1));
$("goToday").onclick=()=>selectDay(beijingToday());
$("singleMode").onclick=()=>selectDay(selectedDay);
$("rangeMode").onclick=()=>{showMode(false);reload()};
async function api(route,params={},body){
  const token=sessionStorage.getItem("quality-session-v2");
  const r=await fetch("/api/admin/"+route+"?"+new URLSearchParams(params),{cache:"no-store",method:body?"POST":"GET",
    headers:{...(token?{Authorization:"Bearer "+token}:{}),"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
  if(!r.ok)throw Error(({401:"请先登录品质工作台，再从主页进入管理中心。",403:"当前账号没有此权限。",409:"数据已被更新，请刷新后核对。",400:"请核对填写内容。",413:"导出超过 5 万行，请缩短日期范围。"})[r.status]||"读取失败，请刷新重试。");
  return route==="excel"?r.blob():r.json();
}
function notice(msg){
  const tip=$("tip");($("modal").open?$("modal"):document.body).append(tip);
  tip.hidden=false;tip.textContent=msg;clearTimeout(timer);timer=setTimeout(()=>tip.hidden=true,3600);
}
function setRange(i){
  const today=beijingToday();
  showMode(false);
  range=i;$("beforeFrom").value="";
  if(i!==4){
    $("from").value=[shift(today,-6),shift(today,-14),shift(today,-29),today.slice(0,8)+"01","", "",today,shift(today,-1),shift(today,-((new Date(today).getUTCDay()+6)%7)),shift(shift(today.slice(0,8)+"01",-1).slice(0,8)+"01",0)][i];
    $("to").value=i===5?"":i===7?shift(today,-1):i===9?shift(today.slice(0,8)+"01",-1):today;
  }
  $("periods").innerHTML=["近7天","近15天","近30天","本月","自定义","全部","今日","昨日","本周","上月"].map((v,j)=>button(v,"period",j,j===i?"active":"")).join("");
  if(i===5)$("compare").checked=false;
  $("compare").disabled=i===5;
}
function aggregate(list){
  const total=sum(list,x=>x.total),missing=list.filter(x=>x.good==null).length;
  const input=missing||!list.length?null:sum(list,x=>x.input);
  const good=input==null?null:sum(list,x=>x.good);
  const film=sum(list,x=>x.film),shell=sum(list,x=>x.shell);
  return {total,missing,input,good,film,shell,rate:ppm(total,input),yield:input?100*good/input:null};
}
function delta(a,b,bad=false){
  if(!$("compare").checked)return "";
  const v=b&&a!=null?(a-b)/b:null;
  return '<small class="'+(bad&&v?(v>0?"bad":"good"):"")+'">对比期 '+fmt(b)+(v==null?"":" · "+(v>0?"+":"")+(100*v).toFixed(1)+"%")+'</small>';
}
function tiles(){
  const a=aggregate(days),b=aggregate(previous);
  return '<div class="tiles">'+["累计投入","良品翻包","不良总数","综合不良率","良率"].map((title,i)=>{
    const k=["input","good","total","rate","yield"][i],v=a[k];
    return '<article><div class="row">'+icon([3,8,9,2,7][i],["#4384ff","#179d68","#e85155","#1264ea","#179d68"][i])+title+'</div><div class="num '+(i===3?"accent":"")+'">'+(i===4&&v!=null?v.toFixed(2)+"%":fmt(v))+(i===3&&v!=null?' <span class="unit">PPM</span>':"")+'</div>'+delta(v,previous.length?b[k]:null,i===3)+'</article>';
  }).join("")+'</div>';
}
function trend(){
  const groups=new Map();
  for(const d of days){if(!groups.has(d.date))groups.set(d.date,[]);groups.get(d.date).push(d)}
  const data=Array.from(groups,([date,rows])=>({date,...aggregate(rows)})).sort((a,b)=>a.date.localeCompare(b.date));
  if(!data.length)return empty();
  const w=Math.max(540,Math.min(4000,110+data.length*44)),step=(w-115)/data.length;
  const scale=k=>Math.max(5,...data.map(d=>Math.ceil((d[k]||0)/5)*5))*1.1;
  const max=scale("input"),high=scale("rate");
  const y=(n,m)=>225-190*n/m;
  let grid="",bars="",lines="",dots="",last=null;
  for(let i=0;i<=5;i++){
    const h=225-i*38;
    grid+='<path d="M64 '+h+'H'+(w-51)+'" stroke="#dbe3ed" stroke-dasharray="3 4"/><text x="57" text-anchor="end" y="'+(h+4)+'">'+fmt(Math.round(max*i/5))+'</text><text x="'+(w-45)+'" y="'+(h+4)+'">'+fmt(Math.round(high*i/5))+'</text>';
  }
  data.forEach((d,i)=>{
    const x=64+step*(i+.5),a=y(d.input,max),b=y(d.rate,high);
    bars+='<rect x="'+(x-step*.31)+'" y="'+a+'" width="'+step*.62+'" height="'+(225-a)+'" rx="4" fill="url(#bars)"/>';
    if(d.rate!=null&&last)lines+='<path d="M'+last+' L'+x+' '+b+'" stroke="#1768f5" stroke-width="2.5"/>';
    last=d.rate==null?null:x+" "+b;
    const info=d.date+" · 投入 "+fmt(d.input)+" · 不良 "+fmt(d.total)+" · "+fmt(d.rate)+" PPM";
    dots+='<g tabindex="0" role="button" aria-label="'+info+'" data-act="date" data-val="'+d.date+'"><title>'+info+'</title>'+
      (d.rate!=null?'<circle cx="'+x+'" cy="'+b+'" r="4" fill="white" stroke="#1768f5" stroke-width="2"/>':'<text text-anchor="middle" x="'+x+'" y="210">—</text>')+
      (i%Math.max(1,Math.ceil(42/step))===0?'<text x="'+x+'" y="249" text-anchor="middle">'+d.date.slice(5).replace("-","/")+'</text>':"")+
      '<rect class="hit" x="'+(x-step/2)+'" y="8" height="245" width="'+step+'" fill="transparent"/></g>';
  });
  return '<div class="row muted"><span style="color:#5595ed">▰ 投入量（件）</span><span class="accent">━○━ 不良率（PPM）</span></div><div class="scroll"><svg class="chart" style="min-width:'+Math.max(w*.9,490)+'px" viewBox="0 0 '+w+' 265"><defs><linearGradient id="bars" x2="0" y2="1"><stop stop-color="#91bfff"/><stop offset="1" stop-color="#e2efff"/></linearGradient></defs>'+grid+bars+lines+dots+'</svg></div><small>按首条有效日志日期合并（北京时间） · 点击日期查看明细 · 缺少投入时留空</small>';
}
function ranking(full=false){
  const a=aggregate(days),b=aggregate(previous);
  const data=items.map(([name],i)=>({i:i+1,name,n:sum(days,d=>d.counts[i]),old:sum(previous,d=>d.counts[i])})).filter(x=>x.n||x.old).sort((a,b)=>b.n-a.n);
  if(full)return table("不良项 件数 不良占比 整体PPM贡献 操作",data.map(x=>[esc(x.i+" · "+x.name),fmt(x.n)+delta(x.n,x.old),pct(x.n,a.total),fmt(ppm(x.n,a.input))+delta(ppm(x.n,a.input),ppm(x.old,b.input),true),button("查看条码","item",x.i)]));
  if(mode&&!a.input)return empty("请先补齐良品翻包数，才能计算 PPM");
  return data.filter(x=>x.n).slice(0,10).map((x,i)=>'<button class="bar" data-act="item" data-val="'+x.i+'"><small>'+(i+1)+'</small><span title="'+esc(x.name)+'">'+esc(x.name)+'</span><i><b style="width:'+100*x.n/data[0].n+'%"></b></i><strong>'+fmt(mode?ppm(x.n,a.input):x.n)+'</strong></button>').join("")||empty("暂无不良记录");
}
function archive(full){
  return card(full?"历史归档":"每日归档明细",table("归属日 出货方向 投入量 良品翻包 蓝膜 壳体 其他 不良总数 不良率(PPM) 操作",(full?days:days.slice(0,5)).map(d=>[
    d.date+'<br><small class="muted">'+clock(d.closed_at).slice(5,16)+' 归档</small>' ,'<span class="chip">'+esc(d.report.values.direction||"未填")+'</span>',fmt(d.input),fmt(d.good),fmt(d.film),fmt(d.shell),fmt(d.total-d.film-d.shell),fmt(d.total),fmt(ppm(d.total,d.input)),button("查看明细","id",d.id)+(me.level==="owner"?button(d.good==null?"补录":"编辑","edit",d.id):"")
  ])),full?"":button("查看全部 ›","nav",1));
}
function breakdown(key){
  const names=key==="lines"?["黑箱线体","正常线体","未分类"]:["翻包","中心库","待确认"];
  const total=aggregate(days).total;
  return card(key==="lines"?"线体不良分布":"区域不良分布",table("来源 全部不良 蓝膜 壳体 其他 占全部不良 操作",names.map(n=>{
    const v=k=>sum(days,d=>d[key][n]?.[k]);
    return [n,fmt(v("total")),fmt(v("film")),fmt(v("shell")),fmt(v("other")),pct(v("total"),total),button("查看条码",key==="lines"?"line":"area",n)];
  }))+'<small>占比以所选范围全部不良为分母。未单独录入各来源投入量。</small>')+
  (key==="lines"?card("14.1 点状破损 · 线体对比",table("线体 点状总数 单点 密集 线状 其余历史及未分类",names.map(n=>{
    const p=days.map(d=>d.lines[n]?.points||{}),all=sum(p,x=>sum(Object.values(x),v=>v)),nums=["单点","密集","线状"].map(k=>sum(p,x=>x[k]));
    return [n,fmt(all),...[...nums,all-sum(nums,v=>v)].map(v=>fmt(v)+" · "+pct(v,all))];
  }))) : "");
}
function reports(){
  return card("过杀与漏杀明细",table("归属日 过杀数 过杀抽检数 过杀PPM 点状放行(件) 漏杀数 漏杀抽检数 漏杀PPM 开班速率 装箱速率",days.map(d=>{
    const v=d.report.values,m=v.miss?+v.miss:null,s=m==null||d.good==null?null:d.good/(v.direction==="欧洲"?2:1)+m;
    return [d.date,...(d.missing?["未填全","—","—"]:[fmt(d.over),fmt(d.total+d.over),fmt(ppm(d.over,d.total+d.over))]),fmt(d.released),fmt(m),fmt(s),fmt(ppm(m,s)),esc(v.start||"—"),esc(v.pack||"—")];
  })));
}
function render(){
  const a=aggregate(days);
  const warning=a.missing?'<div class="warn">'+a.missing+' 期缺少良品翻包数。投入、良率和 PPM 暂不汇总，件数包含所有归档。'+button("查看归档","nav",1)+'</div>':"";
  const summary=tiles()+warning+(days.length?'<div class="row muted">蓝膜 '+fmt(a.film)+' 件 · '+fmt(ppm(a.film,a.input))+' PPM　 壳体 '+fmt(a.shell)+' 件 · '+fmt(ppm(a.shell,a.input))+' PPM</div>':"");
  const extra='<div class="seg">'+["件数","PPM"].map((s,i)=>button(s,"mode",i,i===mode?"active":"")).join("")+'</div>';
  const kinds=items.flatMap(([name],i)=>{
    const obj={};
    for(const d of days)for(const [kind,n] of Object.entries(d.types[i+1]||{}))obj[kind]=(obj[kind]||0)+n;
    return Object.entries(obj).map(([k,n])=>[esc(name),esc(k),fmt(n),pct(n,sum(days,d=>d.counts[i])),button("查看条码","kind",JSON.stringify({item:i+1,kind:k}))]);
  });
  $("content").innerHTML=(!days.length?card("当前筛选",empty("所选日期暂无归档数据，请确认是否已归档")+button("查看全部归档","period",5)):
    page===0?summary+'<div class="two">'+card("投入与不良率趋势",trend())+card("不良项目 TOP10",ranking(),extra)+'</div>'+archive(false)+reports():
    page===1?warning+archive(true)+reports():
    page===2?summary+card("不良项目分析",ranking(true))+card("子分类明细",table("不良项 子分类 件数 占父项 操作",kinds)):
    page===3?breakdown("lines"):page===4?breakdown("areas"):
    card("Excel 报表",'<p>按所选日期与出货方向导出归档汇总和条码明细，包含无码补录。</p><br>'+button("下载 Excel","export","","blue"))+archive(true))+
    (days.length?'<div class="row muted">'+days.length+' 期归档 · 包含无码补录 · 综合 PPM = 不良合计 ÷ 投入合计 × 1,000,000 '+button("筛选明细","detail")+'</div>':"");
}
const canExport=()=>["owner","export"].includes(me.level);
async function load(){
  const seq=++ticket;
  $("heading").textContent=labels[page];
  $("filters").hidden=[5,7].includes(page);
  $("export").hidden=!canExport()||$("filters").hidden;
  $("compare").parentElement.hidden=![0,2].includes(page);
  $("nav").innerHTML=labels.map((l,i)=>i===7&&me.level!=="owner"||i===6&&!canExport()?"":'<button class="'+(page===i?"active":"")+'" data-act="nav" data-val="'+i+'">'+icon(i)+l+'</button>').join("");
  $("content").innerHTML=empty("正在读取…");
  if(page===5){
    $("content").innerHTML=card("条码追溯",'<form id="trace"><input name="code" style="width:min(360px,100%)" placeholder="输入完整电芯条码" required maxlength="256"><button class="blue">查询全部历史</button></form><div id="hits" class="muted">查询本期和已归档电芯，不受日期筛选限制。</div>')+batchPanel();
    initBatch();
    return;
  }
  if(page===7){
    const a=await api("access");if(seq!==ticket)return;
    $("content").innerHTML=card("后台访问权限",'<p class="muted">仅宁欣可补录归档和分配权限。只读可查看归档条码与备注，不改变现场工作台权限。</p><form id="grant" data-version="'+a.version+'">'+a.users.map(u=>'<label>'+esc(u)+'<select name="'+esc(u)+'">'+options([["","无权限"],["read","只读"],["export","查看及导出"]],a.values[u])+'</select></label>').join("")+'<button class="blue">保存权限</button></form>')+card("最近操作",table("时间 操作人 操作 版本",a.log.map(([t,n,a,v])=>[clock(t),esc(n),esc(a),v])));
    return;
  }
  const p=settings();
  if(single)$("beforeTo").value=$("beforeFrom").value;
  if(!p.from||!p.to)$("compare").checked=false;
  const compare=$("compare").checked&&[0,2].includes(page);
  $("compareRange").hidden=!compare;
  if(compare&&(!$("beforeFrom").value||!$("beforeTo").value)){
    $("beforeFrom").value=shift(p.from,-1-(Date.parse(p.to)-Date.parse(p.from))/86400000);
    $("beforeTo").value=shift(p.from,-1);
  }
  const start=$("beforeFrom").value,end=$("beforeTo").value;
  if(compare&&start>end)throw Error("请检查对比日期");
  const res=await api("summary",{...p,from:compare&&start<p.from?start:p.from,to:compare&&end>p.to?end:p.to});
  if(seq!==ticket)return;
  items=res.items;days=res.days.filter(d=>d.date>=p.from&&(!p.to||d.date<=p.to));
  previous=compare?res.days.filter(d=>d.date>=start&&d.date<=end):[];
  render();
}
async function reload(){
  try{await load()}catch(e){$("content").textContent=e.message}
}
function options(pairs,val){
  return pairs.map(([k,v])=>'<option value="'+esc(k)+'" '+(String(k)===String(val)?"selected":"")+'>'+esc(v)+'</option>').join("");
}
function modal(title,html){
  $("title").textContent=title;$("body").innerHTML=html;
  if(!$("modal").open)$("modal").showModal();
}
async function detail(args={},idx=0){
  const seq=++detailTicket;
  detailArgs=args;detailPage=idx;
  const params={...settings(),...args};
  const data=await api("detail",{...params,page:idx});
  if(seq!==detailTicket)return;
  const select=(key,label,list)=>'<select name="'+key+'" aria-label="'+label+'">'+options([["",label],...list],args[key])+'</select>';
  const fields=select("item","全部不良项",items.map(([n],i)=>[i+1,(i+1)+" "+n]))+
    select("line","全部线体",["正常线体","黑箱线体","未分类"].map(n=>[n,n]))+
    select("area","全部区域",["翻包","中心库","待确认"].map(n=>[n,n]))+
    '<input name="person" placeholder="录入人" value="'+esc(args.person)+'"><input name="lot" placeholder="刻码批次，如 GBG" maxlength="3" value="'+esc(args.lot)+'">';
  const pagination='<div class="row">'+data.matched+' 行 · 第 '+(idx+1)+' 页 '+(idx?button("上一页","prev"):"")+(data.matched>(idx+1)*100?button("下一页","next"):"")+(canExport()?button("导出筛选明细","filtered"):"")+'</div>';
  modal("归档明细"+(args.kind?" · "+args.kind:""),'<form id="filter">'+fields+'<button class="blue">筛选</button>'+button("重置","clear")+'</form>'+pagination+
    table("归属日 录入人 区域 线体 不良项 子分类 条码 件数 录入时间 备注 轮次",data.rows.map(([date,id,n,a,l,item,k,c,count,t,note])=>[date,...[n,a,l,item,k].map(esc),c?button(c,"trace",c):"—",count,clock(t),esc(note),esc(id)])));
}
function batchPanel(){
  return card("批量查询",`<p class="muted">粘贴 Excel 多行多列，或用空格、逗号、分号分隔。查询本期和全部归档。</p>
    <form id="batch"><textarea name="codes" rows="5" required aria-label="批量条码" spellcheck="false" placeholder="在这里粘贴电芯条码"></textarea>
    <small id="batchCount">最多 5,000 条</small><button type="reset">清空</button><button class="blue">批量查询</button></form>
    <section id="batchResult"></section>`);
}
const splitCodes=s=>s.toUpperCase().split(/[\s,，、;；]+/).filter(Boolean);
function initBatch(){
  const f=$("batch"),input=f.elements.codes,out=$("batchResult");
  let version=0;
  f.onreset=input.oninput=e=>{
    version++;
    const codes=e.type==="reset"?[]:splitCodes(input.value);
    $("batchCount").textContent=codes.length?codes.length+" 条 · 去重后 "+new Set(codes).size+" 条":"最多 5,000 条";
    out.replaceChildren();
    f.querySelector(".blue").disabled=false;
  };
  f.onsubmit=async e=>{
    e.preventDefault();
    const codes=splitCodes(input.value),unique=[...new Set(codes)],seq=++version;
    if(!codes.length||codes.length>5000||codes.some(c=>c.length>256)){
      out.textContent="请粘贴 1 至 5,000 条条码，每条最多 256 个字符。";return;
    }
    const found=new Map(),submit=f.querySelector(".blue");
    submit.disabled=true;
    try{
      for(let i=0;i<unique.length;i+=40){
        out.textContent="正在查询 "+i+" / "+unique.length;
        const hits=await api("trace",{},{codes:unique.slice(i,i+40)});
        if(seq!==version||!f.isConnected)return;
        for(const r of hits){
          if(!found.has(r.code))found.set(r.code,[]);
          found.get(r.code).push(r);
        }
      }
      const seen=new Set(),rows=[];
      codes.forEach((code,i)=>{
        const hits=found.get(code)||[],dup=seen.has(code)?"重复输入 · ":"";
        seen.add(code);
        const state=dup+(hits.length>1?hits.length+" 条记录":hits.length?"已查到":"未查到");
        const base=[i+1,code,state,code.slice(14,17)];
        if(!hits.length)rows.push([...base,...Array(9).fill("")]);
        for(const r of hits)rows.push([...base,r.date,r.item,r.kind,r.person,r.area,r.line,clock(r.time),r.note,r.id]);
      });
      const head="序号 条码 状态 批次 归属日 不良项 子分类 录入人 区域 线体 扫码或录入时间 备注 轮次";
      let page=0;
      function draw(){
        const start=page*100;
        out.innerHTML='<div class="row"><b>已查到 '+found.size+' 码 · 未查到 '+(unique.length-found.size)+' 码 · 重复输入 '+(codes.length-unique.length)+' 条</b>'+
          (canExport()?'<button id="copyBatch">复制全部结果</button>':'')+'</div>'+
          table(head,rows.slice(start,start+100).map(row=>row.map((v,j)=>j===1&&found.has(v)?button(v,"trace",v):esc(v||"—"))))+
          '<div class="row"><button id="batchPrev">上一页</button>第 '+(page+1)+' / '+Math.ceil(rows.length/100)+' 页 · '+rows.length+' 行<button id="batchNext">下一页</button></div>';
        $("batchPrev").disabled=!page;$("batchNext").disabled=start+100>=rows.length;
        $("batchPrev").onclick=()=>{page--;draw()};
        $("batchNext").onclick=()=>{page++;draw()};
        if(canExport())$("copyBatch").onclick=async()=>{
          const cell=x=>String(x??"").replace(/[\t\r\n]/g," ").replace(/^(?=\s*[=+@-])/,"'");
          try{
            await navigator.clipboard.writeText([head.split(" "),...rows].map(row=>row.map(cell).join("\t")).join("\n"));
            notice("已复制 "+rows.length+" 行，可粘贴到 Excel");
          }catch{notice("复制失败，请允许浏览器访问剪贴板")}
        };
      }
      draw();
    }catch(err){if(seq===version)out.textContent="查询未完成。"+err.message}
    finally{if(seq===version)submit.disabled=false}
  };
}
async function trace(code){
  const result=await api("trace",{code});
  modal("条码追溯 · "+code, result.length?result.map(r=>card(r.date+" · "+r.item,table("扫码或录入时间 人员 区域 线体 分类 备注",[[clock(r.time),...[r.person,r.area,r.line,r.kind,r.note].map(esc)]])+
    (r.edits.length?"<h3>所属轮次操作记录</h3>"+table("时间 操作人 操作",r.edits.map(x=>[clock(x.changed_at),esc(x.actor),esc(x.action)])):""))).join(""):empty("当前有效记录和归档中未找到该条码"));
}
function edit(id){
  const d=days.find(d=>d.id===id),v=d.report.values;
  modal("归档补录 · "+d.date,'<p>不良总数 '+fmt(d.total)+' 件 · 保存后重新计算投入和 PPM，原始扫码记录保留。</p><form id="edit" data-id="'+esc(id)+'"><label>出货方向<select name="direction" required>'+options([["","请选择"],["欧洲","欧洲"],["BBA","BBA"]],v.direction)+'</select></label>'+
    ["good","miss","start","pack"].map((k,i)=>'<label>'+["良品翻包数","漏杀数","开班速率","装箱速率"][i]+'<input inputmode="'+(i<2?"numeric":"decimal")+'" name="'+k+'" value="'+esc(v[k])+'" '+(i===0?"required":"")+'></label>').join("")+'<button class="blue">保存本期</button></form>');
}
async function download(args={}){
  notice("正在生成 Excel…");
  const params={...settings(),...args};
  const label=params.from===params.to?params.from||"全部":(params.from||"起始")+"至"+(params.to||"最新");
  const blob=await api("excel",params);
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="G11-品质归档-"+label+".xlsx";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  notice("已生成报表");
}
async function act(action,v){
  if(action==="nav"){page=+v;return reload()}
  if(action==="period"){setRange(+v);if(+v===4)$("from").focus();return reload()}
  if(action==="mode"){mode=+v;return render()}
  if(action==="edit")return edit(v);
  if(action==="trace")return trace(v);
  if(action==="date")return detail({from:v,to:v});
  if(action==="kind")return detail(JSON.parse(v));
  if(action==="detail")return detail();
  if(action==="prev"||action==="next")return detail(detailArgs,detailPage+(action==="next"?1:-1));
  if(action==="clear")return detail(Object.fromEntries(Object.entries(detailArgs).filter(([k])=>["id","from","to"].includes(k))));
  if(action==="filtered"||action==="export")return download(action==="filtered"?detailArgs:{});
  return detail({[action]:v});
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-act]");if(!b)return;
  e.preventDefault();act(b.dataset.act,b.dataset.val).catch(e=>notice(e.message));
});
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.matches("g[data-act]"))act("date",e.target.dataset.val).catch(e=>notice(e.message))});
document.addEventListener("submit",async e=>{
  e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f));
  try{
    if(f.id==="batch")return;
    if(f.id==="trace")return await trace(v.code.trim());
    if(f.id==="filter"){
      const p={...detailArgs,...v};if(+p.item!==+detailArgs.item)delete p.kind;
      return await detail(p);
    }
    if(f.id==="edit"){
      const id=f.dataset.id,version=days.find(d=>d.id===id).report.version;
      await api("report",{id},{version,values:v});$("modal").close();
    }
    if(f.id==="grant")await api("access",{},{version:+f.dataset.version,values:Object.fromEntries(Object.entries(v).filter(([,s])=>s))});
    notice("已保存");await reload();
  }catch(e){notice(e.message)}
});
$("close").onclick=()=>$("modal").close();
$("refresh").onclick=()=>reload();
$("export").onclick=()=>download().catch(e=>notice(e.message));
for(const k of ["from","to","direction","compare","beforeFrom","beforeTo"])$(k).onchange=()=>{if(k==="from"||k==="to")setRange(4);reload()};
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
api("me").then(r=>{
  if(!r.level)throw Error("此账号尚未获得后台访问权限，请联系宁欣。");
  me=r;$("user").innerHTML='<strong>'+esc(me.name)+'</strong> · '+({owner:"管理员",read:"只读",export:"查看及导出"})[me.level];
  $("filters").hidden=false;setRange(0);return selectDay(beijingToday());
}).catch(e=>{$("content").innerHTML=card("品质管理中心",esc(e.message)+' <a href="/">返回工作台</a>')});
