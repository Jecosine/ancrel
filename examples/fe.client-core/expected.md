# Resume from a snapshot

The snapshot returns the message `Before` and cursor `6`. The GET subscription sends `after=6` and `Last-Event-ID: 6`. The example appends `After` and stops at the `done` event. The result is `["Before", "After"]`.
