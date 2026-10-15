/* ==========================================================================
   myprojecttool - 示例数据系统 (scripts/data.js)
   - 包含工作计划、工作记录、项目设置、分工角色、工具关联及多场景演示数据
   - 纯内存模拟，不读取未授权文件或调用后台
   ========================================================================== */
window.Draft = {
  state: {
    page: 'plan',
    tab: 'all',
    expanded: null,
    record: null,
    raw: false,
    scenario: 'normal',
    selectedRole: 'ROLE-001',
    selectedTool: 'tool-dsh'
  },
  icons: {
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1"/>',
    history: '<path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7m2-4v5l3 2"/>',
    folder: '<path d="M3 7V5a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7Zm0 3h18"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
    tool: '<path d="m14.7 6.3 3 3m-2.1-4.2a3 3 0 0 0-4.2 0L4 12.5V17h4.5l7.4-7.4a3 3 0 0 0 0-4.2Z"/>',
    sliders: '<path d="M3 6h5m4 0h9M3 12h10m4 0h4M3 18h3m4 0h11"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
    document: '<path d="M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8M8 16h6"/>',
    alert: '<path d="m12 3 10 18H2L12 3Zm0 6v5m0 3v1"/>',
    search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'
  },
  project: {
    id: 'PROJ-2026-001',
    name: 'myprojecttool',
    desc: '轻量级多智能体本地开发进度助手',
    dirHandle: 'd:\\myprojecttool',
    remoteBackup: 'https://github.com/fuchenwuhky/myprojecttool',
    remoteInternal: '未启用',
    revision: 3
  },
  steps: [
    { id: '1', title: '搭建项目结构与基础检查', status: '已提交',
      subtitle: '施工者已提交结果，等待验收',
      task: '按功能整理文件，准备开发环境，并建立基础检查。',
      target: '项目能够启动；文件结构清楚；检查结果与证明可以查阅。提交结果后，还需由计划方独立验收。' },
    { id: '2', title: '制作桌面安装包与本地存储', status: '进行中',
      subtitle: '后端开发 · dsh',
      task: '制作可安装的 Windows 程序，让项目资料能够保存到这台电脑。',
      target: '能够安装、打开、退出和再次打开；已保存的资料仍然存在；失败时给出明确说明。' },
    { id: '3', title: '保存任务与计划内容', status: '未开始',
      subtitle: '完成前一步后开始',
      task: '保存项目的任务、步骤和计划版本，并能查看对应说明。',
      target: '任务与步骤一一对应；旧版计划可查阅；不能把旧版内容当作当前计划。' }
  ],
  records: [
    { id: 'demo-obs-001', title: '执行了一次检查', summary: '命令已结束，具体结果待核对。',
      source: 'dsh', sourceLabel: 'dsh', stage: '2', kind: '自动记录', time: '14:32', received: '14:32:01' },
    { id: 'demo-obs-002', title: '开始制作安装包', summary: '已开始执行安装包制作任务。',
      source: 'dsh', sourceLabel: 'dsh', stage: '2', kind: '自动记录', time: '14:28', received: '14:28:02' },
    { id: 'demo-obs-003', title: '补充了本阶段说明', summary: '补充了检查范围和后续待办。',
      source: 'person', sourceLabel: '人工补充', stage: '1', kind: '人工说明', time: '14:20', received: '14:20:00' },
    { id: 'demo-obs-004', title: '有一条记录需要确认所属步骤', summary: '发现了新的工作会话，尚未确认它属于哪一步。',
      source: 'dsh', sourceLabel: 'dsh', stage: null, kind: '自动记录', time: '14:18', received: '14:18:03' },
    { id: 'demo-obs-005', title: '提交了基础检查结果', summary: '施工者表示已完成基础检查，仍需独立验收。',
      source: 'person', sourceLabel: '施工者补充', stage: '1', kind: '执行者陈述', time: '13:56', received: '13:56:00' },
    { id: 'demo-obs-006', title: '新建了本次工作会话', summary: '本次会话已关联到第 2 步。',
      source: 'dsh', sourceLabel: 'dsh', stage: '2', kind: '自动记录', time: '13:50', received: '13:50:01' }
  ],
  roles: [
    { id: 'ROLE-001', name: '后端开发', duty: '负责核心功能、本地数据与工具连接', status: '启用中',
      assignee: 'dsh + deepseekv4.1flash', workspace: 'D:/myprojecttool-worktrees/C01-BE',
      scope: 'backend/C01 分支及后端专属目录', history: '2026-10-12 建立并安排' },
    { id: 'ROLE-002', name: '前端设计与开发', duty: '负责界面设计、操作交互与页面展示', status: '启用中',
      assignee: '反重力 + Gemini3.8flash', workspace: 'D:/myprojecttool-worktrees/C01-UI',
      scope: 'frontend/C01 分支及页面草案', history: '2026-10-13 建立并安排' },
    { id: 'ROLE-003', name: '资料调研员', duty: '负责查阅外部参考与设计规范资料', status: '已停用',
      assignee: '暂无当前安排', workspace: '无专属工作目录',
      scope: '参考资料收集', history: '2026-10-14 调研结束后停用；历史仍归原承担者' },
    { id: 'ROLE-004', name: '独立测试与验收', duty: '负责自动化用例运行与独立验收核对', status: '待开工',
      assignee: 'Codex 计划方安排中', workspace: 'D:/myprojecttool',
      scope: '集成测试与验收签批', history: '待第一周期联调阶段正式开工' }
  ],
  tools: [
    { id: 'tool-dsh', name: 'dsh', status: '已连接',
      statusClass: 'success', statusText: '正常可用',
      verifyBasis: '已通过本机探针握手检测',
      session: 'sess-20261013-004 (进行中)',
      path: 'D:/myprojecttool-local/C01/runtime',
      note: '具备自动采集与命令执行能力，已绑定至第 2 步' },
    { id: 'tool-antigravity', name: '反重力', status: '待连接',
      statusClass: 'warning', statusText: '手动记录模式',
      verifyBasis: '当前用于界面改稿，尚未配置自动上报',
      session: '专用会话 01 (活动中)',
      path: 'D:/myprojecttool-worktrees/C01-UI',
      note: '通过人工方式登记操作与步骤关联' },
    { id: 'tool-probe', name: '外部系统探针', status: '不支持',
      statusClass: 'danger', statusText: '未开放远程端口',
      verifyBasis: '首版规划明确第一周期仅限本机监控',
      session: '无会话',
      path: '未启用',
      note: '遵循安全约定：首发版本不提前开启远程入口' }
  ],
  plans: {
    'v0.2': '# 第一周期计划 · v0.2\n\n示例文档，用于演示阅读效果。不是正式施工依据。\n\n## 这一期要做什么\n让软件能在电脑上安装，保存项目资料，并开始记录开发过程。\n\n## 本期步骤\n1. 搭建项目结构与基础检查。\n2. 制作桌面安装包与本地存储。\n3. 保存任务与计划内容。\n\n## 怎样算做好\n每一步都要留下说明和证明，再由计划方检查。工作记录出现了，不代表这一步已经验收通过。',
    'v0.1': '# 第一周期计划 · v0.1\n\n历史示例文档，仅供查看。不是当前施工依据。\n\n## 最初的安排\n先准备项目结构，再验证桌面程序能否打开。\n\n## 后续调整\n在 v0.2 中明确加入本地资料保存，以及任务和计划版本的保存要求。'
  }
};
