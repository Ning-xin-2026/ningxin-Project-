import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

test("顶栏下方直接包含可展开的更新记录，无需脚本生成", () => {
  const html = readFileSync("dist/index.html","utf8");
  assert.equal(html.match(/id="releaseNav"/g)?.length, 1);
  assert.match(html, /<header id="workspaceHeader"[^]*?<\/header>\s*<!-- updates-start -->\s*<nav id="releaseNav"[^>]*>\s*<details>\s*<summary><b>更新记录<\/b>[^]*?大肥鱼助手<\/span><\/summary>[^]*?<\/nav>\s*<!-- updates-end -->\s*<main>/);
  assert.match(html, /href="updates.css\?v=visible2"[^]*?<\/head>/);
  assert.doesNotMatch(readFileSync("dist/js/updates.js","utf8"),/boardNode|createElement/);
});
