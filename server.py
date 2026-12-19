"""Local HTTP server and REST API for Video Asset Manager."""

import argparse
import json
import mimetypes
import os
import re
import shutil
import socket
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, unquote, urlparse

from db import AssetDB, norm_path
from media import MediaEngine
from version import RELEASES_API_URL, RELEASES_PAGE_URL, __version__, get_app_info, version_tuple
from winfs import (
    build_breadcrumbs,
    list_subdirectories,
    list_windows_drives,
    media_kind,
    permanent_delete,
    pick_folder_dialog,
    reveal_in_explorer,
    send_to_recycle_bin,
    unique_dest_path,
)

def get_resource_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent


def get_default_data_dir() -> Path:
    if getattr(sys, "frozen", False):
        local_app = os.environ.get("LOCALAPPDATA")
        if local_app:
            return Path(local_app) / "ReelCull"
        return Path.home() / ".reelcull"
    return Path(__file__).resolve().parent / "data"


BASE_DIR = get_resource_dir()
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = get_default_data_dir()
DEFAULT_TEST_FOLDER = os.path.join(os.path.expanduser("~"), "Pictures", "素材")

COLOR_FOLDER_NAMES = {
    "red": "红色-待删废片",
    "orange": "橙色-待修改",
    "yellow": "黄色-待定备选",
    "green": "绿色-精选可用",
    "blue": "蓝色-已使用",
    "purple": "紫色-重点素材",
}

COLOR_FOLDER_NAMES_EN = {
    "red": "Red - Rejects",
    "orange": "Orange - Needs Fix",
    "yellow": "Yellow - Maybe",
    "green": "Green - Selects",
    "blue": "Blue - Used",
    "purple": "Purple - Hero Clips",
}

DEFAULT_TAG_FOLDER_EN = {
    "精选": "Selects",
    "空镜": "Establishing",
    "待剪辑": "To Edit",
    "已发布": "Published",
    "备选": "Backup",
    "废片": "Rejects",
}

INVALID_NAME_RE = re.compile(r'[<>:"/\\|?*]')


def safe_filename(name: str) -> str:
    return INVALID_NAME_RE.sub("_", name).strip().rstrip(".")


def compute_orientation(width: int, height: int) -> str:
    if width <= 0 or height <= 0:
        return "unknown"
    ratio = width / height
    if ratio > 1.08:
        return "landscape"
    if ratio < 0.92:
        return "portrait"
    return "square"


