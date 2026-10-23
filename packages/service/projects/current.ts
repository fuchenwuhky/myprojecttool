/**
 * @file current.ts
 * @description 当前项目指针：以数据目录内的 JSON 文件记录用户选中的项目，
 *  读取时校验文件内容与项目存在性，写入用临时文件+改名，不接受任意路径。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** 指针文件名；固定在数据目录内。 */
const fileName = "current-project.json";

/** 指针文件路径。 */
export function currentProjectFile(dataDirectory: string): string {
  return join(dataDirectory, fileName);
}

/** 读取指针：缺失、损坏或字段不合规一律返回 null，由调用方回退。 */
export function readCurrentProjectId(path: string): string | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { projectId?: unknown };
    return typeof parsed.projectId === "string" && parsed.projectId.length > 0 ? parsed.projectId : null;
  } catch {
    return null;
  }
}

/** 写入指针；先写临时文件再改名，目录不存在时创建。 */
export function writeCurrentProjectId(path: string, projectId: string): boolean {
  try {
    const directory = dirname(path);
    if (!existsSync(directory)) mkdirSync(directory, { recursive: true });
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, `${JSON.stringify({ projectId, updatedAt: new Date().toISOString() }, null, 2)}\n`, "utf8");
    renameSync(temporary, path);
    return true;
  } catch {
    return false;
  }
}

/** 从候选项目列表中解析当前项目：指针优先，其次第一条；无项目返回 null。 */
export function pickCurrentProject<T extends { readonly id: string }>(items: readonly T[], pointer: string | null): T | null {
  if (items.length === 0) return null;
  const matched = pointer === null ? undefined : items.find(/** 匹配指针指向的项目。 */ (item) => item.id === pointer);
  return matched ?? items[0] ?? null;
}
