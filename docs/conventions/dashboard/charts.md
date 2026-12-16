# A chart reads out through `ChartReadout`, never a native title

`ChartReadout` in `components/primitives` is the tooltip for a chart: one tippy box in the same `testify` theme for
the whole chart, rather than a `title` on each bar. A native title is unstyled, waits a second and a half, and never
shows on a phone, so every day, hour and status bar was out of reach of anybody without a mouse. Each cell carries what
it says in `data-readout`. Five things about it are load-bearing:

- **Hover, a tap, a finger sliding sideways and the arrow keys all pick a cell.** The chart is one tab stop,
  `role="group"` named by its caption. Left and Right step, Up and Down move a row in a grid (`columns`), and Home and
  End go to a row's ends (`nextCell`). Escape closes it without moving focus, and a tap elsewhere closes it on a phone.
- **A touch that turns into a scroll shows nothing.** A tap opens the box when the finger lifts, not when it presses,
  and `slide` sets `touch-action: pan-y`, so a swipe up or down still scrolls the page and only a sideways one scrubs.
  A touch stays with the element it began on, so a sliding finger is found with `elementFromPoint`.
- **The cells stay hidden from a screen reader.** The `sr-only` table in the `<figcaption>` is still what one reads;
  the group adds only the chart's name, and the box is attached with `aria-describedby`.
- **The box catches no pointer, unlike `Tooltip`'s.** It sits over the cells, and a pointer moving on to the next bar
  has to reach that bar. `column` points at the cell's column from above the chart, so a bar chart's box never covers
  a bar.
- **Its text is written in place.** `setContent` goes through `setProps`, which rebuilds the popper — read out of
  `tippy.esm.js` — so the box holds one `<span>` whose text changes as the pick moves, and new figures under a picked
  cell are read out at once.

A chart fits its card on a phone rather than scrolling sideways: the hour heatmap is 24 columns of 7px at 320px, read
by tapping and sliding, because a sideways scroll hid most of the week with nothing saying it was there.
`ChartReadout.test.tsx` covers each way in, and taking away the tap, the keys, Escape, the slide, the refresh or the
tap elsewhere, or showing on the press, each turned it red.
