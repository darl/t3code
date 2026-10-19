# Product usage data and diagnostics

This fork does not collect or send product usage events to `ingest.t3.codes` or PostHog.
The analytics sender, queue, retries, and installation identity initialization are disabled.
`T3CODE_TELEMETRY_ENABLED=true`, `T3CODE_TELEMETRY_HOST`, and the legacy `T3CODE_POSTHOG_*`
variables cannot re-enable delivery. This applies to the server and all clients connected to it.
Agent feedback reports remain local. Relay diagnostics and the other features below are separate.

This server reports Off in **Settings → General → Privacy & telemetry**. Changing the device level cannot enable delivery on this host.

## Separate diagnostics

These go to a different place than usage events.

- **T3 Connect connection diagnostics.** At Minimal and Full, the server, desktop and web apps send connection traces to the T3 Connect relay, which stores them in Axiom. They contain step timings, request paths, environment and thread IDs, error types, an app session ID, and the app version. They leave out addresses, logs, error messages, and stack frames. Off, DO_NOT_TRACK=1, or `T3CODE_OTEL_SDK_DISABLED` / `OTEL_SDK_DISABLED` stop them. Traces that are waiting to be sent when you choose Off are dropped.
- **Mobile crash reports and connection traces.** The mobile app sends crash and error reports and its own connection traces through the T3 Connect relay to Axiom. Crash reports contain the error message, the stack trace, session and install IDs, app and device details, and startup and screen timing. **Send crash reports** and **Send connection traces** in **Settings → About T3 Code → Diagnostics** turn them off. A computer's telemetry level does not change them.
- **On-device crash details.** The phone can keep raw crash details, including error messages, on the device. **Copy crash report** in **Settings → About T3 Code → Diagnostics** copies them for you to share. Read the report before you share it.

## Agent feedback

Agent feedback reports stay on your machine in this fork, including reports approved in a card. Configure local reports in **Settings → Maintenance → Agent feedback**.

- **When I ask** (default) shows you a report when you ask for one.
- **Off** disables feedback tools and `t3 feedback`.
- **Automatic** also lets agents report T3 Code problems on their own. These reports can include the problem kind, tool or command name, error code, provider, and model. They exclude report and conversation text. This mode enables `t3 feedback` CLI reporting (up to 10 reports per hour).

Approval cards show exact payloads (expected/actual/workaround, turn outline with no text, and optional **Include the conversation** up to 16 KB). File paths, usernames, hostnames, git remotes, and secret-like strings are scrubbed before saving, and reports use one-off random IDs. Saving a report deletes local copies older than 90 days. Inspect local reports with `t3 feedback list [--json]`.

## Agent activity for mobile notifications

**Settings → Sharing & access → Publish agent activity** sends project/thread titles, model names, and turn status to the T3 Connect relay for [mobile notifications and live activities](./mobile-notifications.md). This is independent of telemetry—turn it off directly on the host if you don't want it.

## Export diagnostics to your own OpenTelemetry receiver

Open **Settings → Maintenance → Diagnostics** (per environment) and enter OTLP HTTP endpoints (e.g. `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to verify connectivity.

`T3CODE_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` env vars override saved settings (use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents for auth and protobuf). Saved endpoints are sent without headers (neither `T3CODE_OTLP_HEADERS` nor `OTEL_EXPORTER_OTLP_*HEADERS`). For a collector that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
