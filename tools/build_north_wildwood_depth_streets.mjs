// Regenerate the local street index with node tools/build_north_wildwood_depth_streets.mjs.
// The map already ships these NJOGIS centerlines for exports. Only the projected
// geometry and connected cross streets are needed for an immediate, offline tap.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const source = new URL("../assets/roads/north-wildwood-road-centerlines.geojson", import.meta.url);
const asset = new URL("../assets/point-depth-forecast.js", import.meta.url);
const start = "  // BEGIN generated depth streets";
const end = "  // END generated depth streets";
const project = ([lng,lat]) => [Math.round((lng+74.8)*866300), Math.round((lat-39)*1110170)];
const baseName = name => name.replace(/^(?:North|East|West) /, "").replace(/^Olde /, "Old ");
const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);

// Omit redundant bends only within one decimeter of the original trace.
// Never drop a junction or the endpoints of a clipped road.
function simplify(points) {
  if (points.length <= 2) return points;
  const [x,y] = points[0], dx = points.at(-1)[0]-x, dy = points.at(-1)[1]-y;
  const squared = dx*dx+dy*dy;
  let worst = 1, split = 0;
  for (let i=1; i<points.length-1; i++) {
    const a = points[i][0]-x, b = points[i][1]-y;
    const t = squared ? Math.min(1,Math.max(0,(a*dx+b*dy)/squared)) : 0;
    const error = Math.hypot(a-t*dx,b-t*dy);
    if (error > worst) { worst = error; split = i; }
  }
  return split ? simplify(points.slice(0,split+1)).slice(0,-1).concat(simplify(points.slice(split)))
    : [points[0],points.at(-1)];
}

export function buildStreetData(collection) {
  const junctions = new Map(), roads = [];
  function node(point) {
    const key = point.join(",");
    if (!junctions.has(key)) junctions.set(key, []);
    return junctions.get(key);
  }
  function connect(coords,name,length) {
    // Sample the approach beyond a rounded curb. The last tiny segment
    // alone can be tangent to the cross street even at a right-angle turn.
    const from = coords[0];
    let vector;
    for (const next of coords.slice(1)) {
      vector = [(next[0]-from[0])*86630,(next[1]-from[1])*111017];
      if (Math.hypot(...vector) >= 16) break;
    }
    node(from).push({to:node(coords.at(-1)),name,length,bearing:Math.atan2(vector[1],vector[0])});
  }
  for (const feature of collection.features) {
    const name = feature.properties.name?.trim();
    if (!name || /^FR /i.test(name)) continue; // Internal route descriptions for ramps.
    const {type,coordinates} = feature.geometry;
    if (type !== "LineString" || coordinates.length < 2 ||
        !coordinates.every(([x,y]) => Number.isFinite(x) && Number.isFinite(y))) throw Error("Invalid centerline " + name);
    const points = simplify(coordinates.map(project).filter((p,i,a) => !i || distance(p,a[i-1]) > 0));
    const length = points.reduce((total,p,i) => i ? total + distance(p,points[i-1]) : 0, 0);
    const first = coordinates[0], last = coordinates.at(-1);
    // A clipped street can end exactly on the municipal boundary. Keep its
    // name at the junction, but never project a tap onto a zero-length stub.
    connect(coordinates,name,length);
    connect([...coordinates].reverse(),name,length);
    if (length > 1) roads.push({name, points, first:node(first), last:node(last)});
  }

  // An east/west name change at New Jersey Avenue is the same street.
  // Walk only connected centerline endpoints. A geometric crossing alone
  // cannot identify a junction at an overpass or across an inlet.
  function nearest(startNode,name) {
    const own = baseName(name), seen = new Set(), pending = [{links:startNode,d:0}];
    while (pending.length) {
      pending.sort((a,b) => b.d-a.d);
      const {links,d} = pending.pop();
      if (seen.has(links)) continue;
      seen.add(links);
      const along = links.filter(link => baseName(link.name) === own);
      const candidates = links.filter(link => baseName(link.name) !== own);
      // At a multiway junction prefer the most perpendicular connected road.
      // A single road changing its name in a straight line is not a crossing.
      const alignment = link => Math.min(...along.map(edge => Math.abs(Math.cos(edge.bearing-link.bearing))));
      candidates.sort((a,b) => alignment(a)-alignment(b));
      const cross = candidates[0];
      if (cross && (links.length > 2 || alignment(cross) < .9)) {
        const family = baseName(cross.name);
        const names = new Set(candidates.filter(edge => baseName(edge.name) === family).map(edge => edge.name));
        return [names.size > 1 ? family : cross.name, Math.round(d)];
      }
      for (const edge of along) if (!seen.has(edge.to)) pending.push({links:edge.to,d:d+edge.length});
    }
    return [null,0];
  }

  const names = [""];
  function id(name) {
    if (!name) return 0;
    if (!names.includes(name)) names.push(name);
    return names.indexOf(name);
  }
  // Prefer the through avenue over a numbered side street on an exact tie.
  roads.sort((a,b) => Number(/\d/.test(a.name))-Number(/\d/.test(b.name)) ||
    (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const blocks = roads.map(({name,points,first,last}) => {
    const [from,extraFrom] = nearest(first,name), [to,extraTo] = nearest(last,name);
    return [id(name),id(from),id(to),extraFrom,extraTo,...points.flat()];
  });
  return {names,blocks};
}

export function withStreetData(script) {
  const {names,blocks} = buildStreetData(JSON.parse(fs.readFileSync(source,"utf8")));
  const a = script.indexOf(start), b = script.indexOf(end);
  if (a < 0 || b <= a) throw Error("Missing street data markers");
  const lines = [start, "  const streetNames = "+JSON.stringify(names)+";", "  const streetBlocks = [",
    ...blocks.map(row => "    "+JSON.stringify(row)+","), "  ];", ""];
  return script.slice(0,a) + lines.join("\n") + script.slice(b);
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const previous = fs.readFileSync(asset,"utf8"), updated = withStreetData(previous);
  if (process.argv.includes("--check")) {
    if (previous !== updated) throw Error("Regenerate the North Wildwood depth street index");
  } else if (previous !== updated) fs.writeFileSync(asset,updated);
}
