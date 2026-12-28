/* Archivo · WOOD OFFICE */
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ArchivoPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian4 = require("obsidian");

// src/net.ts
var import_obsidian = require("obsidian");

// src/timeout.ts
var REQUEST_TIMEOUT_MS = 6500;
function withTimeout(promise, ms, host = window) {
  return new Promise((resolve, reject) => {
    const timer = host.setTimeout(() => {
      reject(new Error(`Request timed out after ${ms} ms`));
    }, ms);
    promise.then(
      (value) => {
        host.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        host.clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    );
  });
}

// src/net.ts
var USER_AGENT = "Archivo/0.1 (Obsidian plugin by WOOD OFFICE; https://woodoffice.co)";
var fetchJson = async (url) => {
  const res = await withTimeout(
    (0, import_obsidian.requestUrl)({
      url,
      headers: {
        Accept: "application/json, application/ld+json;q=0.9",
        "Api-User-Agent": USER_AGENT,
        "User-Agent": USER_AGENT
      }
    }),
    REQUEST_TIMEOUT_MS
  );
  return res.json;
};

// src/subject.ts
function first(value) {
  if (Array.isArray(value)) return first(value[0]);
  if (typeof value === "number") return String(value);
  return typeof value === "string" ? value.trim() : "";
}
function linkText(value) {
  const m = value.match(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/);
  if (!m) return value.trim();
  const base = m[1].split("/").pop() ?? m[1];
  return base.trim();
}
function parseWikipediaUrl(url) {
  const m = url.match(/^https?:\/\/([a-z-]+)\.(?:m\.)?wikipedia\.org\/wiki\/([^?#]+)/i);
  if (!m) return null;
  try {
    return { lang: m[1].toLowerCase(), title: decodeURIComponent(m[2]).replace(/_/g, " ") };
  } catch {
    return { lang: m[1].toLowerCase(), title: m[2].replace(/_/g, " ") };
  }
}
function parseQid(value) {
  const m = value.match(/\bQ\d+\b/i);
  return m ? m[0].toUpperCase() : "";
}
function parseIsbn(value) {
  const cleaned = value.replace(/[^0-9Xx]/g, "").toUpperCase();
  if (cleaned.length === 13 && /^(?:978|979)\d{10}$/.test(cleaned)) return cleaned;
  if (cleaned.length === 10 && /^\d{9}[\dX]$/.test(cleaned)) return cleaned;
  return "";
}
function parseDoi(value) {
  const m = value.match(/\b(10\.\d{4,9}\/[^\s"'<>)\]]+)/i);
  return m ? m[1].replace(/[.,;]+$/, "") : "";
}
function kindFromType(raw) {
  const text = first(raw).toLowerCase();
  if (!text) return "other";
  if (/\b(?:person|maker|artist|designer|author|architect|photographer|thinker|filmmaker|writer)\b/.test(text)) return "person";
  if (/\b(?:book|monograph|edition|publication)\b/.test(text)) return "book";
  if (/\b(?:article|essay|paper|journal|chapter)\b/.test(text)) return "article";
  if (/\b(?:place|city|country|region|site|building|museum|landmark)\b/.test(text)) return "place";
  if (/\b(?:organisation|organization|institution|foundry|studio|school|publisher|movement)\b/.test(text)) return "organisation";
  if (/\b(?:work|artwork|painting|photograph|film|poster|typeface|object|sculpture|print)\b/.test(text)) return "work";
  return "other";
}
function subjectFrom(basename, fm, props) {
  const data = fm ?? {};
  const urls = ["wikipedia", "url", "source", "sources"].map((k) => first(data[k])).filter(Boolean);
  const wp = urls.map(parseWikipediaUrl).find((x) => x !== null) ?? null;
  const makersRaw = data[props.makers] ?? data.makers ?? data.author ?? data.authors ?? data.creator;
  const makers = (Array.isArray(makersRaw) ? makersRaw : [makersRaw]).map(first).filter(Boolean).map(linkText);
  const isbnRaw = first(data[props.isbn] ?? data.isbn ?? data.ISBN);
  const doiRaw = first(data[props.doi] ?? data.doi ?? data.DOI) || urls.map(parseDoi).find(Boolean) || "";
  return {
    title: basename,
    wikidata: parseQid(first(data[props.wikidata] ?? data.wikidata)),
    wikipediaTitle: wp?.title ?? "",
    wikipediaLang: wp?.lang ?? "",
    isbn: parseIsbn(isbnRaw),
    doi: parseDoi(doiRaw),
    makers,
    kind: kindFromType(data.type ?? data.kind ?? data.category)
  };
}

// src/providers/crossref.ts
function asRec(v) {
  return v && typeof v === "object" ? v : {};
}
function asStrings(v) {
  return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim().length > 0) : [];
}
function extractYear(item) {
  for (const field of ["published-print", "published-online", "issued", "created"]) {
    const parts = asRec(item[field])["date-parts"];
    if (Array.isArray(parts) && Array.isArray(parts[0])) {
      const firstPart = parts[0][0];
      if (typeof firstPart === "number" && Number.isFinite(firstPart) && firstPart !== 0) {
        return Math.trunc(firstPart);
      }
    }
  }
  return void 0;
}
function extractAuthors(item) {
  const list = Array.isArray(item.author) ? item.author : [];
  const names = [];
  for (const entry of list.slice(0, 5)) {
    const rec = asRec(entry);
    const given = typeof rec.given === "string" ? rec.given.trim() : "";
    const family = typeof rec.family === "string" ? rec.family.trim() : "";
    const literal = typeof rec.name === "string" ? rec.name.trim() : "";
    const full = [given, family].filter(Boolean).join(" ") || literal;
    if (full) names.push(full);
  }
  return names;
}
function kindFor(type) {
  if (/book|monograph/i.test(type)) return "book";
  if (/article|paper|chapter|proceedings/i.test(type)) return "article";
  return "work";
}
function toCandidate(item, evidence) {
  const title = asStrings(item.title)[0]?.replace(/\s+/g, " ").trim();
  const doi = typeof item.DOI === "string" ? item.DOI.trim() : "";
  if (!title || !doi) return null;
  const makers = extractAuthors(item);
  const year = extractYear(item);
  const publisher = typeof item.publisher === "string" ? item.publisher.trim() : void 0;
  const container = asStrings(item["container-title"])[0];
  const isbn = asStrings(item.ISBN).map(parseIsbn).find((x) => x.length === 13) ?? asStrings(item.ISBN).map(parseIsbn).find(Boolean);
  const kind = kindFor(typeof item.type === "string" ? item.type : "");
  const doiUrl = `https://doi.org/${encodeURIComponent(doi).replace(/%2F/gi, "/")}`;
  const descParts = [container || publisher, makers.slice(0, 2).join(", ")].filter(Boolean);
  return {
    id: `crossref:${doi.toLowerCase()}`,
    source: "crossref",
    sourceLabel: "Crossref",
    evidence,
    kind,
    title,
    description: descParts.join(" \xB7 "),
    bios: [],
    year,
    makers: makers.length > 0 ? makers : void 0,
    publisher,
    container,
    isbn,
    doi,
    url: doiUrl,
    sourceUrl: doiUrl
  };
}
async function searchCrossref(fetcher, query, subject, isCustomQuery) {
  const trimmed = query.trim();
  if (/^Q\d+$/i.test(trimmed)) return [];
  if (!isCustomQuery && (subject.kind === "person" || subject.kind === "place") && !subject.doi) return [];
  const queryDoi = parseDoi(trimmed);
  const directDoi = queryDoi || (!isCustomQuery ? subject.doi : "");
  if (directDoi) {
    const url2 = `https://api.crossref.org/works/${encodeURIComponent(directDoi)}`;
    const data2 = asRec(await fetcher(url2));
    const candidate = toCandidate(asRec(data2.message), "exact-id");
    return candidate ? [candidate] : [];
  }
  if (!trimmed) return [];
  const q = !isCustomQuery && subject.makers[0] ? `${trimmed} ${subject.makers[0]}` : trimmed;
  const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(q)}&rows=4&select=DOI,title,author,issued,published-print,published-online,publisher,container-title,ISBN,type`;
  const data = asRec(await fetcher(url));
  const items = Array.isArray(asRec(data.message).items) ? asRec(data.message).items : [];
  return items.map((raw) => toCandidate(asRec(raw), "search")).filter((c) => c !== null);
}

// src/providers/museums.ts
function asRec2(v) {
  return v && typeof v === "object" ? v : {};
}
function stripTags(html) {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, " ").trim();
}
async function searchArtInstitute(fetcher, query) {
  const fields = "id,title,artist_title,date_start,date_display,medium_display,short_description,description,image_id";
  const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(query)}&fields=${fields}&limit=3`;
  const data = asRec2(await fetcher(url));
  const items = Array.isArray(data.data) ? data.data : [];
  const out = [];
  for (const raw of items) {
    const rec = asRec2(raw);
    const id = rec.id;
    const title = typeof rec.title === "string" ? rec.title.trim() : "";
    if (!title || typeof id !== "number" && typeof id !== "string") continue;
    const artist = typeof rec.artist_title === "string" ? rec.artist_title.trim() : "";
    const year = typeof rec.date_start === "number" && Number.isFinite(rec.date_start) && rec.date_start !== 0 ? Math.trunc(rec.date_start) : void 0;
    const dateLabel = typeof rec.date_display === "string" ? rec.date_display.trim() : void 0;
    const medium = typeof rec.medium_display === "string" ? rec.medium_display.trim() : "";
    const hasShort = typeof rec.short_description === "string" && rec.short_description.trim().length > 0;
    const rawDesc = hasShort ? rec.short_description : typeof rec.description === "string" ? rec.description : "";
    const noteText = stripTags(rawDesc);
    const pageUrl = `https://www.artic.edu/artworks/${String(id)}`;
    const imageId = typeof rec.image_id === "string" && rec.image_id.trim() ? rec.image_id.trim() : "";
    const thumbnail = imageId ? `https://www.artic.edu/iiif/2/${encodeURIComponent(imageId)}/full/200,/0/default.jpg` : void 0;
    const bios = noteText ? [{
      id: hasShort ? "artic-short" : "artic-description",
      label: "Art Institute of Chicago",
      licence: "CC BY 4.0 \xB7 Art Institute of Chicago",
      text: noteText,
      url: pageUrl
    }] : [];
    const descParts = [medium, "Art Institute of Chicago"].filter(Boolean);
    out.push({
      id: `artic:${String(id)}`,
      source: "museums",
      sourceLabel: "Art Institute of Chicago",
      evidence: "search",
      kind: "work",
      title,
      description: descParts.join(" \xB7 "),
      thumbnail,
      bios,
      year,
      dateLabel,
      makers: artist ? [artist] : void 0,
      heldIn: "Art Institute of Chicago",
      url: pageUrl,
      sourceUrl: pageUrl
    });
  }
  return out;
}
async function searchMet(fetcher, query) {
  const searchUrl = `https://collectionapi.metmuseum.org/public/collection/v1/search?q=${encodeURIComponent(query)}`;
  const searchData = asRec2(await fetcher(searchUrl));
  const ids = Array.isArray(searchData.objectIDs) ? searchData.objectIDs.filter((x) => typeof x === "number").slice(0, 2) : [];
  if (ids.length === 0) return [];
  const settled = await Promise.allSettled(
    ids.map((id) => fetcher(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`))
  );
  const out = [];
  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    const rec = asRec2(res.value);
    const title = typeof rec.title === "string" ? rec.title.trim() : "";
    const objId = rec.objectID;
    if (!title || typeof objId !== "number") continue;
    const artist = typeof rec.artistDisplayName === "string" ? rec.artistDisplayName.trim() : "";
    const year = typeof rec.objectBeginDate === "number" && Number.isFinite(rec.objectBeginDate) && rec.objectBeginDate !== 0 ? Math.trunc(rec.objectBeginDate) : void 0;
    const dateLabel = typeof rec.objectDate === "string" ? rec.objectDate.trim() : void 0;
    const medium = typeof rec.medium === "string" ? rec.medium.trim() : "";
    const dept = typeof rec.department === "string" ? rec.department.trim() : "";
    const pageUrl = typeof rec.objectURL === "string" && rec.objectURL.trim() ? rec.objectURL.trim() : `https://www.metmuseum.org/art/collection/search/${objId}`;
    const thumbRaw = typeof rec.primaryImageSmall === "string" ? rec.primaryImageSmall.trim() : "";
    const thumbnail = /^https:\/\//i.test(thumbRaw) ? thumbRaw : void 0;
    const summary = [
      artist ? `${artist}.` : "",
      medium ? `${medium}.` : "",
      dept ? `${dept}, The Metropolitan Museum of Art.` : "The Metropolitan Museum of Art."
    ].filter(Boolean).join(" ");
    const bios = summary ? [{
      id: "met",
      label: "The Met",
      licence: "CC0 metadata",
      text: summary,
      url: pageUrl
    }] : [];
    out.push({
      id: `met:${objId}`,
      source: "museums",
      sourceLabel: "The Met",
      evidence: "search",
      kind: "work",
      title,
      description: [medium, "The Metropolitan Museum of Art"].filter(Boolean).join(" \xB7 "),
      thumbnail,
      bios,
      year,
      dateLabel,
      makers: artist ? [artist] : void 0,
      heldIn: "The Metropolitan Museum of Art",
      url: pageUrl,
      sourceUrl: pageUrl
    });
  }
  return out;
}
async function searchMuseums(fetcher, query, subject, isCustomQuery) {
  const trimmed = query.trim();
  if (!trimmed || /^Q\d+$/i.test(trimmed)) return [];
  if (!isCustomQuery && (subject.kind === "person" || subject.kind === "place" || subject.kind === "article")) {
    return [];
  }
  const [aic, met] = await Promise.allSettled([
    searchArtInstitute(fetcher, trimmed),
    searchMet(fetcher, trimmed)
  ]);
  const out = [];
  if (aic.status === "fulfilled") out.push(...aic.value);
  if (met.status === "fulfilled") out.push(...met.value);
  return out;
}

// src/providers/openlibrary.ts
function asRec3(v) {
  return v && typeof v === "object" ? v : {};
}
function asStrings2(v) {
  return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim().length > 0) : [];
}
function pickBestIsbn(list) {
  const cleaned = list.map(parseIsbn).filter(Boolean);
  return cleaned.find((x) => x.length === 13) ?? cleaned[0];
}
function parseEditionYear(publishDate) {
  const m = /\b(\d{4})\b/.exec(publishDate);
  if (!m) return void 0;
  const y = Number(m[1]);
  return Number.isFinite(y) && y > 0 ? y : void 0;
}
async function fetchExactEdition(fetcher, isbn) {
  const editionUrl = `https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`;
  const ed = asRec3(await fetcher(editionUrl));
  const title = typeof ed.title === "string" ? ed.title.trim() : "";
  const key = typeof ed.key === "string" ? ed.key.trim() : "";
  if (!title || !key) return null;
  const publishDate = typeof ed.publish_date === "string" ? ed.publish_date.trim() : "";
  const year = parseEditionYear(publishDate);
  const publisher = asStrings2(ed.publishers)[0];
  const isbn13 = asStrings2(ed.isbn_13).map(parseIsbn).find(Boolean);
  const isbn10 = asStrings2(ed.isbn_10).map(parseIsbn).find(Boolean);
  const resolvedIsbn = isbn13 || isbn10 || isbn;
  const authorKeys = (Array.isArray(ed.authors) ? ed.authors : []).map((a) => asRec3(a).key).filter((k) => typeof k === "string" && k.startsWith("/authors/")).slice(0, 4);
  const makers = [];
  if (authorKeys.length > 0) {
    const settled = await Promise.allSettled(
      authorKeys.map((k) => fetcher(`https://openlibrary.org${k}.json`))
    );
    for (const res of settled) {
      if (res.status !== "fulfilled") continue;
      const name = asRec3(res.value).name;
      if (typeof name === "string" && name.trim()) makers.push(name.trim());
    }
  }
  if (makers.length === 0 && typeof ed.by_statement === "string" && ed.by_statement.trim()) {
    makers.push(ed.by_statement.replace(/^by\s+/i, "").trim());
  }
  const pageUrl = `https://openlibrary.org${key.startsWith("/") ? key : `/${key}`}`;
  const descParts = [makers.length > 0 ? `Edition by ${makers.slice(0, 2).join(", ")}` : "Book edition", publisher].filter(Boolean);
  return {
    id: `openlibrary:${key}`,
    source: "openlibrary",
    sourceLabel: "Open Library",
    evidence: "exact-id",
    kind: "book",
    title,
    description: descParts.join(" \xB7 "),
    bios: [],
    year,
    dateLabel: publishDate || void 0,
    makers: makers.length > 0 ? makers : void 0,
    publisher,
    isbn: resolvedIsbn,
    url: pageUrl,
    sourceUrl: pageUrl
  };
}
async function searchOpenLibrary(fetcher, query, subject, isCustomQuery) {
  const trimmed = query.trim();
  if (/^Q\d+$/i.test(trimmed)) return [];
  if (!isCustomQuery && (subject.kind === "person" || subject.kind === "place" || subject.wikidata) && !subject.isbn) {
    return [];
  }
  const queryIsbn = parseIsbn(trimmed);
  const directIsbn = queryIsbn || (!isCustomQuery ? subject.isbn : "");
  if (directIsbn) {
    try {
      const edition = await fetchExactEdition(fetcher, directIsbn);
      if (edition) return [edition];
    } catch {
    }
  }
  if (!trimmed) return [];
  const authorHint = !isCustomQuery && subject.makers[0] ? `&author=${encodeURIComponent(subject.makers[0])}` : "";
  const url = `https://openlibrary.org/search.json?title=${encodeURIComponent(trimmed)}${authorHint}&fields=key,title,author_name,first_publish_year,publisher,isbn&limit=4`;
  const data = asRec3(await fetcher(url));
  const docs = Array.isArray(data.docs) ? data.docs : [];
  const candidates = [];
  for (const raw of docs.slice(0, 4)) {
    const doc = asRec3(raw);
    const title = typeof doc.title === "string" ? doc.title.trim() : "";
    const key = typeof doc.key === "string" ? doc.key.trim() : "";
    if (!title || !key) continue;
    const makers = asStrings2(doc.author_name).slice(0, 4);
    const year = typeof doc.first_publish_year === "number" && Number.isFinite(doc.first_publish_year) ? Math.trunc(doc.first_publish_year) : void 0;
    const publisher = asStrings2(doc.publisher)[0];
    const isbn = pickBestIsbn(asStrings2(doc.isbn));
    const workUrl = `https://openlibrary.org${key.startsWith("/") ? key : `/${key}`}`;
    const descParts = [makers.length > 0 ? `Book by ${makers.slice(0, 2).join(", ")}` : "Book", publisher].filter(Boolean);
    candidates.push({
      id: `openlibrary:${key}`,
      source: "openlibrary",
      sourceLabel: "Open Library",
      evidence: "search",
      kind: "book",
      title,
      description: descParts.join(" \xB7 "),
      bios: [],
      year,
      makers: makers.length > 0 ? makers : void 0,
      publisher,
      isbn,
      url: workUrl,
      sourceUrl: workUrl
    });
  }
  return candidates;
}

// src/providers/getty.ts
function asRec4(v) {
  return v && typeof v === "object" ? v : {};
}
function asArr(v) {
  return Array.isArray(v) ? v : v ? [v] : [];
}
function extractGettyScopeNote(payload) {
  const root = asRec4(payload);
  for (const item of asArr(root.referred_to_by)) {
    const rec = asRec4(item);
    const content = typeof rec.content === "string" ? rec.content.trim() : "";
    if (!content) continue;
    const classified = asArr(rec.classified_as).map((c) => {
      const cr = asRec4(c);
      const raw = typeof cr._label === "string" ? cr._label : typeof cr.id === "string" ? cr.id : "";
      return raw.toLowerCase();
    });
    if (classified.some((c) => c.includes("biography") || c.includes("description") || c.includes("note") || c.includes("300435422"))) {
      return content;
    }
  }
  const candidates = [
    ...asArr(root.scopeNote),
    ...asArr(root["skos:scopeNote"]),
    ...asArr(root["http://www.w3.org/2004/02/skos/core#scopeNote"])
  ];
  for (const node of asArr(root["@graph"])) {
    const rec = asRec4(node);
    const val = rec["rdf:value"] ?? rec.value ?? rec["http://www.w3.org/1999/02/22-rdf-syntax-ns#value"];
    if (val) candidates.push(val);
    candidates.push(...asArr(rec.scopeNote), ...asArr(rec["skos:scopeNote"]));
  }
  let fallback = "";
  for (const entry of candidates) {
    if (typeof entry === "string" && entry.trim().length > 24) {
      if (!fallback) fallback = entry.trim();
      continue;
    }
    const rec = asRec4(entry);
    const text = typeof rec["@value"] === "string" ? rec["@value"].trim() : typeof rec.value === "string" ? rec.value.trim() : "";
    const lang = typeof rec["@language"] === "string" ? rec["@language"].toLowerCase() : "";
    if (text.length > 24) {
      if (lang === "en" || lang.startsWith("en-")) return text;
      if (!fallback) fallback = text;
    }
  }
  return fallback;
}
async function fetchGettyBio(fetcher, vocab, id) {
  const cleanId = id.trim();
  if (!/^\d+$/.test(cleanId)) return null;
  const pageUrl = `https://vocab.getty.edu/page/${vocab}/${cleanId}`;
  const jsonUrl = `https://vocab.getty.edu/${vocab}/${cleanId}.json`;
  try {
    const data = await fetcher(jsonUrl);
    const text = extractGettyScopeNote(data);
    if (!text) return null;
    const label = vocab === "ulan" ? "Getty ULAN" : "Getty TGN";
    return {
      url: pageUrl,
      label: `${label} ${cleanId}`,
      bio: {
        id: `getty-${vocab}`,
        label,
        licence: "ODC-By",
        text,
        url: pageUrl
      }
    };
  } catch {
    return null;
  }
}

// src/providers/wikidata.ts
var API = "https://www.wikidata.org/w/api.php";
var PERSON_P31 = /* @__PURE__ */ new Set(["Q5"]);
var BOOK_P31 = /* @__PURE__ */ new Set(["Q571", "Q7725634", "Q47461344", "Q3331189", "Q1667921"]);
var ARTICLE_P31 = /* @__PURE__ */ new Set(["Q13442814", "Q191067", "Q35760", "Q871232", "Q5707594"]);
var PLACE_P31 = /* @__PURE__ */ new Set([
  "Q515",
  "Q6256",
  "Q486972",
  "Q82794",
  "Q2221906",
  "Q1549591",
  "Q5119",
  "Q3957",
  "Q532",
  "Q8502",
  "Q23442",
  "Q4022",
  "Q165",
  "Q839954",
  "Q35657",
  "Q7275",
  "Q1749269",
  "Q1093829",
  "Q484170",
  "Q262166",
  "Q747074",
  "Q2074737",
  "Q50337",
  "Q5107",
  "Q9259",
  "Q1637706",
  "Q5153359"
]);
var BUILDING_OR_SITE_P31 = /* @__PURE__ */ new Set([
  "Q41176",
  "Q33506",
  "Q811979",
  "Q16970",
  "Q32815",
  "Q12280",
  "Q24354",
  "Q4989906",
  "Q570116"
]);
var ORG_P31 = /* @__PURE__ */ new Set([
  "Q43229",
  "Q4830453",
  "Q3918",
  "Q2085381",
  "Q891723",
  "Q178706",
  "Q783794",
  "Q31855"
]);
var WORK_P31 = /* @__PURE__ */ new Set([
  "Q3305213",
  "Q11424",
  "Q838948",
  "Q17451",
  "Q125191",
  "Q179700",
  "Q4502142",
  "Q11060274",
  "Q93184",
  "Q18593264",
  "Q429785",
  "Q17537576"
]);
function asRec5(v) {
  return v && typeof v === "object" ? v : {};
}
function asArr2(v) {
  return Array.isArray(v) ? v : [];
}
function claimValues(claims, prop) {
  const list = asArr2(claims[prop]);
  const preferred = [];
  const normal = [];
  for (const item of list) {
    const rec = asRec5(item);
    if (rec.rank === "deprecated") continue;
    const mainsnak = asRec5(rec.mainsnak);
    if (mainsnak.snaktype !== "value") continue;
    const datavalue = asRec5(mainsnak.datavalue);
    if (rec.rank === "preferred") preferred.push(datavalue);
    else normal.push(datavalue);
  }
  return preferred.length > 0 ? preferred : normal;
}
function parseWikidataYear(timeStr) {
  const m = /^([+-])(\d{1,6})-/.exec(timeStr.trim());
  if (!m) return void 0;
  const year = Number(m[2]);
  if (!Number.isFinite(year) || year === 0) return void 0;
  return m[1] === "-" ? -year : year;
}
function firstYear(claims, prop) {
  for (const dv of claimValues(claims, prop)) {
    const val = asRec5(dv.value);
    if (typeof val.time === "string") {
      const y = parseWikidataYear(val.time);
      if (y !== void 0) return y;
    }
  }
  return void 0;
}
function firstString(claims, prop) {
  for (const dv of claimValues(claims, prop)) {
    if (typeof dv.value === "string" && dv.value.trim()) return dv.value.trim();
  }
  return void 0;
}
function entityIds(claims, prop, max = 4) {
  const out = [];
  for (const dv of claimValues(claims, prop)) {
    const id = asRec5(dv.value).id;
    if (typeof id === "string" && /^Q\d+$/.test(id) && !out.includes(id)) {
      out.push(id);
      if (out.length >= max) break;
    }
  }
  return out;
}
function firstCoordinates(claims) {
  for (const dv of claimValues(claims, "P625")) {
    const val = asRec5(dv.value);
    if (typeof val.latitude === "number" && typeof val.longitude === "number") {
      return [val.latitude.toFixed(4), val.longitude.toFixed(4)];
    }
  }
  return void 0;
}
function classifyEntity(claims, description) {
  const p31 = entityIds(claims, "P31", 12);
  if (p31.some((id) => PERSON_P31.has(id))) return { kind: "person", immovable: false };
  if (p31.some((id) => BOOK_P31.has(id))) return { kind: "book", immovable: false };
  if (p31.some((id) => ARTICLE_P31.has(id))) return { kind: "article", immovable: false };
  if (p31.some((id) => PLACE_P31.has(id))) return { kind: "place", immovable: true };
  if (p31.some((id) => BUILDING_OR_SITE_P31.has(id))) return { kind: "work", immovable: true };
  if (p31.some((id) => WORK_P31.has(id))) return { kind: "work", immovable: false };
  if (p31.some((id) => ORG_P31.has(id))) return { kind: "organisation", immovable: true };
  if (firstYear(claims, "P569") !== void 0) return { kind: "person", immovable: false };
  if (firstString(claims, "P212") || firstString(claims, "P957")) return { kind: "book", immovable: false };
  if (firstString(claims, "P356")) return { kind: "article", immovable: false };
  const desc = description.toLowerCase();
  if (/\b(?:city|town|village|country|capital|island|region|river|mountain|municipality|province|prefecture|borough|district|county|state|commune|comune|township|valley|peninsula|harbou?r|port|cave|archaeological|ruins|sanctuary)\b/.test(desc)) {
    return { kind: "place", immovable: true };
  }
  if (/\b(?:building|cathedral|church|museum|palace|bridge|tower|monument|house|temple)\b/.test(desc)) {
    return { kind: "work", immovable: true };
  }
  if (/\b(?:painting|photograph|film|typeface|sculpture|print|poster|novel|poem)\b/.test(desc)) {
    return { kind: "work", immovable: false };
  }
  if (firstCoordinates(claims)) return { kind: "place", immovable: true };
  return { kind: "other", immovable: false };
}
function pickLangText(map, lang) {
  const exact = asRec5(map[lang]).value;
  if (typeof exact === "string" && exact.trim()) return exact.trim();
  const en = asRec5(map.en).value;
  if (typeof en === "string" && en.trim()) return en.trim();
  for (const v of Object.values(map)) {
    const val = asRec5(v).value;
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return "";
}
function wikipediaSitelink(sitelinks, lang) {
  const site = asRec5(sitelinks[`${lang}wiki`]);
  const fallback = asRec5(sitelinks.enwiki);
  const chosen = typeof site.title === "string" ? { lang, title: site.title } : typeof fallback.title === "string" ? { lang: "en", title: fallback.title } : null;
  if (!chosen) return null;
  return {
    lang: chosen.lang,
    title: chosen.title,
    url: `https://${chosen.lang}.wikipedia.org/wiki/${encodeURIComponent(chosen.title.replace(/ /g, "_"))}`
  };
}
async function fetchLabels(fetcher, qids, lang) {
  const map = /* @__PURE__ */ new Map();
  if (qids.length === 0) return map;
  const unique = [...new Set(qids)].slice(0, 48);
  const url = `${API}?action=wbgetentities&ids=${encodeURIComponent(unique.join("|"))}&props=labels&languages=${encodeURIComponent(`${lang}|en`)}&format=json`;
  const data = asRec5(await fetcher(url));
  const entities = asRec5(data.entities);
  for (const id of unique) {
    const entity = asRec5(entities[id]);
    const label = pickLangText(asRec5(entity.labels), lang);
    if (label) map.set(id, label);
  }
  return map;
}
async function fetchWikipediaSummary(fetcher, lang, title, url) {
  try {
    const apiUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    const data = asRec5(await fetcher(apiUrl));
    const extract = typeof data.extract === "string" ? data.extract.trim() : "";
    if (!extract || data.type === "disambiguation") return null;
    const thumbSrc = asRec5(data.thumbnail).source;
    const thumbnail = typeof thumbSrc === "string" && /^https:\/\//i.test(thumbSrc) ? thumbSrc : void 0;
    return {
      thumbnail,
      bio: {
        id: "wikipedia",
        label: "Wikipedia",
        licence: "CC BY-SA 4.0",
        text: extract,
        url
      }
    };
  } catch {
    return null;
  }
}
async function searchWikidata(fetcher, query, subject, lang, isCustomQuery, includeGetty) {
  const qidEvidence = /* @__PURE__ */ new Map();
  if (!isCustomQuery && subject.wikidata) {
    qidEvidence.set(subject.wikidata, "exact-id");
  }
  if (!isCustomQuery && subject.wikipediaTitle) {
    const wpLang = subject.wikipediaLang || lang;
    const site = `${wpLang}wiki`;
    const url = `${API}?action=wbgetentities&sites=${encodeURIComponent(site)}&titles=${encodeURIComponent(subject.wikipediaTitle)}&props=info&format=json`;
    const data = asRec5(await fetcher(url));
    for (const [id, raw] of Object.entries(asRec5(data.entities))) {
      if (/^Q\d+$/.test(id) && !("missing" in asRec5(raw))) {
        if (!qidEvidence.has(id)) qidEvidence.set(id, "wikipedia");
      }
    }
  }
  const trimmed = query.trim();
  const hasDirectId = !isCustomQuery && Boolean(subject.wikidata || subject.wikipediaTitle);
  if (trimmed && !hasDirectId) {
    if (/^Q\d+$/i.test(trimmed)) {
      qidEvidence.set(trimmed.toUpperCase(), "exact-id");
    } else {
      const searchUrl = `${API}?action=wbsearchentities&search=${encodeURIComponent(trimmed)}&language=${encodeURIComponent(lang)}&uselang=${encodeURIComponent(lang)}&limit=5&format=json`;
      const searchData = asRec5(await fetcher(searchUrl));
      for (const hit of asArr2(searchData.search)) {
        const id = asRec5(hit).id;
        if (typeof id === "string" && /^Q\d+$/.test(id) && !qidEvidence.has(id)) {
          qidEvidence.set(id, "search");
        }
      }
    }
  }
  const ids = [...qidEvidence.keys()].slice(0, 6);
  if (ids.length === 0) return [];
  const detailUrl = `${API}?action=wbgetentities&ids=${encodeURIComponent(ids.join("|"))}&props=labels|descriptions|claims|sitelinks&languages=${encodeURIComponent(`${lang}|en`)}&format=json`;
  const detailData = asRec5(await fetcher(detailUrl));
  const entities = asRec5(detailData.entities);
  const linkedQids = [];
  const rawEntities = [];
  for (const id of ids) {
    const entity = asRec5(entities[id]);
    if ("missing" in entity || !entity.id) continue;
    const claims = asRec5(entity.claims);
    const makerIds = [
      ...entityIds(claims, "P50", 3),
      ...entityIds(claims, "P170", 3),
      ...entityIds(claims, "P287", 3),
      ...entityIds(claims, "P57", 2)
    ].filter((v, idx, arr) => arr.indexOf(v) === idx).slice(0, 4);
    const publisherId = entityIds(claims, "P123", 1)[0];
    const nationalityIds = entityIds(claims, "P27", 2);
    const heldInId = entityIds(claims, "P195", 1)[0];
    linkedQids.push(...makerIds, ...nationalityIds);
    if (publisherId) linkedQids.push(publisherId);
    if (heldInId) linkedQids.push(heldInId);
    rawEntities.push({ id, entity, makerIds, publisherId, nationalityIds, heldInId });
  }
  const labels = await fetchLabels(fetcher, linkedQids, lang);
  const enriched = await Promise.all(
    rawEntities.map(async ({ id, entity, makerIds, publisherId, nationalityIds, heldInId }, idx) => {
      const claims = asRec5(entity.claims);
      const title = pickLangText(asRec5(entity.labels), lang) || id;
      const description = pickLangText(asRec5(entity.descriptions), lang);
      const { kind, immovable } = classifyEntity(claims, description);
      const born = firstYear(claims, "P569");
      const died = firstYear(claims, "P570");
      const year = firstYear(claims, "P577") ?? firstYear(claims, "P571");
      const coords = immovable ? firstCoordinates(claims) : void 0;
      const makers = makerIds.map((q) => labels.get(q)).filter((v) => Boolean(v));
      const publisher = publisherId ? labels.get(publisherId) : void 0;
      const nationalities = nationalityIds.map((q) => labels.get(q)).filter((v) => Boolean(v));
      const heldIn = heldInId ? labels.get(heldInId) : void 0;
      const isbn = (firstString(claims, "P212") ?? firstString(claims, "P957"))?.replace(/[^0-9Xx]/g, "").toUpperCase();
      const doi = firstString(claims, "P356");
      const ulanId = firstString(claims, "P245");
      const tgnId = firstString(claims, "P1667");
      const wp = wikipediaSitelink(asRec5(entity.sitelinks), lang);
      const wikidataUrl = `https://www.wikidata.org/wiki/${id}`;
      const bios = [];
      let thumbnail;
      let sourceLabel = "Wikidata";
      let secondaryUrl = wp?.url;
      let secondaryLabel = wp ? "Wikipedia" : void 0;
      if (idx < 3) {
        const [gettyRes, wpRes] = await Promise.all([
          includeGetty && ulanId ? fetchGettyBio(fetcher, "ulan", ulanId) : includeGetty && tgnId ? fetchGettyBio(fetcher, "tgn", tgnId) : Promise.resolve(null),
          wp ? fetchWikipediaSummary(fetcher, wp.lang, wp.title, wp.url) : Promise.resolve(null)
        ]);
        if (wpRes?.thumbnail) thumbnail = wpRes.thumbnail;
        if (gettyRes) {
          sourceLabel = `${gettyRes.bio.label} \xB7 Wikidata`;
          secondaryUrl = gettyRes.url;
          secondaryLabel = gettyRes.label;
        }
        if (gettyRes && wpRes) {
          if (gettyRes.bio.text.length >= 90) bios.push(gettyRes.bio, wpRes.bio);
          else bios.push(wpRes.bio, gettyRes.bio);
        } else if (gettyRes) {
          bios.push(gettyRes.bio);
        } else if (wpRes) {
          bios.push(wpRes.bio);
        }
      }
      const candidate = {
        id: `wikidata:${id}`,
        source: "wikidata",
        sourceLabel,
        evidence: qidEvidence.get(id) ?? "search",
        kind,
        title,
        description,
        thumbnail,
        bios,
        wikidata: id,
        born: kind === "person" ? born : void 0,
        died: kind === "person" ? died : void 0,
        year: kind === "person" ? void 0 : year,
        nationality: nationalities.length > 0 ? nationalities.join(", ") : void 0,
        coordinates: coords,
        makers: makers.length > 0 ? makers : void 0,
        publisher,
        heldIn,
        isbn: isbn || void 0,
        doi: doi || void 0,
        url: wp?.url ?? wikidataUrl,
        sourceUrl: wikidataUrl,
        secondaryUrl,
        secondaryLabel,
        wikipediaUrl: wp?.url
      };
      return candidate;
    })
  );
  return enriched;
}

// src/providers/find.ts
function normalize(text) {
  return text.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function titleScore(query, title) {
  const q = normalize(query);
  const t = normalize(title);
  if (!q || !t) return 0;
  if (q === t) return 40;
  if (t.startsWith(q) || q.startsWith(t)) return 24;
  const qWords = new Set(q.split(" ").filter((w) => w.length > 1));
  const tWords = new Set(t.split(" ").filter((w) => w.length > 1));
  if (qWords.size === 0 || tWords.size === 0) return 0;
  let shared = 0;
  for (const w of qWords) if (tWords.has(w)) shared++;
  return Math.round(shared / Math.max(qWords.size, tWords.size) * 20);
}
function rankCandidates(candidates, query, subject) {
  const makerTokens = subject.makers.map(normalize).filter(Boolean);
  const score = (c) => {
    let s = 0;
    if (c.evidence === "exact-id") s += 100;
    else if (c.evidence === "wikipedia") s += 75;
    s += titleScore(query, c.title);
    if (subject.kind !== "other" && c.kind === subject.kind) s += 18;
    if (subject.kind === "person" && c.source === "wikidata" && c.kind === "person") s += 12;
    if (subject.kind === "work" && c.source === "museums") s += 10;
    if ((subject.kind === "book" || subject.isbn) && c.kind === "book") s += 10;
    if ((subject.kind === "article" || subject.doi) && c.kind === "article") s += 10;
    if (makerTokens.length > 0 && c.makers?.length) {
      const cMakers = c.makers.map(normalize);
      if (makerTokens.some((m) => cMakers.some((cm) => cm.includes(m) || m.includes(cm)))) {
        s += 16;
      }
    }
    if (c.bios.length > 0) s += 6;
    if (c.wikidata) s += 4;
    if (c.born !== void 0 || c.year !== void 0) s += 3;
    if (c.coordinates) s += 2;
    if (c.isbn || c.doi) s += 2;
    return s;
  };
  return [...candidates].sort((a, b) => score(b) - score(a));
}
async function findAll(fetcher, query, subject, options) {
  const tasks = [];
  if (options.sources.wikidata) {
    tasks.push({
      id: "wikidata",
      run: searchWikidata(fetcher, query, subject, options.lang, options.isCustomQuery, options.sources.getty)
    });
  }
  if (options.sources.museums) {
    tasks.push({ id: "museums", run: searchMuseums(fetcher, query, subject, options.isCustomQuery) });
  }
  if (options.sources.openlibrary) {
    tasks.push({ id: "openlibrary", run: searchOpenLibrary(fetcher, query, subject, options.isCustomQuery) });
  }
  if (options.sources.crossref) {
    tasks.push({ id: "crossref", run: searchCrossref(fetcher, query, subject, options.isCustomQuery) });
  }
  const settled = await Promise.allSettled(tasks.map((t) => t.run));
  const candidates = [];
  const failed = [];
  const seen = /* @__PURE__ */ new Set();
  settled.forEach((res, idx) => {
    if (res.status === "rejected") {
      failed.push(tasks[idx].id);
      return;
    }
    for (const c of res.value) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      candidates.push(c);
    }
  });
  return {
    candidates: rankCandidates(candidates, query, subject),
    failed
  };
}

// src/record.ts
var ROLES = [
  "type",
  "wikidata",
  "born",
  "died",
  "year",
  "dateLabel",
  "nationality",
  "coordinates",
  "makers",
  "publisher",
  "heldIn",
  "isbn",
  "doi",
  "url"
];
function isEmpty(value) {
  if (value === void 0 || value === null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0 || value.every(isEmpty);
  return false;
}
function normalizeComparable(value) {
  if (Array.isArray(value)) return JSON.stringify(value.map((item) => normalizeComparable(item)));
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    return value.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, target, alias) => (alias ?? target.split("/").pop() ?? target).trim()).trim().toLowerCase();
  }
  if (typeof value === "boolean") return String(value);
  return "";
}
function valuesEqual(a, b) {
  if (isEmpty(a) && isEmpty(b)) return true;
  if (typeof b === "number" && !isEmpty(a)) return Number(a) === b;
  if (typeof a === "number" && !isEmpty(b)) return Number(b) === a;
  if (Array.isArray(b) || Array.isArray(a)) {
    const arrA = Array.isArray(a) ? a : isEmpty(a) ? [] : [a];
    const arrB = Array.isArray(b) ? b : isEmpty(b) ? [] : [b];
    if (arrA.length !== arrB.length) return false;
    return arrB.every((item, i) => normalizeComparable(arrA[i]) === normalizeComparable(item));
  }
  return normalizeComparable(a) === normalizeComparable(b);
}
function formatFactValue(value) {
  if (isEmpty(value)) return "\u2014";
  if (Array.isArray(value)) return value.map((v) => String(v)).join(", ");
  return String(value);
}
function formatYearLabel(year) {
  return year < 0 ? `${Math.abs(year)} BCE` : String(year);
}
function proposedValues(c, opts) {
  const out = {};
  if (c.kind !== "other") out.type = c.kind;
  if (c.wikidata) out.wikidata = c.wikidata;
  if (c.kind === "person") {
    if (c.born !== void 0) out.born = c.born;
    if (c.died !== void 0) out.died = c.died;
    if (c.dateLabel) out.dateLabel = c.dateLabel;
    else if (c.born !== void 0 && c.died !== void 0) {
      out.dateLabel = `${formatYearLabel(c.born)}\u2013${formatYearLabel(c.died)}`;
    } else if (c.born !== void 0) {
      out.dateLabel = `b. ${formatYearLabel(c.born)}`;
    }
    if (c.nationality) out.nationality = c.nationality;
  } else {
    if (c.year !== void 0) out.year = c.year;
    if (c.dateLabel) out.dateLabel = c.dateLabel;
  }
  if (c.coordinates && (c.kind === "place" || c.kind === "work" || c.kind === "organisation")) {
    out.coordinates = [c.coordinates[0], c.coordinates[1]];
  }
  if (c.makers?.length) {
    out.makers = opts.linkMakers ? c.makers.map((m) => `[[${m}]]`) : [...c.makers];
  }
  if (c.publisher) out.publisher = c.publisher;
  if (c.heldIn) out.heldIn = c.heldIn;
  if (c.isbn) out.isbn = c.isbn;
  if (c.doi) out.doi = c.doi;
  if (c.url) out.url = c.url;
  return out;
}
function planChanges(frontmatter, mapping, values, replace = /* @__PURE__ */ new Set(), skip = /* @__PURE__ */ new Set()) {
  const fm = frontmatter ?? {};
  const changes = [];
  for (const role of ROLES) {
    const field = mapping[role];
    const proposed = values[role];
    if (!field?.enabled || !field.property || proposed === void 0 || isEmpty(proposed)) continue;
    const current = fm[field.property];
    let action;
    if (isEmpty(current)) action = skip.has(role) ? "skip" : "add";
    else if (valuesEqual(current, proposed)) action = "same";
    else action = replace.has(role) ? "replace" : "keep";
    changes.push({ role, property: field.property, current, proposed, action });
  }
  return changes;
}
function cloneValue(v) {
  return Array.isArray(v) ? [...v] : v;
}
function applyChanges(fm, changes) {
  const applied = {};
  const skipped = [];
  for (const ch of changes) {
    if (ch.action !== "add" && ch.action !== "replace") continue;
    const hasOwn = Object.prototype.hasOwnProperty.call(fm, ch.property);
    const live = hasOwn ? fm[ch.property] : void 0;
    if (ch.action === "add" && !isEmpty(live)) {
      if (!valuesEqual(live, ch.proposed)) skipped.push(ch.property);
      continue;
    }
    if (ch.action === "replace" && !valuesEqual(live, ch.current)) {
      skipped.push(ch.property);
      continue;
    }
    applied[ch.property] = {
      previous: hasOwn ? cloneValue(live) : void 0,
      written: cloneValue(ch.proposed)
    };
    fm[ch.property] = cloneValue(ch.proposed);
  }
  return { applied, skipped };
}
function restore(fm, applied) {
  const restored = [];
  const skipped = [];
  for (const [key, entry] of Object.entries(applied)) {
    const live = Object.prototype.hasOwnProperty.call(fm, key) ? fm[key] : void 0;
    if (!valuesEqual(live, entry.written)) {
      skipped.push(key);
      continue;
    }
    if (entry.previous === void 0) delete fm[key];
    else fm[key] = cloneValue(entry.previous);
    restored.push(key);
  }
  return { restored, skipped };
}
var FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
function stripHtmlComments(s) {
  return s.replace(/<!--[\s\S]*?-->/g, "").trim();
}
function findSectionRange(text, heading) {
  const target = (heading.trim() || "About").toLowerCase();
  const fmMatch = FRONTMATTER.exec(text);
  const bodyOffset = fmMatch ? fmMatch[0].length : 0;
  const lines = text.slice(bodyOffset).split(/\r?\n/);
  const offsets = [];
  let cursor = bodyOffset;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const start = cursor;
    const end = start + line.length;
    offsets.push({ start, end, line });
    const rest = text.slice(end);
    const nl = rest.startsWith("\r\n") ? 2 : rest.startsWith("\n") ? 1 : 0;
    cursor = end + nl;
  }
  let fenceChar = "";
  let fenceLen = 0;
  let foundLevel = 0;
  let headingEnd = -1;
  for (let i = 0; i < offsets.length; i++) {
    const { start, end, line } = offsets[i];
    const fence = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const marker = fence[1];
      if (!fenceChar) {
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen && /^[ \t]{0,3}(?:`{3,}|~{3,})[ \t]*$/.test(line)) {
        fenceChar = "";
        fenceLen = 0;
      }
      continue;
    }
    if (fenceChar) continue;
    const h = /^(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line);
    if (!h) continue;
    const level = h[1].length;
    const title = h[2].trim().toLowerCase();
    if (foundLevel > 0) {
      if (level <= foundLevel) {
        return {
          headingEnd,
          sectionEnd: start,
          level: foundLevel,
          content: text.slice(headingEnd, start)
        };
      }
    } else if ((level === 2 || level === 3) && title === target) {
      foundLevel = level;
      headingEnd = end;
    }
  }
  if (foundLevel > 0) {
    return {
      headingEnd,
      sectionEnd: text.length,
      level: foundLevel,
      content: text.slice(headingEnd)
    };
  }
  return null;
}
function hasAuthoredBio(text, heading = "About") {
  const sec = findSectionRange(text, heading);
  if (sec) return stripHtmlComments(sec.content).length > 0;
  const fm = FRONTMATTER.exec(text);
  const body = text.slice(fm ? fm[0].length : 0);
  const proseOnly = stripHtmlComments(body).replace(/^#{1,6}\s+.*$/gm, "").replace(/^!?\[\[[^\]]+\]\]$/gm, "").replace(/^\^[a-z0-9-]+$/gim, "").trim();
  return proseOnly.length > 0;
}
function placeBio(text, bioText, heading = "About", replace = false) {
  const cleanBio = bioText.trim();
  if (!cleanBio) return text;
  const sec = findSectionRange(text, heading);
  if (sec) {
    const existingProse = stripHtmlComments(sec.content);
    if (!replace && existingProse.length > 0) return text;
    const preservedComments = !replace ? (sec.content.match(/<!--[\s\S]*?-->/g) ?? []).map((c) => c.trim()).filter(Boolean) : [];
    const before = text.slice(0, sec.headingEnd);
    const after = text.slice(sec.sectionEnd).replace(/^\s*/, "");
    const inner = preservedComments.length > 0 ? `${preservedComments.join("\n")}

${cleanBio}` : cleanBio;
    return after ? `${before}

${inner}

${after}` : `${before}

${inner}
`;
  }
  if (!replace && hasAuthoredBio(text, heading)) return text;
  const cleanHeading = heading.trim() || "About";
  const fm = FRONTMATTER.exec(text);
  const head = fm ? fm[0].replace(/\s*$/, "\n") : "";
  const body = text.slice(fm ? fm[0].length : 0).replace(/^\s*/, "");
  const block = `## ${cleanHeading}

${cleanBio}`;
  if (!body) return head ? `${head}
${block}
` : `${block}
`;
  return head ? `${head}
${block}

${body}` : `${block}

${body}`;
}
function formatCitation(c, chosenBio) {
  const parts = [];
  if (c.makers?.length) {
    const authors = c.makers.length > 3 ? `${c.makers.slice(0, 3).join(", ")} et al.` : c.makers.join(", ");
    parts.push(`${authors}.`);
  }
  if (c.kind === "article") {
    parts.push(`\u201C${c.title}.\u201D`);
    if (c.container) parts.push(`*${c.container}*,`);
  } else if (c.kind === "book" || c.kind === "work") {
    parts.push(`*${c.title}*.`);
  } else {
    parts.push(`${c.title}.`);
  }
  const pubParts = [];
  if (c.publisher) pubParts.push(c.publisher);
  else if (c.heldIn) pubParts.push(c.heldIn);
  if (c.year !== void 0) pubParts.push(formatYearLabel(c.year));
  else if (c.dateLabel) pubParts.push(c.dateLabel);
  if (pubParts.length > 0) parts.push(`${pubParts.join(", ")}.`);
  if (c.isbn) parts.push(`ISBN ${c.isbn}.`);
  if (c.doi) parts.push(`DOI: ${c.doi}.`);
  const linkEntries = [];
  const addLink = (label, url) => {
    if (!url || linkEntries.some((e) => e.url === url)) return;
    linkEntries.push({ label, url });
  };
  const primaryLabel = c.source === "wikidata" && c.wikidata ? `Wikidata ${c.wikidata}` : c.sourceLabel;
  addLink(primaryLabel, c.sourceUrl);
  if (chosenBio?.url) {
    addLink(chosenBio.label, chosenBio.url);
  } else if (c.secondaryUrl && c.secondaryLabel) {
    addLink(c.secondaryLabel, c.secondaryUrl);
  } else if (c.wikipediaUrl) {
    addLink("Wikipedia", c.wikipediaUrl);
  }
  parts.push(linkEntries.map((e) => `[${e.label}](${e.url})`).join(" \xB7 "));
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
function sectionContainsLink(sectionContent, citation, url) {
  if (sectionContent.includes(citation)) return true;
  if (!url) return false;
  const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\]\\(${escaped}\\)|(?:^|[\\s<(])${escaped}(?:$|[\\s>),.;])`).test(sectionContent);
}
function placeCitation(text, citation, sourceUrl, heading = "Sources") {
  if (!citation.trim()) return text;
  const bullet = `- ${citation}`;
  const sec = findSectionRange(text, heading);
  if (sec) {
    if (sectionContainsLink(sec.content, citation, sourceUrl)) return text;
    const before = text.slice(0, sec.sectionEnd).replace(/\s*$/, "");
    const after = text.slice(sec.sectionEnd).replace(/^\s*/, "");
    return after ? `${before}
${bullet}

${after}` : `${before}
${bullet}
`;
  }
  const cleanHeading = heading.trim() || "Sources";
  const trimmed = text.replace(/\s*$/, "");
  return `${trimmed}

## ${cleanHeading}

${bullet}
`;
}

// src/settings-tab.ts
var import_obsidian2 = require("obsidian");

// src/types.ts
var SOURCE_IDS = ["wikidata", "getty", "museums", "openlibrary", "crossref"];
var SOURCE_INFO = {
  wikidata: { name: "Wikidata and Wikipedia", desc: "People, places, works, dates, coordinates, lead bios and QIDs." },
  getty: { name: "Getty ULAN and TGN", desc: "Artist and place records linked from Wikidata." },
  museums: { name: "Museums (The Met and Art Institute of Chicago)", desc: "Artwork dates, makers, holding institutions and catalogue notes." },
  openlibrary: { name: "Open Library", desc: "Books, authors, publishers, publication years and ISBNs." },
  crossref: { name: "Crossref", desc: "Articles, essays, books, publishers and DOIs." }
};

// src/settings.ts
var ROLE_LABELS = {
  type: "Type (person, place, work\u2026)",
  wikidata: "Wikidata ID",
  born: "Born (year)",
  died: "Died (year)",
  year: "Year",
  dateLabel: "Display date label",
  nationality: "Nationality",
  coordinates: "Coordinates (WGS84)",
  makers: "Makers / authors",
  publisher: "Publisher",
  heldIn: "Holding institution",
  isbn: "ISBN",
  doi: "DOI",
  url: "Source URL"
};
var PRESETS = {
  atlas: {
    type: { property: "type", enabled: true },
    wikidata: { property: "wikidata", enabled: true },
    born: { property: "born", enabled: true },
    died: { property: "died", enabled: true },
    year: { property: "year", enabled: true },
    dateLabel: { property: "date label", enabled: true },
    nationality: { property: "nationality", enabled: true },
    coordinates: { property: "coordinates", enabled: true },
    makers: { property: "makers", enabled: true },
    publisher: { property: "publisher", enabled: false },
    heldIn: { property: "held in", enabled: true },
    isbn: { property: "isbn", enabled: false },
    doi: { property: "doi", enabled: false },
    url: { property: "url", enabled: true }
  },
  generic: {
    type: { property: "type", enabled: true },
    wikidata: { property: "wikidata", enabled: true },
    born: { property: "born", enabled: true },
    died: { property: "died", enabled: true },
    year: { property: "year", enabled: true },
    dateLabel: { property: "date", enabled: false },
    nationality: { property: "nationality", enabled: true },
    coordinates: { property: "coordinates", enabled: true },
    makers: { property: "author", enabled: true },
    publisher: { property: "publisher", enabled: true },
    heldIn: { property: "collection", enabled: true },
    isbn: { property: "isbn", enabled: true },
    doi: { property: "doi", enabled: true },
    url: { property: "url", enabled: true }
  }
};
var DEFAULT_SETTINGS = {
  preset: "generic",
  mapping: PRESETS.generic,
  language: "en",
  linkMakers: false,
  insertBio: true,
  bioHeading: "About",
  appendCitation: true,
  citationHeading: "Sources",
  sources: {
    wikidata: true,
    getty: true,
    museums: true,
    openlibrary: true,
    crossref: true
  }
};
var asObj = (v) => v && typeof v === "object" ? v : {};
function clean(value, fallback, max = 60) {
  return typeof value === "string" ? value.replace(/[\n\r\t]/g, " ").trim().slice(0, max) : fallback;
}
function normalizeSettings(raw) {
  const d = asObj(raw);
  const preset = d.preset === "atlas" ? "atlas" : "generic";
  const base = PRESETS[preset];
  const rawMap = asObj(d.mapping);
  const mapping = {};
  for (const role of ROLES) {
    const entry = asObj(rawMap[role]);
    mapping[role] = {
      property: clean(entry.property, base[role].property) || base[role].property,
      enabled: typeof entry.enabled === "boolean" ? entry.enabled : base[role].enabled
    };
  }
  const lang = clean(d.language, "en", 12).toLowerCase();
  const rawSources = asObj(d.sources);
  const sources = Object.fromEntries(
    SOURCE_IDS.map((id) => [id, typeof rawSources[id] === "boolean" ? rawSources[id] : true])
  );
  return {
    preset,
    mapping,
    language: /^[a-z-]{2,12}$/.test(lang) ? lang : "en",
    linkMakers: typeof d.linkMakers === "boolean" ? d.linkMakers : preset === "atlas",
    insertBio: typeof d.insertBio === "boolean" ? d.insertBio : true,
    bioHeading: clean(d.bioHeading, "About", 60) || "About",
    appendCitation: typeof d.appendCitation === "boolean" ? d.appendCitation : true,
    citationHeading: clean(d.citationHeading, "Sources", 60) || "Sources",
    sources
  };
}
function applyPreset(settings, preset) {
  const mapping = {};
  for (const role of ROLES) mapping[role] = { ...PRESETS[preset][role] };
  return {
    ...settings,
    preset,
    mapping,
    linkMakers: preset === "atlas"
  };
}

// src/settings-tab.ts
var ArchivoSettingTab = class extends import_obsidian2.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  getSettingDefinitions() {
    const s = () => this.plugin.settings;
    return [
      {
        name: "Preset",
        desc: "Sets property names and formatting defaults. Choose Atlas for the Atlas vault schema.",
        control: { type: "dropdown", key: "preset", options: { generic: "Generic", atlas: "Atlas" } }
      },
      {
        type: "group",
        heading: "Sources",
        items: [
          ...SOURCE_IDS.map((id) => ({
            name: SOURCE_INFO[id].name,
            desc: SOURCE_INFO[id].desc,
            control: { type: "toggle", key: `src.${id}` }
          })),
          {
            name: "Language",
            desc: "Preferred Wikidata and Wikipedia language code, such as en, sv, de or ja.",
            control: { type: "text", key: "language" }
          }
        ]
      },
      {
        type: "group",
        heading: "Bio and citations",
        items: [
          {
            name: "Include a bio by default",
            desc: "Select the bio when the note has room for one under About.",
            control: { type: "toggle", key: "insertBio" }
          },
          {
            name: "Bio heading",
            desc: "Heading under which bios are inserted (created if missing).",
            control: { type: "text", key: "bioHeading" },
            visible: () => s().insertBio
          },
          {
            name: "Append citation by default",
            desc: "Add a formatted citation bullet with its source link when applying facts.",
            control: { type: "toggle", key: "appendCitation" }
          },
          {
            name: "Citation heading",
            desc: "Heading under which citations are appended (created at the end of the note if missing).",
            control: { type: "text", key: "citationHeading" },
            visible: () => s().appendCitation
          },
          {
            name: "Link makers to notes",
            desc: "Format author and maker names as [[name]] links instead of plain text.",
            control: { type: "toggle", key: "linkMakers" }
          }
        ]
      },
      {
        type: "group",
        heading: "Properties",
        items: ROLES.map((role) => ({
          name: ROLE_LABELS[role],
          control: { type: "toggle", key: `on.${role}` }
        }))
      },
      {
        type: "group",
        heading: "Property names",
        items: ROLES.map((role) => ({
          name: ROLE_LABELS[role],
          control: { type: "text", key: `prop.${role}` },
          visible: () => s().mapping[role].enabled
        }))
      }
    ];
  }
  getControlValue(key) {
    const s = this.plugin.settings;
    const [kind, rest] = key.split(".");
    if (kind === "on" && rest) return s.mapping[rest].enabled;
    if (kind === "prop" && rest) return s.mapping[rest].property;
    if (kind === "src" && rest) return s.sources[rest];
    return s[key];
  }
  async setControlValue(key, value) {
    const s = this.plugin.settings;
    const [kind, rest] = key.split(".");
    if (key === "preset") {
      this.plugin.settings = applyPreset(s, value);
    } else if (kind === "on" && rest) {
      s.mapping[rest].enabled = value === true;
    } else if (kind === "prop" && rest) {
      if (typeof value === "string" && value.trim()) s.mapping[rest].property = value.trim();
    } else if (kind === "src" && rest) {
      s.sources[rest] = value === true;
    } else {
      this.plugin.settings = normalizeSettings({ ...s, [key]: value });
    }
    await this.plugin.saveSettings();
    if (key === "preset" || key === "insertBio" || key === "appendCitation" || kind === "on") this.update();
  }
};

// src/ui/archivo-modal.ts
var import_obsidian3 = require("obsidian");
var KIND_LABELS = {
  person: "Person",
  place: "Place",
  work: "Work",
  book: "Book",
  article: "Article",
  organisation: "Organisation",
  other: "Record"
};
function candidateSubtitle(c) {
  const kind = KIND_LABELS[c.kind];
  const raw = (c.description || c.sourceLabel).trim();
  if (!raw) return kind;
  const stripped = raw.replace(new RegExp(`^${kind}(?:\\s+by)?\\s*[:\\-\xB7]?\\s*`, "i"), "").trim();
  return stripped ? `${kind} \xB7 ${stripped}` : kind;
}
function yearText(c) {
  if (c.kind === "person") {
    if (c.born !== void 0 && c.died !== void 0) {
      return `${formatYearLabel(c.born)}\u2013${formatYearLabel(c.died)}`;
    }
    if (c.born !== void 0) return `b. ${formatYearLabel(c.born)}`;
  }
  if (c.year !== void 0) return formatYearLabel(c.year);
  return c.dateLabel ?? "";
}
var ArchivoModal = class extends import_obsidian3.Modal {
  constructor(app, plugin, file, queue) {
    super(app);
    this.plugin = plugin;
    this.queue = queue && queue.length > 0 ? queue : [];
    this.currentFile = this.queue[0] ?? file;
    this.subject = plugin.subject(this.currentFile);
    this.includeCitation = plugin.settings.appendCitation;
  }
  queue;
  queueIndex = 0;
  currentFile;
  subject;
  noteHasBio = false;
  batchStripEl;
  batchProgressEl;
  batchPathEl;
  batchAutoBtn;
  queryInput;
  bodyEl;
  listEl;
  detailEl;
  skipBtn;
  copyBtn;
  applyBtn;
  candidates = [];
  failedSources = [];
  selectedIndex = 0;
  bioIndex = 0;
  includeBio = false;
  includeCitation;
  replaceRoles = /* @__PURE__ */ new Set();
  skipRoles = /* @__PURE__ */ new Set();
  searchGen = 0;
  searchTimer;
  loading = false;
  busyAuto = false;
  cancelAuto = false;
  closed = false;
  onOpen() {
    this.modalEl.addClass("archivo-modal");
    const { contentEl } = this;
    contentEl.empty();
    this.batchStripEl = contentEl.createDiv({ cls: "archivo-batch-strip" });
    const batchLeft = this.batchStripEl.createDiv({ cls: "archivo-batch-left" });
    this.batchProgressEl = batchLeft.createSpan({ cls: "archivo-batch-progress" });
    this.batchPathEl = batchLeft.createSpan({ cls: "archivo-batch-path" });
    this.batchAutoBtn = this.batchStripEl.createEl("button", {
      cls: "archivo-text-action",
      attr: { type: "button" }
    });
    this.batchAutoBtn.addEventListener("click", () => {
      if (this.busyAuto) {
        this.cancelAuto = true;
        this.batchAutoBtn.disabled = true;
        this.batchAutoBtn.textContent = "Stopping\u2026";
      } else {
        void this.runBatchAutoFill();
      }
    });
    const head = contentEl.createDiv({ cls: "archivo-head" });
    this.queryInput = head.createEl("input", {
      cls: "archivo-query",
      attr: {
        type: "search",
        placeholder: "Name, title, Wikidata ID, ISBN or DOI",
        "aria-label": "Search reference records"
      }
    });
    this.bodyEl = contentEl.createDiv({ cls: "archivo-body is-single" });
    this.listEl = this.bodyEl.createDiv({
      cls: "archivo-list",
      attr: { role: "listbox", "aria-label": "Matching records" }
    });
    this.detailEl = this.bodyEl.createDiv({ cls: "archivo-detail" });
    const foot = contentEl.createDiv({ cls: "archivo-foot" });
    this.skipBtn = foot.createEl("button", {
      cls: "archivo-text-action",
      text: "Skip",
      attr: { type: "button" }
    });
    this.copyBtn = foot.createEl("button", {
      cls: "archivo-text-action",
      text: "Copy citation",
      attr: { type: "button" }
    });
    this.applyBtn = foot.createEl("button", {
      cls: "archivo-primary-btn mod-cta",
      text: "Add to note",
      attr: { type: "button" }
    });
    this.skipBtn.addEventListener("click", () => void this.advanceQueue());
    this.copyBtn.addEventListener("click", () => void this.copyCitation());
    this.applyBtn.addEventListener("click", () => void this.applySelected());
    this.queryInput.addEventListener("input", () => {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => void this.runSearch(this.queryInput.value, true), 320);
    });
    this.queryInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        window.clearTimeout(this.searchTimer);
        void this.runSearch(this.queryInput.value, this.queryInput.value.trim() !== this.subject.title);
      }
    });
    this.modalEl.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        if (this.candidates.length <= 1) return;
        event.preventDefault();
        this.selectIndex(Math.min(this.candidates.length - 1, this.selectedIndex + 1));
      } else if (event.key === "ArrowUp") {
        if (this.candidates.length <= 1) return;
        event.preventDefault();
        this.selectIndex(Math.max(0, this.selectedIndex - 1));
      } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void this.applySelected();
      }
    });
    void this.loadFile(this.currentFile);
  }
  onClose() {
    this.closed = true;
    this.cancelAuto = true;
    window.clearTimeout(this.searchTimer);
    this.contentEl.empty();
  }
  inBatchMode() {
    return this.queue.length > 0;
  }
  selected() {
    return this.candidates[this.selectedIndex];
  }
  activeBio(c) {
    if (!c || c.bios.length === 0) return void 0;
    return c.bios[this.bioIndex] ?? c.bios[0];
  }
  async loadFile(file) {
    this.currentFile = file;
    this.subject = this.plugin.subject(file);
    const content = await this.app.vault.cachedRead(file);
    this.noteHasBio = hasAuthoredBio(content, this.plugin.settings.bioHeading);
    this.queryInput.value = this.subject.title;
    this.includeCitation = this.plugin.settings.appendCitation;
    this.renderBatchStrip();
    await this.runSearch(this.subject.title, false);
  }
  renderBatchStrip() {
    if (!this.inBatchMode()) {
      this.batchStripEl.hidden = true;
      this.skipBtn.hidden = true;
      return;
    }
    this.batchStripEl.hidden = false;
    this.skipBtn.hidden = false;
    this.batchProgressEl.textContent = `${this.queueIndex + 1} of ${this.queue.length}`;
    this.batchPathEl.textContent = this.currentFile.path.replace(/\.md$/i, "");
    const withIds = this.remainingFilesWithIdentifiers();
    if (this.busyAuto) {
      this.batchAutoBtn.hidden = false;
      this.batchAutoBtn.disabled = this.cancelAuto;
      this.batchAutoBtn.textContent = this.cancelAuto ? "Stopping\u2026" : "Stop";
    } else if (withIds.length > 0) {
      this.batchAutoBtn.hidden = false;
      this.batchAutoBtn.disabled = false;
      this.batchAutoBtn.textContent = `Look up ${withIds.length} ${withIds.length === 1 ? "note" : "notes"} with identifiers`;
    } else {
      this.batchAutoBtn.hidden = true;
    }
  }
  remainingFilesWithIdentifiers() {
    return this.queue.slice(this.queueIndex).filter((file) => {
      const s = this.plugin.subject(file);
      return Boolean(s.wikidata || s.wikipediaTitle || s.isbn || s.doi);
    });
  }
  async runBatchAutoFill() {
    if (this.busyAuto) return;
    const targets = this.remainingFilesWithIdentifiers();
    if (targets.length === 0) return;
    this.busyAuto = true;
    this.cancelAuto = false;
    this.renderBatchStrip();
    const completed = /* @__PURE__ */ new Set();
    let updated = 0;
    let unchanged = 0;
    let unresolved = 0;
    let processed = 0;
    for (let i = 0; i < targets.length; i++) {
      if (this.cancelAuto || this.closed) break;
      const file = targets[i];
      this.batchProgressEl.textContent = `Looking up ${i + 1} of ${targets.length}`;
      this.batchPathEl.textContent = file.path.replace(/\.md$/i, "");
      const outcome = await this.plugin.quickFillSilent(file);
      processed++;
      if (outcome === "updated") {
        updated++;
        completed.add(file);
      } else if (outcome === "unchanged") {
        unchanged++;
        completed.add(file);
      } else {
        unresolved++;
      }
      if (i < targets.length - 1 && !this.cancelAuto && !this.closed) {
        await new Promise((resolve) => window.setTimeout(resolve, 300));
      }
    }
    const wasStopped = this.cancelAuto && processed < targets.length;
    this.busyAuto = false;
    this.cancelAuto = false;
    const parts = [];
    if (updated > 0) parts.push(`updated ${updated}`);
    if (unchanged > 0) parts.push(`${unchanged} unchanged`);
    if (unresolved > 0) parts.push(`${unresolved} need review`);
    const prefix = wasStopped ? `Stopped (${processed}/${targets.length})` : "Batch lookup";
    new import_obsidian3.Notice(`${prefix}: ${parts.length > 0 ? parts.join(" \xB7 ") : "nothing changed"}.`);
    if (this.closed) return;
    const nextIdx = this.queue.findIndex((f, i) => i >= this.queueIndex && !completed.has(f));
    if (nextIdx >= 0) {
      this.queueIndex = nextIdx;
      await this.loadFile(this.queue[this.queueIndex]);
    } else {
      this.close();
    }
  }
  selectIndex(index) {
    if (index === this.selectedIndex && this.candidates.length > 0) return;
    this.selectedIndex = index;
    this.bioIndex = 0;
    this.replaceRoles.clear();
    this.skipRoles.clear();
    const cand = this.selected();
    this.includeBio = this.plugin.settings.insertBio && Boolean(cand?.bios.length) && !this.noteHasBio;
    this.renderAll();
  }
  renderSkeleton() {
    this.detailEl.empty();
    const hero = this.detailEl.createDiv({ cls: "archivo-grid-row archivo-skel-hero", attr: { "aria-busy": "true", "aria-label": "Loading reference record" } });
    hero.createDiv({ cls: "archivo-skel archivo-skel-thumb" });
    const bioCol = hero.createDiv({ cls: "archivo-skel-col" });
    bioCol.createDiv({ cls: "archivo-skel archivo-skel-line is-short" });
    bioCol.createDiv({ cls: "archivo-skel archivo-skel-line is-full" });
    bioCol.createDiv({ cls: "archivo-skel archivo-skel-line is-wide" });
    bioCol.createDiv({ cls: "archivo-skel archivo-skel-line is-mid" });
    const ledger = this.detailEl.createDiv({ cls: "archivo-ledger" });
    const widths = ["is-sm", "is-sm", "is-mid", "is-wide"];
    for (const w of widths) {
      const row = ledger.createDiv({ cls: "archivo-grid-row archivo-skel-row" });
      row.createDiv({ cls: "archivo-skel archivo-skel-key" });
      row.createDiv({ cls: `archivo-skel archivo-skel-val ${w}` });
    }
  }
  async runSearch(query, isCustomQuery) {
    const gen = ++this.searchGen;
    this.loading = true;
    this.failedSources = [];
    this.bodyEl.addClass("is-single");
    this.listEl.empty();
    this.renderSkeleton();
    this.renderFooter();
    try {
      const result = await findAll(fetchJson, query, this.subject, {
        lang: this.plugin.settings.language,
        sources: this.plugin.settings.sources,
        isCustomQuery
      });
      if (gen !== this.searchGen) return;
      this.loading = false;
      this.candidates = result.candidates.slice(0, 6);
      this.failedSources = result.failed;
      this.selectedIndex = 0;
      this.bioIndex = 0;
      this.replaceRoles.clear();
      this.skipRoles.clear();
      const first2 = this.selected();
      this.includeBio = this.plugin.settings.insertBio && Boolean(first2?.bios.length) && !this.noteHasBio;
      this.renderAll();
    } catch (err) {
      if (gen !== this.searchGen) return;
      this.loading = false;
      console.error("Archivo", err);
      this.candidates = [];
      this.bodyEl.addClass("is-single");
      this.listEl.empty();
      this.detailEl.empty();
      this.detailEl.createDiv({ cls: "archivo-empty", text: "Could not reach reference sources. Check your connection and try again." });
      this.renderFooter();
    }
  }
  renderAll() {
    this.bodyEl.toggleClass("is-single", this.candidates.length <= 1);
    this.renderList();
    this.renderDetail();
    this.renderFooter();
  }
  renderList() {
    this.listEl.empty();
    if (this.candidates.length <= 1) return;
    this.candidates.forEach((c, idx) => {
      const selected = idx === this.selectedIndex;
      const row = this.listEl.createEl("button", {
        cls: `archivo-row${selected ? " is-selected" : ""}`,
        attr: { type: "button", role: "option", "aria-selected": String(selected) }
      });
      const top = row.createDiv({ cls: "archivo-row-top" });
      top.createSpan({ cls: "archivo-row-title", text: c.title });
      const yr = yearText(c);
      if (yr) top.createSpan({ cls: "archivo-row-year", text: yr });
      row.createDiv({ cls: "archivo-row-sub", text: candidateSubtitle(c) });
      row.addEventListener("click", () => this.selectIndex(idx));
    });
    if (this.failedSources.length > 0) {
      const names = this.failedSources.map((id) => SOURCE_INFO[id].name).join(", ");
      this.listEl.createDiv({ cls: "archivo-source-warn", text: `Unavailable: ${names}` });
    }
  }
  currentPlan() {
    const c = this.selected();
    if (!c) return [];
    return this.plugin.plan(this.currentFile, c, this.replaceRoles, this.skipRoles);
  }
  renderDetail() {
    this.detailEl.empty();
    const c = this.selected();
    if (!c) {
      this.detailEl.createDiv({ cls: "archivo-empty", text: "No matching records found. Try another name, Wikidata ID, ISBN or DOI." });
      return;
    }
    const bio = this.activeBio(c);
    if (bio || c.thumbnail || c.description) {
      const hero = this.detailEl.createDiv({ cls: "archivo-grid-row archivo-hero" });
      const leftSlot = hero.createDiv({ cls: "archivo-left-slot" });
      const kindLabel = KIND_LABELS[c.kind];
      if (c.thumbnail) {
        const thumb = leftSlot.createEl("img", {
          cls: "archivo-thumb",
          attr: { src: c.thumbnail, alt: c.title, loading: "lazy", decoding: "async" }
        });
        const caption = leftSlot.createDiv({ cls: "archivo-kind-label", text: kindLabel });
        thumb.addEventListener("error", () => {
          thumb.remove();
          caption.addClass("is-solo");
        });
      } else {
        leftSlot.createDiv({ cls: "archivo-kind-label is-solo", text: kindLabel });
      }
      const bioCol = hero.createDiv({ cls: "archivo-bio" });
      if (bio) {
        const bar = bioCol.createDiv({ cls: "archivo-bio-bar" });
        if (c.bios.length > 1) {
          const tabs = bar.createDiv({ cls: "archivo-tabs", attr: { role: "tablist" } });
          c.bios.forEach((b, i) => {
            const tab = tabs.createEl("button", {
              cls: `archivo-tab${i === this.bioIndex ? " is-active" : ""}`,
              text: b.label,
              attr: { type: "button", role: "tab", "aria-selected": String(i === this.bioIndex) }
            });
            tab.addEventListener("click", () => {
              this.bioIndex = i;
              this.renderDetail();
            });
          });
        } else {
          bar.createSpan({ cls: "archivo-meta", text: bio.label });
        }
        if (this.noteHasBio) {
          const repBtn = bar.createEl("button", {
            cls: `archivo-replace-btn${this.includeBio ? " is-overwrite" : ""}`,
            text: this.includeBio ? `Replacing ${this.plugin.settings.bioHeading}` : `Replace existing ${this.plugin.settings.bioHeading}`,
            attr: { type: "button", "aria-pressed": String(this.includeBio) }
          });
          repBtn.addEventListener("click", () => {
            this.includeBio = !this.includeBio;
            this.renderDetail();
            this.renderFooter();
          });
        } else {
          const skipBioBtn = bar.createEl("button", {
            cls: `archivo-row-toggle${this.includeBio ? "" : " is-visible"}`,
            text: this.includeBio ? "\xD7" : "Restore",
            attr: { type: "button", "aria-label": this.includeBio ? "Skip bio" : "Include bio" }
          });
          skipBioBtn.addEventListener("click", () => {
            this.includeBio = !this.includeBio;
            this.renderDetail();
            this.renderFooter();
          });
        }
        bioCol.createDiv({
          cls: `archivo-bio-text${this.includeBio ? "" : " is-dim"}`,
          text: bio.text
        });
        bioCol.createDiv({ cls: "archivo-meta", text: bio.licence });
      } else if (c.description) {
        bioCol.createDiv({ cls: "archivo-bio-text", text: c.description });
        bioCol.createDiv({ cls: "archivo-meta", text: c.sourceLabel });
      }
    }
    const actionable = this.currentPlan().filter((ch) => ch.action !== "same");
    if (actionable.length > 0) {
      const ledger = this.detailEl.createDiv({ cls: "archivo-ledger" });
      for (const ch of actionable) {
        this.renderLedgerRow(ledger, ch);
      }
    }
    const sourceRow = this.detailEl.createDiv({
      cls: `archivo-grid-row archivo-source-row${this.includeCitation ? "" : " is-skip"}`
    });
    sourceRow.createSpan({ cls: "archivo-ledger-key", text: "source" });
    const sourceMain = sourceRow.createDiv({ cls: "archivo-source-main" });
    const links = sourceMain.createDiv({ cls: "archivo-source-links" });
    links.createEl("a", {
      text: c.source === "wikidata" && c.wikidata ? `Wikidata ${c.wikidata}` : c.sourceLabel,
      href: c.sourceUrl,
      attr: { target: "_blank", rel: "noopener" }
    });
    if (c.secondaryUrl && c.secondaryLabel && c.secondaryUrl !== c.sourceUrl) {
      links.createSpan({ cls: "archivo-meta", text: " \xB7 " });
      links.createEl("a", {
        text: c.secondaryLabel,
        href: c.secondaryUrl,
        attr: { target: "_blank", rel: "noopener" }
      });
    }
    if (c.wikipediaUrl && c.wikipediaUrl !== c.sourceUrl && c.wikipediaUrl !== c.secondaryUrl) {
      links.createSpan({ cls: "archivo-meta", text: " \xB7 " });
      links.createEl("a", {
        text: "Wikipedia",
        href: c.wikipediaUrl,
        attr: { target: "_blank", rel: "noopener" }
      });
    }
    const citeToggle = sourceMain.createEl("button", {
      cls: `archivo-row-toggle${this.includeCitation ? "" : " is-visible"}`,
      text: this.includeCitation ? "\xD7" : "Restore",
      attr: { type: "button", "aria-label": this.includeCitation ? "Skip citation" : "Include citation" }
    });
    citeToggle.addEventListener("click", () => {
      this.includeCitation = !this.includeCitation;
      this.renderDetail();
      this.renderFooter();
    });
  }
  renderLedgerRow(parent, ch) {
    const row = parent.createDiv({ cls: `archivo-grid-row archivo-ledger-row is-${ch.action}` });
    row.createSpan({ cls: "archivo-ledger-key", text: ch.property });
    const right = row.createDiv({ cls: "archivo-ledger-right" });
    const val = right.createSpan({ cls: "archivo-ledger-val" });
    if (ch.action === "keep" || ch.action === "replace") {
      val.createSpan({ cls: "archivo-old", text: formatFactValue(ch.current) });
      val.createSpan({ cls: "archivo-arrow", text: " \u2192 " });
      val.createSpan({ text: formatFactValue(ch.proposed) });
    } else {
      val.textContent = formatFactValue(ch.proposed);
    }
    if (ch.action === "add" || ch.action === "skip") {
      const btn = right.createEl("button", {
        cls: `archivo-row-toggle${ch.action === "skip" ? " is-visible" : ""}`,
        text: ch.action === "skip" ? "Restore" : "\xD7",
        attr: {
          type: "button",
          "aria-label": ch.action === "skip" ? `Include ${ch.property}` : `Skip ${ch.property}`
        }
      });
      btn.addEventListener("click", () => {
        if (ch.action === "add") this.skipRoles.add(ch.role);
        else this.skipRoles.delete(ch.role);
        this.renderDetail();
        this.renderFooter();
      });
    } else {
      const btn = right.createEl("button", {
        cls: `archivo-replace-btn${ch.action === "replace" ? " is-overwrite" : ""}`,
        text: ch.action === "replace" ? "Replacing" : "Replace",
        attr: { type: "button", "aria-pressed": String(ch.action === "replace") }
      });
      btn.addEventListener("click", () => {
        if (ch.action === "replace") this.replaceRoles.delete(ch.role);
        else this.replaceRoles.add(ch.role);
        this.renderDetail();
        this.renderFooter();
      });
    }
  }
  renderFooter() {
    const c = this.selected();
    if (this.loading || !c) {
      this.copyBtn.disabled = true;
      this.applyBtn.disabled = true;
      return;
    }
    const plan = this.currentPlan();
    const writes = plan.filter((ch) => ch.action === "add" || ch.action === "replace").length;
    const bio = this.includeBio ? this.activeBio(c) : void 0;
    const hasWork = writes > 0 || Boolean(bio) || this.includeCitation;
    this.copyBtn.disabled = false;
    this.applyBtn.textContent = this.inBatchMode() ? "Add and continue" : "Add to note";
    this.applyBtn.disabled = !hasWork;
  }
  async copyCitation() {
    const c = this.selected();
    if (!c) return;
    const bio = this.includeBio ? this.activeBio(c) : void 0;
    await navigator.clipboard.writeText(formatCitation(c, bio));
    new import_obsidian3.Notice("Citation copied.");
  }
  async applySelected() {
    const c = this.selected();
    if (!c || this.applyBtn.disabled) return;
    const bio = this.includeBio ? this.activeBio(c) : void 0;
    await this.plugin.commit(this.currentFile, c, {
      replace: this.replaceRoles,
      skip: this.skipRoles,
      chosenBio: bio,
      replaceBio: this.noteHasBio && this.includeBio,
      appendCitation: this.includeCitation
    });
    if (this.inBatchMode()) {
      await this.advanceQueue();
    } else {
      this.close();
    }
  }
  async advanceQueue() {
    this.queueIndex++;
    if (this.queueIndex < this.queue.length) {
      await this.loadFile(this.queue[this.queueIndex]);
    } else {
      this.close();
      new import_obsidian3.Notice("Folder review complete.");
    }
  }
};

