"""Fixed subprocess entry point for the twelve synthetic rendering cases."""

import sys
from pathlib import Path

from ancrel_rsi_kernel.models import FrozenEvalContext
from pydantic import TypeAdapter

from .adapters.evidence import Profile, PromptEvidenceEvaluator
from .adapters.ontology import PromptOntologyAdapter


def main() -> None:
    path, profile, frozen = sys.argv[1:]
    material = PromptOntologyAdapter().deserialize(Path(path).read_bytes())
    evaluator = PromptEvidenceEvaluator(
        lambda _: material, TypeAdapter(Profile).validate_python(profile)
    )
    run = evaluator.render_cases(FrozenEvalContext.model_validate_json(frozen))
    print(run.model_dump_json())


if __name__ == "__main__":
    main()
