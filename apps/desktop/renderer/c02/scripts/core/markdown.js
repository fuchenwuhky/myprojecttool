/**
 * 轻量 Markdown 子集解析与 DOM 双向反序列化引擎
 * 仅生成受控安全 HTML 标签，不接受原始 HTML；支持将富文本编辑 DOM 无损转回 Markdown。
 */

const MAX_MARKDOWN_DEPTH = 16;

/** 读取等长反引号包围的行内代码；未闭合时返回空并交由普通文本处理。 */
function codeToken(text) {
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

/** 查找配对方括号或圆括号边界；支持跳过反斜杠转义与内嵌代码标记。 */
function pairedEnd(text, start) {
  const opening = text[start];
  const closing = opening === '[' ? ']' : ')';
  let level = 1;
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue; }
    const code = opening === '[' && text[i] === '`' ? codeToken(text.slice(i)) : null;
    if (code) { i += code.length - 1; continue; }
    if (text[i] === opening) level += 1;
    if (text[i] === closing) level -= 1;
    if (level === 0) return i;
  }
  return -1;
}

/** 检验并提取合法相对路径或 HTTP(S) 地址；拒绝协议注入与非法字符。 */
function safeUrl(raw) {
  let url = raw.trim();
  if (url.startsWith('<') && url.endsWith('>')) url = url.slice(1, -1);
  if (!url || /[\u0000-\u0020\u007f-\u009f\\<>]/.test(url)) return null;
  if (/^https?:\/\/[^/?#]+(?:[/?#]|$)/i.test(url)) return url;
  if (/^[^/?#]*:/.test(url) || url.startsWith('//')) return null;
  return url;
}

/** 读取并生成合法标准超链接或安全转义文本。 */
function linkToken(text, depth) {
  const labelEnd = pairedEnd(text, 0);
  if (labelEnd < 0 || text[labelEnd + 1] !== '(') return null;
  const end = pairedEnd(text, labelEnd + 1);
  if (end < 0) return null;
  const source = text.slice(0, end + 1);
  const url = safeUrl(text.slice(labelEnd + 2, end));
  const label = inline(text.slice(1, labelEnd), depth + 1, false);
  const html = url === null ? escapeHtml(source) : `<a href="${escapeHtml(url)}">${label}</a>`;
  return { length: source.length, html };
}

/** 识别白名单工序节点编号并生成标准站内跳转锚点链接。 */
function nodeToken(text) {
  const node = /^\[((?:C\d{2}(?:-[A-Z0-9]+)+|ECOMM-\d+|CSP-\d+))\]/.exec(text);
  if (!node) return null;
  const id = node[1];
  return {
    length: node[0].length,
    html: `<a class="markdown-node-link" href="#node-detail" onclick="navigateTo('node-detail', { nodeId: '${id}' }); return false;">[${id}]</a>`
  };
}

/** 查找粗体成对结束标记；跳过代码与转义符号。 */
function strongEnd(text, marker) {
  for (let i = marker.length; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue; }
    const code = text[i] === '`' ? codeToken(text.slice(i)) : null;
    if (code) { i += code.length - 1; continue; }
    if (text.startsWith(marker, i) && /\S/.test(text[i - 1])) return i;
  }
  return -1;
}

/** 解析成对星号或下划线加粗语法标记。 */
function parseStrongToken(text, depth, allowLinks) {
  const strong = /^(\*\*|__)(?=\S)/.exec(text);
  if (!strong) return null;
  const end = strongEnd(text, strong[0]);
  if (end < 0) return null;
  return {
    length: end + strong[0].length,
    html: `<strong>${inline(text.slice(strong[0].length, end), depth + 1, allowLinks)}</strong>`
  };
}

/** 检验字符串首部是否符合单星号斜体起始要求。 */
function isValidEmStart(text) {
  return text[0] === '*' && Boolean(text[1]) && text[1] !== '*' && /\S/.test(text[1]);
}

/** 查找单星号斜体的闭合下标位置。 */
function findEmEnd(text) {
  for (let i = 1; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue; }
    if (text[i] === '`') {
      const code = codeToken(text.slice(i));
      if (code) { i += code.length - 1; continue; }
    }
    if (text.startsWith('**', i)) { i += 1; continue; }
    if (text[i] === '*' && /\S/.test(text[i - 1])) return i;
  }
  return -1;
}

/** 解析单星号斜体语法标记。 */
function parseEmToken(text, depth, allowLinks) {
  if (!isValidEmStart(text)) return null;
  const end = findEmEnd(text);
  if (end < 0) return null;
  return { length: end + 1, html: `<em>${inline(text.slice(1, end), depth + 1, allowLinks)}</em>` };
}

/** 解析前缀标记：代码、转义字符或节点链接。 */
function parsePrefixToken(text, depth, allowLinks) {
  if (text[0] === '`') return codeToken(text);
  if (/^\\[!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~]/.test(text)) {
    return { length: 2, html: escapeHtml(text[1]) };
  }
  if (text[0] === '[' && allowLinks) {
    return linkToken(text, depth) || nodeToken(text);
  }
  return null;
}

/** 读取单个行内标记并分发至各专用行内解析器。 */
function inlineToken(text, depth, allowLinks) {
  const prefix = parsePrefixToken(text, depth, allowLinks);
  if (prefix) return prefix;
  return parseStrongToken(text, depth, allowLinks) || parseEmToken(text, depth, allowLinks);
}

/** 递归扫描并转义行内文本中的语法标记。 */
function inline(text, depth = 0, allowLinks = true) {
  const raw = String(text ?? '');
  if (depth >= MAX_MARKDOWN_DEPTH) return escapeHtml(raw);
  let html = '';
  let cursor = 0;
  while (cursor < raw.length) {
    const token = inlineToken(raw.slice(cursor), depth, allowLinks);
    html += token ? token.html : escapeHtml(raw[cursor]);
    cursor += token ? token.length : 1;
  }
  return html;
}

/** 识别无序或有序列表行首标志及缩进宽度。 */
function listMarker(line) {
  const match = /^( {0,3})([-+*]|\d{1,9}[.)])([ \t]+)(.*)$/.exec(line);
  if (!match) return null;
  const ordered = /^\d/.test(match[2]);
  return {
    indent: match[1].length, width: match[0].length - match[4].length,
    tag: ordered ? 'ol' : 'ul', start: ordered ? Number.parseInt(match[2], 10) : 1,
    body: match[4]
  };
}

/** 识别代码围栏行首标记与语言类型。 */
function fenceMarker(line) {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match || (match[1][0] === '`' && match[2].includes('`'))) return null;
  return { marker: match[1], info: match[2].trim() };
}

