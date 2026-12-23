# The accessibility floor is automated, the rest is not

`jest-axe` runs on every page-level test through `src/test/axe.ts`, with `color-contrast` disabled — jsdom
computes no styles, so that one rule can only report false negatives there. It is a floor, roughly 40% of
issues; the guide's checklist for a screen lists the manual passes for the rest.

What it does not catch, all built deliberately:

- **`RouteAnnouncer`** reads the new `document.title` into a polite live region after a navigation. Without it a
  screen reader gets no signal that an SPA changed page at all. It sits at the root of the router, above every shell,
  and waits for the `<title>` to change, or it would read the page just left.
- **A field's problem is tied to the field.** `fieldProblem(id, wrong)` marks the control and points it at the `Warning`
  whose id is `${id}-problem`. A write that failed is `Refusal`, or a `Warning` marked `urgent`, which is an alert.
- **Focus never goes with a button that swaps what is around it.** `useFocusAcross` moves it to the first control of the
  new view, but never onto a destructive one, and only for somebody who last used that part of the page. A row whose
  Save goes once it has worked passes `quietly`, which never scrolls or opens a phone's keyboard.
- **Text the site only has in English carries `lang="en"`**: the documents, the help articles and command descriptions.
- **Nothing is marked by its background alone**, because forced colours remove every background.
- **Role colours are swatches.** `RoleSwatch` puts the colour on a bordered dot and leaves the name at full
  contrast — a role set to `#1a1a1a` as text is invisible on this background.
- **Sidebar groups are labelled lists, not headings.** A heading there would put "Testify HQ" into the page's
  heading outline twice; the `<ul aria-label>` names the group without competing with the page.
- **`prefers-contrast: more`** swaps dividers for the interactive border and muted text for white.

`eslint-plugin-jsx-a11y` is deliberately absent: its latest release peers on ESLint ≤9 and this repo is on 10,
so installing it needs `--force` and breaks `npm ci`.
