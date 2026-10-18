/**
 * @file index.ts
 * @description `@myprojecttool/ui` 自动化测试统一执行入口。
 */
import { runBridgeTests } from './types.test.ts';
import { runViewTests } from './views.test.ts';
import { runStructureTests } from './structure.test.ts';

/**
 * 运行 UI 模块自动化测试套件主函数。
 * @returns 异步执行承诺
 */
async function main(): Promise<void> {
  console.log('--- Starting @myprojecttool/ui Automated Verification Suite ---');
  await runBridgeTests();
  runViewTests();
  runStructureTests();
  console.log('--- All @myprojecttool/ui Tests Completed Successfully! ---');
}

/**
 * 捕获测试未捕获异常并退出进程。
 * @param err 异常对象
 */
function handleTestError(err: unknown): void {
  console.error('❌ Test suite failed:', err);
  process.exit(1);
}

main().catch(handleTestError);

