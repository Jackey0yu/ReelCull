/* ReelCull - Frontend Application */

const { t, getLang, setLang, applyStaticI18n, displayTag, displayBookmark, displayDrive } = window.ReelI18n;

const state = {
  currentFolder: "",
  breadcrumbs: [],
  subfolders: [],
  drives: [],
  bookmarks: [],
  tags: [],
  assets: [],
  filteredAssets: [],
  selectedPaths: new Set(),
  activePath: null,
  lastClickedIndex: -1,
  lastUndo: null,
  treeCache: new Map(), // path -> children[]
  expandedDirs: new Set(),
  filters: {
    search: "",
    kind: "all",
    recursive: false,
    favOnly: false,
    rating: "all",
    orientation: "all",
    duration: "all",
    color: "",
    tag: "",
  },
  sortBy: "name",
  sortDir: "asc",
  viewMode: "grid",
  playbackSpeed: 1,
  lightboxOpen: false,
  probeTimer: null,
  lastFilmstripSig: "",
  appInfo: {
    name: "ReelCull",
    display_name: "ReelCull 视频素材管理器",
    version: "1.1.0",
    description: "Free Windows footage culling app: hover to preview, WASD + 1-5 to rate and organize clips. 免费开源视频素材审片工具。",
    author: "Jackey0yu",
    copyright: "Copyright (c) 2026 Jackey0yu",
    license: "MIT",
    repo_url: "https://github.com/Jackey0yu/ReelCull",
    releases_url: "https://github.com/Jackey0yu/ReelCull/releases",
    issues_url: "https://github.com/Jackey0yu/ReelCull/issues",
  },
  layout: {
    sidebarW: 256,
    inspectorW: 440,
    previewH: 360,
    filmstripH: 102,
    viewMode: "grid", // grid | list | gallery
    sortBy: "name",
    sortDir: "asc",
    inspZoom: 100,
    inspFit: "contain", // contain | cover
    galZoom: 100,
    galFit: "contain", // contain | cover | natural
    galLoop: true,
    lbMode: "maximized", // maximized | floating
    lbW: 1040,
    lbH: 760,
    lbLeft: null,
    lbTop: null,
    lbZoom: 100,
    lbFit: "contain", // contain | cover | natural
  },
};

const LAYOUT_STORAGE_KEY = "reelcull_layout_v1";

function loadLayoutPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_STORAGE_KEY) || "null");
    if (saved && typeof saved === "object") {
      Object.assign(state.layout, saved);
    }
  } catch {
    // ignore storage errors
  }
  if (["grid", "list", "gallery"].includes(state.layout.viewMode)) {
    state.viewMode = state.layout.viewMode;
  }
  if (["name", "mtime", "ctime", "size", "duration", "rating", "color_label", "kind"].includes(state.layout.sortBy)) {
    state.sortBy = state.layout.sortBy;
  }
  if (["asc", "desc"].includes(state.layout.sortDir)) {
    state.sortDir = state.layout.sortDir;
  }
  applyLayoutVars();
  applyInspMediaSizing();
  applyGalleryMediaSizing();
  applyLightboxWindowGeometry();
  applyLightboxMediaSizing();
  document.querySelectorAll("#view-mode button").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === state.viewMode);
  });
  if ($("sel-sort-by")) $("sel-sort-by").value = state.sortBy;
  if ($("btn-sort-dir")) $("btn-sort-dir").textContent = state.sortDir === "asc" ? "↑" : "↓";
}

function saveLayoutPrefs() {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(state.layout));
  } catch {
    // ignore storage errors
  }
}

function applyLayoutVars() {
  const maxInsp = Math.max(360, Math.floor(window.innerWidth * 0.75));
  const maxSide = Math.max(220, Math.floor(window.innerWidth * 0.35));
  const maxPrev = Math.max(240, Math.floor(window.innerHeight * 0.8));

  state.layout.sidebarW = Math.max(180, Math.min(maxSide, Number(state.layout.sidebarW) || 256));
  state.layout.inspectorW = Math.max(320, Math.min(maxInsp, Number(state.layout.inspectorW) || 440));
  state.layout.previewH = Math.max(160, Math.min(maxPrev, Number(state.layout.previewH) || 360));
  state.layout.filmstripH = Math.max(76, Math.min(170, Number(state.layout.filmstripH) || 102));

  document.documentElement.style.setProperty("--sidebar-w", `${state.layout.sidebarW}px`);
  document.documentElement.style.setProperty("--inspector-w", `${state.layout.inspectorW}px`);
  document.documentElement.style.setProperty("--preview-h", `${state.layout.previewH}px`);
  document.documentElement.style.setProperty("--filmstrip-h", `${state.layout.filmstripH}px`);
}

function applyGalleryMediaSizing() {
  const zoom = Math.max(40, Math.min(250, Number(state.layout.galZoom) || 100));
  state.layout.galZoom = zoom;
  const fit = ["contain", "cover", "natural"].includes(state.layout.galFit) ? state.layout.galFit : "contain";
  state.layout.galFit = fit;

  for (const el of [$("gallery-video"), $("gallery-image")]) {
    if (!el) continue;
    el.classList.toggle("fit-cover", fit === "cover");
    el.classList.toggle("fit-natural", fit === "natural");
    if (fit === "natural") {
      el.style.width = "";
      el.style.height = "";
      el.style.maxWidth = "none";
      el.style.maxHeight = "none";
      el.style.transform = zoom === 100 ? "" : `scale(${zoom / 100})`;
    } else if (fit === "cover") {
      el.style.transform = "";
      el.style.width = `${zoom}%`;
      el.style.height = `${zoom}%`;
      el.style.maxWidth = "none";
      el.style.maxHeight = "none";
    } else {
      el.style.transform = "";
      if (zoom === 100) {
        el.style.width = "";
        el.style.height = "";
        el.style.maxWidth = "100%";
        el.style.maxHeight = "100%";
      } else {
        el.style.width = `${zoom}%`;
        el.style.height = `${zoom}%`;
        el.style.maxWidth = "none";
        el.style.maxHeight = "none";
      }
    }
  }
  const slider = $("gal-zoom-slider");
  if (slider) slider.value = String(zoom);
  const resetBtn = $("btn-gal-zoom-reset");
  if (resetBtn) resetBtn.textContent = `${zoom}%`;
  const fitBtn = $("btn-gal-fit");
  if (fitBtn) {
    fitBtn.textContent = {
      contain: t("gal.fitContain"),
      cover: t("gal.fitCover"),
      natural: t("gal.fitNatural"),
    }[fit];
  }
}

function applyInspMediaSizing() {
  const zoom = Math.max(50, Math.min(250, Number(state.layout.inspZoom) || 100));
  state.layout.inspZoom = zoom;
  const fit = state.layout.inspFit === "cover" ? "cover" : "contain";

  for (const el of [$("insp-video"), $("insp-image")]) {
    el.classList.toggle("fit-cover", fit === "cover");
    if (zoom === 100) {
      el.style.width = "100%";
      el.style.height = "100%";
      el.style.maxWidth = "100%";
      el.style.maxHeight = "100%";
    } else {
      el.style.width = `${zoom}%`;
      el.style.height = `${zoom}%`;
      el.style.maxWidth = "none";
      el.style.maxHeight = "none";
    }
  }
  const slider = $("insp-zoom-slider");
  if (slider) slider.value = String(zoom);
  const valBtn = $("btn-insp-zoom-reset");
  if (valBtn) valBtn.textContent = `${zoom}%`;
  const fitBtn = $("btn-insp-fit");
  if (fitBtn) fitBtn.textContent = fit === "cover" ? t("gal.fitCover") : t("gal.fitContain");
}

function applyLightboxWindowGeometry() {
  const win = $("lb-window");
  const modeBtn = $("btn-lb-win-mode");
  if (!win) return;
  const isMax = state.layout.lbMode !== "floating";
  win.classList.toggle("maximized", isMax);
  win.classList.toggle("floating", !isMax);
  document.body.classList.toggle("lb-max-open", state.lightboxOpen && isMax);
  if (modeBtn) {
    modeBtn.textContent = isMax ? t("lb.winFloating") : t("lb.winMaximized");
  }
  if (!isMax) {
    const w = Math.max(480, Math.min(window.innerWidth - 24, Number(state.layout.lbW) || Math.round(window.innerWidth * 0.82)));
    const h = Math.max(360, Math.min(window.innerHeight - 24, Number(state.layout.lbH) || Math.round(window.innerHeight * 0.85)));
    let left = state.layout.lbLeft;
    let top = state.layout.lbTop;
    if (left === null || left === undefined || isNaN(left)) left = Math.round((window.innerWidth - w) / 2);
    if (top === null || top === undefined || isNaN(top)) top = Math.round((window.innerHeight - h) / 2);
    left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
    top = Math.max(8, Math.min(window.innerHeight - h - 8, top));
    state.layout.lbW = w;
    state.layout.lbH = h;
    state.layout.lbLeft = left;
    state.layout.lbTop = top;
    win.style.width = `${w}px`;
    win.style.height = `${h}px`;
    win.style.left = `${left}px`;
    win.style.top = `${top}px`;
  }
}

function applyLightboxMediaSizing() {
  const zoom = Math.max(30, Math.min(300, Number(state.layout.lbZoom) || 100));
  state.layout.lbZoom = zoom;
  const fit = ["contain", "cover", "natural"].includes(state.layout.lbFit) ? state.layout.lbFit : "contain";
  state.layout.lbFit = fit;

  for (const el of [$("lb-video"), $("lb-image")]) {
    el.classList.toggle("fit-cover", fit === "cover");
    el.classList.toggle("fit-natural", fit === "natural");
    if (fit === "natural") {
      el.style.width = "";
      el.style.height = "";
      el.style.maxWidth = "none";
      el.style.maxHeight = "none";
      el.style.transform = zoom === 100 ? "" : `scale(${zoom / 100})`;
    } else if (fit === "cover") {
      el.style.transform = "";
      el.style.width = `${zoom}%`;
      el.style.height = `${zoom}%`;
      el.style.maxWidth = "none";
      el.style.maxHeight = "none";
    } else {
      el.style.transform = "";
      if (zoom === 100) {
        el.style.width = "";
        el.style.height = "";
        el.style.maxWidth = "100%";
        el.style.maxHeight = "100%";
      } else {
        el.style.width = `${zoom}%`;
        el.style.height = `${zoom}%`;
        el.style.maxWidth = "none";
        el.style.maxHeight = "none";
      }
    }
  }

  const slider = $("lb-zoom-slider");
  if (slider) slider.value = String(zoom);
  const resetBtn = $("btn-lb-zoom-reset");
  if (resetBtn) resetBtn.textContent = `${zoom}%`;
  const fitBtn = $("btn-lb-fit-mode");
  if (fitBtn) {
    fitBtn.textContent = {
      contain: t("lb.fitContain"),
      cover: t("lb.fitCover"),
      natural: t("lb.fitNatural"),
    }[fit];
  }
}

const COLOR_ORDER = { "": 0, red: 1, orange: 2, yellow: 3, green: 4, blue: 5, purple: 6 };
const COLOR_HEX = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#eab308",
  green: "#10b981",
  blue: "#3b82f6",
  purple: "#a855f7",
};

function getColorDesc(color) {
  if (!color || !COLOR_HEX[color]) return "";
  return t(`color.${color}Desc`);
}

function applyLanguageUI() {
  applyStaticI18n();
  document.title = `${t("app.displayName")} v${state.appInfo.version}`;
  applyInspMediaSizing();
  applyGalleryMediaSizing();
  applyLightboxWindowGeometry();
  applyLightboxMediaSizing();
  updateUndoButton();
  renderBookmarks();
  renderTagFilterList();
  renderFolderTree();
  renderSubfoldersStrip();
  applyFiltersAndRender();
  renderInspectorMetaOnly();
  if (state.lightboxOpen) renderLightbox();
}

const $ = (id) => document.getElementById(id);

