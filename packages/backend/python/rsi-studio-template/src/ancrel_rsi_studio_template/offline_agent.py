"""A deterministic session transport. Each operation is delivered at most once per session."""

import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from ancrel_rsi_kernel.agent import send_turn_reconciled
from ancrel_rsi_kernel.errors import DeliveryUnknownError
from ancrel_rsi_kernel.ports.runtime import DeliveryStatus, ExecutorCapabilities, SessionBinding
from ancrel_rsi_kernel.storage import KernelDatabase, one
from ancrel_task_runtime.errors import InvalidStateTransitionError
from ancrel_task_runtime.models import JsonObject
from pydantic import BaseModel, Field

from .adapters.ontology import PromptOntologyAdapter, canonical, digest, synthesize


class Session(BaseModel):
    binding: SessionBinding
    candidate: JsonObject | None = None
    proposals: dict[str, JsonObject] = Field(default_factory=dict)
    waiting: bool = False
    interrupted: bool = False


class OfflinePromptAgentExecutor:
    def __init__(
        self,
        db: KernelDatabase | None = None,
        *,
        data_dir: Path | None = None,
        simulate_delivery_unknown: bool = False,
    ) -> None:
        if db is None:
            root = data_dir or Path(os.getenv("PROMPT_STUDIO_WORKSPACE", ".prompt-studio")) / "data"
            root.mkdir(parents=True, exist_ok=True)
            db = KernelDatabase(root / "kernel.sqlite3")
        self.db = db
        # Latest local views for callers inspecting a turn's candidate. SQLite owns the state.
        self.sessions: dict[str, Session] = {}
        self.simulate_delivery_unknown = simulate_delivery_unknown

    def capabilities(self) -> ExecutorCapabilities:
        return ExecutorCapabilities(native_questions=True, interrupt=True, resume=True)

    async def start_session(self, binding: SessionBinding) -> str:
        session_id = "session-" + digest(canonical(binding.model_dump()))
        with self.db.transaction(write=True) as db:
            db.execute(
                "INSERT INTO agent_sessions VALUES (?,?) ON CONFLICT(session_id) DO NOTHING",
                (session_id, Session(binding=binding).model_dump_json()),
            )
            self.sessions[session_id] = self._load_session(db, session_id)
        return session_id

    @staticmethod
    def _load_session(db: sqlite3.Connection, session_id: str) -> Session:
        row = one(db, "SELECT state FROM agent_sessions WHERE session_id=?", session_id)
        return Session.model_validate_json(row["state"])

    @contextmanager
    def _turn(self, session_id: str) -> Iterator[tuple[sqlite3.Connection, Session]]:
        with self.db.transaction(write=True) as db:
            session = self._load_session(db, session_id)
            yield db, session
            db.execute(
                "UPDATE agent_sessions SET state=? WHERE session_id=?",
                (session.model_dump_json(), session_id),
            )
        self.sessions[session_id] = session

    async def attach_session(self, session_id: str) -> None:
        with self._turn(session_id) as (_, session):
            session.interrupted = False

    async def send_turn(self, session_id: str, operation_id: str, prompt: str) -> DeliveryStatus:
        payload_digest = digest(prompt.encode())
        with self._turn(session_id) as (db, session):
            receipt = db.execute(
                "SELECT payload_digest FROM agent_operations WHERE session_id=? AND operation_id=?",
                (session_id, operation_id),
            ).fetchone()
            if receipt:
                if receipt["payload_digest"] != payload_digest:
                    raise ValueError("Operation already binds another turn")
                return "delivered"
            if session.interrupted:
                raise InvalidStateTransitionError("Attach the interrupted session first")
            if prompt == "question":
                session.waiting = True
            elif session.waiting:
                if prompt != "continue":
                    raise ValueError("Choose continue to resume the evaluation")
                session.waiting = False
            else:
                bundle = PromptOntologyAdapter().deserialize(prompt.encode())
                session.candidate = synthesize(bundle)
                session.proposals[operation_id] = session.candidate
            db.execute(
                "INSERT INTO agent_operations VALUES (?,?,?)",
                (session_id, operation_id, payload_digest),
            )
        return "delivery_unknown" if self.simulate_delivery_unknown else "delivered"

    async def interrupt(self, session_id: str) -> None:
        with self._turn(session_id) as (_, session):
            session.interrupted = True

    async def reconcile_operation(self, session_id: str, operation_id: str) -> DeliveryStatus:
        with self.db.transaction() as db:
            receipt = db.execute(
                "SELECT 1 FROM agent_operations WHERE session_id=? AND operation_id=?",
                (session_id, operation_id),
            ).fetchone()
        return "delivered" if receipt else "not_delivered"

    async def deliver(self, session_id: str, operation_id: str, prompt: str) -> None:
        status = await send_turn_reconciled(self, session_id, operation_id, prompt, lambda _: False)
        if status != "delivered":
            raise DeliveryUnknownError("Turn requires reconciliation")

    async def propose(self, session_id: str, operation_id: str, bundle: JsonObject) -> JsonObject:
        await self.deliver(
            session_id, operation_id, PromptOntologyAdapter().serialize(bundle).decode()
        )
        with self.db.transaction() as db:
            proposal = self._load_session(db, session_id).proposals.get(operation_id)
        # Pre-upgrade turns stored only the input digest and the latest session candidate.
        # Delivery checked that digest, so this deterministic result is replayable too.
        return proposal if proposal is not None else synthesize(bundle)
