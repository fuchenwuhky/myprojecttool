/**
 * @file redact.ts
 * @description 入库前打码：去掉私钥块、常见厂商令牌、Bearer、URL 内嵌凭据与
 *  `key=value` 形式的密钥赋值；只做替换，不记录命中的原文，也不把原文写到日志。
 */

/** 一条替换规则：正则与替换文字都固定，便于复核。 */
interface RedactionRule {
  readonly pattern: RegExp;
  readonly replacement: string;
}

/** 固定顺序的规则表；私钥块先整段去掉，再做逐项令牌替换。 */
const RULES: readonly RedactionRule[] = [
  { pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replacement: "[已隐去私钥]" },
  { pattern: /\bsk-[A-Za-z0-9_-]{16,}\b/g, replacement: "[已隐去密钥]" },
  { pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, replacement: "[已隐去令牌]" },
  { pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, replacement: "[已隐去令牌]" },
  { pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, replacement: "[已隐去令牌]" },
  { pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, replacement: "[已隐去访问键]" },
  { pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, replacement: "[已隐去令牌]" },
  { pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, replacement: "Bearer [已隐去令牌]" },
  { pattern: /([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi, replacement: "$1[已隐去凭据]@" }
];

/** 键值形式的密钥；只替换值，保留字段名，避免把整句吃掉。 */
const ASSIGNMENT = /\b(api[_-]?key|access[_-]?key|secret|token|password|passwd|authorization)\s*[:=]\s*("[^"]*"|'[^']*'|[A-Za-z0-9._\-/+]{8,})/gi;

/** 把文本里的凭据一律替换成固定占位；不返回命中的原文。 */
export function redactSecrets(text: string): string {
  let result = text;
  for (const rule of RULES) result = result.replace(rule.pattern, rule.replacement);
  return result.replace(ASSIGNMENT, /** 保留字段名，只替换值。 */ (_all: string, name: string) => `${name}: [已隐去]`);
}

/** 判断一段文本是否仍含明显凭据；测试与扫描账本用，不用于展示。 */
export function looksUnredacted(text: string): boolean {
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[A-Za-z0-9_-]{16,}\b|\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/.test(text);
}
