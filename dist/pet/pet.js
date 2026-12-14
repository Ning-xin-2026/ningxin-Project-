(() => {
  const script = document.currentScript;
  const base = new URL('.', script.src);
  const counts = {idle:30, angry:44, wave:34, happy:64, ball:1};
  const sheets = {};
  for (const key in counts) {
    const img = sheets[key] = new Image();
    img.src = new URL(key+'.webp', base);
  }
  window.BluePet?.destroy();
  const el = document.createElement('canvas');
  el.width=208; el.height=240; el.tabIndex=0;
  el.role='button';
  el.setAttribute('aria-label','蓝色桌宠，单击互动，双击打开桌宠，拖动后松手抛出');
  el.style.cssText='position:fixed;left:0;top:0;z-index:19;touch-action:none;user-select:none;-webkit-touch-callout:none;cursor:grab;filter:drop-shadow(0 5px 5px #12234330);';
  document.body.append(el);
  const ctx=el.getContext('2d');
  const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
  const key='bluepet.hidden';
  let hidden=false;
  try {hidden=localStorage.getItem(key)==='1'} catch {}
  let paused=script.hasAttribute("data-paused"), w,h,x,y,vx=0,vy=0,angle=0,down=null,mode='idle',time=0;
  let last=0, raf, lastDraw='', taps=0, next=8, destination, squish=0;
  const right=()=>Math.max(0,innerWidth-w);
  const floor=()=>Math.max(0,innerHeight-h-(Number(script.dataset.bottom)||16));
  function resize(){
    w=Math.min(Number(script.dataset.size)||124,innerWidth*.44,innerHeight*.46);
    h=w*240/208;
    el.style.width=w+'px'; el.style.height=h+'px';
    x=clamp(x??right()*(script.dataset.demo?0.5:0.96),0,right());
    y=mode==='flight'||mode==='drag'?clamp(y,0,floor()):floor();
  }
  function set(m){
    mode=m; time=0; angle=0; el.dataset.state=m;
    if(m==='idle') next=6+Math.random()*9;
    el.dispatchEvent(new CustomEvent('petstate',{detail:m}));
  }
  function play(m){
    if(!['idle','wave','angry','happy','walk'].includes(m)||down)return;
    y=floor();
    if(m==='walk')destination=x>right()/2?right()*.13:right()*.87;
    set(m);
  }
  function tap(){play(['angry','wave','happy'][taps++%3])}
  // 等待第二次短按，拖动、隐藏、取消时撤销待触发的单击。
  let pending;
  function cancelTap(){clearTimeout(pending);pending=undefined}
  function activate(){
    if(hidden||paused||document.hidden)return;
    if(pending!==undefined){
      cancelTap();
      el.dispatchEvent(new CustomEvent('petopen'));
    }else pending=setTimeout(()=>{cancelTap();if(!down&&!el.hidden)tap()},300);
  }
  el.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();if(!e.repeat)activate()}};
  el.onpointerdown=e=>{
    if(down||e.button!==0)return;
    el.setPointerCapture(e.pointerId);
    down={id:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-x,dy:e.clientY-y,t:e.timeStamp};
    vx=vy=0; el.style.cursor='grabbing';
  };
  el.onpointermove=e=>{
    if(down?.id!==e.pointerId)return;
    if(mode!=='drag'){
      if(Math.hypot(e.clientX-down.x,e.clientY-down.y)<5)return;
      cancelTap();set('drag');
    }
    const dt=Math.max(8,e.timeStamp-down.t)/1000;
    vx=.3*vx+.7*(e.clientX-down.x)/dt;
    vy=.3*vy+.7*(e.clientY-down.y)/dt;
    x=clamp(e.clientX-down.dx,0,right()); y=clamp(e.clientY-down.dy,0,floor());
    Object.assign(down,{x:e.clientX,y:e.clientY,t:e.timeStamp});
  };
  el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{
    if(down?.id!==e.pointerId)return;
    if(e.timeStamp-down.t>90||e.type!=='pointerup')vx=vy=0;
    down=null; el.style.cursor='grab';
    if(mode!=='drag'){if(e.type==='pointerup')activate();else cancelTap();return}
    vx=clamp(vx,-1800,1800); vy=clamp(vy,-1800,1800);
    set('flight');
  };
  function physics(dt){
    vy+=1900*dt; x+=vx*dt; y+=vy*dt;
    angle+=vx*dt/w*1.6;
    if(x<0||x>right()){x=clamp(x,0,right());vx*=-.62}
    if(y<0){y=0;vy*=-.52}
    if(y>=floor()){
      y=floor(); vy*=-.49; vx*=.69; squish=.19;
      if(Math.abs(vy)<85&&Math.abs(vx)<95)set('idle');
    }
  }
  function tick(now){
    const dt=Math.min(.05,(now-last)/1000); last=now;
    squish=Math.max(0,squish-dt*1.2);
    if(!down){
      time+=dt;
      if(mode==='flight'){for(let i=0;i<4&&mode==='flight';i++)physics(dt/4)}
      else if(mode==='walk'){
        destination=clamp(destination,0,right());
        const d=destination-x;
        x+=clamp(d,-110*dt,110*dt);
        if(Math.abs(d)<2)set('wave');
      }else if(mode==='idle'){
        if(time>next&&!matchMedia('(prefers-reduced-motion: reduce)').matches)play(Math.random()<.6?'walk':'happy');
      }else if(time>=counts[mode]/15)set(mode==='angry'?'wave':'idle');
    }
    let sheet=mode, f=Math.floor(time*15);
    if(mode==='flight'||mode==='drag'){sheet='ball';f=0}
    if(mode==='walk'){sheet='angry';f=33+Math.floor(time*10)%4}
    if(sheet==='idle'){f%=58;if(f>29)f=58-f}
    if(!sheets[sheet].naturalWidth){sheet='idle';f=0}
    if(sheets[sheet].naturalWidth&&lastDraw!==sheet+f){
      ctx.clearRect(0,0,208,240);
      ctx.drawImage(sheets[sheet],f%6*208,Math.floor(f/6)*240,208,240,0,0,208,240);
      lastDraw=sheet+f;
    }
    const lift=mode==='walk'?Math.abs(Math.sin(time*12))*7:0;
    const flip=mode==='walk'&&destination<x?-1:1;
    el.style.transform='translate3d('+x+'px,'+(y-lift+squish*h/2)+'px,0) rotate('+angle+'rad) scale('+flip*(1+squish)+','+(1-squish)+')';
    raf=requestAnimationFrame(tick);
  }
  function sync(){
    cancelAnimationFrame(raf);
    el.hidden=hidden||paused||document.hidden;
    if(el.hidden){cancelTap();down=null;el.style.cursor='grab';if(mode==='drag')set('flight')}
    else {last=performance.now();raf=requestAnimationFrame(tick)}
  }
  function show(visible=true){
    hidden=!visible;
    try{localStorage.setItem(key,hidden?'1':'0')}catch{}
    sync();
  }
  window.BluePet={el,play,show,get enabled(){return !hidden},pause(value=true){paused=value;sync()},
    destroy(){cancelTap();cancelAnimationFrame(raf);removeEventListener('resize',resize);document.removeEventListener('visibilitychange',sync);el.remove();delete window.BluePet}};
  addEventListener('resize',resize);
  document.addEventListener('visibilitychange',sync);
  resize();set('idle');sync();
})();
