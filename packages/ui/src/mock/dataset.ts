/**
 * @file dataset.ts
 * @description 纯净静态展示数据集，结构与真实数据结构保持严格对齐。
 */
import type { ProjectViewModel, StepViewModel, RecordViewModel, RoleViewModel, SourceViewModel } from '../types/models.js';

export const MOCK_PROJECT: ProjectViewModel = {
  id: 'PROJ-2026-001',
  name: 'myprojecttool',
  localPath: 'd:\\myprojecttool',
  remoteBackup: 'https://github.com/fuchenwuhky/myprojecttool',
  remoteInternal: '未启用',
  revision: 3
};

export const MOCK_STEPS: ReadonlyArray<StepViewModel> = [
  {
    id: '1',
    title: '搭建项目结构与基础检查',
    subtitle: '施工者已提交结果，等待验收',
    status: '已提交',
    task: '按协作约定划分目录，配置检查规则与工程基础。',
    target: '项目能在本地跑通基础检查，没有真实凭证泄漏。',
    assignee: '后端开发 · dsh',
    isCurrent: false
  },
  {
    id: '2',
    title: '制作桌面安装包与本地存储',
    subtitle: '后端开发 · dsh',
    status: '进行中',
    task: '让软件能在这台电脑安装，并保存项目资料。',
    target: '安装后可启动，数据保存在本地数据库中。',
    assignee: '后端开发 · dsh',
    isCurrent: true
  },
  {
    id: '3',
    title: '保存任务与计划内容',
    subtitle: '完成前一步后开始',
    status: '未开始',
    task: '在界面中录入计划，并记录每次修改。',
    target: '能录入 3 个步骤，可查看以前的版本。',
    assignee: '后端开发 · 待定',
    isCurrent: false
  }
];

export const MOCK_RECORDS: ReadonlyArray<RecordViewModel> = [
  {
    id: 'REC-001',
    title: '执行了一次检查',
    summary: '命令已结束，具体结果待核对。',
    stageId: '2',
    stageLabel: '第 2 步',
    source: 'dsh',
    sourceLabel: 'dsh',
    time: '14:32',
    kind: '自动记录',
    verified: false,
    occurredAt: '2026-10-18T14:32:00Z',
    collectedAt: '2026-10-18T14:32:02Z',
    sessionRef: 'sess-20261013-004',
    runId: 'RUN-001',
    isManualStage: true
  },
  {
    id: 'REC-002',
    title: '开始制作安装包',
    summary: '已开始执行安装包制作任务。',
    stageId: '2',
    stageLabel: '第 2 步',
    source: 'dsh',
    sourceLabel: 'dsh',
    time: '14:28',
    kind: '自动记录',
    verified: false,
    occurredAt: '2026-10-18T14:28:00Z',
    collectedAt: '2026-10-18T14:28:03Z',
    sessionRef: 'sess-20261013-004',
    runId: 'RUN-001',
    isManualStage: false
  },
  {
    id: 'REC-003',
    title: '补充了本阶段说明',
    summary: '人工补充：补充了检查范围和后续待办。',
    stageId: '1',
    stageLabel: '第 1 步',
    source: 'manual',
    sourceLabel: '人工补充',
    time: '14:20',
    kind: '人工说明',
    verified: true,
    occurredAt: null,
    collectedAt: '2026-10-18T14:20:00Z',
    sessionRef: 'manual-session',
    runId: null,
    isManualStage: true
  },
  {
    id: 'REC-004',
    title: '有一条记录需要确认所属步骤',
    summary: '发现了新的工作会话，尚未确认它属于哪一步。',
    stageId: null,
    stageLabel: '等你确认',
    source: 'dsh',
    sourceLabel: 'dsh',
    time: '14:18',
    kind: '自动记录',
    verified: false,
    occurredAt: '2026-10-18T14:18:00Z',
    collectedAt: '2026-10-18T14:18:05Z',
    sessionRef: 'sess-20261018-new',
    runId: null,
    isManualStage: false
  },
  {
    id: 'REC-005',
    title: '提交了基础检查结果',
    summary: '施工者表示已完成基础检查，仍需独立验收。',
    stageId: '1',
    stageLabel: '第 1 步',
    source: 'manual',
    sourceLabel: '施工者补充',
    time: '13:56',
    kind: '执行者陈述',
    verified: true,
    occurredAt: '2026-10-18T13:56:00Z',
    collectedAt: '2026-10-18T13:56:01Z',
    sessionRef: 'manual-session',
    runId: null,
    isManualStage: true
  },
  {
    id: 'REC-006',
    title: '登记了项目信息',
    summary: '完成了基本信息登记，生成了初始记录。',
    stageId: '1',
    stageLabel: '第 1 步',
    source: 'system',
    sourceLabel: '系统',
    time: '13:40',
    kind: '自动记录',
    verified: true,
    occurredAt: '2026-10-18T13:40:00Z',
    collectedAt: '2026-10-18T13:40:00Z',
    sessionRef: 'sys-session',
    runId: null,
    isManualStage: false
  }
];

