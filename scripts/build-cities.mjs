// Builds the offline reverse-geocoding table (GeoNames, CC BY 4.0) shipped with the app.
import fs from "node:fs";
import { createRequire } from "node:module";
const cities = createRequire(import.meta.url)("all-the-cities");
const skip = new Set(["PPLX", "PPLQ", "PPLH", "PPLW", "PPLCH"]);
const out = { n: [], c: [], x: [], y: [], p: [], a: [] };
for (const c of cities) {
  if (skip.has(c.featureCode)) continue;
  const [lng, lat] = c.loc.coordinates;
  out.n.push(c.name); out.c.push(c.country);
  out.x.push(Math.round(lng * 1e4)); out.y.push(Math.round(lat * 1e4)); out.p.push(c.population); out.a.push(c.adminCode);
}
fs.writeFileSync(new URL("../public/geo/cities.json", import.meta.url), JSON.stringify(out));
console.log(out.n.length, "cities");
