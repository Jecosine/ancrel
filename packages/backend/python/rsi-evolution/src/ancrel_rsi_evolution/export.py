"""Print the native catalog export to stdout."""

import json

from . import __version__


def manifest() -> dict[str, str]:
    return {
        "id": "be.rsi-evolution",
        "ecosystem": "pypi",
        "language": "python",
        "name": "ancrel-rsi-evolution",
        "version": __version__,
        "entrypoint": "ancrel_rsi_evolution",
        "contractRef": "/schemas/rsi-evolution.v1.json",
        "testCommand": "uv run pytest rsi-evolution/tests",
    }


if __name__ == "__main__":
    print(json.dumps(manifest(), indent=2))
