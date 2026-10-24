/**
 * @file create.ts
 * @description 项目创建与初始化：登记项目后生成 .c01、协作约定副本与模板；
 *  只写项目目录内的 docs/templates/.c01，已有文件不覆盖，全部留审计。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ServiceDatabase } from "../storage/database.js";
import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText } from "../../contracts/common/validate.js";
import { registerProject } from "../projects/register.js";
import { DOT_C01_SPEC_VERSION } from "../../contracts/project/dotc01.js";
import { writeDotC01 } from "../dotc01/spec.js";

/** 内置模板：id → 文件名与内容。 */
const TEMPLATES: Readonly<Record<string, { name: string; files: Record<string, string> }>> = {
  frontend: {
    name: "前端页面模板",
    files: {
      "templates/frontend/README.md": "# 前端页面模板\n\n- 页面结构：标题 / 主操作 / 数据区 / 空态\n- 风格：中性色、克制强调、表格用 data-table\n- 交互：每页一个主任务，跳转不超过两次\n",
      "templates/frontend/page.md": "# 页面：<名称>\n\n## 目的\n\n## 数据来源\n\n## 空态\n\n## 验收\n"
    }
  },
  delivery: {
    name: "COD/EVD 模板",
    files: {
      "templates/delivery/COD.md": "# <COD 编号>\n\n| 字段 | 内容 |\n|---|---|\n| 日期 | |\n| 阶段 | |\n| 改动 | |\n| 验证 | |\n\n## 证据\n",
      "templates/delivery/EVD.md": "# <EVD 编号>\n\n## 命令与输出\n\n```text\n<粘贴文本证据>\n```\n"
    }
  },
  plan: {
    name: "计划模板",
    files: {
      "templates/plan/PLN.md": "# <PLN 编号>\n\n## 目标\n\n## 范围\n\n## 阶段与验收\n\n## 风险\n"
    }
  }
};

/** 协作约定候选目录：环境变量优先，其次主仓库路径。 */
function govDirs(): readonly string[] {
  const dirs = [];
  if (process.env.C02_GOV_DIR) dirs.push(process.env.C02_GOV_DIR);
  dirs.push("D:/myprojecttool/docs/collaboration");
  return dirs;
}

/** 找最新协作约定文件；找不到返回 null。 */
function findGov(): string | null {
  for (const dir of govDirs()) {
    try {
      const files = readdirSync(dir).filter(/** 只取 GOV md。 */ (name: string) => name.startsWith("GOV-") && name.endsWith(".md"));
      if (files.length > 0) return join(dir, files.sort().pop() as string);
    } catch {
      continue;
    }
  }
  return null;
}

/** 写文件；已存在则跳过。 */
function writeIfAbsent(path: string, content: string): boolean {
  if (existsSync(path)) return false;
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content, "utf8");
  return true;
}

/** 批量写文件；已存在则跳过，返回实际新建的相对路径。 */
function writeFiles(rootDir: string, files: Record<string, string>, created: string[]): void {
  for (const [relative, content] of Object.entries(files)) {
    if (writeIfAbsent(join(rootDir, relative), content)) created.push(relative);
  }
}

/** 写全部内置模板。 */
function writeTemplates(rootDir: string, created: string[]): void {
  for (const template of Object.values(TEMPLATES)) {
    writeFiles(rootDir, template.files, created);
  }
}

/** 初始化文件集：.c01、协作约定副本、模板与 README。 */
export function initProjectFiles(rootDir: string, projectId: string, name: string, options: {
  readonly agreement: boolean; readonly templates: boolean;
}): readonly string[] {
  const created: string[] = [];
  const now = new Date().toISOString();
  const spec = writeDotC01(rootDir, { project: { specVersion: DOT_C01_SPEC_VERSION, projectId, name, createdAt: now },
    roles: [], nodes: [] });
  if (!spec.ok) fail("STORAGE_UNAVAILABLE");
  created.push(".c01/project.json", ".c01/roles.json", ".c01/nodes.json");
  writeFiles(rootDir, {
    "README.md": `# ${name}\n\n- 协作约定：docs/collaboration/\n- 模板：templates/\n- 项目定义：.c01/\n`
  }, created);
  if (options.agreement) writeAgreement(rootDir, now, created);
  if (options.templates) writeTemplates(rootDir, created);
  return created;
}

/** 写协作约定副本；找不到源文件时跳过。 */
function writeAgreement(rootDir: string, now: string, created: string[]): void {
  const source = findGov();
  if (source === null) return;
  const body = readFileSync(source, "utf8");
  const target = `docs/collaboration/${source.split(/[\\/]/).pop()}`;
  const stamped = `<!-- source: ${source}; syncedAt: ${now} -->\n${body}`;
  if (writeIfAbsent(join(rootDir, target), stamped)) created.push(target);
}

/** 初始化目录必须来自已登记且未撤销的原生目录选择；页面自填路径不产生授权。 */
function requireGrantedRoot(database: ServiceDatabase, rootDir: string): void {
  const normalized = resolve(rootDir).toLowerCase();
  const row = database.get<{ id: string }>(
    "SELECT id FROM directory_grant WHERE revoked_at IS NULL AND lower(normalized_path) = ?", [normalized]);
  if (!row) fail("SCOPE_DENIED");
}

/** 创建并初始化项目：登记 + 写文件，返回登记结果与文件清单。 */
export function createAndInit(database: ServiceDatabase, dataDirectory: string, request: RequestEnvelope, entry: string) {
  const rootDir = optionalText(request.params.rootDir, 512);
  if (rootDir === null) fail("INVALID_INPUT");
  requireGrantedRoot(database, rootDir);
  mkdirSync(rootDir, { recursive: true });
  if (existsSync(join(rootDir, ".c01"))) fail("CONFLICT_VERSION");
  // registerProject 读的是 rootPath；这里把 rootDir 映射过去，避免两套参数名。
  const registerRequest = { ...request, params: { ...request.params, rootPath: rootDir } };
  const registered = registerProject(database, dataDirectory, registerRequest, entry);
  const created = initProjectFiles(rootDir, registered.project.id, registered.project.name, {
    agreement: request.params.agreement !== false,
    templates: request.params.templates !== false
  });
  return { project: registered.project, created };
}

/** 模板清单。 */
export function listTemplates() {
  return Object.entries(TEMPLATES).map(/** 转成清单项。 */ ([id, value]) => ({
    id, name: value.name, files: Object.keys(value.files)
  }));
}

/** 应用模板到已有项目；返回写入清单。 */
export function applyTemplate(rootDir: string, templateId: string): readonly string[] {
  const template = TEMPLATES[templateId];
  if (!template) fail("NOT_FOUND");
  const created: string[] = [];
  for (const [relative, content] of Object.entries(template.files)) {
    if (writeIfAbsent(join(rootDir, relative), content)) created.push(relative);
  }
  return created;
}

/** 对已登记项目补初始化：已有 .c01 则跳过，其余文件按需补写。 */
export function initExisting(rootDir: string, projectId: string, name: string): { readonly skipped: boolean; readonly created: readonly string[] } {
  if (existsSync(join(rootDir, ".c01"))) return { skipped: true, created: [] };
  const created = initProjectFiles(rootDir, projectId, name, { agreement: true, templates: true });
  return { skipped: false, created };
}
