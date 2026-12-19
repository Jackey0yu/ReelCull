"""Windows filesystem utilities: drives, tree browsing, safe Recycle Bin delete, Explorer reveal."""

import ctypes
import os
import shutil
import subprocess
from ctypes import wintypes
from pathlib import Path
from typing import Any, Dict, List, Tuple

VIDEO_EXTS = {
    ".mp4",
    ".mov",
    ".mkv",
    ".avi",
    ".webm",
    ".m4v",
    ".wmv",
    ".flv",
    ".ts",
    ".mpg",
    ".mpeg",
    ".3gp",
}
IMAGE_EXTS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
    ".gif",
    ".bmp",
    ".tiff",
    ".tif",
    ".jfif",
    ".avif",
}
MEDIA_EXTS = VIDEO_EXTS | IMAGE_EXTS

SKIP_DIR_NAMES = {
    "$recycle.bin",
    "system volume information",
    "windows",
    "programdata",
}


def media_kind(filename: str) -> str:
    ext = os.path.splitext(filename)[1].lower()
    if ext in VIDEO_EXTS:
        return "video"
    if ext in IMAGE_EXTS:
        return "image"
    return ""


def list_windows_drives() -> List[Dict[str, Any]]:
    drives: List[Dict[str, Any]] = []
    if os.name == "nt":
        bitmask = ctypes.windll.kernel32.GetLogicalDrives()
        for idx in range(26):
            if bitmask & (1 << idx):
                letter = chr(ord("A") + idx)
                root = f"{letter}:\\"
                if os.path.exists(root):
                    vol_buf = ctypes.create_unicode_buffer(261)
                    try:
                        ctypes.windll.kernel32.GetVolumeInformationW(
                            ctypes.c_wchar_p(root),
                            vol_buf,
                            len(vol_buf),
                            None,
                            None,
                            None,
                            None,
                            0,
                        )
                        vol = vol_buf.value.strip()
                    except Exception:
                        vol = ""
                    label = f"{vol} ({letter}:)" if vol else f"本地磁盘 ({letter}:)"
                    drives.append(
                        {
                            "name": label,
                            "path": root,
                            "has_children": True,
                            "is_drive": True,
                        }
                    )
    else:
        drives.append({"name": "/", "path": "/", "has_children": True, "is_drive": True})
    return drives


def _dir_has_subdirs(path: str) -> bool:
    try:
        with os.scandir(path) as it:
            for entry in it:
                try:
                    if entry.is_dir(follow_symlinks=False) and not entry.name.startswith("."):
                        return True
                except OSError:
                    continue
    except OSError:
        return False
    return False


def _count_direct_media(path: str) -> Tuple[int, int]:
    videos = 0
    images = 0
    try:
        with os.scandir(path) as it:
            for entry in it:
                try:
                    if entry.is_file(follow_symlinks=False):
                        k = media_kind(entry.name)
                        if k == "video":
                            videos += 1
                        elif k == "image":
                            images += 1
                except OSError:
                    continue
    except OSError:
        pass
    return videos, images


def list_subdirectories(folder_path: str) -> List[Dict[str, Any]]:
    p = os.path.normpath(os.path.abspath(folder_path))
    if not os.path.isdir(p):
        raise FileNotFoundError(f"文件夹不存在: {p}")

    dirs: List[Dict[str, Any]] = []
    try:
        with os.scandir(p) as it:
            for entry in it:
                try:
                    if not entry.is_dir(follow_symlinks=False):
                        continue
                    low = entry.name.lower()
                    if entry.name.startswith("$") or entry.name.startswith("."):
                        continue
                    if low in SKIP_DIR_NAMES and len(Path(p).parts) <= 1:
                        continue
                    vid_cnt, img_cnt = _count_direct_media(entry.path)
                    dirs.append(
                        {
                            "name": entry.name,
                            "path": entry.path,
                            "has_children": _dir_has_subdirs(entry.path),
                            "video_count": vid_cnt,
                            "image_count": img_cnt,
                            "media_count": vid_cnt + img_cnt,
                        }
                    )
                except OSError:
                    continue
    except PermissionError:
        return []
    dirs.sort(key=lambda d: d["name"].lower())
    return dirs


def build_breadcrumbs(folder_path: str) -> List[Dict[str, str]]:
    p = os.path.normpath(os.path.abspath(folder_path))
    parts = Path(p).parts
    crumbs: List[Dict[str, str]] = []
    acc = ""
    for i, part in enumerate(parts):
        if i == 0:
            acc = part
            label = part.rstrip("\\/") or part
        else:
            acc = os.path.join(acc, part)
            label = part
        crumbs.append({"name": label, "path": acc})
    return crumbs


