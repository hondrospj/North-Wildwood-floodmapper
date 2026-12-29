// Export-only presentation. Leave all range, layer and map state in the
// existing controllers. Use the selected frame list for the output count.
document.addEventListener("DOMContentLoaded", () => {
  "use strict";
  const byId = id => document.getElementById(id);
  const modal = byId("downloadModal");
  if (!modal || !byId("exportViewControl")) return;
  const find = selector => modal.querySelector(selector);
  const create = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text) el.textContent = text;
    return el;
  };
  const icons = {
    map: "m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16",
    cube: "m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10",
    film: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm5 4.5 5 3.5-5 3.5z",
    image: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 17l5-5 4 4 4-5 5 6M9 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0",
    next: "M4 12h16m-7-7 7 7-7 7",
    back: "M20 12H4m7-7-7 7 7 7",
    download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
    reset: "M4 5v6h6M4.5 11A8 8 0 1 1 6 17",
    expand: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
    shrink: "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
    left: "M3 4v6h6M3.5 10a8.5 8.5 0 1 1 1.6 7",
    right: "M21 4v6h-6m5.5 0a8.5 8.5 0 1 0-1.6 7",
    down: "M4 7h16l2 5H2l2-5m3 9 5 5 5-5",
    up: "M4 12h16l2 6H2l2-6m3-4 5-5 5 5",
    center: "M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0"
  };
  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
    svg.setAttribute("aria-hidden","true");
    svg.setAttribute("viewBox","0 0 24 24");
    svg.setAttribute("class","export-symbol export-" + name);
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d",icons[name]);
    svg.append(path);
    return svg;
  }
  byId("downloadResetBtn").prepend(icon("reset"));
  byId("downloadBtn").append(icon("next"));
  byId("downloadBtn").prepend(icon("download"));
  byId("exportReviewBackBtn").prepend(icon("back"));
  const nameGroup = (id,label) => {
    const control = byId(id);
    const wrapper = control.parentElement;
    const field = create("div", "export-field-name", label);
    if (wrapper.classList.contains("download-field")) {
      for (const n of [...wrapper.childNodes]) if (n.nodeType === 3) n.remove();
      wrapper.prepend(field);
    } else {
      const block = create("div", "export-perspective-field download-field");
      control.before(block);
      block.append(field,control);
    }
  };
  nameGroup("exportViewControl","Map View");
  nameGroup("downloadFormatControl","File Format");
  nameGroup("downloadAspectControl","Layout");
  nameGroup("downloadIntervalControl","Frame Interval");
  nameGroup("downloadSpeedControl","Playback Speed");
  nameGroup("downloadExtentControl","Map Area");
  for (const [id, text, glyph] of [
    ["exportView2dBtn","2D Map","map"],["exportView3dBtn","3D View","cube"],
    ["exportFormatGifBtn","Animated GIF","film"],["exportFormatPngBtn","PNG","image"]
  ]) {
    const el = byId(id);
    el.textContent = text;
    el.prepend(icon(glyph));
  }
  for (const [id,text] of [
    ["exportAspectLandscapeBtn","Wide 16:9"],["exportAspectPortraitBtn","Story 9:16"],
    ["exportAspectSquareBtn","Square 1:1"],["exportIntervalDailyBtn","Daily Max"],
    ["exportAspectViewportBtn","Map View"],["exportExtentTownBtn","Whole Town"],
    ["exportExtentCurrentBtn","Current View"],["exportIntervalQuarterBtn","15-Min"]
  ]) byId(id).textContent = text;
  const timeFields = [...modal.querySelectorAll(".export-simple-datetime-field")];
  for (const [index, field] of timeFields.entries()) {
    const title = field.querySelector(":scope > span");
    const trigger = field.querySelector(".nww-time-trigger");
    const level = create("span","export-level");
    const caption = create("div","export-date-heading");
    title.before(caption);
    caption.append(title,level);
    const refresh = () => {
      const chosen = trigger?.querySelector("span");
      if (chosen?.textContent.endsWith(" ▾")) chosen.textContent = chosen.textContent.slice(0,-2);
      const value = trigger?.querySelector("small")?.textContent || "";
      level.textContent = value;
      level.dataset.severity = trigger?.dataset.severity || "";
      title.textContent = (index ? "End" : "Start") + (currentDataMode === "return-interval" ? "" : " (ET)");
    };
    if (trigger) new MutationObserver(refresh).observe(trigger, {childList:true,attributes:true,attributeFilter:["data-severity"]});
    refresh();
    document.addEventListener("nww:modalchange", () => { if (!modal.hidden) refresh(); });
  }

  const area = find(".export-preview-area");
  const hint = create("span","export-pan-hint","Drag to reposition");
  const controls = find(".export-preview-zoom");
  const enlarge = create("button","export-enlarge");
  enlarge.type = "button";
  enlarge.id = "exportExpandBtn";
  enlarge.append(icon("expand"),icon("shrink"));
  const frame = byId("exportPreviewCanvas");
  area.prepend(controls,hint);
  for (const [label, actions] of [
    ["Rotate view", [["left", "Rotate left"], ["right", "Rotate right"]]],
    ["Tilt view", [["down", "Decrease tilt"], ["up", "Increase tilt"]]],
    ["Restore view", [["reset", "Reset 3D view"]]]
  ]) {
    const tools = create("div", "export-preview-zoom export-camera-tools");
    tools.setAttribute("role", "group");
    tools.setAttribute("aria-label", label);
    for (const [action, title] of actions) {
      const button = create("button", "");
      button.type = "button";
      button.dataset.camera = action;
      button.title = title;
      button.setAttribute("aria-label", title);
      button.setAttribute("aria-disabled", "true");
      button.append(icon(action === "reset" ? "center" : action));
      tools.append(button);
    }
    hint.before(tools);
  }
  byId("downloadModalCloseBtn").before(enlarge);
  function expand(on) {
    modal.toggleAttribute("data-expanded",on);
    const text = on ? "Return to export settings" : "Enlarge preview";
    enlarge.title = text;
    enlarge.setAttribute("aria-label",text);
    enlarge.setAttribute("aria-expanded",String(on));
    if (!modal.hidden) enlarge.focus({preventScroll:true});
    if (on && frame.querySelector("canvas")) updateDownloadSummary();
  }
  expand(false);
  enlarge.addEventListener("click", () => expand(!modal.hasAttribute("data-expanded")));
  window.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !modal.hasAttribute("data-expanded")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    expand(false);
  }, true);
  new MutationObserver(() => {
    if (modal.hidden && modal.hasAttribute("data-expanded")) expand(false);
  }).observe(modal,{attributes:true,attributeFilter:["hidden"]});
  const output = create("div","export-spec");
  output.setAttribute("aria-live","polite");
  const total = create("span","export-frames");
  const playback = create("span","export-playback");
  output.append(total,playback);
  const actions = find(".download-actions");
  actions.prepend(output);

  function spec(count) {
    output.hidden = !count;
    if (!count) return;
    const png = getDownloadFormatValue() === "png";
    const seconds = count * getGifFrameDelayMs() / 1000;
    const duration = seconds >= 60 ? Math.floor(seconds/60) + " min" +
      (seconds%60 ? " " + seconds%60 + " sec" : "") : seconds + " sec";
    total.textContent = count + (count === 1 ? " frame" : " frames");
    playback.textContent = png ? (count > 1 ? "ZIP of PNG files" : "Single PNG") : duration + " animation";
  }
  const getFrames = getDownloadFrameItems;
  getDownloadFrameItems = function (...args) {
    const frames = getFrames(...args);
    if (!modal.hidden && !args.length) spec(frames.length);
    return frames;
  };
  const preview = byId("exportPreview");
  new MutationObserver(() => {
    if (preview.dataset.state === "empty") spec(0);
  }).observe(preview,{attributes:true,attributeFilter:["data-state"]});

  // Start the logo fetch alongside tile loading, only on export intent.
  let warmup;
  const warm = () => {
    if (!warmup && !exportInProgress) warmup = waitForExportChromeReady().catch(() => { warmup = null; });
  };
  const launch = byId("openDownloadModalBtn");
  launch.addEventListener("pointerenter",warm,{passive:true});
  launch.addEventListener("focus",warm);
  launch.addEventListener("click",warm,true);
}, {once:true});
