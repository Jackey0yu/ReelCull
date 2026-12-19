# 更新日志 (Changelog)

本项目遵循 [语义化版本 (SemVer)](https://semver.org/lang/zh-CN/) 规范。

## [1.1.0] - 2026-12-19

### 新增 / What's New
- **中英双语界面（`中文 / English`） / Bilingual UI (English & Chinese)**：
  - 顶栏新增语言切换按钮，首次启动自动检测系统语言，手动切换后自动保存偏好至 `localStorage`。
  - 全量覆盖 `static/index.html`、`static/app.js` 与 `static/i18n.js` 中所有界面文案、工具提示、右键菜单、弹窗、Toast 提示、快捷键说明，以及默认标签与默认快捷目录/磁盘名称的英文显示映射。
  - **一键智能整理**支持根据当前界面语言生成对应中文或英文分类子目录（如 `5-Star`、`Landscape`、`Green - Selects` 等）。
  - Added full **English UI** with automatic OS/browser language detection, one-click `中文 / English` topbar switch (`localStorage` persisted), localized keyboard shortcuts guide, and English Smart Organize folder naming.
- **英文文档与可视化展示 / Documentation & Visuals**：
  - 新增完整英文版说明文档 [`README.en.md`](README.en.md)，中英文 README 顶部互链。
  - 新增 15 秒实操演示动图（`docs/demo.gif`）、4 张功能界面截图（网格 / 列表 / 画廊 / 双击放大画面）以及 `1280×640` GitHub 社交预览图（`docs/social-preview.png`）。

### 兼容性说明 / Data Compatibility
- 保持 `%LOCALAPPDATA%\ReelCull` 本地数据目录与 SQLite 数据库结构完全不变，老版本升级后已有评分、标签、快捷目录与缓存无缝保留。 / `%LOCALAPPDATA%\ReelCull` directory structure and SQLite schema remain 100% unchanged for seamless upgrades.

## [1.0.1] - 2026-12-19

### 变更
- **正式更名为 ReelCull**：同步更新软件标题、安装包名称（`ReelCull_Setup_*.exe`）、图标、数据目录（`%LOCALAPPDATA%\ReelCull`）及 GitHub 仓库地址（`https://github.com/Jackey0yu/ReelCull`）。
- **发布校验与安装说明**：GitHub Actions 发版工作流新增自动生成 `SHA256SUMS.txt` 校验文件；`README.md` 补充 Windows SmartScreen 安全提示与 SHA256 核对指引。

## [1.0.0] - 2026-12-19

### 新增
- **三视图工作区**：支持网格预览（悬停速览进度）、详情列表（含修改时间列与表头点击排序）、画廊胶片视图（大画面播放 + 底部横向缩略图）。
- **原生独立 Windows 窗口**：基于 `pywebview` (WebView2) 独立运行，内置 `ffmpeg.exe` 实现零配置跨机部署。
- **窗口与画面自由调节**：支持拖拽分隔条调整三栏宽度及播放器高度、一键尺寸预设、8 方向自由浮动播放窗口、`30%~300%` 画面缩放与适应/铺满/1:1 切换。
- **快捷目录管理**：支持在“快捷目录”直接浏览选择或输入添加自定义目录、左侧目录树右键收藏目录以及顶部一键置顶/取消。
- **高效审片与整理**：支持左右手 `WASD` + 方向键切片、大屏右下角已标信息实时展示、“无 / 无标”快捷清除与筛选、批量重命名、Windows 回收站安全删除、一键智能整理与撤销。
- **软件内帮助与版本检查**：内置“关于 / 帮助”弹窗（快捷键速查、版权与协议声明、GitHub Releases 在线检查更新）。
- **Windows 安装包与自动构建**：提供 Inno Setup 6 安装向导与 GitHub Actions 自动发版工作流。

### 优化
- 移除高开销全屏毛玻璃 GPU 合成、优化大目录 DOM 局部更新、后台 FFmpeg 并发限流（最多 2 路低优先级进程）与 `1 MB` `TCP_NODELAY` 分段视频流传输，大幅提升上百视频目录的播放流畅度。
