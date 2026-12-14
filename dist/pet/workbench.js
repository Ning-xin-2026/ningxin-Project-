// 仅观察工作台可见状态，不读写业务数据。临时暂停与本地显示偏好相互独立。
(() => {
  const pet = window.BluePet;
  const header = document.getElementById('workspaceHeader');
  const logoutButton = document.getElementById('logout');
  if (!pet || !header || !logoutButton) return;
  pet.el.id = 'fishSprite';
  const toggle = document.createElement('button');
  toggle.id = 'petSwitch';
  toggle.type = 'button';
  toggle.setAttribute('role','switch');
  toggle.setAttribute('aria-label','显示桌宠');
  toggle.textContent = '桌宠';
  logoutButton.before(toggle);

  // 只读当前账号已同步的本期快照，不触发新请求，不读取未提交草稿。
  const preview = document.createElement('dialog');
  preview.id = 'petPreview';
  preview.setAttribute('aria-label','大肥鱼助手');
  function node(tag,text){
    const element=document.createElement(tag);
    element.textContent=text;
    return element;
  }
  const close=node('button','‹ 返回');
  close.type='button';
  close.onclick=()=>preview.close();
  const heading=node('div','');
  heading.append(close,node('h2','大肥鱼助手'));
  preview.append(heading);
  const sections=['目检播报汇总','批量异常汇总','交接班汇总','问问大肥鱼'].map(title=>{
    const item=node('details','');
    const content=node('p','');
    item.append(node('summary',title),content);
    preview.append(item);
    return {item,content};
  });
  document.body.append(preview);
  function digest(){
    if(typeof username==='undefined'||!username)return [];
    if(username==='丁工')return Array(3).fill('当前账号请在数据表查看中核对本期日志。');
    const rows=[...sharedRows.values()].filter(Boolean).map(raw=>JSON.parse(raw))
      .filter(r=>!r.deleted&&!r.archived);
    if(!rows.length)return [];
    const {total,top}=boardStats(rows.map(record=>({record})));
    const alerts=batchAlerts(rows);
    const high=alerts.filter(i=>i.count>=100).length;
    return [
      ['本期不良共 '+total+' 件',...top.map(i=>i.name+' · '+i.count+' 件')].join('\n'),
      alerts.map(i=>(i.count>=100?'重点关注':'异常提醒')+' · '+i.name+' '+i.count+' 件').join('\n')||'本期暂无达到 50 件的不良项。',
      (username==='建军'?'':'已同步 '+rows.length+' 轮 · ')+'本期不良 '+total+' 件\n重点关注 '+high+' 项 · 异常提醒 '+(alerts.length-high)+' 项\n仅汇总本期数据，交接时请核对现场处置进度。'
    ];
  }
  function populate(){
    let texts=[];
    try { texts=digest(); } catch { texts=Array(3).fill('汇总读取失败，请在数据汇总盘核对。'); }
    sections.forEach(({item,content},i)=>{
      item.open=false;
      content.textContent=i===3?'尚未接入 DeepSeek，暂不发送问题或工作台数据。':
        texts[i]||'暂无已同步的本期记录。';
    });
  }
  const blocked = ['login','editor','scanner','shell-audit','damage','catalog']
    .map(id=>document.getElementById(id)).filter(Boolean);
  function syncPet(){
    const busy = header.hidden || blocked.some(page=>!page.hidden) ||
      !!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]');
    if ((busy || !pet.enabled) && preview.open) preview.close();
    toggle.hidden = busy;
    toggle.setAttribute('aria-checked',String(pet.enabled));
    toggle.title = pet.enabled ? '关闭桌宠' : '开启桌宠';
    pet.pause(busy || !!document.querySelector('dialog[open]'));
  }
  toggle.onclick = () => {pet.show(!pet.enabled);syncPet()};
  pet.el.addEventListener('petopen',()=>{
    syncPet();
    if(!pet.el.hidden && !preview.open) {populate();preview.showModal();}
  });
  const observer = new MutationObserver(syncPet);
  for (const node of [header,...blocked,...document.querySelectorAll('dialog')])
    observer.observe(node,{attributes:true,attributeFilter:['hidden','open']});
  document.addEventListener('focusin',syncPet);
  document.addEventListener('focusout',()=>queueMicrotask(syncPet));
  syncPet();
})();
