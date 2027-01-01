import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "src", "generated");
const OUT_FILE = path.join(OUT_DIR, "icon-index.json");
const MIN_SCORE = 0.78;

const NIEOBIE_DIR = path.join(ROOT, "assets", "icons", "nieobie");
const NIEOBIE_FOLDER_ORDER = [
  "1-game",
  "2-items",
  "3-gear",
  "4-nature",
  "5-food",
  "6-buildings",
  "7-vehicles",
  "9-media",
  "11-symbols",
  "12-misc",
  "8-ui",
  "10-editing",
];
const NIEOBIE_EXACT_SCORE = 1.0;
const NIEOBIE_TWO_WORD_SCORE = 0.92;

// Core Nieobie icons referenced by TABLER_TO_NIEOBIE (always kept even if name is in UI_BLOCK_TOKENS)
const NIEOBIE_CORE_WHITELIST = new Set([
  "heart",
  "heart-break",
  "fire",
  "lightning",
  "rain",
  "sun",
  "star",
  "wind",
  "mountain",
  "rocket",
  "clock",
  "music",
  "mic",
  "crown",
  "diamond",
  "coin",
  "plane",
  "compass",
  "ghost",
  "skull",
  "sword",
  "shield",
  "key",
  "lock",
  "flower",
  "water",
]);

const NIEOBIE_POETIC_ALIASES = {
  "heart-break": ["heartbreak"],
};

const PACKS = [
  {
    prefix: "game",
    file: path.join(ROOT, "node_modules", "@iconify-json", "game-icons", "icons.json"),
    defaultW: 512,
    defaultH: 512,
    exactScore: 0.94,
    twoWordScore: 0.84,
  },
  {
    prefix: "mdi",
    file: path.join(ROOT, "node_modules", "@iconify-json", "mdi", "icons.json"),
    defaultW: 24,
    defaultH: 24,
    exactScore: 0.9,
    twoWordScore: 0.8,
  },
];

// Exclude outline, thin, hollow, or off variants by icon name.
const OUTLINE_NAME_RE = /(^|-)(outline|outlined|line|thin|light|off|variant|box-outline)($|-)/;

// Functional / ambiguous words that should never become icon index tokens.
const STOP_WORDS = new Set([
  "the", "and", "for", "are", "but", "not", "you", "all", "can", "her", "was",
  "one", "our", "out", "day", "get", "has", "him", "his", "how", "man", "men",
  "new", "now", "old", "see", "two", "way", "who", "did", "its", "let", "put",
  "say", "she", "too", "use", "will", "back", "right", "left", "just", "like",
  "make", "take", "give", "have", "know", "time", "look", "watch", "thing",
  "things", "year", "week", "good", "bad", "big", "little", "well", "then",
  "here", "there", "where", "when", "what", "why", "still", "even", "ever",
  "never", "always", "really", "maybe", "gonna", "wanna", "gotta", "yeah",
  "come", "keep", "set", "show", "tell", "try", "turn", "want", "need", "feel",
  "seem", "leave", "mean", "play", "move", "live", "hold", "bring", "work",
  "help", "start", "end", "find", "ask", "talk", "open", "close", "check",
  "call", "stop", "change", "wait", "long", "high", "low", "hard", "fast",
  "slow", "true", "real", "free", "full", "best", "last", "next", "first",
  "same", "own", "more", "most", "much", "many", "some", "every", "other",
  "another", "around", "through", "over", "under", "down", "off", "away",
  "again", "into", "onto", "from", "with", "about", "after", "before",
  "without", "between", "against", "place", "part", "point", "case", "fact",
  "line", "side", "kind", "sort", "bit", "lot", "top", "bottom", "up", "in",
  "on", "at", "to", "of", "by", "as", "or", "if", "so", "no", "yes", "my",
  "your", "our", "their", "this", "that", "these", "those", "from", "form",
]);

