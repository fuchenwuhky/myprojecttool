import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

// Independent acceptance probes: use only fresh synthetic data; never print source identities.
const root = resolve(process.argv[2]);
process.chdir(root);
delete process.env.PSModulePath;
const runtime = mkdtempSync(join(tmpdir(), 'c01-acceptance-'));
process.env.LOCALAPPDATA = runtime;
/** Load the exact compiled delivery being reviewed, without altering its sources. */
async function moduleAt(relative) {
  return import(pathToFileURL(join(root, 'build/tests', relative)).href);
}
const h = await moduleAt('tests/service/harness.js');
const { startIngress } = await moduleAt('packages/service/observations/ingress.js');
const { readSourceConfig } = await moduleAt('packages/service/observations/config.js');
const { acceptCandidate } = await moduleAt('packages/service/observations/discovery.js');

const results = [];

/** Build valid objects through public service operations and an isolated real SQLite database. */
function setup() {
  const fixture = h.openHarness();
  const { projectId, cycleId } = h.prepareProject(fixture.deps, fixture.workspace);
  const taskId = h.prepareTask(fixture.deps, projectId, cycleId, '验收任务甲');
  const roleId = h.prepareRole(fixture.deps, projectId, '验收角色');
  const assignment = h.prepareAssignment(fixture.deps, projectId, { taskId, roleId, displayName: '验收执行者' });
  const plan = h.preparePlan(fixture.deps, taskId);
  const sourceId = h.prepareSource(fixture.deps, projectId);
  const target = { projectId, taskId, sourceId, sessionRef: 'acceptance-synthetic-session',
    assignmentId: assignment.assignment.id, planRevisionId: plan.revisionId, stageId: plan.stageIds[0] };
  const bound = h.expectSuccess(h.call(fixture.deps, 'run.bind', target));
  return { ...fixture, projectId, cycleId, taskId, roleId, assignment, plan, sourceId, target, bound };
}

/** Submit one synthetic record through the real authenticated HTTP ingress; credentials remain in memory. */
async function post(f, input) {
  const ingress = await startIngress(f.deps.database);
  try {
    const config = readSourceConfig(f.deps.collector);
    const response = await fetch(`http://127.0.0.1:${ingress.port}/v1/observation`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-c01-source-identity': config.sourceIdentity },
      body: JSON.stringify({ protocolVersion: 'C01/1', sourceId: f.sourceId, sessionRef: f.target.sessionRef,
        kind: 'tool_activity', eventSequence: 1, occurredAt: new Date().toISOString(),
        summary: '工具活动（类别 read）', bindingVersion: { runId: f.bound.run.id, bindingId: f.bound.bindings.at(-1).id }, ...input })
    });
    return { status: response.status, ...(await response.json()) };
  } finally { await ingress.close(); }
}

/** Verify that observations occurring after an assignment ends are not attributed as current valid work. */
async function endedAssignment() {
  const f = setup();
  try {
    h.expectSuccess(h.call(f.deps, 'assignment.end', { projectId: f.projectId,
      assignmentId: f.assignment.assignment.id, endedAt: '2020-01-01T00:00:00.000Z', reason: '验收：结束任职' }, { expectedRevision: 1 }));
    const received = await post(f, {});
    const row = f.deps.database.get('SELECT pending_review, binding_id FROM observation WHERE id = ?', [received.observationId]);
    results.push({ id: 'R01-ended-assignment', expected: 'reject or unassigned restricted record',
      actual: { status: received.status, pendingReview: received.pendingReview, boundToEndedAssignment: row?.binding_id === f.bound.bindings[0].id } });
  } finally { f.deps.database.close(); }
}

/** Verify stale revisions cannot overwrite the stage chosen by a newer page. */
function staleStage() {
  const f = setup();
  try {
    const second = h.call(f.deps, 'run.bind', { ...f.target, stageId: f.plan.stageIds[1] }, { expectedRevision: 1 });
    const stale = h.call(f.deps, 'run.bind', { ...f.target, stageId: f.plan.stageIds[2] }, { expectedRevision: 1 });
    results.push({ id: 'R02-stale-stage', expected: 'second switch rejected with CONFLICT_VERSION',
      actual: { firstRevision: f.bound.run.revision, secondOk: second.ok, secondRevision: second.revision,
        staleOk: stale.ok, staleRevision: stale.revision, finalStageIsStaleChoice: stale.ok && stale.data.bindings.at(-1).stageId === f.plan.stageIds[2] } });
  } finally { f.deps.database.close(); }
}

/** Verify reusing a source/session on another task does not mix the original task with the new plan. */
async function crossTask() {
  const f = setup();
  try {
    const taskId = h.prepareTask(f.deps, f.projectId, f.cycleId, '验收任务乙');
    const plan = h.preparePlan(f.deps, taskId);
    const assignment = h.prepareAssignment(f.deps, f.projectId, { taskId, roleId: f.roleId, displayName: '验收执行者乙' });
    const changed = h.call(f.deps, 'run.bind', { ...f.target, taskId, planRevisionId: plan.revisionId,
      stageId: plan.stageIds[0], assignmentId: assignment.assignment.id }, { expectedRevision: 1 });
    if (!changed.ok) { results.push({ id: 'R03-cross-task', actual: changed.error }); return; }
    f.bound = changed.data;
    const received = await post(f, {});
    const row = f.deps.database.get(`SELECT o.task_id AS observation_task, p.task_id AS plan_task
      FROM observation o JOIN run_binding b ON b.id=o.binding_id JOIN plan_revision p ON p.id=b.plan_revision_id
      WHERE o.id=?`, [received.observationId]);
    results.push({ id: 'R03-cross-task', expected: 'reject cross-task reuse or create consistent separate run',
      actual: { bindOk: changed.ok, observationAccepted: received.ok, pendingReview: received.pendingReview,
        observationTaskIsA: row?.observation_task === f.taskId, bindingPlanTaskIsB: row?.plan_task === taskId } });
  } finally { f.deps.database.close(); }
}

