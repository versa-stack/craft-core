/**
 * One rule for stored and data-mapped props in every framework. Names are
 * compared lower-cased and without `-`, since a renderer may turn `a-b` into
 * the property `aB`.
 */
const plain = (name: string) => name.toLowerCase().replace(/-/g, "");

/** Names a framework reads, which data never sets. */
const FRAMEWORK_NAMES = new Set([
  "key", "ref", "reffor", "refkey", "children", "is", "innerhtml", "outerhtml", "textcontent", "innertext",
  "srcdoc", "dangerouslysetinnerhtml", "suppresshydrationwarning",
]);

/** The only names with a colon that are bound. */
const COLON_NAMES = new Set(["xlink:href", "xlink:title", "xml:lang", "xml:space", "xmlns:xlink"]);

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

/** Deeper values are left out. */
const MAX_DEPTH = 256;

/** Keys a framework reads as its own marker. */
const MARKER_KEY = /^(__v_|\$\$|__proto__$)/;

/**
 * `value` reduced to plain data: text, numbers, booleans, null, lists and plain
 * objects, without framework marker keys at any depth. Anything else is left
 * out. `textKeys` names keys a renderer reads as more than data when they hold
 * text.
 */
export const plainData = (value: unknown, textKeys: string[] = [], above = new Set<object>()): unknown => {
  if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
  if (typeof value !== "object" || above.size > MAX_DEPTH || above.has(value as object)) return undefined;
  const list = Array.isArray(value);
  // A plain object's prototype has none of its own, in this realm or another.
  const proto = Object.getPrototypeOf(value);
  if (!list && proto !== null && Object.getPrototypeOf(proto) !== null) return undefined;
  above.add(value as object);
  const entries = Object.entries(value as object)
    .filter(([key, child]) => !MARKER_KEY.test(key) && !(textKeys.includes(key) && typeof child === "string"))
    .map(([key, child]) => [key, plainData(child, textKeys, above)] as const)
    .filter(([, child]) => child !== undefined);
  above.delete(value as object);
  return list ? entries.map(([, child]) => child) : Object.fromEntries(entries);
};

const isAllowedUrl = (url: string, painted: boolean): boolean => {
  // Browsers skip spaces and control characters inside a scheme.
  const bare = url.replace(/[^\u0021-\uffff]/g, "");
  const scheme = bare.match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
  if (!scheme || ["http", "https", "mailto", "tel"].includes(scheme)) return true;
  return painted && (scheme === "blob" || /^data:image\/(png|jpeg|gif|webp|avif|svg\+xml)[;,]/i.test(bare));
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
 * The stored and data-mapped props an element may take. Every renderer passes
 * the props of an element through here, and those of a component through
 * `componentProps`. Functions on `on…` names are the host's listeners.
 */
export const bindableProps = (
  props: Record<string, unknown>,
  element = "",
  textKeys: string[] = [],
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(props).flatMap(([name, value]) => {
      const data = /^on/.test(name) ? value : plainData(value, textKeys);
      return data !== undefined && elementMayTake(name, data, element) ? [[name, data]] : [];
    }),
  );

/** Props whose text a component may bind as an address. */
const COMPONENT_URL_PROPS = new Set([...URL_PROPS, "data", "to", "from", "values", "by"]);

const SCRIPT_SCHEME = /^(javascript|vbscript|data):/i;

/** True if no text in `data` is an address that runs script. */
const isHarmlessAddress = (data: unknown, splits: boolean): boolean => {
  if (typeof data === "string") {
    const urls = splits ? data.split(/[\s,]+/) : [data];
    return urls.every((url) => !SCRIPT_SCHEME.test(url.replace(/[^\u0021-\uffff]/g, "")));
  }
  return !data || typeof data !== "object" || Object.values(data).every((child) => isHarmlessAddress(child, splits));
};

/** What a resolver entry says a page may set on its component. */
export type ComponentPropRules = {
  /** The props a page may set; no other is passed. */
  props?: string[];
  /** Props that name an element, checked with `bindableElement`. */
  elementProps?: string[];
  /** URL props that may hold any address. */
  anyUrlProps?: string[];
};

/** The stored and data-mapped props a site component takes, as its resolver entry names them. */
export const componentProps = (
  props: Record<string, unknown>,
  rules: ComponentPropRules | undefined,
  textKeys: string[] = [],
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(props).flatMap(([name, value]) => {
      if (!rules?.props?.includes(name) || name === "__proto__" || FRAMEWORK_NAMES.has(plain(name))) return [];
      if (!/^[a-z_][\w-]*$/i.test(name) && !COLON_NAMES.has(name)) return [];
      const data = plainData(value, textKeys);
      if (data === undefined) return [];
      if (rules.elementProps?.includes(name)) {
        const element = bindableElement(data);
        return element ? [[name, element]] : [];
      }
      const url = plain(name);
      const checked = COMPONENT_URL_PROPS.has(url) && !rules.anyUrlProps?.includes(name);
      return checked && !isHarmlessAddress(data, url === "srcset") ? [] : [[name, data]];
    }),
  );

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
 * names anything, never an inherited member, and only the site's resolver or registry gives a component.
 */
export const storedName = (name: unknown): string => {
  if (typeof name !== "string") return "";
  // A renderer may camelize a name before it looks it up.
  const camelized = name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
  return name in Object.prototype || camelized in Object.prototype ? "" : name;
};

/** The element to create for a stored name, or null if the name may not become one. */
export const bindableElement = (name: unknown): string | null => {
  const text = storedName(name);
  return ELEMENTS.has(text.toLowerCase()) ? text : null;
};
