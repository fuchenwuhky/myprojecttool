/**
 * C02 本地浏览器测试壳的隔离守卫：任何数据目录、工作目录与项目根都必须落在
 * 显式的合成测试根之内，且不得触碰真实应用数据目录、主记录仓库与本机构建产物。
 */

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";

/** 合成测试根的标记文件名与内容标识；测试壳只认这个标记，不按目录名猜测。 */
export const MARKER_FILE = "c02-web-test.json";
export const MARKER_KIND = "synthetic-test-data";

/** 真实应用数据目录的上级；只读登记，用于禁止测试壳把库开到这里。 */
function realDataRoots() {
  const roots = [];
  if (process.env.APPDATA) roots.push(join(process.env.APPDATA, "myprojecttool C01 内部验证"));
  return roots;
}

/** 取真实路径；路径不存在时退回解析后的绝对路径，避免守卫因目录尚未创建而失效。 */
export function realOrResolved(path) {
  const absolute = resolve(path);
  try {
    return realpathSync(absolute);
  } catch {
    return absolute;
  }
}

/** 判断 child 是否等于 parent 或位于其内部；统一去掉大小写与末尾分隔符再比。 */
export function inside(parent, child) {
  const base = realOrResolved(parent).replace(/[\\/]+$/, "").toLowerCase();
  const target = realOrResolved(child).replace(/[\\/]+$/, "").toLowerCase();
  return target === base || target.startsWith(`${base}${sep}`) || target.startsWith(`${base}/`);
}

/** 读取合成测试根标记；缺失或内容不符一律抛出稳定编号，不把未知目录当测试目录。 */
export function readMarker(workspace) {
  const file = join(realOrResolved(workspace), MARKER_FILE);
  if (!existsSync(file)) throw new Error("SHELL_WORKSPACE_MARKER_MISSING");
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  if (!parsed || parsed.kind !== MARKER_KIND) throw new Error("SHELL_WORKSPACE_MARKER_INVALID");
  return parsed;
}

/** 检查工作目录本身；缺失或不是目录按稳定编号拒绝，不自动创建。 */
function requireWorkspace(workspace) {
  if (!existsSync(workspace)) throw new Error("SHELL_WORKSPACE_MISSING");
  if (!statSync(workspace).isDirectory()) throw new Error("SHELL_WORKSPACE_NOT_DIRECTORY");
}

/** 两个路径互相包含都算越界；单侧判断会漏掉「仓库在外层」的情形。 */
function requireSeparate(a, b, code) {
  if (inside(a, b) || inside(b, a)) throw new Error(code);
}

/** 逐条核对隔离边界；任何一条不成立都拒绝启动，并说明是哪一条。 */
export function assertIsolated(options) {
  const workspace = realOrResolved(options.workspace);
  const data = realOrResolved(options.data);
  const project = realOrResolved(options.project);
  const repo = realOrResolved(options.repoRoot);
  requireWorkspace(workspace);
  if (!inside(workspace, data)) throw new Error("SHELL_DATA_OUTSIDE_WORKSPACE");
  if (!inside(workspace, project)) throw new Error("SHELL_PROJECT_OUTSIDE_WORKSPACE");
  requireSeparate(repo, workspace, "SHELL_WORKSPACE_IN_REPOSITORY");
  for (const root of realDataRoots()) requireSeparate(root, workspace, "SHELL_WORKSPACE_TOUCHES_REAL_DATA");
  if (/C01 内部验证/i.test(workspace)) throw new Error("SHELL_WORKSPACE_TOUCHES_REAL_DATA");
  const marker = readMarker(workspace);
  if (!marker.projectRoot || realOrResolved(marker.projectRoot) !== project) throw new Error("SHELL_PROJECT_NOT_MARKED");
  return { workspace, data, project, repo, marker };
}