// src/main.ts
function uniqueDirectMatch(candidates) {
  const direct = candidates.filter((c) => c.evidence === "exact-id" || c.evidence === "wikipedia");
  return direct.length === 1 ? direct[0] : void 0;
}
var ArchivoPlugin = class extends import_obsidian4.Plugin {
  settings = DEFAULT_SETTINGS;
  async onload() {
    this.settings = normalizeSettings(await this.loadData());
    this.addCommand({
      id: "find",
      name: "Find facts and bio for this note",
      checkCallback: (checking) => this.withNote(checking, (file) => this.openFind(file))
    });
    this.addCommand({
      id: "quick-fill",
      name: "Quick fill empty facts for this note",
      checkCallback: (checking) => this.withNote(checking, (file) => void this.quickFill(file))
    });
    this.addCommand({
      id: "add-bio",
      name: "Add bio for this note",
      checkCallback: (checking) => this.withNote(checking, (file) => void this.addBioOnly(file))
    });
    this.addCommand({
      id: "batch-folder",
      name: "Review incomplete notes in this folder",
      checkCallback: (checking) => this.withNote(checking, (file) => void this.openBatchFolder(file))
    });
    this.addSettingTab(new ArchivoSettingTab(this.app, this));
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  withNote(checking, run) {
    const file = this.app.workspace.getActiveFile();
    if (!file || file.extension !== "md") return false;
    if (!checking) run(file);
    return true;
  }
  frontmatter(file) {
    return this.app.metadataCache.getFileCache(file)?.frontmatter;
  }
  subject(file) {
    const m = this.settings.mapping;
    return subjectFrom(file.basename, this.frontmatter(file), {
      wikidata: m.wikidata.property,
      isbn: m.isbn.property,
      doi: m.doi.property,
      makers: m.makers.property
    });
  }
  editorFor(file) {
    const view = this.app.workspace.getActiveViewOfType(import_obsidian4.MarkdownView);
    return view?.file?.path === file.path ? view.editor : void 0;
  }
  openFind(file) {
    new ArchivoModal(this.app, this, file).open();
  }
  async openBatchFolder(activeFile) {
    const parent = activeFile.parent;
    if (!parent) {
      this.openFind(activeFile);
      return;
    }
    const mdFiles = parent.children.filter((child) => child instanceof import_obsidian4.TFile && child.extension === "md").sort((a, b) => a.basename.localeCompare(b.basename));
    const incomplete = [];
    const wikidataProp = this.settings.mapping.wikidata.property;
    for (const file of mdFiles) {
      const fm = this.frontmatter(file);
      const hasId = !isEmpty(fm?.[wikidataProp]);
      const content = await this.app.vault.cachedRead(file);
      const hasBio = hasAuthoredBio(content, this.settings.bioHeading);
      if (!hasId || !hasBio) incomplete.push(file);
    }
    if (incomplete.length === 0) {
      new import_obsidian4.Notice("Every note in this folder already has a Wikidata ID and text.");
      return;
    }
    new ArchivoModal(this.app, this, incomplete[0], incomplete).open();
  }
  plan(file, candidate, replace = /* @__PURE__ */ new Set(), skip = /* @__PURE__ */ new Set()) {
    const values = proposedValues(candidate, { linkMakers: this.settings.linkMakers });
    return planChanges(this.frontmatter(file), this.settings.mapping, values, replace, skip);
  }
  /**
   * Unattended bio insertion requires a unique direct identifier match (Wikidata ID,
   * Wikipedia URL, ISBN or DOI) so Archivo never guesses on ambiguous names.
   */
  async addBioOnly(file) {
    const content = await this.app.vault.cachedRead(file);
    if (hasAuthoredBio(content, this.settings.bioHeading)) {
      new import_obsidian4.Notice(`This note already has text under ${this.settings.bioHeading}. Use find facts and bio to replace it.`);
      return;
    }
    const subject = this.subject(file);
    if (!subject.wikidata && !subject.wikipediaTitle && !subject.isbn && !subject.doi) {
      new import_obsidian4.Notice("No identifier found on this note. Opening Archivo to confirm the right subject\u2026");
      this.openFind(file);
      return;
    }
    const loading = new import_obsidian4.Notice("Looking up bio\u2026", 0);
    try {
      const { candidates } = await findAll(fetchJson, subject.title, subject, {
        lang: this.settings.language,
        sources: this.settings.sources,
        isCustomQuery: false
      });
      loading.hide();
      const direct = uniqueDirectMatch(candidates);
      if (!direct || !direct.bios[0]) {
        new import_obsidian4.Notice("No unique direct match with a bio found. Opening Archivo\u2026");
        this.openFind(file);
        return;
      }
      await this.commit(file, direct, {
        replace: /* @__PURE__ */ new Set(),
        skip: new Set(ROLES),
        chosenBio: direct.bios[0],
        replaceBio: false,
        appendCitation: this.settings.appendCitation
      });
    } catch (err) {
      loading.hide();
      console.error("Archivo", err);
      new import_obsidian4.Notice("Archivo could not reach its sources. Check your connection and try again.");
    }
  }
  async quickFill(file) {
    const subject = this.subject(file);
    if (!subject.wikidata && !subject.wikipediaTitle && !subject.isbn && !subject.doi) {
      new import_obsidian4.Notice("No Wikidata ID, Wikipedia link, ISBN or DOI on this note. Opening Archivo\u2026");
      this.openFind(file);
      return;
    }
    const loading = new import_obsidian4.Notice("Looking up reference record\u2026", 0);
    try {
      const { candidates } = await findAll(fetchJson, subject.title, subject, {
        lang: this.settings.language,
        sources: this.settings.sources,
        isCustomQuery: false
      });
      loading.hide();
      const best = uniqueDirectMatch(candidates);
      if (!best) {
        new import_obsidian4.Notice("No unique direct match found. Opening Archivo\u2026");
        this.openFind(file);
        return;
      }
      const content = await this.app.vault.cachedRead(file);
      const chosenBio = this.settings.insertBio && !hasAuthoredBio(content, this.settings.bioHeading) ? best.bios[0] : void 0;
      await this.commit(file, best, {
        replace: /* @__PURE__ */ new Set(),
        skip: /* @__PURE__ */ new Set(),
        chosenBio,
        replaceBio: false,
        appendCitation: this.settings.appendCitation
      });
    } catch (err) {
      loading.hide();
      console.error("Archivo", err);
      new import_obsidian4.Notice("Archivo could not reach its sources. Check your connection and try again.");
    }
  }
  /** Unattended exact-ID fill used by folder batch lookup. Returns honest status so failures remain in queue. */
  async quickFillSilent(file) {
    const subject = this.subject(file);
    if (!subject.wikidata && !subject.wikipediaTitle && !subject.isbn && !subject.doi) return "unresolved";
    try {
      const { candidates } = await findAll(fetchJson, subject.title, subject, {
        lang: this.settings.language,
        sources: this.settings.sources,
        isCustomQuery: false
      });
      const best = uniqueDirectMatch(candidates);
      if (!best) return "unresolved";
      const content = await this.app.vault.cachedRead(file);
      const chosenBio = this.settings.insertBio && !hasAuthoredBio(content, this.settings.bioHeading) ? best.bios[0] : void 0;
      const changed = await this.commit(
        file,
        best,
        {
          replace: /* @__PURE__ */ new Set(),
          skip: /* @__PURE__ */ new Set(),
          chosenBio,
          replaceBio: false,
          appendCitation: this.settings.appendCitation
        },
        true
      );
      return changed ? "updated" : "unchanged";
    } catch {
      return "unresolved";
    }
  }
  async commit(file, candidate, opts, silent = false) {
    const changes = this.plan(file, candidate, opts.replace, opts.skip);
    const activeChanges = changes.filter((ch) => ch.action === "add" || ch.action === "replace");
    const undo = { file, applied: {}, bodyBefore: "", bodyAfter: "" };
    let skippedProps = [];
    if (activeChanges.length > 0) {
      await this.app.fileManager.processFrontMatter(file, (fm) => {
        const res = applyChanges(fm, activeChanges);
        undo.applied = res.applied;
        skippedProps = res.skipped;
      });
    }
    const appliedCount = Object.keys(undo.applied).length;
    let bodyChanged = false;
    let bioAdded = false;
    let cited = false;
    if (opts.chosenBio || opts.appendCitation) {
      const citation = opts.appendCitation ? formatCitation(candidate, opts.chosenBio) : "";
      const citeUrl = opts.chosenBio?.url ?? candidate.sourceUrl;
      await this.app.vault.process(file, (text) => {
        let next = text;
        if (opts.chosenBio) {
          const withBio = placeBio(next, opts.chosenBio.text, this.settings.bioHeading, opts.replaceBio === true);
          if (withBio !== next) {
            next = withBio;
            bioAdded = true;
          }
        }
        if (citation) {
          const withCite = placeCitation(next, citation, citeUrl, this.settings.citationHeading);
          if (withCite !== next) {
            next = withCite;
            cited = true;
          }
        }
        if (next !== text) {
          undo.bodyBefore = text;
          undo.bodyAfter = next;
          bodyChanged = true;
        }
        return next;
      });
    }
    const changed = appliedCount > 0 || bodyChanged;
    if (silent) return changed;
    if (!changed) {
      new import_obsidian4.Notice(
        skippedProps.length > 0 ? `Nothing changed. Skipped ${skippedProps.join(", ")} because the note changed since preview.` : "Nothing new to add."
      );
      return false;
    }
    const parts = [];
    if (appliedCount > 0) parts.push(`${appliedCount} ${appliedCount === 1 ? "fact" : "facts"}`);
    if (bioAdded) parts.push("bio");
    if (cited) parts.push("citation");
    const conflictNote = skippedProps.length > 0 ? ` Skipped changed ${skippedProps.join(", ")}.` : "";
    const frag = createFragment((f) => {
      f.createSpan({ text: `Updated ${file.basename} (${parts.join(", ")}).${conflictNote} ` });
      const btn = f.createEl("button", { text: "Undo", cls: "archivo-undo" });
      btn.addEventListener("click", () => void this.undo(undo));
    });
    new import_obsidian4.Notice(frag, 8e3);
    return true;
  }
  async undo(u) {
    let bodyRestored = false;
    let bodySkipped = false;
    if (u.bodyAfter) {
      const editor = this.editorFor(u.file);
      if (editor) {
        if (editor.getValue() === u.bodyAfter) {
          editor.setValue(u.bodyBefore);
          bodyRestored = true;
        } else {
          bodySkipped = true;
        }
      } else {
        await this.app.vault.process(u.file, (text) => {
          if (text === u.bodyAfter) {
            bodyRestored = true;
            return u.bodyBefore;
          }
          bodySkipped = true;
          return text;
        });
      }
    }
    let restoredProps = [];
    let skippedProps = [];
    if (Object.keys(u.applied).length > 0) {
      await this.app.fileManager.processFrontMatter(u.file, (fm) => {
        const res = restore(fm, u.applied);
        restoredProps = res.restored;
        skippedProps = res.skipped;
      });
    }
    const anythingRestored = bodyRestored || restoredProps.length > 0;
    const anythingSkipped = bodySkipped || skippedProps.length > 0;
    if (!anythingRestored && anythingSkipped) {
      new import_obsidian4.Notice("Nothing undone because the note changed after Archivo edited it.");
    } else if (anythingSkipped) {
      const reasons = [];
      if (skippedProps.length > 0) reasons.push(`kept edited ${skippedProps.join(", ")}`);
      if (bodySkipped) reasons.push("kept edited note body");
      new import_obsidian4.Notice(`Partially undone (${reasons.join("; ")}).`);
    } else {
      new import_obsidian4.Notice("Undone.");
    }
  }
};
