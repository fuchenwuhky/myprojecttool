export const ERROR_CODES = ["INVALID_INPUT", "LIMIT_EXCEEDED", "NOT_FOUND", "CONFLICT_VERSION", "CONFLICT_REQUEST",
  "PERMISSION_DENIED", "APPROVAL_REQUIRED", "SCOPE_DENIED", "SOURCE_UNAVAILABLE", "SOURCE_UNVERIFIED", "BINDING_REQUIRED",
  "STALE_BINDING", "SERVICE_UNAVAILABLE", "STORAGE_UNAVAILABLE", "UNSUPPORTED_VERSION", "ROOT_CONFLICT",
  "UNSUPPORTED_TYPE", "TOO_LARGE", "RESULT_UNKNOWN", "RESOURCE_LIMIT"] as const;

export type ErrorCode = typeof ERROR_CODES[number];

/** 一个稳定错误编号对应的直白原因、影响、可否重试与允许的下一步。 */
export interface ErrorFacts {
  readonly message: string;
  readonly impact: string;
  readonly retryable: boolean;
  readonly nextStep: string;
}

/** 页面据这些事实显示失败，不用技术词掩盖问题，也不显示假成功。 */
export const ERROR_FACTS: Readonly<Record<ErrorCode, ErrorFacts>> = {
  INVALID_INPUT: { message: "请求缺少必要字段、字段类型不对或携带未批准内容。", impact: "本次操作没有执行，已有数据未改变。", retryable: true, nextStep: "按接口说明修正字段后用同一请求编号重试。" },
  LIMIT_EXCEEDED: { message: "某个字段超过允许的规模。", impact: "本次操作没有执行，已有数据未改变。", retryable: true, nextStep: "缩小该字段后重新提交，不要期望系统截断保存。" },
  NOT_FOUND: { message: "没有找到该记录，或该请求编号没有已确认结果。", impact: "未找到只说明没有可核对的记录，不能据此认定操作从未执行。", retryable: false, nextStep: "先核对当前对象与修订，再用原请求编号查询；不要自动换新编号重做。" },
  CONFLICT_VERSION: { message: "记录已被改动，你看到的修订不是当前修订。", impact: "本次写入被拒绝，新结果没有被覆盖。", retryable: true, nextStep: "重新读取当前修订，核对差异后重新提交。" },
  CONFLICT_REQUEST: { message: "同一请求编号被用于不同内容。", impact: "本次请求被拒绝，已有结果未被改写。", retryable: false, nextStep: "为新内容使用新的请求编号。" },
  PERMISSION_DENIED: { message: "当前调用入口不允许该操作。", impact: "本次操作没有执行。", retryable: false, nextStep: "从随安装包交付的可信窗口重新发起。" },
  APPROVAL_REQUIRED: { message: "该文档的当前版本已批准，不能原地修改或恢复。", impact: "本次写入没有执行，已批准内容与备份保持不变。", retryable: true, nextStep: "另存为新稿再修改；新稿为草稿，不继承批准。" },
  SCOPE_DENIED: { message: "对象不属于当前项目、任务或已授权目录范围。", impact: "本次操作没有执行，其他任务的数据未被改动。", retryable: false, nextStep: "核对项目、任务与目录授权后再提交。" },
  SOURCE_UNAVAILABLE: { message: "该来源当前不可用或已停用。", impact: "本次操作没有执行，历史记录仍保留。", retryable: true, nextStep: "核对来源状态后重试；停用不会删除历史。" },
  SOURCE_UNVERIFIED: { message: "该来源尚未验证，不能当作已接通。", impact: "本次操作没有执行，来源登记保持未验证。", retryable: false, nextStep: "先按已批准流程完成会话核对，再建立绑定。" },
  BINDING_REQUIRED: { message: "缺少唯一的运行、任职、计划版本或阶段绑定。", impact: "事实没有被归入任何阶段，未改动其他任务。", retryable: true, nextStep: "补齐绑定所需对象后重新提交；不要把事件硬分配到当前所选阶段。" },
  STALE_BINDING: { message: "任职、运行或计划绑定已过期或已结束。", impact: "本次操作没有执行，旧历史保持不变。", retryable: false, nextStep: "为当前有效范围建立新的绑定。" },
  ROOT_CONFLICT: { message: "该目录已被另一套 Codex 采集登记，同一个目录不能同时跑两套。", impact: "本次登记没有执行，既有登记与游标保持不变。", retryable: true, nextStep: "换一个未登记给另一套 Codex 的目录，或先移除旧登记再登记。" },
  SERVICE_UNAVAILABLE: { message: "本机业务进程当前不可用。", impact: "没有取得任何已确认结果。", retryable: true, nextStep: "先查询原请求编号的结果，再决定是否重试。" },
  STORAGE_UNAVAILABLE: { message: "保存不可用或写入未完成。", impact: "没有回复成功，已确认记录可能保持不变。", retryable: true, nextStep: "保留现场，用原请求编号查询结果后再重试；数据目录与数据库文件保持原样，需要时用最近的一致快照恢复，不要删除或重建。" },
  UNSUPPORTED_VERSION: { message: "调用方与后端的协议版本不一致。", impact: "本次操作没有执行。", retryable: false, nextStep: "使用与后端同一版本的界面重新发起。" },
  UNSUPPORTED_TYPE: { message: "该文件类型不在允许读写范围内。", impact: "本次操作没有执行，原文件未改变。", retryable: false, nextStep: "只对受支持的文本类型发起编辑或预览。" },
  TOO_LARGE: { message: "内容或文件超过允许的规模。", impact: "本次操作没有执行，原文件未改变。", retryable: true, nextStep: "缩小内容后重新提交，不要期望系统截断保存。" },
  RESULT_UNKNOWN: { message: "写入结果尚未取得可核对终态。", impact: "磁盘可能已改变，也可能没有；不能当作成功，也不能直接重做。", retryable: true, nextStep: "保持现场，用同一请求编号查询结果或按操作记录核对磁盘后再决定。" },
  RESOURCE_LIMIT: { message: "待办问题或预留容量已达本版上限。", impact: "新的问题没有登记，已收到的答复和已进入终态的记录没有被挤掉。", retryable: true, nextStep: "先答复、撤回或结束已有待办释放容量，再持原请求编号重试；不要改号换内容。" }
};

/** 判断一个值是否为已登记的稳定错误编号；未知编号一律视为不可用。 */
export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value);
}
