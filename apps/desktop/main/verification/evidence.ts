import { app } from "electron";
import { existsSync, lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const directoryName = "C01 验证记录";

/** 是否为文档公开的固定内部验证运行；只由启动参数决定，页面无法设置。 */
export function isVerificationRun(): boolean {
  return process.argv.includes("--c01-verify");
}

/** 固定验证使用的项目目录：位于本应用数据目录内，路径含中文与空格，由本应用新建。 */
export function verificationDirectory(): string {
  const directory = join(app.getPath("userData"), "C01 验证项目目录");
  if (!existsSync(directory)) mkdirSync(directory);
  return directory;
}

/** 核验证明根必须是本应用数据目录下真实存在的普通目录，拒绝链接和未知对象。 */
function assertSafeRoot(root: string): void {
  const attributes = lstatSync(root);
  if (attributes.isSymbolicLink() || !attributes.isDirectory()) throw new Error("EVIDENCE_ROOT_UNSAFE");
}

/** 在应用自己的数据目录下为本次运行新建唯一证明目录；不覆盖任何既有材料。 */
export function createRunDirectory(userDataPath: string): string {
  const root = join(userDataPath, directoryName);
  if (!existsSync(root)) mkdirSync(root);
  assertSafeRoot(root);
  const leaf = join(root, `${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${process.pid}`);
  mkdirSync(leaf);
  return leaf;
}

/** 写入本次固定内部验证的画面与脱敏结果；只写本应用数据目录，需要时由仓库外受控位置取回。 */
export function writeReport(directory: string, report: Record<string, unknown>, screenshot: Buffer): void {
  writeFileSync(join(directory, "diagnostic.png"), screenshot, { flag: "wx" });
  const output = { ...report, screenshot: { file: "diagnostic.png", bytes: screenshot.length,
    sha256: createHash("sha256").update(screenshot).digest("hex") } };
  writeFileSync(join(directory, "installed-check.json"), `${JSON.stringify(output, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
}
