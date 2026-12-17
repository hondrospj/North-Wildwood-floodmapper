// The production reader is installed after the base application and before town setup.
(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const encode = escapeTownAddressHtml;
  const names = {A:"NOAA Atlantic City proxy",D:"NOAA Lewes proxy",S:"Stone Harbor",L:"Lewes replay",N:"North Wildwood",C:"Published crest"};
  const quality = {I:"interpolated", C:"calibrated replay", U:"legacy"};
  const month = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const labelDate = d => month[Math.floor(d/100)-1]+" "+(d%100);
  const fmt = v => v.toLocaleString("en-US",{maximumFractionDigits:2});
  const clamp = (x,a,b) => Math.min(b,Math.max(a,x));
  let cache, cachedAt, disconnect;
  function archive() {
    if (!cache || cachedAt !== archiveGeneration) {
      cachedAt = archiveGeneration;
      const pending = fetchJson("./building-history-v1.json",{cache:"no-cache"}).then(d => {
        if (d.schema!==1 || !d.years[1920] || !d.structures || !d.bands) throw Error("Incomplete history");
        return d;
      });
      cache = pending;
      pending.catch(() => { if (cache === pending) cache = null; });
    }
    return cache;
  }

  // Do not silently substitute a different structure sharing a tax lot.
  const popup = buildNsiStructurePopup;
  buildNsiStructurePopup = feature => popup(feature).replace(/<\/div>$/,
    '<button type="button" class="house-alert-cta" aria-haspopup="dialog">See Flood History &amp; Projections</button></div>');
  const structure = openNsiStructurePopup;
  openNsiStructurePopup = (feature,latlng) => {
    selectedParcelFeature = feature;
    return structure(feature,latlng);
  };
  window.openRoofHistoryPrompt = (latlng,p) => openParcelFloodPrompt({properties:{
    ...p, roofOnly:true, address:p.address || "Selected building"
  }}, latlng);

  function percent(part,total) {
    if (!part || part===total) return (part ? 100 : 0)+"%";
    const share=100*part/total;
    if (share<0.1) return "&lt;0.1%";
    if (share>99.9) return "&gt;99.9%";
    return fmt(Math.round(share*10)/10)+"%";
  }

  buildParcelAreaPopup = (feature,metrics,loading) => {
    const address=encode(feature.properties?.address || "Selected parcel");
    const partial=metrics?.covered && metrics.covered<metrics.total;
    const facts=metrics?.covered
      ? `<div class="parcel-flood-facts" role="status">
          <div><span>${partial?"Flooded share of modeled area":"Modeled share flooded"}</span><strong>${percent(metrics.wet,metrics.covered)}</strong></div>
          <div><span>Max depth</span><strong>${metrics.wet?formatDepthQueryValue(metrics.maxDepth):"Dry"}</strong></div>
        </div>${partial?`<p class="house-alert-note">Model covers ${percent(metrics.covered,metrics.total)} of this parcel.</p>`:""}`
      : `<p class="house-alert-note" role="status">${loading?"Calculating flooded area…":"Flooded area unavailable for this map frame."}</p>`;
    return `<div class="house-alert-popup building-info-card parcel-area-popup">
      <span class="house-alert-kicker">Parcel Flooding</span><h3>${address}</h3>${facts}
      ${buildPointDepthChartActionHtml()}
      <button class="house-alert-cta" data-property-profile="parcel" aria-haspopup="dialog" type="button">See Flood History &amp; Projections</button>
    </div>`;
  };

  refreshParcelFloodPopup = async context => {
    const layer=currentFloodLayer;
    const frame=layer?._floodmapperFrame;
    if (context.frame===frame && context.html) {
      updatePropertyPopup(context.popup,context.html);
      return;
    }
    context.frame=frame;
    const show = (metrics,loading=false) => {
      context.html=buildParcelAreaPopup(context.feature,metrics,loading);
      updatePropertyPopup(context.popup,context.html);
    };
    if (!frame || !layer._worldFileAffine) {
      show(null);
      return;
    }
    const reader=window.coastalRasterMap;
    context.footprint ??= getParcelRasterRows(context.feature,reader.width,reader.height);
    show(null,true);
    const metrics=await reader.measureParcel(context.footprint,frame).catch(error=>{
      console.warn("Parcel flooded area unavailable",error);
      return null;
    });
    if (persistentDepthQueryContext===context && currentFloodLayer?._floodmapperFrame===frame &&
        map?.hasLayer(context.popup)) show(metrics);
  };

  function levels(p,parcel,db) {
    const id = p.footprintId || p.nsi2026FootprintId;
    const row = id && db.structures[id];
    const roof = p.roofOnly && !row && db.roofs[p.sourceFootprintIndex];
    const key = row?.[0] ?? roof?.[0] ?? p.parcelId;
    const [year,tag] = row && !parcel ? row.slice(1,3) : db.parcels[key] || [0,"unknown"];
    const options = [];
    const add = (name,level,stage=null) => {
      if (Number.isFinite(level)) options.push({name,level,stage:stage ?? level+0.1,share:stage!==null});
    };
    if (parcel) {
      db.shares[key]?.forEach((v,i) => {
        if (Number.isFinite(v)) add(["Any flooding","25% of parcel","50% of parcel","75% of parcel","Entire parcel"][i],(v-1)/10,v/10);
      });
      if (!options.length) add("Parcel ground",p.elevationNavd88Ft);
    } else {
      const cert = getVerifiedFloodHistoryElevation({parcelId:key,nsi2026FootprintId:id});
      const floor = row?.[4] ?? (roof ? null : getNsiFirstOccupiedFloorNavd88(p));
      add(cert!=null ? "Certified floor" : "Estimated first floor",cert ?? floor);
      add(roof ? "Ground at roof" : "Ground level",row?.[3] ?? roof?.[1] ?? p.nsi2026LocalGroundNavd88Ft ?? p.elevationNavd88Ft);
    }
    const linked = {units:"condo records",tax:"NJ tax roll",prior:"prior tax roll",split:"subdivided lot",overlap:"overlapping parcels",address:"address match"};
    const age = parcel ? "" : year ? (roof ? "Parcel year " : "Built ")+year : "Site history";
    const ageNote = parcel ? "" : year
      ? "Year source: "+(linked[tag] || "tax record")+". "+(roof?"Year applies to the parcel. ":"The construction year is included. ")
      : (tag==="conflict" ? "Conflicting construction years. " : "Year built unknown. ");
    return {age,ageNote,options,first:parcel ? 1920 : Math.max(year,1920)};
  }

  const close = closeFloodHistoryPane;
  closeFloodHistoryPane = () => { disconnect?.(); disconnect = null; close(); };
  openFloodHistoryPane = async (feature,kind="building",opener) => {
    if (!feature) return;
    disconnect?.();
    const request=++floodHistoryRequest;
    selectedParcelFeature=feature;
    const p=feature.properties || {}, parcel=kind==="parcel", body=get("floodHistoryBody"), backdrop=get("floodHistoryBackdrop");
    get("floodHistoryAddress").textContent=p.address || (p.parcelId ? "Tax lot "+p.parcelId.split("_").slice(1).join(" / ") : "Selected site");
    get("floodHistoryTitle").textContent="Flood History & Projections";
    get("floodHistoryHelpText").textContent=parcel
      ? "Past and projected high tides that could flood the selected share of this parcel."
      : "Past and projected high tides at the selected elevation. Indoor flooding is unverified.";
    body.scrollTop=0;
    body.textContent="Loading tide history…";
    backdrop.hidden=false;
    backdrop.setAttribute("aria-hidden","false");
    document.body.classList.add("flood-history-open");
    if (opener) document.dispatchEvent(new CustomEvent("nww:modalchange",{detail:{opener}}));
    get("floodHistoryCloseBtn").focus({preventScroll:true});
    try {
      const [db,model]=await Promise.all([archive(),ensureFloodProjectionData().catch(()=>null)]);
      if (request!==floodHistoryRequest || backdrop.hidden) return;
      const profile=levels(p,parcel,db);
      if (!profile.options.length) {
        body.textContent="No reliable elevation is available at this location.";
        return;
      }
      render(body,profile,db,model,parcel);
    } catch(err) {
      if (request!==floodHistoryRequest || backdrop.hidden) return;
      body.innerHTML='<div class="nw-history">History could not be loaded. <button type="button">Retry</button></div>';
      body.querySelector("button").onclick=()=>openFloodHistoryPane(feature,kind,opener);
      console.warn("Flood history",err);
    }
  };

  function render(body,profile,db,model,parcel) {
    const last=Number(db.end.slice(0,4)), start=profile.first;
    const end=model?.years.at(-1) ?? last;
    const labels=FLOOD_PROJECTION_SCENARIOS;
    const keys=model?.scenarioOrder || [];
    const options=profile.options.map((o,i)=>'<option value="'+i+'">'+o.name+'</option>').join("");
    const scenarios=keys.map(k=>'<option value="'+encode(k)+'">'+encode(labels[k].label)+'</option>').join("");
    body.innerHTML=`<div class="nw-history">
      <div class="nh-summary"><strong id="nhTotal"></strong><small id="nhRecord"></small></div>
      <div class="nh-fields">
        <label>${parcel?"Parcel flood threshold":"Reference elevation"}<select id="floodProjectionAreaSelect">${options}</select></label>
        <label>Sea level scenario<select id="floodProjectionScenarioSelect" ${keys.length?"":"disabled"}>${scenarios||"<option>Unavailable</option>"}</select></label>
      </div>
      <div class="nh-tools"><span id="nhTitle">Tides per year</span>
        <div><button type="button" id="nhAll">All years</button><button type="button" id="nhPast">Past</button><button type="button" id="nhHeights">Peaks</button>
        <button type="button" id="nhOut" aria-label="Zoom out">−</button><button type="button" id="nhIn" aria-label="Zoom in">+</button></div>
      </div>
      <div id="floodProjectionChart" tabindex="0" role="group" aria-label="Annual high tides. Use plus and minus to zoom, left and right to select a year."></div>
      <div class="nh-key"><span>Historical</span><span>Projected</span><span>95% range</span><small>Projection unavailable</small></div>
      <div class="nh-seek"><button type="button" aria-label="Previous year" id="nhPrev">‹</button>
        <input type="range" id="floodProjectionYearSlider" aria-label="Selected year" step="1" min="${start}" max="${end}">
        <button type="button" aria-label="Next year" id="nhNext">›</button></div>
      <div id="floodProjectionYearReadout" aria-live="polite"></div>
      <details class="nh-source" id="nhPeaks"><summary>Tide records</summary><div></div></details>
      <details class="nh-source"><summary>Sources and limits</summary><div id="nhThreshold"></div><div id="nhNotes"></div></details>
    </div>`;
    const area=get("floodProjectionAreaSelect"),scenario=get("floodProjectionScenarioSelect");
    const chart=get("floodProjectionChart"),slider=get("floodProjectionYearSlider"),wrap=body.firstElementChild;
    const peaks=get("nhPeaks"),peakList=peaks.lastElementChild;
    if (keys.length) scenario.value=selectedFloodProjectionScenario;
    const yearRows=Array.from({length:end-start+1},(_,i)=>start+i);
    const recorded=last-start+1;
    let mode="all", full=yearRows.length;
    let selected=last,left=start,span=full,rows,valid,drag;
    const ordered = yearRows.slice(0,recorded).map(y=>[y,db.years[y].events[0]]).filter(r=>r[1]).sort((a,b)=>b[1][0]-a[1][0]);
    const top=ordered[0];
    get("nhRecord").textContent=[start===last?String(last):start+"–"+last,profile.age].filter(Boolean).join(" · ");
    function update(init=false) {
      const ref=profile.options[Number(area.value)], key=scenario.value;
      const cutoff=Math.round(ref.stage*1000);
      const idx=model?.elevationGridFtNavd88.findIndex(v=>Math.abs(v-Math.round((ref.level+1e-8)*10)/10)<.000001);
      const estimate=model?.annualFloodEventCount[key]?.estimate[idx];
      const pair=db.bands.curves[key];
      valid=!!estimate && !!pair && db.bands.grid[idx]===model.elevationGridFtNavd88[idx] &&
        db.bands.years.join()===model.years.join();
      wrap.style.setProperty("--nh-curve",labels[key]?.color || "#e2e8f0");
      wrap.classList.toggle("no-curve",!valid);
      let total=0;
      rows=yearRows.map(y=>{
        const record=db.years[y],j=valid?model.years.indexOf(y):-1;
        const events=record?.events.filter(x=>ref.share?x[0]>=cutoff:x[0]>cutoff);
        const count=record?.events.length ? events.length : null;
        total+=count||0;
        return {y,record,count,events,peak:record?.events[0]?.[0]/1000,mean:j<0?null:estimate[j],low:j<0?null:pair[0][idx][j],high:j<0?null:pair[1][idx][j]};
      });
      get("nhTotal").textContent=fmt(total)+(total===1?" historical tide":" historical tides");
      get("nhThreshold").textContent="Threshold "+ref.stage.toFixed(2)+" ft NAVD88. "+(ref.share
        ?"Parcel shares use current terrain and modeled tidal access."
        :"Counts use today’s elevation"+(parcel?".":". Indoor flooding is unverified."));
      get("nhNotes").textContent="Records through "+db.end+". "+profile.ageNote+
        "Earlier tides use NOAA Lewes (adjusted "+db.lewesOffset+" ft) and Atlantic City. Since October 2007 records use Stone Harbor and local data. Gaps may undercount tides. "+
        (valid?"The 95% range combines historical tide variability with uncertainty in the selected NOAA scenario.":"");
      if (init) selected=top?.[0] ?? last;
      draw();
    }
    function info() {
      const {record,events,count,mean,low,high}=rows[selected-start];
      const history=mode==="heights" && record?.events.length
        ? fmt(record.events[0][0]/1000)+" ft · "+labelDate(record.events[0][1])
        : count==null ? (record?"No tide records":"") : fmt(count)+(count===1?" tide":" tides")+(selected===last?" so far":"");
      const future=mode!=="all" || mean==null ? "" : fmt(mean)+" projected · 95% range "+fmt(low)+"–"+fmt(high);
      get("floodProjectionYearReadout").innerHTML='<strong>'+selected+'</strong> <span>'+([history,future].filter(Boolean).join(" · ")||"No projection")+'</span>';
      slider.value=selected;
      get("nhPrev").disabled=selected===start;
      get("nhNext").disabled=selected===start+full-1;
      peaks.hidden=!record;
      renderPeakList();
    }
    function renderPeakList() {
      const {record,events}=rows[selected-start];
      if (!record || !peaks.open) return;
      const hours=Object.values(record.hours).reduce((s,h)=>s+h,0);
      const fraction=hours/((new Date(Date.UTC(selected+1,0,1))-Date.UTC(selected,0,1))/3600000);
      const src=Object.keys(record.hours).map(c=>names[c]).join(", ");
      const items=events.length?events:record.events.slice(0,1);
      const html=items.map(([h,d,s])=>'<li><span>'+labelDate(d)+'</span><b>'+fmt(h/1000)+' ft</b><span>'+encode(names[s[0]]||"Gauge")+(quality[s[1]]?" · "+quality[s[1]]:"")+'</span></li>').join("");
      peakList.innerHTML='<small>'+fmt(Math.min(100,Math.floor(fraction*1000)/10))+'% of year covered · '+encode(src)+'</small>'+
        (items.length?(events.length?"":'<small>Highest tide did not meet the threshold</small>')+'<ul>'+html+'</ul>':"");
    }

    const margin=41, right=14;
    function draw() {
      const w=Math.max(chart.clientWidth,220),h=chart.clientHeight||198, bottom=h-29;
      const cell=(w-margin-right)/span;
      const x=y=>margin+(y-left+.5)*cell;
      const visible=rows.slice(left-start,left-start+span);
      const heights=mode==="heights", all=mode==="all";
      const threshold=profile.options[Number(area.value)].stage;
      const valueOf=r=>heights ? (Number.isFinite(r.peak)?r.peak:null) : r.count;
      const max=Math.max(1,heights?threshold:0,...visible.map(r=>Math.max(valueOf(r)||0,all?r.high||0:0)));
      const step=[1,2,5,10,20,25,50,100,150,200].find(t=>t*4>=max);
      const cap=step*Math.ceil(max/step);
      const y=v=>bottom-(bottom-13)*v/cap;
      const years=span===1?String(left):left+"–"+(left+span-1);
      let svg='<svg width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+get("nhTitle").textContent+', '+years+'">';
      for(let v=0;v<=cap;v+=step) svg+=`<path d="M${margin} ${y(v)}H${w-right}" stroke="#334761"/><text x="${margin-8}" y="${y(v)+4}" text-anchor="end">${v}</text>`;
      const bar=Math.min(cell*.8,38);
      for(const r of visible) {
        const value=valueOf(r);
        if(value===null) continue;
        const height=value===0?1.4:Math.max(2.5,bottom-y(value));
        svg+=`<rect x="${x(r.y)-bar/2}" y="${bottom-height}" width="${Math.max(.9,bar)}" height="${height}" fill="#62ddff" opacity="${value?1:.5}"/>`;
      }
      if(heights && threshold>=0) svg+=`<path d="M${margin} ${y(threshold)}H${w-right}" stroke="#ffcf67" stroke-width="2" stroke-dasharray="5 3"/>`;
      const projected=all?visible.filter(r=>r.mean!==null):[];
      if(projected.length) {
        const series=projected.length===1 ? [projected[0],projected[0]] : projected;
        const points=field=>series.map((r,i)=>(x(r.y)+(projected.length===1?(i?bar/2:-bar/2):0))+","+y(r[field]));
        const band=points("high").concat(points("low").reverse()).join(" ");
        svg+=`<polygon fill="var(--nh-curve)" fill-opacity=".24" points="${band}"/><polyline fill="none" stroke="var(--nh-curve)" stroke-width="2.2" points="${points("mean").join(" ")}"/>`;
      }
      const marks=Math.min(span,Math.max(2,Math.floor((w-margin-right)/60)));
      for(let i=0;i<marks;i++) {
        const yr=left+Math.round(i*(span-1)/Math.max(1,marks-1));
        svg+=`<text x="${Math.min(w-18,x(yr))}" y="${h-8}" text-anchor="middle">${yr}</text>`;
      }
      const row=rows[selected-start];
      const cy=y((all?row.mean:null)??valueOf(row)??0);
      svg+=`<path d="M${x(selected)} 8V${bottom}" stroke="#f8fafc" stroke-dasharray="3 3"/><circle cx="${x(selected)}" cy="${cy}" r="4" fill="#112133" stroke="#fff" stroke-width="2"/></svg>`;
      chart.innerHTML=svg;
      chart.setAttribute("data-years",years);
      get("nhIn").disabled=span===1;
      get("nhOut").disabled=span===full;
      info();
    }
    function range(first,n,year) {
      span=clamp(n,1,full);
      left=clamp(first,start,start+full-span);
      selected=clamp(year,left,left+span-1);
      draw();
    }
    function select(year) {
      const yr=clamp(year,start,start+full-1);
      range(yr<left ? yr : yr>=left+span ? yr-span+1 : left,span,yr);
    }
    function zoom(inward,ratio=(selected-left+.5)/span) {
      const pivot=left+Math.min(span-1,Math.floor(ratio*span));
      const n=clamp(inward?Math.floor(span*.65):Math.ceil(span/.65),1,full);
      range(pivot-Math.floor(ratio*n),n,pivot);
    }
    const fraction=e=>clamp((e.clientX-chart.getBoundingClientRect().left-margin)/(chart.clientWidth-margin-right),0,.999999);
    let wheel=0;
    chart.addEventListener("wheel",e=>{
      if (e.ctrlKey || !e.deltaY) return;
      e.preventDefault();
      e.stopPropagation();
      if(wheel*e.deltaY<0)wheel=0;
      wheel+=e.deltaY*(e.deltaMode?32:1);
      if(Math.abs(wheel)>=25){zoom(wheel<0,fraction(e));wheel=0;}
    },{passive:false});
    chart.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return;
      chart.setPointerCapture(e.pointerId);
      drag={x:e.clientX,left,selected};
    };
    chart.onpointermove=e=>{
      if(!drag||!e.isPrimary||Math.abs(e.clientX-drag.x)<4)return;
      const shift=Math.round((drag.x-e.clientX)*span/(chart.clientWidth-margin-right));
      if(span<full) range(drag.left+shift,span,drag.selected+shift);
      else select(left+Math.floor(fraction(e)*span));
    };
    chart.onpointerup=e=>{
      if(!e.isPrimary||!drag)return;
      if(Math.abs(e.clientX-drag.x)<4)select(left+Math.floor(fraction(e)*span));
      drag=null;
    };
    chart.onlostpointercapture=()=>drag=null;
    chart.onkeydown=e=>{
      if(e.key==="ArrowLeft")select(selected-1);
      else if(e.key==="ArrowRight")select(selected+1);
      else if(e.key==="+"||e.key==="=")zoom(true);
      else if(e.key==="-")zoom(false);
      else if(e.key==="Home")select(start);
      else if(e.key==="End")select(end);
      else return;
      e.preventDefault();e.stopPropagation();
    };
    slider.oninput=()=>select(Number(slider.value));
    const modes={all:"nhAll",past:"nhPast",heights:"nhHeights"};
    function setMode(next) {
      mode=next;
      full=mode==="all"?yearRows.length:recorded;
      slider.max=start+full-1;
      wrap.dataset.mode=mode;
      get("nhTitle").textContent=mode==="heights"?"Annual peak · ft NAVD88":"Tides per year";
      const key=wrap.querySelectorAll(".nh-key span");
      key[0].textContent=mode==="heights"?"Highest tide":"Historical";
      key[1].textContent=mode==="heights"?"Threshold":"Projected";
      for(const [name,id] of Object.entries(modes))get(id).setAttribute("aria-pressed",String(mode===name));
      range(start,full,selected);
    }
    for(const [name,id] of Object.entries(modes))get(id).onclick=()=>setMode(name);
    get("nhPrev").onclick=()=>select(selected-1);
    get("nhNext").onclick=()=>select(selected+1);
    get("nhIn").onclick=()=>zoom(true);
    get("nhOut").onclick=()=>zoom(false);
    peaks.ontoggle=renderPeakList;
    area.onchange=()=>update();
    scenario.onchange=()=>{selectedFloodProjectionScenario=scenario.value;update();if(mode!=="all")setMode("all");};
    update(true);
    setMode(model?"all":"heights");
    const observer=new ResizeObserver(()=>{if(chart.isConnected && chart.clientWidth)draw();});
    observer.observe(chart);
    disconnect=()=>observer.disconnect();
  }
})();
