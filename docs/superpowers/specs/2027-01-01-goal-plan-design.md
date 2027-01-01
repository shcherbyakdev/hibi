# Goal plan: graph, timeline and Today — design

## Intent

A long goal (say, six months of learning) has phases, things that run beside
them, and checkpoints. Today that plan lives in a drawing tool, apart from
the daily work. In hibi it should **feed the day**: open Today, see what the
plan says to work on, open its sources, tick it off. A graph and a timeline
of the same plan give the overview.

In the owner's words: easily see what's for today, see attached sources,
track progress in a simple way; an interactive canvas like a graph, and
switch to a timeline.

## Goals

- A goal can hold a plan: phases, dated blocks of work, checkpoints, weekly
  habits. Blocks carry sources that open with one click.
- Today shows the blocks running now, with no weekly preparation.
- Graph and Timeline views of that plan on the goal's page, with progress.
- When life happens, one action moves the rest of the plan.
- Works in both editions (hosted and desktop), offline, in both themes.

## Non-goals (this round)

- Dragging cards in the graph or bars on the timeline. hibi arranges both;
  dates change in the details panel. No stored positions.
- Drawing arrows by hand, or dependencies between blocks.
- Hours budgets, reminders, sharing a plan, a live link to Miro.
- Blocks in the Week and Month planner views.

## Anti-goals

- A second kind of task that the timer, search, sheet and sync don't know.
- Guilt. A skipped step or a bad week never turns into a red pile.
- A plan that must be maintained before it's useful.

## Approaches

**How a plan is stored**

- **A. Blocks are tasks (picked).** One new table, `phases`; a block is an
  `items` row with a phase and dates. Timer, pomodoro, details sheet, ⌘K,
  progress grid, undo and sync work on blocks at once. Cost: every place
  that lists tasks must decide whether blocks belong there (see Edge cases).
- B. Separate `phases` and `blocks` tables. Nothing old can break, but the
  timer, sheet, search and grid would each need a second version. Rejected.
- C. The whole plan as one document on the goal. Least schema, but sync is
  last-write-wins per row: ticking on the phone and the laptop while offline
  would lose one of them. Rejected.

**How the graph is drawn**

- **A. Our own small canvas (picked).** HTML cards, an SVG layer for arrows,
  pan and zoom through one CSS transform. Enough, because hibi places the
  cards.
- B. A graph library such as React Flow. Worth it for dragging nodes and
  drawing connections, which are non-goals. Rejected for now.

**How blocks reach Today**

- **A. A running block shows by itself; steps are optional (picked).**
- B. Split every block into dated steps. More precise, but needs planning
  every week, and missed steps pile up. Rejected.

## Design

### Words

