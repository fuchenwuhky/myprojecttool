/**
 * C02 记录面板渲染：筛选按钮、类型/会话下拉、记录行与分页按钮。
 */

/** 生成记录过滤按钮组；当前模式高亮。 */
function c02FilterButtons(mode) {
  return '<div style="display:flex;gap:6px;margin-bottom:6px">'
    + ['all', 'pending', 'today'].map(/** 生成一个过滤按钮。 */ function button(key) {
      var bg = key === mode ? '#e0e7ff' : '#f9fafb';
      return '<button data-c02-records-filter="' + key + '" style="border:1px solid #e5e7eb;border-radius:6px;'
        + 'background:' + bg + ';cursor:pointer">' + c02ModeLabel(key) + '</button>';
    }).join('') + '</div>';
}

/** 类型筛选下拉；没有类型数据时返回空串。 */
function c02KindSelectHtml(state) {
  var kinds = state.kinds || [];
  if (kinds.length === 0) return '';
  var options = '<option value="">全部类型</option>';
  for (var i = 0; i < kinds.length; i += 1) {
    var kind = kinds[i];
    options += '<option value="' + kind.kind + '"' + (kind.kind === state.kind ? ' selected' : '') + '>'
      + kind.kind + '（' + kind.count + '）</option>';
  }
  return '<div style="margin:6px 0"><select data-c02-kind style="border:1px solid #e5e7eb;border-radius:6px;padding:2px 4px">'
    + options + '</select></div>';
}

/** 生成记录行；空列表给出空态。 */
function c02RecordRows(items) {
  var rows = items.map(/** 渲染一行记录。 */ function row(item) {
    var time = item.occurredAt ? new Date(item.occurredAt).toLocaleString() : '未提供';
    var mark = item.pendingReview ? ' · 待核对' : '';
    var assign = item.pendingReview ? (' <button data-c02-assign="' + item.id
      + '" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">指定步骤</button>') : '';
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">'
      + '<span style="color:#6b7280">' + time + '</span> · ' + item.kind + mark
      + '<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (item.summary || '') + assign + '</div></div>';
  }).join('');
  return rows || '<div style="padding:8px 0;color:#6b7280">还没有记录</div>';
}

/** 绑定过滤按钮点击；切换后重新查询。 */
function c02WireRecordFilters(panel) {
  var buttons = panel.querySelectorAll('[data-c02-records-filter]');
  for (var i = 0; i < buttons.length; i += 1) {
    buttons[i].onclick = /** 切换过滤条件。 */ function switchFilter(event) {
      void c02LoadRecords(event.currentTarget.getAttribute('data-c02-records-filter'));
    };
  }
}

/** 记录面板正文：计数、筛选、类型/会话下拉、行与“加载更多”。 */
function c02RecordsPanelHtml(state, mode, items) {
  var countText = c02RecordsCountText(state, items);
  var more = state.cursor ? '<button data-c02-load-more style="margin-top:8px;width:100%;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">加载更多</button>' : '';
  return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实记录 · ' + c02ModeLabel(mode) + ' · ' + countText + '</strong>'
    + '<button id="c02-records-close" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">关闭</button></div>'
    + c02FilterButtons(mode) + c02KindSelectHtml(state) + c02SessionSelectHtml(state)
    + '<div style="margin:6px 0;color:#6b7280">每页 ' + (state.pageSize || 100) + ' 条（“加载更多”继续追加）</div>'
    + c02RecordRows(items) + more;
}

/** 计数文案：有总数时显示“已加载 / 共”。 */
function c02RecordsCountText(state, items) {
  if (state.total > 0) return '已加载 ' + items.length + ' / 共 ' + state.total + ' 条';
  return items.length + ' 条';
}

/** 绑定记录面板里的筛选与关闭。 */
function c02WireRecordsPanel(panel, state) {
  var close = panel.querySelector('#c02-records-close');
  if (close) close.onclick = /** 关闭面板。 */ function closePanel() { panel.remove(); };
  c02WireRecordFilters(panel);
  var kindSelect = panel.querySelector('[data-c02-kind]');
  if (kindSelect) kindSelect.onchange = /** 切换类型筛选。 */ function changeKind(event) {
    state.kind = event.target.value || null;
    void c02LoadRecords(state.mode);
  };
  var sessionSelect = panel.querySelector('[data-c02-session]');
  if (sessionSelect) sessionSelect.onchange = /** 切换会话筛选。 */ function changeSession(event) {
    state.sessionRef = event.target.value || null;
    void c02LoadRecords(state.mode);
  };
  var more = panel.querySelector('[data-c02-load-more]');
  if (more) more.onclick = /** 继续加载。 */ function loadMore() { void c02LoadMoreRecords(); };
  var assignButtons = panel.querySelectorAll('[data-c02-assign]');
  for (var j = 0; j < assignButtons.length; j += 1) {
    assignButtons[j].onclick = /** 打开指定步骤面板。 */ function openAssign(event) {
      void c02OpenAssign(event.currentTarget.getAttribute('data-c02-assign'));
    };
  }
}

/** 渲染记录面板。 */
function c02RenderRecords(items, mode) {
  var existed = document.getElementById('c02-live-records-panel');
  if (existed) existed.remove();
  var panel = document.createElement('div');
  panel.id = 'c02-live-records-panel';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:520px;max-height:60vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  var state = window.__c02RecordState || { total: 0, cursor: null };
  panel.innerHTML = c02RecordsPanelHtml(state, mode, items);
  document.body.appendChild(panel);
  c02WireRecordsPanel(panel, state);
}