function normKey(p) {
  return (p || "").replace(/\//g, "\\").replace(/\\+$/, (m, offset) => (offset <= 2 ? "\\" : "")).toLowerCase();
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDuration(sec) {
  if (!sec || sec <= 0) return "";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function formatDate(ts) {
  if (!ts) return "-";
  const d = new Date(ts * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function resBadge(asset) {
  if (!asset.width || !asset.height) return "";
  const maxDim = Math.max(asset.width, asset.height);
  if (maxDim >= 3800) return "4K";
  if (maxDim >= 2500) return "2K";
  if (maxDim >= 1800) return "1080P";
  if (maxDim >= 1200) return "720P";
  return `${asset.width}×${asset.height}`;
}

function mediaUrl(path) {
  return `/api/media?path=${encodeURIComponent(path)}`;
}

function thumbUrl(path, mtime) {
  return `/api/thumb?path=${encodeURIComponent(path)}&v=${Math.floor(mtime || 0)}`;
}

function toast(msg, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  $("toast-container").appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3000);
}

async function api(url, opts = {}) {
  const init = { ...opts };
  if (init.body && typeof init.body !== "string") {
    init.headers = { "Content-Type": "application/json", ...(init.headers || {}) };
    init.body = JSON.stringify(init.body);
  }
  const resp = await fetch(url, init);
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || t("err.requestFailed", { status: resp.status }));
  }
  return data;
}

/* ==================== Bootstrap & Folder Navigation ==================== */

async function bootstrap() {
  try {
    const data = await api("/api/bootstrap");
    if (data.app) {
      state.appInfo = { ...state.appInfo, ...data.app };
      const vb = $("app-version-badge");
      if (vb) vb.textContent = `v${state.appInfo.version}`;
      document.title = `${t("app.displayName")} v${state.appInfo.version}`;
    }
    state.drives = data.drives || [];
    state.bookmarks = data.bookmarks || [];
    state.tags = data.tags || [];
    state.lastUndo = data.last_undo || null;
    updateUndoButton();
    renderBookmarks();
    renderTagFilterList();
    renderFolderTree();
    await openFolder(data.default_folder);
  } catch (err) {
    toast(t("toast.initFail", { err: err.message }), "error");
  }
}

async function expandAncestorsInTree(folderPath) {
  // Build ancestor chain from breadcrumbs
  for (let i = 0; i < state.breadcrumbs.length; i++) {
    const p = state.breadcrumbs[i].path;
    const key = normKey(p);
    state.expandedDirs.add(key);
    if (!state.treeCache.has(key)) {
      try {
        const res = await api(`/api/fs/children?path=${encodeURIComponent(p)}`);
        state.treeCache.set(key, res.children || []);
      } catch {
        state.treeCache.set(key, []);
      }
    }
  }
  renderFolderTree();
  const activeRow = $("folder-tree").querySelector(".tree-row.active");
  if (activeRow) {
    activeRow.scrollIntoView({ block: "center" });
  }
}

async function openFolder(folderPath, preserveSelection = false) {
  if (state.probeTimer) {
    clearTimeout(state.probeTimer);
    state.probeTimer = null;
  }
  try {
    const rec = state.filters.recursive ? "1" : "0";
    const data = await api(`/api/assets?path=${encodeURIComponent(folderPath)}&recursive=${rec}`);
    state.currentFolder = data.folder;
    state.breadcrumbs = data.breadcrumbs || [];
    state.subfolders = data.subfolders || [];
    state.assets = data.assets || [];

    // Update tree cache for this folder
    state.treeCache.set(normKey(state.currentFolder), state.subfolders);

    if (!preserveSelection) {
      state.selectedPaths.clear();
      state.activePath = null;
      state.lastClickedIndex = -1;
    } else {
      const existing = new Set(state.assets.map((a) => a.path));
      for (const p of [...state.selectedPaths]) {
        if (!existing.has(p)) state.selectedPaths.delete(p);
      }
      if (state.activePath && !existing.has(state.activePath)) {
        state.activePath = null;
      }
    }

    renderBreadcrumbs();
    renderBookmarks();
    renderSubfoldersStrip();
    applyFiltersAndRender();
    renderInspector();
    expandAncestorsInTree(state.currentFolder);

    // If background ffprobe is still running for large folders, refresh metadata once ready
    if (data.pending_probe > 0) {
      state.probeTimer = setTimeout(() => {
        refreshMetadataQuietly();
      }, 2200);
    }
  } catch (err) {
    toast(t("toast.openFolderFail", { err: err.message }), "error");
  }
}

async function refreshMetadataQuietly() {
  if (!state.currentFolder) return;
  // Never interrupt or re-render while watching in Lightbox
  if (state.lightboxOpen) {
    state.probeTimer = setTimeout(() => refreshMetadataQuietly(), 3500);
    return;
  }
  try {
    const rec = state.filters.recursive ? "1" : "0";
    const data = await api(`/api/assets?path=${encodeURIComponent(state.currentFolder)}&recursive=${rec}`);
    if (normKey(data.folder) !== normKey(state.currentFolder)) return;

    // Update metadata fields in-place without tearing down existing DOM cards / video players
    const byPath = new Map((data.assets || []).map((a) => [a.path, a]));
    for (const a of state.assets) {
      const fresh = byPath.get(a.path);
      if (fresh) {
        a.duration = fresh.duration;
        a.width = fresh.width;
        a.height = fresh.height;
        a.fps = fresh.fps;
        a.codec = fresh.codec;
        a.bitrate = fresh.bitrate;
        a.orientation = fresh.orientation;
        a.thumb_ready = fresh.thumb_ready;
      }
    }
    patchVisibleCardMetadata();
    if (state.activePath) renderInspectorMetaOnly();
    if (data.pending_probe > 0) {
      state.probeTimer = setTimeout(() => refreshMetadataQuietly(), 3500);
    }
  } catch {
    // ignore background refresh errors
  }
}

function patchVisibleCardMetadata() {
  const byPath = new Map(state.assets.map((a) => [a.path, a]));
  document.querySelectorAll("#assets-container .asset-card").forEach((card) => {
    const a = byPath.get(card.dataset.path);
    if (!a) return;
    const rb = resBadge(a);
    const tr = card.querySelector(".card-top-right");
    if (tr && rb && !tr.textContent.trim()) {
      tr.innerHTML = `<span class="badge-dark">${escapeHtml(rb)}</span>`;
    }
    if (a.kind === "video" && a.duration > 0) {
      const durText = formatDuration(a.duration);
      let durEl = card.querySelector(".card-duration");
      if (!durEl && durText) {
        durEl = document.createElement("span");
        durEl.className = "badge-dark card-duration";
        card.querySelector(".card-thumb-wrap")?.appendChild(durEl);
      }
      if (durEl && durEl.textContent !== durText) durEl.textContent = durText;
    }
  });
}

/* ==================== Sidebar: Bookmarks, Folder Tree, Tags ==================== */

function renderBreadcrumbs() {
  const wrap = $("breadcrumbs");
  wrap.innerHTML = "";
  state.breadcrumbs.forEach((c, idx) => {
    if (idx > 0) {
      const sep = document.createElement("span");
      sep.className = "crumb-sep";
      sep.textContent = "›";
      wrap.appendChild(sep);
    }
    const btn = document.createElement("button");
    btn.className = `crumb-btn ${idx === state.breadcrumbs.length - 1 ? "current" : ""}`;
    btn.textContent = c.name;
    btn.title = c.path;
    btn.onclick = () => openFolder(c.path);
    attachFolderDropHandlers(btn, c.path);
    wrap.appendChild(btn);
  });
  $("path-input").value = state.currentFolder;
}

function isBookmarked(folderPath) {
  const key = normKey(folderPath);
  return state.bookmarks.some((bm) => normKey(bm.path) === key);
}

function updatePinFolderButton() {
  const btn = $("btn-pin-folder");
  if (!btn) return;
  const pinned = Boolean(state.currentFolder && isBookmarked(state.currentFolder));
  btn.classList.toggle("pinned", pinned);
  btn.title = pinned ? t("topbar.pinnedTip") : t("topbar.pinTip");
}

function renderBookmarks() {
  const list = $("bookmarks-list");
  list.innerHTML = "";
  const curKey = normKey(state.currentFolder);
  for (const bm of state.bookmarks) {
    const row = document.createElement("div");
    row.className = `bookmark-item ${normKey(bm.path) === curKey ? "active" : ""}`;
    row.title = bm.path;
    row.innerHTML = `
      <span>📁</span>
      <span class="bm-label">${escapeHtml(displayBookmark(bm.label))}</span>
      <button class="bm-rm" title="${escapeHtml(t("sidebar.removeBookmarkTip"))}">×</button>
    `;
    row.onclick = (e) => {
      if (e.target.classList.contains("bm-rm")) return;
      openFolder(bm.path);
    };
    row.querySelector(".bm-rm").onclick = async (e) => {
      e.stopPropagation();
      const res = await api("/api/bookmarks", {
        method: "POST",
        body: { action: "remove", path: bm.path },
      });
      state.bookmarks = res.bookmarks || [];
      renderBookmarks();
    };
    attachFolderDropHandlers(row, bm.path);
    list.appendChild(row);
  }
  updatePinFolderButton();
}

function renderFolderTree() {
  const container = $("folder-tree");
  container.innerHTML = "";
  for (const drv of state.drives) {
    container.appendChild(buildTreeNode(drv, true));
  }
}

function buildTreeNode(node, isDrive = false) {
  const wrap = document.createElement("div");
  const key = normKey(node.path);
  const isExpanded = state.expandedDirs.has(key);
  const isActive = key === normKey(state.currentFolder);

  const row = document.createElement("div");
  row.className = `tree-row ${isActive ? "active" : ""}`;
  row.title = node.path;

  const toggle = document.createElement("span");
  toggle.className = "tree-toggle";
  toggle.textContent = node.has_children ? (isExpanded ? "▾" : "▸") : "";
  toggle.onclick = async (e) => {
    e.stopPropagation();
    if (!node.has_children) return;
    if (state.expandedDirs.has(key)) {
      state.expandedDirs.delete(key);
      renderFolderTree();
    } else {
      state.expandedDirs.add(key);
      if (!state.treeCache.has(key)) {
        try {
          const res = await api(`/api/fs/children?path=${encodeURIComponent(node.path)}`);
          state.treeCache.set(key, res.children || []);
        } catch {
          state.treeCache.set(key, []);
        }
      }
      renderFolderTree();
    }
  };

  const icon = document.createElement("span");
  icon.textContent = isDrive ? "💾" : isExpanded ? "📂" : "📁";

  const name = document.createElement("span");
  name.className = "tree-name";
  name.textContent = isDrive ? displayDrive(node.name) : node.name;

  row.appendChild(toggle);
  row.appendChild(icon);
  row.appendChild(name);

  if (node.media_count > 0) {
    const cnt = document.createElement("span");
    cnt.className = "tree-count";
    cnt.textContent = String(node.media_count);
    row.appendChild(cnt);
  }

  row.onclick = () => openFolder(node.path);
  row.oncontextmenu = (e) => {
    e.preventDefault();
    showFolderContextMenu(e.clientX, e.clientY, node.path, node.name);
  };
  attachFolderDropHandlers(row, node.path);
  wrap.appendChild(row);

  if (isExpanded) {
    const children = state.treeCache.get(key) || [];
    if (children.length > 0) {
      const childWrap = document.createElement("div");
      childWrap.className = "tree-children";
      for (const ch of children) {
        childWrap.appendChild(buildTreeNode(ch, false));
      }
      wrap.appendChild(childWrap);
    }
  }
  return wrap;
}

function renderTagFilterList() {
  const list = $("tag-filter-list");
  list.innerHTML = "";
  for (const tag of state.tags) {
    const pill = document.createElement("button");
    pill.className = `tag-pill ${state.filters.tag === tag.name ? "active" : ""}`;
    pill.innerHTML = `
      <span class="tag-dot" style="background:${escapeHtml(tag.color)}"></span>
      <span>${escapeHtml(displayTag(tag.name))}</span>
      <span class="tag-cnt">${tag.count || 0}</span>
    `;
    pill.onclick = () => {
      state.filters.tag = state.filters.tag === tag.name ? "" : tag.name;
      renderTagFilterList();
      applyFiltersAndRender();
    };
    pill.oncontextmenu = async (e) => {
      e.preventDefault();
      if (confirm(t("sidebar.deleteTagConfirm", { name: displayTag(tag.name) }))) {
        const res = await api(`/api/tags?name=${encodeURIComponent(tag.name)}`, { method: "DELETE" });
        state.tags = res.tags || [];
        if (state.filters.tag === tag.name) state.filters.tag = "";
        renderTagFilterList();
        await openFolder(state.currentFolder, true);
      }
    };
    list.appendChild(pill);
  }
}

/* ==================== Drag & Drop onto Folders ==================== */

function attachFolderDropHandlers(el, destFolderPath) {
  el.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    el.classList.add("drop-target");
  });
  el.addEventListener("dragleave", () => {
    el.classList.remove("drop-target");
  });
  el.addEventListener("drop", async (e) => {
    e.preventDefault();
    el.classList.remove("drop-target");
    const raw = e.dataTransfer.getData("application/x-vam-paths");
    if (!raw) return;
    let paths = [];
    try {
      paths = JSON.parse(raw);
    } catch {
      return;
    }
    if (!paths.length) return;
    await executeMove(paths, destFolderPath);
  });
}

/* ==================== Filtering, Sorting & Rendering Assets ==================== */

function hasActiveFilters() {
  const f = state.filters;
  return Boolean(
    f.search ||
      f.kind !== "all" ||
      f.favOnly ||
      f.rating !== "all" ||
      f.orientation !== "all" ||
      f.duration !== "all" ||
      f.color ||
      f.tag
  );
}

