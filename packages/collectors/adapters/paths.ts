/**
 * @file paths.ts
 * @description 采集目录边界：识别存放凭证的目录与文件，扫描时整段跳过。
 *  只按名称判断，不读取内容；跳过项由调用方记为拒绝并说明原因。
 */

const CREDENTIAL_DIRS: ReadonlySet<string> = new Set([
  ".ssh", ".aws", ".gnupg", ".azure", ".kube", ".docker",
  "keychains", "credentials", "secrets", "cookies", "tokens"
]);

const CREDENTIAL_FILES: readonly RegExp[] = [
  /^\.env(\.|$)/i, /^id_(rsa|ed25519|ecdsa)(\.|$)/i, /\.pem$/i, /\.key$/i,
  /^auth\.json$/i, /^credentials(\.json)?$/i, /^cookies(\.json)?$/i, /^secrets?(\.json)?$/i
];

/** 判断单个名称是否属于凭证目录或凭证文件。 */
export function isCredentialName(name: string): boolean {
  const lower = name.toLowerCase();
  return CREDENTIAL_DIRS.has(lower) || CREDENTIAL_FILES.some(/** 命中任一凭证文件名。 */ (pattern) => pattern.test(name));
}

/** 判断路径中任一目录段或文件名是否属于凭证；命中即整条路径不扫描。 */
export function isCredentialPath(path: string): boolean {
  return path.split(/[\\/]/).some(/** 逐段检查。 */ (segment) => segment.length > 0 && isCredentialName(segment));
}
