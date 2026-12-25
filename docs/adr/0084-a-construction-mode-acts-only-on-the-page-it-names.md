# A Construction mode acts only on the page it names, and trash is off before it starts

_#627. Built, with the recorded double turns as tests. Not yet checked in the live game: the new click has to be counted there first, with trash off._

One click on a page arrow of the **Spare places** sometimes turns two pages: 10 of 146 clicks in the Recordings of 24 and 25 December 2026. Once the second turn came after a Frame had shown the right page, and the `board` mode dragged on the wrong one. In the `trash` mode the same would delete a **Cog** for good that nobody named.

The game turns the page on the release over the arrow, and a timer of its own turns it once more when it runs, every second, while the button is down (game code). A stall can delay both turns.

1. **The click is held for 10 ms**, for these arrows only. That makes the double turn rarer, not impossible.
2. **A page is reached when two different Frames show it**, 200 ms apart, the first one 200 ms after the click. One click at a time. A page that does not read is never a yes.
3. **The page number is read again right before every drag, collect click and trash click**, also when one is sent again. What lies on a place counts only when the page was read after it.
4. **A wrong page is turned back and read again**, never acted on. After a few of them the step fails and names both pages. The log names each one.
5. **Pages turn only while trash reads off.** With trash on, "Trash all" can lie right under the arrows (game code). A wrong page seen with trash on: trash goes off, the page is turned back, and what is left to trash there is proven again.
6. **Trash is read off before anything else**, by the one way into Construction that every mode and **Construction Auto** use, also when Auto opens it anew. If it does not read off, Construction is closed and opened once more. If it still does not, nothing is done, not even on the **Buildings** tab.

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
- Whoever adds a step on a Spare place uses `openSparePage`, `readOnPage` and `keepSparePage` in `way-in.ts`, not `readPage` alone.
