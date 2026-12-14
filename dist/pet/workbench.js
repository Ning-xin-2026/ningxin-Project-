// 仅观察工作台可见状态，不读写业务数据。临时暂停与本地显示偏好相互独立。
(() => {
  const pet = window.BluePet;
  const header = document.getElementById('workspaceHeader');
  const logoutButton = document.getElementById('logout');
  if (!pet || !header || !logoutButton) return;
  const toggle = document.createElement('button');
  toggle.id = 'petSwitch';
  toggle.type = 'button';
  toggle.setAttribute('role','switch');
  toggle.setAttribute('aria-label','显示桌宠');
  toggle.textContent = '桌宠';
  logoutButton.before(toggle);

  // 双击入口暂时仅展示桌宠，后续界面独立扩展。
  const preview = document.createElement('dialog');
  preview.id = 'petPreview';
  preview.setAttribute('aria-label','蓝色大肥鱼');
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label','关闭桌宠预览');
  close.onclick = () => preview.close();
  const portrait = document.createElement('div');
  portrait.setAttribute('aria-hidden','true');
  preview.append(close,portrait);
  document.body.append(preview);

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
    if(!pet.el.hidden && !preview.open) preview.showModal();
  });
  const observer = new MutationObserver(syncPet);
  for (const node of [header,...blocked,...document.querySelectorAll('dialog')])
    observer.observe(node,{attributes:true,attributeFilter:['hidden','open']});
  document.addEventListener('focusin',syncPet);
  document.addEventListener('focusout',()=>queueMicrotask(syncPet));
  syncPet();
})();
