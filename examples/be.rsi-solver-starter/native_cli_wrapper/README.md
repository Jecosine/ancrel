# Run a Rust scheduler

From this directory build with `cargo build --release --locked`. Run
`uv run --project ../../../packages/backend/python python demo.py target/release/solver-native`.
The demo explicitly uses the local debug profile. It prints two untrusted development outcomes.

For each case the bridge starts the binary with `--seed INTEGER`, writes one JSON object to stdin
and reads one JSON placement array from stdout. Diagnostics belong on stderr. Machine entries
contain CPU and RAM capacity. A job contains CPU, RAM, duration, exclusion tag and priority weight.
Each placement contains zero-based job index, machine index and nonnegative start slot. The schema
is in `protocol.schema.json`. The example schedules high-priority jobs first and reserves a whole
machine until each job completes. Equal readiness is broken by the seed.

For container evaluation compile for the runner image's target and C library.
Pass the preloaded digest-pinned image to the demo with `--image` to run the development cascade under Docker or Podman. Use
`prepare(binary, folder)` in a host-owned build directory to bind the executable, Python bridge
and entry point to one digest. The scoped ontology rechecks the entire binary manifest before each tier. Configure the production runner to mount that directory at
`/workspace` and the host-selected case directory at `/cases`. Call
`cascade(folder, Execution("production", container_runner), sealed_judge)`
and then `await evaluator.evaluate_cascade(node, operation_id="native-dev")` on the returned
evaluator. Both development callbacks independently run the artifact twice and validate placements
in the host. The sealed judge must support the native artifact format. Use a judge-owned runner to
score private cases and return aggregate results.

Keep the binary launcher under host control. A native source change creates a new frozen binary
digest after compilation. Only a reviewed build supplies executables to this example.