function applyFiltersAndRender() {
  const f = state.filters;
  const q = f.search.trim().toLowerCase();

  let list = state.assets.filter((a) => {
    if (f.kind !== "all" && a.kind !== f.kind) return false;
    if (f.favOnly && !a.favorite) return false;
    if (f.color === "none") {
      if (a.color_label) return false;
    } else if (f.color && a.color_label !== f.color) {
      return false;
    }
    if (f.tag && !(a.tags || []).includes(f.tag)) return false;

    if (f.rating === "5" && a.rating < 5) return false;
    if (f.rating === "4" && a.rating < 4) return false;
    if (f.rating === "3" && a.rating < 3) return false;
    if (f.rating === "rated" && a.rating <= 0) return false;
    if (f.rating === "unrated" && a.rating > 0) return false;
    if (f.rating === "unmarked") {
      if (a.rating > 0 || a.color_label || a.favorite || (a.tags && a.tags.length > 0)) return false;
    }

    if (f.orientation !== "all" && a.orientation !== f.orientation) return false;

    if (f.duration !== "all") {
      if (a.kind !== "video") return false;
      if (f.duration === "short" && !(a.duration > 0 && a.duration < 10)) return false;
      if (f.duration === "medium" && !(a.duration >= 10 && a.duration <= 60)) return false;
      if (f.duration === "long" && !(a.duration > 60)) return false;
    }

    if (q) {
      const hay = `${a.name} ${(a.tags || []).join(" ")} ${a.notes || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = state.sortDir === "asc" ? 1 : -1;
  list.sort((a, b) => {
    let cmp = 0;
    switch (state.sortBy) {
      case "name":
        cmp = a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" });
        break;
      case "mtime":
        cmp = (a.mtime || 0) - (b.mtime || 0);
        break;
      case "ctime":
        cmp = (a.ctime || 0) - (b.ctime || 0);
        break;
      case "size":
        cmp = (a.size || 0) - (b.size || 0);
        break;
      case "duration":
        cmp = (a.duration || 0) - (b.duration || 0);
        break;
      case "rating":
        cmp = (a.rating || 0) - (b.rating || 0);
        break;
      case "color_label":
        cmp = (COLOR_ORDER[a.color_label] || 0) - (COLOR_ORDER[b.color_label] || 0);
        break;
      case "kind":
        cmp = a.kind.localeCompare(b.kind);
        break;
    }
    if (cmp === 0) cmp = a.name.localeCompare(b.name, "zh-CN", { numeric: true });
    return cmp * dir;
  });

  state.filteredAssets = list;
  $("btn-reset-filters").classList.toggle("hidden", !hasActiveFilters());

  const totalVideos = list.filter((x) => x.kind === "video").length;
  const totalImages = list.filter((x) => x.kind === "image").length;
  const totalSize = list.reduce((acc, x) => acc + (x.size || 0), 0);
  $("folder-stats").textContent = t("status.stats", {
    shown: list.length,
    total: state.assets.length,
    videos: totalVideos,
    images: totalImages,
    size: formatBytes(totalSize),
  });

  renderAssets();
  updateSelectionBar();
}

function renderSubfoldersStrip() {
  const strip = $("subfolders-strip");
  if (!state.subfolders.length || state.filters.recursive) {
    strip.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }
  strip.classList.remove("hidden");
  strip.innerHTML = "";
  for (const sf of state.subfolders) {
    const chip = document.createElement("div");
    chip.className = "subfolder-chip";
    chip.title = t("subfolder.tip", { path: sf.path });
    chip.innerHTML = `<span>📁</span><span>${escapeHtml(sf.name)}</span>${sf.media_count ? `<span class="tree-count">${sf.media_count}</span>` : ""}`;
    chip.onclick = () => openFolder(sf.path);
    chip.oncontextmenu = (e) => {
      e.preventDefault();
      showFolderContextMenu(e.clientX, e.clientY, sf.path, sf.name);
    };
    attachFolderDropHandlers(chip, sf.path);
    strip.appendChild(chip);
  }
}

function stopGalleryVideo() {
  const gv = $("gallery-video");
  if (!gv) return;
  gv.pause();
  gv.removeAttribute("src");
  gv.dataset.path = "";
  gv.load();
}

function renderGalleryView() {
  const gv = $("gallery-video");
  const gi = $("gallery-image");
  const strip = $("gallery-filmstrip");
  const ctrlPill = $("gal-controls-pill");

  if (!state.filteredAssets.length) {
    stopGalleryVideo();
    gi.classList.add("hidden");
    ctrlPill.classList.add("hidden");
    strip.innerHTML = "";
    return;
  }

  // Ensure an active asset is selected in gallery view
  let active = getActiveAsset();
  if (!active || !state.filteredAssets.some((a) => a.path === active.path)) {
    active = state.filteredAssets[0];
    state.activePath = active.path;
    if (!state.selectedPaths.has(active.path)) {
      state.selectedPaths.clear();
      state.selectedPaths.add(active.path);
    }
    state.lastClickedIndex = 0;
  }

  // Render active stage media (skip if Lightbox is currently open so only 1 decoder runs)
  if (!state.lightboxOpen) {
    if (active.kind === "video") {
      gi.classList.add("hidden");
      gv.classList.remove("hidden");
      ctrlPill.classList.remove("hidden");
      if (!gv.getAttribute("src") || gv.dataset.path !== active.path) {
        gv.dataset.path = active.path;
        gv.src = mediaUrl(active.path);
        gv.loop = state.layout.galLoop !== false;
        gv.playbackRate = state.playbackSpeed;
        gv.volume = Number($("gal-volume").value || 1);
        if ($("chk-auto-play").checked) {
          gv.play().catch(() => {});
        }
      }
      $("btn-gal-speed").textContent = `${state.playbackSpeed}x`;
      $("btn-gal-loop").classList.toggle("active", gv.loop);
    } else {
      stopGalleryVideo();
      gv.classList.add("hidden");
      ctrlPill.classList.add("hidden");
      gi.classList.remove("hidden");
      gi.src = mediaUrl(active.path);
    }
    applyGalleryMediaSizing();
  }

  // Render bottom horizontal filmstrip ONLY when the filtered list changed (avoid rebuilding 188 thumbs on click!)
  const sig = state.filteredAssets
    .map((a) => `${a.path}|${a.color_label}|${a.favorite ? 1 : 0}`)
    .join("\n");
  if (sig !== state.lastFilmstripSig || strip.childElementCount !== state.filteredAssets.length) {
    state.lastFilmstripSig = sig;
    strip.innerHTML = "";
    const frag = document.createDocumentFragment();
    state.filteredAssets.forEach((asset, idx) => {
      const selected = state.selectedPaths.has(asset.path);
      const isCur = asset.path === state.activePath;
      const item = document.createElement("div");
      item.className = `film-item ${selected || isCur ? "selected" : ""}`;
      item.dataset.path = asset.path;
      item.draggable = true;
      item.title = asset.name;
      item.innerHTML = `
        <img src="${thumbUrl(asset.path, asset.mtime)}" loading="lazy" alt="${escapeHtml(asset.name)}" />
        <div class="film-badges">
          ${asset.color_label ? `<span class="card-color-dot c-${escapeHtml(asset.color_label)}"></span>` : ""}
          ${asset.favorite ? `<span class="card-fav-badge">★</span>` : ""}
        </div>
      `;
      item.onclick = (e) => handleAssetClick(asset, idx, e);
      item.ondblclick = () => {
        selectOnly(asset, idx);
        openLightbox("maximized");
      };
      item.oncontextmenu = (e) => {
        e.preventDefault();
        if (!state.selectedPaths.has(asset.path)) selectOnly(asset, idx);
        showAssetContextMenu(e.clientX, e.clientY, asset);
      };
      attachCardDragStart(item, asset);
      frag.appendChild(item);
    });
    strip.appendChild(frag);
  }
  syncSelectionClasses();
}

function setSort(field, toggleIfSame = false) {
  if (toggleIfSame && state.sortBy === field) {
    state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
  } else {
    state.sortBy = field;
    if (toggleIfSame && (field === "mtime" || field === "ctime" || field === "size" || field === "rating" || field === "duration")) {
      state.sortDir = "desc";
    } else if (toggleIfSame && field === "name") {
      state.sortDir = "asc";
    }
  }
  state.layout.sortBy = state.sortBy;
  state.layout.sortDir = state.sortDir;
  if ($("sel-sort-by")) $("sel-sort-by").value = state.sortBy;
  if ($("btn-sort-dir")) $("btn-sort-dir").textContent = state.sortDir === "asc" ? "↑" : "↓";
  saveLayoutPrefs();
  applyFiltersAndRender();
}

function buildListHeader() {
  const hdr = document.createElement("div");
  hdr.className = "list-header";
  const arrow = (fields) => {
    const active = fields.includes(state.sortBy);
    if (!active) return "";
    return state.sortDir === "asc" ? "▲" : "▼";
  };
  const timeField = state.sortBy === "ctime" ? "ctime" : "mtime";
  const timeLabel = state.sortBy === "ctime" ? t("list.ctime") : t("list.mtime");

  hdr.innerHTML = `
    <span></span>
    <span>${escapeHtml(t("list.preview"))}</span>
    <button class="list-sort-btn ${state.sortBy === "name" ? "active" : ""}" data-sort="name" title="${escapeHtml(t("list.nameTip"))}">${escapeHtml(t("list.name"))} ${arrow(["name"])}</button>
    <button class="list-sort-btn ${state.sortBy === "mtime" || state.sortBy === "ctime" ? "active" : ""}" data-sort="${timeField}" title="${escapeHtml(t("list.timeTip"))}">${escapeHtml(timeLabel)} ${arrow(["mtime", "ctime"])}</button>
    <span>${escapeHtml(t("list.specs"))}</span>
    <button class="list-sort-btn ${state.sortBy === "duration" ? "active" : ""}" data-sort="duration" title="${escapeHtml(t("list.durationTip"))}">${escapeHtml(t("list.duration"))} ${arrow(["duration"])}</button>
    <button class="list-sort-btn ${state.sortBy === "size" ? "active" : ""}" data-sort="size" title="${escapeHtml(t("list.sizeTip"))}">${escapeHtml(t("list.size"))} ${arrow(["size"])}</button>
    <button class="list-sort-btn ${state.sortBy === "rating" ? "active" : ""}" data-sort="rating" title="${escapeHtml(t("list.ratingTip"))}">${escapeHtml(t("list.rating"))} ${arrow(["rating"])}</button>
    <span>${escapeHtml(t("list.tags"))}</span>
  `;
  hdr.querySelectorAll(".list-sort-btn").forEach((btn) => {
    btn.onclick = () => setSort(btn.dataset.sort, true);
  });
  return hdr;
}

function renderAssets() {
  const container = $("assets-container");
  const empty = $("empty-state");
  const isGallery = state.viewMode === "gallery";
  $("app").classList.toggle("gallery-mode", isGallery);

  if (isGallery && state.filteredAssets.length > 0) {
    $("assets-scroll").classList.add("hidden");
    $("gallery-view").classList.remove("hidden");
    renderGalleryView();
    renderInspector();
    return;
  }

  stopGalleryVideo();
  $("gallery-view").classList.add("hidden");
  $("assets-scroll").classList.remove("hidden");
  container.innerHTML = "";

  if (!state.filteredAssets.length) {
    empty.classList.remove("hidden");
    return;
  }
  empty.classList.add("hidden");

  if (state.viewMode === "list") {
    container.className = "assets-list";
    container.appendChild(buildListHeader());
    state.filteredAssets.forEach((asset, idx) => {
      container.appendChild(buildListRow(asset, idx));
    });
  } else {
    container.className = "assets-grid";
    state.filteredAssets.forEach((asset, idx) => {
      container.appendChild(buildAssetCard(asset, idx));
    });
  }
}

function buildAssetCard(asset, idx) {
  const card = document.createElement("div");
  const selected = state.selectedPaths.has(asset.path);
  card.className = `asset-card ${selected ? "selected" : ""}`;
  card.draggable = true;
  card.dataset.path = asset.path;

  const starsStr = asset.rating > 0 ? "★".repeat(asset.rating) : "";
  const durStr = asset.kind === "video" ? formatDuration(asset.duration) : t("kind.image");
  const rb = resBadge(asset);

  card.innerHTML = `
    <div class="card-thumb-wrap">
      <img class="card-thumb-img" src="${thumbUrl(asset.path, asset.mtime)}" loading="lazy" alt="${escapeHtml(asset.name)}" />
      <div class="card-top-left">
        <span class="card-check">${selected ? "✓" : ""}</span>
        ${asset.color_label ? `<span class="card-color-dot c-${escapeHtml(asset.color_label)}"></span>` : ""}
        ${asset.favorite ? `<span class="card-fav-badge">★</span>` : ""}
      </div>
      <div class="card-top-right">
        ${rb ? `<span class="badge-dark">${escapeHtml(rb)}</span>` : ""}
      </div>
      ${durStr ? `<span class="badge-dark card-duration">${escapeHtml(durStr)}</span>` : ""}
    </div>
    <div class="card-info">
      <div class="card-name" title="${escapeHtml(asset.name)}">${escapeHtml(asset.name)}</div>
      <div class="card-meta-row">
        <span>${formatBytes(asset.size)}</span>
        <span class="card-stars">${starsStr}</span>
      </div>
      ${
        asset.tags && asset.tags.length
          ? `<div class="card-tags">${asset.tags.slice(0, 3).map((tagName) => `<span class="mini-tag">${escapeHtml(displayTag(tagName))}</span>`).join("")}</div>`
          : ""
      }
    </div>
  `;

  // Hover-to-preview & scrub for videos
  if (asset.kind === "video") {
    const wrap = card.querySelector(".card-thumb-wrap");
    let hoverVid = null;
    let scrubBar = null;
    let scrubFill = null;
    let hoverTimer = null;

    wrap.addEventListener("mouseenter", () => {
      if (!$("chk-hover-scrub").checked) return;
      hoverTimer = setTimeout(() => {
        hoverVid = document.createElement("video");
        hoverVid.className = "card-hover-video";
        hoverVid.src = mediaUrl(asset.path);
        hoverVid.muted = true;
        hoverVid.loop = true;
        hoverVid.playsInline = true;
        hoverVid.preload = "metadata";
        scrubBar = document.createElement("div");
        scrubBar.className = "scrub-bar";
        scrubFill = document.createElement("div");
        scrubFill.className = "scrub-fill";
        scrubBar.appendChild(scrubFill);
        wrap.appendChild(hoverVid);
        wrap.appendChild(scrubBar);
        hoverVid.play().catch(() => {});
      }, 220);
    });

    wrap.addEventListener("mousemove", (e) => {
      if (!hoverVid || !hoverVid.duration || !isFinite(hoverVid.duration)) return;
      const rect = wrap.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      hoverVid.currentTime = ratio * hoverVid.duration;
      if (scrubFill) scrubFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    });

    wrap.addEventListener("mouseleave", () => {
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      if (hoverVid) {
        hoverVid.pause();
        hoverVid.removeAttribute("src");
        hoverVid.load();
        hoverVid.remove();
        hoverVid = null;
      }
      if (scrubBar) {
        scrubBar.remove();
        scrubBar = null;
        scrubFill = null;
      }
    });
  }

  // Click / multi-select / double-click
  card.querySelector(".card-check").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSelectAsset(asset, idx, true);
  });

  card.addEventListener("click", (e) => {
    handleAssetClick(asset, idx, e);
  });

  card.addEventListener("dblclick", () => {
    selectOnly(asset, idx);
    openLightbox();
  });

  card.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!state.selectedPaths.has(asset.path)) {
      selectOnly(asset, idx);
    }
    showAssetContextMenu(e.clientX, e.clientY, asset);
  });

  attachCardDragStart(card, asset);
  return card;
}

function buildListRow(asset, idx) {
  const row = document.createElement("div");
  const selected = state.selectedPaths.has(asset.path);
  row.className = `list-row ${selected ? "selected" : ""}`;
  row.dataset.path = asset.path;
  row.draggable = true;
  const shownTime = state.sortBy === "ctime" ? formatDate(asset.ctime) : formatDate(asset.mtime);
  const timeTitle = t("list.timeTooltip", { mtime: formatDate(asset.mtime), ctime: formatDate(asset.ctime) });
  row.innerHTML = `
    <input type="checkbox" ${selected ? "checked" : ""} />
    <img class="list-thumb" src="${thumbUrl(asset.path, asset.mtime)}" loading="lazy" alt="" />
    <div class="card-name" title="${escapeHtml(asset.name)}">
      ${asset.color_label ? `<span class="card-color-dot c-${escapeHtml(asset.color_label)}" style="display:inline-block;margin-right:5px;vertical-align:middle"></span>` : ""}
      ${asset.favorite ? `<span style="color:#fbbf24;margin-right:4px">★</span>` : ""}
      ${escapeHtml(asset.name)}
    </div>
    <div class="muted list-time-cell" title="${escapeHtml(timeTitle)}">${escapeHtml(shownTime)}</div>
    <div class="muted">${asset.width ? `${asset.width}×${asset.height}` : "-"}</div>
    <div class="muted">${asset.kind === "video" ? formatDuration(asset.duration) || "-" : escapeHtml(t("kind.image"))}</div>
    <div class="muted">${formatBytes(asset.size)}</div>
    <div class="card-stars">${asset.rating ? "★".repeat(asset.rating) : "-"}</div>
    <div class="card-tags">${(asset.tags || []).slice(0, 2).map((tagName) => `<span class="mini-tag">${escapeHtml(displayTag(tagName))}</span>`).join("")}</div>
  `;

  row.querySelector("input").addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSelectAsset(asset, idx, true);
  });
  row.addEventListener("click", (e) => handleAssetClick(asset, idx, e));
  row.addEventListener("dblclick", () => {
    selectOnly(asset, idx);
    openLightbox();
  });
  row.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!state.selectedPaths.has(asset.path)) selectOnly(asset, idx);
    showAssetContextMenu(e.clientX, e.clientY, asset);
  });
  attachCardDragStart(row, asset);
  return row;
}

function attachCardDragStart(el, asset) {
  el.addEventListener("dragstart", (e) => {
    const paths = state.selectedPaths.has(asset.path) ? [...state.selectedPaths] : [asset.path];
    e.dataTransfer.setData("application/x-vam-paths", JSON.stringify(paths));
    e.dataTransfer.effectAllowed = "move";
  });
}

function syncSelectionClasses() {
  if (state.viewMode === "gallery") {
    let curEl = null;
    document.querySelectorAll("#gallery-filmstrip .film-item").forEach((el) => {
      const p = el.dataset.path;
      const sel = state.selectedPaths.has(p) || p === state.activePath;
      el.classList.toggle("selected", sel);
      if (p === state.activePath) curEl = el;
    });
    if (curEl && !state.lightboxOpen) {
      curEl.scrollIntoView({ behavior: "auto", inline: "center", block: "nearest" });
    }
    return;
  }
  document.querySelectorAll("#assets-container .asset-card").forEach((el) => {
    const sel = state.selectedPaths.has(el.dataset.path);
    el.classList.toggle("selected", sel);
    const chk = el.querySelector(".card-check");
    if (chk) chk.textContent = sel ? "✓" : "";
  });
  document.querySelectorAll("#assets-container .list-row").forEach((el) => {
    const sel = state.selectedPaths.has(el.dataset.path);
    el.classList.toggle("selected", sel);
    const chk = el.querySelector('input[type="checkbox"]');
    if (chk) chk.checked = sel;
  });
}

function selectOnly(asset, idx) {
  state.selectedPaths.clear();
  state.selectedPaths.add(asset.path);
  state.activePath = asset.path;
  state.lastClickedIndex = idx;
  if (state.lightboxOpen) {
    renderLightbox();
    return;
  }
  if (state.viewMode === "gallery") {
    renderGalleryView();
  } else {
    syncSelectionClasses();
  }
  updateSelectionBar();
  renderInspector();
}

function toggleSelectAsset(asset, idx) {
  if (state.selectedPaths.has(asset.path)) {
    state.selectedPaths.delete(asset.path);
    if (state.activePath === asset.path) {
      state.activePath = state.selectedPaths.size ? [...state.selectedPaths][state.selectedPaths.size - 1] : null;
    }
  } else {
    state.selectedPaths.add(asset.path);
    state.activePath = asset.path;
  }
  state.lastClickedIndex = idx;
  if (state.viewMode === "gallery") {
    renderGalleryView();
  } else {
    syncSelectionClasses();
  }
  updateSelectionBar();
  renderInspector();
}

function handleAssetClick(asset, idx, e) {
  if (e.shiftKey && state.lastClickedIndex >= 0) {
    const start = Math.min(state.lastClickedIndex, idx);
    const end = Math.max(state.lastClickedIndex, idx);
    for (let i = start; i <= end; i++) {
      state.selectedPaths.add(state.filteredAssets[i].path);
    }
    state.activePath = asset.path;
    if (state.viewMode === "gallery") {
      renderGalleryView();
    } else {
      syncSelectionClasses();
    }
    updateSelectionBar();
    renderInspector();
  } else if (e.ctrlKey || e.metaKey) {
    toggleSelectAsset(asset, idx);
  } else {
    selectOnly(asset, idx);
  }
}

function updateSelectionBar() {
  const count = state.selectedPaths.size;
  const bar = $("selection-bar");
  bar.classList.toggle("hidden", count === 0);
  $("sel-count").textContent = t("sel.count", { count });
}

function getActiveAsset() {
  if (!state.activePath) return null;
  return state.assets.find((a) => a.path === state.activePath) || null;
}

/* ==================== Right Inspector & Media Preview ==================== */

function renderInspector() {
  const asset = getActiveAsset();
  const empty = $("inspector-empty");
  const body = $("inspector-body");
  const vid = $("insp-video");
  const img = $("insp-image");

  if (!asset) {
    empty.classList.remove("hidden");
    body.classList.add("hidden");
    vid.pause();
    vid.removeAttribute("src");
    vid.dataset.path = "";
    vid.load();
    return;
  }

  empty.classList.add("hidden");
  body.classList.remove("hidden");

  const miniThumb = $("insp-mini-thumb");
  if (miniThumb) {
    miniThumb.src = thumbUrl(asset.path, asset.mtime);
  }

  if (state.viewMode === "gallery") {
    vid.pause();
    vid.removeAttribute("src");
    vid.dataset.path = "";
    vid.classList.add("hidden");
    img.classList.add("hidden");
  } else if (asset.kind === "video") {
    img.classList.add("hidden");
    vid.classList.remove("hidden");
    $("insp-player-bar").classList.remove("hidden");
    $("insp-player-bar").querySelector(".player-bar-row").classList.remove("hidden");
    const targetSrc = mediaUrl(asset.path);
    if (vid.dataset.path !== asset.path) {
      vid.dataset.path = asset.path;
      vid.src = targetSrc;
      vid.loop = $("chk-insp-loop").checked;
      vid.playbackRate = state.playbackSpeed;
      if ($("chk-auto-play").checked && !state.lightboxOpen) {
        vid.play().catch(() => {});
      }
    }
  } else {
    vid.pause();
    vid.removeAttribute("src");
    vid.dataset.path = "";
    vid.classList.add("hidden");
    $("insp-player-bar").classList.remove("hidden");
    $("insp-player-bar").querySelector(".player-bar-row").classList.add("hidden");
    img.classList.remove("hidden");
    img.src = mediaUrl(asset.path);
  }
  applyInspMediaSizing();

  renderInspectorMetaOnly();
}

function renderInspectorMetaOnly() {
  const asset = getActiveAsset();
  if (!asset) return;
  const multi = state.selectedPaths.size > 1;

  $("insp-multi-badge").classList.toggle("hidden", !multi);
  $("insp-multi-badge").textContent = t("insp.multiEdit", { count: state.selectedPaths.size });
  $("insp-title").textContent = asset.name;
  $("insp-subinfo").textContent = `${asset.kind === "video" ? t("kind.video") : t("kind.image")} · ${formatBytes(asset.size)}${
    asset.width ? ` · ${asset.width}×${asset.height}` : ""
  }${asset.duration ? ` · ${formatDuration(asset.duration)}` : ""}`;

  // Stars
  renderStarPicker($("insp-stars"), asset.rating, (r) => {
    updateSelectedMeta({ rating: r === asset.rating ? 0 : r });
  });

  // Favorite
  const favBtn = $("btn-insp-fav");
  favBtn.classList.toggle("active", asset.favorite);
  favBtn.textContent = asset.favorite ? t("insp.faved") : t("insp.fav");

  // Colors
  $("insp-colors")
    .querySelectorAll(".color-chip")
    .forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.color === (asset.color_label || ""));
    });

  // Tags
  const tagWrap = $("insp-tags");
  tagWrap.innerHTML = "";
  const assigned = new Set(asset.tags || []);
  for (const t of state.tags) {
    const active = assigned.has(t.name);
    const pill = document.createElement("button");
    pill.className = `tag-pill ${active ? "active" : ""}`;
    pill.innerHTML = `<span class="tag-dot" style="background:${escapeHtml(t.color)}"></span><span>${escapeHtml(displayTag(t.name))}</span>`;
    pill.onclick = () => {
      if (active) updateSelectedMeta({ remove_tags: [t.name] });
      else updateSelectedMeta({ add_tags: [t.name] });
    };
    tagWrap.appendChild(pill);
  }

  // Notes
  const notesEl = $("insp-notes");
  if (document.activeElement !== notesEl) {
    notesEl.value = asset.notes || "";
  }
  $("notes-status").textContent = "";

  // Tech metadata
  const dl = $("insp-meta-dl");
  const oriMap = {
    landscape: t("ori.landscape"),
    portrait: t("ori.portrait"),
    square: t("ori.square"),
  };
  const rows = [
    [t("meta.type"), asset.ext.toUpperCase().replace(".", "") || asset.kind],
    [t("meta.resolution"), asset.width ? `${asset.width} × ${asset.height} (${oriMap[asset.orientation] || "-"})` : "-"],
    [t("meta.duration"), asset.kind === "video" ? (asset.duration ? t("meta.durationFmt", { sec: asset.duration.toFixed(1), mmss: formatDuration(asset.duration) }) : "-") : "-"],
    [t("meta.fpsCodec"), asset.kind === "video" ? `${asset.fps ? asset.fps + " fps" : "-"} / ${asset.codec || "-"}` : asset.codec || "-"],
    [t("meta.size"), formatBytes(asset.size)],
    [t("meta.ctime"), formatDate(asset.ctime)],
    [t("meta.mtime"), formatDate(asset.mtime)],
    [t("meta.fullPath"), asset.path],
  ];
  dl.innerHTML = rows.map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join("");
}

function renderStarPicker(container, value, onSelect) {
  container.innerHTML = "";
  for (let i = 1; i <= 5; i++) {
    const b = document.createElement("button");
    b.className = `star-btn ${i <= value ? "on" : ""}`;
    b.textContent = "★";
    b.title = t("insp.starTip", { n: i });
    b.onclick = () => onSelect(i);
    container.appendChild(b);
  }
}

async function updateSelectedMeta(patch) {
  const paths = state.selectedPaths.size ? [...state.selectedPaths] : state.activePath ? [state.activePath] : [];
  if (!paths.length) return;
  try {
    const res = await api("/api/assets/meta", {
      method: "POST",
      body: { paths, ...patch },
    });
    const byPath = new Map((res.updated || []).map((u) => [normKey(u.path), u]));
    for (const a of state.assets) {
      const u = byPath.get(normKey(a.path));
      if (u) {
        a.rating = u.rating;
        a.color_label = u.color_label;
        a.favorite = u.favorite;
        a.notes = u.notes;
        a.tags = u.tags;
      }
    }
    if (res.tags) {
      state.tags = res.tags;
      renderTagFilterList();
    }
    if (state.lightboxOpen) {
      state.dirtyGridAfterLightbox = true;
      renderLightbox();
    } else {
      applyFiltersAndRender();
      renderInspectorMetaOnly();
    }
  } catch (err) {
    toast(t("toast.metaFail", { err: err.message }), "error");
  }
}

/* ==================== Fast Review Lightbox ==================== */

function openLightbox(preferredMode = null) {
  if (!state.activePath && state.filteredAssets.length) {
    selectOnly(state.filteredAssets[0], 0);
  }
  if (!state.activePath) return;
  if (preferredMode === "floating" || preferredMode === "maximized") {
    state.layout.lbMode = preferredMode;
    saveLayoutPrefs();
  }
  // Fully release background video decoders so Lightbox gets 100% decode/IO bandwidth
  const iv = $("insp-video");
  iv.pause();
  iv.removeAttribute("src");
  iv.dataset.path = "";
  stopGalleryVideo();

  state.lightboxOpen = true;
  $("lightbox").classList.remove("hidden");
  applyLightboxWindowGeometry();
  applyLightboxMediaSizing();
  renderLightbox();
}

function closeLightbox() {
  state.lightboxOpen = false;
  document.body.classList.remove("lb-max-open");
  const lv = $("lb-video");
  lv.pause();
  lv.removeAttribute("src");
  lv.dataset.path = "";
  $("lightbox").classList.add("hidden");
  if (state.dirtyGridAfterLightbox) {
    state.dirtyGridAfterLightbox = false;
    applyFiltersAndRender();
  } else if (state.viewMode === "gallery") {
    renderGalleryView();
  } else {
    syncSelectionClasses();
  }
  updateSelectionBar();
  renderInspector();
}

function renderLightbox() {
  const idx = state.filteredAssets.findIndex((a) => a.path === state.activePath);
  if (idx < 0) {
    closeLightbox();
    return;
  }
  const asset = state.filteredAssets[idx];
  $("lb-index").textContent = `${idx + 1} / ${state.filteredAssets.length}`;
  $("lb-title").textContent = asset.name;
  $("lb-specs").textContent = `${asset.width ? `${asset.width}×${asset.height} · ` : ""}${
    asset.kind === "video" && asset.duration ? `${formatDuration(asset.duration)} · ` : ""
  }${formatBytes(asset.size)}`;

  const lv = $("lb-video");
  const li = $("lb-image");
  if (asset.kind === "video") {
    li.classList.add("hidden");
    lv.classList.remove("hidden");
    if (!lv.getAttribute("src") || lv.dataset.path !== asset.path) {
      lv.dataset.path = asset.path;
      lv.src = mediaUrl(asset.path);
      lv.loop = true;
      lv.playbackRate = state.playbackSpeed;
      lv.play().catch(() => {});
    }
  } else {
    lv.pause();
    lv.removeAttribute("src");
    lv.dataset.path = "";
    lv.classList.add("hidden");
    li.classList.remove("hidden");
    li.src = mediaUrl(asset.path);
  }

  renderStarPicker($("lb-stars"), asset.rating, (r) => {
    updateSelectedMeta({ rating: r === asset.rating ? 0 : r });
  });

  const fav = $("btn-lb-fav");
  fav.classList.toggle("active", asset.favorite);
  fav.textContent = asset.favorite ? t("insp.faved") : t("insp.fav");

  $("lb-colors")
    .querySelectorAll(".color-chip")
    .forEach((b) => b.classList.toggle("active", b.dataset.color === (asset.color_label || "")));

  const qtags = $("lb-quick-tags");
  qtags.innerHTML = "";
  const assigned = new Set(asset.tags || []);
  const tagColorMap = new Map(state.tags.map((tItem) => [tItem.name, tItem.color]));
  for (const tagItem of state.tags) {
    const active = assigned.has(tagItem.name);
    const btn = document.createElement("button");
    btn.className = `tag-pill ${active ? "active" : ""}`;
    btn.innerHTML = `<span class="tag-dot" style="background:${escapeHtml(tagItem.color)}"></span><span>${escapeHtml(displayTag(tagItem.name))}</span>`;
    btn.onclick = () => {
      if (active) updateSelectedMeta({ remove_tags: [tagItem.name] });
      else updateSelectedMeta({ add_tags: [tagItem.name] });
    };
    qtags.appendChild(btn);
  }

  // Render bottom-right marks overlay HUD
  const hud = $("lb-marks-overlay");
  if (hud) {
    const primaryBadges = [];
    if (asset.rating > 0) {
      primaryBadges.push(
        `<span class="lb-mark-badge star-badge">${escapeHtml(t("lb.hudStars", { stars: "★".repeat(asset.rating), n: asset.rating }))}</span>`
      );
    }
    if (asset.favorite) {
      primaryBadges.push(`<span class="lb-mark-badge fav-badge">${escapeHtml(t("lb.hudFav"))}</span>`);
    }
    if (asset.color_label && COLOR_HEX[asset.color_label]) {
      const hex = COLOR_HEX[asset.color_label];
      const lbl = getColorDesc(asset.color_label);
      primaryBadges.push(
        `<span class="lb-mark-badge" style="border-color:${hex}"><span class="tag-dot" style="background:${hex}"></span><span>${escapeHtml(lbl)}</span></span>`
      );
    }

    const tagBadges = (asset.tags || []).map((tName) => {
      const col = tagColorMap.get(tName) || "#6366f1";
      return `<span class="lb-mark-badge"><span class="tag-dot" style="background:${escapeHtml(col)}"></span><span>${escapeHtml(displayTag(tName))}</span></span>`;
    });

    const parts = [];
    if (primaryBadges.length) {
      parts.push(`<div class="lb-mark-row">${primaryBadges.join("")}</div>`);
    }
    if (tagBadges.length) {
      parts.push(`<div class="lb-mark-row">${tagBadges.join("")}</div>`);
    }
    if (asset.notes && asset.notes.trim()) {
      parts.push(`<div class="lb-mark-note">📝 ${escapeHtml(asset.notes.trim())}</div>`);
    }
    if (!parts.length) {
      parts.push(`<div class="lb-mark-row"><span class="lb-mark-badge empty-badge">${escapeHtml(t("lb.hudNone"))}</span></div>`);
    }
    hud.innerHTML = parts.join("");
  }
}

function getGridColumnCount() {
  const container = $("assets-container");
  if (!container || state.viewMode !== "grid") return 1;
  const cols = getComputedStyle(container).gridTemplateColumns;
  if (!cols) return 1;
  const count = cols.split(" ").filter(Boolean).length;
  return Math.max(1, count);
}

function scrollActiveCardIntoView() {
  if (!state.activePath || state.lightboxOpen || state.viewMode === "gallery") return;
  const sel = state.viewMode === "list" ? "#assets-container .list-row.selected" : "#assets-container .asset-card.selected";
  const nodes = document.querySelectorAll(sel);
  for (const el of nodes) {
    if (el.dataset.path === state.activePath) {
      el.scrollIntoView({ block: "nearest", behavior: "auto" });
      break;
    }
  }
}

function stepAsset(delta) {
  if (!state.filteredAssets.length) return;
  let idx = state.filteredAssets.findIndex((a) => a.path === state.activePath);
  if (idx < 0) idx = 0;
  else idx = (idx + delta + state.filteredAssets.length) % state.filteredAssets.length;
  selectOnly(state.filteredAssets[idx], idx);
  scrollActiveCardIntoView();
}

/* ==================== File Operations: Move, Copy, Delete, Rename, Organize, Undo ==================== */

function updateUndoButton() {
  const btn = $("btn-undo");
  if (state.lastUndo) {
    btn.classList.remove("hidden");
    btn.title = t("topbar.undoDescTip", { desc: state.lastUndo.description });
  } else {
    btn.classList.add("hidden");
  }
}

async function executeMove(paths, destDir) {
  try {
    const res = await api("/api/ops/move", {
      method: "POST",
      body: { paths, dest_dir: destDir },
    });
    state.lastUndo = res.last_undo || null;
    updateUndoButton();
    const movedCnt = (res.moved || []).length;
    if (movedCnt > 0) {
      toast(t("toast.moved", { count: movedCnt, dest: destDir }), "success");
    } else if (res.errors && res.errors.length) {
      toast(t("toast.moveFail", { err: res.errors[0].error }), "error");
    } else {
      toast(t("toast.alreadyInDest"));
    }
    state.treeCache.delete(normKey(state.currentFolder));
    state.treeCache.delete(normKey(destDir));
    await openFolder(state.currentFolder);
    if (state.lightboxOpen) {
      if (state.filteredAssets.length) {
        selectOnly(state.filteredAssets[0], 0);
        renderLightbox();
      } else {
        closeLightbox();
      }
    }
  } catch (err) {
    toast(t("toast.moveFail", { err: err.message }), "error");
  }
}

async function executeCopy(paths, destDir) {
  try {
    const res = await api("/api/ops/copy", {
      method: "POST",
      body: { paths, dest_dir: destDir },
    });
    toast(t("toast.copied", { count: (res.copied || []).length, dest: destDir }), "success");
    state.treeCache.delete(normKey(destDir));
    await openFolder(state.currentFolder, true);
  } catch (err) {
    toast(t("toast.copyFail", { err: err.message }), "error");
  }
}

function showModal(title, bodyHtml, footerButtons) {
  $("modal-title").textContent = title;
  $("modal-body").innerHTML = bodyHtml;
  const foot = $("modal-footer");
  foot.innerHTML = "";
  for (const cfg of footerButtons) {
    const b = document.createElement("button");
    b.className = `btn ${cfg.cls || "btn-secondary"}`;
    b.textContent = cfg.text;
    b.onclick = cfg.onClick;
    foot.appendChild(b);
  }
  $("modal-backdrop").classList.remove("hidden");
}

function closeModal() {
  $("modal-backdrop").classList.add("hidden");
}

function openMoveCopyModal(paths, isCopy = false) {
  if (!paths.length) return;
  let chosenDest = state.currentFolder;
  const title = isCopy ? t("mc.titleCopy", { count: paths.length }) : t("mc.titleMove", { count: paths.length });

  const candidates = [];
  for (const sf of state.subfolders) {
    candidates.push({ label: t("mc.subLabel", { name: sf.name }), path: sf.path });
  }
  for (const bm of state.bookmarks) {
    if (!candidates.some((c) => normKey(c.path) === normKey(bm.path))) {
      candidates.push({ label: `📌 ${displayBookmark(bm.label)}`, path: bm.path });
    }
  }

  const listHtml = candidates
    .map(
      (c) =>
        `<div class="dest-item" data-path="${escapeHtml(c.path)}"><span>${escapeHtml(c.label)}</span><span class="muted">${escapeHtml(c.path)}</span></div>`
    )
    .join("");

  showModal(
    title,
    `
      <div class="form-row">
        <label>${escapeHtml(t("mc.destLabel"))}</label>
        <input id="mc-dest-input" class="form-input" value="${escapeHtml(chosenDest)}" />
      </div>
      <div class="form-row">
        <label>${escapeHtml(t("mc.newSubLabel"))}</label>
        <div style="display:flex;gap:6px">
          <input id="mc-new-sub" class="form-input" placeholder="${escapeHtml(t("mc.newSubPlaceholder"))}" />
          <button id="btn-mc-use-sub" class="btn btn-secondary">${escapeHtml(t("mc.useSubBtn"))}</button>
        </div>
      </div>
      <div class="form-row">
        <label>${escapeHtml(t("mc.quickPickLabel"))}</label>
        <div class="dest-list" id="mc-dest-list">${listHtml || `<div class="muted" style="padding:8px">${escapeHtml(t("mc.noSubfolders"))}</div>`}</div>
      </div>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: isCopy ? t("mc.confirmCopy") : t("mc.confirmMove"),
        cls: "btn-primary",
        onClick: async () => {
          const dest = $("mc-dest-input").value.trim();
          if (!dest) return toast(t("mc.needDest"), "error");
          closeModal();
          if (isCopy) await executeCopy(paths, dest);
          else await executeMove(paths, dest);
        },
      },
    ]
  );

  $("mc-dest-list")
    .querySelectorAll(".dest-item")
    .forEach((item) => {
      item.onclick = () => {
        $("mc-dest-list").querySelectorAll(".dest-item").forEach((x) => x.classList.remove("active"));
        item.classList.add("active");
        $("mc-dest-input").value = item.dataset.path;
      };
    });

  $("btn-mc-use-sub").onclick = () => {
    const sub = $("mc-new-sub").value.trim();
    if (!sub) return;
    const sep = state.currentFolder.endsWith("\\") ? "" : "\\";
    $("mc-dest-input").value = `${state.currentFolder}${sep}${sub}`;
  };
}

