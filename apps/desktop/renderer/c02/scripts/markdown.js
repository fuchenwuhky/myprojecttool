/** 轻量 Markdown 子集：只生成受控标签，不接受原始 HTML；代码内容只转义。 */
const MD_MAX_DEPTH = 16;

/** 读取等长反引号包围的代码；未闭合时交给普通文本处理。 */
function mdCodeToken(text) {
  const opening = /^`+/.exec(text);
  if (!opening) return null;
  let cursor = opening[0].length;
  while (cursor < text.length) {
    const end = text.indexOf('`', cursor);
    if (end < 0) return null;
    const closing = /^`+/.exec(text.slice(end))[0];
    if (closing.length === opening[0].length) {
      let value = text.slice(opening[0].length, end).replace(/\n/g, ' ');
      if (/^ .* $/.test(value) && /\S/.test(value)) value = value.slice(1, -1);
      return { length: end + closing.length, html: `<code>${escapeHtml(value)}</code>` };
    }
    cursor = end + closing.length;
  }
  return null;
}

/** 查找配对方括号或圆括号；跳过转义，标签内的代码不参与配对。 */
function mdPairedEnd(text, start) {
  const opening = text[start];
  const closing = opening === '[' ? ']' : ')';
  let level = 1;
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    const code = opening === '[' && text[i] === '`' ? mdCodeToken(text.slice(i)) : null;
    if (code) { i += code.length - 1; continue; }
    if (text[i] === opening) level++;
    if (text[i] === closing) level--;
    if (level === 0) return i;
  }
  return -1;
}