// UI, SaaS, admin, numeric, directional, and compound-clutter tokens.
const UI_BLOCK_TOKENS = new Set([
  "alpha", "numeric", "file", "folder", "database", "server", "table", "chart",
  "checkbox", "radiobox", "menu", "button", "format", "align", "arrow",
  "chevron", "account", "settings", "printer", "barcode", "qrcode", "clipboard",
  "cursor", "dock", "drag", "edit", "export", "import", "filter", "form",
  "grid", "header", "indent", "input", "keyboard", "label", "layers", "link",
  "list", "login", "logout", "markdown", "math", "network", "notification",
  "page", "palette", "paste", "pdf", "percent", "poll", "popup", "progress",
  "redo", "undo", "refresh", "reload", "rename", "reorder", "repeat", "reply",
  "resize", "restart", "restore", "rotate", "script", "search", "select",
  "send", "share", "sheet", "sidebar", "sitemap", "skip", "slider", "sort",
  "source", "spellcheck", "split", "step", "stop", "storage", "subscript",
  "superscript", "swap", "sync", "tab", "tag", "terminal", "text", "textbox",
  "theme", "toggle", "toolbar", "tooltip", "transfer", "translate", "tray",
  "treeview", "trim", "tune", "unfold", "upload", "usb", "vector", "view",
  "volume", "webhook", "widget", "wifi", "window", "xml", "zip", "plus",
  "minus", "check", "close", "alert", "cog", "wrench", "box", "circle",
  "square", "multiple", "variant", "outline", "outlined", "horizontal",
  "vertical", "decimal", "integer", "hexadecimal", "octal", "roman", "digit",
  "cursor", "pointer", "caret", "border", "margin", "padding", "spacing",
  "paragraph", "bold", "italic", "underline", "strikethrough", "font",
  "heading", "footer", "column", "row", "cell", "merge", "wrap", "panel",
  "drawer", "modal", "dialog", "dropdown", "badge", "chip", "avatar", "banner",
  "breadcrumb", "pagination", "stepper", "accordion", "carousel", "spinner",
  "loader", "skeleton", "toast", "snackbar", "switch", "knob", "meter",
  "gauge", "calendar", "schedule", "agenda", "csv", "json", "html", "css",
  "sql", "api", "sdk", "cli", "git", "npm", "svg", "png", "jpg", "gif",
  "http", "https", "url", "uri", "dns", "ssh", "ftp", "vpn", "lan", "wan",
  "nfc", "bluetooth", "ethernet", "router", "modem", "hdmi", "vga", "dvi",
  "sim", "sdcard", "ssd", "hdd", "ram", "cpu", "gpu", "bios", "ip", "mac",
  "email", "inbox", "outbox", "draft", "spam", "archive", "trash", "delete",
  "remove", "cancel", "clear", "reset", "save", "download", "backup", "cloud",
  "comment", "reply", "forward", "bookmark", "pin", "flag", "share", "copy",
  "cut", "duplicate", "move", "zoom", "crop", "flip", "invert", "blur",
  "contrast", "brightness", "exposure", "saturation", "gamma", "hue", "opacity",
  "gradient", "swatch", "eyedropper", "ruler", "protractor", "vector", "node",
  "path", "bezier", "polygon", "polyline", "rectangle", "ellipse", "triangle",
  "minus", "equal", "multiply", "divide", "percent", "sigma", "omega", "delta",
  "axis", "slope", "graph", "histogram", "boxplot", "scatter", "heatmap",
  "pie", "donut", "bar", "gantt", "kanban", "timeline", "roadmap", "workflow",
  "pipeline", "funnel", "kpi", "dashboard", "analytics", "metrics", "report",
  "invoice", "receipt", "ledger", "balance", "tax", "vat", "audit", "compliance",
  "policy", "license", "patent", "copyright", "trademark", "registered",
  "certificate", "badge", "qrcode", "upc", "ean", "isbn", "rfid", "ocr",
  "config", "configure", "preferences", "options", "admin", "manager",
  "operator", "supervisor", "moderator", "permission", "role", "group",
  "team", "org", "tenant", "workspace", "project", "repo", "branch", "commit",
  "pr", "issue", "ticket", "bug", "patch", "release", "version", "build",
  "deploy", "debug", "log", "logs", "trace", "stack", "heap", "cache", "queue",
  "topic", "broker", "cluster", "container", "pod", "vm", "host", "node",
  "port", "socket", "proxy", "gateway", "firewall", "cert", "token", "oauth",
  "sso", "saml", "ldap", "mfa", "totp", "captcha", "cookie", "session",
  "storage", "bucket", "volume", "mount", "unmount", "format", "partition",
  "eject", "mount", "refresh", "update", "upgrade", "downgrade", "install",
  "uninstall", "enable", "disable", "lock", "unlock", "mute", "unmute",
  "play", "pause", "record", "rewind", "eject", "shuffle", "loop", "repeat",
  "fullscreen", "minimize", "maximize", "collapse", "expand", "fold", "unfold",
  "dock", "undock", "float", "tile", "cascade", "snap", "split", "unsync",
  "link", "unlink", "attach", "detach", "connect", "disconnect", "pair",
  "unpair", "scan", "signal", "antenna", "cell", "cellular", "roaming",
  "battery", "charging", "plug", "outlet", "adapter", "cable", "cord",
  "webcam", "keyboard", "mouse", "trackpad", "touchscreen", "stylus", "pen",
  "laptop", "desktop", "monitor", "display", "screen", "projector", "tablet",
  "phone", "cellphone", "smartphone", "handset", "pager", "fax", "copier",
  "scanner", "shredder", "stapler", "binder", "folder", "briefcase", "cabinet",
  "box", "package", "crate", "carton", "parcel", "pallet", "container",
  "hexagon", "octagon", "pentagon", "rhombus", "parallelogram", "trapezoid",
  "cylinder", "cone", "cube", "sphere", "pyramid", "prism", "torus",
  "microsoft", "google", "apple", "android", "linux", "windows", "ubuntu",
  "debian", "fedora", "centos", "redhat", "docker", "kubernetes", "aws",
  "azure", "gcp", "firebase", "github", "gitlab", "bitbucket", "jira", "slack",
  "discord", "twitter", "facebook", "instagram", "linkedin", "youtube", "twitch",
  "reddit", "pinterest", "snapchat", "tiktok", "spotify", "netflix", "uber",
  "airbnb", "paypal", "stripe", "visa", "mastercard", "amex", "bitcoin",
  "ethereum", "litecoin", "dogecoin", "webpack", "vite", "react", "vue",
  "angular", "svelte", "ember", "jquery", "nodejs", "deno", "bun", "python",
  "java", "kotlin", "swift", "golang", "rust", "csharp", "dotnet", "php",
  "ruby", "perl", "scala", "haskell", "elixir", "erlang", "clojure", "lua",
  "matlab", "graphql", "prisma", "redis", "mongo", "postgres", "mysql",
  "sqlite", "mariadb", "oracle", "sap", "salesforce", "hubspot", "zendesk",
  "notion", "figma", "sketch", "adobe", "photoshop", "illustrator", "blender",
  "unity", "unreal", "godot", "wordpress", "drupal", "joomla", "shopify",
  "magento", "woocommerce", "wix", "squarespace", "webflow", "cloudflare",
  "vercel", "netlify", "heroku", "digitalocean", "linode", "nginx", "apache",
  "tomcat", "haproxy", "envoy", "consul", "vault", "terraform", "ansible",
  "puppet", "chef", "jenkins", "travis", "circleci", "grafana", "prometheus",
  "kibana", "logstash", "elastic", "splunk", "datadog", "sentry", "pagerduty",
  "skype", "zoom", "teams", "webex", "whatsapp", "telegram", "viber", "wechat",
  "chrome", "firefox", "safari", "edge", "opera", "brave", "ie", "tor",
  "wikipedia", "stackoverflow", "medium", "tumblr", "flickr", "vimeo",
  "soundcloud", "bandcamp", "steam", "playstation", "xbox", "nintendo",
  "twitch", "ebay", "amazon", "etsy", "alibaba", "walmart", "target",
  "ikea", "fedex", "ups", "dhl", "usps", "office", "excel", "word", "powerpoint",
  "outlook", "onenote", "access", "publisher", "visio", "onedrive", "dropbox",
  "gdrive", "icloud", "evernote", "trello", "asana", "monday", "clickup",
  "linear", "airtable", "miro", "loom", "calendly", "mailchimp", "sendgrid",
  "twilio", "auth0", "okta", "postman", "insomnia", "swagger", "storybook",
  "cypress", "playwright", "selenium", "jest", "vitest", "mocha", "eslint",
  "prettier", "babel", "rollup", "esbuild", "parcel", "gulp", "grunt",
  "size", "shape", "color", "style", "type", "mode", "state", "status",
  "order", "rank", "level", "tier", "grade", "score", "rate", "ratio",
  "scale", "unit", "metric", "value", "total", "count", "sum", "avg", "min",
  "max", "mean", "median", "std", "var", "null", "void", "none", "empty",
  "blank", "zero", "one", "two", "three", "four", "five", "six", "seven",
  "eight", "nine", "ten", "first", "second", "third", "fourth", "fifth",
  "small", "medium", "large", "xl", "xxl", "xs", "xxs", "mini", "micro",
  "mega", "giga", "tera", "nano", "pico", "auto", "manual", "custom",
  "default", "primary", "secondary", "tertiary", "active", "inactive",
  "enabled", "disabled", "visible", "hidden", "locked", "unlocked", "public",
  "private", "internal", "external", "local", "remote", "global", "static",
  "dynamic", "async", "sync", "batch", "bulk", "mass", "multi", "single",
  "double", "triple", "quad", "half", "quarter", "full", "partial", "mixed",
  "left", "right", "up", "down", "top", "bottom", "north", "south", "east",
  "west", "center", "middle", "corner", "edge", "inner", "outer", "upper",
  "lower", "front", "rear", "forward", "backward", "prev", "next", "start",
  "end", "begin", "finish", "home", "back", "enter", "exit", "escape",
  "return", "space", "shift", "ctrl", "alt", "cmd", "meta", "caps", "num",
  "scroll", "print", "break", "insert", "delete", "pgup", "pgdn",
]);

