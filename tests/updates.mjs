import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("顶栏下方直接包含可展开的更新记录，无需脚本生成", () => {
  const html = readFileSync("dist/index.html","utf8");
  assert.equal(html.match(/id="releaseNav"/g)?.length, 1);
  assert.match(html, /<header id="workspaceHeader"[^]*?<\/header>\s*<!-- updates-start -->\s*<nav id="releaseNav"[^>]*>\s*<details>\s*<summary><b>更新记录<\/b><time datetime="(\d{4}-\d{2}-\d{2})">(\d{2}\.\d{2})<\/time><span>[^<]+<\/span><\/summary>\s*<ol>\s*<li><time datetime="\1">\2<\/time>[^]*?<\/nav>\s*<!-- updates-end -->\s*<main>/);
  assert.match(html, /href="updates.css\?v=visible2"[^]*?<\/head>/);
  assert.doesNotMatch(readFileSync("dist/js/updates.js","utf8"),/boardNode|createElement/);
});

test("核查页共用一个统计区，位于取景计数与音效控件之间",()=>{
  const page=readFileSync("dist/index.html","utf8").split('<section id="shell-audit"')[1].split("</section>")[0];
  const ids=["auditPreview","auditCount","shellAuditScope","shellAuditStatus","auditSounds","shellAuditResults"];
  let pos=-1;
  for(const id of ids){
    const marker='id="'+id+'"';
    assert.ok(page.indexOf(marker)>pos);
    assert.equal(page.indexOf(marker),page.lastIndexOf(marker));
    pos=page.indexOf(marker);
  }
});
