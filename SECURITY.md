# Security

## Reporting a problem

Please report security problems privately, not in a public issue. Use [this form on GitHub](https://github.com/leshawn-rice/chesslab/security/advisories/new). Only the maintainer sees the report.

Say which version you use, what happens, and how to repeat it. Please leave out personal data, such as your own backup.

ChessLab is maintained by one person, so an answer can take a few days. Only the newest version gets fixes.

## Checking a download

From 0.10.0 on, each release file has a signed record that says which commit it was built from. With the [GitHub CLI](https://cli.github.com) you can check a file you downloaded:

```
gh attestation verify ChessLab-Setup-0.10.0.exe --repo leshawn-rice/chesslab
```

The Windows installer is not signed, so Windows still shows a warning.
