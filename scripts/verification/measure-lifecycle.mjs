import { execFileSync, spawn } from "node:child_process";
import Database from "better-sqlite3";

const exe = process.env.C01_EXE;
const dbPath = process.env.C01_DB;
const image = "MyProjectToolC01Internal.exe";
const runs = 3;

/** 短暂等待；用于轮询与稳定期。 */
function sleep(ms) {
  return new Promise(/** 等待指定毫秒后继续。 */ (resolve) => setTimeout(resolve, ms));
}

/** 读取启动探针行数；只读连接，不干扰业务进程写入。 */
function probeCount() {
  try {
    const db = new Database(dbPath, { readonly: true, fileMustExist: true });
    try {
      return db.prepare("SELECT COUNT(*) AS count FROM startup_probe").get().count;
    } finally {
      db.close();
    }
  } catch {
    return -1;
  }
}

/** 按镜像名列出本应用全部进程及其工作集；返回显式 PID 集合与合计兆字节。 */
function sampleProcesses() {
  const name = image.replace(".exe", "");
  const raw = execFileSync("powershell", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
    `Get-Process -Name '${name}' -ErrorAction SilentlyContinue | Select-Object Id,WorkingSet64 | ConvertTo-Json -Compress`],
    { encoding: "utf8" });
  const parsed = JSON.parse(raw.trim() === "" ? "[]" : raw.trim());
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const entries = list.map(/** 只取编号与工作集字节数。 */ (item) => ({ pid: item.Id, name,
    workingSetMb: item.WorkingSet64 / 1048576 }));
  return { entries, totalMb: Math.round(entries.reduce(/** 累加各进程工作集。 */ (sum, item) => sum + item.workingSetMb, 0) * 10) / 10 };
}

/** 结束本应用自己的全部进程；只作用于本验证实例，不触碰其他任务。 */
function stopOwnProcesses() {
  try {
    execFileSync("taskkill", ["/IM", image, "/F", "/T"], { stdio: "ignore" });
  } catch {
    // 已经没有实例时无需处理。
  }
}

/** 一次独立启动：记录启动至可用耗时、空闲工作集与进程集合，然后结束本次实例。 */
async function runOnce(index) {
  const before = probeCount();
  const startedAt = Date.now();
  const child = spawn(exe, [], { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  let readyMs = -1;
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (probeCount() > before) {
      readyMs = Date.now() - startedAt;
      break;
    }
    await sleep(200);
  }
  await sleep(25000);
  const sample = sampleProcesses();
  stopOwnProcesses();
  await sleep(6000);
  return { index, readyMs, probeRowsBefore: before, processCount: sample.entries.length,
    totalMb: sample.totalMb, pids: sample.entries.map(/** 只留编号与工作集。 */ (item) => `${item.pid}:${Math.round(item.workingSetMb)}MB`) };
}

const results = [];
for (let index = 1; index <= runs; index += 1) {
  results.push(await runOnce(index));
  process.stdout.write(`${JSON.stringify(results[results.length - 1])}\n`);
}
process.stdout.write(`SUMMARY ${JSON.stringify({ runs: results.length, readyMs: results.map(/** 逐次启动耗时。 */ (item) => item.readyMs), maxTotalMb: Math.max(...results.map(/** 逐次工作集。 */ (item) => item.totalMb)) })}\n`);