def send_to_recycle_bin(paths: List[str]) -> Tuple[List[str], List[Dict[str, str]]]:
    """Safely send files or folders to the Windows Recycle Bin."""
    deleted: List[str] = []
    errors: List[Dict[str, str]] = []

    if not paths:
        return deleted, errors

    if os.name != "nt":
        for p in paths:
            try:
                if os.path.isdir(p):
                    shutil.rmtree(p)
                else:
                    os.remove(p)
                deleted.append(p)
            except Exception as exc:
                errors.append({"path": p, "error": str(exc)})
        return deleted, errors

    # Use native SHFileOperationW (64-bit safe ctypes definition).
    FO_DELETE = 3
    FOF_SILENT = 0x0004
    FOF_NOCONFIRMATION = 0x0010
    FOF_ALLOWUNDO = 0x0040
    FOF_NOERRORUI = 0x0400

    class SHFILEOPSTRUCTW(ctypes.Structure):
        _fields_ = [
            ("hwnd", wintypes.HWND),
            ("wFunc", wintypes.UINT),
            ("pFrom", wintypes.LPCWSTR),
            ("pTo", wintypes.LPCWSTR),
            ("fFlags", ctypes.c_uint16),
            ("fAnyOperationsAborted", wintypes.BOOL),
            ("hNameMappings", wintypes.LPVOID),
            ("lpszProgressTitle", wintypes.LPCWSTR),
        ]

    shell32 = ctypes.windll.shell32
    shell32.SHFileOperationW.argtypes = [ctypes.POINTER(SHFILEOPSTRUCTW)]
    shell32.SHFileOperationW.restype = ctypes.c_int

    for raw in paths:
        p = os.path.normpath(os.path.abspath(raw))
        if not os.path.exists(p):
            errors.append({"path": p, "error": "文件不存在"})
            continue
        op = SHFILEOPSTRUCTW()
        op.hwnd = None
        op.wFunc = FO_DELETE
        # Must be double-null terminated
        buf = ctypes.create_unicode_buffer(p + "\0\0")
        op.pFrom = ctypes.cast(buf, wintypes.LPCWSTR)
        op.pTo = None
        op.fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_SILENT | FOF_NOERRORUI
        op.fAnyOperationsAborted = False
        op.hNameMappings = None
        op.lpszProgressTitle = None
        rc = shell32.SHFileOperationW(ctypes.byref(op))
        if rc == 0 and not os.path.exists(p):
            deleted.append(p)
        else:
            errors.append({"path": p, "error": f"移入回收站失败 (code={rc})"})

    return deleted, errors


def permanent_delete(paths: List[str]) -> Tuple[List[str], List[Dict[str, str]]]:
    deleted: List[str] = []
    errors: List[Dict[str, str]] = []
    for raw in paths:
        p = os.path.normpath(os.path.abspath(raw))
        if not os.path.exists(p):
            errors.append({"path": p, "error": "文件不存在"})
            continue
        try:
            if os.path.isdir(p):
                shutil.rmtree(p)
            else:
                os.remove(p)
            deleted.append(p)
        except Exception as exc:
            errors.append({"path": p, "error": str(exc)})
    return deleted, errors


def unique_dest_path(dest_dir: str, filename: str) -> str:
    base, ext = os.path.splitext(filename)
    candidate = os.path.join(dest_dir, filename)
    idx = 1
    while os.path.exists(candidate):
        candidate = os.path.join(dest_dir, f"{base}_{idx}{ext}")
        idx += 1
    return candidate


def reveal_in_explorer(path: str) -> None:
    p = os.path.normpath(os.path.abspath(path))
    if os.name == "nt":
        if os.path.isfile(p):
            subprocess.Popen(["explorer.exe", f"/select,{p}"])
        elif os.path.isdir(p):
            subprocess.Popen(["explorer.exe", p])


def pick_folder_dialog(initial_dir: str = "") -> str:
    """Open a native Windows folder browser dialog (fallback when not inside pywebview)."""
    if os.name != "nt":
        return ""
    init = os.path.normpath(os.path.abspath(initial_dir)) if initial_dir and os.path.isdir(initial_dir) else ""
    escaped = init.replace("'", "''")
    ps_script = (
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; "
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$owner = New-Object System.Windows.Forms.Form; "
        "$owner.TopMost = $true; "
        "$dlg = New-Object System.Windows.Forms.FolderBrowserDialog; "
        "$dlg.Description = '选择要添加到快捷目录的文件夹'; "
        "$dlg.ShowNewFolderButton = $true; "
        + (f"$dlg.SelectedPath = '{escaped}'; " if escaped else "")
        + "if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $dlg.SelectedPath }; "
        "$owner.Dispose()"
    )
    try:
        res = subprocess.run(
            ["powershell.exe", "-NoProfile", "-STA", "-Command", ps_script],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=120,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        picked = (res.stdout or "").strip()
        if picked and os.path.isdir(picked):
            return os.path.normpath(os.path.abspath(picked))
    except Exception:
        pass
    return ""
