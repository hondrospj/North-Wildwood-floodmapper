  function copyExportMap(canvas, ctx, rect) {
    const scale = Math.max(rect.width / canvas.width, rect.height / canvas.height);
    const w = rect.width / scale, h = rect.height / scale;
    ctx.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h,
      rect.x, rect.y, rect.width, rect.height);
  }

  // The export owns its camera, terrain and GPU resources. A time range must
  // never change the live flood layer, even if a download is cancelled.
  async function createExportScene(camera, signal, forPreview = false) {
    const container = document.createElement("div");
    container.setAttribute("aria-hidden", "true");
    container.inert = true;
    container.style.cssText = "position:fixed;left:-100000px;top:0;pointer-events:none;overflow:hidden";
    container.style.width = Math.round(camera.width) + "px";
    container.style.height = Math.round(camera.height) + "px";
    // Match enableDefaultBuildings3d on a first visit from the flat map,
    // without turning on the interactive layer or overriding an opt-out.
    const buildings = layerVisible("buildingsToggle", false) ||
      (buildingVisibilityPreference !== false && !(glMap?.getPitch() > 10));
    const impacts = layerVisible("nsiStructuresToggle", false);
    const parcels = layerVisible("parcelsToggle", false);
    const opacity = overlayOpacity;
    const coordinates = activeFloodCoordinates();
    let detailed = camera.zoom >= FLOOD_DEPTH_DETAIL_MIN_ZOOM;
    let scene, plane, pending, failure, cached, uploadedImage;
    const fullRatio = camera.pixelRatio || 1;
    let renderRatio = fullRatio;

    function releaseBitmap() {
      if (cached) cached.canvas.width = cached.canvas.height = 1;
      cached = null;
    }

    function check() {
      if (failure) throw failure;
      if (signal?.aborted) throw makeExportCancelledError();
    }

    function dispose(error) {
      if (failure) return;
      failure = error instanceof Error ? error : makeExportCancelledError();
      signal?.removeEventListener("abort", dispose);
      pending?.(failure);
      plane?.cancelTextureLoad?.();
      releaseBitmap();
      uploadedImage = null;
      try {
        scene?.remove();
      } finally {
        plane = scene = null;
        container.remove();
      }
    }

    // All work is sequential, including the first frame for GIF palette selection.
    function waitFor(event, action, timeout = 30000) {
      check();
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(new Error("The 3D map took too long to render. Please try again.")), timeout);
        function finish(error) {
          clearTimeout(timer);
          scene?.off(event, ready);
          pending = null;
          if (error) reject(error);
          else resolve();
        }
        function ready() {
          try {
            check();
            action?.();
            finish();
          } catch (error) { finish(error); }
        }
        pending = finish;
        scene.on(event, ready);
        scene.triggerRepaint();
      });
    }

    function waterLayerAnchor() {
      const layers = scene.getStyle().layers.filter(layer => layer.id !== "nw-export-water");
      const index = layers.findIndex(layer => layer.id === "nw-3d-buildings");
      const before = index < 0 ? layers.find(layer => layer.id === "nw-boundary-mask")
        : layers[index + (detailed ? 1 : 0)];
      return before?.id;
    }

    async function draw(image, stage, ctx, rect, remember = false, preview = false, target = camera) {
      check();
      // Reuse the private map, decoded flood texture and loaded tiles, but
      // never a bitmap captured before the user moved the preview camera.
      if (target !== camera) {
        releaseBitmap();
        camera = target;
        scene.jumpTo({ center: camera.center, zoom: camera.zoom, pitch: camera.pitch, bearing: camera.bearing });
        const detail = camera.zoom >= FLOOD_DEPTH_DETAIL_MIN_ZOOM;
        if (detail !== detailed) {
          detailed = detail;
          if (plane) {
            plane.setDepthTest(detailed);
            scene.moveLayer(plane.id, waterLayerAnchor());
          }
        }
        await waitFor("idle");
        check();
      }
      // Increase the backing resolution once, before the first file frame.
      // The CSS viewport and pitch remain fixed, preserving geographic bounds.
      if (!preview && renderRatio < fullRatio) {
        releaseBitmap();
        scene.setPixelRatio(fullRatio);
        renderRatio = fullRatio;
        await waitFor("idle");
        check();
      }
      const url = image.currentSrc || image.src;
      if (!url || !Number.isFinite(stage)) throw new Error("The selected 3D flood frame is incomplete.");
      const altitudeMeters = stage * 0.3048 * TERRAIN_EXAGGERATION;
      // A preview, the GIF palette and frame one often share the same raster.
      // Match the resolved image and elevation, never the timestamp or a rounded
      // tide height. A retained-water raster can change at the very same stage.
      const sameImage = uploadedImage === image && plane?.textureReady && plane.committedUrl === url;
      if (sameImage && cached && cached.stage === stage && !plane.gl?.isContextLost()) {
        copyExportMap(cached.canvas, ctx, rect);
        if (!remember) releaseBitmap();
        return;
      }
      releaseBitmap();
      if (!plane) {
        plane = createFlatFloodPlane({
          id: "nw-export-water", exportOnly: true, staged: true, visible: true,
          url, decodedImage: image, coordinates, altitudeMeters, opacity, useDepthTest: detailed
        });
        // At overview scales render behind buildings. At street scales test
        // against roofs and walls before blending the submerged fragments.
        scene.addLayer(plane, waterLayerAnchor());
      } else if (sameImage) {
        if (plane.altitudeMeters !== altitudeMeters) {
          plane.altitudeMeters = altitudeMeters;
          plane.updateGeometry();
        }
      } else {
        plane.url = url;
        plane.pendingFrame = { coordinates, altitudeMeters };
        plane.loadTexture(url, image);
      }
      const uploaded = await plane.whenReady();
      check();
      if (!uploaded || !plane.textureReady || plane.committedUrl !== url || plane.gl?.isContextLost()) {
        throw new Error("The 3D flood image could not be prepared. Try a smaller export.");
      }
      uploadedImage = image;
      if (impacts && scene.getLayer("nw-nsi-points")) {
        const paint = nsiImpactPaint(stage);
        scene.setPaintProperty("nw-nsi-points", "circle-color", paint.color);
        scene.setPaintProperty("nw-nsi-points", "circle-stroke-color", paint.stroke);
        scene.setPaintProperty("nw-nsi-points", "circle-radius", paint.radius);
        scene.setPaintProperty("nw-nsi-points", "circle-opacity", paint.opacity);
      }
      if (!scene.loaded() || !scene.areTilesLoaded()) await waitFor("idle");
      // The default WebGL drawing buffer is only guaranteed to hold the map
      // during render. Copy it here, before yielding back to the browser.
      await waitFor("render", () => {
        const canvas = scene.getCanvas();
        if (!canvas.width || !canvas.height || plane.gl?.isContextLost()) {
          throw new Error("The 3D renderer was interrupted. Please retry the export.");
        }
        // Keep at most one raw map, independent of footer or crop. Full-size
        // downloads never upscale a preview. Avoid an extra copy for bulk frames.
        if (remember && canvas.width * canvas.height <= 4200000) {
          const bitmap = document.createElement("canvas");
          bitmap.width = canvas.width;
          bitmap.height = canvas.height;
          const target = bitmap.getContext("2d");
          if (target) {
            target.drawImage(canvas, 0, 0);
            cached = { canvas: bitmap, stage };
          }
        }
        copyExportMap(cached?.canvas || canvas, ctx, rect);
      });
    }

    try {
      check();
      if (!coordinates) throw new Error("Wait for the flood map to load before exporting in 3D.");
      signal?.addEventListener("abort", dispose, { once: true });
      const snapshot = glMap && glStyleReady && document.body.classList.contains("map-3d-ready");
      // A first export can be requested while the interactive map still uses
      // Leaflet. Load only the underlying assets without launching the 3D view.
      // Start shared resources together. Abort detaches this consumer only,
      // leaving requests needed by the interactive map intact.
      const ready = Promise.all([
        snapshot ? glMap.getStyle() : load3dStyle(),
        loadMapLibreRuntime(),
        !snapshot && buildings ? loadBuildingData() : null
      ]);
      const [style, , buildingPayload] = await Promise.race([
        ready, new Promise((_, reject) => { pending = reject; })
      ]);
      pending = null;
      check();
      const sources = style.sources;
      // Road impacts describe the interactive timestamp. Match 2D exports by
      // omitting that snapshot while keeping basemap streets and labels.
      const liveSource = id => id === "nw-road-impacts-source" || id?.startsWith("nw-flood-");
      for (const id of Object.keys(sources)) {
        if (liveSource(id)) delete sources[id];
      }
      style.layers = style.layers.filter(layer => layer && layer.type !== "custom" && layer.id !== "nw-unknown-outlines" &&
        !layer.id.startsWith("nw-flood-") && !liveSource(layer.source));
      style.transition = { duration: 0, delay: 0 };
      sources["nw-terrain"] ||= { type: "raster-dem", url: TERRAIN_TILEJSON_URL, maxzoom: 16, tileSize: 512 };
      style.terrain = { source: "nw-terrain", exaggeration: TERRAIN_EXAGGERATION };
      const layer = id => style.layers.find(entry => entry.id === id);
      const geojson = data => ({ type: "geojson", data });
      const add = entry => {
        const at = style.layers.findIndex(l => l.id === "nw-boundary-mask");
        style.layers.splice(at < 0 ? style.layers.length : at, 0, entry);
      };
      if (!snapshot) {
        if (layerVisible("satelliteToggle", false)) {
          sources["nw-satellite-source"] = { type: "raster", tiles: [ESRI_WORLD_IMAGERY_URL], tileSize: 256, maxzoom: 19 };
          add({ id: "nw-satellite", type: "raster", source: "nw-satellite-source", paint: { "raster-fade-duration": 0 } });
        }
        const boundary = boundaryGeoJson();
        if (boundary) {
          sources["nw-boundary-mask-source"] = geojson(boundaryMaskGeoJson(boundary));
          style.layers.push({ id: "nw-boundary-mask", type: "fill", source: "nw-boundary-mask-source",
            paint: { "fill-color": "#d7d7d7", "fill-opacity": 0.62 } });
          if (isTownBoundaryEnabled()) {
            sources["nw-boundary-source"] = geojson(boundary);
            style.layers.push({ id: "nw-boundary-outline", type: "line", source: "nw-boundary-source", paint: {
              "line-color": getComputedStyle(document.documentElement).getPropertyValue("--boundary-color").trim() || "#000000",
              "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.45, 13, 0.7, 15, 0.95, 17, 1.25, 19, 1.6] } });
          }
        }
        if (parcels && parcelFeatures.length) {
          sources["nw-parcel-vector-source"] = geojson({ type: "FeatureCollection", features: parcelFeatures });
          add({ id: "nw-parcel-vector", type: "line", source: "nw-parcel-vector-source",
            paint: { "line-color": "#ef4444", "line-opacity": 0.72,
              "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.65, 17, 1.15, 22, 1.65] } });
        } else if (parcels && PARCEL_BOUNDARY_PNG_URL && configuredWorldFileCoordinates()) {
          sources["nw-parcel-source"] = { type: "image", url: PARCEL_BOUNDARY_PNG_URL, coordinates: configuredWorldFileCoordinates() };
          add({ id: "nw-parcel-overlay", type: "raster", source: "nw-parcel-source", paint: { "raster-opacity": 0.78 } });
        }
        if (impacts && nsiStructureFeatures.length) {
          sources["nw-nsi-source"] = geojson({ type: "FeatureCollection", features: nsiStructureFeatures });
          add({ id: "nw-nsi-points", type: "circle", source: "nw-nsi-source", paint: { "circle-stroke-width": 0.9 } });
        }
      }
      // A cloned live style may be hiding its height fallback for the custom
      // layer. Start with a visible native layer until the private mesh is ready.
      if (buildings && layer("nw-3d-buildings")?.paint) layer("nw-3d-buildings").paint["fill-extrusion-opacity"] = 1;
      if (buildings && !layer("nw-3d-buildings")) {
        const data = buildingPayload || await loadBuildingData();
        check();
        sources["nw-buildings-source"] = { ...geojson(data), generateId: true, maxzoom: 18, buffer: 256, tolerance: 0 };
        add({ id: "nw-3d-buildings", type: "fill-extrusion", source: "nw-buildings-source", minzoom: 11, paint: {
          "fill-extrusion-color": "#ddd7cb", "fill-extrusion-height": ["*", ["to-number", ["get", "renderHeightM"], 0], TERRAIN_EXAGGERATION],
          "fill-extrusion-base": 0, "fill-extrusion-opacity": 1, "fill-extrusion-vertical-gradient": false } });
      }
      // Skip indexing invisible polygons. The private map needs extrusion
      // height and geometry, not each building's popup and history fields.
      const buildingsSource = sources["nw-buildings-source"];
      if (!buildings && buildingsSource) {
        delete sources["nw-buildings-source"];
        style.layers = style.layers.filter(entry => entry.source !== "nw-buildings-source");
      } else if (buildingsSource?.data?.features) {
        sources["nw-buildings-source"] = { ...buildingsSource, data: {
          type: "FeatureCollection",
          features: buildingsSource.data.features.filter(f => !f.properties?.sameRoofAs).map(({ geometry, properties }) => ({
            type: "Feature", geometry, properties: { renderHeightM: properties?.renderHeightM }
          }))
        } };
      }
      const roads = entry => entry.type === "symbol" && /^road(?:\s|\/)/i.test(entry["source-layer"] || "");
      for (const entry of style.layers) {
        if (entry.id === "nw-2d-buildings" || entry.id === "nw-3d-buildings" || roads(entry)) {
          const show = roads(entry) ? layerVisible("roadsToggle", true) : buildings && entry.id === "nw-3d-buildings";
          entry.layout = { ...entry.layout, visibility: visibility(show) };
        }
      }
      style.layers = [...style.layers.filter(entry => !roads(entry)), ...style.layers.filter(roads)];
      document.body.appendChild(container);
      if (forPreview && typeof maplibregl.Map.prototype.setPixelRatio === "function") {
        renderRatio = Math.min(fullRatio, Math.max(1, 1200 / Math.max(camera.width, camera.height)));
      }
      scene = new maplibregl.Map({
        container, style, center: camera.center, zoom: camera.zoom, bearing: camera.bearing,
        pitch: camera.pitch > 10 ? camera.pitch : THREE_D_PITCH, maxPitch: 85, maxZoom: MAP_MAX_ZOOM,
        pixelRatio: renderRatio, interactive: false, attributionControl: false,
        trackResize: false, fadeDuration: 0, refreshExpiredTiles: false, canvasContextAttributes: { antialias: false }
      });
      scene.on("webglcontextlost", () => dispose(new Error("3D graphics were interrupted. Retry the export.")));
      await waitFor("load");
      check();
      if (!scene.getTerrain()) scene.setTerrain(style.terrain);
      if (buildings && detailed && typeof attachRoofSurfaces === "function") {
        // Share decoded geometry only. The private camera owns its GL buffers.
        await attachRoofSurfaces(scene, buildingPayload || await loadBuildingData(), true, () => !failure && !!scene);
        check();
      }
      await waitFor("idle");
      check();
      return { draw, dispose };
    } catch (error) {
      dispose(error);
      throw error;
    }
  }
