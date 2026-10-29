import { contextBridge, ipcRenderer } from "electron";
import type { OperationResult } from "../../../packages/contracts/common/result.js";
import { failure } from "../../../packages/contracts/common/result.js";
import { ANSWER_SURFACE_CHANNEL, type AnswerSurfaceBridge,
  type AnswerSurfaceRequest } from "../../../packages/contracts/question/answer-surface.js";

/** 固定通道名；答复窗口只能发到这里，其他通道与动作都由主进程拒绝。 */
const channel = ANSWER_SURFACE_CHANNEL;

/** 只发送一次受限请求：异常返回稳定失败，不把异常交给页面。 */
async function send<T>(request: AnswerSurfaceRequest): Promise<OperationResult<T>> {
  try {
    return await ipcRenderer.invoke(channel, request) as OperationResult<T>;
  } catch {
    return failure("", "SERVICE_UNAVAILABLE");
  }
}

const bridge: AnswerSurfaceBridge = {
  getContext: /** 读取主进程写入的项目与初始问题。 */ () => send({ kind: "context" }),
  listQuestions: /** 读取当前项目的待答复分页。 */ (params) =>
    send({ kind: "list", params: { cursor: params.cursor, limit: params.limit } }),
  readQuestion: /** 读取单条问题、答复与回传。 */ (params) =>
    send({ kind: "read", params: { questionId: params.questionId } }),
  submitAnswer: /** 提交答复；修订与对象版本按已读取的值原样报出。 */ (params) =>
    send({ kind: "answer", params: {
      questionId: params.questionId, revision: params.revision, objectVersion: params.objectVersion,
      content: params.content, scope: params.scope, action: params.action, deadline: params.deadline,
      basis: params.basis } })
};

contextBridge.exposeInMainWorld("myprojecttoolAnswer", Object.freeze(bridge));
