// Highlands' routed flood frames and point queries use the same municipal terrain grid.
(() => {
  "use strict";
  const MISSING = -32768;
  const UNREACHABLE = 32767;
  // Below every supported terrain or sill, for the freely receding tidal head.
  const FREE_OUTLET = MISSING + 1;
  const FIELDS = 7;
  const WET_EPSILON_FT = 1e-8;
  const HISTORY_HOURS = 25;
  const HOUR_MS = 3600000;
  const NATIVE_HISTORY = Symbol.for("highlands.nativeGaugeHistory");
  const CANONICAL_HISTORY = Symbol("highlands.canonicalTimeline");

  // Same three-point curve and release fractions as Avalon. Heights are local
  // NAVD88 feet here, with entry and outlet calculations in tenths of a foot.
  function fillingPenalty(stage, {minor, moderate, major}) {
    if (stage < minor || stage >= major) return 0;
    const minorWeight = (stage - moderate) * (stage - major) / ((minor - moderate) * (minor - major));
    const moderateWeight = (stage - minor) * (stage - major) / ((moderate - minor) * (moderate - major));
    return Math.max(0, minorWeight + 0.25 * moderateWeight);
  }

  function ebbForHistory(history) {
    const current = history.at(-1);
    const epsilon = 0.025;
    const prior = history.slice(0, -1).reverse();
    const trendLevel = current.nativeLevel ?? current.level;
    const trend = prior.find(sample => Math.abs(sample.level - trendLevel) > epsilon);
    if (!trend || trend.level < trendLevel) return null;
    let crest = null, sawAscent = false;
    for (const sample of prior) {
      if (crest && sample.level < crest.level - epsilon) {
        sawAscent = true;
        break;
      }
      if (!crest || sample.level > crest.level) crest = sample;
    }
    if (!crest || crest.level <= current.level) return null;
    const hours = (current.time - crest.time) / HOUR_MS;
    const timedCrest = sawAscent || crest.row.isOfficialCrestFrame ||
      (crest.row.isHistoricalCrestOnly && crest.row.crestTimeKnown);
    return {level: crest.level, hours, timedCrest};
  }

  function predictedTideFt(time, extrema) {
    const minute = time / 60000;
    let left = 0, right = extrema.length;
    while (left < right) {
      const mid = (left + right) >>> 1;
      if (extrema[mid][0] < minute) left = mid + 1;
      else right = mid;
    }
    const before = extrema[left - 1], after = extrema[left];
    if (after?.[0] === minute) return after[1] / 1000;
    if (!before || !after || before[2] === after[2] || after[0] - before[0] > 540) return null;
    const fraction = (minute - before[0]) / (after[0] - before[0]);
    return (before[1] + (after[1] - before[1]) * (1 - Math.cos(Math.PI * fraction)) / 2) / 1000;
  }

  function localObservation(row) {
    if (!row || row.isLewesSurrogate || missing(row)) return false;
    if (!row.observedDate && !row.observationInterval && !row[NATIVE_HISTORY] &&
        !String(row.source || "").startsWith("usgs-")) return false;
    if (row?.sourceStationId) return String(row.sourceStationId) === require("./config.json").site.usgsGaugeId;
    return Boolean(row?.observedDate && row[NATIVE_HISTORY]?.some(r => r.sourceStationId === require("./config.json").site.usgsGaugeId));
  }

  function hasSurge(sample, extrema, navdOffset) {
    const {row, level, time} = sample;
    if (Number.isFinite(row?.tideMllwFt)) return level - navdOffset - row.tideMllwFt > 0.005;
    if (Number.isFinite(row?.surgeFt)) return row.surgeFt > 0.005;
    if (!extrema || !localObservation(row)) return false;
    const tide = predictedTideFt(time, extrema);
    return tide !== null && level - navdOffset - tide >= 0.5;
  }

  function surgeForHistory(history, thresholds, extrema, navdOffset) {
    const current = history.at(-1);
    if (history.length < 2 || !hasSurge(current, extrema, navdOffset)) return null;
    const cutoff = current.time - 8 * HOUR_MS;
    const lag = crest => {
      if (crest.level < thresholds.moderate || crest.level <= current.level ||
          !hasSurge(crest, extrema, navdOffset)) return null;
      const hours = (current.time - crest.time) / HOUR_MS;
      const u = hours <= 6 ? hours / 6 : (8 - hours) / 2;
      const amplitude = crest.level >= thresholds.major ? 1.5 : 0.75;
      return {level: crest.level, time: crest.time, hours, addition: amplitude * u * u * (3 - 2 * u)};
    };
    let low = current.level, high = null;
    for (let i = history.length - 2; i >= 0; i--) {
      const point = history[i];
      if (high && point.level < high.level - 0.025) {
        const found = lag(high);
        if (found) return found;
        high = null;
        low = point.level;
      }
      if (!high && point.time <= cutoff) break;
      low = Math.min(low, point.level);
      if (point.level > low + 0.025 && (!high || point.level > high.level)) {
        if (point.time <= cutoff) break;
        high = point;
      }
    }
    return high && (high.row.isOfficialCrestFrame || (high.row.isHistoricalCrestOnly && high.row.crestTimeKnown))
      ? lag(high) : null;
  }

  function routedWater(history, thresholds, maximumStage, extrema = null, navdOffset = -2.13) {
    const exact = level => Math.min(maximumStage, level);
    const levels = history.map(sample => 10 * exact(sample.level));
    const water = storageHistory(levels);
    const stage = water.stage / 10;
    const ebb = ebbForHistory(history);
    const elapsed = ebb?.timedCrest ? ebb.hours : Infinity;
    let remaining = 1;
    if (ebb) {
      if (elapsed <= 0.25) remaining = stage < thresholds.moderate ? 2 / 3 : 1 / 2;
      else if (elapsed <= 0.5) remaining = stage < thresholds.moderate ? 1 / 3 : 0;
      else remaining = 0;
    }
    const admissionHead = 10 * (stage - remaining * fillingPenalty(stage, thresholds));
    const developedHeads = levels.map(level => level - 10 * fillingPenalty(level / 10, thresholds));
    const developedStorage = storageHistory(levels, developedHeads);
    const lag = surgeForHistory(history, thresholds, extrema, navdOffset);
    const crestLevel = lag ? exact(lag.level) : 0;
    const delayedHead = water.stage + 10 * (lag?.addition || 0);
    const developedCrestHead = 10 * (crestLevel - fillingPenalty(crestLevel, thresholds));
    const crest = 10 * crestLevel;
    return {
      ...water, ebb, lag, admissionHead,
      // A cache hit needs the same retention history, current admission and timed ebb.
      key: JSON.stringify([developedStorage.turns, admissionHead, Boolean(ebb), crest, delayedHead]),
      depth(ground, fill, outlet, developed) {
        if (fill === MISSING || fill === UNREACHABLE) return 0;
        const outletHead = (developed ? developedStorage : water).surface(fill, outlet);
        let head = outletHead;
        if (developed && water.stage >= fill) {
          head = ebb && admissionHead > ground ? water.stage : admissionHead;
        }
        // An outlet sill describes where gravity flow stops. It does not establish
        // a standing water level in every LiDAR depression for the whole replay.
        // Track the low since the last entry so a sub-sill rebound cannot refill it.
        head = Math.min(head, water.surface(fill, FREE_OUTLET));
        if (lag?.addition > 0 && crest >= fill) {
          const crestHead = developed ? developedCrestHead : crest;
          // Where the entry is closed, a lower outlet may already have released
          // the water. A surge allowance cannot replace that lost volume.
          const available = water.stage >= fill ? crestHead : Math.min(crestHead, outletHead);
          head = Math.max(head, Math.min(delayedHead, available));
        }
        return Math.max(0, head - ground);
      }
    };
  }

  // During any monotone interval, the endpoint produces the same storage as all
  // intermediate heads. On a falling limb its starting crest is retained as well.
  function compactLevels(chronological) {
    const turns = [];
    for (const head of chronological) {
      const n = turns.length;
      if (head === turns[n - 1]) continue;
      if (n > 1 && (turns[n - 1] - turns[n - 2]) * (head - turns[n - 1]) > 0) turns[n - 1] = head;
      else turns.push(head);
    }
    return turns;
  }

  // Each routed threshold pair shares a hydraulic head across its grid cells.
  // Heights and tide levels are expressed in tenths of a foot until presentation.
  function storageHistory(levels, heads = null) {
    // On developed land the penalty starts abruptly at minor. Keep a turn
    // when either the raw tide or the effective local head changes direction.
    const steps = [];
    const source = heads ? levels : compactLevels(levels);
    for (const [i, tide] of source.entries()) {
      const head = heads?.[i] ?? tide;
      const last = steps.at(-1), before = steps.at(-2);
      if (last?.[0] === tide && last[1] === head) continue;
      if (before) {
        const direction = Math.sign(tide - last[0]);
        if (direction && Math.sign(last[0] - before[0]) === direction &&
            Math.sign(last[1] - before[1]) === direction && Math.sign(head - last[1]) === direction) steps.pop();
      }
      steps.push([tide, head]);
    }
    const peak = Math.max(...source), stage = source.at(-1), cache = new Map();
    function surface(fill, outlet) {
      if (fill === MISSING || fill === UNREACHABLE || fill > peak) return -Infinity;
      if (!heads && stage >= fill && outlet <= fill) return stage;
      const key = (fill + 32768) * 65536 + outlet + 32768;
      if (cache.has(key)) return cache.get(key);
      let water = -Infinity;
      for (const [tide, head] of steps) {
        if (tide >= fill && water < head) water = head;
        if (tide < water && outlet !== UNREACHABLE && outlet !== MISSING) {
          water = Math.min(water, Math.max(tide, outlet));
        }
      }
      cache.set(key, water);
      return water;
    }
    return {stage, peak, turns: steps, surface};
  }

  function intervalMinutes(row) {
    if (row?.observationInterval === "instantaneous") return 30;
    const minutes = Number(row?.timelineIntervalMinutes);
    if (minutes > 0 && minutes <= 60) return minutes;
    return row?.observationInterval === "15min" ? 15 : 60;
  }

  function missing(row) {
    return !row || row.isDailyPeakOnly || row.isDailyMaximum || row.isMissingObservedHour || row.isMissingTimelineFrame;
  }

  function timedHistory(entry, series, stage, levelOf, timeOf) {
    const current = {row: entry, level: stage, time: entry ? timeOf(entry) : NaN};
    if (missing(entry) || !Number.isFinite(current.time)) return [current];
    const rows = new Map();
    const native = entry[NATIVE_HISTORY] || [];
    const nativeStart = native.length ? timeOf(native[0]) : Infinity;
    const nativeEnd = native.length ? timeOf(native.at(-1)) : -Infinity;
    const exact = native.find(row => timeOf(row) === current.time && Number.isFinite(levelOf(row)) &&
      (!entry.sourceStationId || row.sourceStationId === entry.sourceStationId));
    if (exact) current.nativeLevel = levelOf(exact);
    for (const list of [entry.hydraulicAntecedents, series, entry[CANONICAL_HISTORY], native]) {
      if (!Array.isArray(list)) continue;
      for (const row of list) {
        const time = timeOf(row);
        if (!Number.isFinite(time) || time >= current.time || current.time - time > HISTORY_HOURS * HOUR_MS) continue;
        // Inside the native record the actual readings establish the crest and
        // outages. Time-bucket maxima cannot bridge a missing measurement.
        if (list !== native && time >= nativeStart && time <= nativeEnd &&
            !(entry.sourceStationId && row.sourceStationId && entry.sourceStationId !== row.sourceStationId)) continue;
        rows.set(time, {row, time, level: levelOf(row)});
      }
    }
    const history = [current];
    let later = current, station = entry.sourceStationId, event = entry.observationEventId;
    for (const sample of Array.from(rows.values()).sort((a, b) => b.time - a.time)) {
      const {row, time, level} = sample;
      if (missing(row) || !Number.isFinite(level)) break;
      const gap = later.time - time;
      const limits = [intervalMinutes(row), intervalMinutes(later.row)];
      const maxGap = row.observationInterval === "instantaneous" || later.row.observationInterval === "instantaneous"
        ? 30 : Math.min(...limits);
      if (gap > maxGap * 60000 + 1000) break;
      if (station && row.sourceStationId && station !== row.sourceStationId) break;
      if (event && row.observationEventId && event !== row.observationEventId) break;
      station ||= row.sourceStationId;
      event ||= row.observationEventId;
      history.push(sample);
      later = sample;
    }
    return history.reverse();
  }

  function evaluate(fields, offset, water, developed = false) {
    const ground = fields[offset];
    if (ground === MISSING) return null;
    const depth = (fill, outlet) => water.depth ? water.depth(ground, fill, outlet, developed)
      : Math.max(0, water.surface(fill, outlet) - ground);
    const model = depth(fields[offset + 1], fields[offset + 2]);
    const possible = depth(fields[offset + 3], fields[offset + 4]);
    const gateOpen = depth(fields[offset + 5], fields[offset + 6]);
    return {model: model / 10, possible: possible / 10, gateOpen: gateOpen / 10,
      uncertain: Math.abs(model - possible) > 1e-6 || Math.abs(model - gateOpen) > 1e-6};
  }

  // Screening assumptions for overland travel and local storage (feet and minutes).
  const TRAVEL_BANDS = 4; // Surface, pipe and gate travel seconds, followed by the road flag.
  // The route grid uses reference speeds of 60 ft/min on land and 240 on roads.
  // Scaling both speeds equally preserves the fastest path through mixed terrain.
  const INFLOW_RATE_SCALE = 0.5;
  const LAND_FILL_FT_PER_MIN = (6 / 60) * INFLOW_RATE_SCALE;
  const ROAD_FILL_FT_PER_MIN = (24 / 60) * INFLOW_RATE_SCALE;
  const GRATE_FILL_FT_PER_MIN = 0.6 / 60;
  const RELEASE_FT_PER_MIN = 1.2 / 60;
  const BELOW_OUTLET_FT_PER_MIN = 0.8 / 60;

  // Avalon ec556ca: water trapped below a finite, positive escape sill
  // loses its isolated depth linearly over 12 hours from the downcrossing.
  const STORAGE_LOSS_MINUTES = 12 * 60;
  function retainedAt(episodes, minute) {
    let held = 0;
    for (let i = episodes.length - 1; i >= 0; i--) {
      const age = minute - episodes[i].minute;
      if (age >= STORAGE_LOSS_MINUTES) break;
      if (age >= 0) held = Math.max(held, episodes[i].depth * (1 - age / STORAGE_LOSS_MINUTES));
    }
    return held;
  }

  function travelMinutes(referenceSeconds) {
    if (referenceSeconds === UNREACHABLE || referenceSeconds === MISSING) return -1;
    return Math.ceil(referenceSeconds / INFLOW_RATE_SCALE / 15) / 4;
  }

  function moveStorage(depth, minutes, supply, drainHead, canEnter, outletDepth, fillRate) {
    if (minutes <= 0) return depth;
    if (canEnter && supply > depth) return Math.min(supply, depth + minutes * fillRate);
    const target = Math.max(0, canEnter ? supply : 0, drainHead);
    if (depth <= target) return depth;
    const aboveOutlet = Math.max(0, depth - outletDepth);
    const freeMinutes = Math.min(minutes, aboveOutlet / RELEASE_FT_PER_MIN);
    return Math.max(target, depth - freeMinutes * RELEASE_FT_PER_MIN -
      (minutes - freeMinutes) * BELOW_OUTLET_FT_PER_MIN);
  }

  // A gauge pulse is read at its upstream departure time. Integrate water already
  // received at each ground/sill/outlet tuple, independently of frame order or FPS.
  // Attenuation describes nearby developed land. The routing grid already
  // supplies the actual wall elevations, outlet sills and travel times.
  function admissionPenalty(tide, thresholds) {
    return tide < thresholds.minor ? Math.max(0, tide - (thresholds.minor - 1))
      : fillingPenalty(tide, thresholds);
  }

  function travelWater(history, thresholds, maximumStage, extrema = null, navdOffset = -2.13) {
    const last = history.at(-1);
    let stage = Math.min(last.level, maximumStage), selectedMinute = 0;
    const peak = Math.min(maximumStage, Math.max(...history.map(p => p.level)));
    // A single undated or peak-only record has no duration. It is an equilibrium
    // scenario. A dated first observation after a gap starts inland storage dry.
    if (!Number.isFinite(last.time) || (history.length === 1 &&
        (last.row?.isDailyMaximum || last.row?.isDailyPeakOnly || last.row?.isHistoricalCrestOnly || last.row?.isOfficialCrestFrame))) {
      return {stage, peak, key: "snapshot|" + stage, depthAt(g,f,o,developed,delay,road,grate = false) {
        if (g === MISSING || f === MISSING || f === UNREACHABLE || delay < 0) return 0;
        const head = stage - (grate ? 0 : developed) * admissionPenalty(stage, thresholds);
        if (grate ? head * 10 <= f : head * 10 < f) return 0;
        return Math.max(0, head - g/10);
      }};
    }
    const track = history.map((point, i) => {
      const tide = Math.min(maximumStage, point.level);
      const prefix = history.slice(0,i+1);
      // The same local resistance applies on either limb. Delayed inflow and
      // the outlet storage balance, below, determine the water left on ebb.
      const penalty = admissionPenalty(tide, thresholds);
      const lag = surgeForHistory(prefix, thresholds, extrema, navdOffset)?.addition || 0;
      return {minute: (point.time-last.time)/60000, tide, developed: tide - penalty, lag};
    });
    const traces = new Map(), positions = new Map();
    function update(depth, left, right, fraction, ground, fill, outletDepth, developed, fillRate, escape) {
      const duration = right.minute - left.minute;
      if (fraction <= 0 || duration <= 0) return depth;
      const delta = right.tide - left.tide;
      const local = left.tide + developed * (left.developed - left.tide);
      const localDelta = right.tide + developed * (right.developed - right.tide) - local;
      const crossing = localDelta ? (fill - local) / localDelta : -1;
      const part = (start, end, open) => {
        const head = local + end*localDelta - ground;
        const lag = left.lag + end*(right.lag-left.lag);
        const ocean = left.tide + end*delta;
        // Surge can slow release of existing water, including into the next rise.
        // It never supplies a closed route. A free lower outlet can still drain.
        // A sub-sill tide cannot support water in an isolated basin.
        const drainHead = open ? Math.max(head, ocean + lag - ground) : left.tide + (start+end)*0.5*delta <= escape ? 0 :
          Math.min(ocean + lag - ground, Math.max(outletDepth, ocean - ground));
        return moveStorage(depth, duration*(end-start), head, drainHead, open, outletDepth, fillRate);
      };
      const advance = (start, end) => {
        depth = part(start, end, local + localDelta*(start+end)*0.5 > fill);
      };
      const outletCrossing = delta ? (escape - left.tide) / delta : -1;
      const inletInside = crossing > 0 && crossing < fraction;
      if (outletCrossing > 0 && outletCrossing < fraction && outletCrossing !== crossing) {
        const cuts = inletInside
          ? [Math.min(crossing, outletCrossing), Math.max(crossing, outletCrossing), fraction]
          : [outletCrossing, fraction];
        let start = 0;
        for (const end of cuts) {
          advance(start, end);
          start = end;
        }
      } else if (inletInside) {
        advance(0, crossing);
        advance(crossing, fraction);
      } else {
        advance(0, fraction);
      }
      return depth;
    }
    function depthAt(g, f, o, developed, delay, road = false, grate = false) {
      if (delay < 0 || g === MISSING || f === UNREACHABLE || f === MISSING || f > peak*10 + 1e-8) return 0;
      if (!grate && delay === 0 && f <= 0) return Math.max(0, stage-g/10);
      const minute = selectedMinute-delay;
      if (minute <= track[0].minute) return 0;
      let pos = positions.get(delay);
      if (!pos) {
        let lo = 0, hi = track.length-1;
        while (lo+1 < hi) {
          const mid = (lo+hi) >>> 1;
          if (track[mid].minute <= minute) lo = mid; else hi = mid;
        }
        pos = {i:lo, fraction:(minute-track[lo].minute)/(track[hi].minute-track[lo].minute)};
        positions.set(delay,pos);
      }
      const ground=g/10, fill=f/10, outletDepth=Math.max(0,(o-g)/10);
      const fillRate = grate ? GRATE_FILL_FT_PER_MIN : road ? ROAD_FILL_FT_PER_MIN : LAND_FILL_FT_PER_MIN;
      // Keep the full signed terrain triplet exactly representable in JS.
      const terrainKey = ((g+32768)*65536 + f+32768)*65536 + o+32768;
      const classKey = 4*Math.round(developed*8) + 2*Number(grate) + Number(road);
      let byTerrain = traces.get(classKey);
      if (!byTerrain) traces.set(classKey, byTerrain = new Map());
      const key = terrainKey;
      const basin = f > 0 && f <= 200 && o > 0 && o <= 200 && o > g;
      const escape = basin ? o/10 : -Infinity;
      let trace = byTerrain.get(key);
      if (!trace) {
        const depths = new Float64Array(track.length), episodes = [];
        let recharged = false;
        for (let i=1; i<track.length; ++i) {
          const left = track[i-1], right = track[i], before = depths[i-1];
          const advance = fraction => update(before, left, right, fraction, ground, fill, outletDepth, developed, fillRate, escape);
          const free = advance(1);
          if (basin && left.tide >= escape && right.tide < escape) {
            const fraction = (left.tide - escape) / (left.tide - right.tide);
            const minute = left.minute + fraction * (right.minute - left.minute);
            const atSill = advance(fraction);
            if (recharged || atSill > before + WET_EPSILON_FT) {
              const trapped = Math.min(outletDepth, Math.max(atSill, retainedAt(episodes, minute)));
              if (trapped > WET_EPSILON_FT) episodes.push({minute, depth: trapped});
            }
            recharged = false;
          } else if (basin && free > before + WET_EPSILON_FT) {
            // A smaller tide that never supplies new water cannot restart the clock.
            recharged = true;
          }
          depths[i] = episodes.length ? Math.max(free, retainedAt(episodes, right.minute)) : free;
        }
        trace = {depths, episodes};
        byTerrain.set(key, trace);
      }
      const {depths, episodes} = trace;
      if (pos.fraction === 1) return depths[pos.i+1];
      const free = update(depths[pos.i], track[pos.i], track[pos.i+1],
        pos.fraction, ground, fill, outletDepth, developed, fillRate, escape);
      return episodes.length ? Math.max(free, retainedAt(episodes, minute)) : free;
    }
    return {stage, peak, key: JSON.stringify(track.map(p=>[p.minute,p.tide,p.developed,p.lag])), depthAt,
      selectTime(time, level) {
        selectedMinute = (time-last.time)/60000;
        if (selectedMinute < track[0].minute || selectedMinute > 0) throw Error("Time outside forcing series");
        stage = this.stage = Math.min(maximumStage, level);
        positions.clear();
      }
    };
  }

  function grateDepth(fields, i, water, head, delay) {
    if (delay < 0) return 0;
    return water.depthAt(fields[i], head, Math.min(head, fields[i+4]), false, delay, false, true);
  }

  function travelPoint(fields, i, travel, cell, water, developed, grates = null) {
    if (fields[i] === MISSING) return null;
    const base = TRAVEL_BANDS * cell;
    const road = travel[base+3] === 1;
    const depth = (route, outlet) => water.depthAt(fields[i], fields[i+1+2*route], fields[i+outlet],
      developed, travelMinutes(travel[base+route]), road);
    const surface = depth(0,2);
    const backup = grates ? grateDepth(fields,i,water,grates[2*cell],travelMinutes(grates[2*cell+1])) : 0;
    const model = Math.max(surface, backup);
    const possible = Math.max(depth(0,4), depth(1,4));
    const gateOpen = Math.max(depth(0,6), depth(1,6), depth(2,6));
    return {model, surface, backup, possible, gateOpen,
      uncertain: Math.abs(model-surface)>1e-7 || Math.abs(model-possible)>1e-7 || Math.abs(model-gateOpen)>1e-7};
  }

  function surfaceGroups(fields, indices, travel, developed, grates = null) {
    const count = developed.length, ids = new Uint32Array(count), groups = [], lookup = new Map();
    for (let cell=0; cell<count; ++cell) {
      const id = indices ? indices[cell] : cell, offset = id*FIELDS;
      const delay = travelMinutes(travel[TRAVEL_BANDS*cell]);
      const head = grates ? grates[2*cell] : UNREACHABLE;
      const arrival = grates ? travelMinutes(grates[2*cell+1]) : -1;
      if (fields[offset] === MISSING || ((delay < 0 || fields[offset+1] === UNREACHABLE) && arrival < 0)) continue;
      const road = travel[TRAVEL_BANDS*cell+3] === 1, built = developed[cell] === 1;
      const key = (id*65536 + delay*4)*4 + 2*Number(built) + Number(road);
      let byGrate = lookup.get(key);
      if (!byGrate) lookup.set(key, byGrate = new Map());
      const grateKey = (head+32768)*65536 + arrival*4+4;
      let group = byGrate.get(grateKey);
      if (!group) {
        groups.push({offset, delay, built, road, head, arrival});
        group = groups.length;
        byGrate.set(grateKey, group);
      }
      ids[cell] = group;
    }
    return {ids, groups};
  }

  function paintTravel(fields, grouped, rgba, water, mode, palette) {
    const colors = new Uint32Array(grouped.groups.length+1);
    const bytes = new Uint8Array(colors.buffer);
    grouped.groups.forEach(({offset:i, delay, built, road, head, arrival}, j) => {
      const surface = water.depthAt(fields[i],fields[i+1],fields[i+2],built,delay,road);
      const backup = grateDepth(fields,i,water,head,arrival);
      const depth = Math.max(surface,backup);
      if (depth <= WET_EPSILON_FT) return;
      const color = mode === "depth" ? palette.depthColors[band(depth,palette.depthBreaks)]
        : palette.stageColors[band((backup > surface ? head : fields[i+1])/10,palette.thresholds)];
      const p = 4*(j+1);
      bytes[p]=color[0]; bytes[p+1]=color[1]; bytes[p+2]=color[2]; bytes[p+3]=225;
    });
    const pixels = new Uint32Array(rgba.buffer,rgba.byteOffset,grouped.ids.length);
    for (let i=0; i<pixels.length; ++i) pixels[i]=colors[grouped.ids[i]];
  }

  // A cartographic comparison, applied after routing. Alpha > 0 belongs to the
  // hydraulic frame, including retained water and water that emerged at a grate.
  const UNCERTAINTY_MIN_DEPTH_FT = 0.25;
  function paintBathtub(rgba, fields, indices, grid, stage) {
    if (!Number.isFinite(stage)) return;
    const highestGroundTenths = (stage - UNCERTAINTY_MIN_DEPTH_FT) * 10;
    for (let run = 0; run < grid.landRuns.length; run += 2) {
      const end = grid.landRuns[run + 1];
      for (let cell = grid.landRuns[run]; cell < end; ++cell) {
        const p = cell * 4;
        if (rgba[p+3]) continue;
        const ground = fields[(indices ? indices[cell] : cell) * FIELDS];
        if (ground === MISSING || ground > highestGroundTenths + 1e-8) continue;
        // North Wildwood uses a uniform green for uncertain cells in both modes.
        rgba[p] = 99;
        rgba[p+1] = 212;
        rgba[p+2] = 113;
        rgba[p+3] = 205;
      }
    }
  }

  function band(depthFt, thresholds) {
    let i = 0;
    while (i < thresholds.length && depthFt >= thresholds[i] - 1e-8) ++i;
    return i;
  }

  function paint(fields, rgba, water, mode, palette, developed = false, developedCells = null) {
    const {depthColors, depthBreaks, stageColors, thresholds} = palette;
    for (let i = 0, p = 0; i < fields.length; i += FIELDS, p += 4) {
      const result = evaluate(fields, i, water, developedCells ? developedCells[p / 4] : developed);
      if (!result || result.model <= WET_EPSILON_FT) continue;
      const color = mode === "depth"
        ? depthColors[band(result.model, depthBreaks)]
        : stageColors[band(fields[i + 1] / 10, thresholds)];
      rgba[p] = color[0];
      rgba[p + 1] = color[1];
      rgba[p + 2] = color[2];
      rgba[p + 3] = 225;
    }
  }

  async function readGridBytes(response) {
    if (!response.ok) throw new Error("Highlands flood controls are unavailable (HTTP " + response.status + ").");
    let data = await response.arrayBuffer();
    const header = new Uint8Array(data, 0, Math.min(2, data.byteLength));
    // Some hosts already apply Content-Encoding: gzip to the stored .gz file.
    if (header[0] === 0x1f && header[1] === 0x8b) {
      const inflated = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
      data = await new Response(inflated).arrayBuffer();
    }
    return data;
  }

  async function decodeGrid(response, count, bands = FIELDS) {
    const data = await readGridBytes(response);
    if (data.byteLength !== count * bands * 2) throw new Error("Highlands flood-control grid dimensions do not match the map.");
    if (new Uint8Array(new Uint16Array([1]).buffer)[0] === 1) return new Int16Array(data);
    const fields = new Int16Array(count * bands), view = new DataView(data);
    for (let i = 0; i < fields.length; ++i) fields[i] = view.getInt16(i * 2, true);
    return fields;
  }

  async function decodeIndexedGrid(response, count) {
    const data = await readGridBytes(response);
    const header = new DataView(data);
    if (data.byteLength < 12 || header.getUint32(0) !== 0x48434931 ||
        header.getUint32(4, true) !== count) throw new Error("Invalid Highlands indexed grid dimensions.");
    const classes = header.getUint32(8, true);
    const indexOffset = 12 + classes * FIELDS * 2;
    if (!classes || classes > 65536 || data.byteLength !== indexOffset + count * 2) {
      throw new Error("Invalid Highlands indexed grid length.");
    }
    let fields = new Int16Array(data, 12, classes * FIELDS), indices = new Uint16Array(data, indexOffset, count);
    if (new Uint8Array(new Uint16Array([1]).buffer)[0] !== 1) {
      fields = Int16Array.from(fields, (_, i) => header.getInt16(12 + i * 2, true));
      indices = Uint16Array.from(indices, (_, i) => header.getUint16(indexOffset + i * 2, true));
    }
    if (indices.some(id => id >= classes)) throw new Error("Invalid Highlands cell class.");
    return {fields, indices};
  }

  // All cells in a class have identical ground and fill/outlet elevations for
  // every scenario. Evaluate each class once, then copy its exact RGBA bytes.
  function paintIndexed(fields, indices, rgba, water, mode, palette, developedCells = null) {
    const colors = new Uint32Array(fields.length / FIELDS);
    paint(fields, new Uint8Array(colors.buffer), water, mode, palette);
    const developed = new Uint32Array(colors.length);
    if (developedCells) paint(fields, new Uint8Array(developed.buffer), water, mode, palette, true);
    const pixels = new Uint32Array(rgba.buffer, rgba.byteOffset, indices.length);
    if (developedCells) {
      for (let i = 0; i < pixels.length; ++i) pixels[i] = (developedCells[i] ? developed : colors)[indices[i]];
    } else {
      for (let i = 0; i < pixels.length; ++i) pixels[i] = colors[indices[i]];
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {storageHistory, timedHistory, routedWater, fillingPenalty, ebbForHistory, predictedTideFt, surgeForHistory,
      evaluate, paint, decodeGrid, decodeIndexedGrid, paintIndexed, travelWater, travelPoint, surfaceGroups, paintTravel, paintBathtub, travelMinutes, NATIVE_HISTORY, CANONICAL_HISTORY};
    return;
  }

})();
