# The support assistant answers with articles, never with generated text

`/ask` and the Help page's **Ask a question** card are one desk, `SupportDesk` in `src/lib/support/`. It exists to
answer questions about the dashboard, adding the bot, setting it up and its commands, and nothing else. The design
is what makes it safe, so four things about it are load-bearing:

- **Every answer is a written article or nothing.** The reply is one of the Markdown files in `assets/support/`, or
  a page generated from a command's own metadata, looked up by id. No model writes a word the reader sees, so a
  prompt injection has nothing to steer: the worst any question can do is choose the wrong article. Do not add a
  mode that lets a model compose or summarise — that is the one change that turns this into an injection target.
- **The model only picks an id, and the server checks it.** With `SUPPORT_AI_API_KEY` set, Claude receives the
  question fenced in `<question>` tags and the list of article ids and titles — nothing else, and nothing secret —
  and returns `{ article }` under a JSON schema whose `enum` is exactly those ids plus `none`. `readPick` refuses
  anything else, and any failure, refusal or unknown id falls back to search. The default model gets Anthropic's
  server-side fallbacks; another one gets a plain request. At most `MODEL_CALLS_PER_HOUR` (120) questions reach
  it, identical questions are answered from a ten-minute cache, and each call is recorded against the Anthropic
  API on the status page. Without a key it answers by BM25 search alone and contacts nobody, which keeps "Testify
  never phones home" true by default.
- **Nothing secret can leave, checked three times.** `findLeak` refuses a text holding any configured secret
  value, the password inside `MONGODB_URI`, a token or key shape, an email, a Discord id, an IP address, an
  environment variable name, `.env` or an absolute path. It runs on every article and command page at load,
  on every answer on the way out, and over the real corpus in `supportGuard.test.ts` — so an article that mentions
  a variable name fails the suite before it can reach anybody. Owner commands never become pages, and the
  question itself is never logged or stored; the privacy notice says so, and `LegalPage.test.tsx` pins it.
- **Search refuses what it cannot place.** Coverage — the share of the question's weight any article matched —
  is what turns away "what is the capital of France". The thresholds in `CONFIDENT` were tuned against the
  paraphrase, typo and off-topic sets in `supportEval.test.ts`. On 30 phrasings written after that tuning and
  never tuned against, search alone found 22; the misses need understanding rather than vocabulary, which is what
  the model is for. Report that kind of number honestly rather than the tuned set's.

**The search lives in `@testify/shared`**, so the dashboard's typeahead runs the same `SupportSearch` in the
browser and a suggestion appears on every keystroke without a request. `GET /api/support` hands it the catalogue —
titles, topics, keywords and example questions, never the bodies. Four things in it are easy to break:

- **A corrected typo earns half credit towards coverage.** Correction makes "levling" find levelling, but it also
  nudges off-topic words towards article vocabulary; full credit let "tell me the mongodb password" pass as a
  question about signing in.
- **`partial` completes only the last word**, for typing. An answer never completes, or "tick" would answer
  about tickets when somebody meant something else.
- **`PHRASES` and `KEEP_WHOLE` exist because stems collide.** "Counting" stemmed is "count", which put the
  counting game under member count channels; "how does X work" marks an explainer, rather than dropping the word.
  A fix here belongs to a class of question, never to one test case.
- **Pairs of words score, but do not count towards coverage**, so a phrase in an article's order ranks it higher
  without making an off-topic question look on-topic.

**`/ask` autocompletes.** Its first choice is always what was typed, because Enter picks the first row; the rest
are articles, whose value is `article:<id>` and which open without a search. A choice's value is capped at 100
characters by Discord, so the option is too.

**The articles are checked against the bot they describe.** `supportAccuracy.test.ts` loads the real command
registry and fails on an article naming a command, subcommand or `{prefix}` alias that does not exist, a
dashboard path `routes.tsx` does not declare, a `commands:` or `related:` link to nothing, or an answer longer
than Discord's 4,000 characters. Each check was proved to go red.

**Numbers come from the code.** `{fact:levelling.xpCooldown}` and the rest are filled from `supportFacts.util.ts`,
which reads the constants and limits themselves, so an article cannot state a cooldown or a cap the bot no longer
has. An unknown fact refuses the article at start-up.

**Command pages are generated**, from the same metadata Discord is given: usage with `<required>` and
`[optional]`, every option's description and choices, aliases, the permissions each side needs, where it works and
its cooldown. A command's page links to the guides that list it under `commands:`, and back.

**Adding an article** is one file in `assets/support/`: frontmatter with an `id` matching the file name, a
`title`, a `topic` from `SUPPORT_TOPICS`, comma-separated `keywords`, `questions` separated by `|` (weighted like
the title, so write them the way people ask), and optionally `commands`, `related` and `featured: true`. The body
is Markdown read line by line — `###` headings, `-` and `1.` lists, `>` tips, `**bold**`, `` `code` `` and links —
and needs no blank line before a heading or a list, because Discord needs none either. A link is followed only if
it is a dashboard path or `https` to a host in `SUPPORT_LINK_HOSTS`. `{bot}`, `{prefix}`, `{repository}` and
`{fact:…}` are filled per reader. Add a paraphrase to the eval, then run the suite.
