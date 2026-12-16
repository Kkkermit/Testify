# Decisions about the code's layout

## One command object, both surfaces

No `SlashCommands/` / `PrefixCommands/` folder split, and no `.slash.ts` / `.prefix.ts` suffixes. Both would
describe an architecture this codebase deliberately does not have, and would undo the deduplication the rewrite
exists to achieve.

## Every folder under `src/` is lowercase

`commands/<category>/` and `events/<group>/` both, matching the rest of `src/`, which is uniformly camelCase.
Two casing regimes inside one tree is a rule to remember rather than a distinction the reader gains anything
from — and the event groups were the last holdout, PascalCase beside a lowercase `message/` sibling.

## No dedicated `types/` directory — and what a domain's `.types.ts` is for

Measured rather than assumed: 46% of exported types never leave the file that declares them. Types live beside
the code that owns them.

A `src/lib` domain folder has a `<domain>.types.ts` and a `<domain>.constants.ts` **only for what more than one
module uses** — `Track`, `QueueState`, `DEFAULT_VOLUME`, every `*_PANEL_ID` a renderer and its button handler
share. That is the domain's vocabulary, and one place to read it. Anything only its own module reads stays in
that module, which is the measurement above still being respected. The split was made with the type checker
rather than by eye: every exported type and constant, attributed through the barrels to the file declaring it,
counted by the other files that import it. Catalogues (`SHOP_ITEMS`, `PETS_BY_RARITY`) and label tables
(`AUDIT_EVENT_LABELS`, `COLOUR_CHOICES`) are content rather than vocabulary and stay with the functions that
look them up. A `.types.ts` file emits no JavaScript and a `.constants.ts` file holds no functions; the
conventions test fails on either, and both halves were proved to go red.
