"""Canonical prompt material is a JSON-compatible YAML bundle, keyed by source filename."""

import difflib
import hashlib
import json
import re
from collections import deque
from collections.abc import Mapping
from importlib.resources import files

import yaml
from ancrel_rsi_kernel.models import UnifiedDiffPayload
from ancrel_task_runtime.models import JsonObject
from pydantic import TypeAdapter

FILES = ("system.md", "variables.yaml", "rubric.yaml")
VARIABLE = re.compile(r"\{\{\s*([a-z][a-z0-9_]*)\s*\}\}")
OBJECT = TypeAdapter(JsonObject)


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def canonical(value: object) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def initial_bundle() -> JsonObject:
    directory = files("ancrel_rsi_studio_template").joinpath("bundle")
    return PromptOntologyAdapter().normalize(
        {key: directory.joinpath(key).read_bytes() for key in FILES}
    )


def synthesize(bundle: JsonObject) -> JsonObject:
    template = str(bundle["system.md"]).rstrip()
    if "next_step" not in VARIABLE.findall(template):
        template += "\n{{next_step}}"
    return {**bundle, "system.md": template + "\n"}


def render_summary(template: str, fields: dict[str, str]) -> str:
    topic = fields.get("topic", "").strip().strip("`").strip() or "Untitled"
    status = fields.get("confirmed_status") or fields.get("status") or "Unknown"
    inputs = {**fields, "clean_topic": topic, "resolved_status": status}
    return VARIABLE.sub(lambda m: inputs.get(m[1], ""), template).strip()


def file_lines(bundle: JsonObject, key: str) -> list[str]:
    value = bundle[key]
    content = str(value) if key == "system.md" else yaml.safe_dump(value, sort_keys=True)
    return content.splitlines(keepends=True)


def apply_hunks(original: list[str], lines: deque[str]) -> str:
    """Consume counted hunks, verifying every context and removed line against the base."""
    output: list[str] = []
    cursor = 0
    while lines and lines[0].startswith("@@"):
        header = re.fullmatch(
            r"@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@[^\n]*\n", lines.popleft()
        )
        if not header:
            raise ValueError("Malformed diff hunk")
        old, remove, new, add = (int(value or "1") for value in header.groups())
        start = old - 1 if remove else old
        if not cursor <= start <= len(original):
            raise ValueError("Hunk exceeds the base")
        output.extend(original[cursor:start])
        cursor = start
        if len(output) != (new - 1 if add else new):
            raise ValueError("Hunk has an inconsistent new offset")
        while remove or add:
            if not lines:
                raise ValueError("Incomplete hunk")
            line = lines.popleft()
            kind, content = line[:1], line[1:]
            if kind not in ("+", "-", " "):
                raise ValueError("Expected diff line")
            if lines and lines[0].rstrip("\n") == "\\ No newline at end of file":
                lines.popleft()
                content = content.removesuffix("\n")
            if kind in ("-", " "):
                if not remove or cursor >= len(original) or original[cursor] != content:
                    raise ValueError("Hunk does not match current material")
                cursor += 1
                remove -= 1
            if kind in ("+", " "):
                if not add:
                    raise ValueError("Hunk exceeds its new range")
                output.append(content)
                add -= 1
    return "".join(output + original[cursor:])


class PromptOntologyAdapter:
    def normalize(self, files: Mapping[str, bytes]) -> JsonObject:
        if set(files) != set(FILES):
            raise ValueError("Expected system.md, variables.yaml and rubric.yaml")
        try:
            payload = OBJECT.validate_python(
                {
                    name: (
                        files[name].decode().replace("\r\n", "\n").replace("\r", "\n")
                        if name == "system.md"
                        else yaml.safe_load(files[name])
                    )
                    for name in FILES
                },
                strict=True,
            )
        except (yaml.YAMLError, UnicodeError) as exc:
            raise ValueError("Invalid UTF-8 or YAML in prompt bundle") from exc
        errors = self.validate(payload)
        if errors:
            raise ValueError(", ".join(errors))
        return payload

    def validate(self, payload: JsonObject) -> list[str]:
        if set(payload) != set(FILES):
            return ["Expected exactly three prompt files"]
        system = payload["system.md"]
        if not isinstance(system, str) or not system.strip():
            return ["system.md must contain a template"]
        for name in FILES[1:]:
            mapping = payload[name]
            if (
                not isinstance(mapping, dict)
                or not mapping
                or not all(isinstance(v, str) and v.strip() for v in mapping.values())
            ):
                return [f"{name} must map names to nonempty descriptions"]
        variables = payload["variables.yaml"]
        assert isinstance(variables, dict)
        if not all(re.fullmatch("[a-z][a-z0-9_]*", key) for key in variables):
            return ["Invalid variable name"]
        remaining = VARIABLE.sub("", system)
        if "{{" in remaining or "}}" in remaining:
            return ["Malformed variable reference"]
        return [
            f"Undeclared variable: {key}"
            for key in sorted(set(VARIABLE.findall(system)) - variables.keys())
        ]

    def compute_digest(self, payload: JsonObject) -> str:
        return digest(self.serialize(payload))

    def compute_diff(self, base: JsonObject, candidate: JsonObject) -> UnifiedDiffPayload:

        return UnifiedDiffPayload(
            diff="".join(
                line if line.endswith("\n") else line + "\n\\ No newline at end of file\n"
                for key in FILES
                for line in difflib.unified_diff(
                    file_lines(base, key), file_lines(candidate, key), f"a/{key}", f"b/{key}"
                )
            ),
            label="Support summary",
        )

    def apply_patch(self, base: JsonObject, patch: UnifiedDiffPayload) -> JsonObject:
        files = {key: "".join(file_lines(base, key)).encode() for key in FILES}
        lines = deque(patch.diff.splitlines(keepends=True))
        changed: set[str] = set()
        while lines:
            name = lines.popleft().removeprefix("--- a/").removesuffix("\n")
            if (
                name not in FILES
                or name in changed
                or not lines
                or lines.popleft() != f"+++ b/{name}\n"
                or not lines
                or not lines[0].startswith("@@")
            ):
                raise ValueError("Expected one unified diff per bundle file")
            changed.add(name)
            files[name] = apply_hunks(file_lines(base, name), lines).encode()
        return self.normalize(files)

    def serialize(self, payload: JsonObject) -> bytes:
        return canonical(payload) + b"\n"

    def deserialize(self, data: bytes) -> JsonObject:
        result = OBJECT.validate_json(data, strict=True)
        errors = self.validate(result)
        if errors:
            raise ValueError(", ".join(errors))
        return result
