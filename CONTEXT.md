# IdleonHelper

A desktop helper that automates the game Idleon: the user queues **Scripts**, and each one looks at the **Game window** and acts on it.

## Language

### Scripts and runs

**Script**:
A named automation the user can queue, such as collecting crops or merging sushi.
_Avoid_: Job, task, macro

**Queue**:
The ordered list of **Queue items** waiting to run, one at a time.

**Queue item**:
One entry on the **Queue**: a **Script** with its arguments, which may recur on an interval or at the time its last **Run** asked for.
_Avoid_: Job

**Run**:
One execution of a **Queue item**, from start to completion, failure or cancellation. Logs, cancellation and the transcript all belong to a **Run**.
_Avoid_: Session, execution

**Daily Auto**:
What plays the **Due list** by itself: its short entries whenever they are due, and the **Daily plan** once each **Game day**. It asks the **Queue** for one **Run** after the other. It is not a **Script** and sends no input to the game. **Auto** alone always means the Sushi Station's.
_Avoid_: Main Auto, Auto (alone), daily job, daily task (that is one of the game's own)

**Due list**:
What there is to do in the game now and what comes due next, by the **Save**. The dashboard shows it and the **Daily Auto** plays it.
_Avoid_: To-do list, task list, backlog

**Due entry**:
One thing on the **Due list**, done by one **Script**. It is short and due as often as the **Save** says, or it is a **Daily step**.
_Avoid_: Task, job (that is a part of what one **Script** does)

**Visit**:
One turn of the **Daily Auto** for the short **Due entries** that are due: a **Run** for each **Script**, for their jobs alone. At least the shortest gap lies between two.
_Avoid_: Round, look (that is an Auto's own)

**Daily plan**:
The **Daily steps** in the order in which the **Daily Auto** has them played.
_Avoid_: Daily Queue, schedule, routine

**Daily step**:
A long **Due entry**, due once each **Game day** and played in its place in the **Daily plan**.
_Avoid_: Step (alone), daily job, daily task

**Game day**:
The time from one daily reset to the next, by the game's clock. The app knows a new one only by a **Save** written after the reset.
_Avoid_: Calendar day, day by the PC's clock

### The game

**Game window**:
The Idleon client window that **Scripts** look at and send input to.
_Avoid_: Screen, app

**Game**:
Everything a **Script** can do to the **Game window**: look for **Targets** on it, send input to it, and take a **Frame** of it. A **Script** reaches the **Game window** only through the **Game**. Input can be lost when the game stalls, so a **Script** reads the result and redoes what did not land (`docs/game-input.md`).
_Avoid_: Backend, backend command

**Frame**:
One captured image of the **Game window**.
_Avoid_: Screenshot

**Kept Frame**:
A **Frame** a **Script** saves to disk beside its **Queue item**'s transcripts because something on it needs a look later, such as an **Unreadable Slot**. Each keeps its own name for as long as the **Queue item** lasts; a later **Run** never writes over it. A **Game restart** keeps one at each of its steps the same way.
_Avoid_: Debug screenshot, saved frame

**Frozen Frame**:
A **Frame** that still shows the **Game window** as it was minutes ago while the game itself keeps running and taking input. It is known by a timed-out wait whose **Frame** is byte-identical to the one before, while a newer **Save** shows the input was taken. A locked or disconnected Windows session no longer causes one: **Frames** are painted by the game on request (ADR 0016). A **Script** sends no input on a **Frozen Frame**.
_Avoid_: Stale screenshot, stuck capture

**Frozen game**:
The game no longer runs: the **Game window** stays as it is, input does nothing, and it does not come back by itself. Windows may still report it as responding. Unlike with a **Frozen Frame**, no newer **Save** shows that input was taken. The file of the **Local save** may still be rewritten; the game's clock inside it stands still.
_Avoid_: Crash (that leaves a **Closed game**), hang, stall (that one ends by itself)

**Heartbeat**:
The PC's clock as the game last wrote it into the **Local save**. It moves on while a character is in play and stands still in a **Frozen game**; it reaches the disk a few minutes late.
_Avoid_: Timestamp, last save time, sign of life

**Freeze check**:
What the app does when the **Frames** of a **Queue item**'s **Run** stand still: it holds back that **Run**'s input until the picture moves again, a newer **Heartbeat** shows that the game runs, or both have stood still long enough to prove a **Frozen game**.
_Avoid_: Watchdog, hang check, health check

**In play**:
A character stands on a map and the game runs, whatever panel is open over it. The main menu, a loading screen and a **Frozen game** are not in play. The app sees it by the game's own buttons at the bottom of a **Frame** and by a picture that moves.
_Avoid_: Running (the game also runs on its main menu), logged in, ready

**Closed game**:
The game is not there at all: no **Game window**, whether the player closed it, an update did or it crashed. The app cannot tell these apart and leaves a **Closed game** closed; only a **Game restart** starts the game.
_Avoid_: Frozen game, gone game

**Game restart**:
The app closing a **Frozen game**, starting it again through Steam and picking the character that was in play when it froze, so that the **Queue** can go on: the **Script** that was running **starts over** or ends. Only the **Run** of a **Queue item** can set one off, never an ad-hoc **Run** or a **Probe**. What the game had not saved is lost. When a step of it fails, the **Queue** becomes a **Blocked Queue** and the app tries again later from wherever the game then stands; it closes the game only a few times before it leaves that to the player. It is not done before the app has seen that the same character is **in play**. Afterwards, and also when the player restarted a **Frozen game**, every **Script** forgets what it saw or did in the game and keeps its plans.
_Avoid_: Restart (alone), relaunch, app restart

**Start over**:
What a **Script** does after a **Game restart** cut off its **Run**: the same **Queue item** runs again, first in line, from its opening step; last in line when the game keeps freezing. Only a **Script** that sees on screen or in the **Save** what is left to do, or does no harm by repeating itself, starts over. The others end, and the player starts them again.
_Avoid_: Resume (that is the player's, after a pause), retry, continue

**Blocked Queue**:
The **Queue** while the game is a **Frozen game**, or its **Freeze check** ended without proof, and no **Game restart** is under way: the player turned that off, it has to wait, a step of it failed, it is not allowed without proof, or another character is in play than the one the game froze with. No **Run** starts and no **Queue item** is lost. The app takes a look now and then, and the **Queue** goes on once that character is **in play** again, or the player says to go on with another.
_Avoid_: Paused (that is the player's), held Queue, stuck

**Lava message**:
The box titled "A MESSAGE FROM LAVA" that the game puts at the top of the **Game window**, over whatever is there. It stays until its X is clicked; Escape does not close it.
_Avoid_: Popup, banner

**Target**:
Something a **Script** looks for on a **Frame**: a template image, how to match it (plain or colour-filtered), where on the window to look, and how close a match must be.
_Avoid_: Image, template, needle

**Sighting**:
Where a **Target** was found on a **Frame**, and how closely it matched.
_Avoid_: Match, hit, result

**Probe**:
One Game call an agent makes through the dev command server, outside any Script: take a Frame, look for a Target, classify, click, drag, hover or press a key. Each Probe is its own short ad-hoc **Run**.
_Avoid_: Debug call, test click

**Recording**:
The **Frames** a **Run** saw, the **Sightings** it got on each, and the input it sent, saved so the **Run** can be replayed without the **Game window**.
_Avoid_: Fixture, capture

**Save**:
The account's game data as the app reads it: from the **Local save** first, else from the cloud save, with companions from the **Companion cache**. It lags the **Game window**: what the game shows now may not be in the **Save** yet.
_Avoid_: Raw json, cloudsave data

**Daily allowance**:
Something the game lets the player do only so many times a day, such as taking **Jewel Cogs**. What is not used by the daily reset is lost.
_Avoid_: Daily job, daily task (that is one of the game's own), daily

**Local save**:
The game's own copy of the account on the PC it runs on (`mySave` in its LevelDB), written every few minutes. The app turns it into the **Save**'s shape with the game's own cloud-save builder, read from the installed game.
_Avoid_: mySave, local file, LevelDB save

**Companion cache**:
The last companion list the app fetched from Firebase, kept on disk until the player refetches it. Companions are in neither the **Local save** nor the cloud save.
_Avoid_: Companion doc, comp data

**Game-data doc**:
The written meaning of one game feature's fields in the **Save**: key, type, meaning, how we know and how sure we are.
_Avoid_: Save schema, data notes

**Sample Save**:
A trimmed copy of one real **Save** kept in the repo: every top-level key is there, but only the values of keys a **Game-data doc** covers are kept, so no account details travel with it.
_Avoid_: Save fixture, test save, dump

### Sushi Station

**Sushi Station**:
The World 7 minigame where sushi are cooked onto a grid and merged into higher **Tiers** for bucks.

**Slot**:
One owned place on the Sushi Station grid that can hold one sushi. Grid positions the player does not own are locked, not **Slots**.
_Avoid_: Cell, tile

**Tier**:
The level of one sushi, shown as a number on it when Sushi Tier Vision is on.
_Avoid_: Level, rank

**Top Tier**:
Tier 64, the highest **Tier** the game has. Nothing is raised past it, and a **Merge** of two Tier 64 sushi leaves one Tier 64 and loses the other.
_Avoid_: Max tier, cap

**Tier label**:
The number drawn on a sushi when Sushi Tier Vision is on; the board is read from it.
_Avoid_: Tier text, tier digits

**Unreadable Slot**:
A **Slot** that holds a sushi whose **Tier label** cannot be read. It is never treated as empty.
_Avoid_: Unknown cell, empty

**Cook**:
Spending fuel to put a new sushi of the **Cook tier** into an empty **Slot**.
_Avoid_: Fire, produce, spawn

**Cook miss**:
A **Cook** click after which no sushi shows within 1.5 s. Either a **short Cook**, where the fuel at the click was under the cost, or a **lost click**, where the cost was there but the game took no Cook. **Auto** tells them apart by the fuel at the click: the read the click went on, or the read after the miss less the generation since (ADR 0044). When that read cannot tell, because the game's pause may have taken some of the generation since, the miss is filed as neither and goes again on the screen's fuel (ADR 0049).
_Avoid_: Clock miss, failed Cook

**Cook tier**:
The **Tier** a **Cook** makes, chosen on the fuel bar and capped by upgrades. With Heat of the East Wind owned, **Auto** picks it below the highest Tier the fuel cap affords: the highest Tier whose fuel pays for a **Cook** every 1.25 s in the **Fill hold**'s fill, at the fill's fuel generation from the **Board** as read, with the Fires on screen, to the same **Board** cooked full (at most 6 Tiers; ADR 0040, 0045, 0050), or in the limited mode as far as the **Cook rate budget** allows. With the fuel there, **Auto** makes a **Cook** every 0.08 s, so a fill takes as long as its fuel does past the **Fuel bank**.

**Fuel bank**:
The fuel on hand when a fill starts, at most the fuel cap. It pays the fill's first **Cooks** with no wait. The **Fill hold** banks no more than the cap while the **Burst** plays, and the fuel past it is lost (ADR 0052).
_Avoid_: Stock, reserve, fuel tank

**Limited mode**:
The Advisor's setting "Limit Auto's time on the **Game window**", for a PC the player also uses: **Auto** cooks within the **Cook rate budget** and every **Cycle** gives the **Game window** back, with the 1-minute floor before the next (ADR 0012). Off by default: then there is no **Cook rate budget**, and under the **Fill hold** **Auto** stays in the station for the fuel of a **Cook** that comes inside the floor.
_Avoid_: Background mode, shared-PC mode

**Cook rate budget**:
A setting of the **Limited mode**, for a PC the player also uses: the most **Cooks** per hour a lower **Cook tier** may take at the fuel generation now, which sets how many Tiers below the highest affordable one **Auto** cooks while the Wind is owned. 120 an hour when the limited mode is on; by default there is no budget.
_Avoid_: Cook speed, cook cap

**Merge**:
Dragging a sushi onto another of the same **Tier**, leaving one sushi one **Tier** higher (at the **Top Tier**, one sushi of the same **Tier**).
_Avoid_: Combine, upgrade

**Move**:
Dragging a sushi onto an empty **Slot**. Not a **Merge**: nothing tiers up, and a **Combo** goes on.

**Swap**:
Dragging a sushi onto one of a different **Tier**, so the two trade places. Not a **Merge**, and a **Combo** goes on.

**MOVE mode**:
The Movement Mittens toggle. While it is on, a drag makes a **Slot move** and nothing can **Merge**, **Move** or **Swap**.
_Avoid_: Glove mode, mittens mode

**Slot move**:
Dragging an empty **Slot** in **MOVE mode**: onto another empty **Slot** the two trade places, onto a locked position the **Slot** goes there and its old position is locked. A **Slot** holding a sushi cannot be moved, and its **Plate** moves with it.
_Avoid_: Move (that is the sushi), relocate

**Slot layout**:
Which positions of the **Board** are owned **Slots**, and which **Plate** each one sits on.
_Avoid_: Plate layout, grid shape

**Plate bands**:
The **Slot layout** **Auto** keeps with Movement Mittens: the owned **Slots** one row-major block, and the **Plates** in bands down the columns from the left (Hot, then Cold, then Milktoast, then regular), the Hot band under the green **Fires**. Reached once, then left alone whatever the **Fires** do.
_Avoid_: Tidy layout, plate sort

**Wind chain**:
The tier-ups that Heat of the East Wind adds to the sushi on the right after a **Merge**.
_Avoid_: Cascade, HOTEW chain

**Path hole**:
An empty **Slot** a **Wind chain** stops at while sushi it could lift sit right after it: an empty **Slot** on the **Board**, or one a **Merge** of the same **Burst** emptied as its source. A **Move** that puts a sushi into it is a fill; the sushi comes from a **Slot** no **Wind chain** passes through.
_Avoid_: Gap, space, hole in the chain

**Staircase**:
Sushi in strictly descending **Tiers** along the **Wind chain**'s path. A **Burst** climbs one by Merging its sushi, lowest first, onto one **Slot** after it, the start; each of those **Merges** lifts the sushi behind the start, which become the next **Staircase**. Only sushi behind a start are in its chains' reach. Under **Priority** Auto a held **Burst**'s second **Staircase** starts where the whole **Burst** gains the most Progress (ADR 0060).
_Avoid_: Ladder, chain (that is the **Wind chain**)

**Cook band**:
The **Tiers** a **Cook** comes out at: the **Cook tier**, and one **Tier** higher when the Cook bonus hits. **Auto**'s per-**Burst** log line counts the sushi a **Burst** left at or under it.
_Avoid_: Cook range, filler tier

**Unreached sushi**:
A sushi a held **Burst** left unlifted though the Wind could have lifted it: at or below the **Tier limit**, it was never the next sushi of a **Wind chain** that could take it. Its worth is one lift under the **Priority**'s objective at the station's realized Progress per hour; a **Burst**'s **Unreached sushi** are not waste while they add under 1 % of what the **Burst** gained (ADR 0038). What exactly counts, and the reasons **Auto** names for each, are being decided on #323. Those a held **Burst** leaves where its stop cut it (ADR 0048) are left on purpose, and **Auto** says so: "kept for the next Burst".
_Avoid_: Outside HOTEW range, missed lift, wasted sushi

**Chain wait**:
How long the Script waits after a **Merge** for its predicted lifts to land before it sends anything else, as the next drag would cut the chain: a fixed part plus a time per predicted lift, none without a lift (Salt waits a fixed time, its lifts land at once). It ends early only when a read shows the whole **Prediction**. Each lift refills the **Combo** window, so only the wait after the last lift spends the window of the next **Merge**.
_Avoid_: Cascade delay, animation sleep

**Tier limit**:
The highest **Tier** a **Merge** may be of for Heat of the East Wind to start a **Wind chain**: the highest **Tier** ever made minus 6.
_Avoid_: Buff cap, HOTEW cap

**Combo**:
A run of **Merges** with no **Cook** and no long pause between them; its score is the sum of the **Tiers** created. The best **Combo** ever (the record) multiplies all bucks for good.
_Avoid_: Streak

**Record hold**:
**Auto** holding its **Burst** while it Cooks the **Board** full, because a **Burst** on the full **Board** is planned to beat the best **Combo**. Only without Heat of the East Wind; with it, every Cycle is a **Fill hold**.
_Avoid_: Combo build, saving up

**Fill hold**:
**Auto** holding its **Bursts** every Cycle while it Cooks the **Board** full, once Heat of the East Wind is owned, so the **Wind chains** run on a **Board** with no gaps. With no **Cook rate budget** the Cycle stays in the station while the next **Cook**'s fuel comes within a minute, and plays one held **Burst** once the **Board** is full: when the **Cooks** after it fill the **Board** again, the next Cycle starts at once and plays the next (ADR 0052). Under **Priority** Auto each held **Burst** is played Combo first: the **Combo** score first, then Auto's objective (ADR 0039), as the longest **Wind chains** come from it; where its second **Staircase** starts is picked by Progress alone (ADR 0060). It stops at the end of the plan where its own lifts plus the next **Burst**'s forecast lifts are highest, so that it leaves the next **Burst** a **Staircase** to climb (ADR 0048).
_Avoid_: Full-board mode, staircase build

**Creation**:
Any event that puts a sushi of a new **Tier** on a **Slot**: a **Cook**, the target of a **Merge**, a **Wind chain** lift or a Salt lift. Each one gives **Knowledge** EXP to the **Tier** it creates.
_Avoid_: Spawn, tier-up event

**Burst**:
A planned, uninterrupted series of **Merges** made to build a **Combo**.

**Board**:
The whole 15 x 8 grid: every **Slot** with its sushi (or none), every locked position, the **Plates** and the **Fires**.
_Avoid_: Grid state, cells

**Prediction**:
The **Board** the rules say an action will leave. After each action the Script compares the **Board** it reads with the **Prediction**, and plans again when they differ. An **Arrangement**'s Swaps are the exception: they are read once, after the last, against the last Swap's **Prediction**.
_Avoid_: Expected state

**Plate**:
What a **Slot** sits on; its type changes what the sushi on it earns.
_Avoid_: Tile

**Fire**:
The campfire under one grid column; its type gives every sushi in that column an effect.
_Avoid_: Campfire, column bonus

**Spark**:
What a purple (Potassium) **Fire** makes, one a second, kept for good. Sparks make every **Fire**'s effect bigger; a purple **Fire** has no other effect.
_Avoid_: Spark points, fireplace XP

**Parked layout**:
Where the sushi sit between **Bursts**, chosen so **Plates** and **Fires** earn the most.

**Arrangement**:
Where the sushi sit for the length of one **Burst**: under a **Fill hold**, **Auto** Swaps the full **Board** into the layout whose forecast **Burst** is best (as it is, descending along the **Wind chain**'s path, or sawtooth), plays the **Burst**, then parks.
_Avoid_: Pre-sort, burst layout

**Stranded sushi**:
A sushi above the **Tier limit**: no **Wind chain** lifts it and a pair of it starts none, so Merging it adds no Progress on its own. Every chain makes sushi of at most the **Tier limit** plus one, so they pile up there.
_Avoid_: Dead sushi, plateau

**Consolidation**:
**Auto** Merging every pair of **Stranded sushi**, lowest **Tier** first, right after a held **Burst** and before it parks: it frees **Slots** for the next fill and, when it makes a new highest **Tier**, raises the **Tier limit**.
_Avoid_: Merge-up, cleanup

**Bottleneck**:
What the next **Cook** waits on: fuel (an empty **Slot**, but less fuel than the **Cook tier** costs) or **Slots** (enough fuel, but no empty **Slot**). Under the **Fill hold** with no **Cook rate budget** it is never **Slots**: the next **Burst** frees them at once, and the fill after it waits on fuel (ADR 0052). Bucks are not a **Bottleneck** of the **Board**; they only hold back the next upgrade.
_Avoid_: Limit, constraint

**Knowledge**:
The per-**Tier** levels that give the station permanent bonuses (bucks, fuel, cheaper upgrades, Plate and Fire effects and more), one category per **Tier**. Each **Creation** earns EXP for its **Tier**, doubled in a Lithium column. Banked EXP becomes levels only while the **Knowledge tab** is open.
_Avoid_: Sushi levels, research

**Knowledge tab**:
The station's BONUS tab, which lists every **Tier**'s **Knowledge** level. While it is open the game turns banked EXP into levels.
_Avoid_: Bonus page

**Knowledge worth**:
What one **Knowledge** EXP on a **Tier** adds now: the gain of that **Tier**'s next level in bucks and **Progress** per hour, divided by the EXP the level needs. It is highest on the **Tiers** with the lowest levels for their bonus.
_Avoid_: Knowledge value, XP value

**Bonus horizon**:
How many hours of **Progress** a permanent bonus (**Knowledge**, the best **Combo**) is counted for when **Auto** weighs it against **Progress**. Default 24 hours. The planner counts those hours at the fuel's Progress per hour; a measurement counts them at the station's realized Progress per hour (ADR 0038).
_Avoid_: Payback time

**Progress**:
How many Tier-1 sushi the **Board** is worth (each sushi counts `2^t` for 0-based Tier `t`), with fuel counted at what the **Cook tier** turns it into. Auto plans to gain the most **Progress** per hour.
_Avoid_: Score, value, worth

**Priority**:
The setting that picks what Auto plans for: Auto (**Progress**, plus **Knowledge** and the best **Combo** at the **Bonus horizon**), Push tier (the highest **Tier** first) or Combo record (beating the best **Combo** first).
_Avoid_: Mode, goal

**Upgrade**:
One row of the Sushi Station shop, bought a level at a time with bucks. A row unlocks when the active character's Research level reaches the row's requirement and the row above it has at least one level.
_Avoid_: Upg, shop item

**Research gate**:
The Research level the shop's **Upgrade** rows are gated by, read from the first "RESEARCH LV N REQUIRED" banner on screen (the **Save** lags a character switch, so its Research is only a fallback). **Auto** remembers the last one it read, and leaves the UPGRADE tab shut when nothing would be bought on it. After an hour it reads the gate again, but only when a row the gate locks would be bought were it open.
_Avoid_: Research lock, research level (alone)

**Must-have upgrade**:
An **Upgrade** that Auto buys before any other because a Script needs what it unlocks, not for what it adds to bucks or fuel: Sushi Tier Vision, Combo Meter, Movement Mittens, Barium Firelighter and Heat of the East Wind.
_Avoid_: Priority upgrade, key upgrade

**Doubler**:
A Menagerie reward the player puts on one **Upgrade**, which then counts twice its quantity at every level. Only some **Upgrades** take one, each takes at most one, and it can never be taken back. A **Doubler** owned but not yet on an **Upgrade** is an **available Doubler**.
_Avoid_: Sushi doubler token, x2, multiplier

**Doubler mode**:
The UPGRADE tab's toggle under which a click on a row's UPGRADE button places a **Doubler** on it instead of buying a level.
_Avoid_: Doubler tab

**Doubler ranking**:
The order in which the next **Doublers** gain the most on this player's **Save**, each scored with the ones before it placed. It counts what a **Doubler** adds for good to **buying power**, **Progress** per hour and **Knowledge** (ADR 0053).
_Avoid_: Doubler list, tier list, best Doublers

**Buying power**:
How many **Upgrade** levels an hour of the station's bucks buys, against another state of the station: more bucks per hour and cheaper **Upgrades** raise it alike.
_Avoid_: Income, economy

**Auto**:
The Sushi Station **Script** mode that plays the whole minigame for the player, one **Cycle** per **Run**, until the player stops it.
_Avoid_: Autopilot, bot

**Cycle**:
One **Run** of **Auto**: take the character to the World 7 town, open the station, shop, **Cook**, **Merge**, park, pick the time of the next **Cycle** from what will next be worth doing, and bring the character back to its map with AUTO as it was. When the next **Cycle** is due within 5 minutes and nothing else in the Queue has its turn before it, the character stays in the town, and a later **Cycle** brings it back (ADR 0116).
_Avoid_: Loop, tick, session

**Cycle summary**:
The record one **Cycle** leaves behind: what it did and why, the numbers before and after, and when the next **Cycle** comes. **Auto**'s summary log line and the session view are both made from it.
_Avoid_: Cycle log, report

**Auto session**:
All the **Cycles** of one **Auto** **Queue item**, from its first **Run** until the player stops it, with their **Cycle summaries** kept on disk. The Sushi Station page shows the current or a past **Auto session**.
_Avoid_: Run (that is one **Cycle**), stint

**Live Cycle**:
What **Auto** publishes of the **Cycle** it is playing, or the one that just ended: the steps it planned from the screen at the **Cycle**'s start, each done, now, next or skipped, its latest log line, its **Cook** and **Merge** counts, and, once the **Cycle** ends, the steps it ended with. Kept in memory only; while **Auto**'s **Queue item** is in the Queue the **Advisor** shows it in place of the plan from the **Save**.
_Avoid_: Live plan, live state, progress

**Left character**:
A character that a **Run** of the Sushi Station took off its map and did not bring back, because it was stopped or could not, or because it stays in the town for the next **Cycle** (ADR 0116). Where it belongs and what AUTO was are kept for 24 hours, and the way home follows that: by the next **Cycle**, or by the page's "home", which plays nothing.
_Avoid_: Stranded character (**Stranded sushi** is something else), lost character

**Stop at home**:
Ending **Auto** without cutting its **Cycle** off: no other **Cycle** starts, and one last **Run** brings the character home if the **Cycle** did not. The **Queue item** ends with that **Run**, also when it fails: the **Left character** is kept then, and the page's "home" tries again. A plain stop ends the **Run** at once, with no more input, and can leave a **Left character**.
_Avoid_: Soft stop, graceful stop

**Advisor**:
The page that tells the player what limits their Sushi Station now and what to do next, without clicking anything. Its body is **Auto**'s next steps in order, each with its reason in the words of **Auto**'s log, and under them the **Board** with a now / **Parked layout** toggle and the **Auto session**.
_Avoid_: Dashboard, overview

### Minehead

**Minehead**:
The World 7 minigame "Mr. Minehead's Depth Charge", in which the player reveals tiles to deal damage to one **Opponent** after another.
_Avoid_: Minesweeper, Mr. Minehead (that is the character who runs it), depth charge game

**Opponent**:
One of the heads to beat in **Minehead**, always in the same order. Each has more HP than the one before, and beating it gives a bonus for good.
_Avoid_: Boss, enemy, level

**Minehead game**:
One attempt at the next **Opponent**, from START until the player's lives or the **Opponent**'s HP run out. It has any number of **Turns**.
_Avoid_: Run (that is a **Script**'s), round, match

**Unfinished game**:
A **Minehead game** that was stopped before it was won or lost. It stands as it was left and nothing runs down in it, but no other **Script** can work until it is played to the end. A **Game restart** ends it, and its **daily try** is lost.
_Avoid_: Paused game, open game, abandoned game

**Daily try**:
What a **Minehead game** costs. The tries are set anew every day and unused ones are lost; a won **Minehead game** gives its try back.
_Avoid_: Attempt, game left

**Turn**:
One freshly dealt set of tiles in a **Minehead game**. The player reveals tiles until they attack, which deals the **Hit**, or until a **Depth Charge** costs a life and the **Hit** with it.
_Avoid_: Round, Board (that is the Sushi Station's)

**Depth Charge**:
A tile that costs a life, or a **Block** while one is left.
_Avoid_: Mine, bomb

**Block**:
What takes the place of a life when a **Depth Charge** is revealed; the **Turn** goes on.
_Avoid_: Shield, armor

**Golden Tile**:
A hidden tile marked as safe. Only a set number can be used in one **Minehead game**.
_Avoid_: Safe tile, gold

**Hit**:
The damage the tiles revealed in a **Turn** deal when the player attacks. The best one ever is kept for good.
_Avoid_: Attack, score

**Play rule**:
How a **Turn** is played: after how many safe tiles to attack, whether to go on while a **Block** is left, whether **Golden Tiles** come first, and whether to use the button that shows a **Depth Charge**. It is chosen anew each **Turn**.
_Avoid_: Strategy, policy, stop number (that is only a part of it)

**Mine Currency**:
What **Minehead**'s upgrades cost. It comes with **Research** time, not from playing.
_Avoid_: Mines, coins, bucks (those are the Sushi Station's)

**Minehead upgrade**:
One of the upgrades of **Minehead**, bought with **Mine Currency** for good and opened by the Research level.
_Avoid_: Upgrade (alone, that is the Sushi Station's)

**Minehead Doubler**:
A thing the player earns outside **Minehead** and places on one **Minehead upgrade**, which then counts twice for good. It can never be taken back. **Doubler** alone always means the Sushi Station's.
_Avoid_: Doubler (alone), x2

**Strength**:
The HP that one **Minehead game** beats with a chance of 30%, against the **Depth Charges** of the next **Opponent**. It compares **Minehead upgrades** also while that **Opponent** is out of reach.
_Avoid_: Power, reach, damage (that is only a part of it)

**Minehead Auto**:
The mode of the Minehead **Script** that does all of its jobs in turn, one **Minehead Cycle** per **Run**, until the player stops it. **Auto** alone always means the Sushi Station's.
_Avoid_: Auto (alone), Minehead bot

**Minehead Cycle**:
One **Run** of **Minehead Auto** in which something was due: an **unfinished game**, the buying of **Minehead upgrades** and the **daily tries**, and then the way back to the character's map. A **Run** that finds nothing due is not one, and sends no input, unless an earlier **Run** left the character off its map: then it brings it back. **Cycle** alone always means the Sushi Station's.
_Avoid_: Cycle (alone), visit, daily run

**Minehead session**:
All the **Minehead Cycles** of one **Minehead Auto** **Queue item**, each with the summary it left. **Auto session** and **Cycle summary** stay the Sushi Station's.
_Avoid_: Session (alone), Auto session

**Untouched upgrades**:
The levels of the **Minehead upgrades** as they were before the Minehead **Script** first bought one, counted with today's bonuses from outside **Minehead**. What **Minehead Auto**'s buying gained is the **Strength** now against the **Strength** these would give at the same moment.
_Avoid_: baseline, old levels, **Untouched layout** (that is Research's), **Untouched board** (that is Construction's)

**Minehead page**:
The page of **Minehead** in the app: the next **Opponent** with the chance to beat it, what **Minehead Auto** would buy and play and why, how much **Mine Currency** the next **Minehead upgrade** is short of, its switches and one-use buttons, how to play by hand, and what is left to the player. It clicks nothing in the game itself.
_Avoid_: Advisor (that is the Sushi Station's), optimizer

### Research

**Research**:
The World 7 skill whose EXP comes from **Lenses** placed on **Observations**, and whose levels give **Research Points** for the **Research grid**.
_Avoid_: Knowledge (that is the Sushi Station's), study

**Observation**:
One of the things to study on the **Research** screen. It must first be found on its own map with an **Observation roll**; a **Lens** on it then earns Research EXP or **Insight**.
_Avoid_: Occurrence, note

**Observation roll**:
One click on an **Observation**'s sparkles on its map: a random number that finds the **Observation** when it is high enough. A player has a few each day.
_Avoid_: Dice, attempt

**Observation trip**:
The Research **Script** taking the active character to the map of a missing **Observation**, spending the day's **Observation rolls** there, and bringing it back.
_Avoid_: Travel, expedition

**Lens**:
A piece the player places on an **Observation**: a Magnifying Glass earns Research EXP, an Optical Monocle earns **Insight**, a Kaleidoscope strengthens the Lenses on the **Observations** next to it.
_Avoid_: Magnifier (for all three), tool

**Insight**:
The level of one **Observation**, raised by the Optical Monocles on it.
_Avoid_: Observation level, Knowledge

**Lens plan**:
Where every **Lens** should lie. **Research Auto**'s counts the Research EXP of the next 30 days; the one-use `lenses` mode's never lowers today's.
_Avoid_: Lens layout (that is where they lie now), optimizer

**Research grid**:
The board of **Grid squares** on the **Research** screen.
_Avoid_: Grid (alone), Board

**Grid square**:
One upgrade of the **Research grid**, bought a level at a time with **Research Points**; many unlock something in another part of the game. It can be bought once a square beside it has a level.
_Avoid_: Node, tile, Slot

**EXP square**:
A **Grid square** that raises Research EXP, straight away or through **Insight**, while the game is open. Every other square is a non-EXP square, also the ones that only raise what time away earns.
_Avoid_: Research square, EXP node

**Research multiplier**:
What every bonus together multiplies the Research EXP of the **Lenses** by. It is measured, not added up from its sources.
_Avoid_: EXP multi, total bonus

**Additive part**:
The one sum inside the **Research multiplier** that most of its bonuses share. The larger it is, the less one more bonus in it adds.
_Avoid_: base, S

**Research Point**:
What a **Grid square** level costs, earned mostly by levelling **Research**.
_Avoid_: PTS, grid point

**Buy order**:
The fixed order in which **Research Auto** spends **Research Points** on **Grid squares** once the best **EXP squares** are bought. It is the same for every player.
_Avoid_: tier list, wish list, route

**Grid shape**:
A shape the player drags over the **Research grid** to raise the bonus of every **Grid square** it touches. A square is raised by one shape at a time.
_Avoid_: Plate, overlay

**Research Auto**:
The mode of the Research **Script** that does all of its jobs in turn, one **Research Cycle** per **Run**, until the player stops it. **Auto** alone always means the Sushi Station's.
_Avoid_: Auto (alone), Research bot

**Research Cycle**:
One **Run** of **Research Auto** in which something was due: the **Observation trip**, the buys, the **Lenses** and the **Grid shapes**, and then the way back to the character's map. A **Run** that finds nothing due sends no input and is not one. **Cycle** alone always means the Sushi Station's.
_Avoid_: Cycle (alone), visit, daily run

**Investment**:
The days in which **Research Auto**'s **Lenses** earn less Research EXP per hour than before, on purpose, since they collect **Insight** first. It ends when the rate is back, or when the one-use `lenses` mode places the **Lenses** for today.
_Avoid_: Loss, dip

**Untouched layout**:
The **Lenses**, **Grid shapes**, **Grid squares** and found **Observations** as they were when **Research Auto** began, played on as if nobody changed them. The gain of **Research Auto** is what was really earned against what this would have earned in the same time.
_Avoid_: baseline, old layout, control

**Research page**:
The app's page for the Research **Script**: what is due and why, one row per job of **Research Auto** with its switch, its reason, its gains and the button that runs it once, and the past **Research Cycles**. It clicks nothing in the game itself.
_Avoid_: Advisor (that is the Sushi Station's), Research screen (that is the game's)

**Research forecast**:
What the app reckons the next 30 days earn in Research EXP, planned again every day, against the layout as it is left alone. It is modelled and moves with each day's plan, so its days are only "about". The first one of a **Research session** is kept.
_Avoid_: Forecast (alone, that is a **Burst**'s), prediction, projection

**Research session**:
All the **Research Cycles** of one **Research Auto** **Queue item**, each with the summary it left. **Auto session** and **Cycle summary** stay the Sushi Station's.
_Avoid_: Auto session, history

### Construction

**Construction**:
The World 3 feature with two parts: the **Cog board**, which makes the build rate, and the **Buildings** the build rate is spent on. The game opens both from the Codex, on any map.
_Avoid_: Workbench, W3

**Cog board**:
The 12 by 8 grid of places for **Cogs** on the Construction screen. A **Cog** counts only while it lies on the board.
_Avoid_: Board (alone, that is the Sushi Station's), grid

**Cog**:
A piece that lies on the **Cog board** and adds to the build rate, the **Flaggy rate** or the Construction EXP, by itself or by boosting the **Cogs** around it.
_Avoid_: Gear, item

**Player cog**:
A character placed as a **Cog**. It is the only kind that earns Construction EXP, and off the board the same character makes new **Cogs**.
The Divine Knight and the Royal Guardian, its Master Class, belong on the board; the others belong on the **Cog shelf**.
_Avoid_: Character cog, player

**Cog shelf**:
The game's panel with the four makers of new **Cogs** (Nooby, Decent, Superb, Ulti), each with three places for characters. While it is open it covers a part of the **Cog board**.
_Avoid_: Shelf (alone), maker slots

**Jewel Cog**:
A **Cog** the game gives in place of an Ulti Cog when one is collected with enough still waiting. Only a few can be had each day, and those not taken are lost at the daily reset.
_Avoid_: Crystal Cog, daily cog

**Small cog**:
A **Cog** that lies only in a **Side column** and raises the whole of one of the board's three rates.
_Avoid_: Tiny cog, side cog

**Spare place**:
A place for a **Cog** that lies neither on the **Cog board** nor in a **Side column** and makes no **Cogs**. New **Cogs** go there, and with none free the daily ones are lost.
_Avoid_: Spare slot, inventory, shelf

**Surplus Cog**:
A **Cog** on a **Spare place** that no good **Cog board** would use, because enough other **Cogs** that stay are at least as good in everything it gives.
_Avoid_: Spare (that is any **Cog** off the board), junk, bad cog

**Side column**:
One of the two columns of 12 places left and right of the **Cog board**, for **Small cogs**.
_Avoid_: Left slots, right slots, new slots

**Cog slot**:
One place on the **Cog board** or in a **Side column**. It is locked until a **Flag** has filled it.
_Avoid_: Slot (alone, that is the Sushi Station's), cell, tile

**Flag**:
A marker the player puts on a locked **Cog slot**, which fills at the **Flaggy rate** until the slot unlocks. Only a few can stand at once.
_Avoid_: Unlock, pole

**Flaggy rate**:
How fast the **Cog board** fills the **Flags**.
_Avoid_: Flag speed, flags

**Cog board goal**:
What the **Cog board** and its **Side columns** are laid for: Auto (build rate first, then Construction EXP; the **Flaggy rate** counts as much as EXP while the next **Cog slot** can open within a year, next to nothing while it cannot, and nothing when none is locked), Flags first, build rate or EXP.
_Avoid_: Priority (that is the Sushi Station's), target, balance

**Building**:
Something **Construction** levels up with materials and build rate: a machine, a wizard tower or a shrine.
_Avoid_: Tower (for all three), upgrade (alone)

**Build slot**:
One of the places a **Building** must hold for the build rate to reach it. Each one gets the full build rate.
_Avoid_: Queue, Slot

**Trimmed slot**:
A **Build slot** that builds several times faster than the others. They are always the first ones.
_Avoid_: Gilded slot, golden slot

**Full Building**:
A **Building** whose next level has all the build rate it needs. It holds its **Build slot** until the player finishes the level, and all that it takes in meanwhile is lost.
_Avoid_: Ready, done

**Unpaid level**:
A finished level of a **Building** whose salts are not paid yet. It gives nothing until then, and the **Building** cannot go back into a **Build slot**.
_Avoid_: Built, pending level

**Building order**:
The order in which **Buildings** get the **Build slots**, the **Trimmed slots** first: one fixed list of goals for every player, and past those the quickest next level.
_Avoid_: Buy order (that is Research's), priority

**Construction Auto**:
The mode of the Construction **Script** that does all of its jobs in turn, one **Construction Cycle** per **Run**, until the player stops it. **Auto** alone always means the Sushi Station's.
_Avoid_: Auto (alone), Construction bot

**Construction Cycle**:
One **Run** of **Construction Auto** in which something was due: the **Buildings**, the **Flags**, the trashing of **Surplus Cogs**, the **Cog board** and the collecting of new **Cogs**. A **Run** that finds nothing due sends no input and is not one, nor is a **Hunt round**, though it is kept beside them. **Cycle** alone always means the Sushi Station's.
_Avoid_: Cycle (alone), visit

**Cog hunt**:
The collecting of many Ulti Cogs in rounds, to find the few that make a better **Cog board**. It trashes the **Surplus Cogs** as it goes, and ends with free **Spare places**. Its switch is on by default. While one is on, **Construction Auto** leaves the **Cogs** to it.
_Avoid_: Construction hunt, board loop

**Hunt round**:
One **Run** of the **Cog hunt** in which something was done.
_Avoid_: Construction Cycle

**Construction session**:
All the **Construction Cycles** of one **Construction Auto** **Queue item**, or all the **Hunt rounds** of one **Cog hunt**, each with the summary it left.
_Avoid_: Auto session, history

**Untouched board**:
The **Cog board** and the **Side columns** as they lay before the Construction **Script** first moved a **Cog**, counted with today's levels and bonuses. The gain of **Construction Auto** is what the rates are against what this would give at the same moment.
_Avoid_: baseline, old board, **Untouched layout** (that is Research's)

**Construction page**:
The page that shows the **Cog board**, the **Flags**, the **Buildings** and the new **Cogs** as the **Save** has them, with one row per job of **Construction Auto**: its switch, its reason, its gain and the button that runs it once. Below them are the **Cog hunt**, what comes later and the past **Construction Cycles**. It clicks nothing in the game itself.
_Avoid_: Construction advisor (**Advisor** is the Sushi Station's), solver page

### Alchemy

**Alchemy**:
The World 2 feature where **Bubbles**, **Vials** and **Sigils** are levelled with materials, liquids and the work of characters.
_Avoid_: Brewing (one of its parts), W2

**Cauldron**:
One of the four colours of **Alchemy**, Power, Quicc, High-IQ and Kazam, each with its own **Bubbles**.
_Avoid_: Column, colour

**Bubble**:
A bonus of one **Cauldron**, levelled one upgrade at a time with materials and a liquid.
_Avoid_: Upgrade (alone), potion

**Bubble order**:
The order in which **Bubbles** get their upgrades: the **Bubble goals** first, and past those the **Bubble** whose value grows by the largest share with its next upgrade.
_Avoid_: Buy order (that is Research's), Building order (that is Construction's), tier list, priority

**Bubble goal**:
A level one **Bubble** is brought to before the **Bubble order** goes by growth. The player sorts, adds and removes them; a **Bubble** whose value has no real limit is upgraded only by a goal.
_Avoid_: Target, pin, cap

**Particle upgrade**:
An upgrade of a **Bubble** paid with particles in place of its materials; the liquid is still paid. It is a **Daily allowance**, open only to **Bubbles** whose materials cost enough. The game calls it "Alternate Particle Upgrade".
_Avoid_: Atom upgrade (that raises an atom), particle bubble, daily bubble

**Prisma bubble**:
A **Bubble** made prismatic with prisma fragments, for good, which multiplies its bonus.
_Avoid_: Super bubble, prismatic (alone)

**Prisma order**:
The player's own list of which **Bubbles** become **Prisma bubbles**, the most wanted first; the player sorts, adds and removes them, and a **Bubble** not on it is never made one. It is apart from the **Bubble order**, which cannot rank them.
_Avoid_: Prismatic order, prisma tier list

**Vial**:
A bonus of **Alchemy** outside the **Cauldrons**, found once with an item and then levelled with it.
_Avoid_: Bubble, bottle

**Vial attempt**:
A try to find a new **Vial**, made by dropping its item on the cauldron in the World 2 town. It is a **Daily allowance**.
_Avoid_: Vial roll, vial upgrade (that levels a found one)

**Boost**:
One of the four upgrades of a **Cauldron** (Speed, Luck, Cost, Extra), paid with what its characters brewed.
_Avoid_: Cauldron upgrade (**Pay 2 Win** has those too)

**Pay 2 Win**:
The game's name for the Alchemy upgrades paid with coins.
_Avoid_: P2W, coin shop

**Sigil**:
A bonus of **Alchemy** that rises in steps, each reached by the time characters spend charging it.
_Avoid_: Rune, seal

**Alchemy post**:
The one **Cauldron**, liquid or **Sigil** a character works at, next to whatever it does elsewhere in the game.
_Avoid_: Job (that is a part of **Alchemy Auto**'s work), slot, station

**Alchemy Auto**:
The mode of the Alchemy **Script** that does all of its jobs in turn, one **Alchemy Cycle** per **Run**, until the player stops it. **Auto** alone always means the Sushi Station's.
_Avoid_: Auto (alone), Alchemy bot

**Alchemy Cycle**:
One **Run** of **Alchemy Auto** in which something was due and **Alchemy** was opened for it. A **Run** that finds nothing due sends no input and is not one. **Cycle** alone always means the Sushi Station's.
_Avoid_: Cycle (alone), round, visit

**Alchemy session**:
All the **Alchemy Cycles** of one **Alchemy Auto** **Queue item**, each with the summary it left.
_Avoid_: Auto session (that is the Sushi Station's), history

**Alchemy page**:
The page that shows the **Bubble order**, the **Bubble goals** and the state of **Vials**, **Cauldrons**, liquids and **Sigils** as the **Save** has them, with one row per job of **Alchemy Auto**, in the order it plays them: its switch, its reason, its gain and the button that runs it once. It also shows what is left to the player, what comes later and the past **Alchemy Cycles**. It clicks nothing in the game itself.
_Avoid_: Alchemy advisor (**Advisor** is the Sushi Station's), upgrade tab, Prisma tab
