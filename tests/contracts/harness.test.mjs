import { test } from 'node:test';
import { cases } from '../../build/tests/tests/contracts/envelope.cases.js';
import { cases as routerCases } from '../../build/tests/tests/contracts/bridge-router.cases.js';

for (const item of [...cases, ...routerCases]) test(item.name, item.run);
