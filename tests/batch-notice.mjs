import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../dist/js/shared.js",import.meta.url),"utf8");
function setup(){
  let shown=0;
  const node=(tag,text,style)=>({tag,text,style,children:[],append(...items){this.children.push(...items)},replaceChildren(){this.children=[]}});
  const body=node("div"), summary=node("p");
  const api=Function("catalogItems","el","boardNode","username",src.slice(src.indexOf("let batchNoticePending"),src.indexOf("function roundContents"))+
    "batchNoticePending=true;return {batchAlerts,showBatchNotice}")(
    ["甲","乙","丙","丁"].map(name=>({name})),id=>id==="batchItems"?body:id==="batchSummary"?summary:{showModal(){shown++}},node,"宁欣");
  return {...api,body,summary,shown:()=>shown};
}
test("本期跨轮累计，排除归档和已删除，50和100分档且登录只弹一次",()=>{
  const {showBatchNotice,body,summary,shown}=setup();
  const rows=[{counts:[49,20,99,99]},{counts:[0,30,0,1]},{deleted:true,counts:[100]},{archived:true,counts:[50]}];
  showBatchNotice(rows);showBatchNotice(rows);
  assert.equal(shown(),1);
  assert.equal(summary.textContent,"本期共 3 项异常");
  assert.deepEqual(body.children.map(b=>b.children[0].text),["重点关注","异常提醒"]);
  assert.deepEqual(body.children[0].children[1].children[0].children.map(x=>x.text),["04","丁"]);
  assert.deepEqual(body.children.map(block=>block.children.slice(1).map(line=>line.children[1].text)),[["100 件"],["99 件","50 件"]]);
  const low=setup();
  low.showBatchNotice([{counts:[49]}]);
  assert.equal(low.shown(),0);
});
test("丁工日志忽略分类小计，建军汇总与普通账号公告一致",()=>{
  const {batchAlerts}=setup();
  const log=[["轮次日志",[["轮次编号","蓝膜类","1. 甲","2. 乙","备注"],["a",100,50,50,""],["b",50,0,50,""]]]];
  const summary=batchAlerts([{id:"summary",counts:[50,100]}]);
  assert.deepEqual(batchAlerts([],log),summary);
  assert.deepEqual(summary.map(x=>x.count),[100,50]);
});

test("公告与页面共用海浪、云朵、沙丘，刷新同一页面不单独换景",()=>{
  const read=file=>readFileSync(new URL("../dist/"+file,import.meta.url),"utf8");
  const css=read("glass.css");
  const root={dataset:{}};
  const rotate=Function("document","localStorage","el",read("js/navigation.js")+"\nreturn rotateLandscape;")(
    {documentElement:root},{getItem:()=>null,setItem(){}},()=>({}));
  for(const selector of [".coastPhoto {","#batchNotice::before{"]){
    const rule=css.slice(css.indexOf("\n"+selector)).split("}")[0];
    assert.match(rule,/var\(--landscape\)/);
    assert.doesNotMatch(rule,/url\(/);
  }
  for(const [page,scene] of [["home","ocean"],["board","clouds"],["board","clouds"],["records","dunes"],["home","ocean"]]){
    rotate(page);
    assert.equal(root.dataset.landscape,scene);
    assert.ok(css.includes("--landscape: url("+scene+".webp)"));
  }
});
