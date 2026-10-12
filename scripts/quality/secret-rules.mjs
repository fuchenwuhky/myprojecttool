const patterns = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{60,255})\b/g],
  ['api-key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,255}\b/g],
  ['aws-access-key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ['credential-url', /https?:\/\/[^\s/@:]+:[^\s/@]+@[^\s]+/g],
  ['literal-credential', /\b(?:password|passwd|access_token|api_key|client_secret)\s*[:=]\s*["']([^"'\r\n]{8,})["']/gi]
];

/** 查找高置信凭证格式，仅返回分类和计数；明显无效示例不当作真实凭证，也不输出原文。 */
export function scanText(source) {
  const findings = [];
  for (const [rule, pattern] of patterns) {
    pattern.lastIndex = 0;
    let count = 0;
    for (const match of source.matchAll(pattern)) {
      const value = match[1] ?? match[0];
      if (!value.startsWith('EXAMPLE_INVALID_') && !value.startsWith('PLACEHOLDER_')) count += 1;
    }
    if (count) findings.push({ rule, count });
  }
  return findings;
}
