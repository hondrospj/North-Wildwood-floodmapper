// Included inside the preview controller, where map pixels exclude the key.
// Move a temporary copy under the pointer. Only release commits geographic
// bounds, so dragging never requests tiles or changes the live map.
  let feedback = null;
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
