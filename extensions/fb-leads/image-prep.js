// Prepares attached post images (such as itinerary screenshots) for Waydidi's Facebook leads ingest.
// Pure helpers plus MV3 service-worker fetch/compress: fetches only from Facebook's CDN (no cookies), resizes down
// to a lightweight JPEG in OffscreenCanvas, strips raw image URLs before sending, and chunks payloads under the
// server's size limit. Any single image failure falls back cleanly so post text is still collected.
(function (root) {
  "use strict";

  var MAX_IMAGES_PER_POST = 3;
  var MAX_IMAGES_PER_CHUNK = 9;
  var MAX_IMAGE_EDGE = 1024;
  var MAX_IMAGE_BYTES = 180000;
  var MAX_RAW_DOWNLOAD_BYTES = 10 * 1024 * 1024;
  var MAX_CHUNK_BYTES = 1100000;
  var MAX_POSTS_PER_CHUNK = 25;
  var FETCH_TIMEOUT_MS = 8000;

  var BLOCKED_PATH = /\/(?:rsrc\.php|emoji\.php|images\/emoji|safe_image\.php|l\.php|flx\/)/i;
  var BLOCKED_EXT = /\.(?:svg|gif)(?:$|\?)/i;

  function isAllowedImageUrl(raw) {
    if (typeof raw !== "string") return false;
    var trimmed = raw.trim();
    if (!trimmed || trimmed.length > 2000) return false;
    var u;
    try { u = new URL(trimmed); } catch { return false; }
    if (u.protocol !== "https:" || u.username || u.password) return false;
    var host = u.hostname.toLowerCase();
    // Restrict image fetches strictly to Facebook's image CDN (never facebook.com redirectors like /l.php or /flx/).
    var allowedHost = host === "fbcdn.net" || (host.endsWith(".fbcdn.net") && !host.startsWith("static."));
    if (!allowedHost) return false;
    if (BLOCKED_PATH.test(u.pathname) || BLOCKED_EXT.test(u.pathname)) return false;
    return true;
  }

  function fitDimensions(width, height, maxEdge) {
    var w = Math.max(1, Math.round(Number(width) || 0));
    var h = Math.max(1, Math.round(Number(height) || 0));
    var limit = Math.max(64, Math.round(Number(maxEdge) || MAX_IMAGE_EDGE));
    var longest = Math.max(w, h);
    if (longest <= limit) return { width: w, height: h };
    var scale = limit / longest;
    return {
      width: Math.max(1, Math.round(w * scale)),
      height: Math.max(1, Math.round(h * scale)),
    };
  }

  function bytesToBase64(bytes) {
    var arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (typeof btoa === "function") {
      var parts = [], chunk = 8192;
      for (var i = 0; i < arr.length; i += chunk) {
        parts.push(String.fromCharCode.apply(null, Array.prototype.slice.call(arr, i, i + chunk)));
      }
      return btoa(parts.join(""));
    }
    if (typeof Buffer !== "undefined") return Buffer.from(arr).toString("base64");
    return "";
  }

  async function renderJpeg(bitmap, maxEdge, quality) {
    var dims = fitDimensions(bitmap.width, bitmap.height, maxEdge);
    var canvas = new OffscreenCanvas(dims.width, dims.height);
    var ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, dims.width, dims.height);
    ctx.drawImage(bitmap, 0, 0, dims.width, dims.height);
    var outBlob = await canvas.convertToBlob({ type: "image/jpeg", quality: quality });
    if (!outBlob || outBlob.size === 0) return null;
    return new Uint8Array(await outBlob.arrayBuffer());
  }

  async function compressImageBlob(blob, opts) {
    var maxBytes = (opts && opts.maxBytes) || MAX_IMAGE_BYTES;
    if (!blob || !blob.size || blob.size > MAX_RAW_DOWNLOAD_BYTES) return null;
    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return null;
    var bitmap = null;
    try {
      bitmap = await createImageBitmap(blob);
      if (!bitmap || bitmap.width < 100 || bitmap.height < 100) return null;
      var attempts = [
        [MAX_IMAGE_EDGE, 0.78],
        [MAX_IMAGE_EDGE, 0.56],
        [768, 0.52],
      ];
      for (var i = 0; i < attempts.length; i++) {
        var bytes = await renderJpeg(bitmap, attempts[i][0], attempts[i][1]);
        if (bytes && bytes.length > 0 && bytes.length <= maxBytes) {
          var data = bytesToBase64(bytes);
          return data ? { mediaType: "image/jpeg", data: data } : null;
        }
      }
      return null;
    } catch {
      return null;
    } finally {
      if (bitmap && typeof bitmap.close === "function") {
        try { bitmap.close(); } catch { /* ignore */ }
      }
    }
  }

  async function fetchAndPrepareImage(url, deps) {
    if (!isAllowedImageUrl(url)) return null;
    var fetchFn = (deps && deps.fetch) || (typeof fetch === "function" ? fetch : null);
    var compressFn = (deps && deps.compress) || compressImageBlob;
    if (!fetchFn) return null;
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, (deps && deps.timeoutMs) || FETCH_TIMEOUT_MS) : null;
    try {
      var res = await fetchFn(url, {
        method: "GET",
        credentials: "omit",
        signal: ctrl ? ctrl.signal : undefined,
      });
      if (!res || !res.ok) return null;
      if (res.url && !isAllowedImageUrl(res.url)) return null;
      var contentType = String((res.headers && res.headers.get && res.headers.get("content-type")) || "").trim().toLowerCase();
      if (!contentType.startsWith("image/") || contentType.indexOf("svg") !== -1 || contentType.indexOf("gif") !== -1) return null;
      var contentLength = Number((res.headers && res.headers.get && res.headers.get("content-length")) || 0);
      if (contentLength > MAX_RAW_DOWNLOAD_BYTES) return null;
      var blob = await res.blob();
      return await compressFn(blob);
    } catch {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function preparePosts(posts, loader) {
    var load = typeof loader === "function" ? loader : fetchAndPrepareImage;
    var list = Array.isArray(posts) ? posts : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p || typeof p !== "object") continue;
      var clean = { url: p.url, text: p.text, groupName: p.groupName };
      if (p.skip) clean.skip = p.skip;
      if (!p.skip && Array.isArray(p.imageUrls) && p.imageUrls.length) {
        var unique = [], seen = {};
        for (var j = 0; j < p.imageUrls.length && unique.length < MAX_IMAGES_PER_POST; j++) {
          var u = p.imageUrls[j];
          if (typeof u !== "string" || seen[u] || !isAllowedImageUrl(u)) continue;
          seen[u] = true;
          unique.push(u);
        }
        if (unique.length) {
          var results = await Promise.all(unique.map(function (u) { return load(u); }));
          var images = results.filter(function (img) {
            return Boolean(img && typeof img.data === "string" && img.data.length > 0 && typeof img.mediaType === "string");
          });
          if (images.length) clean.images = images;
        }
      }
      out.push(clean);
    }
    return out;
  }

  function payloadBytes(chunk) {
    var json = JSON.stringify({ posts: chunk });
    if (typeof TextEncoder === "function") return new TextEncoder().encode(json).length;
    return json.length * 2;
  }

  function imageCount(post) {
    return post && Array.isArray(post.images) ? post.images.length : 0;
  }

  function fitSinglePost(post, maxBytes, maxImages) {
    var candidate = post;
    if (Array.isArray(candidate.images) && candidate.images.length > maxImages) {
      candidate = Object.assign({}, post, { images: candidate.images.slice(0, maxImages) });
    }
    if (payloadBytes([candidate]) <= maxBytes) return candidate;
    if (!Array.isArray(candidate.images) || !candidate.images.length) return candidate;
    var imgs = candidate.images.slice();
    while (imgs.length > 0) {
      imgs.pop();
      if (imgs.length) {
        candidate = Object.assign({}, post, { images: imgs });
      } else {
        candidate = { url: post.url, text: post.text, groupName: post.groupName };
        if (post.skip) candidate.skip = post.skip;
      }
      if (payloadBytes([candidate]) <= maxBytes) return candidate;
    }
    return candidate;
  }

  function chunkPayloads(posts, maxBytes, maxPosts, maxImages) {
    var byteLimit = Math.max(10000, Number(maxBytes) || MAX_CHUNK_BYTES);
    var postLimit = Math.max(1, Number(maxPosts) || MAX_POSTS_PER_CHUNK);
    var imageLimit = Math.max(1, Number(maxImages) || MAX_IMAGES_PER_CHUNK);
    var list = Array.isArray(posts) ? posts : [];
    var chunks = [], current = [], currentImages = 0;
    for (var i = 0; i < list.length; i++) {
      var item = fitSinglePost(list[i], byteLimit, imageLimit);
      var itemImages = imageCount(item);
      var next = current.concat([item]);
      if (current.length > 0 && (next.length > postLimit || currentImages + itemImages > imageLimit || payloadBytes(next) > byteLimit)) {
        chunks.push(current);
        current = [item];
        currentImages = itemImages;
      } else {
        current = next;
        currentImages += itemImages;
      }
    }
    if (current.length) chunks.push(current);
    return chunks;
  }

  root.WaydidiImagePrep = {
    MAX_IMAGES_PER_POST: MAX_IMAGES_PER_POST,
    MAX_IMAGES_PER_CHUNK: MAX_IMAGES_PER_CHUNK,
    MAX_IMAGE_EDGE: MAX_IMAGE_EDGE,
    MAX_IMAGE_BYTES: MAX_IMAGE_BYTES,
    MAX_CHUNK_BYTES: MAX_CHUNK_BYTES,
    isAllowedImageUrl: isAllowedImageUrl,
    fitDimensions: fitDimensions,
    bytesToBase64: bytesToBase64,
    compressImageBlob: compressImageBlob,
    fetchAndPrepareImage: fetchAndPrepareImage,
    preparePosts: preparePosts,
    chunkPayloads: chunkPayloads,
  };
})(typeof window !== "undefined" ? window : globalThis);
