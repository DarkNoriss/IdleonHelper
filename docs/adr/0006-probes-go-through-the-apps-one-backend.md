# Probes go through the app's one backend, and saved Frames are matched there too

An agent working on Targets reaches the Game window through the dev command server, never through a backend process of its own. Each Probe (a Frame, a look, a classify, a click, a drag, a key) is a short ad-hoc Run on the app's one backend, so it shares the one input lane and the one capture session with every Script, shows up in `/status`, and is stopped by `/cancel` and the panic hotkey. Matching against a saved Frame also happens in that backend: look, classify and snapshot take an optional Frame file to read instead of capturing the window. The matching code stays in one place, and a Target that is found offline is found by the same code live.

## Considered Options

- **Spawn a second backend per agent** (what the probe helpers of the early Sushi Station tickets did). Rejected. It works without the app, but two backend processes are two input lanes and two capture sessions on one Game window: a Probe's drag can land in the middle of a Run's Burst, and neither side knows. The panic hotkey and `/status` cannot see it.
- **Match saved Frames in TypeScript.** Rejected. It would need an image library in Bun and a second matcher that slowly drifts from the backend's OpenCV one, so a threshold tuned offline would not hold live.
- **Put offline matching on the Game interface.** Rejected. The Game is what a Script can do to the Game window; a Script never reads a Frame file, and the replay adapter deliberately never re-runs matching. The Frame-file field is on the wire and used by the dev tooling only.

## Consequences

- Probes need the app running in dev mode. The scratchpad backend helpers are retired.
- While a Run that is not a Probe is in progress, input Probes are refused with the Run's id; looks and Frames are not, since they change nothing on the Game window.
- The Frame-file field is additive on the wire (ADR 0003): a request without it captures the window as before.
- A Frame committed for a test must not show a real character, account or player name (name plate, bottom bar, party list, chat, players list): paint it over or use a made-up name, and keep the pixels the test reads.