const GAME_MAX_PATH_LEN = 2600;

// Tabletop/RPG armor/noise tokens excluded from game-icons bulk indexing.
const GAME_NOISE_TOKENS = new Set([
  "meeple", "pauldron", "pauldrons", "greaves", "bracer", "bracers", "halberd",
  "glaive", "cuirass", "vambrace", "gorget", "sallet", "bascinet", "barbute",
  "morion", "shako", "kusarigama", "abacus", "achievement", "acrobatic",
  "abdominal", "abbot", "achilles", "sabertooth", "stegosaurus", "barbarian",
  "cavalry", "amplitude", "medusa",
]);

// Curated poetic 2-word game-icons -> target lyric tokens (score 0.88).
const GAME_POETIC_WHITELIST = {
  "broken-heart": ["heartbreak", "broken"],
  "angel-wings": ["wings", "wing"],
  "mirror-mirror": ["mirror"],
  "lightning-trio": ["lightning"],
  "burning-skull": ["skull"],
  "bleeding-heart": ["bleed", "bleeding"],
  "shooting-star": ["comet", "meteor"],
  "black-hole": ["void"],
  "crescent-blade": ["blade"],
  "grim-reaper": ["reaper"],
  "crystal-ball": ["crystal", "fortune"],
  "broken-bottle": ["bottle"],
  "champagne-cork": ["champagne"],
  "disco-ball": ["disco"],
  "paper-plane": ["paper"],
  "dream-catcher": ["dreamcatcher"],
  "spider-web": ["web"],
  "wolf-head": ["wolf"],
  "poison-bottle": ["poison"],
  "palm-tree": ["palm"],
  "pine-tree": ["pine"],
  "candle-flame": ["candle"],
  "treasure-map": ["treasure"],
  "sailing-ship": ["ship"],
  "hot-air-balloon": ["balloon"],
  "vinyl-record": ["vinyl", "record"],
  "piano-keys": ["piano"],
  "diamond-ring": ["ring"],
  "gold-bar": ["gold"],
  "money-stack": ["money"],
  "poker-hand": ["poker"],
  "chess-king": ["chess"],
  "pocket-watch": ["pocketwatch"],
  "alarm-clock": ["alarm"],
  "prison-bars": ["prison"],
  "smoke-bomb": ["smoke"],
  "wine-glass": ["wine"],
  "coffee-cup": ["coffee"],
  "sun-cloud": ["sunrise"],
  "night-sky": ["midnight"],
  "vintage-car": ["vintage"],
  "theater-curtains": ["theater"],
  "magic-swirl": ["swirl"],
};

