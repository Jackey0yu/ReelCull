"""Desktop launcher for ClipVault Video Asset Manager.

Starts the local HTTP server and opens a chromeless native-looking app window
using Microsoft Edge or Google Chrome (--app mode), falling back to default browser.
"""

import argparse
import os
import shutil
import subprocess
import threading
import time
import webbrowser

from server import DEFAULT_TEST_FOLDER, find_open_port, start_server


def find_chromium_browser() -> str:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for path in candidates:
        if os.path.isfile(path):
            return path
    for name in ("msedge", "chrome"):
        found = shutil.which(name)
        if found:
            return found
    return ""


def main() -> None:
    parser = argparse.ArgumentParser(description="Launch ClipVault Video Asset Manager")
    parser.add_argument("--folder", type=str, default=DEFAULT_TEST_FOLDER)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    port = find_open_port(args.port)
    httpd, actual_port = start_server(port=port, default_folder=args.folder)
    url = f"http://127.0.0.1:{actual_port}"
    print(f"ClipVault running at {url}", flush=True)

    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()

    if not args.no_browser:
        time.sleep(0.35)
        browser = find_chromium_browser()
        if browser:
            subprocess.Popen([browser, f"--app={url}", "--window-size=1600,980"])
        else:
            webbrowser.open(url)

    try:
        while t.is_alive():
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        httpd.shutdown()
        httpd.server_close()


if __name__ == "__main__":
    main()
