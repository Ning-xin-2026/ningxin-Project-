"use strict";
// 更新栏由首页直接输出。切换页面时收起，不依赖汇总盘脚本。
(() => {
  const nav = document.getElementById("releaseNav");
  if (!nav) return;
  const details = nav.querySelector("details");
  const collapse = () => { details.open = false; };
  window.addEventListener("hashchange", collapse);
  document.getElementById("logout").addEventListener("click", collapse);
})();
