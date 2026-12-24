// Merges the app shell (public/) and the heavy static files (static/: games in 1/,
// tools/, gameIcons/) into worker/dist, which is what gets uploaded to Cloudflare.
// Mirrors server.js: it serves STATIC_DIR first, then public/.
//
// Also bundles split-manifest.json next to index.js (files over 25 MiB were cut into
// .partNNN files by deploy/split-static.mjs; index.js glues them back together).
//
// Run from the worker/ folder (which sits next to server.js):  node build.mjs
// Override locations with env vars:  PUBLIC_DIR=... STATIC_DIR=... SPLIT_MANIFEST=... node build.mjs

import { listExternal } from "./external.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(here, "..");

const publicDir = path.resolve(process.env.PUBLIC_DIR || path.join(serverDir, "public"));
const staticCandidates = [
  process.env.STATIC_DIR,
  path.join(serverDir, "..", "static"), // server.js default: ../static
  path.join(serverDir, "static"),
].filter(Boolean).map((p) => path.resolve(p));
const staticDir = staticCandidates.find((p) => fs.existsSync(p));

if (!fs.existsSync(publicDir)) {
  console.error(`Can't find ${publicDir}. Run this from the worker/ folder next to server.js, or set PUBLIC_DIR.`);
  process.exit(1);
}

const dist = path.join(here, "dist");
// Game files may be put into dist/ by hand (dist/1 is gitignored), so a rebuild must never delete them.
// Everything else is cleared and copied again.
const KEEP = new Set(["1", "tools", "gameIcons"]);
fs.mkdirSync(dist, { recursive: true });
for (const name of fs.readdirSync(dist)) {
  if (!KEEP.has(name)) fs.rmSync(path.join(dist, name), { recursive: true, force: true });
}

const SKIP_NAMES = new Set([".DS_Store", "node_modules", ".git", "Thumbs.db"]);
// Rewriting every game on every build is what takes minutes, above all on a hard drive. Copies keep
// the source's modified time, so a file whose size and time still match is left alone.
let copied = 0, unchanged = 0;
function isSame(src, dest) {
  const a = fs.statSync(src);
  if (a.isDirectory()) return false;
  const b = fs.statSync(dest, { throwIfNoEntry: false });
  const same = !!b && a.size === b.size && Math.abs(a.mtimeMs - b.mtimeMs) < 2000;
  if (same) unchanged++; else copied++;
  return same;
}
function copyTree(from, label, skipRelDirs = []) {
  const started = Date.now();
  copied = unchanged = 0;
  fs.cpSync(from, dist, {
    recursive: true,
    force: true,
    preserveTimestamps: true,
    filter: (src, dest) => {
      const rel = path.relative(from, src).split(path.sep).join("/");
      if (SKIP_NAMES.has(path.basename(src))) return false;
      if (skipRelDirs.includes(rel)) return false; // runtime upload folders live on the server
      return !isSame(src, dest);
    },
  });
  console.log(`  + ${label}: ${from} (${copied} copied, ${unchanged} unchanged, ${((Date.now() - started) / 1000).toFixed(1)} s)`);
}

console.log("Building worker/dist");
// public/uploads holds files users upload while the site runs (chat images, avatars when no S3);
// those stay on the server and are reached through the Worker's proxy fallback.
// screenlink.html and js/screenlink-ui.js are Tier 6 only. They ARE in dist, but wrangler.toml lists
// them under assets.run_worker_first so Cloudflare runs index.js before serving them, and index.js
// only hands them out after asking the server whether the visitor is Tier 6.
copyTree(publicDir, "public", ["uploads"]);
if (staticDir) copyTree(staticDir, "static");
else console.log("  no static/ folder: using the game files already in dist/");
for (const name of KEEP) {
  if (!fs.existsSync(path.join(dist, name))) console.warn(`  ! dist/${name} is missing, so /${name}/ will NOT load from this site`);
}

// ---- split files ------------------------------------------------------------
// index.js imports ./split-manifest.json, so it must exist next to it. Look for the one
// written by deploy/split-static.mjs and copy it here.
const manifestDst = path.join(here, "split-manifest.json");
const manifestCandidates = [
  process.env.SPLIT_MANIFEST,
  manifestDst,
  path.join(serverDir, "..", "deploy", "split-manifest.json"), // seal-x/deploy
  staticDir && path.join(staticDir, "..", "deploy", "split-manifest.json"),
].filter(Boolean).map((p) => path.resolve(p));
const manifestSrc = manifestCandidates.find((p) => fs.existsSync(p));

