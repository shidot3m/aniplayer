# 0045. Share episode history across dubs and keep downloads distinct

Status: Accepted for the target architecture. Extends [ADR 0044](0044-yummyanime-catalog-and-playback-providers.md).

## Context

Different providers can deliver the same dub. Two dubs of one episode can
also have different release dates, edits and file sizes. A single provider
video ID cannot represent all three of the viewer's choices of what to watch,
which recording to hear and which copy to keep offline.

## Decision

- Offer dub selection on the details screen and in the player. Remember the
  viewer's manual selection per catalog entry. For a new choice, support a
  favorite studio and an ordered list of alternatives.
- Show only episodes available in the chosen dub. When 12 episodes have aired
  and AniLibria has voiced 10, show 10 rows and label the count with AniLibria.
  Keep the viewer's watched count separate. Never switch dubs on auto-advance.
- Default the provider to automatic selection and allow a manual choice. In
  automatic mode, prefer the requested quality within the selected dub, then
  use provider priority. Integration order alone does not set that priority.
- If playback recovery fails, try another provider carrying the same episode
  and dub. Preserve position. A deliberate dub change also resumes at the same
  elapsed time. Each recording supplies its own skip timecodes.
- Share watch history across matched versions of an episode. Let viewers
  download more than one dub of that episode. Each downloaded copy needs its
  own file and metadata. Deleting one must leave the other and history intact.
- Keep conflicting legacy bookmarks and their histories separately accessible
  until the viewer chooses to merge them. Never resolve a conflict by silently
  picking the most recent category.

## Consequences

Watching all currently dubbed episodes can mean waiting for the next one.
The available list alone cannot establish that the season is complete.
The current download key, `episode_id`, cannot distinguish multiple copies
of a shared episode. The migration must preserve files and their association
with the original recording. This decision leaves the storage schema and
the delivery format of new providers open.
