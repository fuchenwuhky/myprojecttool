import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const commit = '5e91d06bdebbddd67e46fbac5ce99eb3fd536eb0';
export const stage = resolve(process.argv[2]);
export const output = resolve(process.argv[3]);
process.chdir(stage);
delete process.env.PSModulePath;
process.env.LOCALAPPDATA = join(stage, 'authority-appdata');
process.env.TEMP = join(stage, 'authority-temp');
process.env.TMP = process.env.TEMP;
fs.mkdirSync(process.env.LOCALAPPDATA, { recursive: true });
fs.mkdirSync(process.env.TEMP, { recursive: true });

/** Import only compiled modules from the independent fixed-source snapshot. */
async function moduleAt(name) {
  return import(pathToFileURL(join(stage, 'build/tests', name)).href);
}

export const h = await moduleAt('tests/service/harness.js');
export const { acceptCandidate } = await moduleAt('packages/service/observations/discovery.js');
export const { readSourceConfig } = await moduleAt('packages/service/observations/config.js');
export const { startIngress } = await moduleAt('packages/service/observations/ingress.js');

/** Create isolated real storage and a permitted source without discovering or confirming any session. */
export function setup(name) {
  const f = h.openHarness();
  const { projectId, cycleId } = h.prepareProject(f.deps, f.workspace);
  const taskId = h.prepareTask(f.deps, projectId, cycleId, name);
  const roleId = h.prepareRole(f.deps, projectId, 'synthetic-role');
  const assignment = h.prepareAssignment(f.deps, projectId, { taskId, roleId, displayName: 'synthetic-actor' });
  const plan = h.preparePlan(f.deps, taskId);
  const source = h.expectSuccess(h.call(f.deps, 'source.register', { projectId, toolName: 'synthetic-tool',
    toolVersion: 'test', entryKind: 'desktop-plugin', allowedRoot: f.workspace, discoverySeconds: 120 }));
  h.expectSuccess(h.call(f.deps, 'source.setEnabled', { projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1 }));
  const target = { projectId, taskId, sourceId: source.id, sessionRef: name,
    assignmentId: assignment.assignment.id, planRevisionId: plan.revisionId, stageId: plan.stageIds[0] };
  return { ...f, projectId, taskId, sourceId: source.id, target, plan };
}

/** Submit only synthetic minimal metadata through the discovery function. */
export function discover(f) {
  const now = new Date();
  acceptCandidate(f.deps.database, { sourceId: f.sourceId, sessionRef: f.target.sessionRef,
    normalizedCwd: f.workspace, createdAt: now.toISOString(), origin: 'created' }, now);
}

/** Post a minimal authenticated observation directly, without trusting plugin-side filtering. */
export async function observe(f, bound, sequence, occurredAt = new Date().toISOString()) {
  const ingress = await startIngress(f.deps.database);
  try {
    const config = readSourceConfig(f.deps.collector);
    const response = await fetch(`http://127.0.0.1:${ingress.port}/v1/observation`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-c01-source-identity': config.sourceIdentity },
      body: JSON.stringify({ protocolVersion: 'C01/1', sourceId: f.sourceId, sessionRef: f.target.sessionRef,
        kind: 'tool_activity', eventSequence: sequence, occurredAt,
        summary: '工具活动（类别 read）', bindingVersion: { runId: bound.run.id, bindingId: bound.bindings.at(-1).id } })
    });
    const body = await response.json();
    const row = f.deps.database.get('SELECT pending_review, task_id, binding_id FROM observation WHERE id = ?', [body.observationId ?? 'absent']);
    return { status: response.status, pendingReview: body.pendingReview ?? null,
      taskAttributed: row?.task_id === f.taskId, bindingAttributed: row?.binding_id === bound.bindings.at(-1).id };
  } finally { await ingress.close(); }
}
