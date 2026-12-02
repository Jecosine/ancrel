"""Single-use decisions bound to an authenticated human and a versioned target."""

from collections.abc import Callable
from datetime import datetime
from typing import Literal

from ancrel_task_runtime.errors import InterventionExpiredError
from ancrel_task_runtime.models import Identifier, InterventionKind, WireModel
from pydantic import AwareDatetime

from .errors import CapabilityUnauthorizedError, RevisionConflictError
from .storage import InvalidRequestError, KernelDatabase, new_id, now, one


class Decision(WireModel):
    decision_id: Identifier
    kind: InterventionKind
    target: Identifier
    revision: Identifier
    actor: Identifier
    prompt: Identifier
    deadline: AwareDatetime
    status: Literal["pending", "answered", "expired"] = "pending"
    answer: str | bool | None = None


class QuestionDecisionEngine:
    def __init__(self, db: KernelDatabase, clock: Callable[[], datetime] = now) -> None:
        self.db = db
        self.clock = clock

    def open(
        self,
        *,
        kind: InterventionKind,
        target: str,
        revision: str,
        actor: str,
        prompt: str,
        deadline: datetime,
    ) -> Decision:
        decision = Decision(
            decision_id=new_id(),
            kind=kind,
            target=target,
            revision=revision,
            actor=actor,
            deadline=deadline,
            prompt=prompt,
        )
        if decision.deadline <= self.clock():
            raise InterventionExpiredError("Decision deadline has passed")
        with self.db.transaction(write=True) as db:
            db.execute(
                "INSERT INTO decisions VALUES (?,?)",
                (decision.decision_id, decision.model_dump_json()),
            )
        return decision

    def respond(
        self,
        decision_id: str,
        *,
        kind: InterventionKind,
        target: str,
        revision: str,
        actor: str,
        answer: str | bool,
    ) -> Decision:
        with self.db.transaction(write=True) as db:
            item = Decision.model_validate_json(
                one(db, "SELECT record FROM decisions WHERE id=?", decision_id)["record"]
            )
            if actor != item.actor or kind != item.kind or target != item.target:
                raise CapabilityUnauthorizedError("Decision binding mismatch")
            if revision != item.revision or item.status == "answered":
                raise RevisionConflictError("Decision is stale or already answered")
            if item.status == "expired" or self.clock() >= item.deadline:
                item = item.model_copy(update={"status": "expired"})
            else:
                if item.kind == "question":
                    if not isinstance(answer, str) or not answer.strip():
                        raise InvalidRequestError("Question requires a text answer")
                elif type(answer) is not bool:
                    raise InvalidRequestError("Approval requires an explicit boolean decision")
                item = item.model_copy(update={"status": "answered", "answer": answer})
            db.execute(
                "UPDATE decisions SET record=? WHERE id=?", (item.model_dump_json(), decision_id)
            )
        if item.status == "expired":
            raise InterventionExpiredError("Decision deadline has passed")
        return item
