"""HTTP control plane shared by the host and client."""

ROUTES = {
    "scope": ("GET", "scope"),
    "draft.open": ("POST", "drafts"),
    "draft.show": ("GET", "drafts/{draft_id}"),
    "draft.patch": ("PATCH", "drafts/{draft_id}"),
    "draft.diff": ("GET", "drafts/{draft_id}/diff"),
    "eval.run": ("POST", "evals"),
    "release.preview": ("POST", "releases/preview"),
    "release.publish": ("POST", "releases/publish"),
    "release.revert": ("POST", "releases/revert"),
    "experiment.run": ("POST", "experiments"),
    "experiment.compare": ("POST", "experiments/compare"),
    "experiment.status": ("GET", "experiments/{experiment_id}"),
    "experiment.archive": ("GET", "experiments/{experiment_id}/archive"),
    "experiment.diff": ("GET", "experiments/{experiment_id}/diff"),
    "experiment.grid": ("GET", "experiments/{experiment_id}/grid"),
    "experiment.pareto": ("GET", "experiments/{experiment_id}/pareto"),
}
