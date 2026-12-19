"""True standalone native desktop window for ClipVault (Windows WebView2 via pywebview).

Never opens in an external browser; runs an embedded localhost server and renders
inside its own native Windows application window.
"""

import argparse
import os
import threading

import webview

from server import DATA_DIR, DEFAULT_TEST_FOLDER, find_open_port, start_server
from version import APP_DISPLAY_NAME, __version__


def main() -> None:
    parser = argparse.ArgumentParser(description="ClipVault Native Desktop App")
    parser.add_argument("--folder", type=str, default="")
    parser.add_argument("--port", type=int, default=0)
    args, _ = parser.parse_known_args()

    preferred_folder = args.folder
    if not preferred_folder and os.path.isdir(DEFAULT_TEST_FOLDER):
        preferred_folder = DEFAULT_TEST_FOLDER

    window_holder = {"win": None}

    def pick_folder_native(initial_dir: str) -> str:
        win = window_holder["win"]
        if win is None:
            return ""
        dlg_type = getattr(getattr(webview, "FileDialog", None), "FOLDER", getattr(webview, "FOLDER_DIALOG", 20))
        res = win.create_file_dialog(dlg_type, directory=initial_dir or "")
        if res and len(res) > 0:
            return str(res[0])
        return ""

    port = find_open_port(args.port if args.port > 0 else 18765)
    httpd, actual_port = start_server(
        port=port,
        default_folder=preferred_folder,
        folder_picker=pick_folder_native,
    )
    url = f"http://127.0.0.1:{actual_port}"

    srv_thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    srv_thread.start()

    storage_dir = DATA_DIR / "webview_storage"
    storage_dir.mkdir(parents=True, exist_ok=True)

    window = webview.create_window(
        title=f"{APP_DISPLAY_NAME} v{__version__}",
        url=url,
        width=1520,
        height=940,
        min_size=(1024, 660),
        resizable=True,
        background_color="#0d1017",
    )
    window_holder["win"] = window

    try:
        webview.start(
            gui="edgechromium",
            private_mode=False,
            storage_path=str(storage_dir),
            debug=False,
        )
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    main()
