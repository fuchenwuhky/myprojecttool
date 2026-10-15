import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { build } from "vite";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const staging = join(root, "out", "collector-plugin");
const bundleName = "@myprojecttool/c01-collector";
const bundleVersion = "0.2.0";
const rowId = "myprojecttool-c01-collector";

/** 写出插件包清单：声明唯一 bundle patch 与入口，不声明依赖、安装脚本或构建步骤。 */
function writeManifest() {
  const manifest = {
    name: bundleName,
    version: bundleVersion,
    private: true,
    description: "C01 内部验证：受限会话观察插件，只上报白名单摘要",
    type: "module",
    main: "index.js",
    exports: { ".": "./index.js", "./package.json": "./package.json" },
    files: ["index.js", "protect.ps1", "cordis.patch.yml"],
    license: "MIT",
    dsh: { bundle: { patch: "./cordis.patch.yml" } }
  };
  writeFileSync(join(staging, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

/** 写出 bundle patch：只插入本项目一行，行 id 与包名保持唯一。 */
function writePatch() {
  const lines = ["# C01 内部验证插件：只插入本项目自己的行，不改动其他 bundle 的条目。", "- insert:",
    `    - id: ${rowId}`, `      name: '${bundleName}'`, "      config: {}"];
  writeFileSync(join(staging, "cordis.patch.yml"), `${lines.join("\n")}\n`, "utf8");
}

/** 用锁定版本的 Vite 把插件入口与自有依赖打成一个 ESM 文件；Node 内建模块保持外部导入。 */
async function bundleEntry() {
  await build({
    configFile: false,
    logLevel: "warn",
    build: {
      outDir: staging,
      emptyOutDir: false,
      minify: false,
      target: "node20",
      lib: { entry: join(root, "packages", "collectors", "dsh", "plugin", "entry.ts"), formats: ["es"], fileName: /** 固定输出文件名，插件入口必须是 index.js。 */ () => "index.js" },
      rollupOptions: { external: [/^node:/] }
    }
  });
}

/** 复制受审阅的固定保护助手到插件包；助手随包交付，固定解释器与脚本路径。 */
function copyHelper() {
  copyFileSync(join(root, "packages", "collectors", "windows", "protect.ps1"), join(staging, "protect.ps1"));
}

/** 在暂存目录生成 tarball，并返回文件名、字节数与 SHA-256。 */
function pack() {
  const npmCli = join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  const result = spawnSync(process.execPath, [npmCli, "pack", "--pack-destination", staging], {
    cwd: staging, encoding: "utf8", windowsHide: true, timeout: 120000
  });
  if (result.status !== 0) throw new Error(`PACK_FAILED:${(result.stderr ?? "").trim().slice(0, 120)}`);
  const name = result.stdout.trim().split(/\r?\n/).pop();
  if (!name) throw new Error("PACK_RESULT_MISSING");
  const bytes = readFileSync(join(staging, name));
  return { file: join(staging, name), name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** 生成预构建插件包：清理暂存目录、打包入口与助手、写出清单与 patch，最后生成 tarball。 */
async function main() {
  try {
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(staging, { recursive: true });
    writeManifest();
    writePatch();
    copyHelper();
    await bundleEntry();
    const packed = pack();
    process.stdout.write(`${JSON.stringify({ bundle: bundleName, version: bundleVersion, rowId,
      tarball: packed.file, tarballBytes: packed.bytes, tarballSha256: packed.sha256 })}\n`);
  } catch (error) {
    process.stderr.write(`PLUGIN_BUILD_UNAVAILABLE:${error instanceof Error ? error.message : "UNKNOWN"}\n`);
    process.exitCode = 1;
  }
}

await main();