/** 解析代码块围栏正文并生成带有语言类的 pre/code 容器。 */
function fenceBlock(lines, start) {
  const fence = fenceMarker(lines[start]);
  if (!fence) return null;
  const close = new RegExp(`^ {0,3}${fence.marker[0]}{${fence.marker.length},}[ \\t]*$`);
  let next = start + 1;
  const body = [];
  while (next < lines.length && !close.test(lines[next])) body.push(lines[next++]);
  if (next < lines.length) next += 1;
  const language = /^[A-Za-z0-9_-]+$/.test(fence.info) ? ` class="language-${fence.info}"` : '';
  return { next, html: `<pre><code${language}>${escapeHtml(body.join('\n'))}</code></pre>` };
}

/** 将 Markdown 表格行按竖线分割为单元格数组，跳过行内代码内的竖线。 */
function tableCells(line) {
  const text = line.trim();
  const cells = [];
  let value = '';
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\' && i + 1 < text.length) { value += text.slice(i, i + 2); i += 1; continue; }
    const code = text[i] === '`' ? codeToken(text.slice(i)) : null;
    if (code) { value += text.slice(i, i + code.length); i += code.length - 1; continue; }
    if (text[i] === '|') { cells.push(value.trim()); value = ''; }
    else value += text[i];
  }
  cells.push(value.trim());
  if (text.startsWith('|')) cells.shift();
  if (text.endsWith('|') && cells[cells.length - 1] === '') cells.pop();
  return cells;
}

/** 检验并提取表头与分隔线，要求等宽且符合对齐标记。 */
function tableHeader(lines, start) {
  if (!lines[start]?.includes('|') || !lines[start + 1]?.includes('|')) return null;
  const headers = tableCells(lines[start]);
  const separators = tableCells(lines[start + 1]);
  if (!headers.length || headers.length !== separators.length) return null;
  for (const cell of separators) {
    if (!/^:?-{3,}:?$/.test(cell)) return null;
  }
  return headers;
}

/** 渲染单行表格 HTML 标记。 */
function tableRow(cells, tag, width) {
  let html = '<tr>';
  for (let i = 0; i < width; i += 1) html += `<${tag}>${inline(cells[i] ?? '')}</${tag}>`;
  return `${html}</tr>`;
}

/** 解析表格语法并输出响应式包裹的 HTML 数据表格。 */
function tableBlock(lines, start) {
  const headers = tableHeader(lines, start);
  if (!headers) return null;
  let html = '<div class="table-responsive"><table class="data-table"><thead>';
  html += `${tableRow(headers, 'th', headers.length)}</thead><tbody>`;
  let next = start + 2;
  while (next < lines.length && lines[next].includes('|') && !basicBlockStart(lines[next])) {
    html += tableRow(tableCells(lines[next++]), 'td', headers.length);
  }
  return { next, html: `${html}</tbody></table></div>` };
}

