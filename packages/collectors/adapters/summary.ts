/**
 * @file summary.ts
 * @description 观察摘要最小化：只保留类型与短标签，去掉控制字符、折叠空白并截到 500 字。
 *  适配器不得把日志正文、命令参数或工具输出传给这里。
 */
import { OBSERVATION_SUMMARY_MAX } from "../../contracts/observation/observation.js";

/** 把自由文本压成单行摘要；换行、制表与控制字符一律折叠成空格。 */
export function safeSummary(value: string): string {
  const flat = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > OBSERVATION_SUMMARY_MAX ? flat.slice(0, OBSERVATION_SUMMARY_MAX) : flat;
}

/** 用类型名与可选阶段拼摘要；两者都来自结构字段，不取正文。 */
export function summaryOf(type: string, detail: string | null = null): string {
  return safeSummary(detail === null || detail.length === 0 ? type : `${type} · ${detail}`);
}

/** 取短标签用于扫描账本；只保留名称类字段，最多 120 字。 */
export function safeLabel(value: string): string {
  const flat = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > 120 ? flat.slice(0, 120) : flat;
}
