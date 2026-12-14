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
    append(){}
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
  const store=new Map([["bluepet.hidden",off?"1":"0"]]);
  const context=vm.createContext({document:doc,window:{},URL,Image:class{naturalWidth=1248},CustomEvent,
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},
    MutationObserver:class{constructor(fn){observe=fn}observe(){}},innerWidth:375,innerHeight:812,
    performance:{now:()=>now},addEventListener(){},matchMedia:()=>({matches:true}),
    requestAnimationFrame:fn=>{frame=fn;return 1},cancelAnimationFrame:()=>{frame=null},
    setTimeout:fn=>{timer=fn;return 1},clearTimeout:()=>{timer=null},queueMicrotask});
  for(const f of ["pet.js","workbench.js"])vm.runInContext(source(f),context);
  const pet=context.window.BluePet;
  const event=(x=0,y=0)=>({pointerId:1,button:0,clientX:x,clientY:y,timeStamp:now,type:"pointerup"});
  const tap=()=>{pet.el.onpointerdown(event());pet.el.onpointerup(event())};
  return {pet,nodes,toggle,preview,store,doc,observe,tap,event,flush:()=>timer?.(),step:()=>frame?.(now+=16)};
}
test("单击互动、双击进入独立预览、拖拽抛出后回落",()=>{
  const {pet,nodes,observe,tap,flush,preview,event,step}=setup();
  assert.equal(pet.el.hidden,true);
  nodes.workspaceHeader.hidden=false;observe();
  tap();flush();assert.equal(pet.el.dataset.state,"angry");
  tap();tap();flush();assert.equal(preview.open,true);assert.equal(pet.el.hidden,true);
  preview.close();assert.equal(pet.el.hidden,false);
  tap();flush();assert.equal(pet.el.dataset.state,"wave");
  pet.el.onpointerdown(event());pet.el.onpointermove(event(-120,-100));
  assert.equal(pet.el.dataset.state,"drag");
  pet.el.onpointerup(event());assert.equal(pet.el.dataset.state,"flight");
  for(let i=0;i<250;i++)step();
  assert.equal(pet.el.dataset.state,"idle");
  assert.equal(preview.open,false);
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
