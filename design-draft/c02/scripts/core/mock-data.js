/**
 * C02 前端页面草案 - 模拟数据聚合中心 (Mock Data)
 * 聚合拆分后的各工程数据对象，挂载至 window.MOCK_PROJECTS
 */

const MOCK_PROJECTS = {
  'proj-alpha': Object.assign({}, PROJ_ALPHA_BASE, PROJ_ALPHA_RECORDS),
  'proj-beta': PROJ_BETA,
  'proj-chinese-space': PROJ_CHINESE_SPACE,
  'proj-vision': PROJ_VISION
};
