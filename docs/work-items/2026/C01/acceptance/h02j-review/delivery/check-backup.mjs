import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const stage = resolve(process.argv[2]);
const output = resolve(process.argv[3]);
const { prepareBackup } = await import(pathToFileURL(join(stage, 'scripts/verification/plugin/prepare-plugin-install.mjs')));
const { restoreBatch } = await import(pathToFileURL(join(stage, 'scripts/verification/plugin/restore-plugin-profile.mjs')));
const root = fs.mkdtempSync(join(stage, 'synthetic-backup-'));
const bundle = '@myprojecttool/c01-collector';
const marker = 'PLACEHOLDER_BACKUP_SECRET_NOT_REAL';

/** Create only synthetic profile files, optionally with a valid blank line within the project YAML row. */
function fixture(name, blankLine = false) {
  const profile = join(root, name);
  fs.mkdirSync(profile);
  fs.writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { [bundle]: 'file:./synthetic.tgz',
    '@other/plugin': '1.0.0' }, dsh: { profile: { bundles: ['@other/plugin', bundle] }, provider: 'user-changed' } }));
  fs.writeFileSync(join(profile, 'cordis.patch.yml'), ['- id: other-plugin', '  config:', '    theme: light',
    '- id: myprojecttool-c01-collector', "  name: '@myprojecttool/c01-collector'", ...(blankLine ? [''] : []),
    '  config:', '    sourceId: PLACEHOLDER_SOURCE', '- id: provider', '  config:', `    apiKey: ${marker}`, ''].join('\n'));
  fs.writeFileSync(join(profile, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n');
  fs.writeFileSync(join(profile, 'pnpm-workspace.yaml'), 'packages: []\n');
  return profile;
}

/** Exercise preparation and removal solely on synthetic files and retain only flags, counts and error identifiers. */
function checks() {
  const profile = fixture('blank-row', true);
  const backup = prepareBackup(profile, join(root, 'recovery'));
  const copied = fs.readFileSync(join(backup.directory, 'cordis.patch.yml'), 'utf8');
  const report = restoreBatch(backup.directory, profile);
  const after = fs.readFileSync(join(profile, 'cordis.patch.yml'), 'utf8');
  const plain = copied.includes(marker);
  const leftovers = after.includes('sourceId: PLACEHOLDER_SOURCE');
  const other = JSON.parse(fs.readFileSync(join(profile, 'package.json'), 'utf8'));
  const second = fixture('integrity');
  const batch = prepareBackup(second, join(root, 'recovery'));
  fs.appendFileSync(join(batch.directory, 'package.json'), '\nSYNTHETIC_BACKUP_TAMPER\n');
  const before = fs.readFileSync(join(second, 'package.json'));
  let rejected = false;
  try { restoreBatch(batch.directory, second); } catch { rejected = true; }
  const unchanged = before.equals(fs.readFileSync(join(second, 'package.json')));
  return [
    { id: 'B01-protected-backup', pass: !plain, syntheticMarkerCopiedPlaintext: plain },
    { id: 'B02-project-yaml-row-completely-removed', pass: !leftovers,
      idRemoved: !after.includes('id: myprojecttool-c01-collector'), configurationLeftBehind: leftovers,
      reportedConflicts: report.conflicts.length },
    { id: 'other-user-values-preserved', pass: other.dsh.provider === 'user-changed'
      && other.dsh.profile.bundles.includes('@other/plugin') && after.includes(marker) },
    { id: 'B03-backup-integrity-before-writes', pass: rejected && unchanged,
      corruptedBackupRejected: rejected, targetUnchanged: unchanged }
  ];
}

const report = { commit: 'f380d178e8c8985532bfe26d960f1e81e38fa806', recordedAt: new Date().toISOString(), checks: checks(),
  scope: 'Synthetic files only; placeholder is not a credential. No real profile, backups, host or plugin operations.' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
