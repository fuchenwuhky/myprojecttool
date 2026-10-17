import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const stage = path.resolve(process.argv[2]);
const output = path.resolve(process.argv[3]);
if (!stage.startsWith('D:\\myprojecttool-local\\C01\\acceptance\\20261017-h02k-review\\')) throw Error('ISOLATED_STAGE_REQUIRED');
delete process.env.PSModulePath;
const { prepareBackup } = await import(pathToFileURL(path.join(stage, 'scripts/verification/plugin/prepare-plugin-install.mjs')));
const { restoreBatch } = await import(pathToFileURL(path.join(stage, 'scripts/verification/plugin/restore-plugin-profile.mjs')));
const root = fs.mkdtempSync(path.join(stage, 'synthetic-boundaries-'));
const bundle = '@myprojecttool/c01-collector';

/** Write a valid synthetic YAML sequence; comments may have the same indentation as the containing entry. */
function fixture(name, inserted) {
  const profile = path.join(root, name);
  fs.mkdirSync(profile);
  const text = ['- id: other-plugin', '  config:', '    theme: light', '- id: myprojecttool-c01-collector',
    "  name: '@myprojecttool/c01-collector'", ...inserted, '  config:', '    sourceId: PLACEHOLDER_SOURCE',
    '- id: provider', '  config:', '    label: PLACEHOLDER_PROVIDER', ''].join('\n');
  fs.writeFileSync(path.join(profile, 'package.json'), JSON.stringify({ dependencies: { [bundle]: 'file:./candidate.tgz' },
    dsh: { profile: { bundles: [bundle, '@other/plugin'] } } }));
  fs.writeFileSync(path.join(profile, 'cordis.patch.yml'), text);
  const expected = ['- id: other-plugin', '  config:', '    theme: light', '- id: provider',
    '  config:', '    label: PLACEHOLDER_PROVIDER'].join('\n');
  return { profile, text, expected };
}

/** Validate recovery semantics, accepting safe rejection before all target writes as an alternative. */
function boundary(name, inserted) {
  const f = fixture(name, inserted);
  const backup = prepareBackup(f.profile, path.join(root, 'backups'));
  const beforeJson = fs.readFileSync(path.join(f.profile, 'package.json'));
  let error = null, report = null;
  try { report = restoreBatch(backup.directory, f.profile); } catch (caught) { error = caught.message; }
  const after = fs.readFileSync(path.join(f.profile, 'cordis.patch.yml'), 'utf8');
  const meaningful = after.split(/\r?\n/).filter(/** Ignore only empty/comment lines when checking surviving content. */
    line => line.trim() !== '' && !line.trimStart().startsWith('#')).join('\n');
  const preserved = meaningful === f.expected;
  const unchanged = after === f.text && fs.readFileSync(path.join(f.profile, 'package.json')).equals(beforeJson);
  return { id: name, pass: error === null ? preserved : unchanged, error,
    exactOtherEntriesPreserved: preserved, projectConfigRemains: after.includes('PLACEHOLDER_SOURCE'),
    safeRejection: error !== null && unchanged, conflicts: report?.conflicts.length ?? null };
}

const checks = [boundary('B02-indented-comment-positive', ['  # project configuration follows']),
  boundary('B02-same-level-comment', ['# project configuration follows'])];
const result = { commit: '0699a0bf2d6d83c6e6e66f443b07bf8f2bfb7ca4', checks,
  scope: 'Synthetic valid three-entry YAML sequences; compare exact non-comment surviving lines. No external YAML parser, real profile or host operations.' };
fs.writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
process.stdout.write(JSON.stringify(result, null, 2) + '\n');
