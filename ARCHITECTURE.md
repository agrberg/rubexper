# Architecture

rubexper turns a Ruby regex into an SVG railroad diagram. It has no server and no runtime dependency. A Ruby spec checks the parser against the `regexp_parser` gem.

```
input (source + flags)
  → parser/parser.ts   recursive descent, throws RegexSyntaxError
  → AST (parser/ast.ts)
  → render/layout.ts   AST → Box tree, left to right (width, height, rail position, SVG fragment)
  → render/layout-vertical.ts   the same AST → VBox tree, top to bottom
  → render/svg.ts      wraps the Box in <svg>, adds start and end circles and CSS
  → main.ts            inserts the SVG in the page
```

## Parser

`parser/parser.ts` has no separate lexer. The `Parser` class reads the source string with a position index and builds the AST in one pass. `parse(source, flags)` is the only export.

- The `x` flag changes parsing. Whitespace and `#` comments are skipped. The inline switches `(?x)` and `(?x:…)` change the mode for part of the pattern.
- Validation that Ruby does at compile time happens in the parser: range order, reference targets (`validateRefs`), and fixed width in lookbehind (`checkLookbehind`).
- `parser/properties.ts` lists every `\p{…}` name that Ruby accepts. It is generated. Do not edit it by hand. See "Generated files" below.
- Every error is a `RegexSyntaxError` with a `position`. The page shows the message and the position.
- `spanOf(node)` returns the `[start, end)` range of a node in the source, in UTF-16 units. `quantifierSpanOf(node)` returns the range of only the quantifier characters of a `q` node. The ranges live in a `WeakMap` and not in the AST, so the conformance JSON does not change. A node that `parse` did not build has no range.

## AST

`parser/ast.ts` defines `Node` as a union with a short tag `k`. Fields are short on purpose, because the Ruby spec compares this JSON with the normalized `regexp_parser` tree.

| `k`                                                                      | Meaning                                                                             |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `seq`, `alt`                                                             | sequence and alternation                                                            |
| `lit`, `esc`, `cls`, `anchor`, `posix`, `prop`, `ref`, `call`, `comment` | leaf nodes, source text in `s`                                                      |
| `q`                                                                      | quantifier with `min`, `max`, `mode` (`greedy`, `lazy`, `possessive`) and one child |
| `group`                                                                  | all group and assertion kinds, subtype in `t`                                       |
| `set`                                                                    | character class, with `neg` and subtype in `t`                                      |
| `cond`                                                                   | conditional                                                                         |

The shape must match `spec/support/normalize.rb`. If you change one, change the other.

## Renderer

`render/layout.ts` builds a `Box` for each node: width, height, `mid` (the y position of the rail that enters and leaves the box), and an SVG string in local coordinates. Parents place child boxes with `<g transform>`. This keeps the code free of DOM calls, so tests and the Node CLI can run it.

- `Layout.seq` merges adjacent literals (`mergeLiterals`) and stacks boxes left to right.
- `alternation`, `quantified`, `group`, `conditional`, and `set` handle one node kind each.
- `render/layout-vertical.ts` draws the same nodes top to bottom: sequences run down, alternation branches sit side by side, a bypass runs down the left, and a loop runs down the right. A `VBox` has `cx` (the x position of the rail) in place of `mid`. The two layouts share the constants and the leaf drawing from `layout.ts`. A test checks that both layouts draw the same labels for every pattern in the conformance corpus.
- Each drawn box sits in a `<g data-src="start-end">` (`sourceGroup` in `layout.ts`) that holds the range of the pattern that it draws. A merged run of literals gets the union of its ranges. A repeat box wraps its atom but holds only the range of its quantifier characters, and it has the attribute `data-repeat`. The group also holds a `<title>` with the line from `explain`, which gives a tooltip. The root `<svg>` has `role="img"` and an `aria-label` from `diagramLabel`, so a screen reader reads one name for the diagram and not every label and title. The explanation panel carries the detail for a screen reader, and `#caret-box`, a `role="status"` region, announces the explanation of the box under the caret. Sequences, comments, and conditions draw no box and get no `data-src`. A group that captures also has `data-capture` with the number that Ruby gives it (`captureNumbers`).
- `render/labels.ts` holds all user-visible text, such as "word character" or "start of line".
- `render/explain.ts` returns one plain-English line for a node, built from the wording in `labels.ts`. A node with no wording gets its own source text. A line for `\d`, `\w`, or `\s` mentions Unicode only when the pattern turns on `(?u)` somewhere (`usesUnicodeOption`).
- `render/svg.ts` holds the CSS and the outer `<svg>`. `renderSvg(root, flags, vertical, label)` picks the layout. The default is left to right. A caller passes `diagramLabel(source, flags)` as `label`. Without a label the root `<svg>` has no `role` and no name. Colors and node classes (`literal`, `escape`, `class`, `anchor`, `charset`) live there.

Layout constants (`CHAR_W`, `ROW_H`, and others) are fixed numbers. Text width is an estimate (`CHAR_W` per character), so there is no font measurement.

## Page and URL

`main.ts` builds the page with `innerHTML`, re-renders on every `input` event, draws top to bottom on screens up to 600 px wide (the toggle button flips it, and the choice lasts until reload), and writes the hash with `history.replaceState`. A `hashchange` event reads the hash back. `url.ts` converts between the hash and `{ source, flags }`. It always encodes a `/source/flags` literal, so a pattern that looks like `/a/` stays unambiguous.

