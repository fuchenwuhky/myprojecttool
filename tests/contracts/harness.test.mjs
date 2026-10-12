import { test } from 'node:test';
import { cases } from '../../build/tests/tests/contracts/envelope.cases.js';

for (const item of cases) test(item.name, item.run);
