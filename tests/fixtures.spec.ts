import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalize } from "../fixtures/normalize.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const read = (file: string) => readFileSync(join(dir, file), "utf-8");
const names: string[] = JSON.parse(read("index.json"));

describe("parity fixtures", () => {
  it("lists every tree and its HTML", () => {
    const files = readdirSync(dir).filter((f) => /\.(json|html)$/.test(f) && f !== "index.json");
    expect(files.sort()).toEqual(names.flatMap((n) => [`${n}.html`, `${n}.json`]).sort());
  });

  it.each(names)("%s holds a page tree", (name) => {
    const { nodes } = JSON.parse(read(`${name}.json`));
    expect(nodes.length).toBeGreaterThan(0);
  });

  it.each(names)("%s holds normalised HTML", (name) => {
    const html = read(`${name}.html`).trimEnd();
    expect(html).not.toBe("");
    expect(normalize(html)).toBe(html);
  });
});

describe("normalize", () => {
  it("keeps the space before an inline element", () => {
    const html = "<p>Hello <!----><strong>world </strong></p>";
    expect(normalize(html)).toBe("<p>Hello <strong>world</strong></p>");
  });

  it("keeps escaped text and attributes apart from markup", () => {
    const escaped = '<p title="&quot;&amp;">&lt;b&gt;x&lt;/b&gt;</p>';
    expect(normalize(escaped)).toBe(escaped);
    expect(normalize("<p><b>x</b></p>")).toBe("<p><b>x</b></p>");
  });
});
