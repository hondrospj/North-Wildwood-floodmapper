import "../assets/municipal-time.js";
import fs from "node:fs/promises";
import path from "node:path";

const endpoint = "http://173.15.136.30/datawise/DashBoards/getSingleSensorData.php";
const outputDir = path.resolve("city-gauge/data");
const currentYear = new Date().getUTCFullYear();
const years = Array.from({ length: currentYear - 2017 + 1 }, (_, index) => 2017 + index);
const scheduled = process.argv.includes("--scheduled");
const gapMs = 30 * 60 * 1000;
const eventSeparationMs = 6 * 60 * 60 * 1000;
const isolatedSpikeThresholdFt = 3;
const northNavd88OffsetFromMllwFt = -2.75;
const floodThresholds = {
  minor: 3.25,
  moderate: 4.25,
  major: 5.25,
};

function toNavd88(mllwFeet) {
  return mllwFeet + northNavd88OffsetFromMllwFt;
}

function isUsableValue(value) {
  return Number.isFinite(value) && value > -20 && value < 20;
}

function isIsolatedSpike(previous, current, next, previousTime, currentTime, nextTime) {
  if (![previous, current, next].every((row) => isUsableValue(row[1]))) return false;
  if (currentTime - previousTime > gapMs || nextTime - currentTime > gapMs) return false;
  const fromPrevious = current[1] - previous[1];
  const fromNext = current[1] - next[1];
  return (
    (fromPrevious >= isolatedSpikeThresholdFt && fromNext >= isolatedSpikeThresholdFt) ||
    (fromPrevious <= -isolatedSpikeThresholdFt && fromNext <= -isolatedSpikeThresholdFt)
  );
}

function parseReadings(xml, year) {
  const readings = [];
  for (const match of xml.matchAll(/<marker\s+v\d+="([^"]+)"\s*\/>/g)) {
    const separator = match[1].lastIndexOf(",");
    if (separator === -1) continue;
    const timestamp = match[1].slice(0, separator).trim();
    const rawLevel = match[1].slice(separator + 1).trim();
    const level = Number(rawLevel);
    if (!rawLevel || !Number.isFinite(level) || timestamp.slice(0, 4) !== String(year)) continue;
    // Validate the civil fields without resolving an ambiguous source timestamp.
    const instant = Date.parse(timestamp.replace(" ", "T") + "Z");
    if (!Number.isFinite(instant) ||
        new Date(instant).toISOString().slice(0, 19).replace("T", " ") !== timestamp) continue;
    readings.push([timestamp, level]);
  }
  return readings.sort(([first], [second]) => first < second ? -1 : first > second ? 1 : 0);
}

function findFloodEvents(payloads) {
  const readings = payloads.flatMap((payload) => payload.readings);
  const candidates = [];
  if (readings.length < 3) return candidates;

  let previous = readings[0];
  let current = readings[1];
  let previousTime = previous[2];
  let currentTime = current[2];
  for (let index = 2; index < readings.length; index += 1) {
    const next = readings[index];
    const nextTime = next[2];
    if (
      isUsableValue(previous[1]) &&
      isUsableValue(current[1]) &&
      isUsableValue(next[1]) &&
      !isIsolatedSpike(previous, current, next, previousTime, currentTime, nextTime) &&
      currentTime - previousTime <= gapMs &&
      nextTime - currentTime <= gapMs &&
      current[1] > previous[1] &&
      current[1] >= next[1]
    ) {
      candidates.push({
        timestamp: current[0],
        value: toNavd88(current[1]),
        sourceValueMllw: current[1],
        time: currentTime,
      });
    }
    previous = current;
    current = next;
    previousTime = currentTime;
    currentTime = nextTime;
  }

  const events = [];
  let cluster = null;
  for (const candidate of candidates) {
    if (!cluster) {
      cluster = candidate;
      continue;
    }
    if (candidate.time - cluster.time < eventSeparationMs) {
      if (candidate.value > cluster.value) cluster = candidate;
    } else {
      if (cluster.value >= floodThresholds.minor) events.push(cluster);
      cluster = candidate;
    }
  }
  if (cluster?.value >= floodThresholds.minor) events.push(cluster);
  return events;
}

