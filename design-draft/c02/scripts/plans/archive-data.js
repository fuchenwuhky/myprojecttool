/**
 * 档案馆（前工作计划书）20 种分类与基线文档数据模型 (scripts/plans/archive-data.js)
 * 严格对齐 GOV-0001 协作约定 v1.7 §3.1 规定的文档前缀与顺序：
 * POS, BRD, GOV, MPL, STA, RES, DES, ARC, PLN, RMP, CHK, EVD, COD, DEL, ACC, RWK, CHG, ISS, DEC, INI
 */

/** 协作约定 v1.7 §3.1 二十种文档分类定义（保持前缀与顺序一致）。 */
const ARCHIVE_CATEGORIES = [
  { prefix: 'POS', name: '产品定位' },
  { prefix: 'BRD', name: '业务需求' },
  { prefix: 'GOV', name: '协作约定' },
  { prefix: 'MPL', name: '总体计划' },
  { prefix: 'STA', name: '项目状态' },
  { prefix: 'RES', name: '调研记录' },
  { prefix: 'DES', name: '设计方案与页面草案' },
  { prefix: 'ARC', name: '架构与配合说明' },
  { prefix: 'PLN', name: '阶段计划' },
  { prefix: 'RMP', name: '施工路线' },
  { prefix: 'CHK', name: '施工与验收清单' },
  { prefix: 'EVD', name: '开发证明索引' },
  { prefix: 'COD', name: '代码结构与功能说明' },
  { prefix: 'DEL', name: '开发交付报告' },
  { prefix: 'ACC', name: '验收报告' },
  { prefix: 'RWK', name: '返工计划' },
  { prefix: 'CHG', name: '变更申请' },
  { prefix: 'ISS', name: '问题记录' },
  { prefix: 'DEC', name: '决定记录' },
  { prefix: 'INI', name: '项目初始化记录' }
];

/** 多分类草案示例基线文档集合（非真实磁盘，用于分类呈现与跨类排版编辑）。 */
const SAMPLE_ARCHIVE_DOCUMENTS = [
  {
    id: 'POS-0001',
    prefix: 'POS',
    number: 'POS-0001',
    title: '以人为本的智能体工程协同面板定位',
    version: 'v0.4 已批准',
    date: '2026-10-20',
    status: 'approved',
    statusLabel: '已批准定稿',
    author: '用户',
    nodeCount: 1,
    contentMarkdown: `## 1. 核心定位
本项目定位为以人为本的开发过程监控与协同工作台，确保各智能体与人工角色事实可回溯、记录可查验。

## 2. 治理红线
- 严禁向用户伪造或假设未经验证的运行结果；
- 严禁直接静默覆盖已批准文档快照。`
  },
  {
    id: 'BRD-0001',
    prefix: 'BRD',
    number: 'BRD-0001',
    title: '全周期开发过程信息面板业务需求',
    version: 'v0.5 已批准',
    date: '2026-10-21',
    status: 'approved',
    statusLabel: '已批准定稿',
    author: '用户',
    nodeCount: 2,
    contentMarkdown: `## 1. 业务目标
通过清晰统一的面板聚合项目全生命周期状态，实现信息架构透明可控。

## 2. 视觉原则
保持简洁、低干扰的中性色主体风格，不使用大色块渲染干扰注意力。`
  },
  {
    id: 'GOV-0001',
    prefix: 'GOV',
    number: 'GOV-0001',
    title: '多智能体工程协作与隔离履职约定',
    version: 'v1.7 现行',
    date: '2026-10-24',
    status: 'approved',
    statusLabel: '当前有效',
    author: '计划方',
    nodeCount: 4,
    contentMarkdown: `## 1. 履职边界
前端、后端与计划方独立履职、隔离验证，未经验收不准入下一阶段。

## 2. 交付物规范
任何功能变更必须具备明确交接单（STA）、交付报告（COD）与证据清单（EVD）。`
  },
  {
    id: 'MPL-0001',
    prefix: 'MPL',
    number: 'MPL-0001',
    title: '工程总体演进路线与周期里程碑',
    version: 'v0.2 已批准',
    date: '2026-10-22',
    status: 'approved',
    statusLabel: '已批准定稿',
    author: 'Codex 计划智能体',
    nodeCount: 5,
    contentMarkdown: `## 1. 总体里程碑
- **C01 基础联动验证**：验证前后端基座与监控插件；
- **C02 核心整改与规范化**：建立统一状态词典与文档档案馆；
- **C03 业务闭环与全自动化**：实现端到端全链路自动化运转。`
  },
  {
    id: 'DES-20261024-001',
    prefix: 'DES',
    number: 'DES-20261024-001',
    title: 'C02 前端 U1 复用与差异设计方案',
    version: 'v0.1 草案',
    date: '2026-10-24',
    status: 'draft',
    statusLabel: '编制中',
    author: '反重力',
    nodeCount: 2,
    contentMarkdown: `## 1. 设计概述
梳理已确认原页面成果，聚焦局部改稿与状态词典规范。

## 2. 档案馆规划
将原工作计划书单页扩展为支持二十种协作分类的档案馆，支持大弹窗直接排版编辑。`
  },
  {
    id: 'DEC-20261024-002',
    prefix: 'DEC',
    number: 'DEC-20261024-002',
    title: 'C02 修订计划第一次批准与分工确认',
    version: 'v1.0 已批准',
    date: '2026-10-24',
    status: 'approved',
    statusLabel: '已批准定稿',
    author: '用户',
    nodeCount: 3,
    contentMarkdown: `## 1. 批准事项
批准 C02 修订计划与分工安排，启动基座整改与独立复核。

## 2. 责任分配
由指定施工方承担开发，计划方独立复核，非计划方不得代验。`
  }
];

