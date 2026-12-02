# 无尘百宝箱

支持在本机压缩、缩放和转换 JPG、PNG、WebP、AVIF 图片。

## 安装与更新

在 [GitHub Releases](https://github.com/xiewuchen666/wuchen-toolbox/releases/latest) 下载 Windows x64 MSI 安装包，或适用于 macOS 13 及以上的通用 DMG。Mac 用户需要把应用拖到「应用程序」目录再打开。

Windows 从旧版 `.exe` 安装包迁移时，请先保存需要的图片压缩结果，再从「设置 → 应用 → 已安装的应用」卸载旧版，然后安装 v0.1.6 或更新版本的 `.msi`。迁移只需一次。之后可在「设置 → 检测更新」中安装新版本。

Mac 从 v0.1.4 升级时请手动安装最新版。v0.1.5 及以上支持应用内更新。

## 发布新版本

1. 修改 `package.json`、`src-tauri/Cargo.toml` 和 `src-tauri/tauri.conf.json` 中的版本号。前端可用 `npm version <版本> --no-git-tag-version` 同步 npm 锁文件，Rust 版本修改后运行 `cargo update --workspace --manifest-path src-tauri/Cargo.toml` 同步 Cargo 锁文件。
2. 提交并推送版本变更。创建并推送对应的标签，例如 `git tag v0.1.7 && git push origin v0.1.7`。
3. GitHub Actions 构建 Windows x64 MSI 和 Mac 通用 DMG，同时生成签名的应用内更新包。两边都成功后，工作流会在 GitHub Releases 发布这些文件和客户端读取的 `latest.json`。

工作流使用仓库的加密 Secret `TAURI_SIGNING_PRIVATE_KEY` 签名更新包。应用内置对应公钥，后续版本需使用同一私钥。更新包签名用于应用内校验。Mac 安装包使用临时签名，未经过 Apple 公证。