function openDeleteModal(paths) {
  if (!paths.length) return;
  const sampleNames = paths
    .slice(0, 6)
    .map((p) => p.split(/[\\/]/).pop())
    .map((n) => `<li>${escapeHtml(n)}</li>`)
    .join("");
  const more = paths.length > 6 ? `<li class="muted">${escapeHtml(t("del.more", { count: paths.length - 6 }))}</li>` : "";

  showModal(
    t("del.title", { count: paths.length }),
    `
      <div>${t("del.descHtml")}</div>
      <ul style="margin:4px 0;padding-left:20px;max-height:150px;overflow:auto">${sampleNames}${more}</ul>
      <label class="checkbox-inline" style="color:#fca5a5">
        <input type="checkbox" id="chk-perm-delete" />
        <span>${escapeHtml(t("del.permanent"))}</span>
      </label>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: t("del.confirm"),
        cls: "btn-danger",
        onClick: async () => {
          const perm = $("chk-perm-delete").checked;
          closeModal();
          try {
            const curIdx = state.filteredAssets.findIndex((a) => a.path === state.activePath);
            const res = await api("/api/ops/delete", {
              method: "POST",
              body: { paths, permanent: perm },
            });
            const delCnt = (res.deleted || []).length;
            if (delCnt > 0) {
              toast(perm ? t("toast.deletedPerm", { count: delCnt }) : t("toast.deletedTrash", { count: delCnt }), "success");
            }
            if (res.errors && res.errors.length) {
              toast(t("toast.deletePartialFail", { err: res.errors[0].error }), "error");
            }
            await openFolder(state.currentFolder);
            if (state.lightboxOpen) {
              if (state.filteredAssets.length) {
                const nextIdx = Math.min(Math.max(0, curIdx), state.filteredAssets.length - 1);
                selectOnly(state.filteredAssets[nextIdx], nextIdx);
                renderLightbox();
              } else {
                closeLightbox();
              }
            }
          } catch (err) {
            toast(t("toast.deleteFail", { err: err.message }), "error");
          }
        },
      },
    ]
  );
}

function openRenameSingleModal(asset) {
  if (!asset) return;
  showModal(
    t("ren.title"),
    `
      <div class="form-row">
        <label>${escapeHtml(t("ren.label"))}</label>
        <input id="ren-single-input" class="form-input" value="${escapeHtml(asset.name)}" />
      </div>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: t("ren.confirm"),
        cls: "btn-primary",
        onClick: async () => {
          const newName = $("ren-single-input").value.trim();
          if (!newName) return;
          closeModal();
          try {
            const res = await api("/api/ops/rename", {
              method: "POST",
              body: { path: asset.path, new_name: newName },
            });
            state.lastUndo = res.last_undo || null;
            updateUndoButton();
            toast(t("toast.renamed"), "success");
            await openFolder(state.currentFolder);
            if (res.to) {
              state.selectedPaths.add(res.to);
              state.activePath = res.to;
              renderAssets();
              renderInspector();
            }
          } catch (err) {
            toast(t("toast.renameFail", { err: err.message }), "error");
          }
        },
      },
    ]
  );
  setTimeout(() => $("ren-single-input").focus(), 30);
}

