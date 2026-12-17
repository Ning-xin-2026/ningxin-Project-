// 聊天内容只存在当前页面。退出、返回或新建时终止请求并清空。
(()=>{
  const chat=document.createElement('dialog');
  chat.id='fishChat';
  chat.setAttribute('aria-label','问问大肥鱼');
  const icon=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="'+path+'"/></svg>';
  const sound=icon('M3 9v6h4l6 5V4L7 9H3 M16 8q4 4 0 8 M19 4q8 8 0 16');
  const mic=icon('M12 2a10 10 0 1 0 .01 0 M7 12h2 M11 8q4 4 0 8 M14 5q7 7 0 14');
  chat.innerHTML=`<div class="fcTop">
    <button aria-label="菜单" id="fcMenu">${icon('M3 7h18M3 17h10')}</button>
    <div><button aria-label="朗读回答" id="fcSound" aria-pressed="false">${sound}</button>
    <button aria-label="新对话" id="fcNew">${icon('M4 18a9 9 0 1 1 3 2L3 21 M8 12h8M12 8v8')}</button></div>
  </div>
  <aside hidden><button id="fcBack">‹ 返回大肥鱼助手</button>
    <form id="fcSetup"><b>连接 DeepSeek</b><p>仅宁欣可配置。验证成功后密钥加密保存在服务器，试连会消耗少量额度。</p>
    <input type="password" aria-label="新 API 密钥" placeholder="粘贴新 API 密钥" autocomplete="off" required>
    <button>验证并保存</button><output></output></form>
  </aside>
  <div class="fcLog" role="log"><div class="fcHello">
    <svg viewBox="0 0 64 52" width="39" fill="#506df7" aria-hidden="true"><path d="M48 23Q38 10 28 7L34 4Q24 2 20 6C-9 7 0 50 28 49Q37 49 42 44L52 45L47 40Q54 31 54 19Q62 17 63 6Q56 6 53 10Q47 7 45 2Q40 13 49 18Z"/><path fill="white" d="M6 19Q18 15 39 43L25 36L26 42Q10 43 6 19M33 21Q39 19 42 28Q37 30 36 25L33 24Z"/></svg>
    <strong>可查全部归档。查询结果会发送给 DeepSeek。</strong></div></div>
  <div class="fcBottom"><div role="status"></div>
  <div id="fcQuick" hidden><button>全部归档点状破损上中下占比</button><button>全部归档不良汇总</button><button>今天的所有条码</button><button>今日小项和轮次</button><button>本期不良前五项</button><button>汇总批量异常</button><button>查询条码 </button></div>
  <form id="fcSend"><textarea aria-label="消息" rows="2" maxlength="1200" placeholder="发消息或按住说话"></textarea>
  <div class="fcTools"><button type="button" aria-pressed="true" id="fcThink">${icon('M3 3C-4 10 15 29 21 21S10-3 3 3ZM3 21C10 28 29 9 21 3S-3 14 3 21Z')}深度思考</button>
  <button type="button" aria-pressed="true" id="fcSearch">${icon('M12 2a10 10 0 1 0 .01 0M2 12h20M12 2C5 2 5 22 12 22S19 2 12 2')}全库查询</button>
  <button type="button" id="fcAdd" aria-label="快捷提问">${icon('M12 2a10 10 0 1 0 .01 0 M6 12h12 M12 6v12')}</button>
  <button id="fcGo" aria-label="语音输入">${mic}</button></div></form></div>`;
  document.body.append(chat);
  const q=s=>chat.querySelector(s),input=q('textarea'),panel=q('aside'),log=q('.fcLog'),hello=q('.fcHello'),go=q('#fcGo');
  const say=t=>q('[role=status]').textContent=t;
  let history=[],controller,recognition,ready=false;
  function reset(){
    clearTimeout(input.hold);
    controller?.abort();controller=null;recognition?.abort();recognition=null;
    window.speechSynthesis?.cancel();history=[];log.replaceChildren(hello);hello.hidden=false;
    input.value='';q('input').value='';q('output').textContent='';q('#fcSetup button').disabled=false;
    panel.hidden=q('#fcQuick').hidden=true;say('');input.oninput();
  }
  async function api(body,signal){
    const token=sessionStorage.getItem(tokenKey);
    if(!token||username!=='宁欣')throw Error('请用宁欣账号重新登录。');
    const r=await fetch('/api/fish-chat',{method:'POST',signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
    const data=await r.json();
    if(!r.ok)throw Error(data.error||'请检查登录状态。');
    return data;
  }
  window.openFishChat=async()=>{
    if(username!=='宁欣'||chat.open)return;
    reset();chat.showModal();ready=false;
    const c=controller=new AbortController();
    try{
      const data=await api({action:'status'},c.signal);
      if(controller!==c)return;
      ready=data.ready;
      if(!ready)say('历史统计可直接查询。需要分析时请在左上角连接 DeepSeek。');
    }catch{if(controller===c)say('暂时无法连接工作台。')}
    finally{if(controller===c)controller=null}
  };
  chat.onclose=reset;
  new MutationObserver(()=>{if(document.getElementById('fish').hidden&&chat.open)chat.close()})
    .observe(document.getElementById('fish'),{attributes:true,attributeFilter:['hidden']});
  q('#fcBack').onclick=()=>chat.close();
  q('#fcMenu').onclick=()=>{panel.hidden=!panel.hidden;q('input').value=''};
  q('#fcNew').onclick=reset;
  q('#fcSetup').onsubmit=async e=>{
    e.preventDefault();if(controller)return;
    const c=controller=new AbortController(),button=q('#fcSetup button');
    const key=q('input').value.trim();q('input').value='';button.disabled=true;q('output').textContent='连接中…';
    try{
      await api({action:'connect',key},c.signal);
      if(controller!==c)return;
      ready=true;panel.hidden=true;say('DeepSeek 已连接');q('output').textContent='连接成功';
    }catch(err){if(controller===c)q('output').textContent=err.message}
    finally{if(controller===c){controller=null;button.disabled=false}}
  };
  const on=b=>q(b).getAttribute('aria-pressed')==='true';
  for(const id of ['#fcThink','#fcSearch','#fcSound'])q(id).onclick=()=>{
    q(id).setAttribute('aria-pressed',String(!on(id)));
    if(id==='#fcSearch')say(on(id)?'开启后，DeepSeek 可读取相关业务结果，含历史条码、姓名和备注。':'已关闭工作台查询，新对话可清空上下文。');
    if(id==='#fcSound'){window.speechSynthesis?.cancel();say(!window.speechSynthesis?'设备不支持朗读':on(id)?'已开启朗读':'已关闭朗读')}
  };
  q('#fcAdd').onclick=()=>q('#fcQuick').hidden=!q('#fcQuick').hidden;
  for(const b of chat.querySelectorAll('#fcQuick button'))b.onclick=()=>{
    input.value=b.textContent;input.oninput();input.focus();q('#fcQuick').hidden=true;
  };
  function voice(){
    if(recognition){recognition.stop();return}
    const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!Speech){say('浏览器不支持语音识别，请使用键盘听写。');return}
    const rec=recognition=new Speech();rec.lang='zh-CN';
    rec.onresult=e=>{if(recognition===rec){input.value=e.results[0][0].transcript;input.oninput();say('')}};
    rec.onerror=()=>{if(recognition===rec)say('未能识别，请检查麦克风权限。')};
    rec.onend=()=>{if(recognition===rec)recognition=null};
    try{rec.start();say('正在听，请说话…')}catch{recognition=null;say('无法启动麦克风。')}
  }
  input.onpointerdown=()=>{if(!input.value)input.hold=setTimeout(voice,500)};
  input.onpointerup=input.onpointercancel=input.onpointerleave=()=>{clearTimeout(input.hold);recognition?.stop()};
  input.oninput=()=>{
    go.innerHTML=input.value.trim()?icon('M12 21V3M4 11l8-8 8 8'):mic;
    go.setAttribute('aria-label',input.value.trim()?'发送':'语音输入');
  };
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(input.value.trim())q('#fcSend').requestSubmit()}};
  // 清单直接来自工作台。分批渲染不影响整列复制。
  function dayList(day){
    const s=day.summary;
    const card=document.createElement('section');card.className='fcDay';
    function add(parent,tag,text){
      const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
    }
    add(card,'strong',s.日期+' · 北京时间');
    add(card,'div',s.轮次+' 轮 · '+s.件数+' 件 · 轮内 '+s.轮内条码+' 码 · 缺 '+s.缺码件数+' 码');
    add(card,'div','今日已保存扫码 '+s.今日扫码记录+' 条 · 去重 '+s.今日去重码+' 码');
    add(card,'small','含已归档。轮次按保存时间，扫码按扫码时间，旧码缺少时间时按轮次时间。');
    function group(title,rows,header,copy=false){
      const block=add(card,'details','');
      add(block,'summary',title+'（'+rows.length+'）');
      add(block,'small',header);
      if(copy&&rows.length){
        const copyBtn=add(block,'button','复制全部条码');
        copyBtn.onclick=async()=>{
          try{await navigator.clipboard.writeText(rows.map(r=>r[0]).join('\\n'));copyBtn.textContent='已复制 '+rows.length+' 条'}
          catch{copyBtn.textContent='复制失败，请允许剪贴板访问'}
        };
      }
      const container=add(block,'div',''),more=add(block,'button','显示更多');
      let i=0;
      more.onclick=()=>{
        const end=Math.min(i+40,rows.length);
        for(;i<end;i++)add(container,'div',rows[i].filter(x=>x!=='').join(' · '));
        more.hidden=i>=rows.length;
      };
      block.ontoggle=()=>{if(block.open&&!i)more.onclick()};
    }
    const legend='条码 · 小项 · 分类（如有） · 扫码时间 · 轮次时间 · 人员 · 状态';
    group('今日扫码',day.scans,legend,true);
    group('不良小项',day.items,'小项 · 件数 · 条码数');
    group('今日轮次',day.rounds,'时间 · 人员 · 状态 · 件数 · 缺码数 · 明细');
    group('今日保存轮内条码',day.codes,legend,true);
    group('重复条码',day.duplicates,'条码 · 次数');
    log.append(card);log.scrollTop=log.scrollHeight;
  }
  function message(role,content){
    hello.hidden=true;
    const p=document.createElement('p');p.className=role;p.textContent=content;
    log.append(p);log.scrollTop=log.scrollHeight;
  }
  q('#fcSend').onsubmit=async e=>{
    e.preventDefault();if(controller)return;
    const question=input.value.trim();if(!question)return voice();
    if(!ready&&!on('#fcSearch')){panel.hidden=false;return}
    if(/sk-[a-zA-Z0-9_-]{16,}/.test(question)){say('密钥请填入左上角菜单，勿发送到聊天。');return}
    const c=controller=new AbortController();
    message('user',question);input.value='';input.oninput();say('大肥鱼正在思考…');
    try{
      const {answer,day}=await api({question,history:history.slice(-6),search:on('#fcSearch'),think:on('#fcThink')},c.signal);
      if(controller!==c)return;
      history.push({role:'user',content:question},{role:'assistant',content:answer});
      message('assistant',answer);if(day)dayList(day);say('');
      if(on('#fcSound')&&window.speechSynthesis)window.speechSynthesis.speak(new SpeechSynthesisUtterance(answer));
    }catch(err){if(controller===c){say(err.message);if(!input.value){input.value=question;input.oninput()}}}
    finally{if(controller===c)controller=null}
  };
})();
