// After `next build`: the static export writes route-segment payloads as out/<route>/__next.<seg>/<file>.txt, but the
// client router requests out/<route>/__next.<seg>.<file>.txt; copy each one to the requested name so prefetches work.
import { copyFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const OUT = "out";
let copied = 0;

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name === "_next") continue;
      walk(path);
    } else if (path.split(sep).some((part) => part.startsWith("__next.")) && !name.startsWith("__next.")) {
      const parts = relative(OUT, path).split(sep);
      const i = parts.findIndex((p) => p.startsWith("__next."));
      const flat = join(OUT, ...parts.slice(0, i), parts.slice(i).join("."));
      copyFileSync(path, flat);
      copied++;
    }
  }
}

walk(OUT);
console.log(`flatten-segments: ${copied} segment files`);