function buildAnnualFlooding(archives) {
  // Retain every raw wall-clock timestamp in the archive. Elapsed-time and
  // peak calculations use only readings that identify a unique Eastern instant.
  const payloads = archives.map(archive => {
    const readings = [];
    for (const [stamp, level] of archive.readings) {
      const time = globalThis.NorthWildwoodTime.municipalEpoch(stamp);
      if (Number.isFinite(time)) readings.push([stamp, level, time]);
    }
    return { ...archive, readings };
  });
  const eventsByYear = new Map(years.map((year) => [year, []]));
  for (const event of findFloodEvents(payloads)) {
    eventsByYear.get(Number(event.timestamp.slice(0, 4)))?.push(event);
  }

  return {
    unit: "ft NAVD88",
    sourceDatum: "MLLW",
    navd88OffsetFromMllwFt: northNavd88OffsetFromMllwFt,
    thresholds: floodThresholds,
    eventDefinition: {
      method: "Local tide peaks grouped into distinct tide windows",
      separationHours: eventSeparationMs / 3_600_000,
      maximumGapMinutes: gapMs / 60_000,
      classification: "Each event is counted once at the highest category reached",
    },
    years: payloads.map((payload) => {
      const events = eventsByYear.get(payload.year) ?? [];
      const counts = { minor: 0, moderate: 0, major: 0 };
      for (const event of events) {
        if (event.value >= floodThresholds.major) counts.major += 1;
        else if (event.value >= floodThresholds.moderate) counts.moderate += 1;
        else counts.minor += 1;
      }
      let annualMaximum = null;
      let isolatedSpikeCount = 0;
      for (let index = 0; index < payload.readings.length; index += 1) {
        const [, value] = payload.readings[index];
        const previous = payload.readings[index - 1];
        const next = payload.readings[index + 1];
        const spike = previous && next && isIsolatedSpike(
          previous,
          payload.readings[index],
          next,
          previous[2],
          payload.readings[index][2],
          next[2],
        );
        if (spike) {
          isolatedSpikeCount += 1;
          continue;
        }
        const navd88 = toNavd88(value);
        if (isUsableValue(value) && (annualMaximum === null || navd88 > annualMaximum)) {
          annualMaximum = navd88;
        }
      }
      return {
        year: payload.year,
        coverage: payload.firstTimestamp?.startsWith(`${payload.year}-01-01`) &&
          payload.lastTimestamp?.startsWith(`${payload.year}-12-31`)
          ? "complete"
          : "partial",
        minor: counts.minor,
        moderate: counts.moderate,
        major: counts.major,
        total: events.length,
        annualMaximum,
        isolatedSpikeCount,
      };
    }),
  };
}

// Datawise returns this metadata-only envelope before its first observation
// of the year. Its UTC offset attribute is spelled "offet" on the wire.
const emptySensor = /^\s*<markers>\s*<marker offet="(?:-18000|-14400)"\s*\/>\s*<marker name="North Wildwood Tide"\s*\/>\s*<marker units="ft"\s*\/>\s*<\/markers>\s*$/;

