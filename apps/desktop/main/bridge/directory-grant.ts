import { dialog, type BrowserWindow } from "electron";
import { validateEnvelope } from "../../../../packages/contracts/common/protocol.js";
import type { DirectoryChoice } from "./router.js";

/** 只对目录选择操作弹出可信原生选择器；其他操作不弹窗，也不读取任何路径。 */
export async function chooseDirectory(parent: BrowserWindow | undefined, request: unknown, overridePath?: string): Promise<DirectoryChoice> {
  const validated = validateEnvelope(request);
  if (!validated.valid || validated.request.method !== "system.chooseProjectDirectory") {
    return { applicable: false, path: null };
  }
  if (overridePath !== undefined) return { applicable: true, path: overridePath };
  const properties: Array<"openDirectory" | "dontAddToRecent"> = ["openDirectory", "dontAddToRecent"];
  const options = { title: "选择要登记的本机项目目录", buttonLabel: "登记此目录", properties };
  const result = parent === undefined ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(parent, options);
  if (result.canceled) return { applicable: true, path: null };
  return { applicable: true, path: result.filePaths[0] ?? null };
}
