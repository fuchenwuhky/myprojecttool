import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const marker = 'MYPROJECTTOOL-C01-S02-ISOLATED-DATA';

/** 核验主进程指定的本应用专用子目录；拒绝链接和未知原件，不覆盖用户资料。 */
export function prepareDataDirectory(directory: string): string {
  const target = resolve(directory);
  const parent = dirname(target);
  if (!existsSync(parent) || lstatSync(parent).isSymbolicLink()) throw new Error('DATA_PARENT_UNSAFE');
  if (realpathSync(parent).toLowerCase() !== resolve(parent).toLowerCase()) throw new Error('DATA_PARENT_REDIRECTED');
  const identity = join(target, 'OWNER.txt');
  if (existsSync(target)) {
    if (lstatSync(target).isSymbolicLink()) throw new Error('DATA_DIRECTORY_LINKED');
    assertMarker(identity);
  } else {
    mkdirSync(target);
    writeFileSync(identity, marker, { encoding: 'utf8', flag: 'wx' });
  }
  const database = join(target, 'C01 内部验证.sqlite');
  if (existsSync(database) && lstatSync(database).isSymbolicLink()) throw new Error('DATA_FILE_LINKED');
  return database;
}

/** 在读取已存在标记前核对链接与精确大小；未知标记不读取全量内容，不覆盖原件。 */
function assertMarker(identity: string): void {
  if (!existsSync(identity)) throw new Error('DATA_OWNERSHIP_UNKNOWN');
  const attributes = lstatSync(identity);
  if (!attributes.isFile() || attributes.isSymbolicLink()) throw new Error('DATA_MARKER_UNSAFE');
  if (attributes.size !== Buffer.byteLength(marker)) throw new Error('DATA_OWNERSHIP_UNKNOWN');
  if (readFileSync(identity, 'utf8') !== marker) throw new Error('DATA_OWNERSHIP_UNKNOWN');
}
