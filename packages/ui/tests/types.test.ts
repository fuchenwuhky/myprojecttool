/**
 * @file types.test.ts
 * @description 桥接接口与模拟器契约测试。
 */
import assert from 'node:assert';
import { MockDiagnosticBridgeClient } from '../src/mock/bridge-mock.js';

/**
 * 运行桥接接口与模拟器契约验证测试。
 * @returns 异步执行承诺
 */
export async function runBridgeTests(): Promise<void> {
  const client = new MockDiagnosticBridgeClient();

  // 1. 状态获取
  const statusRes = await client.getStatus();
  assert.strictEqual(statusRes.success, true);
  assert.strictEqual(statusRes.data?.available, true);
  assert.strictEqual(statusRes.data?.storageConnected, true);

  // 2. 模拟失败分支
  client.setShouldFail(true);
  const failRes = await client.getStatus();
  assert.strictEqual(failRes.success, false);
  assert.strictEqual(failRes.error?.code, 'SERVICE_UNAVAILABLE');
  client.setShouldFail(false);

  // 3. 目录选择与取消
  const dirRes = await client.chooseProjectDirectory('setup');
  assert.strictEqual(dirRes.success, true);
  assert.strictEqual(dirRes.data?.cancelled, false);
  assert.strictEqual(dirRes.data?.directoryPath, 'D:\\myprojecttool');

  const cancelRes = await client.chooseProjectDirectory('cancel');
  assert.strictEqual(cancelRes.success, true);
  assert.strictEqual(cancelRes.data?.cancelled, true);

  // 4. 版本冲突检测 (409)
  const conflictRes = await client.saveProject({ name: 'new-name' }, 999);
  assert.strictEqual(conflictRes.success, false);
  assert.strictEqual(conflictRes.error?.code, 'CONFLICT');

  // 5. 正常保存
  const saveRes = await client.saveProject({ name: 'myprojecttool' }, 3);
  assert.strictEqual(saveRes.success, true);

  console.log('✔ [PASS] Bridge and Mock client tests passed');
}
