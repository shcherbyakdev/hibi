# Plan outline: write the steps, get the dates — design

Approved as a clickable mockup on 1 January 2027.

## Intent

Making a plan took too long: the first block of every phase started today, so
each block had to be opened to fix its dates, and "Paste a plan" wanted exact
dates on every line. Now you write names and lengths in order, and hibi works
out the dates while a timeline draws itself beside each line.

## Approaches

- **A. An outline with a live timeline (picked).** Works from your head, from
  notes, and from an AI chat; no dates to type.
- B. Building it on the timeline by dragging. Slow for a long plan, fiddly on
  a phone. One part is kept: a new block starts after the last one.
- C. AI inside hibi. Least effort, but needs a paid service and a connection.
  "Copy a prompt for AI" gives most of it for nothing.

## How it works

- While a goal has no phases, its Graph and Timeline views are the editor.
  List and Board show **Plan it**, which opens it. This replaces "Paste a
  plan". It only creates; afterwards the plan is edited as before.
- One line is one thing:

```
Basics
	Sounds and spelling 1w
	First 500 words 3w
		https://example.com/words
	Checkpoint: introduce myself
Listening (parallel)
	Slow news podcast 3w
Talk to a tutor, every week
```

| Line | Becomes |
|---|---|
| Not indented | A phase. With nothing under it, also one block of the same name. |
| Indented | A block, as long as its ending says (`3d`, `2w`, `1 month`, `2 тижні`), or a week. `1-2 weeks` is two. |
| `Checkpoint: …` | A checkpoint on the last day of the block before it. |
| `…, every week` | A weekly habit from the plan's start. |
| Indented further | A link or note on the block or habit above. |
| `(parallel)` | The phase starts with the one above it and delays nothing. `(optional)` keeps its place in the order. |
| `Result: …` | What you can do after the phase. |
| `2027-01-04..2027-01-17 …` | A block with exact dates; what follows starts after it. One date is a checkpoint. |

- Each block starts the day after the one before, across phases. The plan
  starts on the next first day of a week, or any date you pick.
- Nothing has to be typed from memory: buttons turn the current line into a
  phase, block, checkpoint or weekly habit, change its length, and move it
  (a phase moves whole).
- Pasted lists are tidied first: headings, bullets, numbers, checkboxes, bold,
  tabs; only the code block if there is one; not the sentence above the first
  heading.

## Edge cases

| Case | What happens |
|---|---|
| Leaving half way | The text is kept on this device, per goal, until the plan is created. Signing out clears it (`todo:` keys). |
| Create by mistake | Undo removes the plan, with any copies its habits made, and brings the text back. |
| Plan already made on another device | Nothing is added; a message says so. |
| A list with no indents | Every line is a phase; one click puts them all in one. |
| Names over the limits, dates past 10 years, impossible dates | The line is underlined and named below; Create goes to it. |
| Long names | They wrap, and the bar stays with its line. |
| Keyboard | Enter adds a line (on an empty one it steps back out), Tab indents, Alt+↑/↓ moves, Esc leaves the text, ⌘Enter creates. Undo works for all of it. |
| Screen readers | One message about the current line, once typing pauses. The bars are hidden; their dates are in that message. |
| Phone | Each line has its bar under it; the line's buttons stay in view. |

## Also changed

A new block or checkpoint in an empty phase starts after the plan's last main
or optional block, not today.

## Checks

Unit tests for reading, tidying, moving and changing lines, and for creating
and undoing. In a browser: typing, pasting, phone sizes, both themes, and an
automated accessibility audit.
