"""Media inspection (ffprobe/ffmpeg/Pillow) and thumbnail generation/caching."""

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, Optional

from PIL import Image, ImageOps

from db import AssetDB, norm_path
from winfs import media_kind

NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
BELOW_NORMAL = getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
FFMPEG_FLAGS = NO_WINDOW | BELOW_NORMAL


def _find_bundled_or_system_binary(name: str) -> Optional[str]:
    exe_name = f"{name}.exe" if os.name == "nt" else name
    candidates = []
    if getattr(sys, "frozen", False):
        meipass = getattr(sys, "_MEIPASS", "")
        if meipass:
            candidates.append(Path(meipass) / "bin" / exe_name)
            candidates.append(Path(meipass) / exe_name)
        exe_dir = Path(sys.executable).resolve().parent
        candidates.append(exe_dir / "bin" / exe_name)
        candidates.append(exe_dir / exe_name)
    here = Path(__file__).resolve().parent
    candidates.append(here / "bin" / exe_name)

    for c in candidates:
        if c.is_file():
            return str(c)

    if name == "ffmpeg":
        try:
            import imageio_ffmpeg  # type: ignore

            ff = imageio_ffmpeg.get_ffmpeg_exe()
            if ff and os.path.isfile(ff):
                return ff
        except Exception:
            pass

    found = shutil.which(name)
    if found:
        return found
    return None


