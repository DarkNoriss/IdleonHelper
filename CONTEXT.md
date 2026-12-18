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
One entry on the **Queue**: a **Script** with its arguments, which may recur on an interval.
_Avoid_: Job

**Run**:
One execution of a **Queue item**, from start to completion, failure or cancellation. Logs, cancellation and the transcript all belong to a **Run**.
_Avoid_: Session, execution

### The game

**Game window**:
The Idleon client window that **Scripts** look at and send input to.
_Avoid_: Screen, app

**Game**:
Everything a **Script** can do to the **Game window**: look for **Targets** on it, send input to it, and take a **Frame** of it. A **Script** reaches the **Game window** only through the **Game**.
_Avoid_: Backend, backend command

**Frame**:
One captured image of the **Game window**.
_Avoid_: Screenshot

**Target**:
Something a **Script** looks for on a **Frame**: a template image, how to match it (plain or colour-filtered), where on the window to look, and how close a match must be.
_Avoid_: Image, template, needle

**Sighting**:
Where a **Target** was found on a **Frame**, and how closely it matched.
_Avoid_: Match, hit, result

**Recording**:
The **Frames** a **Run** saw, the **Sightings** it got on each, and the input it sent, saved so the **Run** can be replayed without the **Game window**.
_Avoid_: Fixture, capture
