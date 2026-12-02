"""Commit a prepared static site on Linux or macOS without unmounting its live paths."""

import ctypes
import fcntl
import json
import os
from pathlib import Path
import shutil
import sys


def exchange(left, right):
    # Node's rename cannot atomically replace a nonempty directory.
    libc = ctypes.CDLL(None, use_errno=True)
    if sys.platform == "darwin":
        result = libc.renamex_np(os.fsencode(left), os.fsencode(right), 2)  # RENAME_SWAP
    elif sys.platform.startswith("linux"):
        result = libc.renameat2(-100, os.fsencode(left), -100, os.fsencode(right), 2)  # RENAME_EXCHANGE
    else:
        raise RuntimeError("Atomic directory exchange requires Linux or macOS")
    if result != 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))


site, stage, candidate = map(Path, sys.argv[1:4])
release, mode = sys.argv[4:]
# The kernel releases this lock even if a publisher exits mid-transaction.
lock = os.open(site.parent, os.O_RDONLY)
try:
    fcntl.flock(lock, fcntl.LOCK_EX)
    archive = site / "v"
    if mode == "new":
        if (archive / release).exists():
            sys.exit(f"Concurrent publication of /v/{release}/: retry to verify the immutable snapshot")
        candidate.rename(stage / "v" / release)
    if archive.exists():
        for version in archive.iterdir():
            shutil.copytree(version, stage / "v" / version.name, copy_function=os.link, symlinks=True)
    # Materialize the discovery view from the immutable versions under the same lock.
    catalog = stage / "api/v1/catalog"
    releases = {}
    for version in sorted((stage / "v").iterdir()):
        source = version / "api/v1/catalog"
        if (source / "releases.json").is_file():
            releases.update(json.loads((source / "releases.json").read_bytes())["releases"])
            shutil.copytree(source / "r" / version.name, catalog / "r" / version.name, copy_function=os.link)
    if release in releases:
        (catalog / "releases.json").write_text(json.dumps({"latest": release, "releases": releases}, indent=2, sort_keys=True) + "\n")
        # The build directory and served site expose the same atomically promoted API.
        api_alias = site.parent / "api"
        if not os.path.lexists(api_alias):
            api_alias.symlink_to(Path(site.name) / "api", target_is_directory=True)
    if site.exists():
        exchange(stage, site)
    else:
        stage.rename(site)
finally:
    os.close(lock)