export const MOCK_ROLES: ReadonlyArray<RoleViewModel> = [
  {
    id: 'ROLE-001',
    name: '后端开发',
    status: '启用中',
    duty: '负责核心功能与本地连接',
    assignee: 'dsh · deepseek-v4.1',
    workspace: 'D:/myprojecttool-worktrees/C01-BE',
    scope: '第一周期后端开发',
    history: '由用户于 2026-10-12 第一次计划批准时设立。'
  },
  {
    id: 'ROLE-002',
    name: '前端开发',
    status: '启用中',
    duty: '负责界面设计与交互呈现',
    assignee: '反重力 · Gemini-3.8',
    workspace: 'D:/myprojecttool-worktrees/C01-UI',
    scope: '第一周期前端界面开发',
    history: '由用户于 2026-10-12 批准并行路线时设立。'
  },
  {
    id: 'ROLE-003',
    name: '资料调研',
    status: '已停用',
    duty: '负责参考资料与规范收集',
    assignee: '暂无当前安排',
    workspace: '无专属工作目录',
    scope: '项目初始化前期调研',
    history: '前期调研已完成，暂无新安排。'
  },
  {
    id: 'ROLE-004',
    name: '测试验收',
    status: '待开工',
    duty: '负责用例运行与验收核对',
    assignee: 'Codex 计划方安排中',
    workspace: 'D:/myprojecttool',
    scope: '第一周期阶段独立验收',
    history: '待前后端独立成果提交后开工。'
  }
];

export const MOCK_SOURCES: ReadonlyArray<SourceViewModel> = [
  {
    id: 'SRC-001',
    name: 'dsh',
    version: '0.2.5',
    status: '正常可用',
    duty: '具备自动采集与命令执行能力，已绑定至第 2 步',
    basis: 'DEC-20261017-004 受控验证通过',
    currentSession: 'sess-20261013-004 (进行中)',
    runtimeDir: 'D:/myprojecttool-local/C01/runtime',
    allowedRoot: 'D:/myprojecttool-worktrees/C01-BE',
    enabled: true,
    revision: 1,
    capabilities: {
      eventIdentity: '已验证可用',
      stageRecognition: '已验证可用',
      backfill: '已验证可用',
      fieldSummary: '已验证可用'
    }
  },
  {
    id: 'SRC-002',
    name: '反重力',
    version: '待验证',
    status: '手动记录模式',
    duty: '通过人工方式登记操作与步骤关联',
    basis: '当前用于界面改稿，待下阶段独立验证',
    currentSession: '专用会话 01 (活动中)',
    runtimeDir: 'D:/myprojecttool-worktrees/C01-UI',
    allowedRoot: 'D:/myprojecttool-worktrees/C01-UI',
    enabled: true,
    revision: 1,
    capabilities: {
      eventIdentity: '待验证',
      stageRecognition: '待验证',
      backfill: '不支持',
      fieldSummary: '待验证'
    }
  },
  {
    id: 'SRC-003',
    name: '外部探针',
    version: '未启用',
    status: '未开放远程端口',
    duty: '遵循安全约定：首发版本不提前开启远程入口',
    basis: '首版规划明确第一周期仅限本机监控',
    currentSession: '无会话',
    runtimeDir: '未启用',
    allowedRoot: null,
    enabled: false,
    revision: 1,
    capabilities: {
      eventIdentity: '不支持',
      stageRecognition: '不支持',
      backfill: '不支持',
      fieldSummary: '不支持'
    }
  }
];
