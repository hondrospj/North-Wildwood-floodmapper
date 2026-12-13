// Use the most recent contiguous measured local series ending before the
// forecast. A gauge outage breaks continuity; an old crest cannot seed a new run.
const fs = require("node:fs");
const path = require("node:path");
const model = require("./model.cjs");
const hour = 3600000;
function antecedents(root, start) {
  const byTime = new Map();
  const directory = path.join(root, "data/gauge-history");
  const dates = [start-26*hour,start-13*hour,start].map(t => new Intl.DateTimeFormat("en-CA", {
    year:"numeric",month:"2-digit",timeZone:"America/New_York"
  }).formatToParts(t)).map(parts => ["year","month"].map(k => parts.find(p => p.type===k).value).join("-"));
  for (const month of new Set(dates)) {
    const file = path.join(directory,month+".json");
    if (!fs.existsSync(file)) continue;
    const archive = JSON.parse(fs.readFileSync(file));
    if (archive.site !== require("./config.json").site.usgsGaugeId || archive.parameterCd !== "72279" || archive.datum !== "NAVD88" ||
        archive.unit !== "ft" || archive.scale !== 100) throw Error("Unexpected forecast initialization gauge");
    for (const day of Object.values(archive.days)) for (const [sec,value] of day) {
      const time = sec*1000;
      if (time < start && time >= start-25*hour) byTime.set(time,{
        time,level:value/100,row:{source:"usgs-iv", sourceStationId:archive.site, observationInterval:"instantaneous"}
      });
    }
  }
  const samples = [...byTime.values()].sort((a,b)=>a.time-b.time);
  // Allow the normal last measurement to lead the first forecast hour by one hour.
  if (!samples.length || start-samples.at(-1).time > 75*60000) return [];
  let first = samples.length-1;
  while (first>0 && samples[first].time-samples[first-1].time<=30*60000) first--;
  return samples.slice(first);
}

function* forecastFrames(forecast, root, thresholds, report) {
  const tides = require(path.join(root,"tools/coastal/tides.json"));
  for (const scenario of ["mean","lowEnd","highEnd"]) {
    const rows = forecast.scenarioForecasts[scenario].hours;
    const start=Date.parse(rows[0].timeUtc);
    const history = antecedents(root, start);
    report[scenario] = {measuredSamples:history.length, firstMeasuredUtc:history.length ?
      new Date(history[0].time).toISOString() : null, lastMeasuredUtc:history.length ?
      new Date(history.at(-1).time).toISOString() : null};
    const slots = [];
    for (const [index,row] of rows.entries()) {
      const time=Date.parse(row.timeUtc), level=row.navd88StageFt;
      if (!Number.isFinite(time) || !Number.isFinite(level) || time!==start+index*hour)
        throw Error("Missing or invalid hourly stage in "+scenario);
      // Integrate at the same quarter hours shown in the UI, including changes
      // in the admission curve and the surge response between hourly endpoints.
      if (index) {
        const prior=rows[index-1];
        for (let k=1;k<=3;k++) {
          const t=time-hour+k*hour/4;
          const ft=Number((prior.navd88StageFt+(level-prior.navd88StageFt)*k/4).toFixed(4));
          const tide=Number.isFinite(prior.tideMllwFt)&&Number.isFinite(row.tideMllwFt)
            ? prior.tideMllwFt+(row.tideMllwFt-prior.tideMllwFt)*k/4 : undefined;
          slots.push({time:t,level:ft,row:{tideMllwFt:tide}});
        }
      }
      slots.push({time,level,row});
    }
    const water=model.travelWater(history.concat(slots),thresholds,20,tides.extrema,forecast.navd88OffsetFromMllwFt);
    for (const slot of slots) {
      water.selectTime(slot.time,slot.level);
      yield {key:scenario+"/"+slot.time/1000,stage:slot.level,water};
    }
  }
}
module.exports={antecedents,forecastFrames};
