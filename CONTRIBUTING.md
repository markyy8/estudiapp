# Contributing to Estudiapp

Thanks for helping. Estudiapp aims to be the study app every student reaches for, and that only works if
students and developers build it together.

## Ways to help

- **Report a bug or ask for a feature:** open an issue. For bugs, say what you did, what you expected and
  what happened, plus your device and browser. Screenshots help a lot.
- **Translate:** the app is Spanish and English (`platform/i18n.js`). New languages are welcome.
- **Code:** pick an open issue (look for `good first issue`) or open one first for anything big, so we can
  agree on the approach before you spend time on it.

## Making a change

1. Fork the repo and create a branch from `main`.
2. Build and run it locally:
   ```
   python3 scripts/build.py
   cd dist/web && python3 -m http.server
   ```
3. Read [`AGENTS.md`](AGENTS.md) for the ground rules. The short version:
   - Plain JavaScript, no framework, no bundler, no npm in the app.
   - Every UI text is written in Spanish and gets its English translation in the same change
     (`node scripts/check_i18n.js` must pass).
   - Never break saved progress: add new fields with defaults, never rename storage keys.
4. Run the checks:
   ```
   node scripts/check_i18n.js
   node --test --test-concurrency=1 tests/*.test.js
   ```
5. Add a line to [`docs/PROGRESS.md`](docs/PROGRESS.md) saying what changed.
6. Open a pull request with a clear description and screenshots for anything visual.

Keep pull requests small and focused: one fix or feature per PR is much easier to review.

## Course material

Never commit course material (slides, notes, exams, question banks) that you don't have the rights to
share. Subjects are created by each user inside the app.

## Security

Found a security problem? Don't open a public issue. Email hola@estudiapp.dev instead.

## License

By contributing you agree that your contribution is licensed under the GNU AGPL v3 or later, the same as
the rest of the project (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)).
