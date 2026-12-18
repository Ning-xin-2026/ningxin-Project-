import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=f=>readFileSync(new URL("../dist/pet/"+f,import.meta.url),"utf8");
function setup(off=false){
  let frame,observe,preview,toggle,now=0,timer;
  class Node extends EventTarget{
    style={};dataset={};hidden=true;
    setAttribute(k,v){this[k]=v}
    children=[];append(...items){this.children.push(...items)}
    before(n){toggle=n}
    getContext(){return {clearRect(){},drawImage(){}}}
    setPointerCapture(){}
    showModal(){this.open=true;observe()}
    close(){this.open=false;observe()}
  }
  const nodes={},doc=new Node();
  Object.assign(doc,{hidden:false,currentScript:{src:"https://example.org/pet/pet.js",dataset:{},hasAttribute:()=>true},
    createElement:t=>t==="dialog"?(preview=new Node()):new Node(),body:new Node(),
    getElementById:id=>nodes[id]??=new Node(),querySelectorAll:()=>[preview],querySelector:()=>preview.open?preview:null});
  preview=doc.getElementById('fish');
  const location={set hash(value){preview.hidden=value!=='fish';observe()}};
  const store=new Map([["bluepet.hidden",off?"1":"0"]]);
  const context=vm.createContext({document:doc,window:{},location,URL,Image:class{naturalWidth=1248},CustomEvent,
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    MutationObserver:class{constructor(fn){observe=fn}observe(){}},innerWidth:375,innerHeight:812,
    performance:{now:()=>now},addEventListener(){},matchMedia:()=>({matches:true}),
    requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:()=>{frame=null},
    setTimeout:fn=>{timer=fn;return 1},clearTimeout:()=>{timer=null},queueMicrotask});
  for(const f of ["pet.js","workbench.js"])vm.runInContext(source(f),context);
  const pet=context.window.BluePet;
  const event=(x=0,y=0)=>({pointerId:1,button:0,clientX:x,clientY:y,timeStamp:now,type:"pointerup"});
  const tap=()=>{pet.el.onpointerdown(event());pet.el.onpointerup(event())};
  return {context,pet,nodes,toggle,preview,store,doc,observe,tap,event,flush:()=>timer?.(),step:()=>frame?.(now+=16)};
}
test("单击互动、双击打开助手、拖拽抛出后回落",()=>{
  const {pet,nodes,observe,tap,flush,preview,event,step}=setup();
  assert.equal(pet.el.hidden,true);
  nodes.workspaceHeader.hidden=false;observe();
  tap();flush();assert.equal(pet.el.dataset.state,"angry");
  tap();tap();flush();assert.equal(preview.hidden,false);assert.equal(pet.el.hidden,true);
  preview.hidden=true;observe();assert.equal(pet.el.hidden,false);
  tap();flush();assert.equal(pet.el.dataset.state,"wave");
  pet.el.onpointerdown(event());pet.el.onpointermove(event(-120,-100));
  assert.equal(pet.el.dataset.state,"drag");
  pet.el.onpointerup(event());assert.equal(pet.el.dataset.state,"flight");
  for(let i=0;i<250;i++)step();
  assert.equal(pet.el.dataset.state,"idle");
  assert.equal(preview.hidden,true);
});
test("独立开关、自动暂停与待处理的单击互不干扰",()=>{
  const {pet,nodes,toggle,store,doc,observe,tap,flush}=setup(true);
  nodes.workspaceHeader.hidden=false;observe();assert.equal(pet.el.hidden,true);
  toggle.onclick();assert.equal(pet.el.hidden,false);
  for(const id of ["editor","scanner","shell-audit","damage","catalog","login"]){
    tap();nodes[id].hidden=false;observe();flush();
    assert.equal(pet.el.hidden,true);assert.equal(pet.el.dataset.state,"idle");
    nodes[id].hidden=true;observe();assert.equal(pet.el.hidden,false);
  }
  doc.activeElement={matches:()=>true};observe();assert.equal(pet.el.hidden,true);
  doc.activeElement=null;observe();toggle.onclick();
  nodes.editor.hidden=false;observe();nodes.editor.hidden=true;observe();
  assert.equal(pet.el.hidden,true);assert.deepEqual([...store],[["bluepet.hidden","1"]]);
});
test("五栏助手按本期计数，不纳入归档，不发网络请求",()=>{
  const {context,nodes,observe,tap,preview,pet}=setup();
  Object.assign(context,{username:"宁欣",sharedRows:new Map([[1,'{"counts":[100]}'],[2,'{"archived":true,"counts":[300]}']]),
    boardStats:rows=>({total:rows.reduce((n,r)=>n+r.record.counts[0],0),top:[]}),
    batchAlerts:rows=>[{name:"划伤",count:rows[0].counts[0]}]});
  nodes.workspaceHeader.hidden=false;observe();tap();tap();
  assert.equal(pet.el.id,"fishSprite");
  const list=preview.children[1].children;
  const items=list.filter((_,i)=>i%2===0);
  assert.deepEqual(items.map(i=>i.children[0].textContent),["目检播报汇总","批量异常汇总","交接班汇总","问问大肥鱼","往期数量及日期合算","TOP5汇总"]);
  const texts=items.map((item,i)=>{
    const b=item.children[1];
    b.onclick();
    assert.equal(list[2*i+1].hidden,false);
    assert.equal(b.textContent,"收起");
    if(i)assert.equal(list[2*i-1].hidden,true);
    return list[2*i+1].textContent;
  });
  assert.match(texts[0],/100 件/);assert.match(texts[1],/重点关注/);
  assert.match(texts[2],/1 轮/);assert.match(texts[3],/仅宁欣账号可用/);
  assert.match(source("workbench.css"),/-webkit-tap-highlight-color:transparent/);
});
test("助手走工作台导航，返回原页面",()=>{
  const back={};
  const ctx=vm.createContext({el:()=>back,history:{replaceState(a,b,url){back.target=url}},route(){back.updated=true}});
  vm.runInContext(readFileSync(new URL("../dist/js/navigation.js",import.meta.url),"utf8"),ctx);
  ctx.trackPage("home");ctx.trackPage("board");ctx.trackPage("fish");
  back.onclick();
  assert.equal(back.target,"#board");
  assert.equal(back.updated,true);
});
