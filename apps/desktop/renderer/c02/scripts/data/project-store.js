/**
 * C02 项目视图存储：只保存由本地服务写入的项目行；初始为空，不内置任何示例项目。
 */

/** 无项目时的空壳视图：字段齐全但全为空值，页面据此渲染空态而不是示例数据。 */
function c02EmptyProject() {
  return {
    id: '',
    name: '未登记项目',
    shortName: '未登记项目',
    rootPath: '',
    repository: '',
    defaultBranch: '',
    currentCycle: '未登记周期',
    cycleStructure: '',
    currentStage: '',
    lastOpened: '',
    status: 'idle',
    collectorStatus: { connected: false, detail: null },
    directoryCompliance: null,
    cycles: [],
    stages: [],
    nodes: [],
    plans: [],
    artifacts: [],
    rawRecords: [],
    gitCommits: [],
    members: { activeRoles: [], history: [] },
    settings: {
      project: { name: '未登记项目', cycleStructure: '', currentCycle: '', directory: '', gitRepo: '' },
      collector: { dshPlugin: '未登记', port: 0, serverPid: 0, mode: '未登记', autoRetry: '未登记' },
      directoryTemplate: { standardTree: [], configurableNote: '' }
    }
  };
}

/** 项目视图存储：键为真实项目 id，值只能由 live-data.js 依据服务结果写入。 */
const C02_PROJECTS = Object.create(null);

/** 当前项目 id；没有真实项目时为 null。 */
let C02_CURRENT_PROJECT_ID = null;

/** 清空存储；每次从服务重新读取前调用，避免旧项目残留。 */
function c02ResetProjectStore() {
  for (const key of Object.keys(C02_PROJECTS)) delete C02_PROJECTS[key];
  C02_CURRENT_PROJECT_ID = null;
}

/** 写入一个项目视图行；isCurrent 为真时同时记录为当前项目。 */
function c02PutProject(row, isCurrent) {
  C02_PROJECTS[row.id] = row;
  if (isCurrent === true) C02_CURRENT_PROJECT_ID = row.id;
  return row;
}

/** 取当前项目 id；没有任何真实项目时返回 null。 */
function c02StoreCurrentId() {
  return C02_CURRENT_PROJECT_ID;
}

/** 取指定 id 的项目行；不存在返回 null。 */
function c02StoredProject(projectId) {
  return C02_PROJECTS[projectId] || null;
}
