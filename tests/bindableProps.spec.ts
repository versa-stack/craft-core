import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bindableProps } from "../src/bindableProps";

type Row = { framework: string; element: string; props: Record<string, unknown> };

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "refused-props.json");
const rows: Row[] = JSON.parse(readFileSync(file, "utf-8"));

describe("stored props are bound by one rule in every framework", () => {
  it.each(rows)("binds nothing from table row %#", (row) => {
    expect(bindableProps(row.props, undefined, row.element)).toEqual({});
  });

  it.each(["href", "xlink:href", "xlinkHref", "formAction", "srcSet", "imageSrcSet", "ping"])(
    "keeps a web address in %s",
    (name) => {
      const props = { [name]: "https://example.com/a" };
      expect(bindableProps(props, undefined, "a")).toEqual(props);
    },
  );

  it("keeps ordinary props", () => {
    const listener = () => undefined;
    const props = {
      id: "a",
      class: "a b",
      style: { color: "red", "--gap": "1px" },
      "data-x": "1",
      "aria-label": "a",
      "xml:lang": "de",
      onClick: listener,
      "onUpdate:modelValue": listener,
    };
    expect(bindableProps(props, undefined, "div")).toEqual(props);
    expect(bindableProps({ srcset: "data:image/png;base64,AA 1x" }, undefined, "img")).toHaveProperty("srcset");
    expect(bindableProps({ host: "a" }, undefined, "div")).toHaveProperty("host");
  });

  it.each([
    ["title", ["a"]],
    ["title", { toString: "x" }],
    ["style", { color: ["a"] }],
    ["style", { length: "1" }],
    ["style", { "0": "a" }],
    ["style", [{ color: "red" }]],
    ["class", ['a"']],
    ["class", [["a"]]],
    ["class", { a: {} }],
    ["classList", { a: true }],
    ["content", () => undefined],
    ["", "a"],
    ["a\u0000", "a"],
    ["setAttribute", "a"],
    ["addEventListener", "a"],
    ["hasOwnProperty", "a"],
  ])("binds no other value or name (%#)", (name, value) => {
    expect(bindableProps({ [name]: value }, undefined, "div")).toEqual({});
  });

  it("binds flat style and class values", () => {
    const props = { style: { color: "red", fontSize: 2 }, class: ["a", "b"], title: null };
    expect(bindableProps(props, undefined, "div")).toEqual(props);
    expect(bindableProps({ class: { "a:b": true } }, undefined, "div")).toHaveProperty("class");
  });

  it("checks declared values for renderer objects and depth", () => {
    const declares = () => true;
    const deep = Array.from({ length: 20_000 }).reduce<unknown>((child) => [child], "a");
    expect(bindableProps({ a: [{ __v_isVNode: true }], b: deep }, declares)).toEqual({});
    const data = { rows: [{ t: "08:00" }] };
    expect(bindableProps(data, declares)).toEqual(data);
    expect(bindableProps(data, declares, "", ["t"])).toEqual({});
  });

  it("binds no name a framework reads, declared or not", () => {
    const declares = () => true;
    expect(bindableProps({ key: "x", ref: "x", ref_key: "x", data: "a:b" }, declares)).toEqual({ data: "a:b" });
  });
});
