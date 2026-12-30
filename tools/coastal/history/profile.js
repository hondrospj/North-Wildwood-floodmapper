// The production reader is installed after the base application and before town setup.
(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const encode = escapeTownAddressHtml;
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
  }}, latlng, p);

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
    const key = parcel ? p.parcelId : row?.[0] ?? roof?.[0] ?? p.parcelId;
    const year = parcel ? 0 : (row?.[1] ?? db.parcels[key]?.[0]) || 0;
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
      if (!options.length) {
        add("Ground level",row?.[3] ?? roof?.[1] ?? p.nsi2026LocalGroundNavd88Ft ?? p.elevationNavd88Ft);
      }
    }
    const age = parcel ? "" : year ? (roof ? "Parcel year " : "Built ")+year : "Site history";
    return {age,options,first:Math.max(year,1920)};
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
    const help=get("floodHistoryHelpText");
    help.closest("details").open=false;
    help.textContent="Historical gauges and NOAA sea level scenarios estimate tides at this site.";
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
      help.textContent=profile.options[0].share
        ? "Counts estimate high tides that could flood the selected share of the parcel."
        : parcel ? "Counts use modeled ground elevation for this parcel."
          : "Counts use the "+profile.options[0].name.toLowerCase()+" at this site. Indoor flooding is unverified.";
      render(body,profile,db,model,parcel);
    } catch(err) {
      if (request!==floodHistoryRequest || backdrop.hidden) return;
      body.innerHTML='<div class="nw-history">History could not be loaded. <button type="button">Retry</button></div>';
      body.querySelector("button").onclick=()=>openFloodHistoryPane(feature,kind,opener);
      console.warn("Flood history",err);
    }
  };

  function render(body,profile,db,model,parcel) {
    const last=Number(db.end.slice(0,4)), start=Math.min(profile.first,last);
    const labels=FLOOD_PROJECTION_SCENARIOS;
    const keys=model?.scenarioOrder || [];
    const projectionStart=Math.max(start,model?.years[0] ?? last);
    const end=Math.max(last,model?.years.at(-1) ?? last);
    const options=profile.options.map((o,i)=>'<option value="'+i+'">'+o.name+'</option>').join("");
    const scenarios=keys.map(k=>'<option value="'+encode(k)+'">'+encode(labels[k].label)+'</option>').join("");
    body.innerHTML=`<div class="nw-history">
      <div class="nh-toolbar">
        <div class="nh-views" role="group" aria-label="Chart view">
          <button type="button" id="nhPast">Past</button>
          <button type="button" id="nhProjection">Projection</button>
          <button type="button" id="nhAll">All Years</button>
        </div>
        <div class="nh-fields">
          ${parcel && profile.options.length>1
            ? '<label>Parcel flood threshold<select id="floodProjectionAreaSelect">'+options+'</select></label>'
            : ""}
          <label id="nhScenarioField">Sea level scenario
            <select id="floodProjectionScenarioSelect" ${keys.length?"":"disabled"}>${scenarios||"<option>Unavailable</option>"}</select>
          </label>
        </div>
      </div>
      <div class="nh-summary" id="nhSummary"><strong id="nhTotal"></strong><span id="nhRecord"></span></div>
      <div class="nh-chart-bar">
        <div class="nh-key" aria-label="Chart legend">
          <span id="nhHistoricalKey" class="nh-history-key">Historical tides</span>
          <span id="nhProjectionKey" class="nh-projection-key">Projected tides</span>
          <span id="nhBandKey" class="nh-band-key">95% range</span>
          <span id="nhProjectionStatus" role="status" hidden>Projection unavailable</span>
        </div>
        <div class="nh-zoom" role="group" aria-label="Zoom controls">
          <span>Drag to zoom</span>
          <button type="button" id="nhOut" aria-label="Zoom out">−</button>
          <button type="button" id="nhIn" aria-label="Zoom in">+</button>
          <button type="button" id="nhReset" aria-label="Reset zoom">Reset</button>
        </div>
      </div>
      <div id="floodProjectionChart" tabindex="0" role="group" aria-label="High tides per year"
        aria-describedby="nhChartHelp">
        <div id="nhPlot"></div>
        <div id="nhSelection" aria-hidden="true" hidden></div>
        <div id="nhTooltip" aria-hidden="true" hidden></div>
      </div>
      <span class="nh-visually-hidden" id="nhChartHelp">Drag a box to zoom. Use plus and minus to zoom by year, left and right to inspect years, and Home or End to go to the first or last year.</span>
      <span class="nh-visually-hidden" id="nhChartStatus" role="status"></span>
    </div>`;
    const area=get("floodProjectionAreaSelect"), scenario=get("floodProjectionScenarioSelect");
    const chart=get("floodProjectionChart"), plotMarkup=get("nhPlot"), selection=get("nhSelection");
    const tooltip=get("nhTooltip"), status=get("nhChartStatus");
    const modes={past:get("nhPast"),projection:get("nhProjection"),all:get("nhAll")};
    const zoomOut=get("nhOut"), zoomIn=get("nhIn"), reset=get("nhReset");
    let mode, first, final, left, right, selected=last, yWindow, plot, drag, inspected;
    let rows, valid;
    if (keys.length) scenario.value=keys.includes(selectedFloodProjectionScenario) ? selectedFloodProjectionScenario : keys[0];
    get("nhRecord").textContent=[start===last?String(last):start+"–"+last,profile.age].filter(Boolean).join(" · ");

    function updateData() {
      const ref=profile.options[Number(area?.value ?? 0)], key=scenario.value;
      const cutoff=Math.round(ref.stage*1000);
      const idx=model?.elevationGridFtNavd88.findIndex(v=>Math.abs(v-Math.round((ref.level+1e-8)*10)/10)<.000001);
      const estimate=model?.annualFloodEventCount[key]?.estimate[idx];
      const pair=db.bands.curves[key];
      valid=!!estimate && !!pair && db.bands.grid[idx]===model.elevationGridFtNavd88[idx] &&
        db.bands.years.join()===model.years.join();
      const modelYears=new Map(valid ? model.years.map((year,index)=>[year,index]) : []);
      let total=0;
      rows=new Map();
      for(let year=start;year<=end;year++) {
        const events=db.years[year]?.events;
        const count=events?.length
          ? events.reduce((sum,[height])=>sum+Number(ref.share?height>=cutoff:height>cutoff),0)
          : null;
        const j=modelYears.get(year);
        total+=count||0;
        rows.set(year,{year,count,mean:j===undefined?null:estimate[j],low:pair?.[0]?.[idx]?.[j],high:pair?.[1]?.[idx]?.[j]});
      }
      get("nhTotal").textContent=fmt(total)+(total===1?" historical tide":" historical tides");
    }

    function niceStep(target) {
      const unit=10**Math.floor(Math.log10(target));
      return unit*[1,2,5,10].find(multiplier=>multiplier*unit>=target);
    }

    function draw() {
      const w=chart.clientWidth,h=chart.clientHeight;
      if (w<100 || h<90) return;
      const x0=w<520?48:62, x1=w-24, y0=18, y1=h-42;
      const span=right-left+1, cell=(x1-x0)/span;
      const x=year=>x0+(year-left+.5)*cell;
      const showHistory=mode!=="projection", showProjection=mode!=="past" && valid;
      const visible=Array.from({length:span},(_,i)=>rows.get(left+i));
      const projected=showProjection?visible.filter(row=>row.mean!==null):[];
      const maximum=Math.max(1,...visible.map(row=>Math.max(showHistory?row.count||0:0,showProjection?row.high||0:0)));
      const autoStep=niceStep(maximum/4);
      const [low,high]=yWindow || [0,autoStep*Math.ceil(maximum/autoStep)];
      const y=value=>y1-(y1-y0)*(value-low)/(high-low);
      plot={x0,x1,y0,y1,x,y,low,high,showHistory,showProjection};
      const years=left===right?String(left):left+"–"+right;
      let svg=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="High tides per year, ${years}">
        <defs><clipPath id="nhPlotClip"><rect x="${x0}" y="${y0}" width="${x1-x0}" height="${y1-y0}"/></clipPath></defs>`;
      const step=niceStep((high-low)/4);
      for(let i=Math.max(0,Math.ceil(low/step-1e-8));i<=Math.floor(high/step+1e-8);i++) {
        const value=i*step;
        svg+=`<path class="nh-grid" d="M${x0} ${y(value)}H${x1}"/>
          <text x="${x0-8}" y="${y(value)}" dominant-baseline="middle" text-anchor="end">${fmt(value)}</text>`;
      }
      svg+='<g clip-path="url(#nhPlotClip)">';
      const bar=Math.max(.85,Math.min(cell*.8,48));
      if(showHistory) {
        for(const row of visible) {
          if(!(row.count>0))continue;
          const height=Math.max(1.5,y(0)-y(row.count));
          svg+=`<rect class="nh-bar" x="${x(row.year)-bar/2}" y="${y(0)-height}" width="${bar}" height="${height}"/>`;
        }
      }
      if(projected.length) {
        const series=projected.length===1?[projected[0],projected[0]]:projected;
        const points=field=>series.map((row,i)=>
          (x(row.year)+(projected.length===1?(i?bar/2:-bar/2):0))+","+y(row[field]));
        svg+=`<polygon class="nh-band" points="${points("high").concat(points("low").reverse()).join(" ")}"/>
          <polyline class="nh-curve" points="${points("mean").join(" ")}"/>`;
      }
      svg+='<path id="nhGuide" hidden/></g>';
      const marks=Math.min(span,Math.max(2,Math.floor((x1-x0)/70)));
      for(let i=0;i<marks;i++) {
        const year=left+Math.round(i*(span-1)/Math.max(1,marks-1));
        svg+=`<text x="${Math.min(w-22,x(year))}" y="${h-13}" text-anchor="middle">${year}</text>`;
      }
      plotMarkup.innerHTML=svg+"</svg>";
      chart.dataset.years=years;
      chart.dataset.mode=mode;
      zoomIn.disabled=span===1;
      zoomOut.disabled=span===final-first+1 && !yWindow;
      reset.disabled=zoomOut.disabled;
      get("nhHistoricalKey").hidden=!showHistory;
      get("nhProjectionKey").hidden=!showProjection;
      get("nhBandKey").hidden=!showProjection;
      get("nhProjectionStatus").hidden=mode==="past" || valid;
      showDetail(inspected);
    }

    function showDetail(year,announce=false) {
      const guide=get("nhGuide");
      const visible=year!=null && year>=left && year<=right;
      tooltip.hidden=!visible;
      if (guide) guide.toggleAttribute("hidden",!visible);
      if (!visible || !plot) return;
      const row=rows.get(year);
      const details=[];
      if(plot.showHistory && year<=last) {
        details.push(row.count==null?"No tide records":fmt(row.count)+(row.count===1?" tide":" tides")+(year===last?" so far":""));
      }
      if(plot.showProjection && row.mean!==null) {
        details.push(fmt(row.mean)+" projected","95% range "+fmt(row.low)+"–"+fmt(row.high));
      }
      if (!details.length) details.push("No projection");
      tooltip.innerHTML="<strong>"+year+"</strong>"+details.map(detail=>"<span>"+detail+"</span>").join("");
      const px=plot.x(year);
      guide.setAttribute("d",`M${px} ${plot.y0}V${plot.y1}`);
      const position=px+12+tooltip.offsetWidth<=chart.clientWidth?px+12:px-tooltip.offsetWidth-12;
      tooltip.style.left=Math.max(4,position)+"px";
      if (announce) status.textContent=year+" · "+details.join(" · ");
    }

    function setWindow(nextLeft,nextRight,nextSelected) {
      const span=clamp(nextRight-nextLeft+1,1,final-first+1);
      left=clamp(nextLeft,first,final-span+1);
      right=left+span-1;
      selected=clamp(nextSelected,left,right);
      draw();
      status.textContent=left===right?"Showing "+left:"Showing "+left+" to "+right;
    }

    function selectYear(year) {
      const next=clamp(year,first,final);
      const offset=next<left?next-left:Math.max(0,next-right);
      inspected=next;
      if(offset)setWindow(left+offset,right+offset,next);
      selected=next;
      showDetail(next,true);
    }

    function zoom(inward,ratio=(selected-left+.5)/(right-left+1)) {
      const span=right-left+1;
      const pivot=left+Math.min(span-1,Math.floor(ratio*span));
      const size=clamp(inward?Math.floor(span*.65):Math.ceil(span/.65),1,final-first+1);
      const from=pivot-Math.floor(ratio*size);
      if (!inward) yWindow=null;
      setWindow(from,from+size-1,pivot);
    }

    function cancelDrag() {
      drag=null;
      selection.hidden=true;
    }

    function position(event) {
      const bounds=chart.getBoundingClientRect();
      const x=event.clientX-bounds.left, y=event.clientY-bounds.top;
      return {
        inside:x>=plot.x0 && x<=plot.x1 && y>=plot.y0 && y<=plot.y1,
        x:clamp(x,plot.x0,plot.x1), y:clamp(y,plot.y0,plot.y1)
      };
    }
    const fraction=x=>(x-plot.x0)/(plot.x1-plot.x0);
    const yearAt=x=>Math.min(right,left+Math.floor(fraction(x)*(right-left+1)));
    const valueAt=y=>plot.high-(y-plot.y0)*(plot.high-plot.low)/(plot.y1-plot.y0);
    function box(cursor) {
      const horizontal=Math.abs(cursor.x-drag.x)>=8;
      const vertical=Math.abs(cursor.y-drag.y)>=8;
      return {
        active:horizontal||vertical, vertical,
        x0:horizontal?Math.min(cursor.x,drag.x):plot.x0,
        x1:horizontal?Math.max(cursor.x,drag.x):plot.x1,
        y0:vertical?Math.min(cursor.y,drag.y):plot.y0,
        y1:vertical?Math.max(cursor.y,drag.y):plot.y1
      };
    }

    let wheel=0;
    chart.addEventListener("wheel",event=>{
      if (!plot || drag || event.ctrlKey || !event.deltaY) return;
      const cursor=position(event);
      if (!cursor.inside) return;
      event.preventDefault();
      event.stopPropagation();
      if (wheel*event.deltaY<0) wheel=0;
      wheel+=event.deltaY*(event.deltaMode?32:1);
      if (Math.abs(wheel)>=25) {
        zoom(wheel<0,fraction(cursor.x));
        wheel=0;
      }
    },{passive:false});

    chart.onpointerdown=event=>{
      if(!plot || event.button!==0 || !event.isPrimary) return;
      const cursor=position(event);
      if(!cursor.inside)return;
      chart.focus({preventScroll:true});
      chart.setPointerCapture(event.pointerId);
      drag={x:cursor.x,y:cursor.y,id:event.pointerId};
    };
    chart.onpointermove=event=>{
      if(!plot || !event.isPrimary)return;
      const cursor=position(event);
      if (!drag) {
        if(event.pointerType==="mouse") showDetail(cursor.inside?yearAt(cursor.x):inspected);
        return;
      }
      const region=box(cursor);
      selection.hidden=!region.active;
      if (!region.active) return;
      tooltip.hidden=true;
      selection.style.left=region.x0+"px";
      selection.style.top=region.y0+"px";
      selection.style.width=region.x1-region.x0+"px";
      selection.style.height=region.y1-region.y0+"px";
    };
    chart.onpointerup=event=>{
      if(event.pointerId!==drag?.id)return;
      const cursor=position(event), region=box(cursor);
      cancelDrag();
      if (!region.active) {
        selectYear(yearAt(cursor.x));
        return;
      }
      if (region.vertical && valueAt(region.y0)-valueAt(region.y1)>=.1) {
        yWindow=[valueAt(region.y1),valueAt(region.y0)];
      }
      inspected=null;
      setWindow(yearAt(region.x0),yearAt(region.x1),yearAt(cursor.x));
    };
    chart.onpointerleave=()=>{if(!drag)showDetail(inspected);};
    chart.onpointercancel=chart.onlostpointercapture=cancelDrag;
    chart.onkeydown=event=>{
      if(event.key==="ArrowLeft")selectYear(selected-1);
      else if(event.key==="ArrowRight")selectYear(selected+1);
      else if(event.key==="+"||event.key==="=")zoom(true);
      else if(event.key==="-")zoom(false);
      else if(event.key==="Home")selectYear(first);
      else if(event.key==="End")selectYear(final);
      else if(event.key==="Escape" && drag)cancelDrag();
      else return;
      event.preventDefault();
      event.stopPropagation();
    };

    function setMode(next) {
      mode=next;
      first=mode==="projection"?projectionStart:start;
      final=mode==="past"?last:end;
      get("nhSummary").hidden=mode==="projection";
      get("nhScenarioField").hidden=mode==="past";
      for(const [name,button] of Object.entries(modes)) {
        button.setAttribute("aria-pressed",String(mode===name));
      }
      resetZoom();
    }
    function resetZoom() {
      yWindow=null;
      inspected=null;
      cancelDrag();
      setWindow(first,final,mode==="projection"?first:last);
    }
    for(const [name,button] of Object.entries(modes))button.onclick=()=>setMode(name);
    zoomIn.onclick=()=>zoom(true);
    zoomOut.onclick=()=>zoom(false);
    reset.onclick=resetZoom;
    const refresh=()=>{
      updateData();
      yWindow=null;
      draw();
    };
    if (area) area.onchange=refresh;
    scenario.onchange=()=>{
      selectedFloodProjectionScenario=scenario.value;
      refresh();
    };
    updateData();
    setMode(valid?"all":"past");
    const observer=new ResizeObserver(()=>{
      if(chart.isConnected && chart.clientWidth) {
        cancelDrag();
        draw();
      }
    });
    observer.observe(chart);
    disconnect=()=>observer.disconnect();
  }
})();
