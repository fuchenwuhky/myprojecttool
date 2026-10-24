/**
 * @file safe-path.ts
 * @description 项目内路径的安全解析：根目录、目标与所有已存在祖先都不得是链接/目录连接，
 *  真实路径必须仍在项目根内；只在全部校验通过后才创建缺失目录。校验函数纯只读，写操作单独调用。
 */
import { existsSync, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fail } from "../../contracts/common/result.js";

/** 把项目内相对路径拆成段；拒绝空段、`.`、`..` 与盘符/绝对路径。 */
export function relativeSegments(value: string): readonly string[] {
  const normalized = value.replace(/\\/g, "/");
  if (isAbsolute(normalized) || /^[a-zA-Z]:/.test(normalized)) fail("INVALID_INPUT");
  const segments = normalized.split("/");
  if (segments.some(/** 拒绝空段与上级跳转。 */ (segment) => segment === "" || segment === "." || segment === "..")) fail("INVALID_INPUT");
  return segments;
}

/** 校验项目根存在、不是链接，返回真实路径；根本身是链接即拒绝。 */
export function assertRoot(root: string): string {
  if (!existsSync(root)) fail("NOT_FOUND");
  const attributes = lstatSync(root);
  if (attributes.isSymbolicLink() || !attributes.isDirectory()) fail("SCOPE_DENIED");
  return realpathSync(root);
}

/** 判断 child 是否在 parent 内；用真实路径比较，不接受字符串前缀。 */
function inside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
}

/** 逐段检查已存在祖先：链接、非目录或真实路径越界都拒绝；不创建任何内容。 */
export function assertAncestors(root: string, segments: readonly string[]): void {
  const realRoot = assertRoot(root);
  let current = realRoot;
  for (let index = 0; index < segments.length - 1; index += 1) {
    current = join(current, segments[index] as string);
    if (!existsSync(current)) return;
    const attributes = lstatSync(current);
    if (attributes.isSymbolicLink() || !attributes.isDirectory()) fail("SCOPE_DENIED");
    if (!inside(realRoot, realpathSync(current))) fail("SCOPE_DENIED");
  }
}

/** 拒绝已存在的目标本身是链接；不存在是正常状态。 */
export function assertTargetNotLink(root: string, segments: readonly string[]): void {
  const target = join(assertRoot(root), ...segments);
  if (existsSync(target) && lstatSync(target).isSymbolicLink()) fail("SCOPE_DENIED");
}

/** 创建缺失祖先并再次校验真实路径；返回目标绝对路径。只在全部前置校验通过后调用。 */
export function ensureParents(root: string, segments: readonly string[]): string {
  assertAncestors(root, segments);
  const realRoot = assertRoot(root);
  let current = realRoot;
  for (let index = 0; index < segments.length - 1; index += 1) {
    current = join(current, segments[index] as string);
    if (!existsSync(current)) mkdirSync(current);
    const attributes = lstatSync(current);
    if (attributes.isSymbolicLink() || !attributes.isDirectory()) fail("SCOPE_DENIED");
    if (!inside(realRoot, realpathSync(current))) fail("SCOPE_DENIED");
  }
  return join(realRoot, ...segments);
}

/** 只做只读校验并返回绝对路径；不创建目录。 */
export function resolveChecked(root: string, segments: readonly string[]): string {
  assertAncestors(root, segments);
  assertTargetNotLink(root, segments);
  return join(assertRoot(root), ...segments);
}

/** 解析并校验目录（如备份目录）：逐段拒绝链接并按需创建，返回真实路径。 */
export function ensureDirectory(root: string, relativeDir: string): string {
  const segments = relativeSegments(relativeDir);
  const target = ensureParents(root, [...segments, ".keep"]);
  const directory = join(target, "..");
  if (!existsSync(directory)) mkdirSync(directory);
  const realRoot = assertRoot(root);
  const realDirectory = realpathSync(directory);
  if (!inside(realRoot, realDirectory) && realDirectory !== realRoot) fail("SCOPE_DENIED");
  return realDirectory;
}

/** 供测试与调用方判断路径是否只是相对项目根；解析到绝对路径但不要求存在。 */
export function bareAbsolute(root: string, relativePath: string): string {
  return resolve(join(root, relativePath));
}
