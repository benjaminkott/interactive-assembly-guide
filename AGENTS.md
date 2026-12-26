# Interactive Assembly Guide

A file format for 3D assembly guides, the web component that plays them, and the command that checks, prints, films and
converts them. These are the rules for working in this repository, for people and for AI agents. To write a guide you need
only [AUTHORING.md](AUTHORING.md).

It is for anything made of parts that has 3D models: furniture, kits, machines, 3D prints. What serves 3D printing alone, such
as the converter to Bambu Studio, is an optional extra: texts say so, and nothing else depends on it.

## Where things are

| | |
|---|---|
| `src/` | the format, the player, the command and the converters; `src/editor/` is the visual editor |
| `src/format.ts` | the format itself. The schema in `schema/` is made from it, [FORMAT.md](FORMAT.md) explains it |
| `src/words.ts` | every word that the player shows, in each language |
| `examples/`, `site/demos/` | guides that the tests and the site use |
| `site/`, `scripts/site.mjs` | the website and its build |
| `docs/`, `AUTHORING.md`, `FORMAT.md` | the documentation; the site makes its pages from these files |
| `dist/`, `site/dist/` | built files, never edited by hand |

[docs/development.md](docs/development.md) explains each of them.

## Before you hand work back

```sh
npm run lint                            # format and rules; npm run format rewrites the files
npm run build
node --test test/<what you changed>.test.mjs > <a file> 2>&1    # then print only the failures and the last lines
```

Run the one or few test files that cover your change, once, when the change is complete. Texts and styles alone need none. After
a fix repeat only what failed.

Do not run the full suite on your own machine: many tests draw in Chrome and keep several processor cores busy. It runs on GitHub
when a branch is pushed, and has to be green before the branch lands on `main` and before a release.

Do not make a test looser so that it passes. Say what you did not check.

## Rules

- **English only**: code, comments, commit messages, docs, examples. Only the player's words are translated.
- **Docs are for people**: short sentences, an example first, no knowledge of the code expected.
- **A valid guide stays valid.** Within version 1 of the format new keys are optional, and old guides play as before.
- **Private things stay out.** The repository is public: no names of other projects, no paths of your computer, no addresses.
- **No accounts, uploads or analytics.** The sheet and the film are made in the reader's browser.
- **Licences**: only MIT, ISC, BSD-3-Clause, Apache-2.0 and MPL-2.0 go into the package. Copy no code from GPL or AGPL
  projects. Bambu Studio is AGPL: use its file format, none of its code. Ask before you add a dependency.
- **The version** is in `package.json`. `npm version` writes it into the texts, and the site reads it.
- What users notice gets a line under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md).

## Git

- `main` has to work at any time. Work on a branch.
- **The history is one straight line.** No merge commits. Rebase a branch on `main`, then `git merge --ff-only`. Tidy up a
  branch before it lands: one commit for each thing, no "fix the fix", no work in progress.

### Commit messages

`fix: equal parts have the same colour in their small pictures`

- Before writing a commit message, check `git log -20 --format=%s` for the wording and prefixes used here. Follow the
  same rules for the final squash commit on `main`.
- Write the subject in English as `prefix: short description`. Use a lowercase prefix, one space after the colon and
  no full stop at the end. Describe what changed in plain words. Start with a lowercase word unless it is a proper name.
- Use `feat:` for new behaviour, `fix:` for a correction, `perf:` for speed or memory, `docs:` for documentation,
  `test:` for tests and `ci:` for automation. Use `site:` or `player:` for changes specific to those areas.
- Explain why the change was needed. If the subject does not make that clear, leave a blank line and add a short
  paragraph. Name no tool that made the change.
- For a release, use exactly `release: <version>` with the version from `package.json`, for example
  `release: 0.1.0-alpha.8`. Leave the leading `v` for the Git tag.
