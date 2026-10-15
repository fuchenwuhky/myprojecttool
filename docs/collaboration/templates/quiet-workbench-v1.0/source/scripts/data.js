/* 本文件全部为虚构示例；不读取项目文件、工具记录或后台服务。 */
window.Draft = {
  state: { page: 'plan', tab: 'all', expanded: null, record: null, raw: false, scenario: 'normal' },
  icons: {
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
    history: '<path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7m2-4v5l3 2"/>',
    folder: '<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Zm0 3h18"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
    sliders: '<path d="M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    document: '<path d="M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8M8 16h6"/>',
    alert: '<path d="m12 3 10 18H2L12 3Zm0 6v5m0 3v1"/>',
    search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    check: '<path d="m5 12 4 4L19 6"/>'
  },
  steps: [
    { id: '1', title: '搭建项目结构与基础检查', status: '已提交',
      subtitle: '施工者已提交结果，等待验收',
      task: '按功能整理文件，准备开发环境，并建立基础检查。',
      target: '项目能够启动；文件结构清楚；检查结果与证明可以查阅。提交结果后，还需由计划方独立验收。' },
    { id: '2', title: '制作桌面安装包与本地存储', status: '进行中',
      subtitle: '后端开发 · 示例工具 A',
      task: '制作可安装的 Windows 程序，让项目资料能够保存到这台电脑。',
      target: '能够安装、打开、退出和再次打开；已保存的资料仍然存在；失败时给出明确说明。' },
    { id: '3', title: '保存任务与计划内容', status: '未开始',
      subtitle: '完成前一步后开始',
      task: '保存项目的任务、步骤和计划版本，并能查看对应说明。',
      target: '任务与步骤一一对应；旧版计划可查阅；不能把旧版内容当作当前计划。' }
  ],
  records: [
    { id: 'demo-obs-001', title: '执行了一次检查', summary: '命令已结束，具体结果待核对。',
      source: '示例工具 A', sourceLabel: '示例工具 A', stage: '2', kind: '自动记录', time: '14:32', received: '14:32:01' },
    { id: 'demo-obs-002', title: '开始制作安装包', summary: '已开始执行安装包制作任务。',
      source: '示例工具 A', sourceLabel: '示例工具 A', stage: '2', kind: '自动记录', time: '14:28', received: '14:28:02' },
    { id: 'demo-obs-003', title: '补充了本阶段说明', summary: '补充了检查范围和后续待办。',
      source: 'person', sourceLabel: '人工补充', stage: '1', kind: '人工说明', time: '14:20', received: '14:20:00' },
    { id: 'demo-obs-004', title: '有一条记录需要确认所属步骤', summary: '发现了新的工作会话，尚未确认它属于哪一步。',
      source: '示例工具 A', sourceLabel: '示例工具 A', stage: null, kind: '自动记录', time: '14:18', received: '14:18:03' },
    { id: 'demo-obs-005', title: '提交了基础检查结果', summary: '施工者表示已完成基础检查，仍需独立验收。',
      source: 'person', sourceLabel: '施工者补充', stage: '1', kind: '执行者陈述', time: '13:56', received: '13:56:00' },
    { id: 'demo-obs-006', title: '新建了本次工作会话', summary: '本次会话已关联到第 2 步。',
      source: '示例工具 A', sourceLabel: '示例工具 A', stage: '2', kind: '自动记录', time: '13:50', received: '13:50:01' }
  ],
  plans: {
    'v0.2': '# 第一周期计划 · v0.2\n\n示例文档，用于演示阅读效果。不是正式施工依据。\n\n## 这一期要做什么\n让软件能在电脑上安装，保存项目资料，并开始记录开发过程。\n\n## 本期步骤\n1. 搭建项目结构与基础检查。\n2. 制作桌面安装包与本地存储。\n3. 保存任务与计划内容。\n\n## 怎样算做好\n每一步都要留下说明和证明，再由计划方检查。工作记录出现了，不代表这一步已经验收通过。',
    'v0.1': '# 第一周期计划 · v0.1\n\n历史示例文档，仅供查看。不是当前施工依据。\n\n## 最初的安排\n先准备项目结构，再验证桌面程序能否打开。\n\n## 后续调整\n在 v0.2 中明确加入本地资料保存，以及任务和计划版本的保存要求。'
  }
};
