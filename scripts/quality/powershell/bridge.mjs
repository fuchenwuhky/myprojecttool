import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkMetrics } from '../javascript.mjs';

/** 调用系统 PowerShell 的静态语法解析器；策略或解析失败都会阻断，不绕过执行策略。 */
export function inspectPowerShell(path, file, policy) {
  const script = fileURLToPath(new URL('./parser.ps1', import.meta.url));
  const execution = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', script, '-SourcePath', path],
    { encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 1024 * 1024 });
  const result = { functions: 0, issues: [], warnings: [] };
  let data;
  try {
    data = JSON.parse(execution.stdout);
    if (execution.status !== 0 || !data.syntax) throw new Error('PARSE_FAILED');
  } catch {
    result.issues.push({ file, rule: 'powershell-parser-unavailable' });
    return result;
  }
  for (const metrics of data.implementations) {
    result.functions += 1;
    const location = { file, line: metrics.line };
    result.issues.push(...checkMetrics(metrics, location, policy));
    if (!metrics.description) result.issues.push({ ...location, rule: 'description' });
    if (metrics.lines > policy.targetFunctionLines) result.warnings.push({ ...location, rule: 'function-target', actual: metrics.lines });
  }
  return result;
}