`examples.ts` lists the example patterns under the diagram. `example-html.ts` renders each one as a `<details>` block with a "Show diagram" link to its own hash, so the `hashchange` listener loads it. `examples.test.ts` parses every example, so a broken example fails CI. The Ruby conformance corpus also holds each example.

The hash can also hold test strings: `#<literal>&t=<row>&t=<row>`. `decodeLink` reads the `&t=` parts only when the text before the first raw `&` is a valid `/…/flags` literal and at least one part follows, each with the key `t`, so a hand-typed pattern such as `#a&b`, `#/foo/i&bar`, or `#/foo/&` stays one pattern. `encodeURIComponent` escapes every `&` in a link that rubexper writes.

`docs.html` is a second Vite entry, built from `docs.ts`. It cannot be a route of the main page because the main page uses the whole hash for the pattern. `chrome.ts` returns the header and footer strings for both pages. `docs-content.ts` lists the documented constructs, and `docs-content.test.ts` parses each one, so a construct that the parser rejects fails CI.

`source-link.ts` links the diagram to the pattern input. A box under the pointer, or a box that a tap pinned, gets the class `hot`, and its range gets a `<mark>` in a transparent mirror behind the input. A tap keeps its box until the next tap, because a finger lifts at once. The box that holds the caret, or the character before the caret at the end of the input, gets the same treatment, and the diagram scrolls sideways to show it. A scroll that ends within 64 px of the start or the end goes on to that end when the box still shows there, so the start and end circles show. A line of the panel that the pointer is over or that a tap pinned scrolls the diagram to its box in the same way.

The test box is a third linked region. A group item in a row (`.groups li[data-group]`) lights the box with the same `data-capture`, and a lit capture box calls `lightGroup` on the test box, which gives class `hot` to that group's text and item in every row. A box that does not capture lights no group.

`explanation.ts` fills the `Explanation` panel under the diagram. The panel starts closed and holds no lines until the reader opens it. It reads the drawn diagram and writes one line for each `data-src` group, with the characters of the pattern and the title of the group, so the panel and the diagram list the same boxes. The panel lists an atom first, then the contents of the atom, then its quantifiers. The lines of the boxes inside a box sit in a nested `<ol role="list">` inside its line, so a screen reader announces the nesting. A line takes part in the same link as its box.

SVG download uses a Blob. PNG download draws the SVG on a canvas at 2x scale.

## Test box

The test box runs the regex with Ruby's own engine. The engine is the [ruby-onigmo-wasm](https://www.npmjs.com/package/ruby-onigmo-wasm) package, pinned to an exact version. The package ships the license notices that its binary needs. `vite.config.ts` serves that file as `third-party-notices.txt`, in dev and in the build, and the footer links to it.

- `main.ts` builds the closed `<details id="tests">` and loads `tests-box.ts` with `import()` on the first open, or at page load when the hash has `&t=` parts. A regex-only page load never fetches the box, the Worker, or the `.wasm`.
- `tests-box.ts` owns the rows: the textarea with a highlight layer behind it, the ✓ or ✗, and the group list. It sends rows one at a time.
- `segments.ts` has no DOM code. It splits a row's text into runs by owning group, for the highlight layer. Where groups nest, the higher group number owns the text. `segments.test.ts` covers it.
- `runner.ts` owns one module Worker and the 1 second limit. A search cannot stop part way, so on a timeout it ends the Worker, marks the row, and starts a new Worker for the next row.
- `engine.worker.ts` loads the engine, compiles once per pattern, and answers each row with `match.ts`.
- `match.ts` has no DOM or Worker code. It turns a compiled regex and a string into offsets and group values, and it refuses the `n` flag. `match.test.ts` runs it against the real engine in Node.

The box runs whenever the engine accepts the pattern, even when the parser refuses it. The "never draw a wrong diagram" rule applies to the diagram only.

## Conformance spec

`spec/conformance_spec.rb` is the proof that the TypeScript parser matches Ruby.

1. It reads `spec/corpus.txt` (valid patterns), `spec/corpus_x.txt` (valid patterns parsed with the `x` flag), and `spec/invalid.txt` (patterns that `Regexp.new` rejects).
2. It sends all patterns in one JSON batch to `bin/rubexper-ast.ts` on stdin. The CLI prints one `{ ok, ast | error }` result per entry.
3. For valid patterns, it compares the CLI AST with `Normalize.parse`, which converts the `regexp_parser` tree to the same shape.
4. For invalid patterns, it checks that Ruby raises `RegexpError` and the CLI returns `ok: false`.

Node runs the `.ts` CLI directly, so Node 24 must be on the path when you run `rspec`.

## Generated files

`bin/gen-properties.rb` writes `src/parser/properties.ts`. It tests every candidate name with `Regexp.new("\\p{name}")` on the local Ruby, so the output depends on the Ruby version. The file header records the version. Run the script again after a Ruby upgrade.

## Build and deploy

Vite builds to `dist/` with the base path `/rubexper/`. `deploy.yml` runs the tests, builds, and publishes `dist/` to GitHub Pages on each push to `main`. Changes that touch only `*.md`, `.gitignore`, or `.github/**` skip the deploy.
