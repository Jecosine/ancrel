"""Generate the catalog manifest from the member's frozen project metadata."""

import json
import tomllib
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[2]


def manifest() -> dict[str, str]:
    project = tomllib.loads((PACKAGE / "pyproject.toml").read_text())["project"]
    return {
        "id": "be.rsi-studio-template",
        "ecosystem": "pypi",
        "language": "python",
        "name": project["name"],
        "version": project["version"],
        "entrypoint": project["scripts"]["ancrel-prompt-studio"],
        "contractRef": "/schemas/cli-envelope.v1.json",
        "testCommand": "uv run pytest rsi-studio-template/tests",
    }


if __name__ == "__main__":
    (PACKAGE / "ancrel.export.json").write_text(json.dumps(manifest(), indent=2) + "\n")
