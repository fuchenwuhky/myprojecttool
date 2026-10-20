import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

const marker = 'MYPROJECTTOOL-C01-S02-ISOLATED-DATA';
const databaseFileName = 'C01 内部验证.sqlite';

/** 本应用数据目录内的数据库文件路径；备份与恢复按同一路径定位，调用方不重复文件名。 */
export function dataFilePath(directory: string): string {
  return join(resolve(directory), databaseFileName);
}

/** 核验主进程指定的本应用专用子目录；拒绝链接和未知原件，不覆盖用户资料。 */
export function prepareDataDirectory(directory: string): string {
  if (!isAbsolute(directory)) throw new Error('DATA_DIRECTORY_NOT_ABSOLUTE');
  const target = resolve(directory);
  const parent = dirname(target);
  // Linux 首次运行可能还没有 ~/.config；父目录缺失时只创建缺失部分，随后仍校验链接与真实路径。
  if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
  if (lstatSync(parent).isSymbolicLink()) throw new Error('DATA_PARENT_UNSAFE');
  if (realpathSync(parent).toLowerCase() !== resolve(parent).toLowerCase()) throw new Error('DATA_PARENT_REDIRECTED');
  const identity = join(target, 'OWNER.txt');
  if (existsSync(target)) {
    if (lstatSync(target).isSymbolicLink()) throw new Error('DATA_DIRECTORY_LINKED');
    assertMarker(identity);
  } else {
    mkdirSync(target);
    writeFileSync(identity, marker, { encoding: 'utf8', flag: 'wx' });
  }
  const database = dataFilePath(target);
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
