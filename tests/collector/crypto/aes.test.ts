import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decryptBytes, encryptBytes } from "../../../packages/collectors/crypto/aes-gcm.js";
import { loadOrCreateSecretKey } from "../../../packages/collectors/crypto/keyfile.js";
import { prepareConfigRoot, readProtectedConfig, writeProtectedConfig,
  type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";

const skipWindows = { skip: process.platform === "win32" ? "Linux AES 路径用例" : false };

test("AES-256-GCM 往返还原同一明文且每次密文不同", /** 验证格式与随机 IV。 */ () => {
  const key = Buffer.alloc(32, 7);
  const plaintext = Buffer.from("配置内容占位", "utf8");
  const first = encryptBytes(key, plaintext);
  const second = encryptBytes(key, plaintext);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.notEqual(first.data, second.data);
  const decoded = decryptBytes(key, Buffer.from(first.data, "base64"));
  assert.equal(decoded.ok, true);
  assert.equal(Buffer.from(decoded.data, "base64").toString("utf8"), "配置内容占位");
});

test("错误密钥、篡改与未知格式都被拒绝", /** 验证认证标签与格式校验。 */ () => {
  const key = Buffer.alloc(32, 3);
  const encrypted = encryptBytes(key, Buffer.from("secret", "utf8"));
  assert.equal(encrypted.ok, true);
  const payload = Buffer.from(encrypted.ok ? encrypted.data : "", "base64");
  assert.equal(decryptBytes(Buffer.alloc(32, 4), payload).ok, false);
  const tampered = Buffer.from(payload);
  const last = tampered.length - 1;
  assert.ok(last >= 0);
  tampered[last] = (tampered[last] ?? 0) ^ 0xff;
  assert.equal(decryptBytes(key, tampered).ok, false);
  const unknown = Buffer.from(`XXXXX${"x".repeat(40)}`, "utf8");
  assert.deepEqual(decryptBytes(key, unknown), { ok: false, error: "CIPHERTEXT_UNSUPPORTED" });
  assert.equal(decryptBytes(key, Buffer.alloc(8)).ok, false);
});

test("密钥文件首次创建为 32 字节且权限 0600，重读一致", /** 验证 B 方案密钥管理。 */ () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-key-"));
  const path = join(dir, "secret.key");
  try {
    const created = loadOrCreateSecretKey(path);
    assert.equal(created.ok, true);
    assert.equal(created.key.length, 32);
    if (process.platform !== "win32") {
      assert.equal(statSync(path).mode & 0o777, 0o600);
    }
    const reloaded = loadOrCreateSecretKey(path);
    assert.equal(reloaded.ok, true);
    assert.equal(reloaded.key.equals(created.key), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("权限过宽的密钥文件被拒绝使用", /** 验证不向同组/其他用户开放的要求。 */ () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-key-"));
  const path = join(dir, "secret.key");
  try {
    const created = loadOrCreateSecretKey(path);
    assert.equal(created.ok, true);
    if (process.platform === "win32") return;
    chmodSync(path, 0o644);
    const reopened = loadOrCreateSecretKey(path);
    assert.deepEqual(reopened, { ok: false, error: "KEY_PERMISSIONS_TOO_OPEN" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Linux 配置读写走 AES 且文件权限 0600、内容不含明文", skipWindows, /** 验证服务侧配置保护链路。 */ () => {
  const dir = mkdtempSync(join(tmpdir(), "c01-config-"));
  const keyPath = join(dir, "secret.key");
  const previous = process.env.C01_SECRET_KEY_FILE;
  process.env.C01_SECRET_KEY_FILE = keyPath;
  try {
    const roots = prepareConfigRoot("unused-protect.ps1", join(dir, "config"));
    const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: "source-placeholder",
      sourceIdentity: "identity-placeholder", port: 1, allowedRoot: null, confirmedSessions: [],
      bindingVersions: {}, issuedAt: "2026-10-20T00:00:00.000Z", expiresAt: "2099-01-01T00:00:00.000Z" };
    writeProtectedConfig("unused-protect.ps1", roots, config);
    const file = join(roots.run, "plugin-config.dat");
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(readFileSync(file, "utf8").includes("source-placeholder"), false);
    const loaded = readProtectedConfig("unused-protect.ps1", roots);
    assert.equal(loaded.sourceId, "source-placeholder");
    assert.equal(statSync(roots.run).mode & 0o777, 0o700);
  } finally {
    if (previous === undefined) delete process.env.C01_SECRET_KEY_FILE;
    else process.env.C01_SECRET_KEY_FILE = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});