async function fetchYear(year) {
  const url = new URL(endpoint);
  url.searchParams.set("sid", "1005");
  url.searchParams.set("start", `01/01/${year} 00:00:00`);
  url.searchParams.set("end", `01/01/${year + 1} 00:00:00`);
  const response = await fetch(url, { signal: AbortSignal.timeout(240_000) });
  if (!response.ok) throw new Error(`${year}: HTTP ${response.status}`);
  const xml = await response.text();
  // An unexpected sensor or unit must never be relabelled as local feet.
  for (const [, field, value] of xml.matchAll(/<marker\s+(name|units)="([^"]*)"/g)) {
    if (value !== (field === "name" ? "North Wildwood Tide" : "ft")) {
      throw new Error(`${year}: unexpected municipal gauge ${field}`);
    }
  }
  const readings = parseReadings(xml, year);
  const usable = readings.filter(([, value]) => isUsableValue(value));
  const previous = await fs.readFile(path.join(outputDir, `${year}.json`), "utf8").then(JSON.parse, error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!usable.length) {
    if (scheduled && !previous && emptySensor.test(xml)) {
      const index = JSON.parse(await fs.readFile(path.join(outputDir, "index.json"), "utf8"));
      // The station can be offline across multiple Jan 1 boundaries. Never
      // drop an indexed year, even when its local file is also missing.
      if (index.years.some(row => row.year < year) && !index.years.some(row => row.year === year)) return null;
    }
    throw new Error(`${year}: municipal gauge returned no usable readings`);
  }
  if (previous?.usableRecordCount > 0) {
    const incomingDays = new Set(usable.map(([stamp]) => stamp.slice(0, 10)));
    const missingDay = Array.isArray(previous.readings)
      ? previous.readings.some(([stamp, level]) => isUsableValue(level) && !incomingDays.has(stamp.slice(0, 10)))
      : [previous.firstTimestamp, previous.lastTimestamp].some(stamp => stamp && !incomingDays.has(stamp.slice(0, 10)));
    if (missingDay) {
      throw new Error(`${year}: municipal gauge response would erase previously archived days`);
    }
    // Preserve within-day observations, including repeated fall-back times.
    // A correction at the same timestamp can still revise the level.
    if (Array.isArray(previous.readings)) {
      const counts = new Map();
      for (const [stamp] of usable) counts.set(stamp, (counts.get(stamp) ?? 0) + 1);
      for (const [stamp, value] of previous.readings) {
        if (!isUsableValue(value)) continue;
        if (!counts.get(stamp)) throw new Error(`${year}: municipal gauge response would erase an archived reading at ${stamp}`);
        counts.set(stamp, counts.get(stamp) - 1);
      }
    }
  }
  let duplicateTimestampRows = 0;
  const seen = new Set();
  for (const [timestamp] of readings) {
    if (seen.has(timestamp)) duplicateTimestampRows += 1;
    seen.add(timestamp);
  }
  const payload = {
    schema: "north-wildwood-city-gauge-year-v1",
    sensor: {
      id: 1005,
      name: "North Wildwood Tide",
      unit: "ft",
      latitude: 39.007469,
      longitude: -74.798737,
      datum: "MLLW",
      displayDatum: "NAVD88",
      navd88OffsetFromMllwFt: northNavd88OffsetFromMllwFt,
    },
    source: {
      owner: "City of North Wildwood",
      system: "Datawise municipal weather station",
      endpoint,
      retrievedAt: new Date().toISOString(),
      datumConversionSource: "https://ready.northwildwood.com/wp-content/uploads/2021/02/2021-OEM-NGVD88-MLLW-reference-1.pdf",
    },
    year,
    firstTimestamp: readings[0]?.[0] ?? null,
    lastTimestamp: readings.at(-1)?.[0] ?? null,
    recordCount: readings.length,
    usableRecordCount: usable.length,
    flaggedRecordCount: readings.length - usable.length,
    duplicateTimestampRows,
    readings,
  };
  console.log(JSON.stringify({
    year,
    records: payload.recordCount,
    first: payload.firstTimestamp,
    last: payload.lastTimestamp,
  }));
  return payload;
}

await fs.mkdir(outputDir, { recursive: true });
const payloads = [];
let nextIndex = 0;

async function worker(pendingYears) {
  while (nextIndex < pendingYears.length) {
    const year = pendingYears[nextIndex++];
    const payload = await fetchYear(year);
    if (payload) payloads.push(payload);
    else console.warn(`::warning::No observations for unarchived municipal year ${year}. Leaving a gap.`);
  }
}

