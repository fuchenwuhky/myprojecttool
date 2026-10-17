import fs from 'node:fs';
import { commit, output, h, setup, discover, observe } from './fixture.mjs';

const f = setup('synthetic-assignment-window');
const checks = [];
try {
  discover(f);
  const bound = h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
  f.deps.database.run('UPDATE assignment SET ends_at = ?, ended_at = NULL WHERE id = ?',
    ['2001-01-01T00:00:00.000Z', f.target.assignmentId]);
  const late = await observe(f, bound, 1, '2000-06-01T00:00:00.000Z');
  checks.push({ id: 'legal-late-history-current-binding', pass: late.status === 200 && late.taskAttributed && !late.pendingReview, ...late });
  const ended = await observe(f, bound, 2, '2002-01-01T00:00:00.000Z');
  checks.push({ id: 'natural-end-new-event', pass: ended.status === 200 && ended.pendingReview && !ended.taskAttributed && !ended.bindingAttributed, ...ended });
  f.deps.database.run('UPDATE assignment SET ends_at = ?, ended_at = ? WHERE id = ?',
    ['2099-01-01T00:00:00.000Z', '2001-01-01T00:00:00.000Z', f.target.assignmentId]);
  const early = await observe(f, bound, 3, '2002-01-01T00:00:00.000Z');
  checks.push({ id: 'actual-end-precedes-planned-end', pass: early.status === 200 && early.pendingReview && !early.taskAttributed, ...early });
} finally { f.deps.database.close(); }
const report = { commit, recordedAt: new Date().toISOString(), checks,
  scope: 'Synthetic persisted assignment times and real HTTP/SQLite; current binding only, not full R01 or real-host acceptance.' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
