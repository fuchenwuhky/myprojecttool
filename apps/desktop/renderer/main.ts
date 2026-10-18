/**
 * @file main.ts
 * @description 桌面应用渲染进程启动入口脚本。
 */
import { renderApp } from "./app/render.js";
import { subscribeState } from "./app/state.js";
import { initEventListeners, refreshProjectData } from "./app/events.js";

/**
 * 启动并挂载桌面主界面。
 */
function bootstrap(): void {
  subscribeState(renderApp);
  initEventListeners();
  renderApp();
  void refreshProjectData();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrap);
} else {
  bootstrap();
}
