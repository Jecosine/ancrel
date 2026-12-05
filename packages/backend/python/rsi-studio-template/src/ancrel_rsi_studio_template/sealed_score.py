"""Trusted child entry points. Only the judge and its fixture installer open sealed rows."""

import os
import shutil
import sys
from functools import lru_cache
from pathlib import Path

from ancrel_task_runtime.models import JsonObject

from ancrel_rsi_studio_template.adapters.evolution import SummaryCase
from ancrel_rsi_studio_template.adapters.ontology import PromptOntologyAdapter, digest


@lru_cache(maxsize=8)
def template(sha: str) -> str:
    data = (Path(os.environ["PROMPT_STUDIO_ARTIFACTS"]) / sha).read_bytes()
    if digest(data) != sha:
        raise ValueError("Candidate digest mismatch")
    return str(PromptOntologyAdapter().deserialize(data)["system.md"])


def score(row: JsonObject, sha: str, artifact_uri: str | None) -> int:
    return SummaryCase.model_validate(row).score(template(sha))


if __name__ == "__main__":
    source = (
        Path(__file__).parent / "../../../../../../examples/be.rsi-studio-template/sealed_holdout"
    )
    window = Path(sys.argv[1])
    window.mkdir()
    for name in ("window.json", "cases.jsonl"):
        target = window / name
        shutil.copyfile(source / name, target)
        target.chmod(0o444)
    window.chmod(0o555)