function openBatchRenameModal(paths) {
  if (!paths.length) return;
  showModal(
    t("br.title", { count: paths.length }),
    `
      <div class="form-row">
        <label>${escapeHtml(t("br.modeLabel"))}</label>
        <select id="br-mode" class="form-input">
          <option value="prefix_suffix">${escapeHtml(t("br.modePrefixSuffix"))}</option>
          <option value="replace">${escapeHtml(t("br.modeReplace"))}</option>
          <option value="sequence">${escapeHtml(t("br.modeSequence"))}</option>
        </select>
      </div>
      <div id="br-fields"></div>
      <div class="form-row">
        <label>${escapeHtml(t("br.previewLabel"))}</label>
        <div id="br-preview" style="max-height:200px;overflow:auto;border:1px solid var(--border);border-radius:6px"></div>
      </div>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: t("br.confirm"),
        cls: "btn-primary",
        onClick: async () => {
          const payload = collectBatchRenamePayload(paths, false);
          closeModal();
          try {
            const res = await api("/api/ops/batch-rename", { method: "POST", body: payload });
            state.lastUndo = res.last_undo || null;
            updateUndoButton();
            toast(t("toast.batchRenamed", { count: (res.renamed || []).length }), "success");
            await openFolder(state.currentFolder);
          } catch (err) {
            toast(t("toast.batchRenameFail", { err: err.message }), "error");
          }
        },
      },
    ]
  );

  const renderFields = () => {
    const mode = $("br-mode").value;
    const f = $("br-fields");
    if (mode === "prefix_suffix") {
      f.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div class="form-row"><label>${escapeHtml(t("br.prefix"))}</label><input id="br-prefix" class="form-input" placeholder="${escapeHtml(t("br.prefixPh"))}" /></div>
          <div class="form-row"><label>${escapeHtml(t("br.suffix"))}</label><input id="br-suffix" class="form-input" placeholder="${escapeHtml(t("br.suffixPh"))}" /></div>
        </div>
      `;
    } else if (mode === "replace") {
      f.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div class="form-row"><label>${escapeHtml(t("br.find"))}</label><input id="br-find" class="form-input" placeholder="${escapeHtml(t("br.findPh"))}" /></div>
          <div class="form-row"><label>${escapeHtml(t("br.replace"))}</label><input id="br-replace" class="form-input" placeholder="${escapeHtml(t("br.replacePh"))}" /></div>
        </div>
      `;
    } else {
      f.innerHTML = `
        <div style="display:grid;grid-template-columns:2fr 1fr 1fr;gap:8px">
          <div class="form-row"><label>${escapeHtml(t("br.base"))}</label><input id="br-base" class="form-input" value="${escapeHtml(t("br.baseDefault"))}" /></div>
          <div class="form-row"><label>${escapeHtml(t("br.start"))}</label><input id="br-start" type="number" class="form-input" value="1" /></div>
          <div class="form-row"><label>${escapeHtml(t("br.pad"))}</label><input id="br-pad" type="number" class="form-input" value="3" min="1" max="6" /></div>
        </div>
      `;
    }
    f.querySelectorAll("input").forEach((inp) => inp.addEventListener("input", updatePreview));
    updatePreview();
  };

  const updatePreview = async () => {
    const payload = collectBatchRenamePayload(paths, true);
    try {
      const res = await api("/api/ops/batch-rename", { method: "POST", body: payload });
      const plan = res.plan || [];
      if (!plan.length) {
        $("br-preview").innerHTML = `<div class="muted" style="padding:10px">${escapeHtml(t("br.noChanges"))}</div>`;
        return;
      }
      $("br-preview").innerHTML = `
        <table class="preview-table">
          <thead><tr><th>${escapeHtml(t("br.colOld"))}</th><th>${escapeHtml(t("br.colNew"))}</th></tr></thead>
          <tbody>
            ${plan.slice(0, 40).map((p) => `<tr><td>${escapeHtml(p.old_name)}</td><td style="color:#93c5fd">${escapeHtml(p.new_name)}</td></tr>`).join("")}
          </tbody>
        </table>
      `;
    } catch {
      // ignore
    }
  };

  $("br-mode").onchange = renderFields;
  renderFields();
}

function collectBatchRenamePayload(paths, dryRun) {
  const mode = $("br-mode").value;
  return {
    paths,
    mode,
    dry_run: dryRun,
    prefix: $("br-prefix") ? $("br-prefix").value : "",
    suffix: $("br-suffix") ? $("br-suffix").value : "",
    find: $("br-find") ? $("br-find").value : "",
    replace: $("br-replace") ? $("br-replace").value : "",
    base_name: $("br-base") ? $("br-base").value : t("br.baseDefault"),
    start_num: $("br-start") ? Number($("br-start").value || 1) : 1,
    pad: $("br-pad") ? Number($("br-pad").value || 3) : 3,
  };
}

function openSmartOrganizeModal() {
  const scopePaths = state.selectedPaths.size ? [...state.selectedPaths] : null;
  const scopeDesc = scopePaths
    ? t("org.scopeSelected", { count: scopePaths.length })
    : t("org.scopeAll", { count: state.assets.length });

  showModal(
    t("org.title"),
    `
      <div class="muted">${escapeHtml(t("org.scopeHint", { scope: scopeDesc }))}</div>
      <div class="form-row">
        <label>${escapeHtml(t("org.ruleLabel"))}</label>
        <select id="org-strategy" class="form-input">
          <option value="date_month">${escapeHtml(t("org.ruleDateMonth"))}</option>
          <option value="date_day">${escapeHtml(t("org.ruleDateDay"))}</option>
          <option value="orientation">${escapeHtml(t("org.ruleOrientation"))}</option>
          <option value="rating">${escapeHtml(t("org.ruleRating"))}</option>
          <option value="color">${escapeHtml(t("org.ruleColor"))}</option>
          <option value="tag">${escapeHtml(t("org.ruleTag"))}</option>
          <option value="media_type">${escapeHtml(t("org.ruleMediaType"))}</option>
        </select>
      </div>
      <div id="org-summary" class="muted"></div>
      <div id="org-preview" style="max-height:240px;overflow:auto;border:1px solid var(--border);border-radius:6px"></div>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: t("org.confirm"),
        cls: "btn-primary",
        onClick: async () => {
          const strategy = $("org-strategy").value;
          closeModal();
          try {
            const res = await api("/api/ops/organize", {
              method: "POST",
              body: {
                folder: state.currentFolder,
                paths: scopePaths,
                strategy,
                lang: getLang(),
                dry_run: false,
              },
            });
            state.lastUndo = res.last_undo || null;
            updateUndoButton();
            toast(t("toast.organized", { count: (res.moved || []).length }), "success");
            state.treeCache.delete(normKey(state.currentFolder));
            await openFolder(state.currentFolder);
          } catch (err) {
            toast(t("toast.organizeFail", { err: err.message }), "error");
          }
        },
      },
    ]
  );

  const loadPreview = async () => {
    const strategy = $("org-strategy").value;
    $("org-preview").innerHTML = `<div class="muted" style="padding:10px">${escapeHtml(t("org.loadingPreview"))}</div>`;
    try {
      const res = await api("/api/ops/organize", {
        method: "POST",
        body: { folder: state.currentFolder, paths: scopePaths, strategy, lang: getLang(), dry_run: true },
      });
      const plan = res.plan || [];
      const sumParts = Object.entries(res.summary || {}).map(([k, v]) => t("org.summaryItem", { bucket: k, count: v }));
      $("org-summary").textContent = sumParts.length
        ? t("org.summary", { parts: sumParts.join("  |  ") })
        : t("org.nothingToMove");
      if (!plan.length) {
        $("org-preview").innerHTML = `<div class="muted" style="padding:10px">${escapeHtml(t("org.allInPlace"))}</div>`;
        return;
      }
      $("org-preview").innerHTML = `
        <table class="preview-table">
          <thead><tr><th>${escapeHtml(t("org.colFile"))}</th><th>${escapeHtml(t("org.colBucket"))}</th></tr></thead>
          <tbody>
            ${plan.slice(0, 60).map((p) => `<tr><td>${escapeHtml(p.name)}</td><td style="color:#86efac">📁 ${escapeHtml(p.bucket)}</td></tr>`).join("")}
          </tbody>
        </table>
      `;
    } catch (err) {
      $("org-preview").innerHTML = `<div class="muted" style="padding:10px;color:#fca5a5">${escapeHtml(err.message)}</div>`;
    }
  };

  $("org-strategy").onchange = loadPreview;
  loadPreview();
}

