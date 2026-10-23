# Qoder 适配器

\ead.ts\ 解析 \~/.qoder/logs/sessions/**/segments/*.jsonl\：每行取 \	s/type/data.phase\ 归一化成事件，按字节偏移增量读取，坏行计入 errors 后跳过。