if (process.argv.includes("--from-existing")) {
  // An offline rebuild can run before the first January report, or after a
  // full-year gap. Never silently remove a year already listed in the index.
  const files = new Set(await fs.readdir(outputDir));
  const available = years.filter(year => files.has(`${year}.json`));
  if (!available.length) throw new Error("No saved municipal observations");
  if (files.has("index.json")) {
    const index = JSON.parse(await fs.readFile(path.join(outputDir, "index.json"), "utf8"));
    if (index.years.some(row => !available.includes(row.year))) throw new Error("Missing indexed municipal year");
  }
  for (const year of available) {
    const payload = JSON.parse(await fs.readFile(path.join(outputDir, `${year}.json`), "utf8"));
    if (payload.year !== year) throw new Error(`${year}: wrong municipal year file`);
    payload.sensor = {
      ...payload.sensor,
      datum: "MLLW",
      displayDatum: "NAVD88",
      navd88OffsetFromMllwFt: northNavd88OffsetFromMllwFt,
    };
    payload.source = {
      ...payload.source,
      datumConversionSource: "https://ready.northwildwood.com/wp-content/uploads/2021/02/2021-OEM-NGVD88-MLLW-reference-1.pdf",
    };
    payloads.push(payload);
  }
} else {
  const pendingYears = years.slice();
  if (scheduled) {
    // Probe the new year before transferring the historical record. Both the
    // archive and comparison consume complete sets of years, never empty files.
    const localYear = Number(new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York", year: "numeric"
    }).format(new Date()));
    const latest = localYear === currentYear ? await fetchYear(currentYear) : null;
    if (!latest) {
      console.warn(`::warning::No municipal readings yet for ${currentYear}. Keeping the existing city archive and continuing the Stone Harbor update.`);
      if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, "deferred=true\n");
      process.exit(0);
    }
    payloads.push(latest);
    pendingYears.pop();
  }
  await Promise.all([worker(pendingYears), worker(pendingYears)]);
  // Finish validating every year before replacing the saved archive.
  for (const payload of payloads) {
    await fs.writeFile(path.join(outputDir, `${payload.year}.json`), `${JSON.stringify(payload)}\n`);
  }
}
payloads.sort((a, b) => a.year - b.year);
const nonempty = payloads.filter((payload) => payload.recordCount > 0);
const index = {
  schema: "north-wildwood-city-gauge-index-v1",
  generatedAt: new Date().toISOString(),
  sensor: payloads[0]?.sensor ?? null,
  source: payloads[0]?.source ?? null,
  coverage: {
    firstTimestamp: nonempty[0]?.firstTimestamp ?? null,
    lastTimestamp: nonempty.at(-1)?.lastTimestamp ?? null,
    recordCount: payloads.reduce((sum, payload) => sum + payload.recordCount, 0),
    usableRecordCount: payloads.reduce((sum, payload) => sum + payload.usableRecordCount, 0),
    flaggedRecordCount: payloads.reduce((sum, payload) => sum + payload.flaggedRecordCount, 0),
    duplicateTimestampRows: payloads.reduce((sum, payload) => sum + payload.duplicateTimestampRows, 0),
  },
  annualFlooding: buildAnnualFlooding(payloads),
  years: payloads.map((payload) => ({
    year: payload.year,
    path: `data/${payload.year}.json`,
    firstTimestamp: payload.firstTimestamp,
    lastTimestamp: payload.lastTimestamp,
    recordCount: payload.recordCount,
    usableRecordCount: payload.usableRecordCount,
    flaggedRecordCount: payload.flaggedRecordCount,
    duplicateTimestampRows: payload.duplicateTimestampRows,
  })),
};
await fs.writeFile(path.join(outputDir, "index.json"), `${JSON.stringify(index, null, 2)}\n`);
console.log(JSON.stringify({ coverage: index.coverage }));
