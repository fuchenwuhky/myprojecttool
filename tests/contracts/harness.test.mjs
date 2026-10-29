import { test } from 'node:test';
import { cases } from '../../build/tests/tests/contracts/envelope.cases.js';
import { cases as routerCases } from '../../build/tests/tests/contracts/bridge-router.cases.js';
import { cases as answerSurfaceCases } from '../../build/tests/tests/contracts/answer-surface.cases.js';

for (const item of [...cases, ...routerCases, ...answerSurfaceCases]) test(item.name, item.run);
