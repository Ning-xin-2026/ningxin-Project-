"use strict";
(()=>{
const modulesUI=[['modules','工作总览','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],['board','数据汇总盘','M3 20h18M6 16V9m6 7V4m6 12v-5'],['editor','填入不良','M12 5v14M5 12h14M3 3h18v18H3z'],['records','修改不良','M3 21l5-1L21 7l-4-4L4 16zM14 6l4 4'],['shell-audit','条码核查','M3 6V3h4m10 0h4v3M3 18v3h4m10 0h4v-3M7 8v8m4-8v8m3-8v8m3-8v8'],['tables','数据表查看','M3 4h18v16H3zM3 10h18M10 10v10M3 15h18'],['catalog','不良项与图表','M3 6h18M3 12h18M3 18h18M8 4v4m8 2v4M7 16v4'],['fish','大肥鱼助手','M12 2L15 9 22 12 15 15 12 22 9 15 2 12 9 9z']]
const rail=el('rail'),worldUI=el('aurora')
const symbolUI=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>'
rail.innerHTML='<a class="iceMark" href="#home">△　AURORA</a><small>品质工作台</small>'+modulesUI.map(([p,n,d])=>'<a href="#'+p+'">'+symbolUI(d)+n+'</a>').join('')+'<a class="exitIce" href="#home">←　返回首页</a>'
rail.querySelector(".exitIce").insertAdjacentHTML("beforebegin",'<a id="adminRail" href="/admin" hidden>'+symbolUI("M3 3v18h18M6 15l5-6 4 3 6-8")+'品质管理中心</a>');
el('workspaceHeader').insertAdjacentHTML('afterbegin','<button id="menuBtn" aria-label="功能菜单">☰</button>')
el('menuBtn').onclick=()=>rail.classList.toggle('expanded')
rail.onclick=()=>rail.classList.remove('expanded')
document.querySelectorAll('.actions a').forEach(a=>{let m=modulesUI.find(o=>'#'+o[0]===a.getAttribute('href'));if(m)a.querySelector('.symbol').innerHTML=symbolUI(m[2])})
el('endDay').insertAdjacentHTML('beforebegin','<a class="fishEntry" href="#fish">✧　大肥鱼助手 <span>目检播报、交接班、批量异常与 TOP5 汇总　→</span></a>')
const frame=worldUI, home=el('home'), metrics=document.createElement('div');
metrics.className='statsUI';
home.querySelector('.drawing').replaceWith(metrics);
home.querySelector('.cover h1').textContent='本期工作总览';
let stats=[],owner='',archive=false;
function allowed(){
  if(!username)return [];
  if(username==='建军')return ['board','fish'];
  if(username==='丁工')return ['tables','fish'];
  return ['modules','board','records','fish',...(canWrite()?['editor','home']:[]),
    ...(username==='宁欣'?['catalog','shell-audit','tables','end']:[])];
}
window.auroraState=()=>({links:allowed(),stats});
window.auroraEnter=path=>{
  if(!allowed().includes(path))return;
  archive=path==='end';
  location.hash=archive?'modules':path;
};
// 仅在页面试算。按未四舍五入的不良率判断，最低投入向上取整。
const countField=el('ppmCount'),limitField=el('ppmLimit');
let periodTotal=null,manual=false;
function showPlan(){
  el('ppmReset').hidden=!manual;
  if(!manual)countField.value=periodTotal??'';
  const count=countField.value.trim(),limit=limitField.value.trim();
  let hint='',input=null,good=null;
  if(!manual&&periodTotal===null)hint='本期数据暂不可用，可手动输入不良数试算。';
  else if(!/^\d+$/.test(count)||!Number.isSafeInteger(Number(count)))hint='请输入非负整数件数。';
  else if(!/^\d+$/.test(limit)||+limit<1||+limit>1000000)hint='目标 PPM 请输入 1 至 1,000,000 之间的整数。';
  else if(+count===0)hint='不良为 0 件时，任意正投入的不良率均为 0 PPM。';
  else{
    const n=BigInt(count),p=BigInt(limit);
    input=(n*1000000n+p-1n)/p;
    good=input-n;
    hint=(manual?'手动试算':'本期实时')+' · 不良数不变时，达到目标所需的总量。仅供参考，不写入报表。';
  }
  el('ppmInput').textContent=input?.toLocaleString('en-US')??'—';
  el('ppmGood').textContent=good?.toLocaleString('en-US')??'—';
  el('ppmHint').textContent=hint;
}
countField.oninput=()=>{manual=true;showPlan()};
limitField.oninput=showPlan;
el('ppmReset').onclick=()=>{manual=false;showPlan()};
function update(rows){
  periodTotal=null;
  stats=[];
  metrics.replaceChildren();
  if(rows){
    const current=rows.filter(r=>!r.deleted&&!r.archived);
    const {total}=boardStats(current.map(record=>({record})));
    periodTotal=total;
    const over=overkillTotals(current);
    stats=[['本期不良',total+' 件'],['已录轮次',current.length+' 轮'],['已填过杀',(over.film+over.shell)+' 件']];
    for(const [name,value] of stats){
      const box=document.createElement('div'),strong=document.createElement('strong');
      box.textContent=name;strong.textContent=value;box.append(strong);metrics.append(box);
    }
  }else metrics.textContent='本期数据暂不可用';
  showPlan();
  frame.contentWindow?.updateMetrics?.();
}
window.auroraUpdate=update;
document.addEventListener('click',e=>{
  if(!e.target.closest('#menuBtn,#rail'))rail.classList.remove('expanded');
});
const skip=el('iceSkip');
frame.onload=()=>{if(frame.contentWindow?.resumeWorld)skip.hidden=true};
window.auroraRoute=(page,hash)=>{
  if(owner!==username){
    manual=false;limitField.value="6000";owner=username;archive=false;frame.removeAttribute('src');update(null);
  }
  const ice=page==='home'&&canWrite()&&(!hash||hash==='home');
  document.body.classList.toggle('inLogin',!username);
  document.body.classList.toggle('inIce',ice);
  rail.hidden=ice||!username;
  rail.classList.remove('expanded');
  for(const a of rail.querySelectorAll('a')){
    const path=a.hash.slice(1);
    a.hidden=a.id==="adminRail"?el("qualityAdmin").hidden:!allowed().includes(path);
    a.classList.toggle('current',path===(page==='home'?'modules':page));
  }
  frame.hidden=!ice;
  skip.hidden=!ice||!!frame.contentWindow?.resumeWorld;
  if(ice){
    if(!frame.hasAttribute('src'))frame.src='ice.html?v=2';
    else frame.contentWindow?.resumeWorld?.();
  }else frame.contentWindow?.pauseWorld?.();
  if(archive&&page==='home'&&hash==='modules'&&username==='宁欣')el('endDay').click();
  archive=false;
};
document.addEventListener('visibilitychange',()=>{
  if(!frame.hidden)frame.contentWindow?.[document.hidden?'pauseWorld':'resumeWorld']?.();
});
})();
