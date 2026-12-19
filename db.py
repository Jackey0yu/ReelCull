"""SQLite metadata store for Video Asset Manager."""

import json
import os
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_TAGS = [
    ("精选", "#10b981"),
    ("A-Roll", "#3b82f6"),
    ("B-Roll", "#6366f1"),
    ("空镜", "#06b6d4"),
    ("待剪辑", "#f59e0b"),
    ("已发布", "#8b5cf6"),
    ("备选", "#64748b"),
    ("废片", "#ef4444"),
]


def norm_path(path: str) -> str:
    return os.path.normcase(os.path.normpath(os.path.abspath(path)))


class AssetDB:
    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock:
            cur = self._conn.cursor()
            cur.executescript(
                """
                PRAGMA journal_mode=WAL;

                CREATE TABLE IF NOT EXISTS assets (
                    path_key TEXT PRIMARY KEY,
                    full_path TEXT NOT NULL,
                    rating INTEGER NOT NULL DEFAULT 0,
                    color_label TEXT NOT NULL DEFAULT '',
                    favorite INTEGER NOT NULL DEFAULT 0,
                    notes TEXT NOT NULL DEFAULT '',
                    tags_json TEXT NOT NULL DEFAULT '[]',
                    updated_at REAL NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS media_cache (
                    path_key TEXT PRIMARY KEY,
                    mtime REAL NOT NULL,
                    size INTEGER NOT NULL,
                    duration REAL NOT NULL DEFAULT 0,
                    width INTEGER NOT NULL DEFAULT 0,
                    height INTEGER NOT NULL DEFAULT 0,
                    fps REAL NOT NULL DEFAULT 0,
                    codec TEXT NOT NULL DEFAULT '',
                    bitrate INTEGER NOT NULL DEFAULT 0,
                    thumb_file TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS tag_catalog (
                    name TEXT PRIMARY KEY,
                    color TEXT NOT NULL DEFAULT '#6366f1',
                    created_at REAL NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS bookmarks (
                    path_key TEXT PRIMARY KEY,
                    full_path TEXT NOT NULL,
                    label TEXT NOT NULL,
                    sort_order INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS op_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    op_type TEXT NOT NULL,
                    description TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at REAL NOT NULL,
                    undone INTEGER NOT NULL DEFAULT 0
                );

                CREATE TABLE IF NOT EXISTS app_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL DEFAULT ''
                );
                """
            )
            now = time.time()
            for name, color in DEFAULT_TAGS:
                cur.execute(
                    "INSERT OR IGNORE INTO tag_catalog (name, color, created_at) VALUES (?, ?, ?)",
                    (name, color, now),
                )
            self._conn.commit()

    def ensure_bookmark(self, full_path: str, label: Optional[str] = None) -> None:
        p = os.path.normpath(os.path.abspath(full_path))
        pk = norm_path(p)
        lbl = (label or "").strip() or os.path.basename(p) or p
        with self._lock:
            cur = self._conn.cursor()
            cur.execute("SELECT 1 FROM bookmarks WHERE path_key = ?", (pk,))
            if cur.fetchone():
                return
            cur.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM bookmarks")
            order = cur.fetchone()[0]
            cur.execute(
                "INSERT INTO bookmarks (path_key, full_path, label, sort_order) VALUES (?, ?, ?, ?)",
                (pk, p, lbl, order),
            )
            self._conn.commit()

    def upsert_bookmark(self, full_path: str, label: Optional[str] = None) -> None:
        p = os.path.normpath(os.path.abspath(full_path))
        pk = norm_path(p)
        lbl = (label or "").strip() or os.path.basename(p) or p
        with self._lock:
            cur = self._conn.cursor()
            cur.execute("SELECT 1 FROM bookmarks WHERE path_key = ?", (pk,))
            if cur.fetchone():
                if (label or "").strip():
                    cur.execute("UPDATE bookmarks SET full_path = ?, label = ? WHERE path_key = ?", (p, lbl, pk))
                    self._conn.commit()
                return
            cur.execute("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM bookmarks")
            order = cur.fetchone()[0]
            cur.execute(
                "INSERT INTO bookmarks (path_key, full_path, label, sort_order) VALUES (?, ?, ?, ?)",
                (pk, p, lbl, order),
            )
            self._conn.commit()

    def remove_bookmark(self, full_path: str) -> None:
        pk = norm_path(full_path)
        with self._lock:
            self._conn.execute("DELETE FROM bookmarks WHERE path_key = ?", (pk,))
            self._conn.commit()

    def list_bookmarks(self) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT full_path, label, sort_order FROM bookmarks ORDER BY sort_order ASC, label ASC"
            ).fetchall()
        result = []
        for r in rows:
            result.append(
                {
                    "path": r["full_path"],
                    "label": r["label"],
                    "exists": os.path.isdir(r["full_path"]),
                }
            )
        return result

    def list_tags(self) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT name, color FROM tag_catalog ORDER BY created_at ASC, name ASC"
            ).fetchall()
            # Also count usage across assets
            asset_rows = self._conn.execute("SELECT tags_json FROM assets").fetchall()
        counts: Dict[str, int] = {}
        for ar in asset_rows:
            try:
                for t in json.loads(ar["tags_json"] or "[]"):
                    counts[t] = counts.get(t, 0) + 1
            except Exception:
                pass
        return [{"name": r["name"], "color": r["color"], "count": counts.get(r["name"], 0)} for r in rows]

    def add_tag(self, name: str, color: str = "#6366f1") -> Dict[str, Any]:
        clean = name.strip()
        if not clean:
            raise ValueError("标签名称不能为空")
        with self._lock:
            self._conn.execute(
                "INSERT OR REPLACE INTO tag_catalog (name, color, created_at) VALUES (?, ?, COALESCE((SELECT created_at FROM tag_catalog WHERE name = ?), ?))",
                (clean, color, clean, time.time()),
            )
            self._conn.commit()
        return {"name": clean, "color": color}

    def delete_tag(self, name: str) -> None:
        clean = name.strip()
        with self._lock:
            self._conn.execute("DELETE FROM tag_catalog WHERE name = ?", (clean,))
            rows = self._conn.execute("SELECT path_key, tags_json FROM assets").fetchall()
            for r in rows:
                try:
                    tags = json.loads(r["tags_json"] or "[]")
                except Exception:
                    tags = []
                if clean in tags:
                    tags = [t for t in tags if t != clean]
                    self._conn.execute(
                        "UPDATE assets SET tags_json = ?, updated_at = ? WHERE path_key = ?",
                        (json.dumps(tags, ensure_ascii=False), time.time(), r["path_key"]),
                    )
            self._conn.commit()

    def get_assets_map(self, paths: List[str]) -> Dict[str, Dict[str, Any]]:
        if not paths:
            return {}
        keys = [norm_path(p) for p in paths]
        out: Dict[str, Dict[str, Any]] = {}
        with self._lock:
            # Query in chunks of 500 to avoid SQLite parameter limits
            for i in range(0, len(keys), 500):
                chunk = keys[i : i + 500]
                placeholders = ",".join("?" * len(chunk))
                rows = self._conn.execute(
                    f"SELECT * FROM assets WHERE path_key IN ({placeholders})", chunk
                ).fetchall()
                for r in rows:
                    try:
                        tags = json.loads(r["tags_json"] or "[]")
                    except Exception:
                        tags = []
                    out[r["path_key"]] = {
                        "rating": r["rating"],
                        "color_label": r["color_label"],
                        "favorite": bool(r["favorite"]),
                        "notes": r["notes"],
                        "tags": tags,
                    }
        return out

    def update_asset_meta(
        self,
        full_path: str,
        rating: Optional[int] = None,
        color_label: Optional[str] = None,
        favorite: Optional[bool] = None,
        notes: Optional[str] = None,
        tags: Optional[List[str]] = None,
        add_tags: Optional[List[str]] = None,
        remove_tags: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        p = os.path.normpath(os.path.abspath(full_path))
        pk = norm_path(p)
        now = time.time()
        with self._lock:
            row = self._conn.execute("SELECT * FROM assets WHERE path_key = ?", (pk,)).fetchone()
            cur_rating = row["rating"] if row else 0
            cur_color = row["color_label"] if row else ""
            cur_fav = bool(row["favorite"]) if row else False
            cur_notes = row["notes"] if row else ""
            try:
                cur_tags = json.loads(row["tags_json"] or "[]") if row else []
            except Exception:
                cur_tags = []

            if rating is not None:
                cur_rating = max(0, min(5, int(rating)))
            if color_label is not None:
                cur_color = str(color_label).strip()
            if favorite is not None:
                cur_fav = bool(favorite)
            if notes is not None:
                cur_notes = str(notes)
            if tags is not None:
                cur_tags = []
                for t in tags:
                    t = str(t).strip()
                    if t and t not in cur_tags:
                        cur_tags.append(t)
            if add_tags:
                for t in add_tags:
                    t = str(t).strip()
                    if t and t not in cur_tags:
                        cur_tags.append(t)
                        self._conn.execute(
                            "INSERT OR IGNORE INTO tag_catalog (name, color, created_at) VALUES (?, ?, ?)",
                            (t, "#6366f1", now),
                        )
            if remove_tags:
                rm = {str(t).strip() for t in remove_tags}
                cur_tags = [t for t in cur_tags if t not in rm]

            # Ensure all assigned tags exist in catalog
            for t in cur_tags:
                self._conn.execute(
                    "INSERT OR IGNORE INTO tag_catalog (name, color, created_at) VALUES (?, ?, ?)",
                    (t, "#6366f1", now),
                )

            self._conn.execute(
                """
                INSERT INTO assets (path_key, full_path, rating, color_label, favorite, notes, tags_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(path_key) DO UPDATE SET
                    full_path=excluded.full_path,
                    rating=excluded.rating,
                    color_label=excluded.color_label,
                    favorite=excluded.favorite,
                    notes=excluded.notes,
                    tags_json=excluded.tags_json,
                    updated_at=excluded.updated_at
                """,
                (pk, p, cur_rating, cur_color, 1 if cur_fav else 0, cur_notes, json.dumps(cur_tags, ensure_ascii=False), now),
            )
            self._conn.commit()
        return {
            "path": p,
            "rating": cur_rating,
            "color_label": cur_color,
            "favorite": cur_fav,
            "notes": cur_notes,
            "tags": cur_tags,
        }

    def move_path_records(self, old_path: str, new_path: str) -> None:
        old_pk = norm_path(old_path)
        new_p = os.path.normpath(os.path.abspath(new_path))
        new_pk = norm_path(new_p)
        if old_pk == new_pk:
            return
        with self._lock:
            row = self._conn.execute("SELECT * FROM assets WHERE path_key = ?", (old_pk,)).fetchone()
            if row:
                self._conn.execute("DELETE FROM assets WHERE path_key = ?", (new_pk,))
                self._conn.execute(
                    "UPDATE assets SET path_key = ?, full_path = ?, updated_at = ? WHERE path_key = ?",
                    (new_pk, new_p, time.time(), old_pk),
                )
            crow = self._conn.execute("SELECT * FROM media_cache WHERE path_key = ?", (old_pk,)).fetchone()
            if crow:
                self._conn.execute("DELETE FROM media_cache WHERE path_key = ?", (new_pk,))
                self._conn.execute(
                    "UPDATE media_cache SET path_key = ? WHERE path_key = ?",
                    (new_pk, old_pk),
                )
            self._conn.commit()

    def delete_path_records(self, full_path: str) -> None:
        pk = norm_path(full_path)
        with self._lock:
            self._conn.execute("DELETE FROM assets WHERE path_key = ?", (pk,))
            self._conn.execute("DELETE FROM media_cache WHERE path_key = ?", (pk,))
            self._conn.commit()

    def get_media_cache_map(self, paths: List[str]) -> Dict[str, Dict[str, Any]]:
        if not paths:
            return {}
        keys = [norm_path(p) for p in paths]
        out: Dict[str, Dict[str, Any]] = {}
        with self._lock:
            for i in range(0, len(keys), 500):
                chunk = keys[i : i + 500]
                placeholders = ",".join("?" * len(chunk))
                rows = self._conn.execute(
                    f"SELECT * FROM media_cache WHERE path_key IN ({placeholders})", chunk
                ).fetchall()
                for r in rows:
                    out[r["path_key"]] = dict(r)
        return out

    def upsert_media_cache(self, full_path: str, data: Dict[str, Any]) -> None:
        pk = norm_path(full_path)
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO media_cache (path_key, mtime, size, duration, width, height, fps, codec, bitrate, thumb_file)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(path_key) DO UPDATE SET
                    mtime=excluded.mtime,
                    size=excluded.size,
                    duration=excluded.duration,
                    width=excluded.width,
                    height=excluded.height,
                    fps=excluded.fps,
                    codec=excluded.codec,
                    bitrate=excluded.bitrate,
                    thumb_file=excluded.thumb_file
                """,
                (
                    pk,
                    float(data.get("mtime", 0)),
                    int(data.get("size", 0)),
                    float(data.get("duration", 0)),
                    int(data.get("width", 0)),
                    int(data.get("height", 0)),
                    float(data.get("fps", 0)),
                    str(data.get("codec", "")),
                    int(data.get("bitrate", 0)),
                    str(data.get("thumb_file", "")),
                ),
            )
            self._conn.commit()

    def record_operation(self, op_type: str, description: str, payload: Any) -> int:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO op_history (op_type, description, payload_json, created_at, undone) VALUES (?, ?, ?, ?, 0)",
                (op_type, description, json.dumps(payload, ensure_ascii=False), time.time()),
            )
            self._conn.commit()
            return int(cur.lastrowid)

    def get_last_undoable_op(self) -> Optional[Dict[str, Any]]:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM op_history WHERE undone = 0 ORDER BY id DESC LIMIT 1"
            ).fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "op_type": row["op_type"],
            "description": row["description"],
            "payload": json.loads(row["payload_json"]),
            "created_at": row["created_at"],
        }

    def mark_op_undone(self, op_id: int) -> None:
        with self._lock:
            self._conn.execute("UPDATE op_history SET undone = 1 WHERE id = ?", (op_id,))
            self._conn.commit()

    def list_recent_ops(self, limit: int = 10) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT id, op_type, description, created_at, undone FROM op_history ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]

    def get_setting(self, key: str, default: str = "") -> str:
        with self._lock:
            row = self._conn.execute("SELECT value FROM app_settings WHERE key = ?", (key,)).fetchone()
        return str(row["value"]) if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                (key, str(value)),
            )
            self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()
