[中文](README.md)

# ReelCull

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20x64-0078D6.svg)](https://github.com/Jackey0yu/ReelCull/releases)
[![Version](https://img.shields.io/badge/Version-v1.1.0-10b981.svg)](CHANGELOG.md)
[![Language](https://img.shields.io/badge/UI-English%20%2F%20%E4%B8%AD%E6%96%87-6366f1.svg)](README.md)

Free Windows footage culling app: hover to preview, WASD + 1-5 to rate and organize clips.

Runs as a lightweight standalone Windows desktop app (powered by WebView2) with Python and FFmpeg bundled — zero dependencies, zero cloud upload, instant local footage review.

![ReelCull 15s Demo: Hover Preview → Scrub → WASD Navigation → 5-Star & Favorite → One-Click Smart Organize](docs/demo.gif)

### Screenshots

| Grid View (Hover Scrub + Resizable Inspector) | List View (Click Headers to Sort by Time / Name / Rating) |
| :---: | :---: |
| ![Grid View](docs/screenshot-grid.png) | ![List View](docs/screenshot-list.png) |
| **Gallery View (Large Stage + Filmstrip)** | **Enlarged Lightbox View (Live Bottom-Right Marks HUD)** |
| ![Gallery View](docs/screenshot-gallery.png) | ![Enlarged Lightbox View](docs/enlarge.png) |

---

## Key Features

- **Bilingual UI (`English / 中文`)**: Automatically matches your system language on first launch, with a one-click topbar toggle remembered via `localStorage`. Smart Organize folder names also adapt to your active language.
- **Native Windows Folder Tree & Quick Folders**: Browse every local drive and directory hierarchy, type or jump to paths directly, pin any directory to **Quick Folders** (via Windows folder dialog, tree right-click, or topbar pin), and optionally include subfolders recursively.
- **Three Switchable Views**:
  - **Grid View**: Adjustable thumbnail size with muted **hover-to-preview** and smooth left-to-right **hover scrubbing**.
  - **List View**: Displays thumbnail, filename, modified time, resolution, duration, file size, rating, and tags — click column headers to sort ascending/descending by filename, modified/created time, duration, size, or rating.
  - **Gallery View**: Inspired by macOS Finder Gallery mode — large centered player stage, horizontal bottom filmstrip, and live right-hand metadata & marking inspector.
- **Resizable Player & Enlarged Review Window**:
  - Drag panel splitters freely, use `S / M / L / XL` preview presets, zoom video frames (`50%–250%`), and toggle Fit / Fill.
  - Double-click any clip (or press `Space`) to open the enlarged Lightbox in either full-bleed mode or a draggable, 8-way resizable floating window with a live bottom-right HUD showing ratings, favorite badge, color label, tags, and notes.
- **Fast Culling, Filtering & Smart Organization**:
  - Rate (`1–5` stars), favorite (`F`), assign 6 color labels, custom multi-tags, and shot notes — with one-click `Clear` and `Unmarked` filtering. Metadata automatically follows files when moved or renamed.
  - Drag clips onto any sidebar folder to move, batch rename with live preview, safely delete to the **Windows Recycle Bin**, or run **one-click Smart Organize** (by month, day, orientation, rating, color label, tag, or media type) with **one-click Undo**.
- **Two-Handed Keyboard Speed**: Full left-hand `WASD` parity alongside arrow keys, paired with `Space`, `1–5`, `F`, `M`, and `Del` for rapid culling without lifting your hand.

---

## Download & Install (Windows)

1. Go to [GitHub Releases](https://github.com/Jackey0yu/ReelCull/releases) and download the latest installer `ReelCull_Setup_1.1.0.exe`.
2. Run the setup wizard (bundles the Python runtime, WebView2 desktop wrapper, and standalone `ffmpeg.exe` — nothing extra to install).
3. Local metadata (SQLite database, tags, thumbnail cache, and layout preferences) is stored in `%LOCALAPPDATA%\ReelCull`. Upgrading, uninstalling, or reinstalling preserves your library metadata and never alters your source media files.

> [!NOTE]
> **Windows SmartScreen Notice**
> Because ReelCull is a free open-source project without a paid commercial code-signing certificate, Windows Defender SmartScreen may display an *"Unknown publisher"* prompt on first run.
> Click **More info → Run anyway** to proceed. You can also verify the installer checksum against the `SHA256SUMS.txt` attached to each GitHub Release:
> ```powershell
> Get-FileHash .\ReelCull_Setup_1.1.0.exe -Algorithm SHA256
> ```

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `←` `→` / `A` `D` | Previous / Next clip |
| `↑` `↓` / `W` `S` | Move row up/down in Grid; Previous/Next clip in List, Gallery & Lightbox |
| `Space` | Open Enlarged Lightbox / Play & Pause video |
| `1`–`5` / `0` | Rate 1–5 stars / Clear rating |
| `F` | Toggle Favorite |
| `M` | Move selected clip(s) to another folder |
| `Del` | Move selected clip(s) safely to Windows Recycle Bin |
| `Ctrl + A` | Select all visible items |
| `+` / `-` or `Ctrl + Wheel` | Zoom video frame in / out |
| `Esc` | Close Lightbox or modal |

---

## Run or Build from Source

Requirements: Windows 10/11 x64, Python 3.11+ (plus [Inno Setup 6](https://jrsoftware.org/isinfo.php) to build the installer).

```powershell
# 1. Create a virtual environment and install dependencies
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-build.txt

# 2. Launch the native desktop window
.\.venv\Scripts\python.exe desktop_app.py

# 3. Build ReelCull.exe and the Windows installer (outputs to release/)
.\.venv\Scripts\python.exe build_installer.py
```

---

## License & Copyright

- Copyright (c) 2026 **Jackey0yu**
- Source code is licensed under the [MIT License](LICENSE).
- Third-party open-source component notices bundled in the installer (FFmpeg, pywebview, Pillow, etc.) are listed in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
