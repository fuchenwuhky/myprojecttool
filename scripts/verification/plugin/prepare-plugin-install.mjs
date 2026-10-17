import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { protectBytes, resolveHelper, sha256, unprotectBytes } from "./protected-store.mjs";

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

/** 备份单个文件：明文只在内存里，落盘的是 DPAPI 密文；写完立即解密回读核对，确认可恢复。
 *  entry 为 {name, profile, destination, helper}，返回该文件的完整性记录。 */
function backupFile(entry) {
  const { name, profile, destination, helper } = entry;
  const plain = readFileSync(join(profile, name));
  const target = join(destination, name);
  const cipher = protectBytes(helper, destination, target, plain);
  const roundTrip = unprotectBytes(helper, destination, target);
  if (!roundTrip.equals(plain)) throw new Error("PROTECTION_VERIFY_FAILED");
  return { plaintextSha256: sha256(plain), ciphertextSha256: sha256(cipher), plaintextBytes: plain.length,
    ciphertextBytes: cipher.length };
}

/** 备份到唯一批次目录并返回清单：已存在的批次目录一律拒绝，不覆盖旧备份。
 *  只写四个配置文件的**受保护副本**；不递归复制、不读取登录材料、不在磁盘上留下明文。
 *  profile 为要备份的目录，root 为备份根目录，id 为批次编号；options.helper 可覆盖助手路径。 */
export function prepareBackup(profile, root, id = makeBatchId(), options = {}) {
  const destination = join(root, id);
  if (existsSync(destination)) throw new Error("BATCH_EXISTS");
  mkdirSync(destination, { recursive: true });
  const helper = resolveHelper(options.helper);
  const records = {};
  try {
    for (const name of files) {
      if (!existsSync(join(profile, name))) continue;
      records[name] = backupFile({ name, profile, destination, helper });
    }
    const manifest = { batchId: id, profile, protection: "dpapi-current-user", helper: "protect.ps1",
      files: records, createdAt: new Date().toISOString(),
      note: "备份文件是当前用户 DPAPI 密文，不是明文；恢复前先核对完整性，只撤回本项目条目并保留用户后来改动。" };
    writeFileSync(join(destination, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    return { batchId: id, directory: destination, manifest };
  } catch (error) {
    // 失败时清理半成品批次；源文件从未被改动，也没有写出明文副本。
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1]?.endsWith("prepare-plugin-install.mjs")) {
  const profile = process.argv[2] ?? defaultProfile;
  const prepared = prepareBackup(profile, recoveryRoot);
  process.stdout.write(`${JSON.stringify({ batch: prepared.batchId, directory: prepared.directory,
    protectedFiles: Object.keys(prepared.manifest.files) })}\n`);
  process.stdout.write(`下一步：1) 应用内登记来源并开最长 120 秒发现窗口并记录来源编号；2) 正常退出 dsh；` +
    `3) 用已核实的官方插件入口安装本地 tarball；4) 在 profile 的 cordis.patch.yml 追加本项目一行；` +
    `5) 重开 dsh 并核对条目；6) 新建空白会话并核对候选后 run.bind。\n` +
    `撤回：先停止本项目采集并撤销身份、确认指针不再给旧许可，再运行 ` +
    `node scripts/verification/plugin/restore-plugin-profile.mjs ${prepared.directory} --profile ${profile}\n`);
}
