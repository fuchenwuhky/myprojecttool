import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

// Synthetic host callbacks exercise the actual delivered plugin and HTTP service, without touching dsh.
const root = resolve(process.argv[2]);
process.chdir(root);
delete process.env.PSModulePath;
process.env.LOCALAPPDATA = mkdtempSync(join(tmpdir(), 'c01-plugin-acceptance-'));
/** Import the compiled target code by absolute path. */
async function moduleAt(relative) { return import(pathToFileURL(join(root, 'build/tests', relative)).href); }
/** Wait a bounded interval for asynchronous plugin delivery; this is not a real model session. */
function wait(ms) { return new Promise(/** Resolve after the specified test interval. */ done => setTimeout(done, ms)); }
const h = await moduleAt('tests/service/harness.js');
const { apply } = await moduleAt('packages/collectors/dsh/plugin/entry.js');
const { startIngress } = await moduleAt('packages/service/observations/ingress.js');
const helper = join(root, 'build/tests/packages/collectors/dsh/plugin/protect.ps1');
if (existsSync(helper)) throw new Error('REVIEW_HELPER_ALREADY_EXISTS');
copyFileSync(h.helperScriptPath(), helper);
const f = h.openHarness();
let ingress;
try {
  const { projectId, cycleId } = h.prepareProject(f.deps, f.workspace);
  const taskId = h.prepareTask(f.deps, projectId, cycleId, '插件验收任务');
  const roleId = h.prepareRole(f.deps, projectId, '插件验收角色');
  const assignment = h.prepareAssignment(f.deps, projectId, { taskId, roleId, displayName: '测试执行者' });
  const plan = h.preparePlan(f.deps, taskId);
  ingress = await startIngress(f.deps.database);
  const deps = { ...f.deps, collector: { ...f.deps.collector, ingressPort: ingress.port } };
  const source = h.expectSuccess(h.call(deps, 'source.register', { projectId, toolName: 'DeepSeek Harness',
    toolVersion: 'synthetic-callback-test', entryKind: 'desktop-plugin', allowedRoot: f.workspace, discoverySeconds: 120 }));
  h.expectSuccess(h.call(deps, 'source.setEnabled', { projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1 }));
  const listeners = new Map();
  apply({ on: /** Keep the plugin listeners so synthetic host events use the real callback code. */ (name, listener) => listeners.set(name, listener) },
    { configRef: deps.collector.roots.base, sourceId: source.id });
  const session = { header: { id: 'acceptance-plugin-session', cwd: f.workspace, createdAt: new Date().toISOString() } };
  listeners.get('session/created')(session);
  await wait(500);
  const discovered = h.expectSuccess(h.call(deps, 'source.read', { projectId, sourceId: source.id }));
  if (discovered.discovery.candidates.length !== 1) throw new Error('CANDIDATE_NOT_READY');
  h.expectSuccess(h.call(deps, 'run.bind', { projectId, taskId, sourceId: source.id,
    sessionRef: session.header.id, planRevisionId: plan.revisionId, stageId: plan.stageIds[0], assignmentId: assignment.assignment.id }));
  await wait(2600);
  listeners.get('session/event')(session, { type: 'tool/call', seq: 1, time: new Date().toISOString(), data: { name: 'read' } });
  await wait(1000);
  const before = h.expectSuccess(h.call(deps, 'observation.list', { projectId }));
  const sourceBefore = h.expectSuccess(h.call(deps, 'source.read', { projectId, sourceId: source.id })).sources[0];
  await ingress.close();
  ingress = undefined;
  listeners.get('session/event')(session, { type: 'tool/call', seq: 2, time: new Date().toISOString(), data: { name: 'read' } });
  await wait(4500);
  const after = h.expectSuccess(h.call(deps, 'observation.list', { projectId }));
  const health = JSON.parse(readFileSync(join(process.env.LOCALAPPDATA, 'myprojecttool/C01/plugin-health.json'), 'utf8'));
  const report = { target: '7596d61dd9c42d2007057832a3c42ca11904372d', generatedAt: new Date().toISOString(), synthetic: true,
    candidateCreated: true, eventKindsAfterConfirmation: before.items.map(/** Record only event kinds. */ item => item.kind),
    sourceAfterSuccessfulEvent: { connectionState: sourceBefore.connectionState, lastVerifiedAt: sourceBefore.lastVerifiedAt },
    failedSend: { ingressClosed: true, storedCountBefore: before.items.length, storedCountAfter: after.items.length,
      healthClaimsSent: health.lastEvent.sent, healthClaimsQueued: health.lastEvent.queued,
      healthSequence: health.lastEvent.sequence, exposesFailureOrGap: 'error' in health.lastEvent || 'gaps' in health.lastEvent } };
  writeFileSync(process.argv[3], JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await ingress?.close(); f.deps.database.close(); }
