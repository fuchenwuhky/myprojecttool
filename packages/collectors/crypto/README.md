# 平台加密与密钥（Linux B 方案）

`aes-gcm.ts` 提供 AES-256-GCM 加解密：输出格式为固定标识 `C01A1` + 12 字节随机 IV + 16 字节认证标签 + 密文，统一以 base64 文本返回，便于替换 Windows 助手的数据形状。错误密钥、篡改与未知格式都返回稳定分类，不抛出异常。

`keyfile.ts` 负责 Linux 侧密钥：默认位置 `$XDG_CONFIG_HOME/myprojecttool-c01/secret.key`（未设置时为 `~/.config/...`），可用环境变量 `C01_SECRET_KEY_FILE` 覆盖（测试用）。首次创建目录 0700、文件 0600、内容为 32 字节随机密钥；已存在文件必须是普通文件、非链接、权限不向同组/其他用户开放，否则拒绝使用。

Windows 侧仍走 DPAPI 助手（`packages/collectors/windows/config-protection.ts` 按 `process.platform` 分派）；本目录模块不改变 Windows 行为，也不读取、打印或提交任何真实密钥。
