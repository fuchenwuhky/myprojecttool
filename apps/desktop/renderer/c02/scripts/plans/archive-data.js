/**
 * 档案馆 20 种分类模型 (scripts/plans/archive-data.js)
 * 严格对齐 GOV-0001 协作约定 v1.7 §3.1 规定的文档前缀与顺序：
 * POS, BRD, GOV, MPL, STA, RES, DES, ARC, PLN, RMP, CHK, EVD, COD, DEL, ACC, RWK, CHG, ISS, DEC, INI
 * 文档条目全部来自项目文档目录的真实登记，不内置示例文档；前缀对不上二十类的归入「其他文档」。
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

/** 二十类之外真实存在的文档统一归入这一行，不丢弃也不冒充某一类。 */
const OTHER_ARCHIVE_CATEGORY = { prefix: 'OTHER', name: '其他文档' };

/** 长期文档分类：不按日期筛选，始终展示在档案馆上半截。 */
const LONG_TERM_PREFIXES = ['POS', 'BRD', 'GOV', 'MPL'];

/** 获取指定前缀的分类中文名与元数据。 */
function getArchiveCategory(prefix) {
  for (const cat of ARCHIVE_CATEGORIES) {
    if (cat.prefix === prefix) return cat;
  }
  if (prefix === OTHER_ARCHIVE_CATEGORY.prefix) return OTHER_ARCHIVE_CATEGORY;
  return { prefix, name: '未分类文档' };
}

/** 规范化文档对象的分类前缀；前缀不在二十类内时归入「其他文档」。 */
function normalizeArchiveDoc(doc) {
  const pId = doc.id || doc.number || '';
  const prefix = String(pId).split('/').pop().split('-')[0].toUpperCase();
  let matched = false;
  for (const c of ARCHIVE_CATEGORIES) {
    if (c.prefix === prefix) { matched = true; break; }
  }
  doc.prefix = matched ? prefix : OTHER_ARCHIVE_CATEGORY.prefix;
  return doc;
}

/** 确保项目文档库完成前缀规范化。 */
function ensureArchiveDocsLoaded(proj) {
  if (!proj.plans) proj.plans = [];
  for (const doc of proj.plans) normalizeArchiveDoc(doc);
  return proj.plans;
}

/** 将文档集合按二十类加「其他文档」归组。 */
function groupArchiveDocs(docs) {
  const groups = {};
  for (const cat of ARCHIVE_CATEGORIES) {
    groups[cat.prefix] = [];
  }
  groups[OTHER_ARCHIVE_CATEGORY.prefix] = [];
  for (const doc of docs) {
    const p = doc.prefix || OTHER_ARCHIVE_CATEGORY.prefix;
    if (!groups[p]) groups[p] = [];
    groups[p].push(doc);
  }
  return groups;
}

window.ARCHIVE_CATEGORIES = ARCHIVE_CATEGORIES;
window.OTHER_ARCHIVE_CATEGORY = OTHER_ARCHIVE_CATEGORY;
window.LONG_TERM_PREFIXES = LONG_TERM_PREFIXES;
window.getArchiveCategory = getArchiveCategory;
window.normalizeArchiveDoc = normalizeArchiveDoc;
window.ensureArchiveDocsLoaded = ensureArchiveDocsLoaded;
window.groupArchiveDocs = groupArchiveDocs;
