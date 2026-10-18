W.documentCard = /** 返回可打开详情的文件卡；C 风格将同一结构重排为列表。 */
function documentCard(doc) {
  const art = doc.image ? `<img src="assets/images/${doc.image}.png" alt="" class="section-art"><span class="art-fallback">${W.icon(doc.icon)}</span>` : W.icon(doc.icon);
  return `<button class="doc-card" data-detail="${doc.id}"><span class="doc-art">${art}</span>
    <span><strong class="doc-title">${doc.name}</strong><small>${doc.kind} · ${doc.version}</small></span><span class="doc-footer"><time>${doc.time}</time>${W.icon('arrow-up-right')}</span></button>`;
};

W.documentPage = /** 渲染文档与证明：按用途分组，明确文档版本与审阅状态。 */
function documentPage() {
  return `${W.heading('文档与证明', '', '<button class="button" data-demo="这是文档目录的视觉模板，尚未接入本地文件。">'+W.icon('folder')+' 查看文件夹</button>')}
    <div class="section-heading"><h2>本期常用文档</h2><small>3 份</small></div>
    <div class="doc-grid">${W.documents.map(W.documentCard).join('')}</div>
    <section class="section"><div class="section-heading"><h2>开发证明</h2><span class="muted">材料和验收分开记录</span></div>
      <div class="table-wrap"><table><thead><tr><th>证明内容</th><th>对应步骤</th><th>审阅情况</th><th><span class="sr-only">查看</span></th></tr></thead><tbody>
        <tr><td>桌面安装与重新打开<small>截图 3 张 · 操作记录 1 份</small></td><td>第 2 步</td>${'<td>'+W.tag('待验收')+'</td>'}<td><button class="icon-button" data-detail="d2" aria-label="查看安装证明">${W.icon('chevron-right')}</button></td></tr>
        <tr><td>资料保存与恢复<small>检查结果 1 份 · 尚缺重启验证</small></td><td>第 2 步</td><td>${W.tag('证明不完整','warn')}</td><td><button class="icon-button" data-detail="missing" aria-label="查看缺少的证明">${W.icon('chevron-right')}</button></td></tr>
      </tbody></table></div></section>
    <section class="section subtle-panel"><div class="section-heading"><h3>版本历史一直保留</h3>${W.icon('git-branch')}</div><p>需要追查时，可以从具体文档查看以前的版本。当前页面展示的是示例目录。</p></section>`;
};
