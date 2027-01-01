/**
 * One rule for stored and data-mapped props in every framework. Names are
 * compared lower-cased and without `-`, since a renderer may turn `a-b` into
 * the property `aB`.
 */
const plain = (name: string) => name.toLowerCase().replace(/-/g, "");

/** Read by a framework even where a component declares its props. */
const ALWAYS_REFUSED = new Set(["__proto__", "key", "ref", "ref_for", "ref_key"]);

const words = (list: string) => list.trim().split(/\s+/);

/** The attributes an element takes from data, besides `data-*` and `aria-*`; compared as `plain` names. */
const ATTRIBUTES = new Set(
  words(`
    id class classname style title lang dir role tabindex hidden translate spellcheck draggable accesskey
    href target rel download hreflang type src srcset sizes alt width height loading decoding crossorigin
    referrerpolicy fetchpriority poster controls autoplay loop muted playsinline preload media kind srclang
    label default action method enctype novalidate autocomplete autofocus name value defaultvalue
    defaultchecked placeholder required readonly disabled checked selected multiple min max step minlength
    maxlength pattern rows cols wrap for htmlfor form formaction formmethod formnovalidate formtarget
    formenctype accept capture inputmode enterkeyhint list size colspan rowspan headers scope span start
    reversed datetime cite open low high optimum
    viewbox preserveaspectratio xmlns focusable fill fill-opacity fill-rule clip-rule stroke stroke-width
    stroke-linecap stroke-linejoin stroke-opacity stroke-dasharray d cx cy r rx ry x y x1 x2 y1 y2 points
    transform opacity offset stop-color stop-opacity gradientunits gradienttransform text-anchor
    dominant-baseline font-size font-family font-weight
    xlink:href xlinkhref xlink:title xml:lang xml:space xmlns:xlink
  `).map((name) => name.replace(/-/g, "")),
);

const URL_PROPS = new Set(["href", "src", "srcset", "action", "formaction", "xlink:href", "xlinkhref", "poster", "cite"]);

/** Where the browser only paints what the URL holds, so inline images and blobs run nothing. */
const PAINTED = new Set(["img src", "img srcset", "source srcset", "video poster"]);

/** `data-*` and `aria-*`, in the written form only. */
const PREFIXED = /^(data|aria)-[a-z0-9_.-]+$/i;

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

const isScalar = (value: unknown): boolean =>
  value == null || ["string", "number", "boolean"].includes(typeof value);

/** A name as a style declaration or a class object reads it. */
const camelize = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

const isMember = (name: string): boolean => name in Object.prototype || camelize(name) in Object.prototype;

const isClassName = (value: unknown): boolean => typeof value === "string" && !/["<]/.test(value);

/** What an element may hold: a scalar, or a flat `style` or `class`. */
const isElementValue = (name: string, value: unknown): boolean => {
  if (isScalar(value)) return true;
  if (!value || typeof value !== "object") return false;
  if (name === "class" && Array.isArray(value)) return value.every(isClassName);
  if ((name !== "style" && name !== "class") || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([key, entry]) =>
      isScalar(entry) &&
      !isMember(key) &&
      (name === "class" ? isClassName(key) : STYLE_NAME.test(key) && !STYLE_MEMBERS.has(camelize(key))),
  );
};

const elementMayTake = (prop: string, value: unknown, element: string): boolean => {
  // Stored content cannot hold a function, so a listener is the host's own.
  // Vue merges handlers a node carries twice into an array.
  if (/^on[A-Z:a-z-]+$/.test(prop))
    return typeof value === "function" || (Array.isArray(value) && value.every((v) => typeof v === "function"));
  const name = plain(prop);
  if (!ATTRIBUTES.has(name) && !PREFIXED.test(prop)) return false;
  // The written name: only `style` and `class` themselves may hold more than a scalar.
  if (!isElementValue(prop, value)) return false;
  if (!URL_PROPS.has(name) || value == null) return true;
  const painted = PAINTED.has(`${element.toLowerCase()} ${name}`);
  const urls = name === "srcset" ? String(value).split(/[\s,]+/) : [String(value)];
  return urls.every((url) => isAllowedUrl(url, painted));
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
        (declares(name) || elementMayTake(name, value, element)),
    ),
  );
};

/**
 * The elements data may name. Not among them: anything that runs code, restyles
 * the page, embeds another document or rewrites attributes; a site offers its
 * own component for those.
 */
const ELEMENTS = new Set(
  words(`
    a abbr address area article aside audio b bdi bdo blockquote br button canvas caption cite code col
    colgroup data datalist dd del details dfn dialog div dl dt em fieldset figcaption figure footer form
    h1 h2 h3 h4 h5 h6 header hgroup hr i img input ins kbd label legend li main map mark menu meter nav
    ol optgroup option output p picture pre progress q rp rt ruby s samp search section select small
    source span strong sub summary sup table tbody td textarea tfoot th thead time tr track u ul var
    video wbr
    svg g path circle ellipse line polyline polygon rect text tspan defs lineargradient radialgradient
    stop clippath mask pattern symbol use title desc
  `),
);

/**
 * A component name as stored content or mapped data gives it: only a string
 * names anything, and only the site's resolver or registry gives a component.
 */
export const storedName = (name: unknown): string => (typeof name === "string" ? name : "");

/** The element to create for a stored name, or null if the name may not become one. */
export const bindableElement = (name: unknown): string | null => {
  const text = storedName(name);
  return ELEMENTS.has(text.toLowerCase()) ? text : null;
};
