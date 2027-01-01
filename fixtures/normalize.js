/**
 * Brings rendered HTML into the form of the `.html` fixtures: attributes
 * sorted, framework markers (`data-v-*`, `data-hk`, comments) and empty
 * `class` dropped, `style` unspaced, text and attribute values escaped,
 * trailing whitespace trimmed from text that no element follows.
 * Lost, so not compared: text outside any element at the top level and every
 * space inside a `style` value.
 * Needs a DOM (`document`), e.g. happy-dom or jsdom.
 */
const escape = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const elementFollows = (node) => {
  let next = node.nextSibling;
  while (next && next.nodeType !== 1) next = next.nextSibling;
  return !!next;
};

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
      .map(([k, v]) => ` ${k}="${escape(v)}"`)
      .join("");
    const kids = [...el.childNodes]
      .map((n) => {
        if (n.nodeType === 3) {
          const text = n.textContent || "";
          return escape(elementFollows(n) ? text : text.replace(/\s+$/, ""));
        }
        return n.nodeType === 1 ? walk(n) : "";
      })
      .join("");
    return `<${tag}${attrs}>${kids}</${tag}>`;
  };
  return [...container.children].map(walk).join("");
};
