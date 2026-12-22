"""Print the native catalog export to stdout."""

import json

from . import __version__


def manifest() -> dict[str, str]:
    return {
        "id": "be.research-workflow",
        "ecosystem": "pypi",
        "language": "python",
        "name": "ancrel-research-workflow",
        "version": __version__,
        "entrypoint": "ancrel_research_workflow",
        "contractRef": "/schemas/exploration.v1.json",
        "testCommand": "uv run pytest research-workflow/tests",
    }


if __name__ == "__main__":
    print(json.dumps(manifest(), indent=2))