class MediaEngine:
    def __init__(self, db: AssetDB, thumb_dir: Path):
        self.db = db
        self.thumb_dir = thumb_dir
        self.thumb_dir.mkdir(parents=True, exist_ok=True)
        self.ffmpeg_bin = _find_bundled_or_system_binary("ffmpeg")
        self.ffprobe_bin = _find_bundled_or_system_binary("ffprobe")
        # Keep concurrency strictly bounded so background thumbnailing never starves video playback.
        self._pool = ThreadPoolExecutor(max_workers=2)
        self._ffmpeg_sem = threading.Semaphore(2)
        self._inflight_lock = threading.Lock()
        self._inflight: set[str] = set()
        self._file_locks_guard = threading.Lock()
        self._file_locks: Dict[str, threading.Lock] = {}
        self._playback_priority_until: float = 0.0

    def notify_playback_activity(self, seconds: float = 1.5) -> None:
        self._playback_priority_until = max(self._playback_priority_until, time.monotonic() + seconds)

    def _yield_for_playback(self) -> None:
        now = time.monotonic()
        if now < self._playback_priority_until:
            time.sleep(min(0.35, self._playback_priority_until - now))

    def _get_file_lock(self, pk: str) -> threading.Lock:
        with self._file_locks_guard:
            lk = self._file_locks.get(pk)
            if lk is None:
                if len(self._file_locks) > 2000:
                    self._file_locks.clear()
                lk = threading.Lock()
                self._file_locks[pk] = lk
            return lk

    def _thumb_filename(self, full_path: str, mtime: float, size: int) -> str:
        raw = f"{norm_path(full_path)}|{mtime:.3f}|{size}"
        digest = hashlib.sha1(raw.encode("utf-8")).hexdigest()[:20]
        return f"{digest}.jpg"

    def _probe_video_via_ffmpeg(self, full_path: str) -> Dict[str, Any]:
        info = {
            "duration": 0.0,
            "width": 0,
            "height": 0,
            "fps": 0.0,
            "codec": "",
            "bitrate": 0,
        }
        if not self.ffmpeg_bin:
            return info
        try:
            with self._ffmpeg_sem:
                res = subprocess.run(
                    [self.ffmpeg_bin, "-hide_banner", "-i", full_path],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=12,
                    creationflags=FFMPEG_FLAGS,
                )
            txt = res.stderr or ""
            m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", txt)
            if m_dur:
                info["duration"] = int(m_dur.group(1)) * 3600 + int(m_dur.group(2)) * 60 + float(m_dur.group(3))
            m_br = re.search(r"bitrate:\s*(\d+)\s*kb/s", txt)
            if m_br:
                info["bitrate"] = int(m_br.group(1)) * 1000
            m_vid = re.search(r"Stream\s+#\d+:\d+.*?Video:\s*([a-zA-Z0-9_]+)(.*)", txt)
            if m_vid:
                info["codec"] = m_vid.group(1).lower()
                rest = m_vid.group(2)
                m_res = re.search(r",\s*(\d{2,5})x(\d{2,5})(?:\s|,|\[)", rest)
                if m_res:
                    info["width"] = int(m_res.group(1))
                    info["height"] = int(m_res.group(2))
                m_fps = re.search(r"(\d+(?:\.\d+)?)\s*fps", rest)
                if m_fps:
                    info["fps"] = round(float(m_fps.group(1)), 2)
            m_rot = re.search(r"rotation of\s*(-?\d+(?:\.\d+)?)\s*degrees|rotate\s*:\s*(-?\d+)", txt, re.I)
            if m_rot and info["width"] and info["height"]:
                rot_val = int(float(m_rot.group(1) or m_rot.group(2)))
                if abs(rot_val) in (90, 270):
                    info["width"], info["height"] = info["height"], info["width"]
        except Exception:
            pass
        return info

    def _probe_video(self, full_path: str) -> Dict[str, Any]:
        if not self.ffprobe_bin:
            return self._probe_video_via_ffmpeg(full_path)

        info = {
            "duration": 0.0,
            "width": 0,
            "height": 0,
            "fps": 0.0,
            "codec": "",
            "bitrate": 0,
        }
        try:
            with self._ffmpeg_sem:
                res = subprocess.run(
                    [
                        self.ffprobe_bin,
                        "-v",
                        "quiet",
                        "-print_format",
                        "json",
                        "-show_format",
                        "-show_streams",
                        full_path,
                    ],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=12,
                    creationflags=FFMPEG_FLAGS,
                )
            if res.returncode != 0 or not res.stdout.strip():
                return self._probe_video_via_ffmpeg(full_path)
            data = json.loads(res.stdout)
            fmt = data.get("format") or {}
            info["duration"] = float(fmt.get("duration") or 0)
            info["bitrate"] = int(fmt.get("bit_rate") or 0)
            for st in data.get("streams") or []:
                if st.get("codec_type") == "video":
                    info["width"] = int(st.get("width") or 0)
                    info["height"] = int(st.get("height") or 0)
                    info["codec"] = str(st.get("codec_name") or "")
                    if not info["duration"] and st.get("duration"):
                        try:
                            info["duration"] = float(st["duration"])
                        except Exception:
                            pass
                    rfr = str(st.get("avg_frame_rate") or st.get("r_frame_rate") or "0/1")
                    if "/" in rfr:
                        num, den = rfr.split("/", 1)
                        try:
                            d = float(den)
                            if d > 0:
                                info["fps"] = round(float(num) / d, 2)
                        except Exception:
                            pass
                    rot = 0
                    tags = st.get("tags") or {}
                    if "rotate" in tags:
                        try:
                            rot = int(tags["rotate"])
                        except Exception:
                            rot = 0
                    for sd in st.get("side_data_list") or []:
                        if "rotation" in sd:
                            try:
                                rot = int(sd["rotation"])
                            except Exception:
                                pass
                    if abs(rot) in (90, 270) and info["width"] and info["height"]:
                        info["width"], info["height"] = info["height"], info["width"]
                    break
        except Exception:
            return self._probe_video_via_ffmpeg(full_path)
        return info

    def _generate_video_thumb(self, full_path: str, out_path: Path, duration: float) -> bool:
        if not self.ffmpeg_bin:
            return False
        seek = 0.8
        if duration > 0:
            seek = min(max(0.2, duration * 0.12), max(0.2, duration - 0.2))
        tmp_out = out_path.with_suffix(".tmp.jpg")
        for ss in (seek, 0.0):
            try:
                cmd = [
                    self.ffmpeg_bin,
                    "-y",
                    "-v",
                    "error",
                    "-threads",
                    "1",
                    "-ss",
                    f"{ss:.2f}",
                    "-i",
                    full_path,
                    "-an",
                    "-sn",
                    "-dn",
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale='min(420,iw)':-2",
                    "-q:v",
                    "5",
                    str(tmp_out),
                ]
                with self._ffmpeg_sem:
                    res = subprocess.run(cmd, capture_output=True, timeout=18, creationflags=FFMPEG_FLAGS)
                if res.returncode == 0 and tmp_out.exists() and tmp_out.stat().st_size > 0:
                    os.replace(tmp_out, out_path)
                    return True
            except Exception:
                pass
            finally:
                if tmp_out.exists():
                    try:
                        tmp_out.unlink()
                    except OSError:
                        pass
        return False

    def _inspect_and_thumb_image(self, full_path: str, out_path: Path) -> Dict[str, Any]:
        info = {
            "duration": 0.0,
            "width": 0,
            "height": 0,
            "fps": 0.0,
            "codec": os.path.splitext(full_path)[1].lstrip(".").lower(),
            "bitrate": 0,
        }
        try:
            with Image.open(full_path) as img:
                img = ImageOps.exif_transpose(img)
                info["width"], info["height"] = img.size
                if img.mode != "RGB":
                    img = img.convert("RGB")
                thumb = img.copy()
                thumb.thumbnail((420, 420), Image.Resampling.LANCZOS)
                tmp_out = out_path.with_suffix(".tmp.jpg")
                thumb.save(tmp_out, format="JPEG", quality=82)
                os.replace(tmp_out, out_path)
        except Exception:
            pass
        return info

    def ensure_media_info(self, full_path: str, generate_thumb: bool = True) -> Dict[str, Any]:
        pk = norm_path(full_path)
        with self._get_file_lock(pk):
            st = os.stat(full_path)
            mtime = st.st_mtime
            size = st.st_size

            cached = self.db.get_media_cache_map([full_path]).get(pk)
            thumb_name = self._thumb_filename(full_path, mtime, size)
            thumb_path = self.thumb_dir / thumb_name

            if (
                cached
                and abs(cached["mtime"] - mtime) < 1e-3
                and cached["size"] == size
                and (not generate_thumb or (cached["thumb_file"] and (self.thumb_dir / cached["thumb_file"]).exists()))
            ):
                return cached

            kind = media_kind(full_path)
            if kind == "video":
                info = self._probe_video(full_path)
                if generate_thumb:
                    ok = self._generate_video_thumb(full_path, thumb_path, info["duration"])
                    info["thumb_file"] = thumb_name if ok else ""
                else:
                    info["thumb_file"] = thumb_name if thumb_path.exists() else ""
            elif kind == "image":
                info = self._inspect_and_thumb_image(full_path, thumb_path)
                info["thumb_file"] = thumb_name if thumb_path.exists() else ""
            else:
                info = {
                    "duration": 0.0,
                    "width": 0,
                    "height": 0,
                    "fps": 0.0,
                    "codec": "",
                    "bitrate": 0,
                    "thumb_file": "",
                }

            info["mtime"] = mtime
            info["size"] = size
            self.db.upsert_media_cache(full_path, info)
            return info

    def schedule_background_inspect(self, full_path: str) -> None:
        pk = norm_path(full_path)
        with self._inflight_lock:
            if pk in self._inflight:
                return
            self._inflight.add(pk)

        def _worker() -> None:
            try:
                self._yield_for_playback()
                if os.path.isfile(full_path):
                    self.ensure_media_info(full_path, generate_thumb=True)
            except Exception:
                pass
            finally:
                with self._inflight_lock:
                    self._inflight.discard(pk)

        self._pool.submit(_worker)

    def get_or_build_thumb(self, full_path: str) -> Optional[Path]:
        if not os.path.isfile(full_path):
            return None
        info = self.ensure_media_info(full_path, generate_thumb=True)
        tf = info.get("thumb_file")
        if tf:
            tp = self.thumb_dir / tf
            if tp.exists():
                return tp
        return None
