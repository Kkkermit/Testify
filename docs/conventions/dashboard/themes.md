# Two themes, one token per line

Every colour in `index.css` is `light-dark(light, dark)`, so a token is one line holding both schemes and the
two can never drift into different sets. `color-scheme` on `:root` is the only thing the switch moves —
`useTheme` writes `data-theme` for an explicit choice and **removes** the attribute for `system`, which is what
lets the CSS follow the device on its own.

**Three preferences share one mechanism.** Theme, accent and motion are each a `Preference` in
`hooks/rootPreference.ts`: an attribute on `document.documentElement`, a `localStorage` key, an option list and
a fallback. The fallback **removes** the attribute rather than writing it, so an unmarked page is already
correct before any script runs — which is the only option the CSP leaves, and is what makes all three
flash-free. The element is the state, not a React store, so CSS and JavaScript cannot end up disagreeing:
`usePrefersReducedMotion` reads `data-motion` first and the media query second, in the stylesheet's own order,
and watches the attribute with a `MutationObserver` so a change reaches what is already on screen without a reload.

`applyStoredPreferences()` runs once in `main.tsx`, **before** the app mounts. Without it the choices were only
applied while the appearance page itself was mounted, so a reader who picked light and then landed on `/guilds`
got the system theme back — remembered, and never applied. `preferences.test.ts` pins it.

**An accent is a block of four tokens, and every one is measured.** `--color-primary`, `--color-accent`,
`--color-accent-wash` and `--color-ring` move — the wash too, or a chip of blue text sat on plum's pink tint; `success`, `warning` and `destructive` never do, so Delete stays red whatever is chosen.
`contrast.test.ts` reads the blocks out of `index.css` and checks all twelve accents against both backgrounds, and
each one's text on its own wash — an
accent nobody measured is worse than no accent, because a control invites everybody to try it. **A dark fill has
a narrow band to sit in**: at least 3:1 against the dark ground, so a button is seen, and at least 4.5:1 under
white, so its label is read. That is a relative luminance between about 0.15 and 0.18 whatever the hue, so each
dark fill is its light fill moved into that band. A new accent is a block in `index.css`, a name in `ACCENTS` and a
label in every locale; the test tells you if its colours fail.

**`primary` is a fill and never a text colour.** It only ever wears white, and as text on the dark ground it reads at
3.3:1; `accent` is the cut for links, live state and anything else written in the accent. `src/test/accentText.test.ts`
fails on `text-primary` anywhere, and was proved to. **Nor is anything faded to say it is not in effect**: an `opacity`
on a card takes its muted text below AA with it, which is what the browser sweep found on the server picker and the
command switches. A card that is not in effect has a dashed border and keeps its text; only a disabled control may be
faded, since WCAG exempts an inactive one.

Two things about the blocks are load-bearing:

- **The selector is `[data-accent="…"]`, not `:root[data-accent="…"]`.** A swatch carries its own attribute and
  paints itself in that accent while the page wears another — the same trick `ThemePreview` plays with
  `color-scheme`. Verified in a real browser: an amber swatch reads `rgb(180, 83, 9)` on a teal page.
- **Plum restates the base palette instead of relying on it.** Choosing plum leaves the page unmarked, but the
  swatch still needs a block or it inherits whatever the page is wearing — which shipped once as a swatch drawn in
  amber, caught by a screenshot rather than by any test. The two copies are pinned equal.

**A reader's own colour is fitted, never trusted.** Appearance takes any colour, picked or typed as a hex code, RGB or
HSL (`parseColour` in `lib/colour.ts`), and `customAccent` in `lib/customAccent.ts` keeps its hue and saturation and
moves its lightness only as far as each token's luminance band needs — the bands that hold every preset to the same
thresholds, the wash included. The shades go onto the root as
`--custom-*` properties, which `[data-accent="custom"]` reads with plum as the fallback, and the colour is stored apart
from the accent (`testify:accent-colour`), so choosing a swatch does not forget it. Three things are load-bearing:

- **The thresholds are proved over the colour space, not over one colour.** `contrast.test.ts` puts a sweep of hues,
  saturations and lightnesses through `customAccent` and measures every result against the real grounds in
  `index.css`; widening a band goes red.
- **Only six hex digits ever reach a style property or storage, whatever the way in.** The field keeps only the
  characters a colour is written with (`sanitiseColourText`), `parseColour` refuses anything outside that allowlist
  before reading it, and the picker, `setColour`, `applyCustomColour` and the read back from storage each pass the
  value through `readHex`, so the only string written is the one `toHex` makes from three integers. What was typed is
  only ever an input's value, never markup. `colour.test.ts`, `useAccent.test.ts` and the page's test feed it script,
  markup and CSS, and loosening the allowlist or the check in `setColour` goes red.
- **It is applied before the app mounts**, with the other preferences, so a reader who made one lands in it.

That shape is forced by the CSP, and is better for it. `script-src` has no `'unsafe-inline'`, so the usual
no-flash bootstrap script cannot run at all; with the system preference answered in CSS there is nothing to
flash, before any JavaScript loads.

**`light-dark()` must reach the browser uncompiled, and `build.cssTarget` is what guarantees it.** Below
Chrome 123 / Safari 17.5 / Firefox 120 — the releases that shipped the function — Lightning CSS rewrites it
into a pair of variables flipped by `color-scheme`. A custom property is substituted **where it is declared**,
so every token then resolves against `:root` and two things break, both only in a build and never in
development:

- **A nested `color-scheme` stops doing anything.** The theme samples on the appearance page each rendered in
  the page's own theme, so the Light sample was black on a dark page. An element cannot opt into the other half
  of a token that was already resolved above it.
- **`pickScheme` can no longer read a token**, because `getComputedStyle` hands back
  `var(--lightningcss-light,…)var(--lightningcss-dark,…)` rather than `light-dark(…)`. `themeColour()` then
  falls through to its hard-coded fallback, and the console greeting is drawn in colours the page is not wearing.

`npm run verify:bundle` fails the build if the polyfill returns **or** if `light-dark()` vanishes altogether,
and `build:dashboard` runs it. Proved both ways: removing `cssTarget` exits 1, restoring it exits 0.

**A sample of one theme inside another is `data-scheme`, never an inline `style`.** `[data-scheme="light"]` and
`[data-scheme="dark"]` are declared in `index.css` so the cascade knows about them; jsdom cannot tell an
inline `color-scheme` apart from the attribute, so a unit test pins the attribute and a browser check confirms
the sample actually renders in the other theme.

**Both palettes are measured.** `contrast.test.ts` reads each half out of the token and checks it against WCAG,
so a light value nobody looked at fails the build rather than shipping. An unverified light theme is worse than
none. Two things it caught that are worth keeping in mind:

- **A pair can pass for the wrong reason.** The destructive button renders `text-white` literally, so checking
  it against `foreground` only worked while `foreground` happened to be white. Check the colour the component
  actually draws.
- **Elevation is a colour and a line, never a shadow.** A card is the surface colour and a 1px border in both
  themes. A shadow reads as a smudge on the dark ground and a highlight is invisible on the light one, and either
  one is what made every card look lifted off the page.

**`getComputedStyle` never resolves a custom property**, so anything reading a token in JavaScript receives
`light-dark(…)` as source text. `lib/tokens.ts` splits it by the resolved `color-scheme`, for the console greeting,
which styles text with values rather than classes.
