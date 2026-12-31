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
  const rows=records.filter(Boolean),p=pointOverkillTotals(rows);
  return {total,top,lots,counts,over:overkillTotals(rows),released:p.翻包+p.中心库+p.待确认};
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
function overkillReport({total,over,released=0},destination,shift,now){
  const rejected=over.film+over.shell;
  const sampled=total+rejected;
  if(!sampled&&!released)return "";
  const ppm=n=>sampled?Math.round(n*1000000/sampled)+"ppm":"—";
  const day=reportShift(now,shift).label.replace(shift,"  "+shift);
  return ["G11-"+destination+"出货电芯目检过杀数据统计（目检翻包）",
    "日期："+day,
    "抽检不良总数："+sampled+"pcs",
    "抽检过杀总数: "+rejected+"pcs",
    "过杀类型",
    "绝缘膜不良过杀:"+over.film+"pcs /"+ppm(over.film),
    "壳体类不良过杀:"+over.shell+"pcs /"+ppm(over.shell),
    "总过杀率："+ppm(rejected),
    "点状放行数量："+released+"pcs（不计入过杀）"].join("\n");
}
// 与企微共用抽检分母。欧洲良品为奇数时保留半件，只在最终 PPM 取整。
function sampledGood(direction,good){
  return Number(good)/(direction==="欧洲"?2:1);
}
function missReport(direction,shift,good,miss,date){
  if(![good,miss].every(x=>/^\d+$/.test(x)&&Number.isSafeInteger(+x))||
    !/^\d{4}-\d{2}-\d{2}$/.test(date))return "";
  const total=sampledGood(direction,good)+Number(miss);
  if(!total||total>Number.MAX_SAFE_INTEGER)return "";
  const [,month,day]=date.split("-").map(Number);
  return ["G11-"+direction+"出货电芯抽检漏杀统计（目检翻包）",
    "日期: "+month+"月"+day+"日 "+shift,
    "抽检总数:"+total+"pcs",
    "漏杀总数:"+Number(miss)+"pcs",
    "漏杀率:"+Math.round(Number(miss)*1000000/total)+"PPM"].join("\n");
}
function wecomItems(counts){
  const ids=[10,11,12,13,14,15,16,17,18,19,20,0,21,1,2,3,4,5,6,7,8,9,22,0,24,25,26,27,28,0,0,35];
  return ids.map(id=>id?(counts[id-1]??0):0);
}
function wecomRow({total,counts,lots,over},direction,good,miss,start,pack){
  if(![good,miss].every(v=>/^\d+$/.test(v)&&Number.isSafeInteger(+v))||
     ![start,pack].every(v=>/^\d+(\.\d+)?$/.test(v)&&Number.isFinite(+v)))return "";
  const base=sampledGood(direction,good);
  if(!lots.length||!Number.isSafeInteger(+good+total)||!(base+Number(miss)))return "";
  const rejected=over.film+over.shell;
  const rate=(100*base/(base+Number(miss))).toFixed(2)+"%";
  // 企微第5至54列，公式列也占一个位置。
  return [lots.slice(0,2).join("/"),+good+total,+good,"","","","","",0,rate,
    total+rejected,rejected,"","",+miss,"",start,pack,...wecomItems(counts)].join("\t");
}
// 同页共享表单。归档批次、登录账号与本期各自独立，切换标签不丢输入。
const reportDrafts=new Map();
let activeOwner="",closedKey=null,boardReport,fishReport,synced=false;
// 每个归档批次一份共享表单，单独补报的漏杀草稿仍在本机隔离。
const savedFields=["direction","good","miss","start","pack"];
async function reportRequest(id,body,token){
  const res=await fetch("/api/admin/report?id="+encodeURIComponent(id),{
    method:body?"POST":"GET",cache:"no-store",keepalive:!!body,
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:body?JSON.stringify(body):undefined});
  if(!res.ok)throw Error(res.status===409?"本期或报表已变化，请刷新核对后重填":res.status===400?"请检查数量和速率格式":"报表未同步，请检查网络后重试");
  return res.json();
}
function attachReport(d,id){
  if(typeof document==="undefined"||!canWrite()||id.startsWith("miss:"))return;
  const token=sessionStorage.getItem(tokenKey);
  if(!token)return;
  d.status="读取报表中…";
  d.ready=reportRequest(id,null,token).then(data=>{
    if(reportDrafts.get(id)!==d)return;
    d.slot=data.slot;d.version=data.version;
    for(const k of savedFields)if(!d.dirty?.has(k)&&data.values[k]!=null)d[k]=data.values[k];
    d.status=data.version?"已同步 · "+data.by:"填写后自动保存";
    boardReport?.restore();fishReport?.restore?.();
  }).catch(e=>{d.status=e.message}).finally(()=>showSync(d));
}
function showSync(d){
  for(const el of document.querySelectorAll("[data-report-sync]"))if(el.report===d)el.textContent=d.status||"";
}
function queueReport(d,key){
  if(!d.ready)return;
  (d.dirty??=new Set()).add(key);
  d.status="正在保存…";showSync(d);
  clearTimeout(d.timer);
  d.timer=setTimeout(()=>saveReport(d),450);
}
async function saveReport(d){
  clearTimeout(d.timer);
  if(!d.dirty?.size)return true;
  if(d.saving){await d.saving;return d.failed?false:saveReport(d)}
  const token=sessionStorage.getItem(tokenKey);
  d.saving=(async()=>{
    await d.ready;
    const pair=[...reportDrafts].find(([,x])=>x===d);
    if(!pair||d.version==null||!token||sessionStorage.getItem(tokenKey)!==token)return false;
    const values=Object.fromEntries(savedFields.map(k=>[k,d[k]]));
    try{
      const result=await reportRequest(pair[0],{slot:d.slot,version:d.version,values},token);
      d.version=result.version;
      for(const k of d.dirty)if(d[k]===values[k])d.dirty.delete(k);
      d.status=d.dirty.size?"正在保存…":"已保存到数据库";
      return true;
    }catch(e){d.status=e.message;return false}
  })();
  const ok=await d.saving;d.saving=null;d.failed=!ok;showSync(d);
  return ok;
}
window.flushQualityReports=async()=> (await Promise.all([...reportDrafts.values()].map(saveReport))).every(Boolean);
window.addEventListener?.("pagehide",()=>window.flushQualityReports());
function reportDraft(id=""){
  if(activeOwner!==username){
    boardReport=null;fishReport=null;
    activeOwner=username;reportDrafts.clear();closedKey=null;synced=false;
  }
  if(!reportDrafts.has(id)){
    const now=reportShift(Date.now());
    reportDrafts.set(id,{direction:"BBA",good:"",miss:"",start:"",pack:"",shiftKey:now.date+now.shift});
    attachReport(reportDrafts.get(id),id);
  }
  return reportDrafts.get(id);
}
function wecomStats(records,archive=false){
  const rows=records.filter(r=>r&&!r.deleted&&!r.archived);
  const stats=shipmentStats(rows);
  const counts=Array.from({length:Math.max(36,names.length)},(_,i)=>rows.reduce((s,r)=>s+(r.counts?.[i]??0),0));
  if(archive){
    const lots=new Map();
    for(const row of rows)for(const [k,n] of Object.entries(row.lots||{}))lots.set(k,(lots.get(k)||0)+n);
    stats.lots=[...lots].sort(([a,n],[b,m])=>m-n||a.localeCompare(b)).map(([k])=>k);
  }
  return {...stats,counts,total:sum(counts),uncoded:archive?0:sum(counts)-stats.total};
}
const wcHeaders=["刻码批次","投入","合格数","不良率 PPM","良率 PPM","不良总数","蓝膜不良","壳体不良","壳体待判","抽检优率","过杀抽检总数","过杀不良数","过杀率 PPM","漏杀抽检总数","漏杀数","漏杀率 PPM","开班速率","装箱速率",
  "绝缘膜划伤","绝缘膜脏污","绝缘膜气泡","绝缘膜压痕","绝缘膜破损","绝缘膜重叠区起翘褶皱","绝缘膜超出","绝缘膜重叠区翘边","绝缘膜底部褶皱","二维码模糊","绝缘膜异物","返膜异物","二维码偏移","负极焊接区划痕","负极焊接区脏污","极柱划痕","极柱凹坑","铝钉焊接","极柱残缺","绝缘片破损","R角残缺","R角划伤","盖板脏污","盖板/扣边生锈","绝缘圈泛黄变色","绝缘圈封口歪斜","盖板划伤","封口毛刺","扣边变形","HV不良","扣边划伤","负极焊接区凹坑"];
