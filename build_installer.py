"""Build ClipVault standalone desktop app (PyInstaller) and Windows Installer (Inno Setup 6).

Reads version, copyright, license, and GitHub metadata from version.py (single source of truth).
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

from version import (
    APP_DESCRIPTION,
    APP_DISPLAY_NAME,
    APP_NAME,
    AUTHOR,
    COPYRIGHT,
    ISSUES_URL,
    RELEASES_PAGE_URL,
    REPO_URL,
    __version__,
    version_tuple,
)

ROOT = Path(__file__).resolve().parent
DIST_DIR = ROOT / "dist"
BUILD_DIR = ROOT / "build"
ASSETS_DIR = ROOT / "assets"
INSTALLER_DIR = ROOT / "installer"
ICON_PATH = ASSETS_DIR / "clipvault.ico"
LICENSE_PATH = ROOT / "LICENSE"
THIRD_PARTY_PATH = ROOT / "THIRD_PARTY_LICENSES.txt"


def generate_icon() -> None:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    size = 256
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded dark-blue studio square background
    draw.rounded_rectangle([12, 12, size - 12, size - 12], radius=52, fill=(24, 34, 58, 255), outline=(79, 124, 255, 255), width=8)
    # Inner filmstrip accent bars
    for y in (52, 92, 132, 172):
        draw.rounded_rectangle([32, y, 50, y + 22], radius=4, fill=(79, 124, 255, 220))
        draw.rounded_rectangle([size - 50, y, size - 32, y + 22], radius=4, fill=(79, 124, 255, 220))
    # Crisp play triangle in center
    draw.polygon([(94, 72), (94, 184), (188, 128)], fill=(241, 245, 249, 255))

    img.save(ICON_PATH, format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
    print(f"Generated icon: {ICON_PATH}")


def generate_pyinstaller_version_file() -> Path:
    INSTALLER_DIR.mkdir(parents=True, exist_ok=True)
    vf_path = INSTALLER_DIR / "version_info.txt"
    vt = version_tuple(__version__)
    vt_str = f"({vt[0]}, {vt[1]}, {vt[2]}, {vt[3]})"
    content = f"""# UTF-8
VSVersionInfo(
  ffi=FixedFileInfo(
    filevers={vt_str},
    prodvers={vt_str},
    mask=0x3f,
    flags=0x0,
    OS=0x40004,
    fileType=0x1,
    subtype=0x0,
    date=(0, 0)
  ),
  kids=[
    StringFileInfo(
      [
        StringTable(
          '080404B0',
          [
            StringStruct('CompanyName', '{AUTHOR}'),
            StringStruct('FileDescription', '{APP_DISPLAY_NAME} - {APP_DESCRIPTION}'),
            StringStruct('FileVersion', '{__version__}'),
            StringStruct('InternalName', '{APP_NAME}'),
            StringStruct('LegalCopyright', '{COPYRIGHT}'),
            StringStruct('OriginalFilename', '{APP_NAME}.exe'),
            StringStruct('ProductName', '{APP_DISPLAY_NAME}'),
            StringStruct('ProductVersion', '{__version__}'),
          ]
        )
      ]
    ),
    VarFileInfo([VarStruct('Translation', [2052, 1200])])
  ]
)
"""
    vf_path.write_text(content, encoding="utf-8")
    print(f"Generated Windows PE version info: {vf_path} (v{__version__})")
    return vf_path


def find_ffmpeg_to_bundle() -> Path:
    import imageio_ffmpeg  # type: ignore

    ff = Path(imageio_ffmpeg.get_ffmpeg_exe())
    if not ff.is_file():
        raise RuntimeError("imageio-ffmpeg binary not found")
    stage_bin = BUILD_DIR / "stage_bin"
    stage_bin.mkdir(parents=True, exist_ok=True)
    dst = stage_bin / "ffmpeg.exe"
    if not dst.exists() or dst.stat().st_size != ff.stat().st_size:
        shutil.copy2(ff, dst)
    print(f"Staged lean ffmpeg.exe: {dst} ({dst.stat().st_size / (1024*1024):.1f} MB)")
    return dst


def find_iscc() -> Path:
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Inno Setup 6" / "ISCC.exe",
        Path(r"C:\Program Files (x86)\Inno Setup 6\ISCC.exe"),
        Path(r"C:\Program Files\Inno Setup 6\ISCC.exe"),
    ]
    for c in candidates:
        if c.is_file():
            return c
    found = shutil.which("ISCC") or shutil.which("iscc")
    if found:
        return Path(found)
    raise FileNotFoundError("Inno Setup ISCC.exe not found")


def run_pyinstaller(ffmpeg_exe: Path, version_file: Path) -> Path:
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--onedir",
        "--windowed",
        "--name",
        APP_NAME,
        "--icon",
        str(ICON_PATH),
        "--version-file",
        str(version_file),
        "--add-data",
        f"{ROOT / 'static'};static",
        "--add-data",
        f"{LICENSE_PATH};.",
        "--add-data",
        f"{THIRD_PARTY_PATH};.",
        "--add-binary",
        f"{ffmpeg_exe};bin",
        "--collect-all",
        "webview",
        "--collect-all",
        "clr_loader",
        "--collect-all",
        "pythonnet",
        "--hidden-import",
        "PIL._tkinter_finder",
        "--distpath",
        str(DIST_DIR),
        "--workpath",
        str(BUILD_DIR / "pyi_work"),
        "--specpath",
        str(BUILD_DIR),
        str(ROOT / "desktop_app.py"),
    ]
    print("Running PyInstaller...")
    res = subprocess.run(cmd, cwd=str(ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"PyInstaller failed with code {res.returncode}")
    exe = DIST_DIR / APP_NAME / f"{APP_NAME}.exe"
    if not exe.is_file():
        raise RuntimeError(f"Expected built exe not found: {exe}")
    print(f"Built standalone app: {exe}")
    return exe


def write_and_compile_inno() -> Path:
    INSTALLER_DIR.mkdir(parents=True, exist_ok=True)
    iss_path = INSTALLER_DIR / "clipvault.iss"
    out_dir = ROOT / "release"
    out_dir.mkdir(parents=True, exist_ok=True)
    vt = version_tuple(__version__)
    ver_4 = f"{vt[0]}.{vt[1]}.{vt[2]}.{vt[3]}"

    iss_content = f"""#define MyAppName "{APP_DISPLAY_NAME}"
