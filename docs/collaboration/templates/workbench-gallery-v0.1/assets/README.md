# 素材来源与许可

| 内容 | 来源与处理 | 使用范围 |
|---|---|---|
| 32 个 SVG | Lucide 固定提交；原字节与完整 LICENSE.txt | 同一套单色图标，未引入运行库 |
| Workbench Sans | Google Fonts 的 Noto Sans SC；制作 WOFF2 子集并改名 | 本包黑体文字 |
| Workbench Serif | Google Fonts 的 Noto Serif SC；制作 WOFF2 子集并改名 | 书页主题标题 |
| 11 个透明 PNG | 本次使用内置 ImageGen 生成；完整提示词见 image-prompts.json | 各页面专用题材，详见 page-art.json |
| baseline.jpg | 本项目 TPL-0002 v1.0 的 preview.jpg 原字节副本 | 追溯已确认布局参考 |

[upstream.json](upstream.json) 记录两个上游完整提交、下载 URL、来源与产物 SHA-256。字体许可为 SIL OFL 1.1，修改后的字体已换家族名，版权和许可保留。Lucide 许可包含 ISC 及其中继承的 Feather MIT 文字，保留完整原文。图片和截图的完整性见 ../evidence/manifest.json。

这些素材均随包保存在本地，渲染不请求 CDN。第三方原始 SVG 和生成字体不属于自有手写代码；手写脚本仍受目录和行数约束。没有下载第三方整套模板，没有复制浙里办或 ChatGPT 的品牌图形。

## 研究取舍

- [Fluent 字体](https://fluent2.microsoft.design/typography)、[布局](https://fluent2.microsoft.design/layout)：参考阅读层级、稳定导航和对齐，未照搬品牌颜色。
- [Carbon 空状态](https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states)、[代码库](https://github.com/carbon-design-system/carbon)：参考说明原因与下一步、区分内容状态，未引入 Carbon 组件。
- [Lucide](https://github.com/lucide-icons/lucide) 实际采用；[Fluent Icons](https://github.com/microsoft/fluentui-system-icons)、[Phosphor](https://github.com/phosphor-icons/core) 作为可选来源保留，不混用。
- [Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc)、[Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc)：实际采用字体上游，固定版本见索引。
- [shadcn/ui](https://github.com/shadcn-ui/ui)、[Radix](https://github.com/radix-ui/primitives)：仅作为组件组织和可访问交互的参考入口。本包用原生 HTML，不引入这些依赖。
- 本项目上一版模板提供视觉基线。共 11 个外部资料入口和 1 个内部基线入口；不能称为下载了 12 套模板。

本轮新增 8 张，使用内置 ImageGen 独立生成；旧 3 张保留。完整提示词在 image-prompts.json，页面分配、文件哈希、搭配确认状态在 [page-art.json](page-art.json)。页面专用不代表每页必须放图；小图标继续共用。
