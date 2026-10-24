/**
 * @file read.ts
 * @description 读取仓库内文件：文本限 2MiB、受支持图片限 20MiB，路径必须落在项目根内；
 *  只读、不跟随链接出根、不按内容抓取任何远程资源；不可信 Markdown 标记为纯文本降级。
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import type { DocRenderMode } from "../../contracts/project/docs.js";
import { fail } from "../../contracts/common/result.js";
import { relativeSegments } from "../operations/safe-path.js";

/** 文本类型：可编辑、按 Markdown 或纯文本预览。 */
const TEXT = /\.(md|json|txt|log)$/i;

/** 图片类型：只预览，不进入文本编辑器。 */
const IMAGE_MIME: Readonly<Record<string, string>> = { ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp" };

/** 文本读取上限 2MiB；超限明确拒绝，不截断显示。 */
export const MAX_TEXT_BYTES = 2 * 1024 * 1024;

/** 图片预览上限 20MiB；超限明确拒绝。 */
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/** 一次磁盘读取的结果；正文或 dataUrl 二选一。 */
export interface DiskDoc {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly content: string | null;
  readonly dataUrl: string | null;
  readonly mime: string | null;
  readonly renderMode: DocRenderMode;
  readonly renderReasons: readonly string[];
}

/** 扩展名（小写，含点）；无扩展名返回空串。 */
function extensionOf(path: string): string {
  const index = path.lastIndexOf(".");
  return index < 0 ? "" : path.slice(index).toLowerCase();
}

/** 规范化只读路径：拒绝绝对路径、盘符、空段、上级跳转与 NUL；内部目录不开放读取。 */
export function normalizeReadPath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512 || value.includes("\u0000")) fail("INVALID_INPUT");
  const segments = relativeSegments(value);
  if (segments[0] === ".git" || segments[0] === ".c02") fail("SCOPE_DENIED");
  return segments.join("/");
}

/** 规范化真实路径；失败返回 null。 */
function realPath(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** 判断 target 是否在 root 内。 */
function inside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
}

/** 解析并核对目标真实路径；缺失、越界或非普通文件分别按稳定编号拒绝。 */
function checkedTarget(projectRoot: string, normalized: string): { target: string; bytes: number } {
  const target = join(projectRoot, normalized);
  if (!existsSync(target)) fail("NOT_FOUND");
  const root = realPath(projectRoot);
  const real = realPath(target);
  if (root === null || real === null || !inside(root, real)) fail("SCOPE_DENIED");
  const stat = statSync(real);
  if (!stat.isFile()) fail("UNSUPPORTED_TYPE");
  return { target: real, bytes: stat.size };
}

/** 找出会让渲染器执行脚本或隐式外联的 Markdown 片段；只给稳定原因，不回显正文。 */
export function inspectMarkdown(text: string): readonly string[] {
  const lower = text.toLowerCase();
  const reasons: string[] = [];
  if (/<(script|iframe|object|embed|style|link)\b/i.test(text)) reasons.push("RAW_ACTIVE_HTML");
  if (/\son[a-z]+\s*=/i.test(text)) reasons.push("EVENT_HANDLER");
  if (lower.includes("javascript:") || lower.includes("vbscript:") || lower.includes("data:text/html")) {
    reasons.push("ACTIVE_URL_SCHEME");
  }
  if (/!\[[^\]]*\]\(\s*(?:https?:)?\/\//i.test(text) || /<img\b[^>]*src\s*=\s*["']?(?:https?:)?\/\//i.test(text)) {
    reasons.push("REMOTE_IMAGE");
  }
  return reasons;
}

/** 读取文本文件；Markdown 含活动内容时降级为纯文本，让调用方按纯文本呈现。 */
function readText(target: string, normalized: string, bytes: number): DiskDoc {
  if (bytes > MAX_TEXT_BYTES) fail("TOO_LARGE");
  const content = readFileSync(target, "utf8");
  const sha256 = createHash("sha256").update(content, "utf8").digest("hex");
  const isMarkdown = extensionOf(normalized) === ".md";
  const reasons = isMarkdown ? inspectMarkdown(content) : [];
  const renderMode: DocRenderMode = isMarkdown && reasons.length === 0 ? "markdown" : "text";
  return { path: normalized, bytes, sha256, content, dataUrl: null, mime: null, renderMode, renderReasons: reasons };
}

/** 读取受支持图片；返回 data URL 供页面显示，不发起任何网络请求。 */
function readImage(target: string, normalized: string, bytes: number, mime: string): DiskDoc {
  if (bytes > MAX_IMAGE_BYTES) fail("TOO_LARGE");
  const data = readFileSync(target);
  const sha256 = createHash("sha256").update(data).digest("hex");
  return { path: normalized, bytes, sha256, content: null, dataUrl: `data:${mime};base64,${data.toString("base64")}`,
    mime, renderMode: "image", renderReasons: [] };
}

/** 读取一个文件；类型、大小与真实路径都按稳定编号判定。 */
export function readDiskDoc(projectRoot: string, relativePath: string): DiskDoc {
  const normalized = normalizeReadPath(relativePath);
  const extension = extensionOf(normalized);
  const mime = IMAGE_MIME[extension];
  if (!TEXT.test(normalized) && mime === undefined) fail("UNSUPPORTED_TYPE");
  const { target, bytes } = checkedTarget(projectRoot, normalized);
  return mime === undefined ? readText(target, normalized, bytes) : readImage(target, normalized, bytes, mime);
}
