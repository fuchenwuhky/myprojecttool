const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const outputDir = path.resolve(__dirname, '../docs/work-items/2026/C02/delivery/screenshots');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const baseUrl = 'file:///D:/myprojecttool-worktrees/C01-UI/design-draft/c02/index.html';

const tasks = [
  { name: 'P01-project-select', query: '#project-select', desc: 'P01 项目选择 (首屏)' },
  { name: 'P02-workbench', query: '#workbench', desc: 'P02 工作台看板 (默认首页)' },
  { name: 'P03-nodetree', query: '#nodetree', desc: 'P03 节点树与摘要抽屉' },
  { name: 'P04-node-detail', query: '#node-detail', desc: 'P04 节点详情 (二级页)' },
  { name: 'P05-plans', query: '#plans', desc: 'P05 工作计划书与 Markdown 排版' },
  { name: 'P06-artifacts', query: '#artifacts', desc: 'P06 成品与证据 (只读审查与预览)' },
  { name: 'P07-git', query: '#git', desc: 'P07 Git 提交记录 (只读流)' },
  { name: 'P08-raw-records', query: '#raw-records', desc: 'P08 原始记录 (独立一级页)' },
  { name: 'P09-team', query: '#team', desc: 'P09 成员与分工 (任职历史不可改写)' },
  { name: 'P10-settings', query: '#settings', desc: 'P10 设置与目录规范校验' },
  { name: 'S01-scenario-empty', query: '?scenario=empty#workbench', desc: 'S01 空态演示' },
  { name: 'S02-scenario-offline', query: '?scenario=offline#workbench', desc: 'S02 采集断开离线警示' },
  { name: 'S03-scenario-invalid-dir', query: '?scenario=invalid_dir#settings', desc: 'S03 目录不合规与待核对' },
  { name: 'S04-scenario-identity-mismatch', query: '?scenario=identity_mismatch#team', desc: 'S04 成员身份未上报异常' },
  { name: 'S05-project-switch-beta', query: '?project=proj-beta#workbench', desc: 'S05 项目切换无残留 (项目 B)' }
];

console.log('开始通过 Node.js 驱动 Edge 批量捕获高保真截图...');

for (const t of tasks) {
  const filePath = path.join(outputDir, `${t.name}.png`);
  const fullUrl = `${baseUrl}${t.query}`;
  console.log(`正在捕获 [${t.name}] (${t.desc})...`);

  const args = [
    '--headless=new',
    '--disable-gpu',
    `--screenshot=${filePath}`,
    '--window-size=1280,820',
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
