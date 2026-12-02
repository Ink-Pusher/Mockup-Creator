/* ==== IP SMART SEARCH (shared) ====
   Source of truth: Mockup-Creator/squarespace/smart_search.js. It is copied between the
   "IP SMART SEARCH" marker lines of apparel_catalog.html, product_detail.html and
   mockup_generator_v2_3.html by sync_smart_search.py -- edit THIS file, then run
   python3 sync_smart_search.py (it also checks the copies). The site header's search reads
   the same color words (scripts/build_search_index.py parses COLOR_WORDS below).

   What it does: every word typed has to match something about a product -- its brand, style,
   name, type (tee, hoodie, jacket ...) or one of its COLORS. Colors match by name ("camo",
   "maroon") and by color family ("red" finds Cardinal, Maroon, Heather Red ...), so a search
   for a color brings up every product that comes in it, with the matching colors listed.
   Also: plurals ("hoodies"), small typos ("camoo"), "gray" = "grey", "t shirt" = "tee".
   Plain ASCII only. */
window.IPSmartSearch = window.IPSmartSearch || (function () {
  "use strict";

  // ---- color families: a color counts as a family when its name has one of these words ----
  // (kept as valid JSON between the markers: build_search_index.py reads it)
  const COLOR_WORDS = /*COLOR_WORDS_JSON*/{
    "red": "red cardinal maroon burgundy crimson scarlet cherry brick garnet wine merlot oxblood bordeaux sangria ruby rouge cranberry shiraz redwood cayenne fire poppy tomato",
    "pink": "pink fuchsia magenta blush rose candy bubblegum carnation peony azalea raspberry watermelon flamingo hibiscus mauve cherryblossom sherbet",
    "orange": "orange rust terracotta apricot tangerine pumpkin papaya cantaloupe canteloupe peach coral copper amber ochre paprika carrot squash marmalade sunset blaze jaffa clay cider",
    "yellow": "yellow gold mustard butter lemon banana maize daffodil sunshine citron marigold dijon honey canary lemonade golden",
    "green": "green forest kelly olive military army sage lime mint loden pine eucalyptus moss cypress jade emerald spruce hunter kiwi seafoam celadon clover basil thyme matcha pistachio alpine evergreen leaf meadow grass cactus fatigue drab laurel aloe dill oregano spearmint jadeite bottle tundra irish",
    "teal": "teal turquoise aqua aquatic lagoon caribbean tropic peacock cyan petrol tahiti cancun aruba seaglass",
    "blue": "blue navy royal carolina columbia sapphire cobalt denim indigo sky azure cornflower lapis ultramarine periwinkle chambray marine ocean pacific harbor atlantic maritime poseidon neptune jean powder midnight",
    "navy": "navy midnight",
    "purple": "purple lavender lilac plum violet grape amethyst orchid wisteria eggplant iris tanzanite raisin heliotrope",
    "brown": "brown chocolate coffee espresso mocha cocoa walnut chestnut caramel carmel camel coyote saddle cacao toast sienna mushroom whiskey timber latte macchiato peanut cinnamon",
    "tan": "tan khaki beige sand natural cream oatmeal bone ivory ecru stone birch chino oat parchment wheat biscuit buttermilk vanilla eggshell desert dune sahara sandstone taupe driftwood",
    "grey": "grey gray charcoal ash graphite slate steel silver smoke coal asphalt granite cement concrete pewter gunmetal nickel carbon zinc flint fog storm pebble gravel dove titanium aluminum shadow",
    "black": "black jet onyx blackout",
    "white": "white snow chalk porcelain"
  }/*END_COLOR_WORDS_JSON*/;
  // words that NAME a family outright: a color whose name has one of these belongs to just those
  // families ("Steel Blue" is blue, not grey; "Heather Red" is red)
  const FAMILY_NAMES = { red: "red", pink: "pink", orange: "orange", yellow: "yellow", green: "green", teal: "teal",
    turquoise: "teal", blue: "blue", navy: "navy", purple: "purple", violet: "purple", brown: "brown", tan: "tan",
    beige: "tan", khaki: "tan", grey: "grey", gray: "grey", black: "black", white: "white" };
  // patterns and finishes: searching the key finds colors with any of these words
  const PATTERNS = {
    camo: "camo camouflage realtree multicam kryptek mossy",
    tiedye: "tiedye spiral ombre swirl dipdye",
    heather: "heather heathered triblend tri marle melange fleck speckled slub",
    neon: "neon safety fluorescent hivis",
    stripe: "stripe striped stripes",
  };
  // query words that mean the same thing (any one matches)
  const SYNONYMS = [
    "tee tshirt shirt", "hoodie hoody hooded hood", "sweatshirt crewneck crew sweater", "jacket coat outerwear",
    "hat cap", "beanie toque knit", "tote bag", "tank sleeveless", "women womens ladies woman", "youth kid kids child children",
    "grey gray", "camo camouflage", "heather heathered", "zip zipper", "longsleeve ls",
  ];
  // what each catalog kind is, in words people type
  const KIND_WORDS = {
    tee: "tee tshirt shirt shortsleeve", longsleeve: "longsleeve shirt tee", tank: "tank top sleeveless",
    hoodie: "hoodie hooded sweatshirt fleece", sweatshirt: "sweatshirt crewneck crew sweater fleece",
    jacket: "jacket coat outerwear", hat: "hat cap", cap: "cap hat", beanie: "beanie hat knit", tote: "tote bag",
  };
  const STOP = new Set("the a an and of in with for to on by color colors colour colours colored coloured blank blanks apparel style styles".split(" "));
  // two-word phrases that are really one word
  const PHRASES = [[/\bt shirts?\b/g, "tshirt"], [/\blong sleeves?\b/g, "longsleeve"], [/\bshort sleeves?\b/g, "shortsleeve"],
    [/\btie dyed?\b/g, "tiedye"], [/\bdip dyed?\b/g, "dipdye"], [/\bhi vis\b|\bhigh vis(ibility)?\b/g, "hivis"],
    [/\bcrew neck\b/g, "crewneck"], [/\bzip up\b/g, "zip"]];

  const norm = (s) => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/['\u2018\u2019]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  const stem = (w) => (w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + "y" : w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
  function words(s) {
    let t = " " + norm(s) + " ";
    PHRASES.forEach(([re, to]) => { t = t.replace(re, to); });
    return t.split(" ").filter(Boolean).map(stem);
  }
  const split = (s) => s.split(" ").map(stem);
  const FAMILY_OF = {};                       // word -> [families]
  Object.keys(COLOR_WORDS).forEach((f) => split(COLOR_WORDS[f]).forEach((w) => { (FAMILY_OF[w] = FAMILY_OF[w] || []).push(f); }));
  const PATTERN_OF = {};
  Object.keys(PATTERNS).forEach((k) => split(PATTERNS[k]).forEach((w) => { PATTERN_OF[w] = k; }));
  const SYN = {};
  SYNONYMS.forEach((line) => { const g = split(line); g.forEach((w) => { SYN[w] = g; }); });
  const KIND = {}, KINDISH = new Set();
  Object.keys(KIND_WORDS).forEach((k) => { KIND[k] = split(KIND_WORDS[k]); KIND[k].forEach((w) => KINDISH.add(w)); });

  // hex -> family, for color names with no color word in them ("Athletic Heather", "Mauvelous")
  function hexFamily(hex) {
    const h = String(hex || "").replace("#", "");
    if (h.length !== 6) return null;
    const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let hue = 0;
    if (d) hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue = (hue * 60 + 360) % 360;
    if (l < 0.13) return "black";
    if (l > 0.86 && s < 0.5) return "white";
    if (s < 0.14) return "grey";
    if (hue >= 15 && hue < 50 && l < 0.42) return "brown";
    if (hue >= 200 && hue < 260 && l < 0.3) return "navy";
    if (hue < 12 || hue >= 345) return l < 0.7 ? "red" : "pink";
    if (hue < 38) return "orange";
    if (hue < 70) return s > 0.45 && l > 0.4 ? "yellow" : "tan";
    if (hue < 160) return "green";
    if (hue < 200) return "teal";
    if (hue < 260) return "blue";
    if (hue < 300) return "purple";
    return "pink";
  }
  // every word a color can be found by: its own words, its families, its pattern
  function colorWords(c) {
    const ws = words(c.name);
    const named = ws.filter((w) => FAMILY_NAMES[w]).map((w) => FAMILY_NAMES[w]);
    let fams = named.length ? named : [].concat(...ws.map((w) => FAMILY_OF[w] || []));
    if (!fams.length) {
      const hexes = Array.isArray(c.hexes) && c.hexes.length ? c.hexes : [c.hex];
      fams = hexes.map(hexFamily).filter(Boolean);
    }
    if (fams.includes("navy")) fams.push("blue");
    const pats = ws.map((w) => PATTERN_OF[w]).filter(Boolean);
    return [...new Set(ws.concat(fams, pats))];
  }
  function familiesOf(c) {       // just the families (for other tools, e.g. the search index)
    return colorWords(c).filter((w) => COLOR_WORDS[w]);
  }

  // one product's searchable words, worked out once
  const CACHE = new WeakMap();
  function index(p) {
    let x = CACHE.get(p);
    if (x) return x;
    // brand: the whole name run together ("qtee", "bellacanva") plus its words, except words that
    // are garment words (Q-Tees makes totes: "tee" must not find them by brand)
    const bw = words(p.brand);
    const top = [bw.join("")].concat(bw.filter((w) => !KINDISH.has(w)), words(p.style));
    x = {
      top,                                                   // brand + style: best match
      name: words(p.name),
      other: (KIND[p.kind] || []).concat(words((p.hatTags || []).join(" "))),
      style: norm(p.style).replace(/ /g, ""),
      brand: norm(p.brand).replace(/ /g, ""),
      colors: (p.colors || []).map((c) => ({ c, w: colorWords(c), n: words(c.name) })),
    };
    CACHE.set(p, x);
    return x;
  }

  function near(a, b, max) {            // edit distance within max
    if (Math.abs(a.length - b.length) > max) return false;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < low) low = cur[j];
      }
      if (low > max) return false;
      prev = cur;
    }
    return prev[b.length] <= max;
  }
  // how well a query word matches a list of words: 3 exact (or synonym), 2 start of a word, 1 close typo, 0 no
  function hit(q, list, literal) {
    const alts = literal ? [q] : SYN[q] || [q];
    let best = 0;
    for (const w of list) {
      if (alts.includes(w)) return 3;
      if (q.length >= 2 && w.indexOf(q) === 0) best = Math.max(best, 2);
      else if (best < 1 && q.length >= 5 && w[0] === q[0] && near(q, w, q.length >= 8 ? 2 : 1)) best = 1;
    }
    return best;
  }

  // search(products, query) -> [{ p, score, colors }] best first (lower score = better).
  // colors = the product's colors that match the color words searched ([] when none were).
  function search(products, query) {
    const qw = words(query).filter((w) => !STOP.has(w));
    if (!qw.length) return [];
    const compact = norm(query).replace(/ /g, "");
    const out = [];
    for (const p of products || []) {
      const x = index(p);
      // a style number typed with or without spaces ("pc 54", "3001") always counts
      // the same for a brand typed with or without its spaces or dash ("q tees")
      let styleHit = 0;
      if (compact.length >= 3 && x.style) styleHit = x.style === compact ? -20 : x.style.indexOf(compact) === 0 ? -8 : 0;
      if (!styleHit && (x.brand === compact || (compact.length >= 4 && x.brand.indexOf(compact) === 0))) styleHit = -1;
      if (styleHit) { out.push({ p, score: styleHit, colors: [] }); continue; }
      let score = 0, ok = true;
      const strict = [], soft = [];          // color words that must / may pick the colors shown
      for (const q of qw) {
        const top = hit(q, x.top, true), name = hit(q, x.name), other = hit(q, x.other);
        const cols = x.colors.map((e) => ({ e, s: hit(q, e.w) })).filter((r) => r.s > 0);
        const cBest = cols.reduce((m, r) => Math.max(m, r.s), 0);
        const pBest = Math.max(top, name, other);
        if (!pBest && !cBest) { ok = false; break; }
        if (pBest === 3 || (pBest && pBest >= cBest)) {
          score += top === pBest ? 3 - top : name === pBest ? 5 - name : 7 - other;
          if (cols.length) soft.push(q);
        } else {
          score += 7 - cBest;
          strict.push(q);
        }
      }
      if (!ok) continue;
      let colors = [];
      // colors named with the very word typed come first ("Red" before "Maroon" for "red")
      const named = (e, qs) => qs.filter((q) => hit(q, e.n) === 3).length;
      const pick = (qs) => x.colors.filter((e) => qs.every((q) => hit(q, e.w) > 0))
        .map((e, i) => ({ e, i, k: named(e, qs) })).sort((a, b) => b.k - a.k || a.i - b.i).map((r) => r.e.c);
      if (strict.length) {
        // a color has to match every color word: "heather red" = the heather reds, not any red + any heather
        colors = pick(strict);
        if (!colors.length) continue;
      } else if (soft.length) {
        colors = pick(soft);
      }
      out.push({ p, score, colors });
    }
    // a brand or style number typed on its own ("next level", "pc54"): just those products,
    // not every product with a color that starts the same way
    const exact = out.filter((r) => r.score < 0);
    return (exact.length ? exact : out).sort((a, b) => a.score - b.score);
  }

  // "Army Camo, Black Camo + 4 more"
  function colorNote(colors, max) {
    if (!colors || !colors.length) return "";
    const n = max || 3, names = colors.slice(0, n).map((c) => c.name);
    return names.join(", ") + (colors.length > n ? ` + ${colors.length - n} more` : "");
  }

  return { search, colorNote, colorWords, familiesOf, words, norm, COLOR_WORDS, PATTERNS };
})();
/* ==== END IP SMART SEARCH ==== */
