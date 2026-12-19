[English](README.en.md)

# ReelCull 视频素材管理器

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0078D6.svg)](https://github.com/Jackey0yu/ReelCull/releases)
[![Version](https://img.shields.io/badge/Version-v1.1.0-10b981.svg)](CHANGELOG.md)
[![Language](https://img.shields.io/badge/UI-%E4%B8%AD%E6%96%87%20%2F%20English-6366f1.svg)](README.en.md)

Free Windows footage culling app: hover to preview, WASD + 1-5 to rate and organize clips. 免费开源视频素材审片工具。

原生独立桌面窗口运行（基于 Windows WebView2），内置 Python 与 FFmpeg，无需任何环境配置，双击安装即用。

![ReelCull 15 秒实操演示：悬停预播 → 左右拖动快览 → WASD 切片 → 5 星/收藏 → 一键智能整理](docs/demo.gif)

### 界面预览

| 网格视图（悬停预播 + 右侧可调播放器） | 列表视图（表头一键按时间 / 文件名 / 评分排序） |
| :---: | :---: |
| ![网格视图](docs/screenshot-grid.png) | ![列表视图](docs/screenshot-list.png) |
| **画廊视图（大画面播放 + 底部胶片缩略图）** | **双击放大画面视图（右下角实时显示已标信息）** |
| ![画廊视图](docs/screenshot-gallery.png) | ![双击放大画面视图](docs/enlarge.png) |

---

## 核心特性

- **中英双语界面（`中文 / English`）**：首次启动自动跟随系统语言，支持顶栏一键切换中英文并自动记住偏好（`localStorage`）；智能整理生成的分类子目录也会随界面语言自动适配。
- **Windows 完整目录层级 & 快捷目录**：逐级浏览本机所有磁盘与文件夹，支持手动输入路径、一键**添加任意文件夹到快捷目录**（支持系统文件夹选择框、目录树右键、顶部置顶按钮）、以及递归查看子文件夹素材。
- **三大视图自由切换**：
  - **网格视图**：缩略图大小自由调节，鼠标悬停视频静音预播并左右拖动实时快览进度。
  - **列表视图**：展示预览图、文件名、修改时间、分辨率规格、时长、文件大小、评分与标签，**点击表头即可按文件名、修改时间、创建时间、时长、大小、评分升降序排列**。
  - **画廊视图**：仿 macOS Finder 胶片模式，大画面居中播放 + 底部横向胶片缩略图 + 右侧属性与标记栏联动。
- **独立可调窗口与大屏速览**：
  - 支持右侧播放区拖拽宽高、`小 / 中 / 大 / 超大` 一键预设、画面缩放（`50% ~ 250%`）与适应/铺满切换。
  - 双击素材即可进入全屏铺满或可拖拽移动、8 方向拉边缩放的自由浮动播放窗口，右下角实时悬浮显示已标星级、收藏、颜色、标签与备注。
- **极速打标、筛选与归类**：
  - 5 星评分、收藏、6 色标记、自定义多标签与备注，支持“无 / 无标”一键清空与“无标 / 完全无标记”专项筛选；移动/改名后标记自动跟随。
  - 拖拽卡片到左侧文件夹即可快速移动，支持批量重命名、Windows 回收站安全删除、按日期/画幅/星级/颜色/标签/类型**一键智能整理**，并支持**一键撤销**。
- **左右手快捷操作**：完整支持右手方向键与左手 `WASD` 等效切换，配合 `Space`、`1-5`、`F`、`M`、`Del` 极速审片。

---

## 下载与安装（Windows）

1. 前往 [GitHub Releases](https://github.com/Jackey0yu/ReelCull/releases) 下载最新安装包 `ReelCull_Setup_1.1.0.exe`。
2. 双击运行安装向导（内置 Python 运行时、WebView2 桥接及独立 `ffmpeg.exe`，无需额外环境配置）。
3. 数据（数据库、标签、缩略图缓存、窗口偏好）默认保存在 `%LOCALAPPDATA%\ReelCull`，升级、卸载或重装均不会影响已有标记数据，也不会修改你的原始素材文件。

> [!NOTE]
> **Windows SmartScreen 安全提示说明**
> 由于本项目为免费开源软件，暂未购买商业代码签名证书，首次运行安装包时 Windows 可能会弹出“Windows 已保护你的电脑 / Unknown publisher”提示。
> 点击 **更多信息（More info）→ 仍要运行（Run anyway）** 即可正常安装。你也可以在 PowerShell 中核对 Release 附带的 `SHA256SUMS.txt` 确认安装包完整未被篡改：
> ```powershell
> Get-FileHash .\ReelCull_Setup_1.1.0.exe -Algorithm SHA256
> ```

---

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| `←` `→` / `A` `D` | 上一个 / 下一个素材 |
| `↑` `↓` / `W` `S` | 网格视图上下换行；画廊/列表/大屏模式切换上下素材 |
| `Space` | 打开大屏速览 / 播放与暂停 |
| `1` ~ `5` / `0` | 快速打 1~5 星评分 / `0` 清除评分 |
| `F` | 收藏 / 取消收藏 |
| `M` | 移动选中素材到目标文件夹 |
| `Del` | 将选中素材安全移入 Windows 回收站 |
| `Ctrl + A` | 全选当前筛选结果 |
| `+` / `-` 或 `Ctrl + 滚轮` | 放大 / 缩小播放画面 |
| `Esc` | 退出大屏速览或关闭弹窗 |

---

## 从源码运行与自行打包

环境要求：Windows 10/11 x64、Python 3.11+（打包安装包还需 [Inno Setup 6](https://jrsoftware.org/isinfo.php)）。

```powershell
# 1. 创建虚拟环境并安装依赖
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-build.txt

# 2. 直接启动原生独立窗口
.\.venv\Scripts\python.exe desktop_app.py

# 3. 打包 ReelCull.exe 与 Windows 安装包（输出在 release/ 目录）
.\.venv\Scripts\python.exe build_installer.py
```

---

## 开源协议与版权

- Copyright (c) 2026 **Jackey0yu**
- 本项目源代码采用 [MIT License](LICENSE) 开源。
- 预编译安装包中包含的第三方开源组件（FFmpeg、pywebview、Pillow 等）许可声明详见 [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt)。
