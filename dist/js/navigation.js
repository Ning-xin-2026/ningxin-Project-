"use strict";

// 记录站内访问顺序，为直接访问的链接提供主页回退。
const pageTrail = [];
function trackPage(path) {
  if (pageTrail.at(-1) === path) return;
  const previous = pageTrail.lastIndexOf(path);
  if (previous >= 0) pageTrail.length = previous + 1;
  else pageTrail.push(path);
}

// 返回上一个站内页面并立即同步界面。
el("backButton").onclick = () => {
  const target = pageTrail.at(-2) || "home";
  if (pageTrail.length < 2) pageTrail.length = 0;
  history.replaceState(null, "", "#" + target);
  route();
};

// 记住上一次背景，切换页面时轮换场景。
const landscapes = ["ocean", "clouds", "dunes"];
let sceneIndex = -1;
let lastView = "";
try {
  sceneIndex = landscapes.indexOf(localStorage.getItem("quality-landscape"));
} catch {}

// 同一页面内扫码或刷新统计时避免重复换景。
function rotateLandscape(view) {
  if (view === lastView) return;
  lastView = view;
  sceneIndex = (sceneIndex + 1) % landscapes.length;
  const scene = landscapes[sceneIndex];
  document.documentElement.dataset.landscape = scene;
  try {
    localStorage.setItem("quality-landscape", scene);
  } catch {}
}
