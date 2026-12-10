# rubexper

Railroad diagrams for Ruby (Onigmo) regular expressions. Live site: <https://agrberg.github.io/rubexper/>.

[regexper](https://regexper.com/) parses only JavaScript syntax. rubexper parses Ruby syntax, so possessive quantifiers, atomic groups, `\h`, `\K`, `\R`, `\G`, conditionals, and `\g<name>` calls draw correctly. Unsupported or invalid patterns show an error message and no diagram. The site never draws a wrong diagram.

The page runs in the browser. The pattern stays in the URL hash, so the host never receives it.

## Share a pattern

The URL hash holds the pattern as a Ruby literal: `#<encodeURIComponent("/source/flags")>`. Flags are any of `m`, `i`, `x`, `n`, `u`. If the hash is not a `/…/flags` literal, the whole hash is the pattern with no flags.

Click **Copy link** to copy the page URL `https://…#…`. Put `# ` in front of it to paste it as a comment above a regex in Ruby code.

Example: <https://agrberg.github.io/rubexper/#%2F(%3F%3Ea%2B%2B)%5Ch%7B2%7D%2Fx>

## Test strings

Open **Test strings** under the diagram to run the regex against strings. Each row is one Ruby string, as in `str.match(regex)`. A row shows ✓ or ✗, the first match highlighted, and the capture groups (`nil` for a group that did not take part). The engine is Ruby's own Onigmo, compiled to WebAssembly, so the results follow Ruby 4.0.10. The engine loads only when the box opens. A row that takes more than 1 second stops. The box does not support the `n` flag.

A link can carry the strings. Each non-empty row adds `&t=<encodeURIComponent(row)>` after the regex, in row order. The parts stay after the `#`, so the host never receives them. **Copy link** copies the regex only. **Copy w/ N tests** copies the regex and the strings. The address bar holds the strings as you type, so a copy from the address bar carries them too.

Example: <https://agrberg.github.io/rubexper/#%2F%5E%5Cd%7B4%7D-%5Cd%7B2%7D-%5Cd%7B2%7D%24%2F&t=2024-1-5&t=2024-13-01>

## Develop

Requirements: Node 24 (see `.tool-versions`). Ruby and Bundler are only necessary for the conformance spec.

```bash
npm ci
npm run dev           # dev server
npm test              # vitest
npm run lint          # oxlint
npm run format:check  # prettier
npm run build         # type-check and production build into dist/
bundle install && bundle exec rspec   # conformance spec against regexp_parser
```

CI runs `format:check`, `lint`, `test`, and `build`, plus `npm run e2e` and `bundle exec rspec` in their own jobs. Every push to `main` deploys to GitHub Pages after the tests pass.

## License

MIT. See [LICENSE](LICENSE).

## More

- [ARCHITECTURE.md](ARCHITECTURE.md): how the parser, renderer, and conformance spec fit together.
- [CLAUDE.md](CLAUDE.md): guidance for Claude Code.