#define MyAppShortName "{APP_NAME}"
#define MyAppVersion "{__version__}"
#define MyAppPublisher "{AUTHOR}"
#define MyAppCopyright "{COPYRIGHT}"
#define MyAppURL "{REPO_URL}"
#define MyAppExeName "{APP_NAME}.exe"

[Setup]
AppId={{{{8A91C4F2-4E8B-4B73-A19D-72B483D65E01}}}}
AppName={{#MyAppName}}
AppVersion={{#MyAppVersion}}
AppVerName={{#MyAppName}} v{{#MyAppVersion}}
AppPublisher={{#MyAppPublisher}}
AppPublisherURL={{#MyAppURL}}
AppSupportURL={ISSUES_URL}
AppUpdatesURL={RELEASES_PAGE_URL}
AppCopyright={{#MyAppCopyright}}
VersionInfoVersion={ver_4}
VersionInfoCompany={{#MyAppPublisher}}
VersionInfoCopyright={{#MyAppCopyright}}
VersionInfoProductName={{#MyAppShortName}}
VersionInfoProductVersion={{#MyAppVersion}}
LicenseFile={LICENSE_PATH}
DefaultDirName={{autopf}}\\{{#MyAppShortName}}
DefaultGroupName={{#MyAppName}}
AllowNoIcons=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir={out_dir}
OutputBaseFilename={APP_NAME}_Setup_{{#MyAppVersion}}
SetupIconFile={ICON_PATH}
UninstallDisplayIcon={{app}}\\{{#MyAppExeName}}
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut (创建桌面快捷方式)"; GroupDescription: "Additional icons:"; Flags: checkedonce

[Files]
Source: "{DIST_DIR}\\{APP_NAME}\\*"; DestDir: "{{app}}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{LICENSE_PATH}"; DestDir: "{{app}}"; Flags: ignoreversion
Source: "{THIRD_PARTY_PATH}"; DestDir: "{{app}}"; Flags: ignoreversion

[Icons]
Name: "{{group}}\\{{#MyAppName}}"; Filename: "{{app}}\\{{#MyAppExeName}}"
Name: "{{group}}\\License & Third-Party Notices"; Filename: "{{app}}\\THIRD_PARTY_LICENSES.txt"
Name: "{{group}}\\Uninstall {{#MyAppShortName}}"; Filename: "{{uninstallexe}}"
Name: "{{autodesktop}}\\{{#MyAppName}}"; Filename: "{{app}}\\{{#MyAppExeName}}"; Tasks: desktopicon

[Run]
Filename: "{{app}}\\{{#MyAppExeName}}"; Description: "Launch {{#MyAppName}}"; Flags: nowait postinstall skipifsilent
"""
    iss_path.write_text(iss_content, encoding="utf-8-sig")
    iscc = find_iscc()
    print(f"Compiling Windows installer via {iscc}...")
    res = subprocess.run([str(iscc), str(iss_path)], cwd=str(ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"ISCC failed with code {res.returncode}")
    setup_exe = out_dir / f"{APP_NAME}_Setup_{__version__}.exe"
    if not setup_exe.is_file():
        raise RuntimeError(f"Installer not found: {setup_exe}")
    print(f"Built Windows Installer: {setup_exe} ({setup_exe.stat().st_size / (1024*1024):.1f} MB)")
    return setup_exe


def main() -> None:
    generate_icon()
    version_file = generate_pyinstaller_version_file()
    ffmpeg_exe = find_ffmpeg_to_bundle()
    run_pyinstaller(ffmpeg_exe, version_file)
    write_and_compile_inno()


if __name__ == "__main__":
    main()
