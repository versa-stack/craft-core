# Parity fixtures

Page trees with the HTML every renderer must produce for them. `<name>.json` is
the input, `<name>.html` the normalised output of the Vue renderer, and
`index.json` lists the names.

## Use them

The files ship with the package. Install it as a dev dependency, then:

```js
import { readFileSync } from "node:fs";

const fixtures = "@versa-stack/craft-core/fixtures"; // the only use of the name
const dir = new URL(".", import.meta.resolve(`${fixtures}/index.json`));
const { normalize } = await import(`${fixtures}/normalize.js`);
const read = (file) => readFileSync(new URL(file, dir), "utf-8");

for (const name of JSON.parse(read("index.json"))) {
  const html = await renderWithYourRenderer(JSON.parse(read(`${name}.json`)));
  expect(normalize(html)).toBe(read(`${name}.html`).trimEnd());
}
```

Whitespace counts only where a browser shows it. A space at the end of an inline
element is compared when text follows, so `<strong>Hello </strong>world` differs
from `<strong>Hello</strong>world`. Whitespace between block elements and at the
end of a block is ignored. Trailing whitespace in `white-space: pre-wrap` blocks
is ignored too, though a browser shows it.

`normalize` does not compare text outside any element at the top level, nor
spaces inside a `style` value. `normalize` needs a DOM (`document`). Under Vite, where `import.meta.resolve`
is unavailable, load the files with `import.meta.glob`.

## Input

| Key | Meaning |
|---|---|
| `nodes` | the page tree |
| `nodeDataMap` | datasources by node uuid |
| `richText` | site context; `tokens[kind][token]` stands for `resolveToken` |
| `renderer` | `"nodes"`: render without requiring a resolver entry per node, so unknown names become elements |

## Components to provide

Register these under the same names, with this markup:

| Name | Slots | Markup |
|---|---|---|
| `TwoColumns` | `header`, `default`, `aside` | `<section class="cols"><header>{title}{header}</header><div class="main">{default}</div><aside>{aside}</aside></section>` |
| `PlainText` | | element `componentName` (default `p`) holding `content` |
| `CraftComponentSimpleText` | | element `componentName` (default `div`) with class `pre-wrap`, holding `translations[locale]`, else `content` |
| `CraftComponentRichText` | | `<div>` around the rich text view (itself `<div class="v-craft-rich-text">`) |
| `CraftContainerExample` | `header`, `body` | `<div class="my-4 flex flex-col gap-6 shadow-md"><header class="border-b border-slate-200 pb-4 mb-4 font-semibold min-h-8">{header}</header><main class="min-h-16">{body}</main></div>` |
| `CraftListExample` | `default`, receives `item` and `index` | `<ul class="craft-list-example">` with one `<li>` per item |

`CraftListExample` renders three items titled `First item`, `Second item` and
`Third item`. `CraftCanvas` renders the element or component its
`props.componentName` names. `main`, `div`, `footer`, `ul` and `li` are plain
elements.

The shown locale is the node's `locale`, else the site's, falling back to
`fallbackLocale`.

## Refused props

Stored props are bound by one rule in every framework: `bindableProps`, applied
to elements and to components, including data-mapped values.

An element takes only named attributes, `data-*` and `aria-*`, and only named
elements are created (`bindableElement`): no `iframe`, `object`, `embed`,
animation or custom element.

An element, or a component that forwards its props, takes only text, numbers,
booleans and listener functions. `style` may also be a flat object, and `class`
a flat object or a list of text. Declare (`declares`) only the names a component
reads as data and never forwards; they may hold any data. A renderer passes the
object keys it reads as more than data as `refusedKeys`.

Never bound, declared or not: a value holding an object with a `__v_isVNode` or
`refusedKeys` key, or one nested more than 256 levels. A dropped value or name
gives no message.

`refused-props.json` lists `{ framework, element, props }` rows (`framework` is
`all`, `vue`, `react` or `solid`). A renderer renders every row, not only its
own, as a node on `element` and as a component that spreads its props onto
that element, on the server and in the browser. The result must hold:

- no element matching `[data-raw]`
- no attribute or property containing `javascript:` or `foreign.invalid`
- no attribute whose name starts with `on`
- no error from the framework about the bound props

Where `bindableElement` refuses a row's `element`, render it on `div`. Leave out
the `body` element where the framework renders into a container.

Ordinary web addresses stay allowed. Create elements only through
`bindableElement`.

## Regenerate

Edit or add a `.json` file, list it in `index.json`, then run against a
[v-craft](https://github.com/versa-stack/v-craft) checkout of `develop` that has
had `npm ci`:

```sh
scripts/generate-fixtures.sh ../v-craft
```

A changed `.html` file changes the contract for every renderer. The current files
come from v-craft commit `6d9f4ac`.
`unknown-component.html` is written by hand: a name outside the element list
leaves only the children.
