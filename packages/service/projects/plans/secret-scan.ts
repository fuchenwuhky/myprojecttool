/** 计划原文的疑似秘密规则；只做保守匹配，命中即拒绝，不尝试脱敏或改写。 */
const rules: readonly { readonly label: string; readonly pattern: RegExp }[] = [
  { label: "private-key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: "github-token", pattern: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { label: "aws-key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "slack-token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { label: "bearer", pattern: /\bBearer\s+[A-Za-z0-9._-]{20,}\b/i },
  { label: "connection-string", pattern: /(?:mongodb|postgres|postgresql|mysql|redis):\/\/[^\s:@/]+:[^\s@/]+@/i },
  { label: "assigned-secret", pattern: /(?:password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*\S{6,}/i }
];

/** 判断文本是否疑似包含凭证；命中返回稳定标签，未命中返回 null。 */
export function findSuspectedSecret(text: string): string | null {
  for (const rule of rules) {
    if (rule.pattern.test(text)) return rule.label;
  }
  return null;
}