/** 获取指定前缀的分类中文名与元数据。 */
function getArchiveCategory(prefix) {
  for (const cat of ARCHIVE_CATEGORIES) {
    if (cat.prefix === prefix) return cat;
  }
  return { prefix, name: '未分类文档' };
}

/** 规范化文档对象的前缀与显示字段。 */
function normalizeArchiveDoc(doc) {
  if (doc.prefix) return doc;
  const pId = doc.id || doc.number || '';
  const prefix = pId.split('-')[0].toUpperCase();
  let matched = false;
  for (const c of ARCHIVE_CATEGORIES) {
    if (c.prefix === prefix) { matched = true; break; }
  }
  doc.prefix = matched ? prefix : 'PLN';
  return doc;
}

/** 为主项目载入跨类基线样本集合。 */
function injectAlphaSampleDocs(plans) {
  for (const sample of SAMPLE_ARCHIVE_DOCUMENTS) {
    let exists = false;
    for (const p of plans) {
      if (p.id === sample.id) { exists = true; break; }
    }
    if (!exists) plans.push({ ...sample });
  }
}

/** 确保项目文档库规范化，且仅在主项目载入跨类基线文档。 */
function ensureArchiveDocsLoaded(proj) {
  if (!proj.plans) proj.plans = [];
  for (const doc of proj.plans) normalizeArchiveDoc(doc);
  if (proj.id === 'proj-alpha') injectAlphaSampleDocs(proj.plans);
  return proj.plans;
}

/** 将文档集合按协作约定二十种分类归组。 */
function groupArchiveDocs(docs) {
  const groups = {};
  for (const cat of ARCHIVE_CATEGORIES) {
    groups[cat.prefix] = [];
  }
  for (const doc of docs) {
    const p = doc.prefix || 'PLN';
    if (!groups[p]) groups[p] = [];
    groups[p].push(doc);
  }
  return groups;
}

window.ARCHIVE_CATEGORIES = ARCHIVE_CATEGORIES;
window.getArchiveCategory = getArchiveCategory;
window.normalizeArchiveDoc = normalizeArchiveDoc;
window.ensureArchiveDocsLoaded = ensureArchiveDocsLoaded;
window.groupArchiveDocs = groupArchiveDocs;
