/* Shared by the municipal archive viewer and comparison builder. */
(function (root) {
  "use strict";
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  });
  let lastHourKey, lastHourEpoch;
  function municipalEpoch(value) {
    const text = String(value || "");
    if (/(?:Z|[+-]\d{2}:\d{2})$/.test(text)) return Date.parse(text.replace(" ", "T"));
    const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(text);
    if (!match) return NaN;
    const [, y, m, d, h, min, sec] = match;
    if (+min > 59 || +sec > 59) return NaN;
    // The municipal archive starts in 2017. New York's missing and repeated
    // hours during this period begin and end on an hour boundary. Verify
    // that hour once for successive sensor records, including invalid hours.
    const archiveHour = +y >= 2017;
    const key = text.slice(0, 13);
    const withinHour = (+min * 60 + +sec) * 1000;
    if (archiveHour && key === lastHourKey) return lastHourEpoch + withinHour;
    const wall = Date.UTC(+y, +m - 1, +d, +h, archiveHour ? 0 : +min, archiveHour ? 0 : +sec);
    const candidates = [4, 5].map(offset => wall + offset * 3600000).filter(stamp => {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(stamp)).map(p => [p.type, p.value]));
      return parts.year === y && parts.month === m && parts.day === d &&
        parts.hour === h && parts.minute === (archiveHour ? "00" : min) &&
        parts.second === (archiveHour ? "00" : sec);
    });
    // Missing spring-forward or repeated fall-back hours have no unique instant.
    const epoch = candidates.length === 1 ? candidates[0] : NaN;
    if (!archiveHour) return epoch;
    lastHourKey = key;
    lastHourEpoch = epoch;
    return epoch + withinHour;
  }
  root.NorthWildwoodTime = Object.freeze({ municipalEpoch });
})(globalThis);
