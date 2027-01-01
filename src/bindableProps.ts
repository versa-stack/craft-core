/**
 * One rule for stored and data-mapped props in every framework. Names are
 * compared lower-cased and without `-`, since a renderer may turn `a-b` into
 * the property `aB`.
 */
const plain = (name: string) => name.toLowerCase().replace(/-/g, "");

/** Read by a framework even where a component declares its props. */
const ALWAYS_REFUSED = new Set(["__proto__", "key", "ref", "ref_for", "ref_key"]);

/** Never bound to an element: they parse markup, replace children, or are read by a framework itself. */
const REFUSED = new Set([
  // markup and text content
  "innerhtml", "outerhtml", "textcontent", "innertext", "outertext", "srcdoc", "dangerouslysetinnerhtml",
  // read by React, Vue or Solid
  "key", "ref", "reffor", "refkey", "children", "is", "suppresshydrationwarning",
  // change what every relative address means
  "protocol", "xmlbase",
]);

/** The only names with a colon that are bound. */
const COLON_NAMES = new Set(["xlink:href", "xlink:title", "xml:lang", "xml:space", "xmlns:xlink"]);

/** Properties of a link that rewrite the host of its address. */
const ADDRESS_PARTS = new Set(["host", "hostname", "port", "username", "password"]);

/** `to`, `from`, `values` and `by` are what SVG animations write into a link. */
const URL_PROPS = new Set([
  "href", "src", "action", "formaction", "xlink:href", "xlinkhref", "poster", "data", "to", "from", "values", "by",
  "srcset", "imagesrcset", "ping", "cite", "background", "manifest", "codebase", "longdesc",
]);

/** Where the browser only paints what the URL holds, so inline images and blobs run nothing. */
const PAINTED = new Set(["img src", "img srcset", "video poster"]);

/** Keys a renderer takes for its own finished markup or nodes. */
const RENDERER_KEYS = ["t", "__v_isVNode"];

const isAllowedUrl = (url: string, painted: boolean): boolean => {
  // Browsers skip spaces and control characters inside a scheme.
  const bare = url.replace(/[^\u0021-\uffff]/g, "");
  const scheme = bare.match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
  if (!scheme || ["http", "https", "mailto", "tel"].includes(scheme)) return true;
  return painted && (scheme === "blob" || /^data:image\/(png|jpeg|gif|webp|avif|svg\+xml)[;,]/i.test(bare));
};

/** The text an attribute would hold; a component reading `$attrs` still gets the value itself. */
const asText = (value: unknown): string | undefined => {
  try {
    return String(value);
  } catch {
    return undefined;
  }
};

/** True if `value` holds, at any depth, an object a renderer would not print as data. */
const holdsRendererObject = (value: unknown, seen = new Set<object>()): boolean => {
  if (!value || typeof value !== "object" || seen.has(value)) return false;
  seen.add(value);
  if (RENDERER_KEYS.some((key) => Object.prototype.hasOwnProperty.call(value, key))) return true;
  return Object.values(value).some((child) => holdsRendererObject(child, seen));
};

/** Refused by name or by value, whatever the element. */
const isRefused = (name: string, value: unknown): boolean => {
  // `.` and `^` are Vue's prefixes, `$` marks renderer internals.
  if (/^[.^$]|[\s"'<>/=]/.test(name)) return true;
  // A function is the host's own listener, e.g. `onUpdate:modelValue`.
  if (name.includes(":") && !COLON_NAMES.has(name) && !(name.startsWith("on") && typeof value === "function"))
    return true;
  if (REFUSED.has(plain(name)) || holdsRendererObject(value)) return true;
  // Some renderer versions write these keys into the attribute unescaped.
  return (
    ["style", "class", "classlist"].includes(plain(name)) &&
    !!value &&
    typeof value === "object" &&
    Object.keys(value).some((key) => /["<]/.test(key))
  );
};

const elementMayTake = (prop: string, value: unknown, element: string): boolean => {
  const name = plain(prop);
  const tag = element.toLowerCase();
  // `text` replaces the content of elements such as `a`; a component may read it from `$attrs`.
  if (name === "text" && element) return false;
  if (ADDRESS_PARTS.has(name) && ["", "a", "area"].includes(tag)) return false;
  // Stored content cannot hold a function, so a listener is the host's own.
  // Vue merges handlers a node carries twice into an array.
  if (name.startsWith("on"))
    return typeof value === "function" || (Array.isArray(value) && value.every((v) => typeof v === "function"));
  if (!URL_PROPS.has(name) || value == null) return true;
  const text = asText(value);
  if (text === undefined) return false;
  const painted = PAINTED.has(`${tag} ${name}`);
  const separator = name === "values" ? /;/ : /srcset$|^ping$/.test(name) ? /[\s,]+/ : null;
  return (separator ? text.split(separator) : [text]).every((url) => isAllowedUrl(url, painted));
};

/**
 * The stored and data-mapped props that may be bound. Every renderer passes its
 * props through here, for elements and for components. A name a component
 * `declares` is passed on as it is, unless the framework reads it; only a
 * renderer whose declared props never reach an element may pass `declares`.
 * `element` is the element that takes the rest, if known.
 */
export const bindableProps = (
  props: Record<string, unknown>,
  declares: (name: string) => boolean = () => false,
  element = "",
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(props).filter(
      // `__proto__` would turn into inherited props where objects are merged.
      ([name, value]) =>
        !ALWAYS_REFUSED.has(name) &&
        (declares(name) || (!isRefused(name, value) && elementMayTake(name, value, element))),
    ),
  );

/** Elements that run code, restyle the page or change where it leads. */
const REFUSED_ELEMENTS = ["script", "base", "meta", "link", "style"];

/**
 * A component name as stored content or mapped data gives it: only a string
 * names anything, and only the site's resolver or registry gives a component.
 */
export const storedName = (name: unknown): string => (typeof name === "string" ? name : "");

/** The element to create for a stored name, or null if the name may not become one. */
export const bindableElement = (name: unknown): string | null => {
  const text = storedName(name);
  return /^[a-z][a-z0-9-]*$/i.test(text) && !REFUSED_ELEMENTS.includes(text.toLowerCase()) ? text : null;
};
