# Contributing

Found a mistake, or missing something? [Open an issue](https://github.com/benjaminkott/interactive-assembly-guide/issues/new/choose).
A guide that shows the problem helps most: `guide.json` and its model files, as a zip file.

## Change the code

You need Node 22.18 or newer, and Chrome for the tests that draw.

```sh
npm install
npm run example     # an example, on http://localhost:4173
npm run lint        # format and rules; npm run format corrects the format
npm test            # builds and runs all tests, takes some minutes
```

Please open an issue first if you want to change the format or add something big. Then nobody works for nothing.

1. Make a branch, with one commit for each thing. The message says what changed and why.
2. Add a test for what you changed.
3. If users notice the change, add a line under `## Unreleased` at the top of [CHANGELOG.md](CHANGELOG.md).
4. Open a pull request. GitHub runs the same checks.

[Working on the package](docs/development.md) explains how the code, the site and the tests are built. The rules are in
[AGENTS.md](https://github.com/benjaminkott/interactive-assembly-guide/blob/main/AGENTS.md); they are the same for people and for AI agents.

## Code of others

- Only packages under MIT, ISC, BSD-3-Clause, Apache-2.0 or MPL-2.0 go into the package. The build stops at any other licence.
- Copy no code from GPL or AGPL projects, and do not rewrite it line by line. This includes slicers such as Bambu Studio.
- Models, pictures and fonts need a licence that allows everybody to use and change them. Say where they come from.

What you contribute is under the [Apache licence 2.0](LICENSE), like the rest of the project. There is no contract to sign.
