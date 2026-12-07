import createEncoder from "./vendor/jsquash-webp/webp_enc.js";
import { defaultOptions } from "./vendor/jsquash-webp/meta.js";

const encoder = createEncoder();
const options = { ...defaultOptions, method: 1, lossless: 1, quality: 75 };

self.addEventListener("message", async ({ data: { id, width, height, data } }) => {
  try {
    const module = await encoder;
    const bytes = module.encode(new Uint8ClampedArray(data), width, height, options);
    if (!bytes?.length) throw Error("The flood tile could not be encoded.");
    self.postMessage({ id, blob: new Blob([bytes], { type: "image/webp" }) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
});
