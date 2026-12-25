# PROTOTYPE: what the ways of ranking bubbles gain (#637)

Throwaway, never merged. Write-up: `docs/research/alchemy-ranking-numbers.md`.

- `read-local-save.ts <out>`: the Local save as JSON, read only, with the app's own reader. It is the account's: keep it out of the repository.
- `tiers.py <progression_tiers.py> <out>`: AutoReview's bubble tiers as JSON. Not committed; it is their data.
- `model.ts <saves> <descriptions> <tiers>`: spends the Particle upgrades of 30 days by each ranking. `<descriptions>` is `CustomLists.AlchemyDescription` of the installed N.js as JSON, not committed either. Env: `LIST=1` lists every bubble, `G=4.75` levels per upgrade, `INC=a,b,c,d` liquid a day.

One run takes about a second. The liquid income default was measured on one account.
