// Included inside the preview controller, where map pixels exclude the key.
// Move a temporary copy under the pointer. Only release commits geographic
// bounds, so dragging never requests tiles or changes the live map.
  let feedback = null;
  // Taps and keys can accumulate while the renderer catches up to a 3D
  // camera. A new drag still needs a fully rendered map for hit testing.
  function canMovePreview(state) {
    if (!displayedView) return false;
    if (getDownloadExtentValue() === "perspective") {
      return Boolean(displayedView.move) && (state === "ready" || state === "loading");
    }
    return !displayedView.move && state === "ready";
  }

  function bindCameraControls() {
    const mount = node("exportPreviewCanvas");
    node("exportPreview").addEventListener("click", event => {
      const button = event.target.closest("button[data-camera]");
      if (!button || !displayedView?.move || button.getAttribute("aria-disabled") === "true") return;
      movePreview(0, 0, 0, { action: button.dataset.camera });
    });
    mount.addEventListener("keydown", event => {
      if (!displayedView || event.ctrlKey || event.metaKey || event.altKey) return;
      const zoom = { "+": 1, "=": 1, "-": -1 }[event.key];
      const action = event.key === "Home" ? "reset" : event.shiftKey &&
        { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" }[event.key];
      if (!zoom && !(action && displayedView.move)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      movePreview(zoom || 0, 0, 0, { action });
    });
    mount.addEventListener("pointercancel", event => {
      if (panGesture?.id === event.pointerId) panGesture = null;
    });
  }

  function updateCameraControls(usable) {
    for (const button of node("exportPreview").querySelectorAll("button[data-camera]")) {
      const action = button.dataset.camera;
      const blocked = !usable || !displayedView?.move ||
        (action === "up" && displayedView.pitch >= displayedView.maxPitch) ||
        (action === "down" && displayedView.pitch <= displayedView.minPitch);
      button.setAttribute("aria-disabled", String(blocked));
    }
  }

  function endFeedback() {
    if (!feedback) return;
    const { layer, image, listeners } = feedback;
    listeners.abort();
    layer.remove();
    image.width = image.height = 1;
    feedback = null;
  }
  function beginFeedback(mount, source, left, top, width, height) {
    endFeedback();
    panGesture.origin = [(panGesture.x - left) / width, (panGesture.y - top) / height];
    const listeners = new AbortController();
    const image = document.createElement("canvas");
    const layer = document.createElement("div");
    feedback = {layer, image, listeners};
    const opts = {signal: listeners.signal};
    mount.addEventListener("pointermove", event => {
      if (panGesture?.id !== event.pointerId) return;
      const x = event.clientX - panGesture.x, y = event.clientY - panGesture.y;
      if (!layer.isConnected) {
        if (Math.hypot(x,y) < 5) return;
        const box = mount.parentElement.getBoundingClientRect();
        layer.className = "export-pan-feedback";
        layer.setAttribute("aria-hidden","true");
        Object.assign(layer.style, {
          left: left - box.left + "px", top: top - box.top + "px",
          width: width + "px", height: height + "px"
        });
        image.width = source.width;
        image.height = displayedView.mapHeight;
        image.getContext("2d").drawImage(source,0,0);
        layer.append(image);
        mount.after(layer);
      }
      image.style.transform = "translate3d(" + x + "px," + y + "px,0)";
    }, opts);
    mount.addEventListener("pointercancel", endFeedback, opts);
    mount.addEventListener("lostpointercapture", () => {
      if (node("exportPreview").dataset.state !== "loading") endFeedback();
    }, opts);
  }