// Extra MDI brand/script alias tokens to skip.
const MDI_CLUTTER_TOKENS = new Set([
  "abjad", "abugida", "alphabetical", "accusoft", "abc",
  "accessibility", "accessible", "accent", "ache", "acute",
]);
const FULL_BG_PATH_RE = /^M0[\s,]+0[hH]512[vV]512[hH]-?512[zZ]?$/;

// Compact 512x512 path coordinates without visible loss at 64–96 px.
function compactLargePath(d) {
  return d.replace(/\d*\.\d+/g, (tok) => {
    const n = Number(tok);
    if (!Number.isFinite(n)) return tok;
    if (Math.abs(n) >= 2) return String(Math.round(n));
    return Number(n.toFixed(1)).toString();
  });
}

function extractSolidPaths(body) {
  if (!body || typeof body !== "string") return null;
  if (/stroke=/.test(body) && !/<path[^>]*fill="(?!none")[^"]+"/i.test(body)) {
    return null;
  }

  const fillRule = /fill-rule=["']evenodd["']/i.test(body) ? 1 : 0;
  const pathParts = [];

  const pathRe = /<path\b([^>]*?)\/?>/gi;
  let m;
  while ((m = pathRe.exec(body)) !== null) {
    const attrs = m[1];
    if (/fill=["']none["']/i.test(attrs)) continue;
    const dMatch = /\bd=["']([^"']+)["']/i.exec(attrs);
    if (!dMatch) continue;
    const d = dMatch[1].trim();
    if (!d) continue;
    if (FULL_BG_PATH_RE.test(d)) continue;
    pathParts.push(d);
  }

  if (pathParts.length === 0) return null;
  return { d: pathParts.join(" "), fillRule };
}

function isCleanIconName(name, prefix) {
  if (!name || name.length < 3) return false;
  if (OUTLINE_NAME_RE.test(name)) return false;
  if (name.includes("stroke")) return false;
  const parts = name.split("-");
  if (parts.length > 3) return false;
  for (const part of parts) {
    if (UI_BLOCK_TOKENS.has(part)) return false;
    if (prefix === "game" && GAME_NOISE_TOKENS.has(part)) return false;
    if (prefix === "mdi" && MDI_CLUTTER_TOKENS.has(part)) return false;
    if (/^\d/.test(part)) return false;
  }
  return true;
}

function isSearchableToken(tok, prefix) {
  if (!tok || tok.length < 3) return false;
  if (!/^[a-z]+$/.test(tok)) return false;
  if (STOP_WORDS.has(tok)) return false;
  if (UI_BLOCK_TOKENS.has(tok)) return false;
  if (prefix === "game" && GAME_NOISE_TOKENS.has(tok)) return false;
  if (prefix === "mdi" && MDI_CLUTTER_TOKENS.has(tok)) return false;
  return true;
}

function parseSvgViewBox(svg, fallbackW = 24, fallbackH = 24) {
  const vbMatch = /\bviewBox=["']([^"']+)["']/i.exec(svg);
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      return {
        minX: parts[0],
        minY: parts[1],
        w: parts[2],
        h: parts[3],
      };
    }
  }
  const wMatch = /\bwidth=["']([0-9.]+)/i.exec(svg);
  const hMatch = /\bheight=["']([0-9.]+)/i.exec(svg);
  return {
    minX: 0,
    minY: 0,
    w: wMatch ? Number(wMatch[1]) : fallbackW,
    h: hMatch ? Number(hMatch[1]) : fallbackH,
  };
}

function build() {
  const candidates = new Map(); // token -> { id, w, h, minX, minY, fillRule, d, score }
  const forcedIcons = new Map(); // id -> { id, w, h, minX, minY, fillRule, d }

  function offerToken(token, iconMeta, score, prefix, allowBlocked = false) {
    if (!allowBlocked && !isSearchableToken(token, prefix)) return;
    if (allowBlocked && (!token || !/^[a-z]+$/.test(token) || token.length < 3)) return;
    if (score < MIN_SCORE) return;
    const prev = candidates.get(token);
    if (!prev || score > prev.score) {
      candidates.set(token, { ...iconMeta, score });
    }
  }

  const stats = {
    nieobieLoaded: 0,
    nieobieSkipped: 0,
    scanned: 0,
    solidPassed: 0,
    namePassed: 0,
    gameDroppedLarge: 0,
  };

  // 1. Primary local icon pack: Nieobie Game Icon Pack (CC0 1.0, no-padding SVGs)
  if (fs.existsSync(NIEOBIE_DIR)) {
    const seenNieobieNames = new Set();
    const presentFolders = fs
      .readdirSync(NIEOBIE_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    const orderedFolders = [
      ...NIEOBIE_FOLDER_ORDER.filter((f) => presentFolders.includes(f)),
      ...presentFolders.filter((f) => !NIEOBIE_FOLDER_ORDER.includes(f)).sort(),
    ];

    for (const folder of orderedFolders) {
      const folderPath = path.join(NIEOBIE_DIR, folder);
      const files = fs
        .readdirSync(folderPath)
        .filter((f) => f.endsWith(".svg"))
        .sort();
      const isUiFolder = folder === "8-ui" || folder === "10-editing";

      for (const file of files) {
        const name = file.slice(0, -4);
        if (seenNieobieNames.has(name)) continue;

        const svg = fs.readFileSync(path.join(folderPath, file), "utf8");
        const extracted = extractSolidPaths(svg);
        if (!extracted) {
          stats.nieobieSkipped += 1;
          continue;
        }

        const isCore = NIEOBIE_CORE_WHITELIST.has(name);
        const vb = parseSvgViewBox(svg, 24, 24);
        const meta = {
          id: `nieobie:${name}`,
          w: Number(vb.w.toFixed(4)),
          h: Number(vb.h.toFixed(4)),
          minX: Number(vb.minX.toFixed(4)),
          minY: Number(vb.minY.toFixed(4)),
          fillRule: extracted.fillRule,
          d: extracted.d,
        };

        seenNieobieNames.add(name);

        if (isCore) {
          forcedIcons.set(meta.id, meta);
        }

        // Skip non-core numeric variants (-02, -03, etc.) and UI/editing clutter
        if (!isCore && (isUiFolder || !isCleanIconName(name, "nieobie"))) {
          continue;
        }

        stats.nieobieLoaded += 1;

        const aliases = NIEOBIE_POETIC_ALIASES[name];
        if (aliases) {
          for (const alias of aliases) {
            offerToken(alias, meta, 0.98, "nieobie", true);
          }
        }

        const parts = name.split("-");
        if (parts.length === 1) {
          offerToken(parts[0], meta, NIEOBIE_EXACT_SCORE, "nieobie", isCore);
        } else if (parts.length === 2) {
          const joined = parts.join("");
          if (joined.length <= 16) {
            offerToken(joined, meta, NIEOBIE_EXACT_SCORE - 0.02, "nieobie", isCore);
          }
          offerToken(parts[1], meta, NIEOBIE_TWO_WORD_SCORE, "nieobie", false);
        }
      }
    }
  }

  for (const pack of PACKS) {
    if (!fs.existsSync(pack.file)) {
      throw new Error(`Missing icon pack: ${pack.file}`);
    }
    const raw = JSON.parse(fs.readFileSync(pack.file, "utf8"));
    const defaultW = raw.width ?? pack.defaultW;
    const defaultH = raw.height ?? pack.defaultH;
    const iconEntries = raw.icons ?? {};
    const validByName = new Map();

    for (const [name, entry] of Object.entries(iconEntries)) {
      stats.scanned += 1;

      // Curated poetic 2-word game-icons whitelist bypasses strict UI name check (e.g. broken-heart, wine-glass)
      const gameWhitelistTokens = pack.prefix === "game" ? GAME_POETIC_WHITELIST[name] : undefined;
      if (!gameWhitelistTokens && !isCleanIconName(name, pack.prefix)) continue;
      stats.namePassed += 1;

      const extracted = extractSolidPaths(entry.body);
      if (!extracted) continue;

      let d = extracted.d;
      if (pack.prefix === "game") {
        d = compactLargePath(d);
        if (d.length > GAME_MAX_PATH_LEN) {
          stats.gameDroppedLarge += 1;
          continue;
        }
      }
      stats.solidPassed += 1;

      const meta = {
        id: `${pack.prefix}:${name}`,
        w: entry.width ?? defaultW,
        h: entry.height ?? defaultH,
        fillRule: extracted.fillRule,
        d,
      };
      validByName.set(name, meta);

      if (gameWhitelistTokens) {
        for (const tok of gameWhitelistTokens) {
          offerToken(tok, meta, 0.88, pack.prefix);
        }
        continue;
      }

      const parts = name.split("-");
      if (parts.length === 1) {
        offerToken(parts[0], meta, pack.exactScore, pack.prefix);
      } else if (pack.prefix === "mdi" && parts.length === 2) {
        // Favor the trailing noun slightly for clean 2-word MDI icons
        offerToken(parts[1], meta, pack.twoWordScore + 0.01, pack.prefix);
        offerToken(parts[0], meta, pack.twoWordScore - 0.02, pack.prefix);
      }
    }

    // Index clean MDI aliases pointing to surviving solid icons.
    if (pack.prefix === "mdi") {
      const aliases = raw.aliases ?? {};
      for (const [aliasName, aliasInfo] of Object.entries(aliases)) {
        if (!aliasInfo || !aliasInfo.parent) continue;
        if (!isCleanIconName(aliasName, pack.prefix)) continue;
        const meta = validByName.get(aliasInfo.parent);
        if (!meta) continue;
        const parts = aliasName.split("-");
        if (parts.length === 1) {
          offerToken(parts[0], meta, pack.exactScore - 0.02, pack.prefix);
        } else if (parts.length === 2) {
          offerToken(parts[1], meta, pack.twoWordScore - 0.01, pack.prefix);
          offerToken(parts[0], meta, pack.twoWordScore - 0.04, pack.prefix);
        }
      }
    }
  }

  // Deduplicate referenced icons and assign compact integer indices.
  const icons = [];
  const iconIdxById = new Map();
  const index = {};

  const sortedTokens = [...candidates.keys()].sort();
  const pushIconEntry = (c) => {
    const minX = c.minX ?? 0;
    const minY = c.minY ?? 0;
    if (minX !== 0 || minY !== 0) {
      icons.push([c.id, c.w, c.h, c.fillRule, c.d, minX, minY]);
    } else {
      icons.push([c.id, c.w, c.h, c.fillRule, c.d]);
    }
  };

  for (const token of sortedTokens) {
    const c = candidates.get(token);
    let idx = iconIdxById.get(c.id);
    if (idx === undefined) {
      idx = icons.length;
      iconIdxById.set(c.id, idx);
      pushIconEntry(c);
    }
    index[token] = [idx, Number(c.score.toFixed(3))];
  }

  for (const meta of forcedIcons.values()) {
    if (!iconIdxById.has(meta.id)) {
      const idx = icons.length;
      iconIdxById.set(meta.id, idx);
      pushIconEntry(meta);
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const payload = JSON.stringify({ icons, index });
  fs.writeFileSync(OUT_FILE, payload, "utf8");

  const rawBytes = Buffer.byteLength(payload, "utf8");
  const gzBytes = zlib.gzipSync(payload).byteLength;

  const nieobieIcons = icons.filter((e) => e[0].startsWith("nieobie:")).length;
  const gameIcons = icons.filter((e) => e[0].startsWith("game:")).length;
  const mdiIcons = icons.filter((e) => e[0].startsWith("mdi:")).length;

  console.log("[build-icon-index] done:");
  console.log(`  nieobie:     ${nieobieIcons} icons (indexed ${stats.nieobieLoaded}, skipped ${stats.nieobieSkipped})`);
  console.log(`  game/mdi:    ${gameIcons} game, ${mdiIcons} mdi (scanned ${stats.scanned}, namePassed ${stats.namePassed}, solidPassed ${stats.solidPassed}, gameDropped ${stats.gameDroppedLarge})`);
  console.log(`  icons kept:  ${icons.length}`);
  console.log(`  tokens:      ${sortedTokens.length}`);
  console.log(`  size (raw):  ${(rawBytes / 1024).toFixed(1)} KB`);
  console.log(`  size (gzip): ${(gzBytes / 1024).toFixed(1)} KB`);
  console.log(`  output:      ${path.relative(ROOT, OUT_FILE)}`);
}

build();