function openNewFolderModal() {
  showModal(
    t("nf.title"),
    `
      <div class="form-row">
        <label>${escapeHtml(t("nf.parent", { path: state.currentFolder }))}</label>
        <input id="nf-input" class="form-input" placeholder="${escapeHtml(t("nf.placeholder"))}" />
      </div>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: t("btn.create"),
        cls: "btn-primary",
        onClick: async () => {
          const name = $("nf-input").value.trim();
          if (!name) return;
          closeModal();
          try {
            await api("/api/fs/mkdir", {
              method: "POST",
              body: { parent: state.currentFolder, name },
            });
            toast(t("toast.mkdirOk", { name }), "success");
            state.treeCache.delete(normKey(state.currentFolder));
            await openFolder(state.currentFolder, true);
          } catch (err) {
            toast(t("toast.mkdirFail", { err: err.message }), "error");
          }
        },
      },
    ]
  );
  setTimeout(() => $("nf-input").focus(), 30);
}

function openAddTagModal() {
  showModal(
    t("nt.title"),
    `
      <div class="form-row">
        <label>${escapeHtml(t("nt.nameLabel"))}</label>
        <input id="nt-name" class="form-input" placeholder="${escapeHtml(t("nt.namePh"))}" />
      </div>
      <div class="form-row">
        <label>${escapeHtml(t("nt.colorLabel"))}</label>
        <input id="nt-color" type="color" value="#4f7cff" style="height:34px;width:70px;background:none;border:none" />
      </div>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: t("nt.confirm"),
        cls: "btn-primary",
        onClick: async () => {
          const name = $("nt-name").value.trim();
          const color = $("nt-color").value || "#4f7cff";
          if (!name) return;
          closeModal();
          try {
            const res = await api("/api/tags", { method: "POST", body: { name, color } });
            state.tags = res.tags || [];
            renderTagFilterList();
            renderInspectorMetaOnly();
            toast(t("toast.tagAdded", { name }), "success");
          } catch (err) {
            toast(t("toast.tagAddFail", { err: err.message }), "error");
          }
        },
      },
    ]
  );
  setTimeout(() => $("nt-name").focus(), 30);
}

/* ==================== Context Menu ==================== */

function hideContextMenu() {
  $("context-menu").classList.add("hidden");
}