let splitManifest = {};
if (manifestSrc) {
  if (manifestSrc !== manifestDst) fs.copyFileSync(manifestSrc, manifestDst);
  splitManifest = JSON.parse(fs.readFileSync(manifestDst, "utf8"));
  console.log(`  + split manifest: ${manifestSrc} (${Object.keys(splitManifest).length} split files)`);
} else {
  fs.writeFileSync(manifestDst, "{}\n");
  console.warn("  ! no split-manifest.json found (tried: " + manifestCandidates.join(", ") + ") - any game file that was split into parts will NOT load");
}

// Every part named in the manifest has to be in dist, and the original must not be (a
// leftover original is over 25 MiB and would shadow the parts).
let splitOk = 0;
for (const [key, entry] of Object.entries(splitManifest)) {
  const segs = key.split("/").filter(Boolean);
  const dir = path.join(dist, ...segs.slice(0, -1));
  const missing = entry.parts.filter((p) => !fs.existsSync(path.join(dir, p.name)));
  if (missing.length) {
    console.warn(`  ! ${key}: ${missing.length} of ${entry.parts.length} part(s) missing from dist (e.g. ${missing[0].name}) - this file will fail to load`);
    continue;
  }
  if (fs.existsSync(path.join(dist, ...segs))) {
    console.warn(`  ! ${key}: the original file is still in dist next to its parts - run deploy/split-static.mjs split first`);
    continue;
  }
  splitOk++;
}
if (Object.keys(splitManifest).length) console.log(`  split files with all parts present: ${splitOk}/${Object.keys(splitManifest).length}`);

const sizes = {}; // "/path" -> bytes, reused for the offline file list
let files = 0, biggest = { size: 0, file: "" };
(function walk(d, rel) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p, rel + "/" + e.name);
    else {
      files++;
      const s = fs.statSync(p).size;
      sizes[rel + "/" + e.name] = s;
      if (s > biggest.size) biggest = { size: s, file: path.relative(dist, p) };
    }
  }
})(dist, "");

console.log(`Done: ${files} files in dist (largest: ${biggest.file}, ${(biggest.size / 1048576).toFixed(1)} MiB)`);
// ---- offline file list -------------------------------------------------------
// storage.html reads this to know what to download and how big it is.
const offline = {};
const NOT_OFFLINE = /^\/(uploads|scramjet|uv|libcurl[^/]*|baremux|baremod|epoxy|controller)\/|^\/(gust|proxy|screenlink)\.html$|^\/js\/screenlink-ui\.js$|\/\.|\/_(headers|redirects)$|^\/offline-(manifest|external)\.json$/;
const parts = new Set();
for (const [key, entry] of Object.entries(splitManifest)) {
  const full = "/" + key.split("/").filter(Boolean).join("/");
  const dir = full.slice(0, full.lastIndexOf("/") + 1);
  entry.parts.forEach((p) => parts.add(dir + p.name));
  if (entry.parts.every((p) => fs.existsSync(path.join(dist, dir, p.name)))) offline[full] = entry.size;
}
for (const [r, s] of Object.entries(sizes)) if (!parts.has(r)) offline[r] = s;
// loose archives at the site root aren't part of the site (game files live under /1/ and /tools/)
for (const r of Object.keys(offline)) if (NOT_OFFLINE.test(r) || /^\/[^/]+\.zip$/.test(r)) delete offline[r];
fs.writeFileSync(path.join(dist, "offline-manifest.json"), JSON.stringify(offline));
console.log(`  + offline file list: ${Object.keys(offline).length} files`);
const external = await listExternal(dist);
fs.writeFileSync(path.join(dist, "offline-external.json"), JSON.stringify(external.out));
fs.writeFileSync(path.join(here, "offline-problems.txt"), external.problems.join("\n"));
console.log(`  + CDN files for offline use: ${Object.keys(external.out.files).length} across ${Object.keys(external.out.games).length} games (${external.problems.length} problems, see worker/offline-problems.txt)`);

if (files > 20000) console.warn("  ! Over 20,000 files: Workers Free will reject this. Workers Paid allows 100,000 (Wrangler >= 4.34).");
if (biggest.size > 25 * 1048576) console.warn("  ! A file is over 25 MiB, which Cloudflare rejects. Run deploy/split-static.mjs split (or move it to R2/Supabase / shrink it).");