class AssetApp:
    def __init__(
        self,
        data_dir: Path = DATA_DIR,
        default_folder: str = DEFAULT_TEST_FOLDER,
        folder_picker: Optional[Callable[[str], str]] = None,
    ):
        self.data_dir = data_dir
        self.db = AssetDB(data_dir / "assets.db")
        self.media = MediaEngine(self.db, data_dir / "thumbs")
        self.folder_picker = folder_picker
        self.default_folder = self._resolve_initial_folder(default_folder)
        self._init_default_bookmarks()

    def pick_folder(self, initial_dir: str = "") -> str:
        init = initial_dir if initial_dir and os.path.isdir(initial_dir) else self.default_folder
        if self.folder_picker:
            try:
                picked = self.folder_picker(init)
                if picked and os.path.isdir(picked):
                    return os.path.normpath(os.path.abspath(picked))
                return ""
            except Exception:
                pass
        return pick_folder_dialog(init)

    def check_github_update(self) -> Dict[str, Any]:
        req = urllib.request.Request(
            RELEASES_API_URL,
            headers={
                "Accept": "application/vnd.github+json",
                "User-Agent": f"ReelCull/{__version__}",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
            tag = str(data.get("tag_name") or "").strip()
            latest_ver = tag.lstrip("vV") or __version__
            has_update = version_tuple(latest_ver) > version_tuple(__version__)
            return {
                "ok": True,
                "status": "update_available" if has_update else "up_to_date",
                "current_version": __version__,
                "latest_version": latest_ver,
                "tag_name": tag,
                "has_update": has_update,
                "release_url": str(data.get("html_url") or RELEASES_PAGE_URL),
                "release_notes": str(data.get("body") or "")[:1200],
                "published_at": str(data.get("published_at") or ""),
                "message": f"发现新版本 v{latest_ver}" if has_update else f"当前已是最新版本 (v{__version__})",
            }
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                return {
                    "ok": True,
                    "status": "no_releases",
                    "current_version": __version__,
                    "latest_version": __version__,
                    "has_update": False,
                    "release_url": RELEASES_PAGE_URL,
                    "message": "GitHub 仓库暂未发布正式 Release，当前为 v" + __version__,
                }
            return {
                "ok": False,
                "status": "http_error",
                "http_code": exc.code,
                "current_version": __version__,
                "release_url": RELEASES_PAGE_URL,
                "message": f"检查更新失败 (HTTP {exc.code})",
            }
        except Exception as exc:
            return {
                "ok": False,
                "status": "network_error",
                "error_detail": str(exc),
                "current_version": __version__,
                "release_url": RELEASES_PAGE_URL,
                "message": f"无法连接 GitHub 检查更新：{exc}",
            }

    def _resolve_initial_folder(self, preferred: str) -> str:
        if preferred and os.path.isdir(preferred):
            return os.path.normpath(os.path.abspath(preferred))
        saved = self.db.get_setting("last_folder", "")
        if saved and os.path.isdir(saved):
            return os.path.normpath(os.path.abspath(saved))
        home = os.path.expanduser("~")
        for cand in (
            DEFAULT_TEST_FOLDER,
            os.path.join(home, "Videos"),
            os.path.join(home, "Pictures"),
            os.path.join(home, "Desktop"),
            home,
        ):
            if cand and os.path.isdir(cand):
                return os.path.normpath(os.path.abspath(cand))
        return home

    def _init_default_bookmarks(self) -> None:
        home = os.path.expanduser("~")
        candidates = [
            (self.default_folder, os.path.basename(self.default_folder) or self.default_folder),
            (os.path.join(home, "Videos"), "视频 (Videos)"),
            (os.path.join(home, "Pictures"), "图片 (Pictures)"),
            (os.path.join(home, "Desktop"), "桌面 (Desktop)"),
            (os.path.join(home, "Downloads"), "下载 (Downloads)"),
        ]
        for path, label in candidates:
            if path and os.path.isdir(path):
                self.db.ensure_bookmark(path, label)

    def scan_assets(self, folder_path: str, recursive: bool = False) -> Dict[str, Any]:
        p = os.path.normpath(os.path.abspath(folder_path))
        if not os.path.isdir(p):
            raise FileNotFoundError(f"文件夹不存在: {p}")
        self.db.set_setting("last_folder", p)

        raw_files: List[Tuple[str, str, os.stat_result]] = []
        if recursive:
            for root, dirs, files in os.walk(p):
                dirs[:] = [d for d in dirs if not d.startswith(".") and not d.startswith("$")]
                for fn in files:
                    kind = media_kind(fn)
                    if kind:
                        fp = os.path.join(root, fn)
                        try:
                            raw_files.append((fp, kind, os.stat(fp)))
                        except OSError:
                            continue
        else:
            try:
                with os.scandir(p) as it:
                    for entry in it:
                        try:
                            if entry.is_file(follow_symlinks=False):
                                kind = media_kind(entry.name)
                                if kind:
                                    raw_files.append((entry.path, kind, entry.stat(follow_symlinks=False)))
                        except OSError:
                            continue
            except PermissionError as exc:
                raise PermissionError(f"无权访问文件夹: {p}") from exc

        paths = [fp for fp, _, _ in raw_files]
        meta_map = self.db.get_assets_map(paths)
        cache_map = self.db.get_media_cache_map(paths)

        uncached: List[str] = []
        for fp, _, st in raw_files:
            pk = norm_path(fp)
            c = cache_map.get(pk)
            if not c or abs(c["mtime"] - st.st_mtime) >= 1e-3 or c["size"] != st.st_size or not c.get("thumb_file") or not (self.media.thumb_dir / c["thumb_file"]).exists():
                uncached.append(fp)

        # Synchronously warm a small initial batch (up to 8 items, max ~1.2s) so folder opens immediately.
        if uncached:
            immediate = uncached[:8]
            deferred = uncached[8:]
            if immediate:
                with ThreadPoolExecutor(max_workers=2) as ex:
                    futs = [ex.submit(self.media.ensure_media_info, fp, True) for fp in immediate]
                    wait(futs, timeout=1.2)
                cache_map = self.db.get_media_cache_map(paths)
            for fp in deferred:
                self.media.schedule_background_inspect(fp)

        items: List[Dict[str, Any]] = []
        pending_probe = 0
        for fp, kind, st in raw_files:
            pk = norm_path(fp)
            um = meta_map.get(pk) or {}
            mc = cache_map.get(pk) or {}
            width = int(mc.get("width") or 0)
            height = int(mc.get("height") or 0)
            duration = float(mc.get("duration") or 0.0)
            thumb_ready = bool(mc.get("thumb_file") and (self.media.thumb_dir / mc["thumb_file"]).exists())
            if not mc or not thumb_ready:
                pending_probe += 1

            rel = os.path.relpath(fp, p)
            items.append(
                {
                    "path": fp,
                    "name": os.path.basename(fp),
                    "rel_path": rel,
                    "dir": os.path.dirname(fp),
                    "ext": os.path.splitext(fp)[1].lower(),
                    "kind": kind,
                    "size": st.st_size,
                    "mtime": st.st_mtime,
                    "ctime": st.st_ctime,
                    "duration": duration,
                    "width": width,
                    "height": height,
                    "fps": float(mc.get("fps") or 0.0),
                    "codec": str(mc.get("codec") or ""),
                    "bitrate": int(mc.get("bitrate") or 0),
                    "orientation": compute_orientation(width, height),
                    "thumb_ready": thumb_ready,
                    "rating": int(um.get("rating", 0)),
                    "color_label": str(um.get("color_label", "")),
                    "favorite": bool(um.get("favorite", False)),
                    "notes": str(um.get("notes", "")),
                    "tags": list(um.get("tags", [])),
                }
            )

        subdirs = list_subdirectories(p)
        return {
            "folder": p,
            "breadcrumbs": build_breadcrumbs(p),
            "subfolders": subdirs,
            "assets": items,
            "pending_probe": pending_probe,
            "counts": {
                "total": len(items),
                "videos": sum(1 for x in items if x["kind"] == "video"),
                "images": sum(1 for x in items if x["kind"] == "image"),
                "subfolders": len(subdirs),
            },
        }

    def move_files(self, paths: List[str], dest_dir: str) -> Dict[str, Any]:
        dest = os.path.normpath(os.path.abspath(dest_dir))
        os.makedirs(dest, exist_ok=True)
        moved: List[Dict[str, str]] = []
        errors: List[Dict[str, str]] = []
        for raw in paths:
            src = os.path.normpath(os.path.abspath(raw))
            if not os.path.isfile(src):
                errors.append({"path": src, "error": "源文件不存在"})
                continue
            if norm_path(os.path.dirname(src)) == norm_path(dest):
                continue
            target = unique_dest_path(dest, os.path.basename(src))
            try:
                shutil.move(src, target)
                self.db.move_path_records(src, target)
                moved.append({"from": src, "to": target})
            except Exception as exc:
                errors.append({"path": src, "error": str(exc)})
        op_id = None
        if moved:
            op_id = self.db.record_operation(
                "move",
                f"移动 {len(moved)} 个素材到 {os.path.basename(dest) or dest}",
                {"moves": moved, "created_dirs": []},
            )
        return {"moved": moved, "errors": errors, "op_id": op_id}

    def copy_files(self, paths: List[str], dest_dir: str) -> Dict[str, Any]:
        dest = os.path.normpath(os.path.abspath(dest_dir))
        os.makedirs(dest, exist_ok=True)
        copied: List[Dict[str, str]] = []
        errors: List[Dict[str, str]] = []
        meta_map = self.db.get_assets_map(paths)
        for raw in paths:
            src = os.path.normpath(os.path.abspath(raw))
            if not os.path.isfile(src):
                errors.append({"path": src, "error": "源文件不存在"})
                continue
            target = unique_dest_path(dest, os.path.basename(src))
            try:
                shutil.copy2(src, target)
                um = meta_map.get(norm_path(src))
                if um:
                    self.db.update_asset_meta(
                        target,
                        rating=um["rating"],
                        color_label=um["color_label"],
                        favorite=um["favorite"],
                        notes=um["notes"],
                        tags=um["tags"],
                    )
                copied.append({"from": src, "to": target})
            except Exception as exc:
                errors.append({"path": src, "error": str(exc)})
        return {"copied": copied, "errors": errors}

    def delete_files(self, paths: List[str], permanent: bool = False) -> Dict[str, Any]:
        if permanent:
            deleted, errors = permanent_delete(paths)
        else:
            deleted, errors = send_to_recycle_bin(paths)
        for p in deleted:
            self.db.delete_path_records(p)
        return {"deleted": deleted, "errors": errors, "permanent": permanent}

    def rename_file(self, path: str, new_name: str) -> Dict[str, Any]:
        src = os.path.normpath(os.path.abspath(path))
        if not os.path.isfile(src):
            raise FileNotFoundError(f"文件不存在: {src}")
        cleaned = safe_filename(new_name)
        if not cleaned:
            raise ValueError("新文件名不能为空")
        _, orig_ext = os.path.splitext(src)
        if not os.path.splitext(cleaned)[1] and orig_ext:
            cleaned += orig_ext
        dest = os.path.join(os.path.dirname(src), cleaned)
        if norm_path(dest) == norm_path(src):
            return {"from": src, "to": src}
        if os.path.exists(dest):
            raise FileExistsError(f"目标文件名已存在: {cleaned}")
        os.rename(src, dest)
        self.db.move_path_records(src, dest)
        op_id = self.db.record_operation(
            "rename",
            f"重命名 {os.path.basename(src)} -> {cleaned}",
            {"moves": [{"from": src, "to": dest}], "created_dirs": []},
        )
        return {"from": src, "to": dest, "op_id": op_id}

    def batch_rename(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        paths: List[str] = payload.get("paths") or []
        mode: str = payload.get("mode", "prefix_suffix")
        dry_run: bool = bool(payload.get("dry_run", True))
        prefix = str(payload.get("prefix", ""))
        suffix = str(payload.get("suffix", ""))
        find_text = str(payload.get("find", ""))
        replace_text = str(payload.get("replace", ""))
        base_name = str(payload.get("base_name", "素材"))
        start_num = int(payload.get("start_num", 1) or 1)
        pad = max(1, min(6, int(payload.get("pad", 3) or 3)))

        plan: List[Dict[str, str]] = []
        used_targets: set[str] = set()

        for idx, raw in enumerate(paths):
            src = os.path.normpath(os.path.abspath(raw))
            if not os.path.isfile(src):
                continue
            directory = os.path.dirname(src)
            stem, ext = os.path.splitext(os.path.basename(src))

            if mode == "prefix_suffix":
                new_stem = f"{prefix}{stem}{suffix}"
            elif mode == "replace":
                new_stem = stem.replace(find_text, replace_text) if find_text else stem
            elif mode == "sequence":
                num_str = str(start_num + idx).zfill(pad)
                new_stem = f"{base_name}_{num_str}" if base_name else num_str
            else:
                new_stem = stem

            new_name = safe_filename(new_stem) + ext
            target = os.path.join(directory, new_name)

            # Avoid target collision in batch
            t_key = norm_path(target)
            if t_key in used_targets or (t_key != norm_path(src) and os.path.exists(target)):
                base_n = safe_filename(new_stem)
                n = 1
                while True:
                    cand = os.path.join(directory, f"{base_n}_{n}{ext}")
                    if norm_path(cand) not in used_targets and not os.path.exists(cand):
                        target = cand
                        t_key = norm_path(target)
                        break
                    n += 1
            used_targets.add(t_key)

            if norm_path(target) != norm_path(src):
                plan.append(
                    {
                        "from": src,
                        "to": target,
                        "old_name": os.path.basename(src),
                        "new_name": os.path.basename(target),
                    }
                )

        if dry_run:
            return {"dry_run": True, "plan": plan}

        moved: List[Dict[str, str]] = []
        errors: List[Dict[str, str]] = []
        # Two-phase rename via temporary names to handle cycles (e.g., a->b, b->a) cleanly.
        temps: List[Tuple[str, str, str]] = []
        for idx, item in enumerate(plan):
            src = item["from"]
            dst = item["to"]
            tmp = os.path.join(os.path.dirname(src), f".__vam_ren_{int(time.time()*1000)}_{idx}{os.path.splitext(src)[1]}")
            try:
                os.rename(src, tmp)
                temps.append((src, tmp, dst))
            except Exception as exc:
                errors.append({"path": src, "error": str(exc)})

        for src, tmp, dst in temps:
            try:
                os.rename(tmp, dst)
                self.db.move_path_records(src, dst)
                moved.append({"from": src, "to": dst})
            except Exception as exc:
                # Try restoring tmp back to src
                try:
                    os.rename(tmp, src)
                except Exception:
                    pass
                errors.append({"path": src, "error": str(exc)})

        op_id = None
        if moved:
            op_id = self.db.record_operation(
                "batch_rename",
                f"批量重命名 {len(moved)} 个素材",
                {"moves": moved, "created_dirs": []},
            )
        return {"dry_run": False, "renamed": moved, "errors": errors, "op_id": op_id}

    def smart_organize(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        base_folder = os.path.normpath(os.path.abspath(payload.get("folder") or self.default_folder))
        if not os.path.isdir(base_folder):
            raise FileNotFoundError(f"文件夹不存在: {base_folder}")
        strategy = str(payload.get("strategy") or "date_month")
        dry_run = bool(payload.get("dry_run", True))
        lang = str(payload.get("lang") or "zh").lower()
        is_en = lang == "en"
        selected_paths: Optional[List[str]] = payload.get("paths")

        if selected_paths:
            file_paths = [os.path.normpath(os.path.abspath(p)) for p in selected_paths if os.path.isfile(p)]
        else:
            file_paths = []
            with os.scandir(base_folder) as it:
                for entry in it:
                    if entry.is_file(follow_symlinks=False) and media_kind(entry.name):
                        file_paths.append(entry.path)

        meta_map = self.db.get_assets_map(file_paths)
        cache_map = self.db.get_media_cache_map(file_paths)

        plan: List[Dict[str, str]] = []
        created_dirs: set[str] = set()
        planned_targets: set[str] = set()

        for src in file_paths:
            st = os.stat(src)
            pk = norm_path(src)
            um = meta_map.get(pk) or {}
            mc = cache_map.get(pk) or {}
            kind = media_kind(src)

            if strategy == "date_month":
                bucket = datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m")
            elif strategy == "date_day":
                bucket = datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d")
            elif strategy == "rating":
                r = int(um.get("rating", 0))
                if is_en:
                    bucket = f"{r}-Star" if r > 0 else "Unrated"
                else:
                    bucket = f"{r}星素材" if r > 0 else "未评分"
            elif strategy == "color":
                c = str(um.get("color_label", ""))
                if is_en:
                    bucket = COLOR_FOLDER_NAMES_EN.get(c, "Unlabeled")
                else:
                    bucket = COLOR_FOLDER_NAMES.get(c, "未标记颜色")
            elif strategy == "orientation":
                w = int(mc.get("width") or 0)
                h = int(mc.get("height") or 0)
                if w == 0 or h == 0:
                    mc = self.media.ensure_media_info(src, generate_thumb=False)
                    w, h = int(mc.get("width") or 0), int(mc.get("height") or 0)
                ori = compute_orientation(w, h)
                if is_en:
                    bucket = {
                        "landscape": "Landscape",
                        "portrait": "Portrait",
                        "square": "Square",
                    }.get(ori, "Unknown")
                else:
                    bucket = {
                        "landscape": "横屏素材",
                        "portrait": "竖屏素材",
                        "square": "方形素材",
                    }.get(ori, "未知画幅")
            elif strategy == "media_type":
                if is_en:
                    bucket = "Videos" if kind == "video" else "Images"
                else:
                    bucket = "视频素材" if kind == "video" else "图片素材"
            elif strategy == "tag":
                tags = um.get("tags") or []
                if tags:
                    raw_tag = tags[0]
                    mapped_tag = DEFAULT_TAG_FOLDER_EN.get(raw_tag, raw_tag) if is_en else raw_tag
                    bucket = safe_filename(mapped_tag)
                else:
                    bucket = "Untagged" if is_en else "未分类标签"
            else:
                raise ValueError(f"不支持的整理策略: {strategy}")

            dest_dir = os.path.join(base_folder, safe_filename(bucket))
            if norm_path(os.path.dirname(src)) == norm_path(dest_dir):
                continue

            if not os.path.isdir(dest_dir):
                created_dirs.add(dest_dir)

            base_fn = os.path.basename(src)
            stem, ext = os.path.splitext(base_fn)
            cand = os.path.join(dest_dir, base_fn)
            idx = 1
            while norm_path(cand) in planned_targets or os.path.exists(cand):
                cand = os.path.join(dest_dir, f"{stem}_{idx}{ext}")
                idx += 1
            planned_targets.add(norm_path(cand))

            plan.append(
                {
                    "from": src,
                    "to": cand,
                    "bucket": bucket,
                    "name": base_fn,
                }
            )

        if dry_run:
            summary: Dict[str, int] = {}
            for item in plan:
                summary[item["bucket"]] = summary.get(item["bucket"], 0) + 1
            return {
                "dry_run": True,
                "strategy": strategy,
                "count": len(plan),
                "summary": summary,
                "plan": plan,
            }

        actually_created: List[str] = []
        for d in sorted(created_dirs):
            if not os.path.isdir(d):
                os.makedirs(d, exist_ok=True)
                actually_created.append(d)

        moved: List[Dict[str, str]] = []
        errors: List[Dict[str, str]] = []
        for item in plan:
            src, dst = item["from"], item["to"]
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            try:
                shutil.move(src, dst)
                self.db.move_path_records(src, dst)
                moved.append({"from": src, "to": dst})
            except Exception as exc:
                errors.append({"path": src, "error": str(exc)})

        op_id = None
        if moved:
            op_id = self.db.record_operation(
                "organize",
                f"智能整理 ({strategy}) 移动了 {len(moved)} 个素材",
                {"moves": moved, "created_dirs": actually_created},
            )
        return {"dry_run": False, "moved": moved, "errors": errors, "op_id": op_id}

    def undo_last_operation(self) -> Dict[str, Any]:
        op = self.db.get_last_undoable_op()
        if not op:
            return {"ok": False, "message": "没有可撤销的移动或整理记录"}

        payload = op["payload"]
        moves: List[Dict[str, str]] = payload.get("moves") or []
        created_dirs: List[str] = payload.get("created_dirs") or []

        restored = 0
        errors: List[Dict[str, str]] = []
        for item in reversed(moves):
            src_orig = item["from"]
            cur_loc = item["to"]
            if not os.path.exists(cur_loc):
                errors.append({"path": cur_loc, "error": "文件已不在原目标位置"})
                continue
            os.makedirs(os.path.dirname(src_orig), exist_ok=True)
            dest = src_orig if not os.path.exists(src_orig) else unique_dest_path(os.path.dirname(src_orig), os.path.basename(src_orig))
            try:
                shutil.move(cur_loc, dest)
                self.db.move_path_records(cur_loc, dest)
                restored += 1
            except Exception as exc:
                errors.append({"path": cur_loc, "error": str(exc)})

        # Remove empty directories created during organize
        for d in sorted(created_dirs, key=len, reverse=True):
            try:
                if os.path.isdir(d) and not os.listdir(d):
                    os.rmdir(d)
            except OSError:
                pass

        self.db.mark_op_undone(op["id"])
        return {
            "ok": True,
            "description": op["description"],
            "restored": restored,
            "errors": errors,
        }


def make_handler(app: AssetApp):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def setup(self) -> None:
            super().setup()
            try:
                self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            except OSError:
                pass

        def log_message(self, format: str, *args: Any) -> None:
            # Keep server stdout concise
            pass

        def _send_json(self, data: Any, status: int = 200) -> None:
            body = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _send_error_json(self, message: str, status: int = 400) -> None:
            self._send_json({"error": message}, status=status)

        def _read_json_body(self) -> Dict[str, Any]:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0:
                return {}
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8"))

        def _serve_file_stream(self, file_path: Path, cache_header: str = "no-cache") -> None:
            if not file_path.is_file():
                self._send_error_json("文件不存在", 404)
                return
            file_size = file_path.stat().st_size
            ctype, _ = mimetypes.guess_type(str(file_path))
            if not ctype:
                ext = file_path.suffix.lower()
                ctype = {
                    ".mp4": "video/mp4",
                    ".webm": "video/webm",
                    ".mov": "video/quicktime",
                    ".mkv": "video/x-matroska",
                    ".webp": "image/webp",
                    ".avif": "image/avif",
                }.get(ext, "application/octet-stream")

            range_hdr = self.headers.get("Range")
            start = 0
            end = file_size - 1
            status = HTTPStatus.OK

            if range_hdr and range_hdr.startswith("bytes="):
                spec = range_hdr[6:].split(",")[0].strip()
                parts = spec.split("-")
                try:
                    if parts[0]:
                        start = int(parts[0])
                        end = int(parts[1]) if len(parts) > 1 and parts[1] else file_size - 1
                    else:
                        suffix_len = int(parts[1])
                        start = max(0, file_size - suffix_len)
                        end = file_size - 1
                    if start >= file_size or start > end:
                        self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                        self.send_header("Content-Range", f"bytes */{file_size}")
                        self.send_header("Content-Length", "0")
                        self.end_headers()
                        return
                    end = min(end, file_size - 1)
                    status = HTTPStatus.PARTIAL_CONTENT
                except ValueError:
                    start, end, status = 0, file_size - 1, HTTPStatus.OK

            length = max(0, end - start + 1)
            self.send_response(status)
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(length))
            self.send_header("Cache-Control", cache_header)
            if status == HTTPStatus.PARTIAL_CONTENT:
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
            self.end_headers()

            if self.command == "HEAD":
                return

            try:
                with open(file_path, "rb") as f:
                    f.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = f.read(min(1024 * 1024, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

        def do_HEAD(self) -> None:
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            if parsed.path == "/api/media":
                fp = qs.get("path", [""])[0]
                if fp:
                    self._serve_file_stream(Path(fp))
                    return
            self.send_response(404)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self) -> None:
            parsed = urlparse(self.path)
            route = parsed.path
            qs = parse_qs(parsed.query)

            try:
                if route in ("/", "/index.html"):
                    self._serve_file_stream(STATIC_DIR / "index.html", cache_header="no-cache")
                    return
                if route.startswith("/static/"):
                    rel = unquote(route[len("/static/") :]).lstrip("/\\")
                    target = (STATIC_DIR / rel).resolve()
                    if STATIC_DIR.resolve() not in target.parents and target != STATIC_DIR.resolve():
                        self._send_error_json("Forbidden", 403)
                        return
                    self._serve_file_stream(target, cache_header="no-cache")
                    return

                if route == "/api/bootstrap":
                    self._send_json(
                        {
                            "app": get_app_info(),
                            "default_folder": app.default_folder,
                            "drives": list_windows_drives(),
                            "bookmarks": app.db.list_bookmarks(),
                            "tags": app.db.list_tags(),
                            "last_undo": app.db.get_last_undoable_op(),
                        }
                    )
                    return

                if route == "/api/app/check-update":
                    self._send_json(app.check_github_update())
                    return

                if route == "/api/fs/drives":
                    self._send_json({"drives": list_windows_drives()})
                    return

                if route == "/api/fs/children":
                    folder = qs.get("path", [""])[0]
                    if not folder:
                        self._send_error_json("缺少 path 参数", 400)
                        return
                    self._send_json(
                        {
                            "path": os.path.normpath(os.path.abspath(folder)),
                            "breadcrumbs": build_breadcrumbs(folder),
                            "children": list_subdirectories(folder),
                        }
                    )
                    return

                if route == "/api/assets":
                    folder = qs.get("path", [app.default_folder])[0]
                    recursive = qs.get("recursive", ["0"])[0] in ("1", "true", "yes")
                    self._send_json(app.scan_assets(folder, recursive=recursive))
                    return

                if route == "/api/thumb":
                    fp = qs.get("path", [""])[0]
                    if not fp or not os.path.isfile(fp):
                        self._send_error_json("文件不存在", 404)
                        return
                    tp = app.media.get_or_build_thumb(fp)
                    if tp and tp.is_file():
                        self._serve_file_stream(tp, cache_header="public, max-age=86400")
                    else:
                        self._send_error_json("无法生成缩略图", 404)
                    return

                if route == "/api/media":
                    fp = qs.get("path", [""])[0]
                    if not fp or not os.path.isfile(fp):
                        self._send_error_json("文件不存在", 404)
                        return
                    app.media.notify_playback_activity(1.8)
                    self._serve_file_stream(Path(fp), cache_header="no-cache")
                    return

                if route == "/api/tags":
                    self._send_json({"tags": app.db.list_tags()})
                    return

                if route == "/api/history":
                    self._send_json(
                        {
                            "last_undo": app.db.get_last_undoable_op(),
                            "recent": app.db.list_recent_ops(15),
                        }
                    )
                    return

                self._send_error_json("Not found", 404)
            except FileNotFoundError as exc:
                self._send_error_json(str(exc), 404)
            except PermissionError as exc:
                self._send_error_json(str(exc), 403)
            except Exception as exc:
                self._send_error_json(str(exc), 500)

        def do_POST(self) -> None:
            parsed = urlparse(self.path)
            route = parsed.path
            try:
                body = self._read_json_body()

                if route == "/api/fs/mkdir":
                    parent = os.path.normpath(os.path.abspath(body.get("parent") or ""))
                    name = safe_filename(str(body.get("name") or ""))
                    if not parent or not os.path.isdir(parent):
                        self._send_error_json("父文件夹不存在", 400)
                        return
                    if not name:
                        self._send_error_json("文件夹名称不能为空", 400)
                        return
                    target = os.path.join(parent, name)
                    os.makedirs(target, exist_ok=True)
                    self._send_json({"path": target, "name": name})
                    return

                if route == "/api/fs/rename-folder":
                    folder = os.path.normpath(os.path.abspath(body.get("path") or ""))
                    new_name = safe_filename(str(body.get("new_name") or ""))
                    if not os.path.isdir(folder) or not new_name:
                        self._send_error_json("参数无效", 400)
                        return
                    dest = os.path.join(os.path.dirname(folder), new_name)
                    if os.path.exists(dest):
                        self._send_error_json("目标文件夹已存在", 409)
                        return
                    os.rename(folder, dest)
                    self._send_json({"from": folder, "to": dest})
                    return

                if route == "/api/fs/reveal":
                    fp = body.get("path") or ""
                    if not fp or not os.path.exists(fp):
                        self._send_error_json("路径不存在", 404)
                        return
                    reveal_in_explorer(fp)
                    self._send_json({"ok": True})
                    return

                if route == "/api/fs/pick-folder":
                    initial = str(body.get("initial_dir") or "")
                    picked = app.pick_folder(initial)
                    self._send_json({"path": picked, "canceled": not bool(picked)})
                    return

                if route == "/api/app/open-url":
                    url = str(body.get("url") or "").strip()
                    if not (url.startswith("https://") or url.startswith("http://")):
                        self._send_error_json("仅支持打开 http/https 链接", 400)
                        return
                    webbrowser.open(url)
                    self._send_json({"ok": True})
                    return

                if route == "/api/bookmarks":
                    action = body.get("action", "add")
                    fp = body.get("path") or ""
                    if action == "add":
                        if not os.path.isdir(fp):
                            self._send_error_json("文件夹不存在", 404)
                            return
                        app.db.upsert_bookmark(fp, body.get("label"))
                    elif action == "remove":
                        app.db.remove_bookmark(fp)
                    self._send_json({"bookmarks": app.db.list_bookmarks()})
                    return

                if route == "/api/assets/meta":
                    paths = body.get("paths") or ([] if not body.get("path") else [body["path"]])
                    updated = []
                    for fp in paths:
                        res = app.db.update_asset_meta(
                            fp,
                            rating=body.get("rating"),
                            color_label=body.get("color_label"),
                            favorite=body.get("favorite"),
                            notes=body.get("notes"),
                            tags=body.get("tags"),
                            add_tags=body.get("add_tags"),
                            remove_tags=body.get("remove_tags"),
                        )
                        updated.append(res)
                    self._send_json({"updated": updated, "tags": app.db.list_tags()})
                    return

                if route == "/api/tags":
                    tag = app.db.add_tag(str(body.get("name") or ""), str(body.get("color") or "#6366f1"))
                    self._send_json({"tag": tag, "tags": app.db.list_tags()})
                    return

                if route == "/api/ops/move":
                    res = app.move_files(body.get("paths") or [], str(body.get("dest_dir") or ""))
                    res["last_undo"] = app.db.get_last_undoable_op()
                    self._send_json(res)
                    return

                if route == "/api/ops/copy":
                    res = app.copy_files(body.get("paths") or [], str(body.get("dest_dir") or ""))
                    self._send_json(res)
                    return

                if route == "/api/ops/delete":
                    res = app.delete_files(body.get("paths") or [], permanent=bool(body.get("permanent", False)))
                    self._send_json(res)
                    return

                if route == "/api/ops/rename":
                    res = app.rename_file(str(body.get("path") or ""), str(body.get("new_name") or ""))
                    res["last_undo"] = app.db.get_last_undoable_op()
                    self._send_json(res)
                    return

                if route == "/api/ops/batch-rename":
                    res = app.batch_rename(body)
                    res["last_undo"] = app.db.get_last_undoable_op()
                    self._send_json(res)
                    return

                if route == "/api/ops/organize":
                    res = app.smart_organize(body)
                    res["last_undo"] = app.db.get_last_undoable_op()
                    self._send_json(res)
                    return

                if route == "/api/ops/undo":
                    res = app.undo_last_operation()
                    res["last_undo"] = app.db.get_last_undoable_op()
                    self._send_json(res)
                    return

                self._send_error_json("Not found", 404)
            except FileNotFoundError as exc:
                self._send_error_json(str(exc), 404)
            except FileExistsError as exc:
                self._send_error_json(str(exc), 409)
            except ValueError as exc:
                self._send_error_json(str(exc), 400)
            except Exception as exc:
                self._send_error_json(str(exc), 500)

        def do_DELETE(self) -> None:
            parsed = urlparse(self.path)
            qs = parse_qs(parsed.query)
            try:
                if parsed.path == "/api/tags":
                    name = qs.get("name", [""])[0]
                    if not name:
                        self._send_error_json("缺少标签名", 400)
                        return
                    app.db.delete_tag(name)
                    self._send_json({"tags": app.db.list_tags()})
                    return
                self._send_error_json("Not found", 404)
            except Exception as exc:
                self._send_error_json(str(exc), 500)

    return Handler


def find_open_port(preferred: int = 8765) -> int:
    for port in [preferred] + list(range(preferred + 1, preferred + 40)):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return 0


def start_server(
    port: int = 8765,
    default_folder: str = DEFAULT_TEST_FOLDER,
    folder_picker: Optional[Callable[[str], str]] = None,
    data_dir: Optional[Path] = None,
) -> Tuple[ThreadingHTTPServer, int]:
    app = AssetApp(data_dir=data_dir or DATA_DIR, default_folder=default_folder, folder_picker=folder_picker)
    httpd = ThreadingHTTPServer(("127.0.0.1", port), make_handler(app))
    httpd.daemon_threads = True
    actual_port = httpd.server_address[1]
    return httpd, actual_port


def main() -> None:
    parser = argparse.ArgumentParser(description="ReelCull local server")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--folder", type=str, default=DEFAULT_TEST_FOLDER)
    parser.add_argument("--data-dir", type=str, default="")
    args = parser.parse_args()

    port = find_open_port(args.port)
    d_dir = Path(args.data_dir) if args.data_dir else None
    httpd, actual_port = start_server(port=port, default_folder=args.folder, data_dir=d_dir)
    url = f"http://127.0.0.1:{actual_port}"
    print(f"Video Asset Manager running at {url}", flush=True)
    print(f"Default folder: {args.folder}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