- **Phase**: a named part of a goal, `main`, `parallel` or `optional`.
- **Block**: work with a start and an end date, in a phase.
- **Checkpoint**: a block with an end date and no start; a yes/no test.
- **Step**: an ordinary task for a day that belongs to a block (and to the
  block's goal).
- **Skipped**: today's `dropped` status, labelled Skipped on blocks.
- **Weekly habit**: a routine done once a week, on any day.

### Data

New synced table `phases` (RLS, grants, trigger and realtime as in
`0010_routines_rls.sql`, plus the `(id, user_id)` key from `0013`). Every
link below is owner-scoped, `(x_id, user_id)`, as `0013` made the others:

| column | rule |
|---|---|
| `goal_id` | not null, FK goals, on delete cascade |
| `name` | 1–120 characters, shown as typed (numbers are part of the name) |
| `result` | ≤ 2000, default `''`: what the phase should produce |
| `kind` | `main` \| `parallel` \| `optional`, default `main` |

`items` gains:

| column | rule |
|---|---|
| `phase_id` | null, FK phases, on delete cascade |
| `starts_on`, `ends_on` | null dates |
| `parent_id` | null, FK items, on delete set null (`parent_id` only, by hand in the SQL, as in `0013`): a step's block |
| `sources` | text ≤ 20000, default `''`, one source per line |

CHECKs on `items`:

- `phase_id` and `ends_on` are both set or both null.
- `starts_on` needs `ends_on`, and is not after it.
- A row with `phase_id` has no `plan_scope` and no `parent_id`.

`routines` gains `cadence` (`day` \| `week`, default `day`), `starts_on`
(null date) and `sources` (as above). `goals.layout` also allows `graph` and
`timeline`.

The same rules go in `desktop/syncsvc/rules.go`, and the refusal fixture in
`transport.contract.ts` gets one row per new rule and per new link (missing
parent, another owner's parent). Push and pull order: goals, phases,
routines, items, time_entries; within items, steps go after blocks.

Derived, never stored: a phase's dates (first start to last end of its
blocks and checkpoints), phase order (by start date; undated ones last, in
the order they were added), progress, and which blocks are running.

### Sources

A plain text box, one source per line. The first `http(s)` address in a line
becomes a link that opens in a new tab; the rest of the line is its title,
or the site's name if there is none. A line without an address is shown as
text ("chapter 3 of the blue book"). Nothing but `http` and `https` is ever
made clickable.

The Mac app has never opened an outside link, and its window has no browser
around it. There a click goes to a new `POST /app/open` on the local service
(same guards and token as the updater's routes, `http(s)` only), which opens
the address in the default browser.

### Today

A section **From your plan**, across all goals, after Overdue and before
To do. Pick for today stays last:

```
Today   Wednesday, March 10

FROM YOUR PLAN
○ Docker and the stats service
    2. Backend, until Mar 14   + Step
    Docker Get Started ↗
    ○ write the compose file
○ Read the textbook
    Reading, week 5 of 18, until Jun 13
○ System design, this week
    System Design in a Hurry ↗

TO DO
○ …

PICK FOR TODAY   This week 2   Goals 5
```

- Shows blocks with `starts_on ≤ day ≤ ends_on`, soonest end first.
- Unfinished blocks and checkpoints stay after their end date, with a quiet
  "ended Mar 7". **Push plan later** is offered once per plan, on its first
  late block.
- A checkpoint shows from its date, with a diamond instead of a circle.
- A ticked block stays, crossed out, until midnight, so a wrong tick is easy
  to undo.
- "+ Step" makes a normal task for that day under the block.
- Other days work too: open a future day to see what will be running.
- Weekly habits come last; ticking one counts for the whole week.
- To do leaves out steps already shown under their block. Pick for today
  leaves out blocks, checkpoints and weekly habits.
- The toolbox's task list shows running blocks too, so a pomodoro can start
  on one.

### Goal page

The layout switch becomes List, Board, Graph, Timeline. Graph and Timeline
use the full width, with a side panel. Above the view: the goal's name and
one line, for example "10 of 25 blocks done. 14 weeks to *Final review*",
the last checkpoint that isn't optional. Checkpoints and optional phases are
left out of the count; skipped blocks leave the total too.

**Graph.** Main phases climb left to right, joined by arrows; optional ones
have dashed borders and arrows. The checkpoint before the first optional
phase is drawn as a fork on the arrow. Parallel phases are wide bars
underneath, spanning the main phases they overlap in time; weekly habits are
thin bars below them. A card shows dates, name, result and one small square
per block (done, running, skipped, late, upcoming) plus a diamond per
checkpoint. Zoomed out, the result line hides and the text grows. Drag or
scroll to move, pinch or ⌘/Ctrl+scroll to zoom, **Fit** to see everything. It
gives a little past its edges, and glides on after a flick. Where the whole
plan would be too small to read, it opens on the current phase.

**Timeline.** One row per phase, blocks as bars, checkpoints as diamonds, a
line for today. "Whole plan" fits the width; "Week by week" shows titles.
Weekly habits are rows of week marks at the bottom.

**Side panel.** By default, today's part of this plan and what's coming up.
Clicking a phase shows its name, kind, result, checkpoints and blocks, with
add, skip and delete; clicking the phase again, or the empty canvas, goes back
to today. Clicking a block opens the task details sheet the rest
of the app uses, with Phase, Dates, Sources and Steps in place of Plan, Goal
and Repeat.

### Building a plan

- **Add a phase**, then **Add a block** or **Add a checkpoint**. A new block
  starts the day after the phase's last one (or today) and lasts a week.
- **Paste a plan**, offered while the goal has no phases, for plans written
  elsewhere:

```
# 1. Databases
Result: a slow query fixed, with numbers before and after
2027-01-04..2027-01-17 Indexes
  8 hours over 2 weeks
  Use The Index, Luke https://use-the-index-luke.com/
2027-02-21 Explain someone else's query plan in 5 minutes

# Reading (parallel)
# Fine-tuning (optional)

* 2027-02-08 System design
  One problem out loud
```

  `#` starts a phase, two dates make a block, one date a checkpoint, `*` a
  weekly habit with an optional first date. Indented lines are sources if
  they contain an address, otherwise notes (for a habit, a plain source
  line). Before adding, it shows the counts ("7 phases, 34 blocks, 7
  checkpoints, 2 weekly habits") and every line it couldn't read, by number.
  Nothing is added until there are none.

### Push plan later

One action: push by N weeks (1–12). It takes the unfinished blocks and
checkpoints of main and optional phases, in date order:

- the first one, if it has already started, keeps its start and gets N more
  weeks;
- everything after it moves N weeks, start and end, even if its start date
  has already passed.

Finished and skipped blocks, parallel phases, habits and steps don't move.
N is preset to the smallest number that brings the first one's end to today
or later. It is one transaction with an Undo that restores the old dates.

## Edge cases

**Existing features a block could break**

| Case | What happens |
|---|---|
| T / W / M / U shortcuts or the Plan menu on a block | Ignored and hidden. The CHECK refuses such a row, and a refused row is dropped locally, so the guard sits in the shared `plan` and `move` actions. |
| Inbox, and "Goals" in Pick for today | Both list unplanned tasks, so every block would show up there. Both leave blocks out. |
| Deleting a goal (today its tasks are kept, unlinked) | Its phases, blocks and checkpoints are deleted with it; otherwise every block would land in the Inbox. Steps and ordinary tasks stay. The dialog says so. |
| List and Board on a goal with a plan | Blocks and checkpoints stay out of Open and the lanes; steps and loose tasks show as before. |
| Steps left undone | Never Overdue, like routine copies. They stay listed on their block. |
| Progress grid and streak | A finished block, checkpoint or step counts once, on the day it was ticked. |

**Sync and upgrades**

| Case | What happens |
|---|---|
| Rows saved before this update | A Dexie v7 upgrade fills in the new fields. The desktop store also backfills its saved JSON (`json_insert`, so nothing is overwritten); otherwise a later pull would bring rows without them. |
| Signing in on a Mac that already has a plan | The merge queues rows by last change, so a step can come before its block; the server would refuse it and the step would be lost. Push sends blocks first, and the merge queues a whole table at once, so a block can't be missing from the queue. |
| An older Mac app on the same account | It keeps the new fields when it edits a row, and shows blocks as plain goal tasks. Planning one there is refused and reverts. Weekly habits are stored with a single weekday, so it makes at most one extra copy a week, not one a day. It shows Graph and Timeline goals as a list. |
| Two devices push the plan later while offline | Both compute the same dates from the same plan, so it moves once, not twice. Sync keeps one winner per row (`docs/PLAN.md` §2), so a block ticked on one of them in the meantime can come back unticked. |
| A step reaches a device before its block, or its block is deleted | It shows as an ordinary task in To do. |
| A phase is deleted on one device while another adds a block to it | The block appears in a "No phase" row, to move or delete. |
| A goal is deleted elsewhere | Today only shows blocks of live goals. |
| Text over the length limits, impossible dates (Feb 30), end before start | Stopped in the form or the paste preview. The server would refuse the row and it would vanish from the device. |

**Dates**

| Case | What happens |
|---|---|
| Plan not started, or finished | "Starts in 5 days" / "All 25 blocks done". The timeline has no today line outside the plan's range. |
| A gap with nothing running | The section is hidden in Today; the goal's panel still shows what's next. |
| A block finished early | The next one still starts on its own date; open it from "Coming up" to begin sooner. |
| Two blocks overlap in one phase | They stack in two lines of that row. |
| One-day block | At least 6px wide on the timeline, with a larger click area. |
| Plan across New Year | The year is shown at January. |
| A mistyped year | Date fields accept 10 years either side of today, so the timeline can't become endless. |
| Midnight, time zones, clock changes | Calendar dates in local time through `periods.ts`; `useToday` rolls the page over. |

**Plans of odd shapes**

| Case | What happens |
|---|---|
| Goal without a plan | Graph and Timeline offer "Add a phase" and "Paste a plan". |
| Phase without blocks | Shown last, marked "No dates yet". |
| Only parallel phases, or only optional ones | Drawn without arrows or a fork; if all are optional, they count toward progress. |
| More than 16 blocks in a phase | A progress bar replaces the squares. |
| Long names | Two lines on a card, full text in the panel. |
| Optional phases you decide against | **Skip phase** marks its open blocks skipped, with Undo, so they never show in Today. |
| Deleting a phase with finished work | The dialog says how many finished blocks leave the progress grid. |

**Weekly habits**

| Case | What happens |
|---|---|
| Not done by the end of the week | It disappears and that week's mark stays empty. |
| Two devices make this week's copy | One row, from an id derived from the routine and the week, as for daily copies. |
| Dragged onto a day in the Week view | It becomes that day's task and still counts for its week. |
| "Week starts on" is changed | A copy still planned for a week, and dated from the day before this week's start to its last day, counts as this week's, so there is no second one. A copy dragged onto a day counts for the week that day is in, so one left on last Sunday doesn't use up the new week. |
| A first date in the future | No copies before it. |

**Screens and input**

| Case | What happens |
|---|---|
| Room for both | The plan fills the window: the view stays put, the panel scrolls by itself. |
| Little room (toolbox docked, small laptop, phone) | Under 860px, measured on the plan area, not the window: the page scrolls, today's part is below the view, and a phase opens in a drawer (from the bottom on a phone). |
| Touch | One finger pans the canvas, two pinch. Where the plan fits in height, a swipe up or down scrolls the page. Drawers can be swiped away. Targets are finger-sized, and fields 16px, so iOS doesn't zoom the page. |
| Keyboard and screen readers | Cards and bars are buttons in date order with full labels; state is never colour alone; no motion with reduced motion. |

## Constraints

- No new dependencies. Client components only; read the local Next docs
  before using a Next API.
- **Release order matters.** Vercel deploys `main` by itself and migrations
  are run by hand (`docs/OPERATIONS.md`). A new client against the old
  database would have its edits refused and reverted. So: production
  migration, then merge to `main`, then a desktop release.
- Branch from current `main`, which already has the toolbox and Pick for
  today.
- The repo is public: no personal plans in code, fixtures or docs.

## Checks

- Unit, in `src/features/plan/model.ts`: running and late on a date; push
  later (late first block, unfinished checkpoint, not started, finished ones
  untouched, a second run from the same base); phase order and dates;
  progress with skipped and optional; stacking; sources (no `javascript:`);
  paste (every line type, bad dates, limits).
- Unit: weekly copies, including both week-start changes.
- Contract fixture on both servers; Go store migration on a file with old
  rows; RLS test for `phases`; Dexie v6 → v7 upgrade; a step queued before
  its block is still accepted; `/app/open` refuses anything but `http(s)`.
- By hand, both editions: paste a full plan, open a source, tick in Today
  and see both views follow, push and undo, a phone-sized window, dark
  theme.

## Calls made for you

- Weekly habits extend routines instead of being a separate thing.
- A block opens the existing details sheet, not the side panel.
- "Paste a plan" is added so a long plan doesn't have to be typed in.
- Progress uses the goal's colour; blue stays for today and running.
- Order of work: data, then Today and paste (useful on their own), then
  Timeline, then Graph, then push and the rest.

## Left to the builder

Spacing, card sizes, arrow shapes, zoom limits, empty-state wording, the
exact control for a routine's "On days / Once a week", file split inside
`src/features/plan/`.
