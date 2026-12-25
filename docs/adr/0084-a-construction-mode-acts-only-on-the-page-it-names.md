# A Construction mode acts only on the page it names, and trash is off before it starts

_#627. Built, with the recorded double turns as tests. Checked in the live game on 2026-12-25 with no trashing; what that did not show is below._

One click on a page arrow of the **Spare places** sometimes turns two pages: 10 of 146 clicks in the Recordings of 24 and 25 December 2026. Once the second turn came after a Frame had shown the right page, and the `board` mode dragged on the wrong one. In the `trash` mode the same would delete a **Cog** for good that nobody named.

The game turns the page on the release over the arrow, and a timer of its own turns it once more when it runs, every second, while the button is down (game code). A stall can delay both turns.

1. **The click is held for 10 ms**, for these arrows only. That makes the double turn rarer, not impossible.
2. **A page is reached when two different Frames show it**, 200 ms apart, the first one 200 ms after the click. One click at a time. A page that does not read is never a yes.
3. **The page number is read again right before every drag, collect click and trash click**, also when one is sent again. What lies on a place counts only when the page was read after it.
4. **A wrong page is turned back and read again**, never acted on. After a few of them the step fails and names both pages. The log names every wrong page, in the same words (`page 7 of the Spare places shows, not 6`), so a Run's log tells how many there were.
5. **Pages turn only while trash reads off.** With trash on, "Trash all" can lie right under the arrows (game code). A wrong page seen with trash on: trash goes off, the page is turned back, and what is left to trash there is proven again.
6. **Trash is read off before anything else**, by the one way into Construction that every mode and **Construction Auto** use, also when Auto opens it anew. The log says so each time, in one line: `trash reads off`, or that it read on and was switched off. If it does not read off, Construction is closed and opened once more. If it still does not, nothing is done, not even on the **Buildings** tab.

## Measured

Live, 2026-12-25, in 8 Runs of the `collect` mode with no room to take a **Cog**:

| Hold          | Arrow clicks | Turned two pages | Did nothing |
| ------------- | ------------ | ---------------- | ----------- |
| 80 ms, before | 146          | 10               | not counted |
| 10 ms         | 101          | 1                | 0           |

- **A wrong page was forced three times** by an arrow click from outside: twice while `collect` was about to read a page, once before the read that comes right before a drag. Each time the page was turned back and read again. For this the modes' own code ran in a script over Probes, as the app takes no input Probe during a Run.
- **Not shown live:** a wrong page right before a real drag, collect click or trash click; a late double turn with the new reads; a wrong page while trash is on; a start with trash on, or with trash that does not read off; the `trash` mode and **Construction Auto**. The tests cover these; #524 keeps the list.

## Considered Options

- **Only a better click.** No timing makes it safe: a stall can hold any click down until the timer runs. A longer hold makes it worse.
- **One read right before the input, without the two Frames.** The recorded late turn came 59 ms after the right page showed, so that read would have been right and the drag wrong.
- **Read the page and the places from one Frame.** One request has one strip size for all its positions, and the page number needs another than the places. Reading the page before and after gives the same proof, as a page does not turn away and back by itself.
- **A shorter hold for every click.** The other buttons were not looked at for this.
- **Let the `buildings` mode skip the Cogs tab.** Trash does nothing on the Buildings tab. But the user wants trash seen off always, and it costs about a second.

## Consequences

- A turned page costs about half a second more, and each drag or click on a Spare place at least two Frames more.
- One gap is left: a turn in the few milliseconds between the last read and the input. The second look makes it unlikely, as the arrow's release and the timer are over by then. In the `trash` mode the switch was clicked and read on in between too, and the game takes its input in order.
- A Construction whose trash switch cannot be read is not worked on at all. Before, the `buildings` mode went on.
- Whoever adds a step on a Spare place uses `openSparePage`, `readOnPage` and `keepSparePage` in `world3/construction/way-in.ts`, not `readPage` alone.
- Since #694 the clicks up to Construction's button on the Codex's Quick Ref tab are in `_shared/quick-ref-way-in.ts`, which other Scripts can use too. What this decision asks for stays in `world3/construction/way-in.ts`: `enterConstruction` opens Construction through the common part and then reads trash off, before anything else.
