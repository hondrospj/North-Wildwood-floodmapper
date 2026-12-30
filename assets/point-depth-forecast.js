// Forecast and Past share one selected depth. Only synthetic storms have a point timeline.
(() => {
  "use strict";
  const hour = 3600000;

  function displayedMode() {
    return currentFloodLayer?._floodmapperFrame?.dataMode || currentDataMode;
  }

  window.getPointDepthChartTitle = function (mode = displayedMode()) {
    if (mode === "return-interval") return "Modeled Depth";
    return "Visualize this flood";
  };

  // Some archives use midnight or noon solely to sort date-only records.
  // A timestamp on such a row is not a measured time.
  function dateOnly(entry) {
    if (entry.isDailyPeakOnly) return entry.peakTimeKnown !== true;
    return (entry.topTideDateOnly || entry.observationInterval === "crest") &&
      !entry.peakTimeKnown && !entry.crestTimeKnown;
  }

  function stormTime(time) {
    if (time === 0) return "At storm peak";
    return Math.abs(time / hour) + " h " + (time < 0 ? "before" : "after") + " peak";
  }

  async function forecastEntries(entries, scenario) {
    let data = forecastData;
    if (entries.length && data && !getForecastFreshness(data).state) return entries;
    if (!data || getForecastFreshness(data).state || !getForecastScenarioHours(data, scenario).length) {
      const source = globalThis.floodmapperStartupForecast;
      data = source?.url === FORECAST_URL && typeof source.load === "function"
        ? await source.load() : await fetchJson(FORECAST_URL, {cache:"no-cache"});
    }
    if (!data || getForecastFreshness(data).state) return [];
    return buildForecastCanonicalSeries(getForecastScenarioHours(data, scenario));
  }

  function createDepthRenderer() {
    // Model space is in inches. +Y is up, +Z is the front of both figures.
    // Construct these meshes once per open view. No model downloads or second
    // WebGL context competing with the buildings layer on a phone.
    function buildDepthModels() {
      const points = [], faces = [];
      const turn = 2 * Math.PI;
      const span = (count, fn) => Array.from({length: count}, (_, i) => fn(i));
      const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
      const minus = (a, b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
      function unit(vector) {
        const n = Math.sqrt(vector[0]**2 + vector[1]**2 + vector[2]**2) || 1;
        return [vector[0]/n, vector[1]/n, vector[2]/n];
      }

      // Build an indexed surface. Tangents along and between profiles give
      // smooth normals without sharing highlights across panel boundaries.
      function skin(color, rows, wrap = false, sign = 1) {
        const width = rows[0].length, base = points.length / 7;
        for (let j = 0; j < rows.length; j++) {
          const row = rows[j], above = rows[j+1] || row, below = rows[j-1] || row;
          for (let i = 0; i < width; i++) {
            const prev = i > 0 ? i-1 : wrap ? width-1 : i;
            const next = i+1 < width ? i+1 : wrap ? 0 : i;
            const normal = unit(cross(minus(row[next], row[prev]), minus(above[i], below[i])));
            points.push(...row[i], normal[0]*sign, normal[1]*sign, normal[2]*sign, color);
            if (j && next !== i) {
              const a = base + (j-1)*width+i, b = a+next-i;
              faces.push(a, b, b+width, a, b+width, a+width);
            }
          }
        }
      }
      // Vertical sections are [height, half width, half depth, center X, center Z].
      function loft(color, profile, count = 14) {
        skin(color, profile.map(([y, rx, rz, x = 0, z = 0]) => span(count, i =>
          [x+rx*Math.sin(turn*i/count), y, z+rz*Math.cos(turn*i/count)])), true);
      }
      function oval(color, x, y, z, rx, ry, rz, count = 12) {
        loft(color, span(9, i => {
          const a = (i-4)*Math.PI/8;
          return [y+ry*Math.sin(a), rx*Math.cos(a), rz*Math.cos(a), x, z];
        }), count);
      }
      function rod(color, radius, a, b) {
        const axis = unit(minus(b, a)), u = unit(cross(axis, Math.abs(axis[0]) < .9 ? [1, 0, 0] : [0, 1, 0]));
        const v = cross(axis, u);
        skin(color, [a, b].map(p => span(6, i => p.map((x, k) =>
          x + radius*(u[k]*Math.cos(i*turn/6) + v[k]*Math.sin(i*turn/6))))), true);
      }

      // Original generic sedan. The scale matches the 2026 Accord sedan's
      // 195.7 × 73.3 × 57.1 inch body, wheelbase, tracks and 17 inch rims.
      // https://automobiles.honda.com/2026/accord-sedan/specs-features-trim-comparison
      const paint = 0xb8d3ed, glass = 0x203954, trim = 0x101b2b, alloy = 0xacc0d3;
      const rubber = 0x1b2330, led = 0xe5fcff, tail = 0xf64640, seam = 0x5b748c;
      const wheelRadius = 12.93, axle = 55.7;
      function wheel(side, z) {
        const x = z > 0 ? 31.5 : 31.9;
        const at = (dx, r, a) => [side*(x+dx), wheelRadius+r*Math.cos(a), z+r*Math.sin(a)];
        const rings = (color, profile, n = 32) => skin(color, profile.map(([dx, r]) =>
          span(n, i => at(dx, r, i*turn/n))), true, side);
        rings(rubber, [[-4.3, 0], [-4.3, 11], [-4, 12.35], [-3.3, wheelRadius], [3.3, wheelRadius],
          [4, 12.35], [4.35, 11.4], [4.4, 9.8], [4.15, 8.8], [3.8, 0]]);
        rings(alloy, [[4.12, 8.85], [4.46, 8.6], [4.45, 8.16], [4.06, 7.9]]);
        rings(0x343f50, [[4.04, 8.12], [4.04, 0]]);
        rings(0x637388, [[4.07, 6.7], [4.07, 1.6]], 20);
        for (let i = 0; i < 10; i++) {
          const a = i*turn/10, sweep = i%2 ? .11 : -.11;
          skin(alloy, [
            [at(4.28, 1.5, a-.3), at(4.55, 1.5, a), at(4.3, 1.5, a+.3)],
            [at(4.12, 8.4, a+sweep-.077), at(4.47, 8.4, a+sweep), at(4.26, 8.4, a+sweep+.077)]
          ], false, side);
        }
        rings(alloy, [[4.26, 2], [4.61, 1.8], [4.61, .98]], 14);
        rings(trim, [[4.63, 1.1], [4.63, 0]], 14);
      }

      // Longitudinal stations give width at the shoulder and deck elevation.
      const body = [
        [-97.85, 27, 34], [-96, 32, 35.7], [-92, 35, 36.3], [-83, 36, 36.6],
        [-62, 36.65, 37.1], [-43, 36.45, 37], [-18, 36.2, 36], [20, 36.1, 35.3],
        [35, 36.3, 35.1], [58, 36.65, 34.5], [77, 36.35, 32.8], [87, 35.8, 30.8],
        [93, 34, 29.25], [96, 31.5, 28], [97.85, 27, 27.5]
      ];
      function between(rows, t) {
        let i = 1;
        while (i < rows.length-1 && rows[i][0] < t) i++;
        const a = rows[i-1], b = rows[i], f = (t-a[0])/(b[0]-a[0]);
        return a.map((v, j) => v+f*(b[j]-v));
      }
      const columns = body.map(row => row[0]);
      for (const z of [-axle, axle]) {
        columns.push(z-14.62, z+14.62);
        for (let i = 0; i <= 20; i++) columns.push(z+14.4*Math.cos(i*Math.PI/20));
      }
      columns.sort((a, b) => a-b);
      const stations = columns.map(z => between(body, z));
      const crown = [-1, -.94, -.82, -.78, -.74, -.62, -.5, 0, .5, .62, .74, .78, .82, .94, 1];
      skin(paint, stations.map(([z, w, h]) => crown.map(k =>
        [k*w, h-2.45*k*k+(Math.abs(k) === .78 ? .46 : 0), z])), false, -1);

      for (const side of [-1, 1]) {
        for (const z of [-axle, axle]) {
          wheel(side, z);
          const arch = (r, inset) => span(25, i => {
            const a = Math.PI*i/24;
            const p = z-r*Math.cos(a);
            return [side*(between(body, p)[1]-inset), wheelRadius+r*Math.sin(a), p];
          });
          skin(trim, [arch(14.5, .18), arch(14.35, 2), arch(14.35, 12)], false, side);
          skin(paint, [arch(14.34, .24), arch(14.62, 0), arch(15.5, .08)], false, side);
        }
        const sides = stations.map(([z, w, h]) => {
          const d = Math.abs(Math.abs(z)-axle);
          const low = d <= 14.401 ? wheelRadius+Math.sqrt(Math.max(0, 14.4**2-d**2)) :
            7.1 + Math.max(0, Math.abs(z)-74)*.08;
          const high = h-5.85, foot = low < 10 ? 1 : .12;
          return [[w-1.5*foot, low], [w-.54*foot, low+.14*(high-low)],
            [w-.91*foot, low+.32*(high-low)], [w-.07, high-.9], [w, high], [w-.13, high+.33],
            [w-.22, h-4.12], [w, h-2.45]].map(([x, y]) => [side*x, y, z]);
        });
        skin(paint, sides, false, side);
        skin(trim, [[-97.85, 23, 9], [-74, 25, 5.3], [74, 25, 5.3], [97.85, 23, 9]].map(([z, x, y]) =>
          [[side*x, y, z], [side*x, 23, z]]), false, side);
        for (const [a, b] of [[-97.85, -70.1], [-41.3, 41.3], [70.1, 97.85]]) {
          const edge = stations.filter(([z]) => z >= a-.01 && z <= b+.01);
          skin(trim, edge.map(([z, w]) => {
            const y = 7.1+Math.max(0, Math.abs(z)-74)*.08;
            return [[side*(w-2), y-1, z], [side*(w-1.25), y+.65, z]];
          }), false, side);
        }
      }
      // Close the underside between the axles. The lowest chassis surface is
      // 5.3 inches above the tire contact patches.
      skin(0x17273b, [[-96, 8.3], [-75, 5.3], [75, 5.3], [96, 8.3]].map(([z, y]) =>
        [[-25, y, z], [25, y, z]]));
      for (const end of [-1, 1]) {
        skin(0x263449, [[5.3, 75], [8.45, 96.5], [12.25, 97.4]].map(([y, z]) =>
          [[-25, y, end*z], [25, y, end*z]]), false, end);
      }
      // Front and rear fascias. Thin strips sit just proud of their panels.
      for (const end of [-1, 1]) {
        const top = end > 0 ? 27.5 : 34;
        const panel = (c, rows) => skin(c, rows.map(([h, w, d]) =>
          [[-w, h, end*d], [w, h, end*d]]), false, end);
        panel(paint, [[8.9, 27, 97.85], [12, 27, 97.85], [16, 27, 97.85], [17, 27, 97.98],
          [17.8, 27, 97.85], [21, 27, 97.85], [top-2.45, 27, 97.85]]);
        skin(paint, [crown.map(k => [k*27, top-2.45, end*97.85]), crown.map(k =>
          [k*27, top-2.45*k*k+(Math.abs(k) === .78 ? .46 : 0), end*97.85])], false, end);
        panel(trim, [[7.8, 26, 97.78], [9.6, 27, 97.92]]);
        const plateY = end > 0 ? 13 : 20;
        if (end > 0) {
          panel(trim, [[18, 15, 98], [25.4, 21.5, 98]]);
          panel(trim, [[9.2, 22.5, 98], [16.5, 18, 98]]);
          for (const y of [11, 13, 15, 19.5, 21.4, 23.3]) {
            const w = y < 18?26-.5*y: 1+.74*y;
            panel(0x455467, [[y, w, 98.05], [y+.31, w, 98.05]]);
          }
          panel(alloy, [[25.3, 22, 98.1], [26, 23, 98.1]]);
        } else {
          panel(trim, [[25.5, 27, 98], [30, 27, 98]]);
          panel(tail, [[28, 27, 98.1], [28.85, 27, 98.1]]);
          panel(0x74889d, [[15, 9.7, 98], [23.9, 12, 98]]);
          panel(trim, [[9, 27, 97.95], [13, 24, 97.95]]);
        }
        panel(trim, [[plateY-3.2, 6.35, 98.16], [plateY+3.2, 6.35, 98.16]]);
        panel(0xe4edf2, [[plateY-2.95, 6, 98.25], [plateY+2.95, 6, 98.25]]);
        if (end > 0) {
          panel(alloy, [[9.5, 23, 98.13], [9.9, 22.9, 98.13]]);
          panel(trim, [[21, 3.25, 98.14], [24, 3.65, 98.14]]);
        }
        for (const s of [-1, 1]) {
          const strip = (color, sections) => skin(color, sections.map(([x, z, lo, hi]) =>
            [[s*x, lo, end*z], [s*x, hi, end*z]]), false, -s);
          if (end > 0) {
            strip(trim, [[16, 98, 19.5, 22], [20, 98, 19, 25.3], [27, 98, 19.7, 25.5], [32, 96.35, 20.8, 26.2], [34.6, 93, 22.6, 26.6], [36, 86, 26, 27]]);
            strip(led, [[19, 98.1, 22.1, 23.7], [26.9, 98.1, 22.4, 24.5], [32.2, 96.52, 23.5, 25.3], [35.1, 92.8, 25.2, 26]]);
            strip(led, [[18, 98.14, 20.2, 20.7], [27, 98.14, 20.9, 21.5], [32, 96.52, 22.1, 22.6], [35, 93, 24.4, 25]]);
            strip(0xffb454, [[34.75, 93, 23.1, 24.4], [36.15, 87, 25.8, 26.5]]);
            strip(trim, [[23.3, 98, 10.6, 16], [27, 98, 10.6, 17], [32, 96.3, 11.4, 17.5], [33.2, 94, 13, 17]]);
            strip(alloy, [[24.6, 98.1, 14.5, 15.4], [27, 98.1, 15, 15.9], [31.45, 96.65, 15.5, 16.3]]);
          } else {
            strip(trim, [[11, 98.12, 24.5, 30], [27, 98.12, 24.1, 30], [32.3, 96, 24, 30.4], [35.5, 92, 25.8, 31], [36.35, 83, 30, 31.4]]);
            strip(tail, [[12, 98.2, 27.2, 29], [27, 98.2, 26.3, 29.1], [32.3, 96.18, 25.8, 29.5], [35.75, 92, 27, 30.1], [36.5, 84, 30.2, 31]]);
            strip(led, [[14, 98.2, 25.2, 26], [26, 98.2, 25, 25.9]]);
            strip(tail, [[20, 98.1, 13, 14], [27, 98.1, 13, 14], [31.3, 96.3, 13.5, 14.5]]);
          }
        }
      }
      // The glasshouse narrows from the beltline toward the roof. Separate
      // strips for the sky reflections, posts and seals keep the side view legible.
      const roof = [
        [-68, 37, 31.7], [-61, 40.3, 30], [-43, 49.9, 26.2], [-36, 53, 25.2],
        [-32, 54.3, 24.8], [-26, 55.8, 24.4], [-17, 56.9, 24.25], [-11, 57.1, 24.25],
        [-2, 56.8, 24.35], [4, 55.65, 24.7], [8, 54.3, 25.1], [17, 49.6, 26.8],
        [29, 41.8, 29.4], [37, 36.1, 30.9], [40, 34.5, 31.5]
      ];
      const roofPoint = ([z, h, w], k) => [k*w, h-1.55*k*k, z];
      const glazing = span(25, i => (i-12)/12);
      for (const [first, last, c] of [[0, 4, glass], [4, 9, paint], [9, 14, glass]]) {
        if (c === paint) {
          skin(c, roof.slice(first, last+1).map(p => glazing.map(k => roofPoint(p, k))), false, -1);
        } else {
          const start = roof[first][0], length = roof[last][0]-start;
          const profile = span(12, i => between(roof, start+length*i/11));
          skin(c, profile.map(p => glazing.map(k => roofPoint(p, k))), false, -1);
          for (const [d, l] of [[0, 1], [length-1, 1]]) {
            skin(trim, [d, d+l].map(t => glazing.map(k => {
              const [x, y, z] = roofPoint(between(roof, start+t), k);
              return [x, y+.1, z];
            })), false, -1);
          }
        }
      }
      for (const side of [-1, 1]) {
        function pillar(z) {
          const [, h, w] = between(roof, z), [, wb, hb] = between(body, z);
          return [[side*(wb-1.65), hb-2.24, z], [side*w, h-1.55, z]];
        }
        function pane(c, path, offset, f1 = 0, f2 = 1) {
          skin(c, path.map(z => {
            const [a, b] = pillar(z);
            return [f1, f2].map(f => [a[0]+(b[0]-a[0])*f+side*offset, a[1]+(b[1]-a[1])*f, z]);
          }), false, side);
        }
        const all = roof.map(([z]) => z);
        pane(glass, all, 0);
        for (const z of [-42.5, 29]) pane(trim, [z, z+.75], .3);
        pane(paint, all, .1, .91, 1);
        pane(trim, all, .15, .85, .916);
        pane(trim, all, .12, 0, .075);
        pane(paint, all.slice(0, 3), .18);
        pane(trim, [-43, -41], .2);
        pane(trim, [-10, -6.75], .24);
        pane(trim, [27, 29, 37, 40], .25);
        pane(paint, [33, 37, 40], .36);
        for (let i = 1; i < roof.length; i++) {
          const inset = p => [side*(p[2]-.23), p[1]-1.97, p[0]];
          const a = inset(roof[i-1]), b = inset(roof[i]);
          const border = ([x, y, z]) => [x-side*1.13, y-.06, z];
          rod(trim, .6, border(a), border(b));
          rod(paint, .98, a, b);
        }
        for (const [a, b] of [[-43, -18], [-18, 20], [20, 32]]) {
          rod(alloy, .41, pillar(a)[0], pillar(b)[0]);
        }
        for (const z of [-40, -8, 31]) {
          let last;
          for (const [y, dx] of [[8, -1.05], [14, -.44], [22, 0], [28, .15], [between(body, z)[2]-2.4, .15]]) {
            const p = z === -40 ? z+.42*(32-y) : z;
            const q = [side*(between(body, p)[1]+dx), y, p];
            if (last) rod(seam, .172, last, q);
            last = q;
          }
        }
        for (const z of [-34, -2.5]) {
          const [, w, h] = between(body, z);
          oval(seam, side*w, h-6.4, z, .28, .99, 3.8);
          oval(paint, side*(w+.4), h-6.1, z, .52, .53, 3.57);
        }
        rod(trim, 1.27, [side*33, 34, 24], [side*39, 37, 24]);
        oval(trim, side*39, 37.4, 24, 4.8, 2.3, 2.65);
        oval(paint, side*39, 38.2, 24.55, 4.85, 1.98, 2.35);
        oval(glass, side*39.4, 37.7, 22.25, 3.65, 1.56, .52);
      }
      // Rear-view mirror visible through the windshield.
      rod(trim, .36, [0, 55.34, 5.18], [0, 53.56, 9.7]);
      oval(trim, 0, 52.87, 10.94, 4.7, .98, .64);
      const carEnd = points.length / 7;
      // The person stands on the same ground. Shoe soles at 0, crown at 72.
      const jacket = 0xffac3c, cuff = 0xca5f1a, pants = 0x566e90;
      const skinTone = 0xeeab7d, hair = 0x39262a, shoe = 0xe3eaf3;
      for (const s of [-1, 1]) {
        const leg = (color, rows) => loft(color, rows.map(([y, rx, rz, x, z]) => [y, rx, rz, x*s, z]));
        leg(pants, [[3.2, 2.2, 2.3, 4.37, 0], [5, 2.25, 2.22, 4.4, .2], [5.6, 2.45, 2.3, 4.38, .3],
          [7.3, 2.25, 2.45, 4.3, 0], [13.5, 2.76, 3.02, 4.24, -.35], [18.6, 2.66, 2.92, 4.17, .6],
          [20, 2.85, 3.32, 4.12, .65], [21.1, 2.72, 3.1, 4, .52], [28, 3.4, 3.96, 3.75, .46],
          [33, 3.69, 4.14, 3.35, .11], [37, 3.74, 4.18, 3.3, -.15], [39, 3.27, 4.3, 3.2, 0]]);
        leg(0x27384e, [[3.23, 2.24, 2.34, 4.37, 0], [4, 2.37, 2.36, 4.37, 0]]);
        leg(0x899bb0, [[0, 2.38, 5.38, 4.8, 2.17], [.45, 2.48, 5.53, 4.78, 2.2], [1, 2.48, 5.53, 4.78, 2.2]]);
        leg(shoe, [[.77, 2.5, 5.52, 4.78, 2.2], [1.52, 2.48, 5.47, 4.78, 2.2],
          [2.1, 2.38, 5.22, 4.78, 2.12], [2.4, 2.28, 4.78, 4.7, 1.7], [3.8, 2.08, 2.94, 4.4, .1],
          [4.2, 1.84, 2.6, 4.4, .1]]);
        // Elbow slightly behind the torso, wrist forward and fingers relaxed.
        leg(jacket, [[37.4, 1.86, 1.81, 11, .57], [40.2, 2.11, 2.17, 10.85, .1],
          [44.8, 2.46, 2.54, 10.1, -.85], [47.3, 2.17, 2.64, 9.92, -1.24], [48.4, 2.33, 2.55, 9.8, -1.18],
          [52, 2.73, 3.1, 9, -.41], [56, 2.91, 3.3, 8.21, -.05], [58.52, 2.1, 2.8, 7.41, 0],
          [59.85, 1.42, 1.54, 6.2, 0], [60, .15, .2, 5, 0]]);
        leg(0xfbca7b, [[46.2, 2.45, 2.72, 10, -1.09], [47.16, 2.39, 2.69, 9.92, -1.2]]);
        leg(cuff, [[36.32, 1.65, 1.8, 11.1, .74], [37.98, 1.94, 1.99, 11, .57]]);
        leg(skinTone, [[29.75, .22, .41, 10.36, 1.8], [30.2, .82, 1.3, 10.58, 1.71],
          [32.4, 1.12, 1.82, 11, 1.27], [34.2, 1.2, 1.78, 11.22, 1.24],
          [36.45, 1.11, 1.37, 11.06, .92], [37.24, 1.16, 1.43, 11, .84]]);
        oval(skinTone, s*10.48, 33.48, 2.92, .69, 1.6, .66);
      }
      loft(pants, [[34, 5.5, 4.26], [35.4, 7, 4.77], [38, 7.1, 4.7]]);
      loft(jacket, [[36.3, 7.7, 5.35], [37.5, 7.86, 5.36], [38, 7.9, 5.45], [42, 7.33, 5.03],
        [46.4, 7.42, 5.08], [51.52, 8.51, 5.65], [55.8, 8.62, 5.44], [58.6, 7.82, 4.33],
        [60.42, 4.2, 3.55], [61, 3.6, 3.3], [61.1, .2, .2]], 24);
      loft(cuff, [[36.1, 7.78, 5.52], [36.95, 7.99, 5.53]], 24);
      const zip = [[36.5, 5.43], [38, 5.57], [42, 5.14], [46.4, 5.18], [51.52, 5.77], [55.8, 5.55], [58.6, 4.44], [61, 3.4]];
      for (let i = 1; i < zip.length; i++) rod(0x863c1b, .176, [0, ...zip[i-1]], [0, ...zip[i]]);
      for (const s of [-1, 1]) rod(cuff, .28, [s*3.4, 46, 4.56], [s*6.05, 41.23, 3.02]);
      loft(0xf7851d, [[53.76, .5, .55, 0, -4.5], [55.3, 4.29, 1.84, 0, -4.31],
        [58, 5.81, 2.48, 0, -4.11], [60.7, 4.45, 2.13, 0, -3.18], [61, 1.63, 1.48, 0, -2.54]]);
      for (const s of [-1, 1]) {
        rod(0xffdc96, .13, [s*1.96, 60.6, 3.04], [s*2.33, 57, 4.88]);
        rod(0xffdc96, .13, [s*2.33, 57, 4.88], [s*2.16, 54.5, 5.37]);
        oval(trim, s*2.16, 54.5, 5.37, .21, .42, .23, 6);
      }
      loft(cuff, [[59.1, 4.1, 3.65], [61.24, 3.68, 3.4], [61.4, 2, 1.9]]);
      loft(0xbd7654, [[59.7, 2.42, 2.26], [62.57, 2.14, 2.34], [64.48, 2.42, 2.49]]);
      loft(skinTone, [[62.16, 1.09, 1.43, 0, 1.94], [62.7, 2.18, 2.46, 0, 1.05],
        [63.7, 2.9, 3.12, 0, .59], [65.53, 3.32, 3.87, 0, .06], [66.35, 3.27, 3.83, 0, 0],
        [68.71, 3.22, 3.81], [70.15, 2.8, 3.3], [70.95, .5, .64]], 24);
      for (const s of [-1, 1]) {
        oval(skinTone, s*3.25, 65.57, 0, .6, 1, .7);
        oval(hair, s*1.39, 66.29, 3.53, .226, .284, .22);
        rod(hair, .152, [s*.75, 67, 3.75], [s*1.93, 67.13, 3.16]);
      }
      oval(0xd38c66, 0, 65.34, 3.89, .41, .7, .48);
      for (const s of [-1, 1]) rod(0x7b4141, .13, [s*.78, 64.12, 3.71], [0, 63.95, 3.83]);
      loft(hair, [[64, 2, 1.88, 0, -1.99], [65.7, 3.35, 3.27, 0, -1.1], [68.41, 3.54, 4.05, 0, -.18],
        [70.4, 3.32, 3.96, 0, .08], [71.55, 2.16, 2.92, -.56, .2], [72, 0, 0, -.65, .56]], 20);
      oval(hair, -1.12, 69.97, 2.7, 2.5, 1.33, 1.74);
      return {points: Float32Array.from(points), faces: Uint16Array.from(faces), carEnd};
    }

    // The orthographic view uses a depth buffer to determine
    // which panels and limbs are visible. Every pixel retains its 3D elevation
    // so the water cuts *through* the models even when the view is tilted.
    function paintDepthMesh(pixels, width, height, buffer, vertices, faces, water, scale, base, sin, cos) {
      buffer.fill(-Infinity);
      pixels.fill(0);
      for (let i = 0; i < faces.length; i += 3) {
        let a = 6*faces[i], b = 6*faces[i+1], c = 6*faces[i+2];
        if (vertices[a+1] > vertices[b+1]) [a, b] = [b, a];
        if (vertices[b+1] > vertices[c+1]) [b, c] = [c, b];
        if (vertices[a+1] > vertices[b+1]) [a, b] = [b, a];
        const x = vertices[a], y = vertices[a+1], yMid = vertices[b+1], yEnd = vertices[c+1];
        const start = Math.max(0, Math.ceil(y)), stop = Math.min(height, Math.ceil(yEnd));
        if (start >= stop) continue;
        const longY = 1/(yEnd-y), slope = (vertices[c]-x)*longY;
        const span = vertices[b]-x-(yMid-y)*slope;
        if (Math.abs(span) < 1e-6) continue;
        // Interpolate along the longest vertical edge, then across each scanline.
        const dz = (vertices[c+2]-vertices[a+2])*longY, dr = (vertices[c+3]-vertices[a+3])*longY;
        const dg = (vertices[c+4]-vertices[a+4])*longY, db = (vertices[c+5]-vertices[a+5])*longY;
        const zx = (vertices[b+2]-vertices[a+2]-dz*(yMid-y))/span;
        const rx = (vertices[b+3]-vertices[a+3]-dr*(yMid-y))/span;
        const gx = (vertices[b+4]-vertices[a+4]-dg*(yMid-y))/span;
        const bx = (vertices[b+5]-vertices[a+5]-db*(yMid-y))/span;
        for (let row = start; row < stop; row++) {
          const dy = row-y, edge = x+dy*slope;
          const other = row < yMid ? x+dy*(vertices[b]-x)/(yMid-y) :
            vertices[b]+(row-yMid)*(vertices[c]-vertices[b])/(yEnd-yMid);
          let col = Math.max(0, Math.ceil(Math.min(edge, other)));
          const end = Math.min(width, Math.ceil(Math.max(edge, other)));
          if (col >= end) continue;
          const dx = col-edge;
          let z = vertices[a+2]+dz*dy+zx*dx, r = vertices[a+3]+dr*dy+rx*dx;
          let g = vertices[a+4]+dg*dy+gx*dx, b0 = vertices[a+5]+db*dy+bx*dx;
          const line = water-(base-row)*cos/scale;
          let k = row*width+col;
          for (; col < end; col++, k++, z += zx, r += rx, g += gx, b0 += bx) {
            if (z < buffer[k]) continue;
            buffer[k] = z;
            const index = k*4, below = line-z*sin;
            if (water > 0 && below >= 0) {
              const fog = Math.min(.59, .34+below*.005);
              const rim = Math.max(0, 1-below*scale*.29);
              pixels[index] = r*(1-fog)+rim*95;
              pixels[index+1] = g*(1-fog)+fog*142+rim*140;
              pixels[index+2] = b0*(1-fog)+fog*216+rim*150;
            } else {
              pixels[index] = r;
              pixels[index+1] = g;
              pixels[index+2] = b0;
            }
            pixels[index+3] = 255;
          }
        }
      }
    }

    const {points, faces, carEnd} = buildDepthModels();
    const vertices = new Float32Array(points.length/7*6);
    let buffer;
    return ({angle, tilt: degrees, width, height, depth}, pixels) => {
      const water = depth*12;
      const yaw = (angle%360)*Math.PI/180, tilt = degrees*Math.PI/180;
      if (buffer?.length !== width*height) buffer = new Float32Array(width*height);
      if (pixels?.length !== 4*width*height) pixels = new Uint8ClampedArray(4*width*height);
      const sn = Math.sin(yaw), cs = Math.cos(yaw), sin = Math.sin(tilt), cos = Math.cos(tilt);
      let carMin = Infinity, carMax = -Infinity, personMin = Infinity, personMax = -Infinity, reach = 0;
      for (let i = 0, j = 0; i < points.length; i += 7, j += 6) {
        const x = points[i]*cs+points[i+2]*sn, z = points[i+2]*cs-points[i]*sn, y = points[i+1];
        vertices[j] = x;
        vertices[j+1] = z*sin-y*cos;
        vertices[j+2] = z*cos+y*sin;
        if (i < carEnd*7) {
          carMin = Math.min(carMin, x); carMax = Math.max(carMax, x);
          reach = Math.max(reach, Math.abs(z));
        } else {
          personMin = Math.min(personMin, x); personMax = Math.max(personMax, x);
        }
        // Studio key, sky reflection and a cool rim light on the metallic surfaces.
        const nx = points[i+3]*cs+points[i+5]*sn, ny = points[i+4], nz = points[i+5]*cs-points[i+3]*sn;
        const color = points[i+6], paint = color === 0xb8d3ed, glass = color === 0x203954, led = color === 0xe5fcff;
        const facing = Math.abs(nz*cos+ny*sin);
        const key = Math.max(0, ny*.75+nz*.55-nx*.36);
        const edge = 1-facing, rim = edge*edge*edge;
        let light = led ? 1.05 : .53+.53*key+.085*ny;
        let shine = 9*rim;
        if (paint || glass || color === 0xacc0d3) {
          const reflection = ny*2*facing-sin;
          const sky = Math.max(0, Math.min(1, .44+reflection*2));
          light += .17*sky-.14;
          shine += Math.max(0, 1-Math.abs(reflection-.43)*2.65)*(glass?34: 21)+rim*26;
          const spec = Math.max(0, ny*.4+nz*.9-nx*.18);
          const high = spec*spec*spec;
          shine += high*high*high*high*high*high*high*high*35;
          if (paint) {
            light += .055*Math.cos(y*.45)-.065*Math.abs(ny);
            shine += 24*Math.max(0, 1-Math.abs(reflection-.86)*4.2);
          } else if (glass) {
            // Broad reflections from two studio lights slide across the glass.
            const stripe = x-.72*y+cs*24;
            light += .015*(y-49);
            shine += .75*(y-37)+34*Math.max(0, 1-Math.abs(stripe+14)/5)
              +18*Math.max(0, 1-Math.abs(stripe-6)/3.6);
          }
        }
        if (i < carEnd*7) light *= .82+.18*Math.min(1, y/19);
        vertices[j+3] = (color>>16)*light+shine*.79;
        vertices[j+4] = ((color>>8)&255)*light+shine*.95;
        vertices[j+5] = (color&255)*(light+.045)+shine*1.15;
      }

      // Turn in place on two parallel axes. Refit both projections together
      // so the person never vanishes behind the car, even in full profile.
      const gap = 9+(carMax-carMin)*.03;
      const span = carMax-carMin+gap+personMax-personMin;
      const ground = (reach+3)*sin, level = Math.max(water, 72)*cos;
      const pad = width*.021;
      const scale = Math.min((width-2*pad)/span, (height-2*pad)/(level+2*ground));
      const car = (width-span*scale)/2-carMin*scale;
      const person = car+(carMax+gap-personMin)*scale;
      const base = (height+level*scale)/2;
      for (let i = 0; i < vertices.length; i += 6) {
        vertices[i] = vertices[i]*scale+(i < carEnd*6 ? car : person);
        vertices[i+1] = base+vertices[i+1]*scale;
      }
      paintDepthMesh(pixels, width, height, buffer, vertices, faces, water, scale, base, sin, cos);
      return {pixels, car, person, sin, cos, cs, sn, water, scale, base, ground, carMin, carMax};
    };
  }

  function displayDepthFrame(ctx, {width, height}, result) {
    const {pixels, car, person, sin, cos, cs, sn, water, scale, base, ground, carMin, carMax} = result;
    if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
      ctx.canvas.width = width;
      ctx.canvas.height = height;
    }
    ctx.putImageData(new ImageData(pixels, width, height), 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    const surface = base-water*cos*scale;
    const lip = ground*scale;
    function ellipse(x, y, rx, ry, opacity) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(rx, ry);
      const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      shadow.addColorStop(0, "rgba(0,9,24,"+opacity+")");
      shadow.addColorStop(.68, "rgba(0,12,28,"+opacity*.62+")");
      shadow.addColorStop(1, "rgba(0,12,28,0)");
      ctx.fillStyle = shadow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    ellipse(car, base, .56*(carMax-carMin)*scale, lip+scale*3, water ? .28 : .77);
    ellipse(person, base, 13*scale, (2+7*sin)*scale, water ? .38 : .72);
    for (const s of [-1, 1]) {
      ellipse(person+s*4.45*cs*scale, base-s*4.45*sn*sin*scale, 5*scale, (1.2+sin*6)*scale, water ? .46 : .78);
      for (const z of [-55.7, 55.7]) {
        ellipse(car+(z*sn+s*31.5*cs)*scale, base+(z*cs-s*31.5*sn)*sin*scale, 10*scale, (1.5+sin*8)*scale, water ? .5 : .92);
      }
    }
    if (water > 0) {
      const rear = surface-lip, front = surface+lip;
      const thickness = Math.max(1.2, Math.min(water*cos*scale, width*.0036));
      ctx.fillStyle = "#80faff";
      ctx.fillRect(0, front, width, thickness);
      const band = ctx.createLinearGradient(0, front, 0, base+lip);
      band.addColorStop(0, "#149aca");
      band.addColorStop(1, "#075698");
      ctx.fillStyle = band;
      ctx.fillRect(0, front, width, water*cos*scale);
      if (lip > .1) {
        ctx.strokeStyle = "rgba(154,245,255,.64)";
        ctx.lineWidth = width*.0017;
        for (const [x, r, bodyHeight] of [[person, 15, 72], [car, (carMax-carMin)*.58, 57.1]]) {
          if (water >= bodyHeight) continue;
          ctx.beginPath();
          ctx.ellipse(x, surface, r*scale, Math.min(lip, .55*r*scale*sin), 0, .23, 2.91);
          ctx.stroke();
        }
        const plane = ctx.createLinearGradient(0, rear, 0, front);
        plane.addColorStop(0, "#1685ae");
        plane.addColorStop(1, "#33c9e5");
        ctx.fillStyle = plane;
        ctx.fillRect(0, rear, width, lip*2);
      }
    }
    ctx.restore();
  }

  // Run the same self-contained renderer off the main thread where possible.
  // One in-flight frame is enough. A fast swipe should never build a queue.
  function runDepthWorker(createRenderer) {
    const draw = createRenderer();
    self.onmessage = ({data}) => {
      const result = draw(data.view, data.pixels);
      self.postMessage(result, [result.pixels.buffer]);
    };
  }

  let showedTurn = false;
  function enableDepthOrbit(scene, depth) {
    const dialog = scene.closest("dialog"), canvas = scene.querySelector("canvas");
    let ctx;
    try { ctx = canvas.getContext("2d"); } catch { return; }
    if (!ctx || !window.ResizeObserver || !window.ImageData) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const initial = -11, initialTilt = 1.7;
    let introduce = !showedTurn && !reduce.matches;
    let angle = introduce ? 0 : initial, tilt = introduce ? 0 : initialTilt;
    let frame = 0, dirty = true, pending, worker, blobURL, timeout, localDraw;
    let motion, drag, lastTap, pixels, stopped = false;
    const clamp = value => Math.max(0, Math.min(26, value));
    const active = () => !stopped && dialog.open && scene.isConnected;
    let lastWidth, lastHeight;
    const observer = new ResizeObserver(() => {
      if (canvas.clientWidth !== lastWidth || canvas.clientHeight !== lastHeight) request();
    });

    function releaseWorker() {
      clearTimeout(timeout);
      if (worker) {
        worker.onmessage = worker.onerror = null;
        worker.terminate();
      }
      worker = null;
      if (blobURL) URL.revokeObjectURL(blobURL);
      blobURL = null;
      pending = null;
    }
    function stop() {
      stopped = true;
      releaseWorker();
      cancelAnimationFrame(frame);
      observer.disconnect();
    }
    function fallback() {
      releaseWorker();
      if (active()) request();
    }
    function request() {
      dirty = true;
      if (!frame && !pending && active()) frame = requestAnimationFrame(render);
    }
    function move(to, up, ms) {
      introduce = false;
      if (reduce.matches) {
        angle = to;
        tilt = clamp(up);
        motion = null;
      } else {
        motion = {start: performance.now(), ms, from: angle, low: tilt, to, up: clamp(up)};
      }
      request();
    }
    function complete(view, result) {
      displayDepthFrame(ctx, view, result);
      pixels = result.pixels;
      pending = null;
      clearTimeout(timeout);
      scene.dataset.angle = String(view.angle);
      scene.dataset.tilt = String(view.tilt);
      scene.dataset.quality = view.moving ? "moving" : "still";
      if (introduce) {
        showedTurn = true;
        move(initial, initialTilt, 720);
      } else if (dirty || motion) request();
    }
    function render(now) {
      frame = 0;
      if (!active()) return stop();
      dirty = false;
      if (motion) {
        const t = Math.min(1, Math.max(0, (now-motion.start)/motion.ms));
        const f = 1-(1-t)**3;
        angle = motion.from+(motion.to-motion.from)*f;
        tilt = motion.low+(motion.up-motion.low)*f;
        if (t === 1 || reduce.matches) {
          angle = motion.to;
          tilt = motion.up;
          motion = null;
        }
      }
      const moving = Boolean(introduce || motion || drag?.moved);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      lastWidth = w;
      lastHeight = h;
      // Bound memory on high-DPI screens. Restore fine detail after a drag.
      const density = Math.min(moving ? 1.65 : Math.max(2.5, window.devicePixelRatio || 1),
        Math.sqrt((moving ? 285000 : 1260000)/(w*h)), 1750/Math.max(w, h));
      const view = {angle, tilt, depth, moving, width: Math.round(w*density), height: Math.round(h*density)};
      if (worker) {
        pending = view;
        timeout = setTimeout(fallback, 2400);
        try {
          worker.postMessage({view, pixels}, pixels ? [pixels.buffer] : []);
        } catch {
          fallback();
        }
      } else {
        try {
          localDraw ||= createDepthRenderer();
          complete(view, localDraw(view, pixels));
        } catch {
          // A restricted canvas must never take the exact elevation away.
          stop();
          scene.removeAttribute("data-angle");
          scene.removeAttribute("tabindex");
          scene.removeAttribute("aria-description");
          scene.removeAttribute("aria-keyshortcuts");
        }
      }
    }
    if (typeof Worker === "function") {
      try {
        // Both functions are self-contained. Keep the renderer
        // in this asset so a previously loaded reading also rotates offline.
        const source = "(" + runDepthWorker.toString() + ")(" + createDepthRenderer.toString() + ")";
        blobURL = URL.createObjectURL(new Blob([source], {type: "text/javascript"}));
        worker = new Worker(blobURL);
        worker.onerror = event => { event.preventDefault(); fallback(); };
        worker.onmessage = ({data}) => {
          if (!active()) return stop();
          if (!pending) return;
          try {
            complete(pending, data);
          } catch {
            fallback();
          }
        };
      } catch {
        releaseWorker();
      }
    }

    // Leave the depth, timestamp, map camera and timeline completely alone.
    scene.tabIndex = 0;
    scene.setAttribute("aria-description", "Drag sideways to rotate and vertically to tilt. Tap either side to turn. " +
      "Use the arrow keys to adjust. Double-tap or press Home for the front view.");
    scene.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight ArrowUp ArrowDown Home Enter Space");
    scene.addEventListener("pointerdown", event => {
      if (!active() || !event.isPrimary || event.button !== 0 || drag) return;
      // The contact may have ended while a frame was being delivered.
      try { scene.setPointerCapture(event.pointerId); } catch { return; }
      introduce = false;
      motion = null;
      drag = {id: event.pointerId, x: event.clientX, y: event.clientY, angle, tilt};
    });
    function track(event) {
      const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      angle = drag.angle+dx*250/scene.clientWidth;
      tilt = clamp(drag.tilt-dy*54/scene.clientHeight);
      request();
    }
    scene.addEventListener("pointermove", event => {
      if (event.pointerId === drag?.id) track(event);
    });
    function end(event) {
      if (event.pointerId !== drag?.id) return;
      const up = event.type === "pointerup";
      if (up) track(event);
      const tap = up && !drag.moved;
      drag = null;
      if (!tap) {
        lastTap = null;
        request();
      } else if (lastTap && event.timeStamp-lastTap.timeStamp < 360 &&
          Math.hypot(event.clientX-lastTap.x, event.clientY-lastTap.y) < 24) {
        lastTap = null;
        move(Math.round(angle/360)*360, 0, 320);
      } else {
        const x = event.clientX-scene.getBoundingClientRect().left;
        lastTap = {x: event.clientX, y: event.clientY, timeStamp: event.timeStamp};
        move(angle+(x < scene.clientWidth/2 ? -45 : 45), tilt, 280);
      }
    }
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) scene.addEventListener(type, end);
    scene.addEventListener("keydown", event => {
      if (!active() || drag || event.altKey || event.ctrlKey || event.metaKey) return;
      const a = motion?.to ?? angle, t = motion?.up ?? tilt;
      const actions = {ArrowLeft: [a-15, t], ArrowRight: [a+15, t], ArrowUp: [a, t+5], ArrowDown: [a, t-5],
        Home: [Math.round(angle/360)*360, 0], Enter: [a+45, t], " ": [a+45, t]};
      if (!Object.hasOwn(actions, event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      move(...actions[event.key], 165);
    });
    dialog.addEventListener("close", stop, {once: true});
    observer.observe(scene);
    if (worker) render(performance.now());
    else request();
  }

  // Front elevation. One inch is three SVG units. Ground is y=216, so a
  // six-foot person's head is y=0 and each foot of water is 36 units high.
  // Representative midsize sedan, using the Honda Accord's body dimensions
  // (73.3 x 57.1 in), 63 in front track and 5.3 in unladen ground clearance.
  // https://automobiles.honda.com/accord-sedan/specs-features-trim-comparison
  function floodScene(depth) {
    const height = 36 * depth;
    const surface = 216 - height;
    const top = Math.min(0, surface) - 12;
    return `<div class="point-scene" role="img"
        aria-label="Water depth beside a sedan 4 feet 9 inches tall and a six-foot person">
      <div class="point-stage-3d" aria-hidden="true">
      <svg class="point-elevation" viewBox="0 ${top} 384 ${225 - top}" focusable="false">
      <defs>
        <linearGradient id="point-body" x2="0" y2="1">
          <stop stop-color="#e9f3ff"/><stop offset=".32" stop-color="#8aa4c3"/>
          <stop offset=".58" stop-color="#d5e4f6"/><stop offset="1" stop-color="#7088a6"/>
        </linearGradient>
        <linearGradient id="point-glass" x1=".25" y1="0" x2=".6" y2="1">
          <stop stop-color="#617e9f"/><stop offset=".55" stop-color="#2c465f"/><stop offset="1" stop-color="#12233b"/>
        </linearGradient>
        <linearGradient id="point-hood" x2="0" y2="1">
          <stop stop-color="#9bb6d4"/><stop offset=".58" stop-color="#e6f1fc"/><stop offset="1" stop-color="#c1d6ef"/>
        </linearGradient>
        <linearGradient id="point-bumper" x2="0" y2="1">
          <stop stop-color="#9eb8d7"/><stop offset=".35" stop-color="#edf7ff"/><stop offset=".9" stop-color="#a3b9d4"/><stop offset="1" stop-color="#667f9e"/>
        </linearGradient>
        <linearGradient id="point-water-fill" x2="0" y2="1">
          <stop stop-color="#29d8fc" stop-opacity=".53"/><stop offset="1" stop-color="#0586e9" stop-opacity=".72"/>
        </linearGradient>
      </defs>
      <path d="M0 216H384" stroke="#7992ad" stroke-opacity=".55"/>
      <g class="point-car" transform="translate(141 0)">
        <g id="point-tire">
          <rect x="-108" y="148" width="27" height="68" rx="4" fill="#59708a"/>
          <rect x="-107" y="149" width="25" height="66" rx="3" fill="#070e19"/>
        </g>
        <use href="#point-tire" transform="scale(-1 1)"/>
        <path d="M-103 196V213M-98 196V213M-91 196V213M91 196V213M98 196V213M103 196V213" stroke="#263448" stroke-width="1.5"/>
        <path fill="#081424" d="M-105 130H105V196L78 200.1H-78L-105 196Z"/>
        <g id="point-mirror">
          <path fill="#405674" d="M-83 109L-118 101Q-128 99-127 90Q-114 87-106 96L-88 100Z"/>
          <path fill="url(#point-body)" d="M-106 96L-127 93Q-129 88-125 86Q-116 83-108 84Q-104 85-106 96Z"/>
          <path fill="#ffe5ac" d="M-127 93L-107 95V97L-126 95Z"/>
        </g>
        <use href="#point-mirror" transform="scale(-1 1)"/>
        <path fill="url(#point-body)" d="M-100 120L-79 65Q-75 53-64 50Q-46 44.7 0 44.7T64 50Q75 53 79 65L100 120Z"/>
        <path fill="#0c1b2d" d="M-94 105L-74 63Q-71 56-62 55Q0 46 62 55Q71 56 74 63L94 105Z"/>
        <path fill="url(#point-glass)" d="M-89 102L-70 65Q-67 59-61 58Q0 51 61 58Q67 59 70 65L89 102Z"/>
        <path fill="#0b1b2f" opacity=".76" d="M-59 102V84Q-59 78-53 78H-38Q-33 78-33 84V102ZM33 102V84Q33 78 38 78H53Q59 78 59 84V102Z"/>
        <path d="M29 103A16 16 0 0 1 61 103" fill="none" stroke="#0a192b" stroke-width="4"/>
        <path fill="#d6eeff" opacity=".14" d="M-50 57L-25 55L-64 102H-85ZM-18 55H-11L-49 102H-56ZM56 58L66 60L29 102H19Z"/>
        <path d="M0 54V64" stroke="#091828" stroke-width="4"/>
        <rect x="-12" y="62" width="24" height="6" rx="2" fill="#0a1729"/>
        <path fill="url(#point-bumper)" d="M-109.95 155L-108 126Q-106 111-90 102Q0 95 90 102Q106 111 108 126L109.95 155L108 185Q107 194 100 195L76 197H-76L-100 195Q-107 194-108 185Z"/>
        <path fill="url(#point-hood)" d="M-96 108L-89 102Q0 97 89 102L96 108L64 127Q0 134-64 127Z"/>
        <path fill="#819ab8" d="M-85 103L-75 102L-54 127ZM85 103L75 102L54 127Z"/>
        <path d="M-60 128Q0 134 60 128L48 151Q0 155-48 151Z" fill="#0d1b2b"/>
        <path d="M-55 135H55M-52 141H52M-49 147H49" stroke="#354a63" stroke-width="2"/>
        <path d="M-50 160H50L66 190H-66Z" fill="#0c1b30"/>
        <path d="M-51 169H51M-55 176H55M-59 183H59" stroke="#30435c" stroke-width="2"/>
        <rect x="-18" y="159" width="36" height="17" fill="#e2eaf6" stroke="#506580" stroke-width="1.5" rx="2"/>
        <g id="point-lamp">
          <path fill="#263e59" d="M-106 119L-58 128L-48 148L-98 141Q-105 138-106 119Z"/>
          <path fill="#effbff" d="M-102 124L-62 131L-57 139L-95 134Z"/>
          <path d="M-102 131L-97 138L-54 144" stroke="#c3ebff" stroke-width="2.4" fill="none"/>
          <path fill="#ffb755" d="M-105 124L-101 125L-97 134L-102 133Z"/>
          <path fill="#1b2e44" d="M-103 155L-77 159L-69 188L-101 184Z"/>
          <path d="M-96 162L-82 164L-77 181" stroke="#8caac5" stroke-width="3" fill="none"/>
          <path d="M-105 188L-68 193H0" stroke="#dae8f9" stroke-width="2" fill="none"/>
        </g>
        <use href="#point-lamp" transform="scale(-1 1)"/>
      </g>
      <g class="point-person" transform="translate(320 0)">
        <path fill="#e9f1fb" d="M-19 201H-7L-6 213Q-6 216-9 216H-28Q-30 212-26 210L-20 206ZM7 201H19L20 206L26 210Q30 212 28 216H9Q6 216 6 213Z"/>
        <path fill="#91a7c5" d="M-28 214H-6V216H-28ZM6 214H28V216H6Z"/>
        <path fill="#6d86aa" d="M-21 98H21L22 123L20 158L20 181L19 205H6L4 163L0 125L-4 163L-6 205H-19L-20 181L-20 158L-22 123Z"/>
        <path fill="#435c80" d="M-21 98H21V113L5 112L13 160L10 205H6L4 163L0 125L-4 163L-6 205H-12L-10 163L-14 156L-10 156L-6 119L-21 112Z"/>
        <path fill="#ecb08a" d="M-33 102H-24L-23 110L-21 116Q-21 120-24 118L-26 115L-26 126Q-31 128-33 120L-34 114ZM33 102H24L23 110L21 116Q21 120 24 118L26 115V126Q31 128 33 120L34 114Z"/>
        <path fill="#db8e62" d="M-7 21H7L8 34L0 42L-8 34Z"/>
        <path fill="#efb48e" d="M-10 11Q-11 3 0 3T10 11V15Q14 13 11 20L9 21Q6 29 0 29T-9 21L-11 20Q-14 13-10 15Z"/>
        <path fill="#422f32" d="M-10 16L-12 9Q-13 0 0 0Q12 0 11 10L10 16L7 9Q1 12-7 9Z"/>
        <path d="M-5.5 15H-4M4 15H5.5M-2 23Q0 24 2 23" stroke="#633c35" stroke-width="1.3" stroke-linecap="round" fill="none"/>
        <path fill="#ffc166" d="M-8 31Q0 38 8 31L23 37Q28 39 29 47L33 76L34 106H24L21 81L18 62L19 84L22 106Q0 110-22 106L-19 84L-18 62L-21 81L-24 106H-34L-33 76L-29 47Q-28 39-23 37Z"/>
        <path fill="#d77936" d="M-18 54L-12 82L-16 100Q0 102 21 97L22 106Q0 110-22 106L-19 84ZM20 49L23 81L28 102L34 101V106H24L21 81L18 62Z"/>
        <path d="M-9 32Q0 42 9 32M0 38V106M-9 78L-16 86M9 78L16 86" stroke="#a65b30" stroke-width="1.8" fill="none"/>
        <path d="M-34 104H-24M24 104H34" stroke="#f29b4d" stroke-width="4"/>
      </g>
      <rect class="point-water" fill="url(#point-water-fill)" x="0" y="${surface}" width="384" height="${height}"/>
      <line class="point-waterline" x1="0" x2="384" y1="${surface}" y2="${surface}" stroke="#7af6ff" stroke-width="2" opacity="${height > 0 ? 1 : 0}"/>
      </svg>
      <canvas></canvas>
      </div>
      <svg class="point-orbit-hint" aria-hidden="true" focusable="false" viewBox="0 0 64 22"
          fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M5 10c0-4 13-7 27-7s27 3 27 7c0 3-6 5-15 6m0 0 4-5m-4 5 6 3"/>
        <path d="M5 10c0 3 6 5 15 6m0 0-4-5m4 5-6 3"/>
      </svg>
    </div>`;
  }

  function writeTimestamp(stamp, time, includeYear = false) {
    stamp.dateTime = new Date(time).toISOString();
    const label = formatFixedESTFromUtc(stamp.dateTime, includeYear);
    const [date, clock] = label.split(/ (?=\d{1,2}:)/);
    stamp.textContent = date;
    if (clock) {
      const timeOfDay = document.createElement("span");
      timeOfDay.textContent = clock;
      stamp.append(" ", timeOfDay);
    }
  }

  function continuous(a, b) {
    const gap = b.time - a.time;
    return gap > 0 && gap <= Math.min(a.interval, b.interval) * 60000;
  }

  function writeStormReading(host, row) {
    const depth = Number.isFinite(row.depth) ? formatWaterDepth(row.depth) : "Unavailable";
    host.querySelector("strong").textContent = depth;
    const stamp = host.closest("dialog").querySelector("header time");
    stamp.textContent = stormTime(row.time);
    return stamp.textContent + ", " + depth;
  }

  // Shape-preserving cubic Hermite interpolation (PCHIP) on one uninterrupted run.
  function depthCurvePath(run, x, y) {
    const point = row => `${x(row.time)} ${y(row.depth)}`;
    const commands = ["M" + point(run[0])];
    if (run.length === 1) return commands[0];
    if (run.length === 2) return commands[0] + " L" + point(run[1]);

    const spans = [], slopes = [], tangents = [];
    for (let i = 1; i < run.length; i++) {
      const span = run[i].time - run[i - 1].time;
      spans.push(span);
      slopes.push((run[i].depth - run[i - 1].depth) / span);
    }
    function endTangent(span, nextSpan, slope, nextSlope) {
      const tangent = ((2 * span + nextSpan) * slope - span * nextSlope) / (span + nextSpan);
      if (Math.sign(tangent) !== Math.sign(slope)) return 0;
      if (Math.sign(slope) !== Math.sign(nextSlope) && Math.abs(tangent) > 3 * Math.abs(slope)) return 3 * slope;
      return tangent;
    }
    const last = slopes.length - 1;
    tangents.push(endTangent(spans[0], spans[1], slopes[0], slopes[1]));
    for (let i = 1; i <= last; i++) {
      const before = slopes[i - 1], after = slopes[i];
      // Horizontal tangents keep crests, troughs and flat dry intervals at the sampled depth.
      if (before === 0 || after === 0 || Math.sign(before) !== Math.sign(after)) {
        tangents.push(0);
      } else {
        const w1 = 2 * spans[i] + spans[i - 1], w2 = spans[i] + 2 * spans[i - 1];
        tangents.push((w1 + w2) / (w1 / before + w2 / after));
      }
    }
    tangents.push(endTangent(spans[last], spans[last - 1], slopes[last], slopes[last - 1]));
    for (let i = 0; i <= last; i++) {
      const a = run[i], b = run[i + 1], third = spans[i] / 3;
      const x1 = x(a.time) + (x(b.time) - x(a.time)) / 3;
      const x2 = x(b.time) - (x(b.time) - x(a.time)) / 3;
      commands.push(`C${x1} ${y(a.depth + third * tangents[i])} ${x2} ${y(b.depth - third * tangents[i + 1])} ${point(b)}`);
    }
    return commands.join(" ");
  }

  function plotStormDepths(host, rows, state) {
    const valid = rows.filter(row => Number.isFinite(row.depth));
    if (!valid.length) {
      host.textContent = "No depth estimate at this point.";
      return;
    }
    const reading = '<div class="point-forecast-reading"><strong></strong></div>';
    if (valid.length === 1) {
      host.innerHTML = reading;
      const row = valid[0];
      state.time = row.time;
      writeStormReading(host, row);
      return;
    }
    const width = Math.max(230, Math.min(620, Math.round(host.clientWidth) || 430));
    const shortLandscape = window.matchMedia("(max-height: 460px) and (orientation: landscape)").matches;
    const height = shortLandscape ? Math.max(80, Math.min(146, Math.round(window.innerHeight * .36)))
      : width < 400 ? 178 : 198;
    const left = 50, right = width - 10, bottom = height - (shortLandscape ? 21 : 28);
    const max = Math.max(...valid.map(row => row.depth));
    const top = Math.max(.5, Math.ceil(max * 2) / 2);
    const start = rows[0].time, end = rows[rows.length - 1].time;
    const x = time => left + (time - start) / Math.max(1, end - start) * (right - left);
    const y = level => bottom - (bottom - 10) * level / top;
    const runs = [];
    let run = [];
    for (const row of rows) {
      if (!Number.isFinite(row.depth)) {
        run = [];
        continue;
      }
      if (!run.length || !continuous(run.at(-1), row)) {
        run = [];
        runs.push(run);
      }
      run.push(row);
    }
    const path = runs.map(segment => depthCurvePath(segment, x, y)).join(" ");
    const singletons = runs.filter(segment => segment.length === 1).map(segment => segment[0]);
    const tick = time => time === 0 ? "Peak" : stormTime(time).replace(" peak", "");
    const grid = [0, top / 2, top].map(level =>
      `<line x1="${left}" x2="${right}" y1="${y(level)}" y2="${y(level)}" class="point-forecast-grid"/>
       <text x="${left-6}" y="${y(level)+4}" text-anchor="end">${Number(level.toFixed(2))}${level === top ? " ft" : ""}</text>`).join("");
    const description = "Estimated ground-level water depth in feet over time";
    host.innerHTML = `${reading}
      <div class="point-forecast-plot" style="--plot-left:${100*left/width}%;--plot-width:${100*(right-left)/width}%">
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${description}">
        ${grid}
        <path class="point-forecast-line" d="${path}"/>
        ${singletons.map(row => `<circle class="point-forecast-dot" cx="${x(row.time)}" cy="${y(row.depth)}" r="2"/>`).join("")}
        <line class="point-forecast-guide" y1="10" y2="${bottom}"/><circle class="point-forecast-dot point-forecast-marker" r="4"/>
        ${[start, end].map(t => `<text x="${x(t)}" y="${height - 5}" text-anchor="${t===start ? "start" : t===end ? "end" : "middle"}">${tick(t)}</text>`).join("")}
      </svg><input type="range" min="0" max="${rows.length-1}" step="any" aria-label="Storm time"></div>`;
    const slider = host.querySelector("input");
    const marker = host.querySelector(".point-forecast-marker");
    const guide = host.querySelector(".point-forecast-guide");
    let selectedIndex = -1;
    function select(index) {
      const row = rows[index];
      slider.value = end > start ? (rows.length - 1) * (row.time - start) / (end - start) : index;
      if (index === selectedIndex) return;
      selectedIndex = index;
      state.time = row.time;
      slider.setAttribute("aria-valuetext", writeStormReading(host, row));
      guide.setAttribute("x1", x(row.time));
      guide.setAttribute("x2", x(row.time));
      marker.style.display = Number.isFinite(row.depth) ? "" : "none";
      if (Number.isFinite(row.depth)) {
        marker.setAttribute("cx", x(row.time));
        marker.setAttribute("cy", y(row.depth));
      }
    }
    const nearest = time => rows.reduce((best, row, index) =>
      Math.abs(row.time - time) < Math.abs(rows[best].time - time) ? index : best, 0);
    slider.addEventListener("input", () => select(end > start
      ? nearest(start + (end - start) * slider.valueAsNumber / (rows.length - 1))
      : Math.round(slider.valueAsNumber)));
    slider.addEventListener("keydown", event => {
      const offsets = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
      const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1 : selectedIndex + offsets[event.key];
      if (!Number.isFinite(next)) return;
      event.preventDefault();
      select(Math.max(0, Math.min(rows.length - 1, next)));
    });
    const svg = host.querySelector(".point-forecast-plot svg");
    function selectAt(event) {
      const transform = svg.getScreenCTM();
      if (!transform) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
      const position = Math.max(0, Math.min(1, (point.x - left) / (right - left)));
      select(nearest(start + position * (end - start)));
    }
    svg.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      svg.setPointerCapture(event.pointerId);
      selectAt(event);
    });
    svg.addEventListener("pointermove", event => { if (svg.hasPointerCapture(event.pointerId)) selectAt(event); });
    select(Number.isFinite(state.time) ? nearest(state.time) : 0);
  }

  // Read the exact displayed frame. A Past daily maximum or ranked crest can
  // be absent from the day's quarter-hour series, or have no recorded time.
  async function showSelectedDepth(host, trigger, location, entry, mode, frame) {
    const observed = mode === "observed";
    const reading = trigger.querySelector(".point-depth-inline");
    const header = host.closest("dialog").querySelector("header");
    const stamp = header.querySelector("time");
    const onlyDate = observed && entry && dateOnly(entry);
    const time = entry && !onlyDate ? entryTimeMs(entry) : null;
    const unavailable = observed ? "This reanalysis time is unavailable." : "This forecast time is unavailable.";
    if (!entry || entry.isMissingTimelineFrame || entry.isMissingObservedHour ||
        (observed && (!frame?.entry || entry.coastalRun)) || !Number.isFinite(getStageValue(entry)) ||
        (onlyDate ? !/^\d{4}-\d{2}-\d{2}$/.test(entry.observedDate) : !Number.isFinite(time)) ||
        (reading?.hasAttribute("data-depth-frame") && Number(reading.dataset.depthFrame) !== lastRenderToken)) {
      host.textContent = unavailable + " Choose another time on the map.";
      return;
    }
    if (onlyDate) {
      stamp.dateTime = entry.observedDate;
      stamp.textContent = formatSelectedObservedDate(entry.observedDate) + " · time unknown";
    } else {
      writeTimestamp(stamp, time, observed);
    }
    // A depth popup already owns an unrounded reading. Only location-only
    // popups need a sample, and then only for the selected frame.
    let depth;
    if (reading) {
      depth = reading.dataset.depthFt ? Number(reading.dataset.depthFt) : null;
    } else {
      const sample = await sampleDepthModel(location.lat, location.lng, true);
      if (!host.isConnected) return;
      if (!sample) {
        host.textContent = "This point is outside modeled coverage.";
        return;
      }
      await prepareStreetRetentionSample(sample, location, [entry]);
      if (!host.isConnected) return;
      if (currentFloodLayer?._floodmapperFrame !== frame) {
        host.textContent = "The map time changed. Close and select the point again.";
        return;
      }
      depth = getPointDepthForHydraulicEntry(sample, entry);
    }
    if (!Number.isFinite(depth) || depth < 0) {
      host.textContent = "Depth at this point is unavailable.";
      return;
    }
    const value = formatDepthQueryValue(depth);
    header.querySelector("strong").textContent = value;
    host.innerHTML = floodScene(depth);
    // Commit the exact reading and static elevation before any 3D setup.
    const scene = host.querySelector(".point-scene");
    scene.setAttribute("aria-label", value + " · " + stamp.textContent + ". " + scene.getAttribute("aria-label"));
    setTimeout(() => {
      if (scene.closest("dialog")?.open && scene.isConnected) enableDepthOrbit(scene,depth);
    }, 0);
  }

  async function openPointChart(trigger) {
    const popup = persistentFloodPopup;
    const element = trigger.closest(".leaflet-popup,.maplibregl-popup");
    if (!popup || !element || (element.classList.contains("leaflet-popup")
      ? element !== popup.getElement() : element._shorelyForecastPopup !== popup)) return;
    const location = popup.getLatLng();
    const frame = currentFloodLayer?._floodmapperFrame;
    const mode = displayedMode();
    const entry = frame?.entry || currentSeriesHours[currentHourIndex];
    const rawSeries = frame?.series || (mode === currentDataMode ? currentRawSeriesHours : []);
    const previous = document.querySelector("dialog.point-forecast-dialog");
    previous?.close();
    previous?.remove();
    const dialog = document.createElement("dialog");
    dialog.className = "point-forecast-dialog";
    const visualize = mode === "forecast" || mode === "observed";
    // Native dialog focus management restores the popup control on close.
    dialog.setAttribute("aria-modal", "true");
    const title = window.getPointDepthChartTitle(mode);
    const hostLabel = visualize ? "Close visualization" : "Close chart";
    dialog.innerHTML = `<header>${visualize ? "<strong></strong>" : '<h2 id="point-forecast-title"></h2>'}<time></time>
      <button class="centered-close-control" type="button" autofocus aria-label="${hostLabel}">×</button></header>
      <div class="point-forecast-body" role="status">Loading depth…</div>`;
    if (visualize) {
      dialog.classList.add("point-outlook");
      dialog.setAttribute("aria-label", title);
    } else {
      dialog.setAttribute("aria-labelledby", "point-forecast-title");
      dialog.querySelector("h2").textContent = title;
    }
    const host = dialog.querySelector(".point-forecast-body");
    (document.fullscreenElement || document.body).appendChild(dialog);
    dialog.querySelector("button").addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    // WebKit can leave a tapped button unfocused. Give the native dialog
    // the correct popup control to restore when it closes.
    trigger.focus({preventScroll:true});
    dialog.showModal();
    const open = () => dialog.open && dialog.isConnected;
    try {
      if (mode === "forecast") {
        if (entry?.isPhysicsForecast || entry?.physicsFrame || entry?.physicsDailyMaximum) {
          host.textContent = "Point forecast unavailable for this physics cycle.";
          return;
        }
        const scenario = entry?.coastalScenario || currentForecastScenario;
        const entries = await forecastEntries(rawSeries, scenario);
        if (!open()) return;
        if (!entries.length) {
          host.textContent = "No forecast for this selection.";
          return;
        }
        const time = entry && entryTimeMs(entry);
        if (!Number.isFinite(time) || !entries.some(row => entryTimeMs(row) === time &&
            !row.isMissingTimelineFrame && Number.isFinite(getStageValue(row))) ||
            entries.some(row => (entry.coastalRun && row.coastalRun && row.coastalRun !== entry.coastalRun) ||
              (row.coastalScenario && row.coastalScenario !== scenario))) {
          host.textContent = "This forecast time is unavailable. Choose another time on the map.";
          return;
        }
      }
      if (visualize) {
        await showSelectedDepth(host, trigger, location, entry, mode, frame);
        return;
      }
      const entries = rawSeries.filter(row => Number.isFinite(row.offsetHours));
      if (!entries.length) {
        host.textContent = "No depth data for this selection.";
        return;
      }
      const sample = await sampleDepthModel(location.lat, location.lng, true);
      if (!open()) return;
      if (!sample) {
        host.textContent = "Outside modeled coverage.";
        return;
      }
      await prepareStreetRetentionSample(sample, location, entries);
      if (!open()) return;
      const rows = entries.map(entry => {
        const depth = entry.isMissingTimelineFrame || entry.isMissingObservedHour ? null
          : getPointDepthForHydraulicEntry(sample, entry);
        return {
          time: entry.offsetHours * hour,
          interval: entry.timelineIntervalMinutes === 60 || entry.observationInterval === "1hour" ? 60 : 15,
          depth: Number.isFinite(depth) && depth >= 0 ? depth : null
        };
      });
      const state = { time: Number.isFinite(entry?.offsetHours) ? entry.offsetHours * hour : null };
      function render() {
        if (!open()) return;
        const restoreSlider = document.activeElement === host.querySelector("input");
        host.removeAttribute("role");
        plotStormDepths(host, rows, state);
        if (restoreSlider) host.querySelector("input")?.focus({preventScroll:true});
      }
      render();
      let resizeFrame;
      const onResize = () => {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(render);
      };
      window.addEventListener("resize", onResize);
      dialog.addEventListener("close", () => {
        window.removeEventListener("resize", onResize);
        cancelAnimationFrame(resizeFrame);
      }, { once: true });
    } catch (error) {
      if (open()) host.textContent = mode === "forecast" ? "Forecast unavailable. Close and try again."
        : "Depth unavailable. Close and try again.";
      console.warn("Point depth could not be loaded.", error);
    }
  }

  document.addEventListener("click", event => {
    const trigger = event.target.closest?.("button.point-forecast-action");
    if (!trigger || !trigger.closest(".leaflet-popup,.maplibregl-popup")) return;
    event.stopPropagation();
    openPointChart(trigger);
  }, true);
})();
