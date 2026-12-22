# taskpass

A Claude Code plugin. Read [ARCHITECTURE.md](ARCHITECTURE.md) before changing code and [CONTRIBUTING.md](CONTRIBUTING.md) for the
tests and the order of a bug fix.

- Everything in this repository is in English. The one exception is `src/legacy.mjs`, which holds words of an older format.
- `hooks/register.tsx` only wires events. Logic goes in `src/`, and each file there imports only from the layers before it.
- A new path that acts gets its row in [AUTHORITY.md](AUTHORITY.md) first. Model text alone never triggers an action.
- Check and bound every value from outside. Build no shell string from text. Follow no link into or out of `.task`.
- While working, run only the tests of the part you touched: `node tools/test-parallel.mjs <name part>`. Run all of them, and
  `claude plugin validate .`, before a commit.
- Do not claim in the docs what was not measured.
- No personal data, private project names or absolute home paths in code, tests, docs or commit messages.
