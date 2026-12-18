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
  const preview = document.getElementById('fish');
  preview.setAttribute('aria-label','大肥鱼助手');
  function node(tag,text){
    const element=document.createElement(tag);
    element.textContent=text;
    return element;
  }
  preview.append(node('h1','大肥鱼助手'));
  const list=node('div','');
  list.id='fishList';
  preview.append(list);
  const sections=['目检播报汇总','批量异常汇总','交接班汇总','问问大肥鱼','往期数量及日期合算','TOP5汇总'].map((title,i)=>{
    const row=node('div','');
    const button=node('button','查看');
    button.type='button';
    const content=node(i===3?'p':'section','');
    content.id='fishInfo'+i;
    content.hidden=true;
    button.setAttribute('aria-controls',content.id);
    button.setAttribute('aria-expanded','false');
    row.append(node('span',title),button);
    list.append(row,content);
    button.onclick=()=>expand(content.hidden?i:-1);
    return {button,content};
  });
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
  function expand(index,prior){
    let text='';
    if(index===3){
      if(typeof username!=='undefined' && username==='宁欣' && window.openFishChat){expand(-1);window.openFishChat();return;}
      text='问答仅宁欣账号可用。';
    }
    else if(index===5)text="报表加载失败，请刷新页面。";
    else if(index>=0){
      try { text=digest()[index]||'暂无已同步的本期记录。'; }
      catch { text='汇总读取失败，请在数据汇总盘核对。'; }
    }
    sections.forEach(({button,content},i)=>{
      const open=i===index;
      button.textContent=open?'收起':'查看';
      button.setAttribute('aria-expanded',String(open));
      content.hidden=!open;
      content.textContent=open?text:'';
      if(open&&i===5&&window.openShipment)window.openShipment(content);
      if(open&&i===4&&window.openPrevious)window.openPrevious(content,value=>{
        expand(1,value);
        sections[1].button.scrollIntoView({block:"center"});
      });
      if(open&&i===0&&window.openInspection&&canWrite())window.openInspection(content);
      if(open&&(i===1||i===2)&&username!=='丁工'&&window.openHandover){
        if(i===1){
          const alerts=node('p',text);
          const host=node('section','');
          content.replaceChildren(alerts,host);
          window.openHandover(host,true,prior);
        }else window.openHandover(content);
      }
    });
  }
  new MutationObserver(()=>expand(-1)).observe(preview,{attributes:true,attributeFilter:['hidden']});
  const blocked = ['login','editor','scanner','shell-audit','damage','catalog','fish']
    .map(id=>document.getElementById(id)).filter(Boolean);
  function syncPet(){
    const busy = header.hidden || blocked.some(page=>!page.hidden) ||
      !!document.activeElement?.matches('input,textarea,select,[contenteditable="true"]');
    toggle.hidden = busy;
    toggle.setAttribute('aria-checked',String(pet.enabled));
    toggle.title = pet.enabled ? '关闭桌宠' : '开启桌宠';
    pet.pause(busy || !!document.querySelector('dialog[open]'));
  }
  toggle.onclick = () => {pet.show(!pet.enabled);syncPet()};
  pet.el.addEventListener('petopen',()=>{
    syncPet();
    if(!pet.el.hidden) location.hash='fish';
  });
  const observer = new MutationObserver(syncPet);
  for (const node of [header,...blocked,...document.querySelectorAll('dialog')])
    observer.observe(node,{attributes:true,attributeFilter:['hidden','open']});
  document.addEventListener('focusin',syncPet);
  document.addEventListener('focusout',()=>queueMicrotask(syncPet));
  syncPet();
})();
