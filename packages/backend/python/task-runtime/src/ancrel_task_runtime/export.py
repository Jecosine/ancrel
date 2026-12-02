"""Run python -m ancrel_task_runtime.export from an editable source checkout."""

import json
import tomllib
from pathlib import Path


def manifest(package_dir: Path) -> dict[str, str]:
    with (package_dir / "pyproject.toml").open("rb") as project_file:
        project = tomllib.load(project_file)["project"]
    return {
        "id": "be.task-runtime",
        "ecosystem": "pypi",
        "name": project["name"],
        "version": project["version"],
        "entrypoint": "ancrel_task_runtime",
        "language": "python",
        "contractRef": "/schemas/rsi-task.v1.json",
        "testCommand": "cd packages/backend/python && uv run pytest task-runtime/tests",
    }


if __name__ == "__main__":
    package = Path(__file__).resolve().parents[2]
    (package / "ancrel.export.json").write_text(
        json.dumps(manifest(package), indent=2) + "\n", encoding="utf-8"
    )
