# Codex 适配器

\ead.ts\ 解析 \~/.codex/sessions/**/rollout-*.jsonl\（字段 \	imestamp/ordinal/type/payload.type\）；\ingest.ts\ 按 \ordinal\ 去重写入 observation，\session_meta\ 记为会话开始，其余为工具活动。