/** Verify source scope must come from a native directory grant, and an undiscovered session is not confirmed. */
function scopeAndConfirmation() {
  const f = setup();
  try {
    const outside = mkdtempSync(join(tmpdir(), 'c01-ungranted-'));
    const registered = h.call(f.deps, 'source.register', { projectId: f.projectId, toolName: '验收来源',
      toolVersion: 'synthetic', entryKind: 'desktop-plugin', allowedRoot: outside, discoverySeconds: 120 });
    const config = readSourceConfig(f.deps.collector);
    results.push({ id: 'R04-scope-confirmation', expected: 'ungranted root rejected; undiscovered session not in confirmed sessions',
      actual: { ungrantedRootAccepted: registered.ok, sessionCheck: f.bound.run.sessionCheck,
        undiscoveredSessionInConfirmedConfig: config.confirmedSessions.includes(f.target.sessionRef) } });
  } finally { f.deps.database.close(); }
}

/** Verify ingress rejects a known sensitive-pattern placeholder instead of returning it from the database. */
async function unsafeSummary() {
  const f = setup();
  try {
    const placeholder = 'SYNTHETIC_NOT_ALLOWED_SUMMARY';
    const received = await post(f, { summary: placeholder });
    const listed = h.expectSuccess(h.call(f.deps, 'observation.list', { projectId: f.projectId }));
    results.push({ id: 'R05-summary', expected: 'reject or remove prohibited content before storage/display',
      actual: { status: received.status,
        unchangedPlaceholderReturned: listed.items.some(/** Compare only the known harmless placeholder. */ item => item.summary === placeholder) } });
  } finally { f.deps.database.close(); }
}

/** Verify a valid fixed-term assignment can be explicitly ended before its scheduled expiry. */
function endFixedTerm() {
  const f = setup();
  try {
    const taskId = h.prepareTask(f.deps, f.projectId, f.cycleId, '定期任职任务');
    const view = h.expectSuccess(h.call(f.deps, 'assignment.save', { projectId: f.projectId, taskId, roleId: f.roleId,
      actor: { displayName: '定期执行者', tool: '测试', model: '测试', environment: '隔离' }, scope: '测试范围',
      grantedBasis: '验收样例', startsAt: '2020-01-01T00:00:00.000Z', endsAt: '2099-01-01T00:00:00.000Z', predecessorId: null }));
    const ended = h.call(f.deps, 'assignment.end', { projectId: f.projectId, assignmentId: view.assignment.id,
      endedAt: new Date().toISOString(), reason: '提前交接' }, { expectedRevision: 1 });
    results.push({ id: 'R06-fixed-term', expected: 'allow explicit early end with correct revision', actual: { ok: ended.ok, error: ended.error ?? null } });
  } finally { f.deps.database.close(); }
}

/** Verify switching stages preserves an already confirmed session instead of downgrading its provenance. */
function confirmedSwitch() {
  const f = setup();
  try {
    const source = h.expectSuccess(h.call(f.deps, 'source.register', { projectId: f.projectId, toolName: '验收来源',
      toolVersion: 'synthetic', entryKind: 'desktop-plugin', allowedRoot: f.workspace, discoverySeconds: 120 }));
    h.expectSuccess(h.call(f.deps, 'source.setEnabled', { projectId: f.projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1 }));
    const now = new Date();
    acceptCandidate(f.deps.database, { sourceId: source.id, sessionRef: 'confirmed-synthetic-session',
      normalizedCwd: f.workspace, createdAt: now.toISOString(), origin: 'created' }, now);
    const target = { ...f.target, sourceId: source.id, sessionRef: 'confirmed-synthetic-session' };
    const first = h.expectSuccess(h.call(f.deps, 'run.bind', target));
    const second = h.expectSuccess(h.call(f.deps, 'run.bind', { ...target, stageId: f.plan.stageIds[1] }, { expectedRevision: 1 }));
    results.push({ id: 'R07-confirmation-loss', expected: 'verified after both bindings',
      actual: { before: first.run.sessionCheck, after: second.run.sessionCheck } });
  } finally { f.deps.database.close(); }
}

await endedAssignment();
staleStage();
await crossTask();
scopeAndConfirmation();
await unsafeSummary();
endFixedTerm();
confirmedSwitch();
// Evaluate original defects against their original expected behavior, not test process exit.
for (const item of results) {
  const a = item.actual;
  const expected = {
    'R01-ended-assignment': a.status === 200 && a.pendingReview && !a.boundToEndedAssignment,
    'R02-stale-stage': a.secondOk && a.secondRevision === 2 && !a.staleOk && !a.finalStageIsStaleChoice,
    'R03-cross-task': a === 'SCOPE_DENIED',
    'R04-scope-confirmation': !a.ungrantedRootAccepted && !a.undiscoveredSessionInConfirmedConfig,
    'R05-summary': a.status === 400 && !a.unchangedPlaceholderReturned,
    'R06-fixed-term': a.ok,
    'R07-confirmation-loss': a.before === 'verified' && a.after === 'verified'
  };
  item.pass = expected[item.id] === true;
}
const report = { target: '9b5fbc8b5bbced743eac66b79af265d4970fe190', generatedAt: new Date().toISOString(),
  scope: 'synthetic isolated acceptance; no real host/model interaction', results };
writeFileSync(process.argv[3], JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
