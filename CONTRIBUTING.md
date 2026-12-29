# Contributing to ChessLab

Bug reports and ideas are welcome as issues.

ChessLab is published under the [AGPL, version 3 or later](LICENSE), and so are the contributions in it. By contributing you also accept the [Contributor License Agreement](CLA.md). You keep the rights to your work, and the repository owner gets the right to use it and to license it under other terms too. What is accepted always stays available under an open-source license. The pull request form has a box to check for this.

For a bigger change, open an issue first, so that you do not put time into something that does not fit.

- Contribute only what you wrote yourself. If something comes from elsewhere, say where and under which license.
- Every file needs its author and license on record in `REUSE.toml`. `reuse lint` checks this, and the Tests workflow runs it.
- Run `npm run typecheck` and `npm test` before you open a pull request.

Until version 1, a release with new features raises the middle number (0.9.0, 0.10.0, 0.11.0), and a release that only fixes things raises the last one (0.10.1).
