"""Process-local reference implementation of the optional host routing contract."""

from collections.abc import Mapping
from dataclasses import dataclass, field
from threading import RLock

from ancrel_task_runtime.models import JsonObject, Sha256
from pydantic import TypeAdapter

from .errors import RevisionConflictError
from .models import ExternalRevert, Ratio
from .ports.commit import ApplyResult, RolloutState, ShadowReport, TargetSnapshot
from .storage import InvalidRequestError, canonical, digest


@dataclass
class _Rollout:
    uri: str
    baseline: str
    candidate: str
    state: RolloutState
    samples: int = 0
    diverged: int = 0
    violations: set[str] = field(default_factory=set)


class InMemoryRolloutAdapter:
    """Route changes and material writes have separate lifetimes."""

    supports_external_revert = True

    def __init__(self, targets: Mapping[str, bytes] | None = None) -> None:
        self._targets = dict(targets or {})
        self._rollouts: dict[str, _Rollout] = {}
        self._current: dict[str, str] = {}
        self._lock = RLock()

    def inspect_target(self, uri: str) -> TargetSnapshot:
        with self._lock:
            return TargetSnapshot(digest=digest(self._targets.get(uri, b"")))

    def apply_conditional(self, uri: str, expected_digest: str, payload: bytes) -> ApplyResult:
        with self._lock:
            if self.inspect_target(uri).digest != expected_digest:
                raise RevisionConflictError("Target digest changed")
            self._targets[uri] = payload
            return ApplyResult(post_digest=digest(payload))

    def verify_applied(self, uri: str, expected_post_digest: str) -> bool:
        return self.inspect_target(uri).digest == expected_post_digest

    def revert_external(self, request: ExternalRevert, previous_payload: bytes) -> ApplyResult:
        return self.apply_conditional(
            request.target_uri, request.expected_target_digest, previous_payload
        )

    async def start_shadow(self, uri: str, candidate_digest: str, window_id: str) -> RolloutState:
        key = digest(canonical([uri, window_id]))
        with self._lock:
            if key in self._rollouts:
                existing = self._rollouts[key]
                if existing.candidate != candidate_digest:
                    raise RevisionConflictError("Shadow window already pins another candidate")
                return existing.state
            baseline = self.inspect_target(uri).digest
            if uri in self._current:
                previous = self._rollouts[self._current[uri]].state
                if previous.phase in ("shadow", "canary"):
                    raise RevisionConflictError("Target already has an open rollout")
                baseline = previous.active_digest
            candidate_digest = TypeAdapter(Sha256).validate_python(candidate_digest)
            state = RolloutState(
                rollout_id=key, phase="shadow", traffic_ratio=0, active_digest=baseline
            )
            self._rollouts[key] = _Rollout(uri, baseline, candidate_digest, state)
            self._current[uri] = key
            return state

    async def record_shadow_observation(
        self, rollout_id: str, observation: JsonObject
    ) -> ShadowReport:
        diverged = observation.get("diverged", False)
        violations = observation.get("invariant_violations", [])
        if (
            not isinstance(diverged, bool)
            or not isinstance(violations, list)
            or not all(isinstance(item, str) for item in violations)
        ):
            raise InvalidRequestError("Invalid shadow observation")
        with self._lock:
            run = self._rollouts[rollout_id]
            if run.state.phase != "shadow":
                raise RevisionConflictError("Shadow window is closed")
            run.samples += 1
            run.diverged += int(diverged)
            run.violations.update(item for item in violations if isinstance(item, str))
            return ShadowReport(
                rollout_id=rollout_id,
                sample_count=run.samples,
                divergence_rate=run.diverged / run.samples,
                invariant_violations=tuple(sorted(run.violations)),
                verdict="failed" if run.violations or run.diverged else "passed",
            )

    async def promote_canary(self, rollout_id: str, traffic_ratio: Ratio) -> RolloutState:
        with self._lock:
            run = self._rollouts[rollout_id]
            if run.state.phase not in ("shadow", "canary") or not (
                0 < traffic_ratio <= 1 and traffic_ratio >= run.state.traffic_ratio
            ):
                raise RevisionConflictError("Invalid canary transition")
            run.state = RolloutState(
                rollout_id=rollout_id,
                phase="promoted" if traffic_ratio == 1 else "canary",
                traffic_ratio=traffic_ratio,
                active_digest=run.candidate,
            )
            return run.state

    async def rollback_rollout(self, rollout_id: str, reason: str) -> RolloutState:
        if not reason.strip():
            raise InvalidRequestError("Routing rollback requires a reason")
        with self._lock:
            run = self._rollouts[rollout_id]
            if self._current[run.uri] != rollout_id:
                raise RevisionConflictError("A newer rollout owns the route")
            run.state = RolloutState(
                rollout_id=rollout_id,
                phase="rolled_back",
                traffic_ratio=0,
                active_digest=run.baseline,
            )
            return run.state

    async def get_state(self, rollout_id: str) -> RolloutState:
        with self._lock:
            return self._rollouts[rollout_id].state
