# Design docs

Plans and designs written before or alongside the code: what was intended
and why. **They are not a description of the code.** Code drifts from plans,
so each doc opens with a status line saying how much of it is built. For
how things work now, read [../architecture.md](../architecture.md) and
[../systems/](../systems/); come here for intent, rationale and the
owner's decisions.

## The docs

| Doc | What it is | Status | Code cites it as |
| --- | --- | --- | --- |
| [campaign-mode.md](campaign-mode.md) | Master campaign design: pillars, features C1 to C38, the owner's calls | Phase 1 built; most features not yet | "the campaign doc", "C38" |
| [campaign-turn-loop.md](campaign-turn-loop.md) | Phase 1 plan: province map, turn loop, strategic AI, quick-resolve, 8 PRs | PRs 1 to 7 built; PR 8 not | "campaign plan, PR N" |
| [battle-generator.md](battle-generator.md) | Province and armies → battle settings; strength pools, withdrawal, province memory | Built (steps 1 to 8) | "battle generator, step N", "the design doc" in `campaign/generator.ts` |
| [campaign-tech-tree.md](campaign-tech-tree.md) | Nation trees, common branches, the exchange (loans), the garage, bosses, events | Design in progress, not built | "the Campaign Tech Tree page" |
| [balance-testing.md](balance-testing.md) | How balance is measured: targets per level, experiment designs, sample sizes, quick-resolve calibration, the balancing loop | Current plan (2026-12-01) | |
| [continent-atlas.md](continent-atlas.md) | First campaign exploration: three continent layouts, 42 nations, 4 worlds | Mostly superseded by campaign-mode.md | |

## Rules for these docs

- **Decisions win over the body.** Where a doc has a "Your calls" table or
  answered open questions, those override the sections they refer to.
  "You" in these docs is the project owner.
- **Keep the status line true.** When a change builds, changes or abandons
  part of a design here, update that doc's status line in the same PR. Don't
  rewrite the body to match the code; the body records what was planned.
- **A new design doc goes here** as markdown with a status line, and gets a
  row in the table above. Code that implements it cites it by the name in
  the last column, so a reader can find it.
- **No balance numbers as facts.** Win rates and costs in these docs were
  true when written. Current numbers come from running the tools
  ([../tooling.md](../tooling.md)).

## Not in the repo

These are referenced by the docs above but live only in the owner's
claude.ai account. Agents can't read them; ask the owner if one matters.

- Doctrine families, rivalries and campaign maps; New doctrine ideas: wave
  after next
- Feature ideas; Reinforcement learning; Performance; the Commander AI plan
  (code comments say "see the Commander plan")
- Roster balance passes: a results dashboard of balance pass 3 (2026-11-24:
  18 of 19 serious doctrines inside 40 to 60% win rate). Results, not
  design, and out of date since.
- Older notes: plans-and-ideas-recap.md (stale since 2026-11-05),
  tide-and-map-layout.md, damage-and-factions.md
