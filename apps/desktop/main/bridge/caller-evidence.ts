import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { pathToFileURL } from "node:url";
import type { CallerEvidence } from "./router.js";

/** 按真实窗口、主框架与包内 URL 生成来源证据；页面自报的身份字段不参与判定。 */
export function callerEvidenceFor(target: BrowserWindow | undefined, page: string,
  event: IpcMainInvokeEvent): CallerEvidence {
  const frame = event.senderFrame;
  if (!target || target.isDestroyed() || frame === null) {
    return { sameWebContents: false, mainFrame: false, packagedUrl: false };
  }
  return { sameWebContents: event.sender === target.webContents, mainFrame: frame === target.webContents.mainFrame,
    packagedUrl: frame.url === pathToFileURL(page).href };
}
