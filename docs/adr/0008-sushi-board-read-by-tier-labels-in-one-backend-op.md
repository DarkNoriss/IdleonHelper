# The Sushi Station board is read from its Tier labels, by one backend op that can also wait for a change

A Script reads the board by reading the **Tier label** on each sushi with ten digit glyphs, not by matching one template per Tier. The read is a new Game op (`readSlots`): for each requested position it returns, from one Frame, the number read from a right-aligned digit label (or none, with the match distances), the colour at a sample point, and the count of bright pixels in the region. The same op can wait: given the previous read and the positions to watch, the backend polls Frames until any watched position reads differently, or a timeout passes. The Bun side turns that into Slot states. The 59 `sushi_t*.png` templates are deleted, and no Script captures per-Tier templates of its own any more. This replaces the consequence in ADR 0005 that the reader "captures its own templates otherwise": the label covers every Tier there is.

## Considered Options

- **Keep per-Tier templates and add a capture path for new Tiers.** Rejected. The digit read covered Tiers 1 to 63 on 129 live Frames with no error (research #208), takes about 6 ms for the whole board against about 85 ms for the 120 x 59 classify, and the classify already misses Tier 60. The game has 64 Tiers (#206), all spelled with the same ten digits, so there is no new Tier left to capture art for.
- **Take a snapshot and read it in TypeScript.** Rejected for the same reason as ADR 0006: Bun would need an image library and a second matcher that drifts from the backend's OpenCV one, and ADR 0003 keeps polling in the backend.
- **Read the board in a loop from TypeScript to wait for a change.** Rejected. It busy-loops across the wire and each loop costs a capture round-trip; the backend already polls for `waitFor`.
- **A Sushi-specific op.** Rejected in favour of a generic one: the glyph set, the threshold, the label anchor and the sample point are data on the request, like a Target's matcher and threshold, so the op names no Sushi concept.

## Consequences

- The glyphs (fill and outline masks) and the read rule are committed and tested on saved Frames, the 20-29 band included. The ones digit accepts distance <= 2; the tens digit accepts <= 6 when the next-best glyph is at least 5 worse. The fill threshold is V >= 185.
- `readSlots` is recorded in a Recording with its answers, as `classify` is, and the dev command server reaches it as `POST /game/readSlots`, with an optional Frame file (ADR 0006). `classify` stays: farming still uses it.
- An occupied Slot with no readable label is an **Unreadable Slot**, never empty. The Script labels it from the Save, keeps its Frame as a test fixture, and stops touching it when the Save disagrees. A Tier not yet seen (54, 58, 59, 64) is handled the same way, and fixed by a glyph or rule change with that Frame as a test, not by new art.
