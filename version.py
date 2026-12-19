"""Single source of truth for ReelCull version, copyright, and repository metadata."""

__version__ = "1.1.0"

APP_NAME = "ReelCull"
APP_DISPLAY_NAME = "ReelCull 视频素材管理器"
APP_SUBTITLE = "视频素材管家"
APP_DESCRIPTION = "Free Windows footage culling app: hover to preview, WASD + 1-5 to rate and organize clips. 免费开源视频素材审片工具。"
AUTHOR = "Jackey0yu"
COPYRIGHT = "Copyright (c) 2026 Jackey0yu"
LICENSE_NAME = "MIT"
REPO_OWNER = "Jackey0yu"
REPO_NAME = "ReelCull"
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
