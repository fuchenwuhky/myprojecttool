const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const outputDir = path.resolve(__dirname, '../../../docs/work-items/2026/C02/delivery/screenshots');
const mirrorDir = path.resolve(__dirname, '../screenshots');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}
if (!fs.existsSync(mirrorDir)) {
  fs.mkdirSync(mirrorDir, { recursive: true });
}

const baseUrl = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

// 截图任务清单：涵盖 10 个主页面、6 个测试场景以及 100%/150%/200% 三档缩放对照与中文空格路径验证
const tasks = [
  // 1. 十个主页面标准截图 (100% 缩放, 1280x820)
  { name: 'P01-project-select', query: '?hide_floating=true#project-select', desc: 'P01 项目选择 (首屏)' },
  { name: 'P02-workbench', query: '?hide_floating=true#workbench', desc: 'P02 工作台看板 (默认首页)' },
  { name: 'P03-nodetree', query: '?hide_floating=true#nodetree', desc: 'P03 工序流转折线图与摘要抽屉' },
  { name: 'P04-node-detail', query: '?hide_floating=true#node-detail', desc: 'P04 节点详情 (二级页)' },
  { name: 'P05-plans', query: '?hide_floating=true#plans', desc: 'P05 工作计划书与 Markdown 排版' },
  { name: 'P06-artifacts', query: '?hide_floating=true#artifacts', desc: 'P06 成品与证据 (只读审查与节点筛选)' },
  { name: 'P07-git', query: '?hide_floating=true#git', desc: 'P07 Git 提交记录 (只读流)' },
  { name: 'P08-raw-records', query: '?hide_floating=true#raw-records', desc: 'P08 原始记录 (独立一级页与角标联动)' },
  { name: 'P09-team', query: '?hide_floating=true#team', desc: 'P09 成员与分工 (任职历史不可改写)' },
  { name: 'P10-settings', query: '?hide_floating=true#settings', desc: 'P10 设置与目录规范校验' },

  // 2. 六个场景演示截图 (1280x820)
  { name: 'S01-scenario-empty', query: '?scenario=empty&hide_floating=true#workbench', desc: 'S01 空态演示' },
  { name: 'S02-scenario-offline', query: '?scenario=offline&hide_floating=true#workbench', desc: 'S02 采集断开离线警示' },
  { name: 'S03-scenario-invalid-dir', query: '?scenario=invalid_dir&hide_floating=true#settings', desc: 'S03 目录不合规与待核对' },
  { name: 'S04-scenario-identity-mismatch', query: '?scenario=identity_mismatch&hide_floating=true#team', desc: 'S04 成员身份未上报异常' },
  { name: 'S05-project-switch-beta', query: '?project=proj-beta&hide_floating=true#workbench', desc: 'S05 项目切换无残留 (项目 B)' },
  { name: 'S06-scenario-no-permission', query: '?scenario=no_permission&hide_floating=true#team', desc: 'S06 权限受限/只读保护场景演示' },

  // 3. N2/B02: 布局风险页 100% 缩放标准对照 (1280x820)
  { name: 'Z100-p02-workbench', query: '?hide_floating=true#workbench', width: 1280, height: 820, desc: 'Z100 100%缩放 P02 工作台看板' },
  { name: 'Z100-p03-nodetree', query: '?hide_floating=true#nodetree', width: 1280, height: 820, desc: 'Z100 100%缩放 P03 工序节点图与树' },
  { name: 'Z100-p06-artifacts', query: '?hide_floating=true#artifacts', width: 1280, height: 820, desc: 'Z100 100%缩放 P06 成品与证据三维筛选' },
  { name: 'Z100-p08-raw-records', query: '?hide_floating=true#raw-records', width: 1280, height: 820, desc: 'Z100 100%缩放 P08 原始事实记录' },

  // 4. N2/B02: 布局风险页 150% 缩放等效视口 (854x820，即 1280 / 1.5)
  { name: 'Z150-p02-workbench', query: '?hide_floating=true#workbench', width: 854, height: 820, desc: 'Z150 150%缩放等效视口(854px) P02 工作台看板' },
  { name: 'Z150-p03-nodetree', query: '?hide_floating=true#nodetree', width: 854, height: 820, desc: 'Z150 150%缩放等效视口(854px) P03 工序折线图与抽屉' },
  { name: 'Z150-p06-artifacts', query: '?hide_floating=true#artifacts', width: 854, height: 820, desc: 'Z150 150%缩放等效视口(854px) P06 表格与三维筛选' },
  { name: 'Z150-p08-raw-records', query: '?hide_floating=true#raw-records', width: 854, height: 820, desc: 'Z150 150%缩放等效视口(854px) P08 原始记录与页签' },

  // 5. N2/B02: 布局风险页 200% 缩放等效视口 (640x820，即 1280 / 2)
  { name: 'Z200-p02-workbench', query: '?hide_floating=true#workbench', width: 640, height: 820, desc: 'Z200 200%缩放等效视口(640px) P02 工作台看板' },
  { name: 'Z200-p03-nodetree', query: '?hide_floating=true#nodetree', width: 640, height: 820, desc: 'Z200 200%缩放等效视口(640px) P03 工序折线图与抽屉' },
  { name: 'Z200-p06-artifacts', query: '?hide_floating=true#artifacts', width: 640, height: 820, desc: 'Z200 200%缩放等效视口(640px) P06 表格横向滚动与工具栏折行' },
  { name: 'Z200-p08-raw-records', query: '?hide_floating=true#raw-records', width: 640, height: 820, desc: 'Z200 200%缩放等效视口(640px) P08 表格横向滚动与操作栏折行' },

  // 6. 兼容既有命名（R01/R02/R03）
  { name: 'R01-scale-200-p06', query: '?hide_floating=true#artifacts', width: 640, height: 820, desc: 'R01 200%缩放视口(640px) P06 表格横向滚动与筛选折行' },
  { name: 'R02-scale-200-p08', query: '?hide_floating=true#raw-records', width: 640, height: 820, desc: 'R02 200%缩放视口(640px) P08 表格横向滚动与操作栏折行' },
  { name: 'R03-chinese-space-path', query: '?project=proj-chinese-space&hide_floating=true#settings', width: 1280, height: 820, desc: 'R03 中文与空格路径工程在设置页的合规呈现' }
];

