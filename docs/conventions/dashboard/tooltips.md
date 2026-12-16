# Tooltips describe, they never name

`components/primitives/Tooltip.tsx` is the only place tooltips are configured. The rule it exists to enforce:
**anything a tooltip says must be an addition to a control that already has its own accessible name.** A tooltip
is a pointer affordance; a control labelled only by one is unreachable to anybody arriving another way.

Five things follow, and all five have tests proved able to fail:

- It opens on `focusin` as well as hover, so a keyboard reaches it.
- **It never opens for touch input** (`touch: false`). A tap already follows the link, and a box that appeared
  under a finger stopped the mobile drawer scrolling mid-swipe — measured with real touch events, where three swipes
  in fourteen died exactly when a tooltip was showing.
- It sets `aria-describedby`, never `aria-labelledby`.
- **Escape closes it without moving focus.** tippy binds no key handler of its own — read out of
  `tippy.cjs.js`, not assumed — so a box covering the control underneath it had no way out but tabbing away.
  That is WCAG 2.2 1.4.13, dismissible.
- **`interactive: true` and a 120ms hide delay** let the pointer reach the box, which is the same criterion's
  other half. With the default `[350, 0]` it vanished before a pointer could arrive.

It drives `tippy.js` directly rather than through `@tippyjs/react`, which reads `element.ref` — removed in React
19, so the wrapper warns on every render and is one release from breaking. Popper positions with inline styles,
which the CSP allows under `style-src 'unsafe-inline'`; that combination is verified against the real built
page, not assumed. **It hands its child's own `ref` the element too.** It once replaced it, so a button inside a
tooltip that a caller focused by ref was never focused — the server switcher's Escape found nothing to return to.
