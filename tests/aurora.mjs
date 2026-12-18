import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync('dist/'+file,'utf8');
test('冰原使用线上会话和路由，不引入演示登录、假数据或网络拦截',()=>{
  const shell=read('aurora.js'),world=read('ice.html');
  assert.doesNotMatch(world+shell,/previewOpen|simulateStorage|演示账号|128 件|window.fetch|signIn\(|sessionStorage|loginForm/);
  assert.match(shell,/if\(!allowed\(\).includes\(path\)\)return/);
  assert.match(read('index.html'),/aurora.js.*\n.*js\/main.js/);
  for(const m of world.matchAll(/<script>([^]*?)<\/script>/g))new Function(m[1]);
  for(const file of ['aurora-ice.webp','aurora-rover.webp'])assert.equal(readFileSync('dist/'+file).toString('ascii',8,12),'WEBP');
});
