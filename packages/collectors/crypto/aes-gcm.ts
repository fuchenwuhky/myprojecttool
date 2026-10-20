import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** 密文格式标识：固定 5 字节，用于区分 DPAPI 结果与其他文件内容。 */
const MAGIC = Buffer.from("C01A1", "utf8");
/** AES-256-GCM 参数：32 字节密钥、12 字节 IV、16 字节认证标签。 */
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** 加密结果不可用时的稳定分类；不携带任何明文或密钥信息。 */
export type CryptoFailure = { readonly ok: false; readonly error: string };
/** 加密/解密成功结果；data 是 base64 文本，便于与原助手接口保持一致。 */
export type CryptoSuccess = { readonly ok: true; readonly data: string };
export type CryptoResult = CryptoSuccess | CryptoFailure;

/** 校验密钥长度；密钥来源由调用方负责（本模块不生成、不打印）。 */
export function isValidKey(key: Buffer): boolean {
  return key.length === KEY_BYTES;
}

/** 用 AES-256-GCM 加密明文；每次使用新的随机 IV，输出为 MAGIC + IV + TAG + 密文。 */
export function encryptBytes(key: Buffer, plaintext: Buffer): CryptoResult {
  if (!isValidKey(key)) return { ok: false, error: "KEY_INVALID" };
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ok: true, data: Buffer.concat([MAGIC, iv, tag, ciphertext]).toString("base64") };
}

/** 解密本模块产出的密文；来源不匹配、标签校验失败或截断都返回稳定分类。 */
export function decryptBytes(key: Buffer, payload: Buffer): CryptoResult {
  if (!isValidKey(key)) return { ok: false, error: "KEY_INVALID" };
  if (payload.length < MAGIC.length + IV_BYTES + TAG_BYTES) return { ok: false, error: "CIPHERTEXT_INVALID" };
  if (!payload.subarray(0, MAGIC.length).equals(MAGIC)) return { ok: false, error: "CIPHERTEXT_UNSUPPORTED" };
  const iv = payload.subarray(MAGIC.length, MAGIC.length + IV_BYTES);
  const tag = payload.subarray(MAGIC.length + IV_BYTES, MAGIC.length + IV_BYTES + TAG_BYTES);
  const ciphertext = payload.subarray(MAGIC.length + IV_BYTES + TAG_BYTES);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return { ok: true, data: plaintext.toString("base64") };
  } catch {
    return { ok: false, error: "DECRYPT_FAILED" };
  }
}
