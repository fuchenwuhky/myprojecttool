import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const profile = join(homedir(), ".dsh-desktop-official", "profiles", "desktop");
const recovery = join(process.env.LOCALAPPDATA ?? homedir(), "myprojecttool", "C01", "recovery");
const files = ["package.json", "pnpm-lock.yaml", "cordis.patch.yml", "pnpm-workspace.yaml"];

/** 只备份路线指定的四个非秘密配置文件；不递归复制整个 profile，不复制登录材料。 */
function backup() {
  mkdirSync(recovery, { recursive: true });
  const hashes = {};
  for (const name of files) {
    const source = join(profile, name);
    if (!existsSync(source)) continue;
    const bytes = readFileSync(source);
    hashes[name] = createHash("sha256").update(bytes).digest("hex");
    copyFileSync(source, join(recovery, `${name}.bak`));
  }
  return hashes;
}

/** 读取 profile 当前的 bundle 列表；只用于打印核对信息，不改动 profile。 */
function bundles() {
  const manifest = join(profile, "package.json");
  if (!existsSync(manifest)) return [];
  const parsed = JSON.parse(readFileSync(manifest, "utf8"));
  return parsed?.dsh?.profile?.bundles ?? [];
}

const hashes = backup();
const manifest = { profile, recovery, files: hashes, bundles: bundles(), createdAt: new Date().toISOString(),
  note: "只备份指定非秘密文件；恢复时按同名 .bak 覆盖回 profile，并删除本项目追加的那一行配置。" };
writeFileSync(join(recovery, "backup-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
process.stdout.write(`${JSON.stringify({ recovery, backedUp: Object.keys(hashes), bundleCount: manifest.bundles.length })}\n`);
process.stdout.write(`下一步：1) 应用内登记来源并开最长 120 秒发现窗口并记录来源编号；2) 正常退出 dsh；3) 用桌面 Plugins 页安装本地 tarball；4) 在 profile 的 cordis.patch.yml 追加一行，config 填 configRef=%LOCALAPPDATA%\\myprojecttool\\C01\\collector-config 与 sourceId=<来源编号>；5) 重开 dsh 并核对条目；6) 新建空白会话并核对候选后 run.bind。\n`);
