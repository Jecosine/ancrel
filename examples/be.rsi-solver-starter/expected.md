# Walk through a scheduling review

From the repository root run the following in one terminal.

```sh
cd packages/backend/python
uv sync --locked
SOLVER_MODE=dev_trusted_local SOLVER_WORKSPACE="$(mktemp -d)" uv run ancrel-solver-starter serve --port 8770
```

From another terminal at the repository root run `sh examples/be.rsi-solver-starter/walkthrough.sh`
with jq and uv on PATH. The script prints a scoped unified diff, an explicit publication refusal,
a budget-exhausted experiment with two charged evaluations, a nonempty Pareto front, occupied
behavior cells and a terminal event. Runtime, memory, the number of occupied cells and IDs vary.
Lower objective values are preferred. A gap of zero certifies that a feasible schedule attains
its lower bound.

To run the synthetic sealed example, copy `sealed_benchmarks/` outside the checkout, make its
two files mode 0444 and its directory 0555, and start the debug host with `SOLVER_SEALED_DIR`
pointing to that copy. Use `experiment compare --max-generations 1 --max-evaluations 1` to
freeze the four winners and inspect aggregate paired results. In deployment the judge identity
alone receives filesystem access to the hidden window. The public fixture is for demonstrations.

Run `console/install.sh` from this example directory, then `pnpm -C console dev`.
The Vite proxy forwards HTTP and SSE to port 8770. Stop the host with Ctrl-C.
