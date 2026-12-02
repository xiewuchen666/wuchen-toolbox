# 无尘百宝箱项目交接文档

## 2026-12-02 v0.1.5 双平台发布与应用内更新

- Windows x64 和 macOS 通用版通过 GitHub Actions 构建，在 GitHub Releases 自动发布。
- 「设置 → 检测更新」读取 Releases 的 `latest.json`，校验更新包签名并在应用内安装。旧版 v0.1.4 需先手动安装一次。
- 版本发布步骤和签名要求见 [README](README.md)。以下为 v0.1.4 和更早版本的交接记录。

## 2026-09-17 v0.1.4 窗口布局修复

- 桌面工作区按窗口高度布局；预览区弹性缩放，长队列在列表内部滚动。收紧顶部和设置区留白，隐藏重复的隐私说明及非交互质量刻度，保留格式、质量、尺寸、智能保底和主操作。
- 当前发布目录仅保留 v0.1.4 的安装包和免安装版，见第 9 节。
- `npm test` 12 项通过，正式桌面打包通过。直接启动免安装程序，在默认窗口检查空白和单张压缩完成状态，主操作完整可见，无页面滚动条；实际 WebP 压缩从 309 KB 到 219 KB。其他编码格式及最小窗口尺寸本轮未完成实测。

## 2026-09-17 v0.1.3 修复与打包

- v0.1.3 当时通过独立的 Cargo 构建目录完成打包，旧版安装包和临时构建目录已清理。

- 批量保存读取所选目录中的现有名称，按大小写不敏感规则追加序号；写入使用 `createNew`，即使并发出现同名文件也不会覆盖。增加 `fs:allow-read-dir` 权限，路径范围仍由用户选择的文件夹授权。
- 批量保存失败会继续处理剩余文件，并报告成功数和失败原因，不再误报取消。
- 压缩期间锁定参数、添加、删除和清空；批次结束或异常退出后解锁。
- Worker 致命错误后终止并清空实例，下次请求重新创建；同步发送失败清理待处理请求。
- `npm test` 当前为 12 项，通过；`npm run build` 和 `cargo check --offline` 通过。新增检查覆盖实际临时文件写入、大小写冲突及并发覆盖保护，以及模拟 Worker 故障和批次处理函数的锁定行为。
- 这些检查不替代真实 Tauri 窗口、系统文件对话框及图片编码验收。

更新时间：2026-11-30  
当前版本：v0.1.4  
当前状态：图片压缩工具可用，Windows 安装包和免安装版已经生成。

## 1. 项目目标

“无尘百宝箱”是一个本地优先的 Windows 常用工具集合。当前完成的第一个工具是“图片压缩神器”，支持图片压缩、尺寸调整、格式转换、批量处理和本地保存。

设计原则：

- 图片只在本机处理，不上传服务器。
- 默认开启“智能保底”，压缩结果不小于原图时保留原图，避免文件越压越大。
- 编码工作放在 Web Worker 中，避免压缩时阻塞界面。
- 桌面端使用原生文件对话框保存结果。

## 2. 技术栈

- React + TypeScript
- Vite
- Tauri 2
- Rust stable MSVC 工具链
- `@jsquash/jpeg`：MozJPEG WebAssembly 编码
- `@jsquash/png` + `@jsquash/oxipng`：PNG 编码和 OxiPNG 优化
- `@jsquash/avif`：libavif WebAssembly 编码
- 浏览器 Canvas：WebP 编码和图片缩放
- `@tauri-apps/plugin-dialog`：系统保存/文件夹选择窗口
- `@tauri-apps/plugin-fs`：桌面端文件写入

## 3. 关键目录和模块

