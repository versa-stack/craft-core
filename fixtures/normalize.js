/**
 * Brings rendered HTML into the form of the `.html` fixtures: attributes
 * sorted, framework markers (`data-v-*`, `data-hk`, comments) and empty
 * `class` dropped, `style` unspaced, trailing text whitespace trimmed.
 * Needs a DOM (`document`), e.g. happy-dom or jsdom.
 */
export const normalize = (html) => {
  const container = globalThis.document.createElement("div");
  container.innerHTML = html;
  const walk = (el) => {
    const tag = el.tagName.toLowerCase();
    const attrs = [...el.attributes]
      .filter(
        (a) =>
          !a.name.startsWith("data-v-") &&
          a.name !== "data-hk" &&
          !(a.name === "class" && !a.value),
      )
      .map((a) => [
        a.name,
        a.name === "style" ? a.value.replace(/\s+/g, "").replace(/;?$/, ";") : a.value,
      ])
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => ` ${k}="${v}"`)
      .join("");
    const kids = [...el.childNodes]
      .map((n) => {
        if (n.nodeType === 3) return (n.textContent || "").replace(/\s+$/, "");
        return n.nodeType === 1 ? walk(n) : "";
      })
      .join("");
    return `<${tag}${attrs}>${kids}</${tag}>`;
  };
  return [...container.children].map(walk).join("");
};