function wecomPanel(){
  const owner=username,make=boardNode;
  let current=null,history=null,id="",seq=0,ready=false,loading=false;
  const card=make("section",null,"panel wcPanel");
  const head=make("div",null,"wcHead"),copy=make("button","复制50列"),small=make("button","复制32项"),period=make("select");
  copy.type=small.type="button";copy.className="wcPrimary";
  head.append(make("h2","企微报表"),small,copy);
  period.setAttribute("aria-label","报表数据范围");
  period.add(new Option("本期 · 实时更新",""));
  const fields=make("div",null,"wcFields"),inputs={};
  const note=make("div",null,"wcNote"),status=make("div",null,"wcStatus");
  status.setAttribute("role","status");
  const scroll=make("div",null,"boardScroll"),table=make("table",null,"detailTable");
  scroll.tabIndex=0;table.setAttribute("aria-label","企微报表 05–54 列");
  const rows=["列号","字段","数值"].map(title=>{
    const row=table.insertRow();row.append(make("th",title));return row;
  });
  const cells=wcHeaders.map((name,i)=>{
    rows[0].append(make("th",String(i+5).padStart(2,"0")));
    rows[1].insertCell().textContent=name;
    return rows[2].insertCell();
  });
  scroll.append(table);
  const manual=make("textarea");manual.hidden=true;manual.readOnly=true;manual.setAttribute("aria-label","手动复制报表");
  const syncInfo=make("small");syncInfo.dataset.reportSync="";
  card.append(head,period,fields,syncInfo,note,scroll,status,manual);
  const valid=()=>username===owner&&canWrite()&&card.isConnected;
  for(const [key,title] of Object.entries({direction:"出货方向",good:"良品翻包数",miss:"漏杀数",start:"开班速率",pack:"装箱速率"})){
    const label=make("label",title),input=make(key==="direction"?"select":"input");
    if(key==="direction")for(const v of ["BBA","欧洲"])input.add(new Option(v,v));
    else{input.inputMode=["pack","start"].includes(key)?"decimal":"numeric";input.placeholder="请填写"}
    inputs[key]=input;label.append(input);fields.append(label);
    input.oninput=()=>{reportDraft(id)[key]=input.value;queueReport(reportDraft(id),key);render()};
  }
  function restore(){
    for(const [key,input] of Object.entries(inputs))input.value=reportDraft(id)[key];
    render();
  }
  function render(){
    syncInfo.report=reportDraft(id);syncInfo.textContent=syncInfo.report.status||"";
    const stats=id?history:current;
    const ok=!!stats&&(id?true:ready);
    const {direction,good,miss,start,pack}=reportDraft(id);
    const full=ok?wecomRow(stats,direction,good,miss,start,pack):"";
    const items=stats?wecomItems(stats.counts):[];
    const total=stats?.total??0,over=stats?stats.over.shell+stats.over.film:0;
    const base=sampledGood(direction,good);
    const rate=/^\d+$/.test(good)&&/^\d+$/.test(miss)&&base+(+miss)>0?(100*base/(base+(+miss))).toFixed(2)+"%":"";
    const preview=[stats?.lots.slice(0,2).join("/"),/^\d+$/.test(good)?+good+total:"",good,"公式","公式",total,sum(items.slice(0,13)),sum(items.slice(13,31)),0,rate,total+over,over,"公式","公式",miss,"公式",start,pack,...items];
    cells.forEach((cell,i)=>cell.textContent=ok?String(preview[i]??"")||"—":"—");
    const diff=total-sum(items);
    const range=id&&history?history.dateRange:"";
    note.textContent=!ok?(loading?"正在读取归档…":id?"归档读取失败，请重新选择":"等待本期同步，请稍候或刷新") :
      (id?"归档 · "+range+" ":"本期")+"不良 "+total+" 件 · 过杀 "+over+" 件 · 从「刻码批次」粘贴，公式列留空"+
      (stats.uncoded>0?" · 含无码 "+stats.uncoded+" 件":"")+
      (diff?" · 注意："+diff+" 件未映射到企微小项":"")+
      (stats.over.missing?" · "+stats.over.missing+" 轮缺过杀，仅统计已知值":"");
    copy.disabled=!full;small.disabled=!ok;
    manual.hidden=true;
    status.textContent=!ok?"":!stats.lots.length?"未识别刻码批次，可单独复制小项。":!full?"请补全有效数值，抽检分母须大于零。":"";
    return [full,items.join("\t")];
  }
  async function write(index){
    if(!valid())return;
    const value=render()[index];
    if(!value||[copy,small][index].disabled)return;
    try{await navigator.clipboard.writeText(value);status.textContent=index?"已复制 32 项":"已复制 50 列，从刻码批次粘贴"}
    catch{manual.hidden=false;manual.value=value;manual.select();status.textContent="请长按选中的数据复制"}
  }
  copy.onclick=()=>write(0);small.onclick=()=>write(1);
  async function archive(key){
    const res=await fetch("/api/wecom-archive"+(key?"?id="+encodeURIComponent(key):""),{cache:"no-store",headers:{Authorization:"Bearer "+sessionStorage.getItem(tokenKey)}});
    if(!res.ok)throw Error();
    return res.json();
  }
  period.onchange=async()=>{
    const ticket=++seq;
    id=period.value;history=null;loading=!!id;restore();
    if(!id)return;
    try{
      const data=await archive(id);
      if(ticket!==seq||owner!==username)return;
      history=wecomStats(data,true);
      const dates=data.filter(r=>Number.isFinite(r.time)).map(r=>new Date(r.time+28800000).toISOString().slice(5,10)).sort();
      history.dateRange=dates.length?dates[0]+(dates[0]===dates.at(-1)?"":" 至 "+dates.at(-1))+" 录入":"";
    }catch{if(ticket===seq)history=null}
    finally{if(ticket===seq&&owner===username){loading=false;render()}}
  };
  let listed=false;
  function list(){
    if(owner!=="宁欣"||listed)return;
    listed=true;
    archive("").then(days=>{
      if(owner!==username)return;
      for(const day of days){
        if([...period.options].some(opt=>opt.value===day.id))continue;
        const date=new Date(Number(day.closed_at)+28800000).toISOString().slice(0,19).replace("T"," ");
        period.add(new Option((day.date||date.slice(0,10))+" · "+day.pieces+" 件 · "+date.slice(5,16)+" 归档",day.id));
      }
    }).catch(()=>{listed=false;period.options[0].text="本期 · 归档列表加载失败，点此重试"});
  }
  period.onfocus=list;period.hidden=owner!=="宁欣";
  restore();list();
  return {card,owner,update(records,ok,reset=false){
    ready=ok;
    if(records)current=wecomStats(records);
    if(reset){listed=false;list()}
    if(!id){if(reset)restore();else render()}
  },restore};
}
window.mountWecom=(box,records)=>{
  reportDraft();
  if(boardReport?.owner!==username)boardReport=wecomPanel();
  box.append(boardReport.card);
  boardReport.update(records,synced);
  boardReport.restore();
};
window.wecomSync=records=>{
  if(!canWrite())return;
  reportDraft();
  synced=!!records;
  if(!records){if(boardReport?.owner===username){boardReport.card.dataset.stale="1";boardReport.update(null,false)}fishReport?.(null,false);return}
  const key=records.filter(r=>r.deleted&&!r.counts).map(r=>r.id).sort().join(",");
  const reset=closedKey!==null&&closedKey!==key;
  closedKey=key;
  if(reset)for(const k of reportDrafts.keys())if(!k||k.startsWith("miss:"))reportDrafts.delete(k);
  if(boardReport?.owner===username&&(!boardReport.card.isConnected||reset||boardReport.card.dataset.stale)){
    boardReport.update(records,true,reset);delete boardReport.card.dataset.stale;
  }
  fishReport?.(records,reset);
};
if(typeof document!=="undefined"){
  document.getElementById("logout")?.addEventListener("click",()=>{
    reportDrafts.clear();activeOwner="";closedKey=null;synced=false;
    boardReport=null;fishReport=null;
  });
  setInterval(()=>{
    if(document.hidden||!canWrite())return;
    if((!el("board").hidden&&boardReport?.card.isConnected)||(!el("fish").hidden&&fishReport))refreshShared(true);
  },10000);
}
window.openShipment=function(host){
  if(!canWrite()){host.textContent="当前账号无条码报表权限。";return}
  reportDraft();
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
  const wecom=node("button","企微报表"),wc=wecomPanel();
  wecom.type="button";
  const missed=node("button","漏杀"),miss=node("input"),date=node("input");
  const missLabel=node("label","漏杀总数（pcs）"),dayLabel=node("label","班次日期");
  missed.type="button";
  date.type="date";
  date.value=reportShift(Date.now(),shift.value).date;
  let customDate=false;
  // 本期当班和企微共用输入。补报其他班次时，只取该日期、班次的独立草稿。
  function selectedDraft(){
    const current=reportDraft();
    if(!isMiss)return current;
    const key=date.value+shift.value;
    if(current.shiftKey===key)return current;
    const draft=reportDraft("miss:"+key);
    if(!draft.initialized){draft.direction=current.direction;draft.initialized=true}
    return draft;
  }
  function restoreFields(){
    const draft=selectedDraft();
    miss.value=draft.miss;destination.value=draft.direction;good.value=draft.good;
  }
  date.oninput=()=>{customDate=true;restoreFields();render()};
  shift.onchange=()=>{
    if(!customDate)date.value=reportShift(Date.now(),shift.value).date;
    restoreFields();
    render();
  };
  miss.inputMode="numeric";
  miss.placeholder="请输入漏杀数量，没有填 0";
  miss.oninput=()=>{selectedDraft().miss=miss.value;queueReport(selectedDraft(),"miss");render()};
  dayLabel.append(date);missLabel.append(miss);
  tabs.classList.add("shipmentTabs");
  tabs.append(ranking,overkill,missed,wecom);
  const syncInfo=node("small");syncInfo.dataset.reportSync="";
  panel.append(tabs,line,dayLabel,label,missLabel,syncInfo,preview,copy,wc.card);
  let showOverkill=false,isWecom=false,isMiss=false;
  function switchTab(type){
    isWecom=type===2;showOverkill=type===1;isMiss=type===3;
    restoreFields();
    if(isWecom)wc.restore();
    render();
  }
  missed.onclick=()=>switchTab(3);
  wecom.onclick=()=>switchTab(2);
  ranking.onclick=()=>switchTab(0);
  overkill.onclick=()=>switchTab(1);
  good.oninput=()=>{selectedDraft().good=good.value;queueReport(selectedDraft(),"good");render()};
  destination.onchange=()=>{selectedDraft().direction=destination.value;queueReport(selectedDraft(),"direction");render()};
  host.replaceChildren(panel);
  let stats;
  const valid=()=>owner===username&&host.contains(panel)&&panel.isConnected;
  function render(){
    syncInfo.report=selectedDraft();syncInfo.hidden=isWecom;syncInfo.textContent=syncInfo.report.status||"";
    dayLabel.hidden=missLabel.hidden=!isMiss;
    missed.setAttribute("aria-pressed",String(isMiss));
    copy.textContent=isMiss?"复制漏杀报表":showOverkill?"复制过杀报表":"复制报表";
    label.hidden=showOverkill||isWecom;
    line.hidden=preview.hidden=copy.hidden=isWecom;
    wc.card.hidden=!isWecom;
    ranking.setAttribute("aria-pressed",String(!isWecom&&!showOverkill&&!isMiss));
    overkill.setAttribute("aria-pressed",String(showOverkill));
    wecom.setAttribute("aria-pressed",String(isWecom));
    if(isWecom)return;
    let value="";
    if(isMiss){
      value=missReport(destination.value,shift.value,good.value.trim(),miss.value.trim(),date.value);
      note.textContent=(selectedDraft()===reportDraft()?"本期共享 · ":"独立补报 · ")+(destination.value==="欧洲"?"欧洲 · 良品翻包数 ÷ 2 ＋ 漏杀总数":"BBA · 良品翻包数 ＋ 漏杀总数")+
        (value?"":"。请选择日期，填写非负整数，抽检总数须大于 0。");
    }else if(stats){
      const args=[stats,destination.value,shift.value];
      value=showOverkill?overkillReport(...args,Date.now()):shipmentText(...args,good.value.trim(),Date.now());
    }
    text.textContent=value;
    text.hidden=copy.disabled=!value;
    if(isMiss)return;
    if(stats&&showOverkill){
      const missing=stats.over.missing;
      note.textContent="本期扫码不良 "+stats.total+" 件 · 放行数不计入过杀 · 班次不筛选记录"+
        (missing?"。"+missing+" 轮未填过杀，仅合计已知数量。":"")+
        (value?"":" 抽检总数为 0，暂无法计算过杀率。");
    }else if(stats)note.textContent="本期已保存条码 "+stats.total+" 件 · 班次仅用于标题"+(value?"":"。请输入非负整数，投入数须大于 0。");
  }
  fishReport=(rows,reset)=>{
    if(!valid()){fishReport=null;return}
    stats=rows?shipmentStats(rows):null;
    wc.update(rows,!!rows,reset);
    if(reset){customDate=false;shift.value=reportShift(Date.now()).shift;date.value=reportShift(Date.now(),shift.value).date;restoreFields()}
    if(!rows)note.textContent="同步失败，请刷新重试。";
    render();
  };
  fishReport.restore=()=>{if(valid()){restoreFields();wc.restore();render()}};
  refresh.onclick=async()=>{
    refresh.disabled=true;
    try{await refreshShared()}finally{refresh.disabled=false}
  };
  switchTab(0);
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
