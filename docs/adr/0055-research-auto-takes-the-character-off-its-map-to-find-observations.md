# Research Auto takes the character off its map to find Observations

Status: amended by ADR 0111: the character is not brought back; and by ADR 0113: no trip starts by itself, the player starts it and the dashboard says when.

_#369, on the findings of #364, #366 and #367. The one-use mode (#408) and **Research Auto** (#420) are built._

_(Before ADR 0113.)_ **Research Auto** goes on an **Observation trip** by itself whenever **Observation rolls** are left and a missing **Observation** can be found: it is open at the active character's **Research** level, and its map can be reached by teleport. It spends the rolls and brings the character back to the map it was on. A setting turns this off; it is on by default.

## Why

- **It is the largest gain.** Modelled on the real account over 30 days, finding the three missing Observations with daily **Lens** plans gives +94% Research EXP, against +30% from the plans alone.
- **Rolls do not add up.** Those not used by the daily reset are lost, so a trip that waits for the player loses days.
- **It costs little.** Two teleports for one map, and the character's own gains for well under a minute (an estimate). Research is paid on every map.

## Considered

- **A one-use mode only**, so the character never leaves its map unasked. Rejected by the supervisor: every day it is forgotten is lost.
- **A hint only**, the player clicks. The least to build. Rejected for the same reason.

## Consequences

- The active character leaves its map while nobody is looking.
- Nearly every **Observation** can be found this way (#394). By the game's code, of the 43, 23 are in view after the teleport, 16 after teleporting through a neighbouring map first, and one needs a walk. Two are on maps without a point on the world map: for those the page names the map, and the player clicks. The last, Observation 33, is left to the player too (#408): its panel opens behind the top of the Game window, so its number cannot be checked before a roll. Three of these were seen live.
- A trip may take one more teleport per map than this ADR counted.
- One roll has been made in the background, a miss (#394). A find has not been seen yet.
