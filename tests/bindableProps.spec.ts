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
      content: { type: "doc", content: [] },
    };
    expect(bindableProps(props, undefined, "div")).toEqual(props);
    expect(bindableProps({ srcset: "data:image/png;base64,AA 1x" }, undefined, "img")).toHaveProperty("srcset");
    expect(bindableProps({ host: "a" }, undefined, "div")).toHaveProperty("host");
  });

  it("binds no name a framework reads, declared or not", () => {
    const declares = () => true;
    expect(bindableProps({ key: "x", ref: "x", ref_key: "x", data: "a:b" }, declares)).toEqual({ data: "a:b" });
  });
});
