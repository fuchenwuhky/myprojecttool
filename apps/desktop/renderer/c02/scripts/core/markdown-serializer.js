/**
 * Markdown 反序列化模块 (scripts/core/markdown-serializer.js)
 * 将富文本 DOM 反向解析并转换为标准 Markdown 文本。
 */

/** 序列化行内代码 code 节点。 */
function serializeCodeTag(node) {
  const raw = (node.textContent || '').replace(/\r?\n/g, ' ').trim();
  if (!raw) return '';
  return raw.includes('`') ? `\`\` ${raw} \`\`` : `\`${raw}\``;
}

/** 序列化加粗、斜体或行内代码等内联排版标签。 */
function serializeInlineFormatting(node, tag) {
  if (tag === 'STRONG' || tag === 'B') {
    const inner = serializeInlineChildren(node).trim();
    return inner ? `**${inner}**` : '';
  }
  if (tag === 'EM' || tag === 'I') {
    const inner = serializeInlineChildren(node).trim();
    return inner ? `*${inner}*` : '';
  }
  if (tag === 'CODE') return serializeCodeTag(node);
  return null;
}

/** 序列化超链接或节点定位锚点。 */
function serializeInlineAnchor(node) {
  const label = serializeInlineChildren(node).trim();
  if (node.classList && node.classList.contains('markdown-node-link')) {
    return (node.textContent || '').trim();
  }
  const href = (node.getAttribute('href') || '').trim();
  const isNodeDetail = href === '#node-detail';
  const isNodePattern = /^\[(?:C\d{2}(?:-[A-Z0-9]+)+|ECOMM-\d+|CSP-\d+)\]$/.test(label);
  if (isNodeDetail && isNodePattern) return label;
  if (!href) return label;
  return `[${label || href}](${href})`;
}

/** 将排版编辑区内的单行内 DOM 节点反序列化为 Markdown 语法。 */
function serializeInlineNode(node) {
  if (!node) return '';
  if (node.nodeType === 3) return (node.nodeValue || '').replace(/\u00a0/g, ' ');
  if (node.nodeType !== 1) return '';
  const tag = node.tagName.toUpperCase();
  if (tag === 'BR') return '\n';
  const formatResult = serializeInlineFormatting(node, tag);
  if (formatResult !== null) return formatResult;
  if (tag === 'A') return serializeInlineAnchor(node);
  return serializeInlineChildren(node);
}

/** 遍历子节点并拼接行内序列化结果。 */
function serializeInlineChildren(parent) {
  const parts = [];
  for (const child of Array.from(parent.childNodes || [])) {
    parts.push(serializeInlineNode(child));
  }
  return parts.join('');
}

/** 补齐单行表格各列文字。 */
function padRowCells(row, width) {
  const result = [];
  for (let i = 0; i < width; i += 1) {
    result.push(row[i] ?? '');
  }
  return result;
}

/** 提取单行表格中所有单元格文本。 */
function extractRowCells(tr) {
  const rowCells = [];
  for (const c of Array.from(tr.children)) {
    const cellText = serializeInlineChildren(c).replace(/\r?\n/g, ' ').trim().replace(/\|/g, '\\|');
    rowCells.push(cellText);
  }
  return rowCells;
}

/** 将表格元素反序列化为 GitHub 风格 Markdown 表格。 */
function serializeTable(tableEl) {
  const rows = Array.from(tableEl.querySelectorAll('tr'));
  if (!rows.length) return '';
  const cellsByRow = [];
  let width = 1;
  for (const tr of rows) {
    const rowCells = extractRowCells(tr);
    if (rowCells.length > width) width = rowCells.length;
    cellsByRow.push(rowCells);
  }
  const header = padRowCells(cellsByRow[0], width);
  const sep = new Array(width).fill('---');
  const lines = [`| ${header.join(' | ')} |`, `| ${sep.join(' | ')} |`];
  for (let i = 1; i < cellsByRow.length; i += 1) {
    lines.push(`| ${padRowCells(cellsByRow[i], width).join(' | ')} |`);
  }
  return lines.join('\n');
}

/** 提取单条列表项子元素内容。 */
function extractListItemContent(child, depth) {
  if (child.nodeType === 1) {
    const tag = child.tagName.toUpperCase();
    if (tag === 'UL' || tag === 'OL') return { subList: serializeList(child, depth + 1) };
    if (tag === 'P' || tag === 'DIV') {
      const t = serializeInlineChildren(child).trim();
      return { text: t };
    }
  }
  const t = serializeInlineNode(child);
  return { text: t };
}

