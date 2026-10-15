import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/**
 * 核对文档目录内所有 Markdown 的本地链接是否指向存在的文件。
 * 只检查仓库内的相对链接；外链、锚点与邮件链接跳过。发现悬空即逐条打印并以非零退出。
 */

/** 收集目录下全部 Markdown 文件；只走文件系统，不读 Git。 */
function collectMarkdown(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectMarkdown(path));
    else if (entry.name.endsWith(".md")) files.push(path);
  }
  return files;
}

/** 逐个文件核对本地链接；返回悬空清单，每条含来源文件与目标。 */
function findBrokenLinks(files) {
  const broken = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const clean = target.split("#")[0];
      if (clean === "") continue;
      if (!existsSync(resolve(dirname(file), clean))) broken.push({ file, target });
    }
  }
  return broken;
}

const root = process.argv[2] ?? "docs";
const files = collectMarkdown(root);
const broken = findBrokenLinks(files);
for (const item of broken) process.stdout.write(`BROKEN ${item.file} -> ${item.target}\n`);
process.stdout.write(`${JSON.stringify({ root, files: files.length, broken: broken.length })}\n`);
process.exitCode = broken.length === 0 ? 0 : 1;