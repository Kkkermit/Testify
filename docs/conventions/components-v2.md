# Components V2

`src/lib/discord/containers.util.ts` is the helper layer. Prefer V2 whenever a control belongs **beside** the thing it
acts on — a Buy button next to an item, a Use button next to an inventory row — instead of a row of buttons under
a list where the reader has to count to match them up.

```ts
import { button, row } from "@lib/discord/components.util";
import {
	container,
	containerMessage,
	type ContainerPart,
	divider,
	sectionWithButton,
	text,
} from "@lib/discord/containers.util";

const parts: ContainerPart[] = [text("## 🛒 Shop"), divider()];
parts.push(sectionWithButton("**🎣 Fishing Rod** — 2,500", button({ id, label: "Buy" })));

return containerMessage(container({ category: "economy", parts }));
```

Helpers: `text`, `divider({ large?, spacer? })`, `sectionWithButton`, `sectionWithThumbnail`, `gallery`,
`container({ category?, parts })`, `containerMessage`.
Also in `components.util.ts`: `button`, `row`, `select`, `option`, `channelSelect`, `roleSelect`, `confirmRow`,
`navRow`, `quickAmountRow`, `modalForm`.

**Pre-tick a select and it becomes the list, not just an add box.** `roleSelect({ defaultRoleIds })` and
`channelSelect({ defaultChannelIds })` render the current selection as already chosen, so removing something is
deselecting it — no second "remove" control to build, and no way for the menu and the list above it to disagree.
Pair it with `minValues: 0`, or emptying the list is impossible. The levelling panel's boost roles and ignore
lists both work this way.

**Two rules Discord enforces, both easy to get wrong:**

1. A V2 message **must** set `MessageFlags.IsComponentsV2`.
2. That flag makes `content` and `embeds` **illegal** on the same message.

`containerMessage()` handles both, so a caller cannot send a half-converted payload. The practical consequence:
**you cannot attach a loose action row next to a container.** A confirm step has to be rendered _inside_ the
container — see `sellConfirmScreen` in `shopScreen.util.ts`.

**A button can only turn a message into the same kind:** once a message is V2 it cannot be edited back into
embeds, so every screen a V2 panel leads to has to be V2 too. Deposit on `/balance` swapped in an embed chooser and Discord refused the whole update;
`balanceButtons.test.ts` now presses every button on that panel and fails on an update that is not V2. Where a step
is opened from a hub, it carries that in its custom ID and offers a way back — the shop's `from: "balance"` and the
money chooser's `-bal` action both lead to the balance panel's own `refresh`.

Gotchas found the hard way:

- **Type `parts` as `ContainerPart[]` explicitly.** TypeScript otherwise narrows the array from its initial
  literal and rejects sections and rows appended later.
- `container()` resolves `categoryColour`'s named colour to the number `setAccentColor` needs, so every panel's
  stripe says which part of the bot it is; a colour discord.js cannot read falls back to `theme.colours.default`
  rather than throwing. A colour is never worth failing a message over.
- **Component text is cut to Discord's caps in `components.util.ts`** — button labels, placeholders, option text,
  modal titles and labels (`CAPS`) — because discord.js throws on longer text and the whole message fails. A form's
  field is filled in with no more than its `maxLength`, and a menu never lets more be picked than it lists.
- Discord caps a V2 message at 40 components (a section with a button is three) and at 4,000 characters of text in
  all, and a row at five buttons or one menu. `row()`, `select()` and `containerMessage()` throw past the counts, so
  give a panel's test its fullest state, or its first full server finds out instead. Page long lists (the shop uses 5 entries per page), or, for a list
  capped at 25, pick from one select menu (the auto-responder and scheduled message panels).
- **A panel that shows typed text, or names a member or a role, goes out through `withoutPings`.** A container's
  text pings whoever it mentions, and a prefix run posts the panel where everybody can see it, so a reply reading
  `@everyone` would ping them all — and so would the music panel's requester, the levelling panel's reward roles, a
  role menu, an idea or a reminder.
- **A name, or text another server or service wrote, is shown through `escapeMarkdown`** from `@lib/format`, in a
  panel and in an embed alike: a server, a nickname, a track or a Minecraft server's message of the day named
  `[Verify](https://…)` would otherwise draw a link under the bot's name. It escapes every bracket, because discord.js's
  own link escape marked only the first of two links on a line. Words a member wrote to be read as Markdown, such as
  an idea or a reason, stay Markdown.
- **A message pings a role or everyone only when it says so.** `TestifyClient` sets `allowedMentions` to
  `{ parse: ["users"] }`, so a send that names no mentions of its own pings the people it names and nothing else; a
  giveaway's prize once pinged `@everyone` through its win message, which Manage Server alone could not otherwise do.
  A message that pings a role names it in its own `allowedMentions`: a ticket's staff role, mod mail's and a report's
  chosen role, a raid alert's and an announcement's. Each of those roles is one its chooser could ping themselves: a
  role members cannot mention needs Mention Everyone (`pingProblem` in `src/lib/roles/`), on Discord and the dashboard
  alike, and a role already chosen is kept whoever saves the other settings. A ticket's staff role is never @everyone.

Embeds are still correct for one-shot results — `/beg`, `/rob`, `/work` — where buttons would add noise. Do not
convert something just to convert it.
