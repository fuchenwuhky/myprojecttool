/**
 * 项目根内的可见文件：`.c01` 三文件、文档馆的 5000 份文档与节点证据目录。
 * 只写调用方给出的合成测试根之内，文件名与内容都是合成测试数据，不冒称真实业务记录。
 */

import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EMPTY_DAYS, RANGE_DAYS, dayText, iso, dayAt, pickDay } from "../seed.mjs";

/** `.c01` 交换规范版本；与 contracts/project/dotc01 的写入口径一致。 */
const SPEC_VERSION = 2;

/** 各分类目标数量；合计 5000，与交付的索引条目口径一致。 */
const DOC_CATEGORIES = Object.freeze([
  { key: "delivery", prefix: "DLV", count: 1200, dir: "docs/delivery" },
  { key: "acceptance", prefix: "ACC", count: 900, dir: "docs/acceptance" },
  { key: "decisions", prefix: "DEC", count: 700, dir: "docs/decisions" },
  { key: "handoff", prefix: "STA", count: 900, dir: "docs/handoff" },
  { key: "route", prefix: "CHK", count: 600, dir: "docs/route" },
  { key: "collaboration", prefix: "GOV", count: 400, dir: "docs/collaboration" },
  { key: "templates", prefix: "TPL", count: 288, dir: "docs/templates" }
]);

/** 长期文档（POS/BRD/GOV/MPL）固定占 plan 分类；页面把它们与按日文档分开呈现。 */
const LONG_TERM_DOCS = Object.freeze(["POS-0001-产品定位", "BRD-0001-业务需求", "GOV-0001-协作约定", "MPL-0001-总体计划"]);

/** 把 JSON 写到指定路径；调用方保证路径在合成测试根内。 */
function writeJson(path, value) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

/** 写 `.c01` 三文件（specVersion 2）；roles 为合成任职登记，nodes 为工序节点登记。 */
export function writeDotC01(paths, input) {
  const base = join(paths.project, ".c01");
  writeJson(join(base, "project.json"), { specVersion: SPEC_VERSION, projectId: input.projectId,
    name: input.projectName, createdAt: input.createdAt });
  writeJson(join(base, "roles.json"), { specVersion: SPEC_VERSION, roles: input.roles });
  writeJson(join(base, "nodes.json"), { specVersion: SPEC_VERSION, nodes: input.nodes });
}

/** 节点状态取值；覆盖进行中、已完成与中止，供页面状态与颜色核对。 */
const NODE_STATUS = Object.freeze(["已完成", "已完成", "已完成", "已完成", "进行中", "待开始", "已中止"]);

/** 由计划阶段生成节点登记；最后一个节点故意指向未登记任职，作为规范扫描的拒绝反例。 */
export function buildNodes(stages, roleIds, random) {
  return stages.map(/** 逐个阶段转节点。 */ (stage, index) => {
    const unknown = index === stages.length - 1;
    const owner = random.chance(0.15) ? null : random.pick(roleIds);
    return { id: stage.id, name: stage.name, status: random.pick(NODE_STATUS),
      ownerRoleId: unknown ? "role-未登记任职-反例" : owner,
      updatedAt: iso(dayAt(stage.day, random.between(8, 21), random.int(60))) };
  });
}

/** 文档正文：标题 + 中文段落 + 代码块；标题长度可控，用于长标题反例。 */
function docBody(title, random) {
  const lines = [`# ${title}`, "", "本文件为合成测试数据，不是真实业务记录。", ""];
  const paragraphs = random.between(2, 5);
  for (let step = 0; step < paragraphs; step += 1) {
    lines.push(`合成段落 ${step + 1}：核对接入、返工与复核的对应关系，约定编号与时间以本表为准。`, "");
  }
  if (random.chance(0.25)) lines.push("```text", `记录编号 ${random.int(100000)} 已归档`, "```", "");
  return lines.join("\n");
}

/** 生成一份文档记录：路径、正文与归档日期（用于分批提交）。 */
function docRecord(category, index, random) {
  const day = pickDay(random);
  const id = `${category.prefix}-${String(index).padStart(4, "0")}`;
  const title = `${id}-${["接入核对", "返工复核", "排版整改", "造数联调"][index % 4]}-${"很长的合成标题".repeat(1 + (index % 3))}`;
  const nested = index % 97 === 0 ? `批次-长期归档-第${index}批-路径长度反例/` : "";
  return { path: `${category.dir}/${dayText(day)}/${nested}${id}.md`, title, content: docBody(title, random), day };
}

/** 把文件修改时间改到归档日：文档列表按修改时间取日期，造数必须铺满整段区间才有黑白格。 */
function stampDay(file, day) {
  const at = new Date(dayAt(day, 12));
  utimesSync(file, at, at);
}

/** 写全部文档并返回清单；计划分类另写四份长期文档，合计 5000 份可索引文件。 */
export function writeDocs(paths, random) {
  const records = [];
  LONG_TERM_DOCS.forEach(/** 长期文档放在 plan 分类，日期取区间起点。 */ (name, index) => {
    records.push({ path: `docs/plan/${name}.md`, title: name, content: docBody(name, random), day: index % 3 });
  });
  const planFiller = 12 - LONG_TERM_DOCS.length;
  for (let index = 0; index < planFiller; index += 1) {
    const record = docRecord({ key: "plan", prefix: "PLN", dir: "docs/plan" }, index, random);
    records.push(record);
  }
  for (const category of DOC_CATEGORIES) {
    for (let index = 1; index <= category.count; index += 1) records.push(docRecord(category, index, random));
  }
  for (const record of records) {
    const file = join(paths.project, record.path);
    mkdirSync(join(paths.project, record.path, ".."), { recursive: true });
    writeFileSync(file, record.content, "utf8");
    stampDay(file, record.day);
  }
  return records;
}

/** 证据文件名样例；含中文、空格与长名，供证据页排版核对。 */
function evidenceName(index, random) {
  const kind = random.pick(["核对记录", "日志转录", "命令输出", "截图说明"]);
  return `${String(index).padStart(3, "0")}-${kind}-${"长文件名".repeat(1 + (index % 3))}.${random.pick(["md", "log", "txt"])}`;
}

/** 节点证据的归档日：按序号铺进 30 天，落在无数据日时归到首日。 */
export function evidenceDay(index) {
  const day = index % RANGE_DAYS;
  return EMPTY_DAYS.includes(day) ? 0 : day;
}

/** 为一批节点写证据目录；约每 17 个节点留一个空目录反例，按归档日返回可提交的相对路径。 */
export function writeEvidence(paths, nodes, random, offset = 0) {
  const byDay = new Map();
  let directories = 0;
  let files = 0;
  nodes.forEach(/** 逐节点写 0～3 份证据。 */ (node, position) => {
    const index = offset + position;
    const dir = join(paths.evidence, node.id);
    mkdirSync(dir, { recursive: true });
    directories += 1;
    const day = evidenceDay(index);
    byDay.set(day, [...(byDay.get(day) ?? []), `evidence/${node.id}`]);
    const skip = index % 17 === 0 && index !== offset + nodes.length - 1;
    const count = skip ? 0 : random.between(1, 3);
    for (let step = 0; step < count; step += 1) {
      const body = `合成证据 ${node.name} / 第 ${step + 1} 份\n记录：本文件不是真实业务材料。\n`;
      writeFileSync(join(dir, evidenceName(step + 1, random)), body, "utf8");
      files += 1;
    }
  });
  return { directories, files, byDay };
}