/** 仅准许相对地址及完整 HTTP(S) 地址；不解码实体，拒绝控制符及反斜杠。 */
function mdSafeUrl(raw) {
  let url = raw.trim();
  if (url.startsWith('<') && url.endsWith('>')) url = url.slice(1, -1);
  if (!url || /[\u0000-\u0020\u007f-\u009f\\<>]/.test(url)) return null;
  if (/^https?:\/\/[^/?#]+(?:[/?#]|$)/i.test(url)) return url;
  if (/^[^/?#]*:/.test(url) || url.startsWith('//')) return null;
  return url;
}

/** 消耗完整链接后再生成 HTML；危险地址整体作为文字，不转成其他链接。 */
function mdLinkToken(text, depth) {
  const labelEnd = mdPairedEnd(text, 0);
  if (labelEnd < 0 || text[labelEnd + 1] !== '(') return null;
  const end = mdPairedEnd(text, labelEnd + 1);
  if (end < 0) return null;
  const source = text.slice(0, end + 1);
  const url = mdSafeUrl(text.slice(labelEnd + 2, end));
  const label = mdInline(text.slice(1, labelEnd), depth + 1, false);
  const html = url === null ? escapeHtml(source) : `<a href="${escapeHtml(url)}">${label}</a>`;
  return { length: source.length, html };
}

/** 节点编号只能含白名单字符，固定事件处理器保留现有 navigateTo 接口。 */
function mdNodeToken(text) {
  const node = /^\[((?:C\d{2}(?:-[A-Z0-9]+)+|ECOMM-\d+|CSP-\d+))\]/.exec(text);
  if (!node) return null;
  const id = node[1];
  return {
    length: node[0].length,
    html: `<a class="markdown-node-link" href="#node-detail" onclick="navigateTo('node-detail', { nodeId: '${id}' }); return false;">[${id}]</a>`
  };
}

/** 找粗体闭合标记；代码和转义内的标记不结束粗体。 */
function mdStrongEnd(text, marker) {
  for (let i = marker.length; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    const code = text[i] === '`' ? mdCodeToken(text.slice(i)) : null;
    if (code) { i += code.length - 1; continue; }
    if (text.startsWith(marker, i) && /\S/.test(text[i - 1])) return i;
  }
  return -1;
}

/** 从原文读取单个行内结构；递归只处理原文，绝不重新解析生成的 HTML。 */
function mdInlineToken(text, depth, allowLinks) {
  if (text[0] === '`') return mdCodeToken(text);
  if (/^\\[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~]/.test(text)) {
    return { length: 2, html: escapeHtml(text[1]) };
  }
  if (text[0] === '[' && allowLinks) return mdLinkToken(text, depth) || mdNodeToken(text);
  const strong = /^(\*\*|__)(?=\S)/.exec(text);
  if (!strong) return null;
  const end = mdStrongEnd(text, strong[0]);
  if (end < 0) return null;
  return {
    length: end + strong[0].length,
    html: `<strong>${mdInline(text.slice(strong[0].length, end), depth + 1, allowLinks)}</strong>`
  };
}

/** 扫描行内文本并转义所有非结构字符；深度上限防止恶意嵌套耗尽栈。 */
function mdInline(text, depth = 0, allowLinks = true) {
  text = String(text ?? '');
  if (depth >= MD_MAX_DEPTH) return escapeHtml(text);
  let html = '';
  let cursor = 0;
  while (cursor < text.length) {
    const token = mdInlineToken(text.slice(cursor), depth, allowLinks);
    html += token ? token.html : escapeHtml(text[cursor]);
    cursor += token ? token.length : 1;
  }
  return html;
}

/** 提取列表类型、缩进和正文；有序列表支持点号和右括号标记。 */
function mdListMarker(line) {
  const match = /^( {0,3})([-+*]|\d{1,9}[.)])([ \t]+)(.*)$/.exec(line);
  if (!match) return null;
  const ordered = /^\d/.test(match[2]);
  return { indent: match[1].length, width: match[0].length - match[4].length,
    tag: ordered ? 'ol' : 'ul', start: ordered ? Number.parseInt(match[2], 10) : 1,
    body: match[4] };
}

/** 读取合法围栏起点；反引号围栏的信息字符串不能再含反引号。 */
function mdFenceMarker(line) {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match || (match[1][0] === '`' && match[2].includes('`'))) return null;
  return { marker: match[1], info: match[2].trim() };
}

/** 围栏正文只转义一次；未闭合围栏延伸到文末，不做语法高亮。 */
function mdFenceBlock(lines, start) {
  const fence = mdFenceMarker(lines[start]);
  if (!fence) return null;
  const close = new RegExp('^ {0,3}' + fence.marker[0] + '{' + fence.marker.length + ',}[ \\t]*$');
  let next = start + 1;
  const body = [];
  while (next < lines.length && !close.test(lines[next])) body.push(lines[next++]);
  if (next < lines.length) next++;
  const language = /^[A-Za-z0-9_-]+$/.test(fence.info) ? ` class="language-${fence.info}"` : '';
  return { next, html: `<pre><code${language}>${escapeHtml(body.join('\n'))}</code></pre>` };
}

/** 按未转义且不在代码内的竖线拆分表格单元，保留原文供行内解析。 */
function mdTableCells(line) {
  const text = line.trim();
  const cells = [];
  let value = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && i + 1 < text.length) { value += text.slice(i, i + 2); i++; continue; }
    const code = text[i] === '`' ? mdCodeToken(text.slice(i)) : null;
    if (code) { value += text.slice(i, i + code.length); i += code.length - 1; continue; }
    if (text[i] === '|') { cells.push(value.trim()); value = ''; }
    else value += text[i];
  }
  cells.push(value.trim());
  if (text.startsWith('|')) cells.shift();
  if (text.endsWith('|') && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

/** 只有表头和等列数分隔行同时存在才判定为表格，普通竖线文本不误判。 */
function mdTableHeader(lines, start) {
  if (!lines[start]?.includes('|') || !lines[start + 1]?.includes('|')) return null;
  const headers = mdTableCells(lines[start]);
  const separators = mdTableCells(lines[start + 1]);
  if (!headers.length || headers.length !== separators.length) return null;
  for (const cell of separators) if (!/^:?-{3,}:?$/.test(cell)) return null;
  return headers;
}

/** 生成固定宽度表格行，缺失列补空；单元格始终通过安全行内解析。 */
function mdTableRow(cells, tag, width) {
  let html = '<tr>';
  for (let i = 0; i < width; i++) html += `<${tag}>${mdInline(cells[i] ?? '')}</${tag}>`;
  return html + '</tr>';
}

/** 输出主会话约定的响应式容器与 data-table，分隔行不进入正文。 */
function mdTableBlock(lines, start) {
  const headers = mdTableHeader(lines, start);
  if (!headers) return null;
  let html = '<div class="table-responsive"><table class="data-table"><thead>';
  html += mdTableRow(headers, 'th', headers.length) + '</thead><tbody>';
  let next = start + 2;
  while (next < lines.length && lines[next].includes('|') && !mdBasicBlockStart(lines[next])) {
    html += mdTableRow(mdTableCells(lines[next++]), 'td', headers.length);
  }
  return { next, html: html + '</tbody></table></div>' };
}

/** 从一个列表项收集按正文列缩进的续行及子块，不吞掉列表外正文。 */
function mdListItem(lines, start, marker) {
  const body = [marker.body];
  let next = start + 1;
  while (next < lines.length) {
    let content = next;
    while (content < lines.length && !lines[content].trim()) content++;
    if (content === lines.length) break;
    const indent = /^ */.exec(lines[content])[0].length;
    if (indent < marker.width) break;
    while (next < content) { body.push(''); next++; }
    body.push(lines[next].slice(marker.width));
    next++;
  }
  return { body, next };
}

/** 跳过空行，返回下一行非空下标；越界时返回行数。 */
function mdSkipBlank(lines, start) {
  let next = start;
  while (next < lines.length && !lines[next].trim()) next++;
  return next;
}

/** 同层列表跨空行继续时返回下一个列表项下标，否则保持原位置。 */
function mdListNext(lines, start, first) {
  const afterBlank = mdSkipBlank(lines, start);
  const following = mdListMarker(lines[afterBlank] ?? '');
  const sameLevel = following?.tag === first.tag && following.indent === first.indent;
  return sameLevel ? afterBlank : start;
}

/** 连续同类型列表合并；保留有序起始序号，缩进子列表递归渲染。 */
function mdListBlock(lines, start, depth) {
  const first = mdListMarker(lines[start]);
  if (!first) return null;
  const numbering = first.tag === 'ol' && first.start !== 1 ? ` start="${first.start}"` : '';
  let html = `<${first.tag}${numbering}>`;
  let next = start;
  while (next < lines.length) {
    const marker = mdListMarker(lines[next]);
    if (!marker || marker.tag !== first.tag || marker.indent !== first.indent) break;
    const item = mdListItem(lines, next, marker);
    html += `<li>${mdBlocks(item.body, depth + 1)}</li>`;
    next = mdListNext(lines, item.next, first);
  }
  return { next, html: html + `</${first.tag}>` };
}

/** 读取连续引用行；内部标题、列表、围栏仍按块解析并受深度限制。 */
function mdQuoteBlock(lines, start, depth) {
  if (!/^ {0,3}>/.test(lines[start])) return null;
  const body = [];
  let next = start;
  while (next < lines.length && /^ {0,3}>/.test(lines[next])) {
    body.push(lines[next++].replace(/^ {0,3}> ?/, ''));
  }
  return { next, html: `<blockquote>${mdBlocks(body, depth + 1)}</blockquote>` };
}

/** 标题仅允许 1～6 个井号及空白边界，不产生任意属性。 */
function mdHeadingBlock(line, next) {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)/.exec(line);
  if (!match) return null;
  const level = match[1].length;
  const body = (match[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '');
  return { next, html: `<h${level}>${mdInline(body)}</h${level}>` };
}

/** 判断可打断段落或表格的基础块，返回布尔值而非渲染结果。 */
function mdBasicBlockStart(line) {
  return /^ {0,3}(?:#{1,6}(?:[ \t]|$)|>)/.test(line) || !!mdFenceMarker(line) || !!mdListMarker(line);
}

/** 按优先级读取一个块，保证围栏先于任何行内解析。 */
function mdReadBlock(lines, start, depth) {
  return mdFenceBlock(lines, start) || mdHeadingBlock(lines[start], start + 1)
    || mdQuoteBlock(lines, start, depth) || mdListBlock(lines, start, depth) || mdTableBlock(lines, start);
}

/** 合并相邻普通行成段落；空行终止段落，嵌套过深时安全退化为文字。 */
function mdBlocks(lines, depth = 0) {
  if (depth >= MD_MAX_DEPTH) return `<p>${escapeHtml(lines.join('\n'))}</p>`;
  let html = '';
  let cursor = 0;
  while (cursor < lines.length) {
    if (!lines[cursor].trim()) { cursor++; continue; }
    const block = mdReadBlock(lines, cursor, depth);
    if (block) { html += block.html; cursor = block.next; continue; }
    const paragraph = [lines[cursor++]];
    while (cursor < lines.length && lines[cursor].trim()
      && !mdBasicBlockStart(lines[cursor]) && !mdTableHeader(lines, cursor)) {
      paragraph.push(lines[cursor++]);
    }
    html += `<p>${mdInline(paragraph.join('\n'))}</p>`;
  }
  return html;
}

/** 统一换行后解析；空值产生空串，无 DOM、网络或数据写入副作用。 */
function mdRender(md) {
  if (md === null || md === undefined || md === '') return '';
  return mdBlocks(String(md).replace(/\r\n?/g, '\n').split('\n'));
}

/** 对外暴露的解析结果：块级渲染与行内渲染，均为纯函数。 */
const C02Markdown = { render: mdRender, inline: mdInline };

/** P04/P05/P06 共用的全局入口。 */
function renderMarkdownToHtml(md) {
  return C02Markdown.render(md);
}

/** 保留旧行内解析入口，供既有调用方复用安全文本与节点链接处理。 */
function parseInlineMarkdown(text) {
  return C02Markdown.inline(text);
}
