"""Print the native catalog export to stdout."""

import json

from . import __version__


def manifest() -> dict[str, str]:
    return {
        "id": "be.rsi-kernel",
        "ecosystem": "pypi",
        "language": "python",
        "name": "ancrel-rsi-kernel",
        "version": __version__,
        "entrypoint": "ancrel_rsi_kernel",
        "contractRef": "/schemas/rsi-release.v1.json",
        "testCommand": "uv run pytest rsi-kernel/tests",
    }


if __name__ == "__main__":
    print(json.dumps(manifest(), indent=2))
