const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
// B05: 正确解析到 docs/work-items/2026/C02/delivery/screenshots
const outputDir = path.resolve(__dirname, '../../../docs/work-items/2026/C02/delivery/screenshots');

if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const baseUrl = 'file:///D:/myprojecttool-worktrees/C01-UI/design-draft/c02/index.html';

// B04: 截图时统一附带 hide_floating=true，隐藏浮动演示切换条，避免遮挡正文与底部操作
const tasks = [
  { name: 'P01-project-select', query: '?hide_floating=true#project-select', desc: 'P01 项目选择 (首屏)' },
  { name: 'P02-workbench', query: '?hide_floating=true#workbench', desc: 'P02 工作台看板 (默认首页)' },
  { name: 'P03-nodetree', query: '?hide_floating=true#nodetree', desc: 'P03 工序流转折线图与摘要抽屉' },
  { name: 'P04-node-detail', query: '?hide_floating=true#node-detail', desc: 'P04 节点详情 (二级页)' },
  { name: 'P05-plans', query: '?hide_floating=true#plans', desc: 'P05 工作计划书与 Markdown 排版' },
  { name: 'P06-artifacts', query: '?hide_floating=true#artifacts', desc: 'P06 成品与证据 (只读审查与预览)' },
  { name: 'P07-git', query: '?hide_floating=true#git', desc: 'P07 Git 提交记录 (只读流)' },
  { name: 'P08-raw-records', query: '?hide_floating=true#raw-records', desc: 'P08 原始记录 (独立一级页)' },
  { name: 'P09-team', query: '?hide_floating=true#team', desc: 'P09 成员与分工 (任职历史不可改写)' },
  { name: 'P10-settings', query: '?hide_floating=true#settings', desc: 'P10 设置与目录规范校验' },
  { name: 'S01-scenario-empty', query: '?scenario=empty&hide_floating=true#workbench', desc: 'S01 空态演示' },
  { name: 'S02-scenario-offline', query: '?scenario=offline&hide_floating=true#workbench', desc: 'S02 采集断开离线警示' },
  { name: 'S03-scenario-invalid-dir', query: '?scenario=invalid_dir&hide_floating=true#settings', desc: 'S03 目录不合规与待核对' },
  { name: 'S04-scenario-identity-mismatch', query: '?scenario=identity_mismatch&hide_floating=true#team', desc: 'S04 成员身份未上报异常' },
  { name: 'S05-project-switch-beta', query: '?project=proj-beta&hide_floating=true#workbench', desc: 'S05 项目切换无残留 (项目 B)' }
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
