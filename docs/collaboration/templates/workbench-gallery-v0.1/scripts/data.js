/* 仅含虚构示例与模板元信息，不读取项目、凭证、工具或后台。 */
window.Workbench = {
  state: { theme: 'clear', page: 'overview', recordTab: 'all', query: '', scenario: 'normal', libraryTab: 'pages', category: '全部' },
  themes: {
    clear: { name: 'A 清晰', caption: '清楚的层级，舒展的留白', use: '日常查看与轻量管理', detail: '最接近已认可基线。无衬线字体、浅灰侧栏、单一重点区域。' },
    paper: { name: 'B 书页', caption: '像读一份整理好的工作笔记', use: '计划阅读与文档审阅', detail: '宋体只用于标题。正文保持清楚的黑体，内容用细线和宽留白分组。' },
    precise: { name: 'C 精密', caption: '更多信息，同样清楚', use: '密集查进度与核对记录', detail: '略紧凑的列表、清楚的列线、等宽时间与编号。文档变为简洁文件列表。' }
  },
  pages: [
    { id: 'overview', title: '总览', icon: 'layout-dashboard', job: '现在做到哪里，有什么需要我处理' },
    { id: 'plan', title: '工作计划', icon: 'list-checks', job: '看步骤、要求和下一步' },
    { id: 'records', title: '工作记录', icon: 'logs', job: '查工具做了什么，核对所属步骤' },
    { id: 'documents', title: '文档与证明', icon: 'files', job: '找到计划、版本和实际结果' }
  ],
  tasks: [
    { title: '项目结构与基础检查', desc: '成果已提交，仍需独立验收', state: '已提交', done: true },
    { title: '桌面安装与本地保存', desc: '正在处理安装后的首次打开', state: '进行中', done: false },
    { title: '工作记录与来源关联', desc: '完成前一步后开始', state: '未开始', done: false }
  ],
  records: [
    { id: 'r1', title: '提交了安装检查结果', desc: '首次打开与本地保存', source: '工具 A', kind: '自动记录', time: '14:32', state: '已关联', step: '桌面安装与本地保存' },
    { id: 'r2', title: '一条记录还没有归属', desc: '需要核对对应的工作步骤', source: '工具 B', kind: '自动记录', time: '14:18', state: '等你确认', step: '尚未关联' },
    { id: 'r3', title: '补充了安装失败的处理方法', desc: '工作计划 v0.3', source: '计划方', kind: '手动记录', time: '13:56', state: '已关联', step: '桌面安装与本地保存' },
    { id: 'r4', title: '工具报告基础检查已完成', desc: '施工者陈述，尚未独立验收', source: '工具 A', kind: '施工者陈述', time: '11:40', state: '待验收', step: '项目结构与基础检查' },
    { id: 'r5', title: '保存了项目目录设置', desc: '仅记录已批准目录', source: '我', kind: '手动记录', time: '10:25', state: '已关联', step: '项目结构与基础检查' }
  ],
  documents: [
    { id: 'd1', name: '第一周期工作计划', kind: '计划', version: 'v0.3', time: '今天 13:56', icon: 'notebook-pen', image: 'document-plan', detail: '本期先完成桌面安装和本地保存，再接入真实工作记录。每一步完成后，先提交证明，再独立验收。' },
    { id: 'd2', name: '安装检查结果', kind: '开发证明', version: 'v0.2', time: '今天 14:32', icon: 'file-check-corner', image: 'evidence', detail: '本文件展示检查对象、执行步骤、结果与未完成项。提交了证明不代表已经验收通过。' },
    { id: 'd3', name: '协作约定', kind: '规则', version: 'v1.0', time: '昨天 16:20', icon: 'book-open', image: 'guidelines', detail: '按步骤开发，保留文档与版本历史。需要审批的事项明确说明影响，所有真实凭证保存在仓库外。' }
  ],
  icons: [
    ['layout-dashboard','总览'], ['list-checks','计划'], ['logs','记录'], ['files','文档'],
    ['folder','文件夹'], ['users','成员'], ['plug','工具'], ['monitor','电脑'],
    ['search','搜索'], ['list-filter','筛选'], ['chevron-right','展开'], ['chevron-down','收起'],
    ['arrow-right','下一步'], ['arrow-up-right','打开'], ['check','完成'], ['circle-check','通过'],
    ['circle-alert','注意'], ['circle-x','失败'], ['clock-3','等待'], ['refresh-cw','重试'],
    ['download','下载'], ['upload','上传'], ['copy','复制'], ['external-link','外部链接'],
    ['git-branch','分支'], ['git-commit-horizontal','提交'], ['shield-check','校验'], ['settings-2','设置'],
    ['layers','层级'], ['notebook-pen','写计划'], ['file-check-corner','结果'], ['book-open','阅读']
  ]
};