| 路径 | 作用 |
| --- | --- |
| [`src/App.tsx`](src/App.tsx) | 主界面、任务队列、压缩流程、拖放及交互状态 |
| [`src/styles.css`](src/styles.css) | 全部界面样式、响应式布局、深色主题和字体规范 |
| [`src/wasm-codecs.ts`](src/wasm-codecs.ts) | MozJPEG、OxiPNG、libavif 编码器封装 |
| [`src/codec-worker.ts`](src/codec-worker.ts) | Web Worker 编码入口 |
| [`src/codec-client.ts`](src/codec-client.ts) | 页面与编码 Worker 之间的请求管理 |
| [`src/compression-policy.ts`](src/compression-policy.ts) | “智能保底”输出选择规则 |
| [`src/file-save.ts`](src/file-save.ts) | 浏览器下载与 Tauri 原生保存统一封装 |
| [`src/save-route.ts`](src/save-route.ts) | 浏览器/桌面保存后端选择 |
| [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json) | Tauri 窗口、CSP 和 NSIS 打包配置 |
| [`src-tauri/capabilities/default.json`](src-tauri/capabilities/default.json) | 对话框和文件写入权限 |
| [`src-tauri/src/lib.rs`](src-tauri/src/lib.rs) | Tauri 插件注册 |
| [`tests/`](tests) | 压缩策略、桌面集成和字体可读性回归测试 |
| [`release/`](release) | 对外测试的 Windows 安装包和免安装程序 |

## 4. 当前已实现功能

- 拖入图片或通过文件选择器添加图片。
- 最多批量处理 20 张 JPG、PNG、WebP 或 AVIF 图片。
- 输出格式：保持原格式、JPG、PNG、WebP、AVIF。
- 压缩质量调节，默认 86%。
- 最大边长：不缩放、1920px、1280px。
- 图片对比预览、处理队列、原始/压缩体积统计。
- 单张保存：Windows 系统“另存为”窗口。
- 批量保存：选择目标文件夹后逐张写入。
- 搜索、帮助、设置、深色主题、收藏和菜单交互。
- 文件拖放在 Tauri 中可用；配置中必须保持 `dragDropEnabled: false`，否则 Tauri 会拦截网页的原生 drop 事件。
- 未完成的“智能抠图”等工具明确处于禁用/即将上线状态。

## 5. 编码与压缩策略

- JPG：MozJPEG，渐进式编码并启用优化编码。
- PNG：先编码 PNG，再通过 OxiPNG 做无损优化；PNG 不使用质量滑杆。
- AVIF：libavif；高画质时使用更慢的速度配置。
- WebP：当前使用 WebView/Canvas 的原生 WebP 编码，不是独立 WASM 编码器。
- 缩放：Canvas 高质量平滑。
- JPEG 透明区域会先填充为白色。
- “智能保底”只在没有改变图片尺寸时保留原文件；如果用户主动缩小尺寸，则允许生成新文件。

## 6. 最近修复的问题

### v0.1.1

- 修复 Tauri 中图片无法拖入的问题。
- 修复桌面端使用浏览器 Blob 下载导致无法保存的问题。
- 接入 Tauri Dialog 和 File System 插件。
- 补充页面外围按钮的交互、弹窗和状态反馈。

### v0.1.2

- 修复大量小字显示不清晰的问题。
- 原样式中有 51 处字号低于 11px，最小为 7px；现已统一提升到至少 11px。
- 设置项、弹窗标题等重要文字提升到 12px。
- 增加高对比度辅助文字变量 `--text-muted` 和 `--text-subtle`。
- Windows 字体栈优先使用 Segoe UI、微软雅黑 UI 和微软雅黑。
- 在 1280×820 视口检查过，未发现文字截断或页面横向溢出。

## 7. 开发和构建

安装依赖：

```powershell
npm install
```

启动网页开发环境：

```powershell
npm run dev
```

启动 Tauri 开发环境：

```powershell
npm run desktop:dev
```

运行测试：

```powershell
npm test
```

构建网页资源：

```powershell
npm run build
```

构建 Windows NSIS 安装包：

```powershell
npm run desktop:build
```

Windows 构建机需要：

- Node.js 和 npm
- Rust stable `x86_64-pc-windows-msvc`
- Visual Studio C++ Build Tools
- Microsoft WebView2 Runtime

