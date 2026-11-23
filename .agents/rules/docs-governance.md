---
trigger: model_decision
description: 当需要新增、修改或归档 docs/ 下的正式文档（DEC/STA/ACC/RWK/GOV/IDX）时加载本规则。
---

# 文档治理按需规则

1. **禁止修改历史结论**：已签发的 `ACC`、`DEC` 与旧版 `GOV` 原路径不移动、不改写历史结论；只新增版本或在 `README.md` 标注归档状态。
2. **正文禁止写入 `AGENTS.md`**：任何阶段流水账、提交 SHA 记录只写入 `NOW-0001`、`decisions/` 或 `acceptance/`。
3. **禁止词自检**：写完正式文档前，自检是否出现「基本通过」「大体可以」「原则上没问题」「应该/大概」「正常」「后续再补」等模糊词；命中即改为实测数值或明确的「未通过/未验证」。
4. **断链检查**：改动 `docs/` 后必须运行链接检查命令，确认无新增断链：
   - `node D:/myprojecttool-worktrees/C01-BE/scripts/verification/check-doc-links.mjs docs/collaboration`
