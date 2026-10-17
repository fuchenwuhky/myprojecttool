import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const stage = path.resolve(process.argv[2]);
const output = path.resolve(process.argv[3]);
if (!stage.startsWith('D:\\myprojecttool-local\\C01\\acceptance\\20261017-h02l-review\\')) throw Error('ISOLATED_STAGE_REQUIRED');
delete process.env.PSModulePath;
const { prepareBackup } = await import(pathToFileURL(path.join(stage, 'scripts/verification/plugin/prepare-plugin-install.mjs')));
const { restoreBatch } = await import(pathToFileURL(path.join(stage, 'scripts/verification/plugin/restore-plugin-profile.mjs')));
const root = fs.mkdtempSync(path.join(stage, 'synthetic-positions-'));
const bundle = '@myprojecttool/c01-collector';
const files = ['package.json', 'cordis.patch.yml', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'];

/** Build a valid sequence at the root or under plugins; preserve exterior comments and neighboring entries exactly. */
function fixture(position, indent) {
  const profile = path.join(root, position);
  fs.mkdirSync(profile);
  const first = [indent + '- id: other-plugin', indent + '  config:', indent + '    theme: light'];
  const second = [indent + '- id: provider', indent + '  config:', indent + '    label: PLACEHOLDER_PROVIDER'];
  const project = [indent + '- id: myprojecttool-c01-collector', '', '# before name',
    indent + "  name: '@myprojecttool/c01-collector'", '# before config', '', indent + '  config:',
    '# before value', indent + '    sourceId: PLACEHOLDER_SOURCE'];
  const parts = position === 'first' ? [project, first, second]
    : position === 'middle' ? [first, project, second] : [first, second, project];
  const prefix = ['# document comment', ...(indent ? ['plugins:'] : [])];
  const lines = [...prefix], expected = [...prefix];
  for (const [index, part] of parts.entries()) {
    const before = ['', `# before entry ${index}`], after = [`# after entry ${index}`, ''];
    lines.push(...before, ...part, ...after);
    expected.push(...before, ...(part === project ? [] : part), ...after);
  }
  lines.push('# final comment', ''); expected.push('# final comment', '');
  const manifest = { dependencies: { [bundle]: 'file:./candidate.tgz', '@other/plugin': '1.0.0' },
    dsh: { profile: { bundles: [bundle, '@other/plugin'] }, provider: 'original' } };
  fs.writeFileSync(path.join(profile, 'package.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(profile, 'cordis.patch.yml'), lines.join('\n'));
  fs.writeFileSync(path.join(profile, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  fs.writeFileSync(path.join(profile, 'pnpm-workspace.yaml'), 'packages: []\n');
  return { profile, expected: expected.join('\n').replace('theme: light', 'theme: user-changed') };
}

/** Simulate edits after backup and retain every target byte to verify dry-run and unchanged lock files. */
function laterEdits(profile) {
  const manifest = JSON.parse(fs.readFileSync(path.join(profile, 'package.json'), 'utf8'));
  manifest.dsh.provider = 'user-changed'; manifest.dsh.profile.bundles.push('@user/later');
  fs.writeFileSync(path.join(profile, 'package.json'), JSON.stringify(manifest));
  const patch = path.join(profile, 'cordis.patch.yml');
  fs.writeFileSync(patch, fs.readFileSync(patch, 'utf8').replace('theme: light', 'theme: user-changed'));
  fs.appendFileSync(path.join(profile, 'pnpm-lock.yaml'), '# user change\n');
  return files.map(/** Capture all four targets, never real host configuration. */ name => fs.readFileSync(path.join(profile, name)));
}

/** Inspect JSON-only effects separately from exact YAML and lock-file checks. */
function jsonEffects(manifest) {
  return { projectGone: !manifest.dependencies[bundle] && !manifest.dsh.profile.bundles.includes(bundle),
    laterSettingsPreserved: manifest.dsh.provider === 'user-changed'
      && manifest.dsh.profile.bundles.includes('@user/later') && manifest.dependencies['@other/plugin'] === '1.0.0' };
}

/** Verify one position: dry-run writes nothing; real removal preserves exact neighbors and subsequent user edits. */
function check(position, indent) {
  const f = fixture(position, indent);
  const backup = prepareBackup(f.profile, path.join(root, 'backups'));
  const before = laterEdits(f.profile);
  const preview = restoreBatch(backup.directory, f.profile, { dryRun: true });
  const dryRunUnchanged = files.every(/** Compare each preview target byte for byte. */
    (name, index) => before[index].equals(fs.readFileSync(path.join(f.profile, name))));
  const report = restoreBatch(backup.directory, f.profile);
  const patch = fs.readFileSync(path.join(f.profile, 'cordis.patch.yml'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(f.profile, 'package.json'), 'utf8'));
  const effects = jsonEffects(manifest);
  const neighborsExact = patch === f.expected;
  const projectGone = !patch.includes('PLACEHOLDER_SOURCE') && !patch.includes('myprojecttool-c01-collector')
    && effects.projectGone;
  const laterSettingsPreserved = effects.laterSettingsPreserved;
  const locksUnchanged = before[2].equals(fs.readFileSync(path.join(f.profile, files[2])))
    && before[3].equals(fs.readFileSync(path.join(f.profile, files[3])));
  const expectedConflict = report.conflicts.length === 1 && report.conflicts[0].name === 'pnpm-lock.yaml';
  return { id: `B02-C-${position}`, pass: dryRunUnchanged && neighborsExact && projectGone && laterSettingsPreserved
    && locksUnchanged && expectedConflict, dryRunUnchanged, neighborsExact, projectGone, laterSettingsPreserved,
    locksUnchanged, expectedConflict, previewReportsChanges: preview.files.some(/** Expect a nonempty preview. */ item => item.changed) };
}

const checks = [check('first', '  '), check('middle', ''), check('last', '  ')];
fs.writeFileSync(output, JSON.stringify({ commit: '1548f018273e3e12e8d08474124125834c46e785', checks,
  scope: 'Synthetic valid YAML only; no external parser. Top-level comments before name/config/value, blanks and adjacent entries.' }, null, 2) + '\n');
process.stdout.write(JSON.stringify(checks, null, 2) + '\n');
if (checks.some(/** Fail the runner if any required behavior fails. */ item => !item.pass)) process.exitCode = 1;