/** 序列化单条列表项并递归收集内嵌子列表。 */
function serializeSingleListItem(li, prefix, depth) {
  const textParts = [];
  const subLists = [];
  for (const child of Array.from(li.childNodes)) {
    const res = extractListItemContent(child, depth);
    if (res.subList) subLists.push(res.subList);
    if (res.text) textParts.push(res.text);
  }
  const mainText = textParts.join(' ').replace(/\s*\n\s*/g, ' ').trim();
  const itemLines = [`${prefix}${mainText}`];
  for (const sub of subLists) {
    if (sub) itemLines.push(sub);
  }
  return itemLines;
}

/** 将列表元素反序列化为 Markdown 无序或有序列表。 */
function serializeList(listEl, depth = 0) {
  const ordered = listEl.tagName.toUpperCase() === 'OL';
  const startNum = ordered ? (Number.parseInt(listEl.getAttribute('start') || '1', 10) || 1) : 1;
  const items = [];
  for (const c of Array.from(listEl.children)) {
    if (c.tagName && c.tagName.toUpperCase() === 'LI') {
      items.push(c);
    }
  }
  const lines = [];
  for (let idx = 0; idx < items.length; idx += 1) {
    const prefix = `${'  '.repeat(depth)}${ordered ? `${startNum + idx}. ` : '- '}`;
    lines.push(...serializeSingleListItem(items[idx], prefix, depth));
  }
  return lines.join('\n');
}

/** 序列化标题元素。 */
function serializeHeadingBlock(node, tag) {
  const text = serializeInlineChildren(node).replace(/\r?\n/g, ' ').trim();
  return text ? `${'#'.repeat(Number(tag[1]))} ${text}` : '';
}

/** 序列化代码围栏 pre 容器。 */
function serializeCodePreBlock(node) {
  const codeEl = node.querySelector('code') || node;
  const langMatch = /language-([A-Za-z0-9_-]+)/.exec(codeEl.className || '');
  const lang = langMatch ? langMatch[1] : '';
  const raw = (codeEl.textContent || '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
  return `\`\`\`${lang}\n${raw}\n\`\`\``;
}

/** 为引用块多行文本添加 Markdown 引用标记。 */
function formatQuoteLines(inner) {
  const res = [];
  for (const line of inner.split('\n')) {
    res.push(`> ${line}`);
  }
  return res.join('\n');
}

/** 序列化单条块级元素为对应 Markdown。 */
function serializeBlockElement(node) {
  const tag = node.tagName.toUpperCase();
  if (/^H[1-6]$/.test(tag)) return serializeHeadingBlock(node, tag);
  if (tag === 'P') return serializeInlineChildren(node).trim();
  if (tag === 'PRE') return serializeCodePreBlock(node);
  if (tag === 'BLOCKQUOTE') {
    const inner = serializeBlocks(node);
    return inner ? formatQuoteLines(inner) : '';
  }
  if (tag === 'UL' || tag === 'OL') return serializeList(node);
  if (tag === 'TABLE') return serializeTable(node);
  if (node.querySelector('table')) return serializeTable(node.querySelector('table'));
  return serializeInlineChildren(node).trim();
}

/** 反序列化整个容器节点的所有块元素集合。 */
function serializeBlocks(container) {
  const out = [];
  for (const node of Array.from(container.childNodes || [])) {
    if (node.nodeType === 3) {
      const t = (node.nodeValue || '').replace(/\u00a0/g, ' ').trim();
      if (t) out.push(t);
    } else if (node.nodeType === 1) {
      const text = serializeBlockElement(node);
      if (text) out.push(text);
    }
  }
  return out.join('\n\n');
}

/** 将富文本 DOM 反序列化为完整 Markdown 文本。 */
function toMarkdown(rootOrHtml) {
  if (!rootOrHtml) return '';
  if (typeof rootOrHtml === 'string') {
    const tmp = document.createElement('div');
    tmp.innerHTML = rootOrHtml;
    return serializeBlocks(tmp);
  }
  return serializeBlocks(rootOrHtml);
}

/** 将排版后的工作计划编辑 DOM 转回 Markdown 文本。 */
function htmlToMarkdown(rootOrHtml) {
  return toMarkdown(rootOrHtml);
}

if (typeof window !== 'undefined') {
  window.C02Markdown = window.C02Markdown || {};
  window.C02Markdown.toMarkdown = toMarkdown;
  window.toMarkdown = toMarkdown;
  window.htmlToMarkdown = htmlToMarkdown;
  window.domToMarkdown = toMarkdown;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { toMarkdown, htmlToMarkdown };
}
