/**
 * @file answer-surface.ts
 * @description 主进程答复窗口的受限调用合同：窗口只能请求上下文、待答复列表、单条详情与提交答复；
 *  项目由主进程在打开窗口时确定，页面自报的项目、入口或能力不参与判定。
 */
import type { OperationResult } from "../common/result.js";

/** 答复窗口与主进程之间使用的唯一 IPC 通道名。 */
export const ANSWER_SURFACE_CHANNEL = "myprojecttool:answer";

/** 诊断窗口请求打开答复窗口的通道名；只做导航，不携带身份或能力。 */
export const ANSWER_OPEN_CHANNEL = "c02:open-answer";

/** 答复完成后主进程通知诊断窗口刷新所用的通道名；只带问题编号，不带正文。 */
export const ANSWER_SAVED_CHANNEL = "c02:answer-saved";

/** 答复四段正文的输入上限；正文按 UTF-8 字节计，其余两段按字符计。 */
export interface AnswerSurfaceLimits {
  readonly contentBytes: number;
  readonly scope: number;
  readonly action: number;
  readonly basis: number;
}

/** 当前生效的输入上限；与服务端 question.answer 的校验同源，页面只用于提前提示。 */
export const ANSWER_LIMITS: AnswerSurfaceLimits = { contentBytes: 16384, scope: 300, action: 100, basis: 2000 };

/** 答复窗口的只读上下文：项目、初始问题与输入上限都由主进程在打开时写入。 */
export interface AnswerSurfaceContext {
  readonly projectId: string;
  readonly projectName: string | null;
  readonly questionId: string | null;
  readonly limits: AnswerSurfaceLimits;
}

/** 答复窗口可以发起的四种动作；参数由主进程按动作白名单重新取用。 */
export type AnswerSurfaceKind = "context" | "list" | "read" | "answer";

/** 一条来自答复窗口的请求；params 只在该动作允许的字段内被读取。 */
export interface AnswerSurfaceRequest {
  readonly kind: AnswerSurfaceKind;
  readonly params?: Readonly<Record<string, unknown>>;
}

/** 打开答复窗口的结果：只报告是否真的打开了，并给出可读原因。 */
export interface AnswerSurfaceOpened {
  readonly opened: boolean;
  readonly reason: string;
}

/** 答复提交输入：正文、范围、动作与依据必填，期限可选。 */
export interface AnswerSubmitInput {
  readonly questionId: string;
  readonly revision: number;
  readonly objectVersion: string;
  readonly content: string;
  readonly scope: string;
  readonly action: string;
  readonly deadline?: string | null;
  readonly basis: string;
}

/** 答复窗口的桥接口；每个方法都返回稳定结果，页面不自行推断成功。 */
export interface AnswerSurfaceBridge {
  /** 读取主进程写入的项目与初始问题。 */
  readonly getContext: () => Promise<OperationResult<AnswerSurfaceContext>>;
  /** 读取当前项目的待答复问题分页。 */
  readonly listQuestions: (params: { readonly cursor?: string; readonly limit?: number }) => Promise<OperationResult<unknown>>;
  /** 读取单条问题、答复与回传。 */
  readonly readQuestion: (params: { readonly questionId: string }) => Promise<OperationResult<unknown>>;
  /** 提交答复；修订与对象版本按已读取的值原样报出。 */
  readonly submitAnswer: (params: AnswerSubmitInput) => Promise<OperationResult<unknown>>;
}
