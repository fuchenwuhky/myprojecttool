const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
// B05: 正确解析到 docs/work-items/2026/C02/delivery/screenshots
const outputDir = path.resolve(__dirname, '../../../docs/work-items/2026/C02/delivery/screenshots');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const baseUrl = pathToFileURL(path.resolve(__dirname, '../index.html')).href;

// 截图任务清单：涵盖 10 个主页面、6 个测试场景以及 200% 视口/中文空格路径验证
const tasks = [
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
  { name: 'S01-scenario-empty', query: '?scenario=empty&hide_floating=true#workbench', desc: 'S01 空态演示' },
  { name: 'S02-scenario-offline', query: '?scenario=offline&hide_floating=true#workbench', desc: 'S02 采集断开离线警示' },
  { name: 'S03-scenario-invalid-dir', query: '?scenario=invalid_dir&hide_floating=true#settings', desc: 'S03 目录不合规与待核对' },
  { name: 'S04-scenario-identity-mismatch', query: '?scenario=identity_mismatch&hide_floating=true#team', desc: 'S04 成员身份未上报异常' },
  { name: 'S05-project-switch-beta', query: '?project=proj-beta&hide_floating=true#workbench', desc: 'S05 项目切换无残留 (项目 B)' },
  { name: 'S06-scenario-no-permission', query: '?scenario=no_permission&hide_floating=true#team', desc: 'S06 权限受限/只读保护场景演示' },
  { name: 'R01-scale-200-p06', query: '?hide_floating=true#artifacts', width: 640, height: 820, desc: 'R01 200%缩放视口(640px) P06 表格横向滚动与筛选折行' },
  { name: 'R02-scale-200-p08', query: '?hide_floating=true#raw-records', width: 640, height: 820, desc: 'R02 200%缩放视口(640px) P08 表格横向滚动与操作栏折行' },
  { name: 'R03-chinese-space-path', query: '?project=proj-chinese-space&hide_floating=true#settings', desc: 'R03 中文与空格路径工程在设置页的合规呈现' }
];

console.log('开始通过 Node.js 驱动 Edge 批量捕获高保真截图...');

for (const t of tasks) {
  const filePath = path.join(outputDir, `${t.name}.png`);
  const fullUrl = `${baseUrl}${t.query}`;
  const width = t.width || 1280;
  const height = t.height || 820;
  console.log(`正在捕获 [${t.name}] (${t.desc}) [${width}x${height}]...`);

  const args = [
    '--headless=new',
    '--disable-gpu',
    `--screenshot=${filePath}`,
    `--window-size=${width},${height}`,
    fullUrl
  ];

  const res = spawnSync(edgePath, args, { stdio: 'inherit' });
  if (fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    console.log(`  -> 成功: ${stat.size} 字节`);
  } else {
    console.error(`  -> 失败: 未生成文件`);
  }
}

console.log('所有页面与场景截图完成！');
