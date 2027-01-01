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
  // methods of the element
  "setattribute", "addeventlistener", "hasownproperty",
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

/** An attribute name: a letter or `_` first, then letters, digits, `_ . : -`. */
const NAME = /^[a-z_][\w.:-]*$/i;

const STYLE_NAME = /^(--|-?[a-z])[\w-]*$/i;

/** Members of a style declaration that are no CSS property. */
const STYLE_MEMBERS = new Set([
  "length", "parentRule", "setProperty", "removeProperty", "getPropertyValue", "getPropertyPriority", "item",
]);

/** Deeper values are not bound. */
const MAX_DEPTH = 256;

const isAllowedUrl = (url: string, painted: boolean): boolean => {
  // Browsers skip spaces and control characters inside a scheme.
  const bare = url.replace(/[^\u0021-\uffff]/g, "");
  const scheme = bare.match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
  if (!scheme || ["http", "https", "mailto", "tel"].includes(scheme)) return true;
  return painted && (scheme === "blob" || /^data:image\/(png|jpeg|gif|webp|avif|svg\+xml)[;,]/i.test(bare));
};

/** True if `value` is too deep or holds, at any depth, an object with one of `keys`. */
const holdsRefusedObject = (value: unknown, keys: string[], seen = new Set<object>(), depth = 0): boolean => {
  if (!value || typeof value !== "object") return false;
  if (depth > MAX_DEPTH) return true;
  if (seen.has(value)) return false;
  seen.add(value);
  if (keys.some((key) => Object.prototype.hasOwnProperty.call(value, key))) return true;
  return Object.values(value).some((child) => holdsRefusedObject(child, keys, seen, depth + 1));
};

const isRefusedName = (name: string, value: unknown): boolean => {
  if (!NAME.test(name)) return true;
  // A function is the host's own listener, e.g. `onUpdate:modelValue`.
  if (name.includes(":") && !COLON_NAMES.has(name) && !(name.startsWith("on") && typeof value === "function"))
    return true;
  return REFUSED.has(plain(name));
};

const isScalar = (value: unknown): boolean =>
  value == null || ["string", "number", "boolean"].includes(typeof value);

const isClassName = (value: unknown): boolean => typeof value === "string" && !/["<]/.test(value);

/** What an element may hold: a scalar, or a flat `style` or `class`. */
const isElementValue = (name: string, value: unknown): boolean => {
  if (isScalar(value)) return true;
  if (!value || typeof value !== "object") return false;
  if (name === "class" && Array.isArray(value)) return value.every(isClassName);
  if ((name !== "style" && name !== "class") || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([key, entry]) =>
      isScalar(entry) && (name === "class" ? isClassName(key) : STYLE_NAME.test(key) && !STYLE_MEMBERS.has(key)),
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
  if (!isElementValue(name, value)) return false;
  if (!URL_PROPS.has(name) || value == null) return true;
  const text = String(value);
  const painted = PAINTED.has(`${tag} ${name}`);
  const separator = name === "values" ? /;/ : /srcset$|^ping$/.test(name) ? /[\s,]+/ : null;
  return (separator ? text.split(separator) : [text]).every((url) => isAllowedUrl(url, painted));
};

/**
 * The stored and data-mapped props that may be bound. Every renderer passes its
 * props through here, for elements and for components. `element` is the element
 * that takes the rest, if known.
 *
 * A name a component `declares` may hold any data, so only a name the component
 * never forwards to an element may be declared. `refusedKeys` adds object keys
 * the renderer reads as more than data.
 */
export const bindableProps = (
  props: Record<string, unknown>,
  declares: (name: string) => boolean = () => false,
  element = "",
  refusedKeys: string[] = [],
): Record<string, unknown> => {
  const keys = ["__v_isVNode", ...refusedKeys];
  return Object.fromEntries(
    // `__proto__` would turn into inherited props where objects are merged.
    Object.entries(props).filter(
      ([name, value]) =>
        !ALWAYS_REFUSED.has(name) &&
        !holdsRefusedObject(value, keys) &&
        (declares(name) || (!isRefusedName(name, value) && elementMayTake(name, value, element))),
    ),
  );
};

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
