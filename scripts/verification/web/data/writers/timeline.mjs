/**
 * 合成项目的提交时间线：main 上按 30 天逐日提交文档与证据，再建三个分支各留两次提交，
 * 让 Git 页能核对当前分支、多分支与分页；作者与时间都是合成值，不触碰任何真实仓库。
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RANGE_DAYS, dayAt, dayText, iso } from "../seed.mjs";
import { checkout, commitPaths, createBranch, initRepository } from "./git.mjs";

/** `.c01` 三文件在首日一并提交，便于从历史里核对登记来源；备份目录不进提交。 */
const C01_PATHS = Object.freeze([".gitignore", ".c01/project.json", ".c01/roles.json", ".c01/nodes.json"]);

/** 文档保存会在 `.c02/file-backup` 留备份；只忽略备份目录，其余照常入库。 */
const GITIGNORE = ".c02/file-backup/\n";

/** 三个合成分支；每个分支两次提交，时间落在区间最后一天。 */
const BRANCH_PLAN = Object.freeze([
  { name: "feat/nodes", topic: "节点树筛选", steps: ["调整筛选条件", "补充空结果说明"] },
  { name: "fix/scan", topic: "扫描账本", steps: ["修正批次计数", "补充拒绝原因"] },
  { name: "docs/archive", topic: "档案馆分类", steps: ["拆分长期文档", "补充按日分类"] }
]);

/** 把文档与证据按归档日归组；同一天的文件在同一次提交里。 */
function pathsByDay(input) {
  const byDay = new Map();
  const push = /** 追加一条当日路径。 */ (day, path) => byDay.set(day, [...(byDay.get(day) ?? []), path]);
  for (const record of input.docs) push(record.day, record.path);
  for (const [day, paths] of input.evidenceByDay) for (const path of paths) push(day, path);
  for (const path of C01_PATHS) push(0, path);
  return byDay;
}

/** 逐日提交；返回 main 上的提交数。 */
function commitDays(project, byDay) {
  let commits = 0;
  for (let day = 0; day < RANGE_DAYS; day += 1) {
    const paths = byDay.get(day) ?? [];
    if (paths.length === 0) continue;
    commitPaths(project, { message: `合成数据 ${dayText(day)}：文档与证据 ${paths.length} 项`,
      dateIso: iso(dayAt(day, 20)), paths });
    commits += 1;
  }
  return commits;
}

/** 在分支上写一份只属于该分支的文档并提交一次。 */
function commitBranchStep(project, plan, step, hour) {
  const relative = `docs/route/CHK-9${plan.name.length}-${plan.topic}-${step + 1}.md`;
  mkdirSync(join(project, relative, ".."), { recursive: true });
  writeFileSync(join(project, relative), `# ${plan.topic}第 ${step + 1} 步\n\n本文件只存在于分支 ${plan.name}。\n`, "utf8");
  commitPaths(project, { message: `${plan.name}：${plan.steps[step]}`,
    dateIso: iso(dayAt(RANGE_DAYS - 1, hour)), paths: [relative] });
}

/** 整个时间线：初始化仓库、逐日提交、建三个分支各两次提交，最后切回 main。 */
export function commitTimeline(project, input) {
  initRepository(project);
  writeFileSync(join(project, ".gitignore"), GITIGNORE, "utf8");
  const commits = commitDays(project, pathsByDay(input));
  let branchCommits = 0;
  for (const plan of BRANCH_PLAN) {
    createBranch(project, plan.name, "main");
    plan.steps.forEach(/** 每个分支按顺序提交两次。 */ (step, index) => {
      commitBranchStep(project, plan, index, 21 + index);
      branchCommits += 1;
    });
  }
  checkout(project, "main");
  return { commits, branchCommits, branches: BRANCH_PLAN.map(/** 只取分支名。 */ (plan) => plan.name) };
}
