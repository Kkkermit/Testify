---
name: testify-i18n
description: Add or change text in Testify's eight languages, the dashboard's strings and the command menus' translations, and find every missing, stale or broken translation with its English in one pass. Use when adding a key, a command or an option, when a locale test fails, or when translating.
---

# Translations in Testify

AGENTS.md §21 ("The bot speaks eight languages") and §24 ("Every string comes from i18next") are the rules.
English is the source in both places; the others are German, Spanish, French, Italian, Japanese, Dutch and Russian.

```bash
node .claude/skills/testify-i18n/scripts/check.mjs [--lang de] [--all]
```

It prints every problem the locale tests would fail on, with the English to translate from: missing and stale keys,
placeholders that differ, plural forms a language needs, command text past Discord's limits, and code spans changed.

## Where text lives

| Text                                  | File                                              | Then                                   |
| ------------------------------------- | ------------------------------------------------- | -------------------------------------- |
| Anything the dashboard shows          | `dashboard/src/i18n/locales/<lang>.json`          | keys are typed: a typo is a compile error |
| Slash-menu descriptions, menu names   | `assets/locales/commands/<lang>.json`             | `npm run i18n:commands` writes `en.json` first |
| Refusals every command shares         | `src/config/replies.ts`                           | all eight languages in the one object  |
| Permission names in those refusals    | `src/config/permissionNames.ts`                   |                                        |
| A command's own replies, help articles | English only, for now                            |                                        |

## Rules the tests hold

- **Dashboard**: never a template-literal key (`t(\`a.${x}\`)` hides it from every check); a module-level table
  holds `TranslationKey`s and translates at the call site. A plural is one message whose forms each language spells
  as it needs: Russian adds `_few` and `_many`, Spanish, French and Italian `_many`, Japanese only `_other`.
  `{{placeholders}}` keep their names; counts use `{{count, number}}`. A list joins with `common.listSeparator`,
  never `", "`. English is British, with curly apostrophes, in the second person (`voice.test.ts`).
- **Command menus**: names are never translated, only descriptions; at most 100 characters, 32 for a right-click
  action's name (`menu: …` keys); code spans such as `` `all` `` stay exactly as in English.
- **No English in a component**: `tests/core/untranslated.test.ts` fails on text a reader would meet that is not a
  key.

Write each translation as a native speaker would say it in the product, not word for word, and keep the same
register across a screen. The suite runs the same checks: `npx jest --config dashboard/jest.config.ts
dashboard/src/i18n` and `npx jest tests/core/commandLocales.test.ts`.
