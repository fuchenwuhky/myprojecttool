import { PROTOCOL_VERSION, validateEnvelope } from "../../packages/contracts/common/protocol.js";

const validRequest = {
  protocolVersion: PROTOCOL_VERSION,
  requestId: "00000000-0000-4000-8000-000000000001",
  method: "system.getStatus",
  params: {}
};

/** 校验合法读取信封能通过，且验证本身不会改写原输入。 */
function acceptsValidEnvelope(): void {
  const input = Object.freeze({ ...validRequest });
  const result = validateEnvelope(input);
  if (!result.valid || result.request !== input) throw new Error("合法信封判定错误");
}

/** 校验未批准协议返回版本错误；错误结果不携带原始输入。 */
function rejectsOldVersion(): void {
  const result = validateEnvelope({ ...validRequest, protocolVersion: "C01/1" });
  if (result.valid || result.error !== "UNSUPPORTED_VERSION") throw new Error("协议检查错误");
  if (Object.keys(result).length !== 2) throw new Error("错误结果携带额外字段");
}

/** 校验错误编号、隐藏操作、伪造信封身份、非法参数及修订均被拒绝。 */
function rejectsMalformedEnvelopes(): void {
  const invalid = [
    null, [], { ...validRequest, requestId: "unknown" },
    { ...validRequest, method: "system.exec" }, { ...validRequest, role: "owner" },
    { ...validRequest, params: [] }, { ...validRequest, expectedRevision: -1 },
    { ...validRequest, expectedRevision: 1.5 }, { ...validRequest, expectedRevision: undefined }
  ];
  for (const input of invalid) {
    if (validateEnvelope(input).valid) throw new Error("非法信封被接受");
  }
}

export const cases = [
  { name: "合法信封通过并保留输入", run: acceptsValidEnvelope },
  { name: "旧协议明确拒绝且不回显原文", run: rejectsOldVersion },
  { name: "错误字段、伪造身份和错误修订被拒绝", run: rejectsMalformedEnvelopes }
];