如果中国大陆网络下 Rust 官方源连接不稳定，可仅在当前终端临时设置镜像：

```powershell
$env:RUSTUP_DIST_SERVER = "https://rsproxy.cn"
$env:RUSTUP_UPDATE_ROOT = "https://rsproxy.cn/rustup"
```

## 8. 测试状态

v0.1.2 的 `npm test` 共 6 项，全部通过：

1. 智能保底开启时，输出体积不得大于原图。
2. 智能保底关闭时，允许格式转换结果变大。
3. Tauri 桌面版必须使用原生保存后端。
4. Tauri 窗口必须把文件拖放事件交给网页。
5. CSS 中不得出现小于 11px 的字号。
6. 必须定义统一的清晰辅助文字色。

v0.1.2 还完成了以下人工/集成验证：

- `npm run build` 成功。
- `npm run desktop:build` 成功。
- 1280×820 页面和帮助弹窗视觉检查通过。
- 免安装程序启动并持续运行 4 秒，冒烟测试通过。

## 9. 当前发布文件

- [`release/无尘百宝箱_0.1.4_x64-setup.exe`](release/无尘百宝箱_0.1.4_x64-setup.exe)
  - 大小约 5.1 MiB
  - SHA-256 为 `89B4B51E94B86312B0E0449FE6E336EEA07162006BDE584B4971FECF2A4A2385`
- [`release/无尘百宝箱_0.1.4_x64-portable.exe`](release/无尘百宝箱_0.1.4_x64-portable.exe)
  - 大小约 13.4 MiB
  - SHA-256 为 `17AB7B0B06BCD6930E768D14BE2F568E7A9CAA978D8F80B6CE08FF5E2DFD838A`

## 10. 已知限制

- Windows 可执行文件尚未进行代码签名，可能触发 SmartScreen“未知发布者”提示。
- 目前只有图片压缩工具真正上线，其他侧栏工具仍是占位入口。
- WebP 仍依赖 WebView Canvas 编码器，尚未切换到独立 WASM WebP 编码器。
- 当前没有完整的端到端自动化测试；拖放、系统保存窗口和图片实际编码主要依靠配置测试、构建验证及人工检查。
- 项目目录当前不是 Git 仓库，没有提交历史、分支或远程仓库可供追踪。

## 11. 建议的下一步

优先级建议：

1. 使用真实 JPG、PNG、WebP、AVIF 样本补充端到端压缩测试，包括透明图、超大图和异常文件。
2. 为 Windows 安装包配置可信代码签名和正式发布流程。
3. 把 WebP 也迁移到可控的 WASM 编码器，使四种输出格式的行为更一致。
4. 增加压缩预设、元数据保留/移除选项和输出命名规则。
5. 开发第二个工具时，将公共布局、任务队列、文件选择和本地保存能力拆成复用模块。
6. 初始化 Git 仓库，并在首次提交前检查是否需要忽略 `node_modules/`、`dist/`、`src-tauri/target/` 和发布产物。

## 12. 建议使用的技能

后续接手的开发代理可以按任务选用以下技能：

- `diagnosing-bugs`：出现拖放、保存、压缩结果或显示异常时，先建立可重复的失败检查再修复。
- `tdd`：新增压缩能力或修复回归时，先写覆盖真实调用路径的测试。
- `browser:control-in-app-browser`：检查本地网页交互、响应式布局、文字截断和弹窗状态。
- `computer-use:computer-use`：需要实际操作 Tauri Windows 窗口或系统文件对话框时使用。
- `codebase-design`：开发第二、第三个工具前，用于规划公共工具框架和模块边界。

## 13. 接手时的推荐检查顺序

```powershell
npm install
npm test
npm run build
npm run desktop:dev
```

确认现有功能无回归后，再从“建议的下一步”中选择一个明确范围继续开发。修改版本号时应同步更新：

- `package.json`
- `package-lock.json`
- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`
- `src/App.tsx` 中的界面版本文本
