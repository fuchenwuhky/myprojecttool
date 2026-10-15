/**
 * @file index.ts
 * @description `@myprojecttool/ui` 自动化测试统一执行入口。
 */
import { runBridgeTests } from './types.test.ts';
import { runViewTests } from './views.test.ts';
import { runStructureTests } from './structure.test.ts';

async function main(): Promise<void> {
  console.log('--- Starting @myprojecttool/ui Automated Verification Suite ---');
  await runBridgeTests();
  runViewTests();
  runStructureTests();
  console.log('--- All @myprojecttool/ui Tests Completed Successfully! ---');
}

main().catch(err => {
  console.error('❌ Test suite failed:', err);
  process.exit(1);
});