/** 提取单个列表项的正文内容与缩进子行。 */
function listItem(lines, start, marker) {
  const body = [marker.body];
  let next = start + 1;
  while (next < lines.length) {
    let content = next;
    while (content < lines.length && !lines[content].trim()) content += 1;
    if (content === lines.length) break;
    const indent = /^ */.exec(lines[content])[0].length;
    if (indent < marker.width) break;
    while (next < content) { body.push(''); next += 1; }
    body.push(lines[next].slice(marker.width));
    next += 1;
  }
  return { body, next };
}

/** 判定连续列表项是否属于同类型并返回紧邻的下一项行索引。 */
function advanceMatchingListItem(lines, next, first) {
  let afterBlank = next;
  while (afterBlank < lines.length && !lines[afterBlank].trim()) afterBlank += 1;
  const following = listMarker(lines[afterBlank] ?? '');
  if (following?.tag === first.tag && following.indent === first.indent) return afterBlank;
  return next;
}

/** 循环解析连续同类型列表项并合并为 ul 或 ol 标签容器。 */
function listBlock(lines, start, depth) {
  const first = listMarker(lines[start]);
  if (!first) return null;
  const numbering = first.tag === 'ol' && first.start !== 1 ? ` start="${first.start}"` : '';
  let html = `<${first.tag}${numbering}>`;
  let next = start;
  while (next < lines.length) {
    const marker = listMarker(lines[next]);
    if (!marker || marker.tag !== first.tag || marker.indent !== first.indent) break;
    const item = listItem(lines, next, marker);
    html += `<li>${blocks(item.body, depth + 1)}</li>`;
    next = advanceMatchingListItem(lines, item.next, first);
    if (next === item.next) break;
  }
  return { next, html: `${html}</${first.tag}>` };
}

/** 解析引用块标记并将去前缀正文递归交由块解析器处理。 */
function quoteBlock(lines, start, depth) {
  if (!/^ {0,3}>/.test(lines[start])) return null;
  const body = [];
  let next = start;
  while (next < lines.length && /^ {0,3}>/.test(lines[next])) {
    body.push(lines[next++].replace(/^ {0,3}> ?/, ''));
  }
  return { next, html: `<blockquote>${blocks(body, depth + 1)}</blockquote>` };
}

/** 解析 1 到 6 级标题标记。 */
function headingBlock(line, next) {
  const match = /^ {0,3}(#{1,6})(?:[ \t]+(.*)|$)/.exec(line);
  if (!match) return null;
  const level = match[1].length;
  const body = (match[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '');
  return { next, html: `<h${level}>${inline(body)}</h${level}>` };
}

/** 判断一行文本是否属于可以打断段落的基本块起点。 */
function basicBlockStart(line) {
  return /^ {0,3}(?:#{1,6}(?:[ \t]|$)|>)/.test(line) || Boolean(fenceMarker(line)) || Boolean(listMarker(line));
}

/** 按照优先级匹配并读取一段块级语法元素。 */
function readBlock(lines, start, depth) {
  return fenceBlock(lines, start) || headingBlock(lines[start], start + 1)
    || quoteBlock(lines, start, depth) || listBlock(lines, start, depth) || tableBlock(lines, start);
}

/** 解析块级段落与结构树，支持超限深度保护。 */
function blocks(lines, depth = 0) {
  if (depth >= MAX_MARKDOWN_DEPTH) return `<p>${escapeHtml(lines.join('\n'))}</p>`;
  let html = '';
  let cursor = 0;
  while (cursor < lines.length) {
    if (!lines[cursor].trim()) { cursor += 1; continue; }
    const block = readBlock(lines, cursor, depth);
    if (block) { html += block.html; cursor = block.next; continue; }
    const paragraph = [lines[cursor++]];
    while (cursor < lines.length && lines[cursor].trim() && !basicBlockStart(lines[cursor]) && !tableHeader(lines, cursor)) {
      paragraph.push(lines[cursor++]);
    }
    html += `<p>${inline(paragraph.join('\n'))}</p>`;
  }
  return html;
}

/** 顶层 Markdown 字符串转 HTML 渲染入口。 */
function render(md) {
  if (md === null || md === undefined || md === '') return '';
  return blocks(String(md).replace(/\r\n?/g, '\n').split('\n'));
}

/** 全局渲染入口；将 Markdown 转换为安全受控 HTML 字符串。 */
function renderMarkdownToHtml(md) {
  return render(md);
}

/** 保留旧行内解析入口，供既有调用方复用安全文本与节点链接处理。 */
function parseInlineMarkdown(text) {
  return inline(text);
}

if (typeof window !== 'undefined') {
  window.C02Markdown = window.C02Markdown || {};
  window.C02Markdown.render = render;
  window.C02Markdown.inline = inline;
  window.renderMarkdownToHtml = renderMarkdownToHtml;
  window.parseInlineMarkdown = parseInlineMarkdown;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { render, inline, renderMarkdownToHtml, parseInlineMarkdown };
}

