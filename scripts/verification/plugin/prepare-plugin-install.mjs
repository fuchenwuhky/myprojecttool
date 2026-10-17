import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** 默认 profile：用户明确要求时才用第一个参数覆盖；不初始化另一套 profile。 */
const defaultProfile = join(homedir(), ".dsh-desktop-official", "profiles", "desktop");
/** 备份只放仓库外本机应用目录，按批次分目录，不覆盖历史批次。 */
const recoveryRoot = join(process.env.LOCALAPPDATA ?? homedir(), "myprojecttool", "C01", "recovery");
const files = ["package.json", "pnpm-lock.yaml", "cordis.patch.yml", "pnpm-workspace.yaml"];

/** 生成本次唯一批次编号：时间到毫秒加随机后缀，同一秒内也不会重复。 */
export function makeBatchId(now = new Date()) {
  const stamp = now.toISOString().replaceAll(/[-:.]/g, "").replace("T", "-").replace("Z", "");
  return `${stamp}-${Math.floor(Math.random() * 0x10000).toString(16).padStart(4, "0")}`;
}

/** 备份到唯一批次目录并返回清单：已存在的批次目录一律拒绝，不覆盖旧备份。
 *  profile 为要备份的目录，root 为备份根目录；只复制四个非秘密文件，不递归复制、不读取登录材料。 */
export function prepareBackup(profile, root, id = makeBatchId()) {
  const destination = join(root, id);
  if (existsSync(destination)) throw new Error("BATCH_EXISTS");
  mkdirSync(destination, { recursive: true });
  const hashes = {};
  for (const name of files) {
    const source = join(profile, name);
    if (!existsSync(source)) continue;
    const bytes = readFileSync(source);
    hashes[name] = createHash("sha256").update(bytes).digest("hex");
    copyFileSync(source, join(destination, name));
  }
  const manifest = { batchId: id, profile, files: hashes, createdAt: new Date().toISOString(),
    note: "只备份这四个非秘密文件；恢复用 restore-plugin-profile.mjs，只撤回本项目条目并保留用户后来改动。" };
  writeFileSync(join(destination, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  return { batchId: id, directory: destination, manifest };
}

if (process.argv[1]?.endsWith("prepare-plugin-install.mjs")) {
  const profile = process.argv[2] ?? defaultProfile;
  const prepared = prepareBackup(profile, recoveryRoot);
  process.stdout.write(`${JSON.stringify({ batch: prepared.batchId, directory: prepared.directory,
    backedUp: Object.keys(prepared.manifest.files) })}\n`);
  process.stdout.write(`下一步：1) 应用内登记来源并开最长 120 秒发现窗口并记录来源编号；2) 正常退出 dsh；` +
    `3) 用桌面 Plugins 页安装本地 tarball；4) 在 profile 的 cordis.patch.yml 追加本项目一行；` +
    `5) 重开 dsh 并核对条目；6) 新建空白会话并核对候选后 run.bind。\n` +
    `撤回：node scripts/verification/plugin/restore-plugin-profile.mjs ${prepared.directory} --profile ${profile}\n`);
}
