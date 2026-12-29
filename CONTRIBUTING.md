# Contributing

Bug reports, platform reports and small fixes are welcome. For a new feature, please open an issue first: taskpass is kept
small on purpose. Everyone here follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

You need Claude Code 2.1.353 or newer on your PATH (older test kits lack `isVersioned`, so the lease tests fail there), Node.js
and git. There is nothing to install or build.

```sh
git clone https://github.com/AlimKose/taskpass
claude --plugin-dir ./taskpass
```

## Tests

```sh
node tools/test-parallel.mjs            # all plugin tests; add a name part to run some: ... title lease
node --test "tests/*.node.mjs"          # the parts that run in plain Node.js, and the test of the runner, which needs claude
node --test "board/*.test.mjs"          # the board, on Windows
node scripts/handoff.test.mjs scripts/handoff-inject.mjs scripts/handoff-write.mjs <new temp folder>
node scripts/handoff-check.test.mjs scripts/handoff-check.mjs <new temp folder>
claude plugin validate .
```

The two script tests **delete the folder you name** before they start, so give them a new one.

[CI](.github/workflows/ci.yml) runs all of these on Windows and Linux for each pull request, the board's on Windows alone, plus a secret scan.

## Rules for a change

- Keep it to one thing. Behaviour changes come with a test.
- Every value from outside (a hook, a file, the store, an argument) gets a type check and a minimum and maximum.
- A path that acts (binds, renames, sends a prompt, opens a tab, clears, saves a block) gets its row in
  [AUTHORITY.md](AUTHORITY.md) first. Model text alone never triggers an action.
- Comments say why, not what. A number in a comment was measured.
- Claims in the docs are measured too. Say what was not tested.

[ARCHITECTURE.md](ARCHITECTURE.md) explains the layout and what `claude plugin validate` asks of the code.

## Fixing a bug: the failing test comes first

1. **Issue.** It says what was seen, not what is guessed. Write the cause only if it was measured.
2. **Failing test, in a commit of its own.** It replays the bug and fails on today's code:
   `test: incident #<issue>, <symptom>`. A test that passes before the fix does not reproduce the bug.
3. **Fix.** It makes that test pass without editing it. Add a [git trailer](https://git-scm.com/docs/git-interpret-trailers) with
   the issue number, and the pass and fail counts in the body:

   ```text
   Incident: #<issue>
   ```

If a case cannot run on the test host, such as `patch-font.mjs` inside VS Code, describe the manual check and its result in the
commit body.

## License

Contributions are licensed under [Apache-2.0](LICENSE), as the project is.
