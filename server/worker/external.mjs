// Lists the CDN files each game/tool loads, so storage.html can download them for offline use.
// The games point at GitHub repos (through jsDelivr and its mirrors), so GitHub's tree API
// can name every file in a game's folder, with sizes. Set GITHUB_TOKEN if you hit the rate limit.
import fs from "node:fs";
import path from "node:path";

const URL_RE = /https?:\/\/(?:(?:cdn|fastly|testingcf|gcore)\.jsdelivr\.net\/gh|raw\.githubusercontent\.com|raw\.githack\.com|rawcdn\.githack\.com|cdn\.statically\.io\/gh)\/[^"'`\s<>()\\?#]+/g;

export function parse(url) {
  const u = new URL(url);
  const seg = u.pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (/jsdelivr|statically/.test(u.hostname)) {
    seg.shift(); // "gh"
    const [owner, repoRef, ...rest] = seg;
    if (!owner || !repoRef) return null;
    const [repo, ref] = repoRef.split("@");
    return { owner, repo, ref: ref || "HEAD", path: rest.join("/") };
  }
  const [owner, repo, ...rest] = seg;
  if (rest[0] === "refs") rest.splice(0, 2);
  const ref = rest.shift();
  return owner && repo && ref ? { owner, repo: repo.split("@")[0], ref, path: rest.join("/") } : null;
}

// which repo files one reference stands for
export function match(tree, wanted) {
  const p = wanted.replace(/\/+$/, "");
  if (!p) return []; // never pull in a whole repo
  if (tree.has(p)) {
    // the file itself, plus split pieces (name.part1, name.2, ...)
    return [...tree.keys()].filter((f) => f === p || (f.startsWith(p) && /^\.(part)?\d+$/.test(f.slice(p.length))));
  }
  const inside = [...tree.keys()].filter((f) => f.startsWith(p + "/"));
  if (inside.length) return inside;
  // a name cut short at a space or quote: take the files that start with it
  return p.includes("/") ? [...tree.keys()].filter((f) => f.startsWith(p)) : [];
}

function* sources(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* sources(p);
    else if (/\.(html?|js|json)$/i.test(e.name) && fs.statSync(p).size < 2 * 1024 * 1024) yield p;
  }
}

// EmulatorJS keeps every console's core in one shared folder (260+ MB). Only take the core
// each game's console uses (both builds, for browsers with and without WebGL2).
const CORES = {
  atari2600: "stella2014", atari5200: "a5200", atari7800: "prosystem", gb: "gambatte", gba: "mgba", jaguar: "virtualjaguar",
  n64: "mupen64plus_next parallel_n64", nds: "melonds", nes: "fceumm", psx: "pcsx_rearmed", segacd: "genesis_plus_gx",
  segagg: "genesis_plus_gx", segamd: "genesis_plus_gx", segams: "smsplus", snes: "snes9x", arcade: "fbneo", vb: "beetle_vb",
};
export function coresFor(text) {
  const names = [...text.matchAll(/(?:EJS_core|\bcore)["']?\s*[:=]\s*["'](\w+)["']/gi)].map((m) => m[1].toLowerCase());
  return new Set(names.flatMap((n) => (CORES[n] || n).split(" ")));
}
export function neededFile(file, cores) {
  const m = /(?:^|\/)cores\/(?:reports\/)?([^/]+?)(?:(-thread)?(?:-legacy)?-wasm\.data|\.json)$/.exec(file);
  return !m || m[1] === "cores" || (!m[2] && cores.has(m[1]));
}

async function githubTree({ owner, repo, ref }) {
  const headers = { "User-Agent": "seal-build", Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (body.truncated) console.warn(`  ! ${owner}/${repo} is too big to list fully; some games may be incomplete.`);
  return new Map(body.tree.filter((t) => t.type === "blob").map((t) => [t.path, t.size]));
}

export async function listExternal(dist, getTree = githubTree) {
  const out = { files: {}, games: {} }, trees = new Map(), problems = [];
  for (const root of ["1", "tools"]) {
    const base = path.join(dist, root);
    if (!fs.existsSync(base)) continue;
    for (const game of fs.readdirSync(base, { withFileTypes: true })) {
      if (!game.isDirectory()) continue;
      const keys = new Set();
      const texts = [...sources(path.join(base, game.name))].map((f) => fs.readFileSync(f, "utf8"));
      const cores = coresFor(texts.join("\n"));
      for (const text of texts) {
        for (const url of new Set(text.match(URL_RE) || [])) {
          if (url.includes("${")) { problems.push(`${game.name}: address is built while running (${url})`); continue; }
          const ref = parse(url);
          if (!ref) continue;
          const id = `${ref.owner}/${ref.repo}@${ref.ref}`;
          if (!trees.has(id)) trees.set(id, getTree(ref).catch((e) => { console.warn(`  ! could not list ${id}: ${e.message}`); return null; }));
          const tree = await trees.get(id);
          if (!tree) { problems.push(`${game.name}: could not list ${id}`); continue; }
          const found = match(tree, ref.path).filter((f) => !/(^|\/)\./.test(f) && neededFile(f, cores));
          if (!found.length) problems.push(`${game.name}: nothing found for ${url}`);
          for (const f of found) {
            const key = `/__cdn/gh/${ref.owner.toLowerCase()}/${ref.repo.toLowerCase()}/${f}`;
            out.files[key] = [tree.get(f), ref.ref];
            keys.add(key);
          }
        }
      }
      if ([...keys].some((k) => k.includes("/emulator/")) && !cores.size) problems.push(`${game.name}: could not tell which emulator core it needs`);
      if (keys.size) out.games[`/${root}/${game.name}/`] = [...keys];
    }
  }
  return { out, problems };
}
