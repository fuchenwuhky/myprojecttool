# 本地字体

workbench-sans.woff2 与 workbench-serif.woff2 是 Noto 字体的改名子集。保留两份 OFL.txt。上游版本、哈希和来源在 ../upstream.json，生成脚本为 ../../tools/prepare-assets.py。

子集只覆盖制作时页面中的字符；没有字形时由系统字体回退。新增项目文案后可重新生成，或取消 @font-face 改用系统字体。迁移时不得把本包子集误当完整中文字体，也不应删除版权与许可记录。