console.log('开始通过 Node.js 驱动 Edge 批量捕获高保真截图...');

// 可选命令行参数：传入任务名子集则只重拍这些任务（如 node capture.cjs Z150-p03-nodetree），不传则全量执行
const onlyNames = process.argv.slice(2);
const runTasks = onlyNames.length ? tasks.filter((t) => onlyNames.includes(t.name)) : tasks;
if (onlyNames.length && runTasks.length !== onlyNames.length) {
  const known = tasks.map((t) => t.name);
  const unknown = onlyNames.filter((n) => !known.includes(n));
  console.error(`未识别的任务名: ${unknown.join(', ')}；可用任务名见 tasks 清单`);
  process.exit(1);
}
console.log(`本次执行 ${runTasks.length}/${tasks.length} 项任务${onlyNames.length ? '（命令行指定子集）' : '（全量）'}。`);

for (const t of runTasks) {
  const filePath = path.join(outputDir, `${t.name}.png`);
  const fullUrl = `${baseUrl}${t.query}`;
  const width = t.width || 1280;
  const height = t.height || 820;
  console.log(`正在捕获 [${t.name}] (${t.desc}) [${width}x${height}]...`);

  const args = [
    '--headless=new',
    '--disable-gpu',
    // 虚拟时间预算：等页面初始化（含侧栏高亮等 DOMContentLoaded 同步逻辑）完成后再成像，
    // 消除单发截图模式下侧栏高亮偶发滞留默认项的时序竞态
    '--virtual-time-budget=2500',
    `--screenshot=${filePath}`,
    `--window-size=${width},${height}`,
    fullUrl
  ];

  const res = spawnSync(edgePath, args, { stdio: 'inherit' });
  if (fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    // 镜像同步至 design-draft/c02/screenshots/
    fs.copyFileSync(filePath, path.join(mirrorDir, `${t.name}.png`));
    console.log(`  -> 成功: ${stat.size} 字节 (已同步镜像)`);
  } else {
    console.error(`  -> 失败: 未生成文件`);
  }
}

console.log('所有页面与场景截图完成！');
