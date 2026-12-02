"""Verified immutable files on a local volume."""

import hashlib
import os
from collections.abc import Callable
from pathlib import Path
from tempfile import NamedTemporaryFile

from .models import ArtifactRef
from .storage import InvalidRequestError, digest, new_id


def atomic_write(
    path: Path, data: bytes, *, before_replace: Callable[[Path], None] | None = None
) -> None:
    with NamedTemporaryFile(dir=path.parent, delete=False) as staged:
        temp = Path(staged.name)
        try:
            staged.write(data)
            staged.flush()
            os.fsync(staged.fileno())
            staged.seek(0)
            if hashlib.file_digest(staged, "sha256").hexdigest() != digest(data):
                raise OSError("Staged content digest mismatch")
            if before_replace is not None:
                before_replace(temp)
            os.replace(temp, path)
            directory = os.open(path.parent, os.O_RDONLY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
        finally:
            temp.unlink(missing_ok=True)


def assert_baseline_eligible(ref: ArtifactRef) -> None:
    if not ref.complete:
        raise InvalidRequestError("An incomplete artifact cannot become a baseline")


class LocalArtifactStore:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def put(
        self, data: bytes, parent_artifact_id: str | None = None, *, complete: bool = True
    ) -> ArtifactRef:
        if parent_artifact_id is not None:
            self._ref(parent_artifact_id)
        identifier = new_id()
        ref = ArtifactRef(
            artifact_id=identifier,
            relative_uri=identifier,
            parent_artifact_id=parent_artifact_id,
            sha256=digest(data),
            bytes=len(data),
            complete=complete,
        )
        atomic_write(self.root / identifier, data)
        atomic_write(self.root / (identifier + ".json"), ref.model_dump_json().encode())
        return ref

    def _ref(self, identifier: str) -> ArtifactRef:
        if len(identifier) != 32 or any(c not in "0123456789abcdef" for c in identifier):
            raise InvalidRequestError("Invalid artifact identifier")
        return ArtifactRef.model_validate_json((self.root / (identifier + ".json")).read_bytes())

    def read(self, ref: ArtifactRef) -> bytes:
        if ref != self._ref(ref.artifact_id):
            raise InvalidRequestError("Artifact metadata mismatch")
        data = (self.root / ref.artifact_id).read_bytes()
        if len(data) != ref.bytes or digest(data) != ref.sha256:
            raise OSError("Stored artifact digest mismatch")
        return data
