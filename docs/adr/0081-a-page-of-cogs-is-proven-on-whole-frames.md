# A page of Cogs is proven on whole Frames before trashing

_#612. Amends how ADR 0065 reads its second proof; what the proof asks for stays. Built, not yet seen live: the numbers below are from the Recording of the live Run of 2026-12-24 (46 Cogs, 2656 Frames, 11 min 47 s)._

A **Cog** is trashed only after the game printed on it, in all three displays, what the **Save** gives for it (ADR 0065). That took one **Frame** for each letter, about 14 for a number and 1874 in all, or 586 of the Run's 703 s. Now all letters of a page are read off one **Frame**, with a new read in the **Game**, `readTexts`.

## The read

`readTexts` takes many regions with one set of glyphs, one fill V and one accept rule. It answers the text of each region, all from the same **Frame**, and that **Frame**'s hash. Each region reads as `readText` reads its one. It names nothing of Construction, and is recorded and replayed. A replay that did not record it fails, where `readText` answers "no text": no older **Recording** holds one, and "not read" must not pass for "nothing printed".

`readText` cannot do this on one long line: it finds letters by runs of bright columns, and the Cogs' pictures run into the letters.

## What counts as proof

For each display and page, in this order:

1. **Letters**: on one **Frame**, every letter of every listed Cog's number stands where it must, all of one number at one spacing, and none stands before the first.
2. **Pictures**: on the next one, each Cog has the picture of its kind, a Small cog the shape and colour of its very kind.
3. **Letters again**, on a later picture of the game.

The page is proven when all of its Cogs hold in all three. If one does not, all is read again from the start for up to 2 s. Then nothing at all is trashed, and only a newer **Save** allows the next try. Nothing is kept from one try to the next.

**Why the letters twice.** Fourteen **Frames** spread over seconds also showed that the page stands still. A Flaggy rate is mostly "0", so a page or a display not yet redrawn could pass for the next one.

**A later picture, not only a later Frame.** The hash of the second letter **Frame** must differ from the first one's; until then the letters are read again. Without a hash nothing is proven. In the Recordings 9% of the **Frames** two looks apart are byte-identical at 265 ms a look, and 42% at 63 ms, with up to 13 in a row. Such a **Frame** proves nothing that the first did not.

**Small cogs** all print a 0, so they are proven by their picture alone, in the first display, as before. A page with only them has no letters to read: its pictures are read twice, also on two different pictures of the game.

## The way over the pages

Build rate from the first page to the last, Flaggy rate back, EXP forward, and the trashing back from there. The way back to the first page cost about 7.5 s for each display. The trashing itself is as before: about 1.6 s a Cog, with every read around a click that cannot be undone.

## Considered

- **Prove Cogs of a page on different tries**, each kept once it held. Rejected: one try for the whole page is simpler and stricter.
- **One letter Frame, no second.** Rejected for the page not yet redrawn. On all 24 pages and displays of that Run the first **Frame** with the new page number already had the new numbers, so it may never matter; but nothing proves that it cannot.
- **Read the number as a line**, or by the hash of `readSlots`. The pictures break the one, and the background is in the other.
- **Fewer displays, or no picture check.** Not looked at: that would be a weaker proof.
- **Make the trashing faster too.** Rejected: each read there guards a click.

## Consequences

- A page takes 3 **Frames** in a display when nothing is in the way, however many Cogs are on it. A test counts them (ADR 0043: no test asserts seconds).
- Worked out for that Run at 265 ms a **Frame**: about 45 s of proof instead of 586, and about 3 minutes in all.
- A game whose picture stands still for 2 s proves nothing, so nothing is trashed.
- **Construction Auto** trashes by the same proof.