async function openExternalUrl(url) {
  try {
    await api("/api/app/open-url", { method: "POST", body: { url } });
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

function openAddBookmarkModal(prefillPath = "") {
  const defaultPath = prefillPath || state.currentFolder || "";
  const defaultName = defaultPath ? defaultPath.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || defaultPath : "";

  showModal(
    t("bm.title"),
    `
      <div class="form-row">
        <label>${escapeHtml(t("bm.pathLabel"))}</label>
        <div style="display:flex;gap:6px">
          <input id="bm-path-input" class="form-input" value="${escapeHtml(defaultPath)}" placeholder="${escapeHtml(t("bm.pathPh"))}" />
          <button id="btn-bm-browse" class="btn btn-secondary">${escapeHtml(t("bm.browse"))}</button>
        </div>
      </div>
      <div class="form-row">
        <label>${escapeHtml(t("bm.labelLabel"))}</label>
        <input id="bm-label-input" class="form-input" value="${escapeHtml(defaultName)}" placeholder="${escapeHtml(t("bm.labelPh"))}" />
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button id="btn-bm-use-current" class="mini-btn">${escapeHtml(t("bm.useCurrent"))}</button>
        <span class="muted">${escapeHtml(t("bm.tip"))}</span>
      </div>
    `,
    [
      { text: t("btn.cancel"), onClick: closeModal },
      {
        text: t("bm.confirm"),
        cls: "btn-primary",
        onClick: async () => {
          const p = $("bm-path-input").value.trim();
          const label = $("bm-label-input").value.trim();
          if (!p) return toast(t("bm.needPath"), "error");
          try {
            const res = await api("/api/bookmarks", {
              method: "POST",
              body: { action: "add", path: p, label },
            });
            state.bookmarks = res.bookmarks || [];
            renderBookmarks();
            closeModal();
            toast(t("toast.bmAdded", { name: label || p }), "success");
          } catch (err) {
            toast(t("toast.bmAddFail", { err: err.message }), "error");
          }
        },
      },
    ]
  );

  $("btn-bm-browse").onclick = async () => {
    const btn = $("btn-bm-browse");
    btn.disabled = true;
    btn.textContent = t("bm.browsing");
    try {
      const res = await api("/api/fs/pick-folder", {
        method: "POST",
        body: { initial_dir: $("bm-path-input").value.trim() || state.currentFolder },
      });
      if (res.path) {
        $("bm-path-input").value = res.path;
        const base = res.path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || res.path;
        $("bm-label-input").value = base;
      }
    } catch (err) {
      toast(t("toast.bmPickFail", { err: err.message }), "error");
    } finally {
      btn.disabled = false;
      btn.textContent = t("bm.browse");
    }
  };

  $("btn-bm-use-current").onclick = () => {
    if (!state.currentFolder) return;
    $("bm-path-input").value = state.currentFolder;
    const base = state.currentFolder.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || state.currentFolder;
    $("bm-label-input").value = base;
  };

  $("bm-path-input").addEventListener("input", () => {
    const p = $("bm-path-input").value.trim();
    const base = p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "";
    if (!$("bm-label-input").dataset.edited) {
      $("bm-label-input").value = base;
    }
  });
  $("bm-label-input").addEventListener("input", () => {
    $("bm-label-input").dataset.edited = "1";
  });
}

function openAboutModal(defaultTab = "about") {
  const info = state.appInfo;
  const appTitle = t("app.displayName");
  showModal(
    t("about.title", { name: appTitle }),
    `
      <div class="about-tabs">
        <button class="about-tab-btn ${defaultTab === "about" ? "active" : ""}" data-tab="about">${escapeHtml(t("about.tabAbout"))}</button>
        <button class="about-tab-btn ${defaultTab === "help" ? "active" : ""}" data-tab="help">${escapeHtml(t("about.tabHelp"))}</button>
      </div>

      <div id="tab-about" class="${defaultTab === "about" ? "" : "hidden"}" style="display:flex;flex-direction:column;gap:10px">
        <div class="about-hero">
          <div class="about-hero-left">
            <div class="about-logo">🎬</div>
            <div>
              <div style="font-size:15px;font-weight:700">${escapeHtml(appTitle)}</div>
              <div class="muted">${escapeHtml(t("about.versionLine", { version: info.version, license: info.license }))}</div>
            </div>
          </div>
          <button id="btn-check-update" class="btn btn-sm btn-primary">${escapeHtml(t("about.checkUpdate"))}</button>
        </div>

        <div id="update-status-box" class="update-status-box hidden"></div>

        <div class="about-card">
          <div><strong>${escapeHtml(t("about.descLabel"))}</strong>${escapeHtml(t("app.description"))}</div>
          <div><strong>${escapeHtml(t("about.authorLabel"))}</strong>${escapeHtml(info.copyright)}</div>
          <div><strong>${escapeHtml(t("about.licenseLabel"))}</strong>${escapeHtml(info.license)} License</div>
          <div><strong>${escapeHtml(t("about.repoLabel"))}</strong><a href="#" id="link-repo" style="color:#93c5fd">${escapeHtml(info.repo_url)}</a></div>
          <div style="display:flex;gap:8px;margin-top:4px">
            <button id="btn-open-repo" class="btn btn-sm btn-secondary">${escapeHtml(t("about.openRepo"))}</button>
            <button id="btn-open-releases" class="btn btn-sm btn-secondary">${escapeHtml(t("about.openReleases"))}</button>
          </div>
        </div>

        <div class="about-card">
          <div style="font-weight:600;color:var(--text-0)">${escapeHtml(t("about.thirdPartyTitle"))}</div>
          <div class="muted">${t("about.tpFfmpeg")}</div>
          <div class="muted">${t("about.tpWebview")}</div>
          <div class="muted">${t("about.tpPillow")}</div>
        </div>
      </div>

      <div id="tab-help" class="${defaultTab === "help" ? "" : "hidden"}" style="display:flex;flex-direction:column;gap:10px">
        <div class="about-card">
          <div style="font-weight:600;color:var(--text-0)">${escapeHtml(t("help.quickStartTitle"))}</div>
          <div>${t("help.step1")}</div>
          <div>${t("help.step2")}</div>
          <div>${t("help.step3")}</div>
          <div>${t("help.step4")}</div>
        </div>

        <table class="preview-table">
          <thead><tr><th>${escapeHtml(t("help.colKey"))}</th><th>${escapeHtml(t("help.colAction"))}</th></tr></thead>
          <tbody>
            <tr><td><kbd>←</kbd> <kbd>→</kbd> / <kbd>A</kbd> <kbd>D</kbd></td><td>${escapeHtml(t("help.kNavLR"))}</td></tr>
            <tr><td><kbd>↑</kbd> <kbd>↓</kbd> / <kbd>W</kbd> <kbd>S</kbd></td><td>${escapeHtml(t("help.kNavUD"))}</td></tr>
            <tr><td><kbd>Space</kbd></td><td>${escapeHtml(t("help.kSpace"))}</td></tr>
            <tr><td><kbd>1</kbd>-<kbd>5</kbd> / <kbd>0</kbd></td><td>${escapeHtml(t("help.kRate"))}</td></tr>
            <tr><td><kbd>F</kbd> / <kbd>M</kbd> / <kbd>Del</kbd></td><td>${escapeHtml(t("help.kOps"))}</td></tr>
            <tr><td><kbd>+</kbd> <kbd>-</kbd> / <kbd>Ctrl+Wheel</kbd></td><td>${escapeHtml(t("help.kZoom"))}</td></tr>
            <tr><td><kbd>Ctrl+A</kbd> / <kbd>Esc</kbd></td><td>${escapeHtml(t("help.kSelEsc"))}</td></tr>
          </tbody>
        </table>
      </div>
    `,
    [{ text: t("btn.close"), cls: "btn-primary", onClick: closeModal }]
  );

  document.querySelectorAll(".about-tab-btn").forEach((btn) => {
    btn.onclick = () => {
      const target = btn.dataset.tab;
      document.querySelectorAll(".about-tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
      $("tab-about").classList.toggle("hidden", target !== "about");
      $("tab-help").classList.toggle("hidden", target !== "help");
    };
  });

  $("link-repo").onclick = (e) => {
    e.preventDefault();
    openExternalUrl(info.repo_url);
  };
  $("btn-open-repo").onclick = () => openExternalUrl(info.repo_url);
  $("btn-open-releases").onclick = () => openExternalUrl(info.releases_url);

  $("btn-check-update").onclick = async () => {
    const btn = $("btn-check-update");
    const box = $("update-status-box");
    btn.disabled = true;
    btn.textContent = t("about.checking");
    box.classList.remove("hidden", "has-update");
    box.textContent = t("about.checkingMsg");
    try {
      const res = await api("/api/app/check-update");
      if (res.has_update) {
        box.classList.add("has-update");
        box.innerHTML = `
          <span>${escapeHtml(t("about.foundUpdate", { latest: res.latest_version, current: res.current_version }))}</span>
          <button id="btn-dl-release" class="btn btn-sm btn-primary">${escapeHtml(t("about.download"))}</button>
        `;
        $("btn-dl-release").onclick = () => openExternalUrl(res.release_url || info.releases_url);
      } else if (res.status === "no_releases") {
        box.textContent = t("about.noReleases", { version: info.version });
      } else if (res.status === "http_error") {
        box.textContent = t("about.updateHttpErr", { code: res.http_code || "" });
      } else if (res.status === "network_error") {
        box.textContent = t("about.updateNetErr", { err: res.error_detail || "" });
      } else {
        box.textContent = t("about.upToDate", { version: info.version });
      }
    } catch (err) {
      box.textContent = t("about.updateNetErr", { err: err.message });
    } finally {
      btn.disabled = false;
      btn.textContent = t("about.checkUpdate");
    }
  };
}

function showFolderContextMenu(x, y, folderPath, folderName) {
  const pinned = isBookmarked(folderPath);
  const menu = $("context-menu");
  const items = [
    { label: t("ctx.openFolder"), fn: () => openFolder(folderPath) },
    pinned
      ? {
          label: t("ctx.removeBookmark"),
          fn: async () => {
            const res = await api("/api/bookmarks", { method: "POST", body: { action: "remove", path: folderPath } });
            state.bookmarks = res.bookmarks || [];
            renderBookmarks();
            toast(t("toast.bmRemoved", { name: folderName }));
          },
        }
      : {
          label: t("ctx.addBookmark"),
          fn: async () => {
            const res = await api("/api/bookmarks", { method: "POST", body: { action: "add", path: folderPath, label: folderName } });
            state.bookmarks = res.bookmarks || [];
            renderBookmarks();
            toast(t("toast.bmAdded", { name: folderName }), "success");
          },
        },
    { label: t("ctx.addBookmarkCustom"), fn: () => openAddBookmarkModal(folderPath) },
    { sep: true },
    { label: t("ctx.revealFolder"), fn: () => api("/api/fs/reveal", { method: "POST", body: { path: folderPath } }) },
  ];

  menu.innerHTML = "";
  for (const it of items) {
    if (it.sep) {
      const s = document.createElement("div");
      s.className = "ctx-sep";
      menu.appendChild(s);
      continue;
    }
    const btn = document.createElement("button");
    btn.className = "ctx-item";
    btn.textContent = it.label;
    btn.onclick = () => {
      hideContextMenu();
      it.fn();
    };
    menu.appendChild(btn);
  }
  menu.style.left = `${Math.min(x, window.innerWidth - 220)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - 190)}px`;
  menu.classList.remove("hidden");
}

function showAssetContextMenu(x, y, asset) {
  const paths = state.selectedPaths.size ? [...state.selectedPaths] : [asset.path];
  const menu = $("context-menu");
  const items = [
    { label: t("ctx.lightbox"), fn: () => openLightbox() },
    { label: asset.favorite ? t("ctx.unfav") : t("ctx.fav"), fn: () => updateSelectedMeta({ favorite: !asset.favorite }) },
    { sep: true },
    { label: t("ctx.move", { count: paths.length }), fn: () => openMoveCopyModal(paths, false) },
    { label: t("ctx.copy", { count: paths.length }), fn: () => openMoveCopyModal(paths, true) },
    paths.length === 1
      ? { label: t("ctx.rename"), fn: () => openRenameSingleModal(asset) }
      : { label: t("ctx.batchRename", { count: paths.length }), fn: () => openBatchRenameModal(paths) },
    { label: t("ctx.reveal"), fn: () => api("/api/fs/reveal", { method: "POST", body: { path: asset.path } }) },
    { sep: true },
    { label: t("ctx.trash", { count: paths.length }), danger: true, fn: () => openDeleteModal(paths) },
  ];

  menu.innerHTML = "";
  for (const it of items) {
    if (it.sep) {
      const s = document.createElement("div");
      s.className = "ctx-sep";
      menu.appendChild(s);
      continue;
    }
    const btn = document.createElement("button");
    btn.className = `ctx-item ${it.danger ? "danger" : ""}`;
    btn.textContent = it.label;
    btn.onclick = () => {
      hideContextMenu();
      it.fn();
    };
    menu.appendChild(btn);
  }

  menu.style.left = `${Math.min(x, window.innerWidth - 190)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - 280)}px`;
  menu.classList.remove("hidden");
}

/* ==================== Event Listeners & Shortcuts ==================== */

function setPlaybackSpeed(spd) {
  state.playbackSpeed = spd;
  $("insp-video").playbackRate = spd;
  $("lb-video").playbackRate = spd;
  $("gallery-video").playbackRate = spd;
  if ($("btn-gal-speed")) $("btn-gal-speed").textContent = `${spd}x`;
  document.querySelectorAll(".speed-btn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.speed) === spd);
  });
}

function bindEvents() {
  document.addEventListener("click", hideContextMenu);

  // Topbar path navigation
  $("btn-up").onclick = () => {
    if (state.breadcrumbs.length >= 2) {
      openFolder(state.breadcrumbs[state.breadcrumbs.length - 2].path);
    }
  };
  $("btn-refresh").onclick = () => openFolder(state.currentFolder, true);
  $("btn-edit-path").onclick = () => {
    const inp = $("path-input");
    const bc = $("breadcrumbs");
    const editing = !inp.classList.contains("hidden");
    if (editing) {
      inp.classList.add("hidden");
      bc.classList.remove("hidden");
    } else {
      bc.classList.add("hidden");
      inp.classList.remove("hidden");
      inp.value = state.currentFolder;
      inp.focus();
      inp.select();
    }
  };
  $("path-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const p = e.target.value.trim();
      $("path-input").classList.add("hidden");
      $("breadcrumbs").classList.remove("hidden");
      if (p) openFolder(p);
    } else if (e.key === "Escape") {
      $("path-input").classList.add("hidden");
      $("breadcrumbs").classList.remove("hidden");
    }
  });
  $("btn-pin-folder").onclick = async () => {
    if (!state.currentFolder) return;
    const pinned = isBookmarked(state.currentFolder);
    const res = await api("/api/bookmarks", {
      method: "POST",
      body: { action: pinned ? "remove" : "add", path: state.currentFolder },
    });
    state.bookmarks = res.bookmarks || [];
    renderBookmarks();
    toast(pinned ? t("toast.pinRemoved") : t("toast.pinAdded"), "success");
  };
  $("btn-add-bookmark").onclick = () => openAddBookmarkModal("");
  $("btn-lang-toggle").onclick = () => {
    setLang(getLang() === "zh" ? "en" : "zh");
    applyLanguageUI();
  };
  $("btn-about").onclick = () => openAboutModal("about");
  $("app-version-badge").onclick = () => openAboutModal("about");
  $("btn-reveal-folder").onclick = () => {
    if (state.currentFolder) api("/api/fs/reveal", { method: "POST", body: { path: state.currentFolder } });
  };

  $("btn-new-folder").onclick = openNewFolderModal;
  $("btn-organize").onclick = openSmartOrganizeModal;
  $("btn-undo").onclick = async () => {
    try {
      const res = await api("/api/ops/undo", { method: "POST", body: {} });
      state.lastUndo = res.last_undo || null;
      updateUndoButton();
      if (res.ok) {
        toast(t("toast.undone", { count: res.restored }), "success");
        state.treeCache.clear();
        await openFolder(state.currentFolder);
      } else {
        toast(t("toast.undoNone"));
      }
    } catch (err) {
      toast(t("toast.undoFail", { err: err.message }), "error");
    }
  };

  $("btn-reload-drives").onclick = async () => {
    const res = await api("/api/fs/drives");
    state.drives = res.drives || [];
    state.treeCache.clear();
    renderFolderTree();
    expandAncestorsInTree(state.currentFolder);
  };
  $("btn-add-tag").onclick = openAddTagModal;

  // Search & filters
  $("search-input").addEventListener("input", (e) => {
    state.filters.search = e.target.value;
    $("btn-clear-search").classList.toggle("hidden", !e.target.value);
    applyFiltersAndRender();
  });
  $("btn-clear-search").onclick = () => {
    $("search-input").value = "";
    state.filters.search = "";
    $("btn-clear-search").classList.add("hidden");
    applyFiltersAndRender();
  };

  $("kind-filter")
    .querySelectorAll("button")
    .forEach((b) => {
      b.onclick = () => {
        $("kind-filter").querySelectorAll("button").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.filters.kind = b.dataset.kind;
        applyFiltersAndRender();
      };
    });

  $("chk-recursive").onchange = (e) => {
    state.filters.recursive = e.target.checked;
    openFolder(state.currentFolder);
  };
  $("chk-fav-only").onchange = (e) => {
    state.filters.favOnly = e.target.checked;
    applyFiltersAndRender();
  };
  $("sel-rating-filter").onchange = (e) => {
    state.filters.rating = e.target.value;
    applyFiltersAndRender();
  };
  $("sel-orientation-filter").onchange = (e) => {
    state.filters.orientation = e.target.value;
    applyFiltersAndRender();
  };
  $("sel-duration-filter").onchange = (e) => {
    state.filters.duration = e.target.value;
    applyFiltersAndRender();
  };

  $("color-filter-dots")
    .querySelectorAll("button[data-color]")
    .forEach((dot) => {
      dot.onclick = () => {
        const c = dot.dataset.color;
        state.filters.color = state.filters.color === c ? "" : c;
        $("color-filter-dots")
          .querySelectorAll("button[data-color]")
          .forEach((x) => x.classList.toggle("active", x.dataset.color === state.filters.color));
        applyFiltersAndRender();
      };
    });

  $("btn-reset-filters").onclick = () => {
    state.filters = {
      ...state.filters,
      search: "",
      kind: "all",
      favOnly: false,
      rating: "all",
      orientation: "all",
      duration: "all",
      color: "",
      tag: "",
    };
    $("search-input").value = "";
    $("btn-clear-search").classList.add("hidden");
    $("chk-fav-only").checked = false;
    $("sel-rating-filter").value = "all";
    $("sel-orientation-filter").value = "all";
    $("sel-duration-filter").value = "all";
    $("kind-filter").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.kind === "all"));
    $("color-filter-dots").querySelectorAll("button[data-color]").forEach((b) => b.classList.remove("active"));
    renderTagFilterList();
    applyFiltersAndRender();
  };

  // Sort & View
  $("sel-sort-by").onchange = (e) => {
    setSort(e.target.value, false);
  };
  $("btn-sort-dir").onclick = () => {
    state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
    state.layout.sortDir = state.sortDir;
    $("btn-sort-dir").textContent = state.sortDir === "asc" ? "↑" : "↓";
    saveLayoutPrefs();
    applyFiltersAndRender();
  };
  $("view-mode")
    .querySelectorAll("button")
    .forEach((b) => {
      b.onclick = () => {
        $("view-mode").querySelectorAll("button").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.viewMode = b.dataset.view;
        state.layout.viewMode = state.viewMode;
        saveLayoutPrefs();
        renderAssets();
        renderInspector();
      };
    });

  // Gallery / Filmstrip View controls
  const gv = $("gallery-video");
  const toggleGalPlay = () => {
    if (gv.classList.contains("hidden")) return;
    if (gv.paused) gv.play().catch(() => {});
    else gv.pause();
  };
  $("btn-gal-play").onclick = toggleGalPlay;
  gv.onclick = toggleGalPlay;
  gv.ondblclick = () => openLightbox("maximized");
  $("gallery-image").ondblclick = () => openLightbox("maximized");
  gv.addEventListener("play", () => {
    $("btn-gal-play").textContent = "⏸";
  });
  gv.addEventListener("pause", () => {
    $("btn-gal-play").textContent = "▶";
  });
  gv.addEventListener("loadedmetadata", () => {
    $("gal-dur-time").textContent = formatDuration(gv.duration) || "00:00";
    $("gal-seek").max = String(gv.duration || 100);
  });
  gv.addEventListener("timeupdate", () => {
    $("gal-cur-time").textContent = formatDuration(gv.currentTime) || "00:00";
    if (gv.duration) {
      $("gal-seek").max = String(gv.duration);
      $("gal-seek").value = String(gv.currentTime);
    }
  });
  $("gal-seek").oninput = (e) => {
    if (gv.duration) gv.currentTime = Number(e.target.value);
  };
  $("gal-volume").oninput = (e) => {
    gv.volume = Number(e.target.value);
    gv.muted = gv.volume === 0;
    $("btn-gal-mute").textContent = gv.muted ? "🔇" : "🔊";
  };
  $("btn-gal-mute").onclick = () => {
    gv.muted = !gv.muted;
    $("btn-gal-mute").textContent = gv.muted ? "🔇" : "🔊";
  };
  $("btn-gal-speed").onclick = () => {
    const speeds = [0.5, 1, 1.5, 2, 3];
    const next = speeds[(speeds.indexOf(state.playbackSpeed) + 1) % speeds.length];
    setPlaybackSpeed(next);
  };
  $("btn-gal-loop").onclick = () => {
    state.layout.galLoop = !gv.loop;
    gv.loop = state.layout.galLoop;
    $("btn-gal-loop").classList.toggle("active", gv.loop);
    saveLayoutPrefs();
  };
  $("btn-gal-prev").onclick = () => stepAsset(-1);
  $("btn-gal-next").onclick = () => stepAsset(1);
  $("btn-gal-lightbox").onclick = () => openLightbox("floating");
  $("btn-gal-fit").onclick = () => {
    const order = ["contain", "cover", "natural"];
    state.layout.galFit = order[(order.indexOf(state.layout.galFit) + 1) % order.length];
    applyGalleryMediaSizing();
    saveLayoutPrefs();
  };
  $("gal-zoom-slider").oninput = (e) => {
    state.layout.galZoom = Number(e.target.value);
    applyGalleryMediaSizing();
    saveLayoutPrefs();
  };
  $("btn-gal-zoom-in").onclick = () => {
    state.layout.galZoom = Math.min(250, (state.layout.galZoom || 100) + 15);
    applyGalleryMediaSizing();
    saveLayoutPrefs();
  };
  $("btn-gal-zoom-out").onclick = () => {
    state.layout.galZoom = Math.max(40, (state.layout.galZoom || 100) - 15);
    applyGalleryMediaSizing();
    saveLayoutPrefs();
  };
  $("btn-gal-zoom-reset").onclick = () => {
    state.layout.galZoom = 100;
    state.layout.galFit = "contain";
    applyGalleryMediaSizing();
    saveLayoutPrefs();
  };
  $("gallery-stage").addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      state.layout.galZoom = Math.max(40, Math.min(250, (state.layout.galZoom || 100) + (e.deltaY < 0 ? 10 : -10)));
      applyGalleryMediaSizing();
      saveLayoutPrefs();
    },
    { passive: false }
  );
  $("btn-gal-act-move").onclick = () => {
    const paths = state.selectedPaths.size ? [...state.selectedPaths] : state.activePath ? [state.activePath] : [];
    if (paths.length) openMoveCopyModal(paths, false);
  };
  $("btn-gal-act-rename").onclick = () => openRenameSingleModal(getActiveAsset());
  $("btn-gal-act-delete").onclick = () => {
    const paths = state.selectedPaths.size ? [...state.selectedPaths] : state.activePath ? [state.activePath] : [];
    if (paths.length) openDeleteModal(paths);
  };
  $("thumb-size").oninput = (e) => {
    document.documentElement.style.setProperty("--thumb-w", `${e.target.value}px`);
  };

  // Selection bar actions
  $("btn-select-all").onclick = () => {
    state.filteredAssets.forEach((a) => state.selectedPaths.add(a.path));
    if (!state.activePath && state.filteredAssets.length) state.activePath = state.filteredAssets[0].path;
    syncSelectionClasses();
    updateSelectionBar();
    renderInspector();
  };
  $("btn-clear-sel").onclick = () => {
    state.selectedPaths.clear();
    state.activePath = null;
    syncSelectionClasses();
    updateSelectionBar();
    renderInspector();
  };
  $("btn-batch-move").onclick = () => openMoveCopyModal([...state.selectedPaths], false);
  $("btn-batch-copy").onclick = () => openMoveCopyModal([...state.selectedPaths], true);
  $("btn-batch-rename").onclick = () => openBatchRenameModal([...state.selectedPaths]);
  $("btn-batch-delete").onclick = () => openDeleteModal([...state.selectedPaths]);

  // Inspector controls
  $("btn-open-lightbox").onclick = () => openLightbox("maximized");
  $("btn-open-lightbox-win").onclick = () => openLightbox("floating");
  document.querySelectorAll(".speed-btn").forEach((b) => {
    b.onclick = () => setPlaybackSpeed(Number(b.dataset.speed));
  });
  $("chk-insp-loop").onchange = (e) => {
    $("insp-video").loop = e.target.checked;
  };

  // Inspector video frame zoom, fit & window size presets
  $("btn-insp-fit").onclick = () => {
    state.layout.inspFit = state.layout.inspFit === "cover" ? "contain" : "cover";
    applyInspMediaSizing();
    saveLayoutPrefs();
  };
  $("insp-zoom-slider").oninput = (e) => {
    state.layout.inspZoom = Number(e.target.value);
    applyInspMediaSizing();
    saveLayoutPrefs();
  };
  $("btn-insp-zoom-reset").onclick = () => {
    state.layout.inspZoom = 100;
    applyInspMediaSizing();
    saveLayoutPrefs();
  };
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.onclick = () => {
      const presets = {
        sm: { inspectorW: 340, previewH: 240 },
        md: { inspectorW: 440, previewH: 360 },
        lg: { inspectorW: 580, previewH: 480 },
        xl: { inspectorW: Math.round(window.innerWidth * 0.56), previewH: Math.round(window.innerHeight * 0.64) },
      };
      const p = presets[btn.dataset.preset];
      if (!p) return;
      state.layout.inspectorW = p.inspectorW;
      state.layout.previewH = p.previewH;
      applyLayoutVars();
      saveLayoutPrefs();
      document.querySelectorAll(".preset-btn").forEach((b) => b.classList.toggle("active", b === btn));
    };
  });

  // Draggable splitters for 3-pane widths and preview player height
  function bindSplitterDrag(el, onDrag, onReset) {
    if (!el) return;
    el.addEventListener("dblclick", () => {
      onReset();
      applyLayoutVars();
      saveLayoutPrefs();
    });
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      el.classList.add("dragging");
      const startX = e.clientX;
      const startY = e.clientY;
      const startSide = state.layout.sidebarW;
      const startInsp = state.layout.inspectorW;
      const startPrev = state.layout.previewH;

      const onMove = (ev) => {
        onDrag(ev.clientX - startX, ev.clientY - startY, { startSide, startInsp, startPrev });
        applyLayoutVars();
      };
      const onUp = () => {
        el.classList.remove("dragging");
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        saveLayoutPrefs();
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  bindSplitterDrag(
    $("splitter-left"),
    (dx, _dy, s) => {
      state.layout.sidebarW = s.startSide + dx;
    },
    () => {
      state.layout.sidebarW = 256;
    }
  );
  bindSplitterDrag(
    $("splitter-right"),
    (dx, _dy, s) => {
      state.layout.inspectorW = s.startInsp - dx;
    },
    () => {
      state.layout.inspectorW = 440;
    }
  );
  bindSplitterDrag(
    $("splitter-preview"),
    (_dx, dy, s) => {
      state.layout.previewH = s.startPrev + dy;
    },
    () => {
      state.layout.previewH = 360;
    }
  );
  // Filmstrip height splitter in gallery mode
  if ($("splitter-gallery")) {
    const el = $("splitter-gallery");
    el.addEventListener("dblclick", () => {
      state.layout.filmstripH = 102;
      applyLayoutVars();
      saveLayoutPrefs();
    });
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      el.classList.add("dragging");
      const startY = e.clientY;
      const startH = state.layout.filmstripH;
      const onMove = (ev) => {
        state.layout.filmstripH = startH - (ev.clientY - startY);
        applyLayoutVars();
      };
      const onUp = () => {
        el.classList.remove("dragging");
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        saveLayoutPrefs();
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  // Lightbox window mode, dragging, 8-way resizing, and video zoom controls
  $("btn-lb-win-mode").onclick = () => {
    state.layout.lbMode = state.layout.lbMode === "floating" ? "maximized" : "floating";
    applyLightboxWindowGeometry();
    saveLayoutPrefs();
  };
  $("btn-lb-fit-mode").onclick = () => {
    const order = ["contain", "cover", "natural"];
    const next = order[(order.indexOf(state.layout.lbFit) + 1) % order.length];
    state.layout.lbFit = next;
    applyLightboxMediaSizing();
    saveLayoutPrefs();
  };
  $("lb-zoom-slider").oninput = (e) => {
    state.layout.lbZoom = Number(e.target.value);
    applyLightboxMediaSizing();
    saveLayoutPrefs();
  };
  $("btn-lb-zoom-in").onclick = () => {
    state.layout.lbZoom = Math.min(300, (state.layout.lbZoom || 100) + 15);
    applyLightboxMediaSizing();
    saveLayoutPrefs();
  };
  $("btn-lb-zoom-out").onclick = () => {
    state.layout.lbZoom = Math.max(30, (state.layout.lbZoom || 100) - 15);
    applyLightboxMediaSizing();
    saveLayoutPrefs();
  };
  $("btn-lb-zoom-reset").onclick = () => {
    state.layout.lbZoom = 100;
    state.layout.lbFit = "contain";
    applyLightboxMediaSizing();
    saveLayoutPrefs();
  };
  $("lb-stage").addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 10 : -10;
      state.layout.lbZoom = Math.max(30, Math.min(300, (state.layout.lbZoom || 100) + delta));
      applyLightboxMediaSizing();
      saveLayoutPrefs();
    },
    { passive: false }
  );

  // Drag floating lightbox window by topbar
  $("lb-topbar").addEventListener("mousedown", (e) => {
    if (state.layout.lbMode !== "floating") return;
    if (e.target.closest("button, input, select")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startL = state.layout.lbLeft || 0;
    const startT = state.layout.lbTop || 0;
    const onMove = (ev) => {
      state.layout.lbLeft = startL + (ev.clientX - startX);
      state.layout.lbTop = startT + (ev.clientY - startY);
      applyLightboxWindowGeometry();
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      saveLayoutPrefs();
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  });

  // 8-direction resize handles on floating lightbox window
  document.querySelectorAll(".lb-resize-handle").forEach((handle) => {
    handle.addEventListener("mousedown", (e) => {
      if (state.layout.lbMode !== "floating") return;
      e.preventDefault();
      e.stopPropagation();
      const dir = handle.dataset.dir;
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = state.layout.lbW;
      const startH = state.layout.lbH;
      const startL = state.layout.lbLeft;
      const startT = state.layout.lbTop;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        let w = startW;
        let h = startH;
        let l = startL;
        let t = startT;
        if (dir.includes("e")) w = Math.max(480, startW + dx);
        if (dir.includes("s")) h = Math.max(360, startH + dy);
        if (dir.includes("w")) {
          const nw = Math.max(480, startW - dx);
          l = startL + (startW - nw);
          w = nw;
        }
        if (dir.includes("n")) {
          const nh = Math.max(360, startH - dy);
          t = startT + (startH - nh);
          h = nh;
        }
        state.layout.lbW = w;
        state.layout.lbH = h;
        state.layout.lbLeft = l;
        state.layout.lbTop = t;
        applyLightboxWindowGeometry();
      };
      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        saveLayoutPrefs();
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  });

  window.addEventListener("resize", () => {
    applyLayoutVars();
    if (state.lightboxOpen && state.layout.lbMode === "floating") {
      applyLightboxWindowGeometry();
    }
  });
  $("btn-insp-fav").onclick = () => {
    const a = getActiveAsset();
    if (a) updateSelectedMeta({ favorite: !a.favorite });
  };
  $("insp-colors")
    .querySelectorAll(".color-chip")
    .forEach((b) => {
      b.onclick = () => updateSelectedMeta({ color_label: b.dataset.color });
    });

  const addInlineTag = async () => {
    const val = $("insp-new-tag-input").value.trim();
    if (!val) return;
    $("insp-new-tag-input").value = "";
    await updateSelectedMeta({ add_tags: [val] });
  };
  $("btn-insp-add-tag").onclick = addInlineTag;
  $("insp-new-tag-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") addInlineTag();
  });

  $("btn-save-notes").onclick = async () => {
    await updateSelectedMeta({ notes: $("insp-notes").value });
    $("notes-status").textContent = t("insp.saved");
  };
  $("btn-insp-rename").onclick = () => openRenameSingleModal(getActiveAsset());
  $("btn-insp-move").onclick = () => openMoveCopyModal([...state.selectedPaths], false);
  $("btn-insp-copy").onclick = () => openMoveCopyModal([...state.selectedPaths], true);
  $("btn-insp-reveal").onclick = () => {
    const a = getActiveAsset();
    if (a) api("/api/fs/reveal", { method: "POST", body: { path: a.path } });
  };
  $("btn-insp-delete").onclick = () => openDeleteModal([...state.selectedPaths]);

  // Lightbox controls
  $("btn-lb-close").onclick = closeLightbox;
  $("btn-lb-prev").onclick = () => stepAsset(-1);
  $("btn-lb-next").onclick = () => stepAsset(1);
  $("btn-lb-fav").onclick = () => {
    const a = getActiveAsset();
    if (a) updateSelectedMeta({ favorite: !a.favorite });
  };
  $("lb-colors")
    .querySelectorAll(".color-chip")
    .forEach((b) => {
      b.onclick = () => {
        const a = getActiveAsset();
        const target = b.dataset.color;
        const next = target === "" ? "" : a && a.color_label === target ? "" : target;
        updateSelectedMeta({ color_label: next });
      };
    });
  $("btn-lb-clear-marks").onclick = () => {
    updateSelectedMeta({ rating: 0, color_label: "", favorite: false, tags: [] });
  };
  $("btn-lb-move").onclick = () => {
    if (state.activePath) openMoveCopyModal([state.activePath], false);
  };
  $("btn-lb-delete").onclick = () => {
    if (state.activePath) openDeleteModal([state.activePath]);
  };

  // Modal close
  $("btn-modal-close").onclick = closeModal;
  $("modal-backdrop").addEventListener("click", (e) => {
    if (e.target === $("modal-backdrop")) closeModal();
  });

  // Global keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName) || "";
    if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;
    if (!$("modal-backdrop").classList.contains("hidden")) {
      if (e.key === "Escape") closeModal();
      return;
    }

    if (e.key === "Escape" && state.lightboxOpen) {
      closeLightbox();
      return;
    }

    if (e.key === " ") {
      e.preventDefault();
      if (state.lightboxOpen) {
        const lv = $("lb-video");
        if (!lv.classList.contains("hidden")) {
          if (lv.paused) lv.play().catch(() => {});
          else lv.pause();
        }
      } else if (state.viewMode === "gallery") {
        const gv = $("gallery-video");
        if (!gv.classList.contains("hidden")) {
          if (gv.paused) gv.play().catch(() => {});
          else gv.pause();
        }
      } else if (state.activePath) {
        openLightbox();
      }
      return;
    }

    const keyLower = (e.key || "").toLowerCase();
    const code = e.code || "";
    const noMod = !e.ctrlKey && !e.metaKey && !e.altKey;

    if (e.key === "ArrowRight" || (noMod && (keyLower === "d" || code === "KeyD"))) {
      e.preventDefault();
      stepAsset(1);
      return;
    }
    if (e.key === "ArrowLeft" || (noMod && (keyLower === "a" || code === "KeyA"))) {
      e.preventDefault();
      stepAsset(-1);
      return;
    }
    if (e.key === "ArrowDown" || (noMod && (keyLower === "s" || code === "KeyS"))) {
      e.preventDefault();
      const step = !state.lightboxOpen && state.viewMode === "grid" ? getGridColumnCount() : 1;
      stepAsset(step);
      return;
    }
    if (e.key === "ArrowUp" || (noMod && (keyLower === "w" || code === "KeyW"))) {
      e.preventDefault();
      const step = !state.lightboxOpen && state.viewMode === "grid" ? getGridColumnCount() : 1;
      stepAsset(-step);
      return;
    }
    if (state.lightboxOpen && (e.key === "+" || e.key === "=")) {
      e.preventDefault();
      state.layout.lbZoom = Math.min(300, (state.layout.lbZoom || 100) + 15);
      applyLightboxMediaSizing();
      saveLayoutPrefs();
      return;
    }
    if (state.lightboxOpen && (e.key === "-" || e.key === "_")) {
      e.preventDefault();
      state.layout.lbZoom = Math.max(30, (state.layout.lbZoom || 100) - 15);
      applyLightboxMediaSizing();
      saveLayoutPrefs();
      return;
    }
    if (e.key >= "0" && e.key <= "5" && state.activePath) {
      updateSelectedMeta({ rating: Number(e.key) });
      return;
    }
    if ((e.key === "f" || e.key === "F") && state.activePath) {
      const a = getActiveAsset();
      if (a) updateSelectedMeta({ favorite: !a.favorite });
      return;
    }
    if ((e.key === "m" || e.key === "M") && state.selectedPaths.size) {
      openMoveCopyModal([...state.selectedPaths], false);
      return;
    }
    if (e.key === "Delete" && state.selectedPaths.size) {
      openDeleteModal([...state.selectedPaths]);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === "a" || e.key === "A")) {
      e.preventDefault();
      $("btn-select-all").click();
      return;
    }
  });
}

setLang(getLang());
loadLayoutPrefs();
bindEvents();
bootstrap();
