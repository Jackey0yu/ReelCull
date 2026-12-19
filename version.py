"""Single source of truth for ClipVault version, copyright, and repository metadata."""

__version__ = "1.0.0"

APP_NAME = "ClipVault"
APP_DISPLAY_NAME = "ClipVault 视频素材管理器"
APP_SUBTITLE = "视频素材管家"
APP_DESCRIPTION = "Windows 本地视频与图片素材高速预览、标记、筛选与归类整理软件"
AUTHOR = "Jackey0yu"
COPYRIGHT = "Copyright (c) 2026 Jackey0yu"
LICENSE_NAME = "MIT"
REPO_OWNER = "Jackey0yu"
REPO_NAME = "ClipVault"
REPO_URL = f"https://github.com/{REPO_OWNER}/{REPO_NAME}"
RELEASES_API_URL = f"https://api.github.com/repos/{REPO_OWNER}/{REPO_NAME}/releases/latest"
RELEASES_PAGE_URL = f"{REPO_URL}/releases"
ISSUES_URL = f"{REPO_URL}/issues"


def version_tuple(v: str = __version__) -> tuple[int, int, int, int]:
    cleaned = v.strip().lstrip("vV").split("-", 1)[0]
    parts = [int(x) for x in cleaned.split(".") if x.isdigit()]
    while len(parts) < 4:
        parts.append(0)
    return (parts[0], parts[1], parts[2], parts[3])


def get_app_info() -> dict:
    return {
        "name": APP_NAME,
        "display_name": APP_DISPLAY_NAME,
        "version": __version__,
        "description": APP_DESCRIPTION,
        "author": AUTHOR,
        "copyright": COPYRIGHT,
        "license": LICENSE_NAME,
        "repo_url": REPO_URL,
        "releases_url": RELEASES_PAGE_URL,
        "issues_url": ISSUES_URL,
    }
