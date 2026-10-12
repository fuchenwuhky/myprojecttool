import { app } from 'electron';
import { existsSync } from 'node:fs';
import { dirname, basename, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const events = new Set(['--squirrel-install', '--squirrel-updated', '--squirrel-uninstall', '--squirrel-obsolete']);

/** 处理本应用安装器的固定启动事件及自身快捷方式，不启动服务或修改其他软件。 */
export function handleInstallerEvents(): boolean {
  const event = process.argv.find(/** 只识别标准 Squirrel 参数，不执行任意输入。 */ (argument) => events.has(argument));
  if (!event) return false;
  if (event === '--squirrel-obsolete') {
    app.quit();
    return true;
  }
  const update = resolve(dirname(process.execPath), '..', 'Update.exe');
  if (!existsSync(update) || basename(dirname(update)) !== 'MyProjectToolC01Internal') {
    app.quit();
    return true;
  }
  const action = event === '--squirrel-uninstall' ? '--removeShortcut' : '--createShortcut';
  const child = spawn(update, [action, basename(process.execPath)], { windowsHide: true, stdio: 'ignore' });
  child.once('exit', /** 自身快捷方式处理结束后退出本次特殊启动。 */ () => app.quit());
  child.once('error', /** 失败只结束本次特殊启动，不继续打开重复窗口。 */ () => app.quit());
  return true;
}
