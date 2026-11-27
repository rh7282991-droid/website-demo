/* ============================================================
   ShopNoz — product extras (color / video / fabric / specs / size guide / related / share)
   ------------------------------------------------------------
   products.html এর বিদ্যমান quick-view modal (#productDemoModal) কে
   hook করে চলে — নতুন কোনো modal বানানো হয়নি।
   লোড অর্ডার ইচ্ছাকৃত: এই ফাইল classic script হিসেবে
   collection-gallery-modal-fix.js / quick-details-full-order-fix.js
   এর *আগে* লোড হয়, তাই ওই দুটো wrapper আগের মতোই এই ফাংশনের
   উপরে বসে (গ্যালারি + সাইজ সিলেক্ট ঠিক থাকে)।

   Public API (window):
     ShopNozProductExtras.open(btn|card)   -> modal খুলে extras রেন্ডার
     ShopNozProductExtras.openDeepLink(p)  -> ?p=<slug|id> হ্যান্ডেল
     ShopNozProductExtras.close()
     ShopNozProductExtras.state()          -> { row, colors, variants, selectedColor }
     ShopNozToast(text)
   ============================================================ */
(function () {
  "use strict";

  var CART_KEY = "shopnoz_cart";
  var CACHE = new Map();          // key -> db row (null = not found)
  var VARIANT_CACHE = new Map();  // product id -> variants[]
  var infoOnce = Object.create(null);

  var state = {
    card: null,
    row: null,
    colors: [],
    variants: [],
    selectedColor: "",
    token: 0
  };

  /* ---------------- tiny helpers ---------------- */

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (m) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m];
    });
  }

  function txt(value) { return String(value == null ? "" : value).trim(); }

  function slugify(value) {
    return txt(value).toLowerCase()
      .replace(/['’"]/g, "")
      .replace(/[^a-z0-9\u0980-\u09FF]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function infoOnceMore(key, message) {
    if (infoOnce[key]) return;
    infoOnce[key] = true;
    try { console.info("[ShopNoz] " + message); } catch (e) { /* ignore */ }
  }

  function isMissing(error) {
    var code = String((error && error.code) || "");
    var msg = String((error && (error.message || error.details)) || "");
    if (!error) return false;
    return code === "PGRST202" || code === "PGRST205" || code === "PGRST204" || code === "42P01" ||
      code === "42883" || code === "42703" || code === "404" ||
      /does not exist|schema cache|not find the (table|function)|relation .* does not exist|column .* does not exist/i.test(msg);
  }

  var clientPromise = null;
  function getClient() {
    if (window.shopnozSupabase) return Promise.resolve(window.shopnozSupabase);
    if (!clientPromise) {
      var href = new URL("js/supabase-client.js", document.baseURI).href;
      clientPromise = import(href).then(function (mod) { return mod.supabase || null; }).catch(function () { return null; });
    }
    return clientPromise;
  }

  function getModal() { return document.getElementById("productDemoModal"); }

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value == null ? "" : String(value);
  }

  /* ---------------- toast ---------------- */

  var toastTimer = null;
  window.ShopNozToast = function (message) {
    if (window.SNFeedback) return window.SNFeedback.show(message, null, null);
    var box = document.getElementById("shopnozPxToast");
    if (!box) {
      box = document.createElement("div");
      box.id = "shopnozPxToast";
      box.className = "px-toast";
      box.setAttribute("role", "status");
      box.setAttribute("aria-live", "polite");
      document.body.appendChild(box);
    }
    box.textContent = txt(message);
    box.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.classList.remove("show"); }, 2400);
  };

  function toast(message) {
    if (typeof window.ShopNozToast === "function") window.ShopNozToast(message);
  }

  /* ---------------- colour swatch palette ---------------- */

  var COLOR_HEX = {
    black: "#141416", white: "#f4f4f6", ivory: "#f3ead7", offwhite: "#f0ece2", "off-white": "#f0ece2",
    maroon: "#6d1230", burgundy: "#7a1024", red: "#c8202f", crimson: "#a4142c", rose: "#e0808f",
    pink: "#eaa0b4", blush: "#f0c9c6", peach: "#f2c6a0", orange: "#d9772b", amber: "#c9922f",
    gold: "#d8b25c", golden: "#d8b25c", mustard: "#c9a227", yellow: "#e3c94f", beige: "#ddcbb0",
    cream: "#efe3cd", brown: "#5b3a24", caramel: "#a8703f", chocolate: "#4a2c1b", mocha: "#6b4a34",
    green: "#2f6b45", emerald: "#0f6b4f", olive: "#6b7040", sage: "#9db39a", mint: "#bddcc7", teal: "#146b6b",
    blue: "#2f6fd0", navy: "#1b2a4a", denim: "#3b5a80", azure: "#4a9ad4", sky: "#9cc7e8",
    purple: "#5b2a86", violet: "#6f4aa8", lavender: "#c6b6de", lilac: "#cbb8d8", mauve: "#a57b93",
    grey: "#7a7a84", gray: "#7a7a84", silver: "#c9c9d1", charcoal: "#3a3a40", slate: "#5b6068",
    nude: "#e0c3b2", tan: "#c99b6d",
    "কালো": "#141416", "সাদা": "#f4f4f6", "মেরুন": "#6d1230", "লাল": "#c8202f", "গোলাপি": "#eaa0b4",
    "সোনালি": "#d8b25c", "হলুদ": "#e3c94f", "সবুজ": "#2f6b45", "নীল": "#2f6fd0", "নেভি": "#1b2a4a",
    "বেগুনি": "#5b2a86", "ধূসর": "#7a7a84", "ক্রিম": "#efe3cd", "বাদামি": "#5b3a24", "কমলা": "#d9772b",
    "টিল": "#146b6b", "গোল্ড": "#d8b25c", "রুপালি": "#c9c9d1"
  };

  function swatchColor(name) {
    var key = txt(name).toLowerCase();
    if (COLOR_HEX[key]) return COLOR_HEX[key];
    var first = key.split(/[\s/,-]+/)[0];
    if (first && COLOR_HEX[first]) return COLOR_HEX[first];
    for (var token in COLOR_HEX) {
      if (token.length > 2 && key.indexOf(token) !== -1) return COLOR_HEX[token];
    }
    return "linear-gradient(135deg,#d8b25c,#8d6a24)";
  }

  /* ---------------- video ---------------- */

  function videoEmbed(url) {
    var src = txt(url);
    if (!src) return null;

    var yt = src.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (yt) {
      return {
        kind: "iframe",
        src: "https://www.youtube.com/embed/" + yt[1] + "?rel=0",
        allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture",
        title: "Product video"
      };
    }

    if (/facebook\.com|fb\.watch/i.test(src)) {
      return {
        kind: "iframe",
        src: "https://www.facebook.com/plugins/video.php?height=476&show_text=false&href=" + encodeURIComponent(src),
        allow: "autoplay; clipboard-write; encrypted-media; picture-in-picture",
        title: "Product video"
      };
    }

    var vimeo = src.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeo) {
      return { kind: "iframe", src: "https://player.vimeo.com/video/" + vimeo[1], allow: "autoplay; fullscreen; picture-in-picture", title: "Product video" };
    }

    if (/^https?:\/\//i.test(src) && /\.(mp4|webm|ogg|ogv|mov|m4v)(\?|#|$)/i.test(src)) {
      return { kind: "video", src: src };
    }

    if (/^https?:\/\//i.test(src)) {
      return { kind: "iframe", src: src, allow: "autoplay; encrypted-media; picture-in-picture", title: "Product video" };
    }
    return null;
  }

  /* ---------------- data access ---------------- */

  var ROW_COLUMNS = "id,slug,sku,name,price,old_price,image_url,description,category_id,category_label,sizes,colors,video_url,size_guide,specs,related_ids,fabric,tags,badge,featured,new_arrival,active";

  function cacheKeyFor(card) {
    if (!card) return "";
    return card.getAttribute("data-product-id") || card.getAttribute("data-sku") || slugify(card.querySelector("h3")?.textContent) || "";
  }

  async function fetchRowFor(card) {
    var key = cacheKeyFor(card);
    if (key && CACHE.has(key)) return CACHE.get(key);

    var sb = await getClient();
    if (!sb) return null;

    var id = card && card.getAttribute("data-product-id");
    var sku = card && card.getAttribute("data-sku");
    var slug = card && card.getAttribute("data-slug");
    var name = txt(card && card.querySelector("h3")?.textContent);

    try {
      var query = sb.from("products").select(ROW_COLUMNS).limit(1);
      if (id) query = query.eq("id", id);
      else if (slug) query = query.eq("slug", slug);
      else if (sku) query = query.eq("sku", sku);
      else if (name) query = query.eq("name", name);
      else return null;

      var res = await query;
      if (res.error) throw res.error;
      var row = (res.data && res.data[0]) || null;

      if (!row && name && !id && !slug && !sku) {
        var loose = await sb.from("products").select(ROW_COLUMNS).ilike("name", "%" + name.replace(/[%_]/g, "") + "%").limit(1);
        if (!loose.error && loose.data && loose.data[0]) row = loose.data[0];
      }

      if (key) CACHE.set(key, row);
      return row;
    } catch (error) {
      if (isMissing(error)) {
        infoOnceMore("extras", "product extras columns/tables not found — static card design kept.");
        CACHE.set(key || "?", null);
        return null;
      }
      try { console.warn("[ShopNoz] product extras lookup failed", error && error.message ? error.message : error); } catch (e) { /* ignore */ }
      return null;
    }
  }

  async function fetchRowByKey(value) {
    var raw = txt(value);
    if (!raw) return null;
    if (CACHE.has(raw)) return CACHE.get(raw);

    var sb = await getClient();
    if (!sb) return null;

    try {
      var bySlug = await sb.from("products").select(ROW_COLUMNS).eq("slug", raw).limit(1);
      if (bySlug.error) throw bySlug.error;
      if (bySlug.data && bySlug.data[0]) { CACHE.set(raw, bySlug.data[0]); return bySlug.data[0]; }

      if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(raw)) {
        var byId = await sb.from("products").select(ROW_COLUMNS).eq("id", raw).limit(1);
        if (!byId.error && byId.data && byId.data[0]) { CACHE.set(raw, byId.data[0]); return byId.data[0]; }
      }
    } catch (error) {
      if (isMissing(error)) infoOnceMore("extras", "product extras columns/tables not found — static card design kept.");
      return null;
    }
    CACHE.set(raw, null);
    return null;
  }

  async function fetchVariants(productId) {
    if (!productId) return [];
    if (VARIANT_CACHE.has(productId)) return VARIANT_CACHE.get(productId);

    var sb = await getClient();
    if (!sb) return [];

    try {
      var res = await sb.from("product_variants").select("size,color,stock,price").eq("product_id", productId).limit(200);
      if (res.error) throw res.error;
      var rows = (res.data || []).filter(function (v) { return v && (v.size || v.color); });
      VARIANT_CACHE.set(productId, rows);
      return rows;
    } catch (error) {
      if (isMissing(error)) infoOnceMore("variants", "product_variants table not found — showing all sizes.");
      else try { console.warn("[ShopNoz] variants lookup failed", error && error.message ? error.message : error); } catch (e) { /* ignore */ }
      VARIANT_CACHE.set(productId, []);
      return [];
    }
  }

  async function fetchRelated(row) {
    if (!row || !row.id) return [];
    var sb = await getClient();
    if (!sb) return [];

    var cols = "id,slug,sku,name,price,old_price,image_url,description,category_label,sizes,badge,featured,new_arrival";

    try {
      var ids = Array.isArray(row.related_ids) ? row.related_ids.filter(Boolean) : [];
      if (ids.length) {
        var res = await sb.from("products").select(cols).in("id", ids).limit(4);
        if (res.error) throw res.error;
        var rows = res.data || [];
        var order = new Map(ids.map(function (id, i) { return [id, i]; }));
        return rows
          .filter(function (p) { return p && p.id !== row.id; })
          .sort(function (a, b) { return (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99); })
          .slice(0, 4);
      }

      if (row.category_id) {
        var sameCat = await sb.from("products").select(cols).eq("category_id", row.category_id).neq("id", row.id).limit(4);
        if (sameCat.error) throw sameCat.error;
        return (sameCat.data || []).slice(0, 4);
      }
    } catch (error) {
      if (isMissing(error)) infoOnceMore("related", "related products query failed — section hidden.");
      else try { console.warn("[ShopNoz] related products failed", error && error.message ? error.message : error); } catch (e) { /* ignore */ }
    }
    return [];
  }

  /* ---------------- modal wiring ---------------- */

  function modalInfo() { return getModal() ? getModal().querySelector(".demo-info") : null; }

  function clearExtras() {
    var modal = getModal();
    if (!modal) return;
    ["shopnozExtras", "shopnozPxRelated", "shopnozPxShare"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
  }

  function currentSize() {
    var quick = document.getElementById("quickDetailsSizeSelect");
    if (quick && txt(quick.value) && txt(quick.value) !== "Select Size") return txt(quick.value);
    var sel = state.card && state.card.querySelector(".demo-size-select");
    return sel ? txt(sel.value) : "Select Size";
  }

  /* existing products.css classes ব্যবহার করে সাইজ-রিকোয়েস্ট দেখানো হয় */
  function warnSize(select) {
    if (!select) return;
    select.classList.add("size-required");
    try { select.focus(); } catch (e) { /* ignore */ }
    if (!select.parentElement || !select.parentElement.querySelector(".quick-warning")) {
      var warning = document.createElement("div");
      warning.className = "quick-warning";
      warning.textContent = "Please select a size first.";
      select.insertAdjacentElement("afterend", warning);
    }
    setTimeout(function () { select.classList.remove("size-required"); }, 1700);
  }

  function applyVariantSizes() {
    var sel = document.getElementById("quickDetailsSizeSelect");
    if (!sel || sel.id !== "quickDetailsSizeSelect") return;
    if (!state.variants.length || !state.selectedColor) return;

    var sizes = [];
    state.variants.forEach(function (v) {
      if (!v || txt(v.color) !== state.selectedColor) return;
      if (v.stock != null && Number(v.stock) <= 0) return;
      var size = txt(v.size);
      if (size && sizes.indexOf(size) === -1) sizes.push(size);
    });
    if (!sizes.length) return; /* fallback: সব সাইজই থাক */

    var previous = txt(sel.value);
    sel.innerHTML = '<option>Select Size</option>' + sizes.map(function (s) {
      return "<option>" + esc(s) + "</option>";
    }).join("");
    sel.value = sizes.indexOf(previous) !== -1 ? previous : "Select Size";
  }

  function buildTabs(hasVideo) {
    var tabs = document.createElement("div");
    tabs.className = "px-tabs";
    tabs.innerHTML =
      '<button class="px-tab active" type="button" data-view="details">Details</button>' +
      (hasVideo ? '<button class="px-tab" type="button" data-view="video">Video</button>' : "");
    return tabs;
  }

  function renderExtras() {
    var info = modalInfo();
    var modal = getModal();
    if (!info || !modal) return;

    clearExtras();

    var row = state.row || {};
    var colors = state.colors;
    var specs = normalizeSpecs(row.specs);
    var video = videoEmbed(row.video_url);
    var fabric = txt(row.fabric);
    var guide = txt(row.size_guide);
    var hasData = colors.length || video || fabric || specs.length || guide;
    if (!hasData) return; /* ডেটা নেই → মডাল হুবহু আগের মতো */

    var panel = document.createElement("div");
    panel.className = "px-extras";
    panel.id = "shopnozExtras";

    var details = document.createElement("div");
    details.className = "px-details";

    if (colors.length) {
      var colorBlock = document.createElement("div");
      colorBlock.className = "px-block";
      colorBlock.innerHTML =
        '<span class="px-label">Color</span>' +
        '<div class="px-swatches">' + colors.map(function (c) {
          return '<button class="px-swatch" type="button" data-color="' + esc(c) + '" style="background:' + esc(swatchColor(c)) + '" aria-label="' + esc(c) + '" title="' + esc(c) + '"></button>';
        }).join("") + "</div>" +
        '<div class="px-color-name" data-color-name></div>';
      details.appendChild(colorBlock);
    }

    if (fabric) {
      var fabricRow = document.createElement("div");
      fabricRow.className = "px-row";
      fabricRow.innerHTML = "<b>Fabric</b><span>" + esc(fabric) + "</span>";
      details.appendChild(fabricRow);
    }

    if (guide) {
      var guideBlock = document.createElement("div");
      guideBlock.className = "px-block";
      guideBlock.innerHTML = '<button class="px-link" type="button" data-guide-toggle>Size guide</button><div class="px-guide" hidden></div>';
      var guideBody = guideBlock.querySelector(".px-guide");
      guideBody.innerHTML = guideTableHtml(guide);
      details.appendChild(guideBlock);
    }

    if (specs.length) {
      var specBlock = document.createElement("div");
      specBlock.className = "px-block";
      specBlock.innerHTML =
        '<span class="px-label">Specifications</span>' +
        '<table class="px-specs"><tbody>' + specs.map(function (pair) {
          return "<tr><th>" + esc(pair[0]) + "</th><td>" + esc(pair[1]) + "</td></tr>";
        }).join("") + "</tbody></table>";
      details.appendChild(specBlock);
    }

    var actions = document.createElement("div");
    actions.className = "px-actions";
    actions.innerHTML =
      '<button class="cart-btn" type="button" data-px-add>Add to Cart</button>';
    details.appendChild(actions);

    var videoBox = document.createElement("div");
    videoBox.className = "px-video";
    videoBox.id = "shopnozPxVideo";
    videoBox.hidden = true;
    if (video && video.kind === "iframe") {
      videoBox.innerHTML = '<iframe src="' + esc(video.src) + '" title="' + esc(video.title || "Product video") +
        '" allow="' + esc(video.allow || "") + '" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
    } else if (video && video.kind === "video") {
      videoBox.innerHTML = '<video controls preload="metadata" playsinline src="' + esc(video.src) + '"></video>';
    }

    panel.appendChild(buildTabs(!!video));
    panel.appendChild(details);
    panel.appendChild(videoBox);

    var anchor = info.querySelector(".demo-meta");
    if (anchor && anchor.parentNode === info) anchor.insertAdjacentElement("afterend", panel);
    else info.appendChild(panel);

    /* ---- tabs ---- */
    panel.querySelectorAll(".px-tab").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var view = tab.getAttribute("data-view");
        panel.querySelectorAll(".px-tab").forEach(function (t) { t.classList.toggle("active", t === tab); });
        details.style.display = view === "video" ? "none" : "";
        videoBox.hidden = view !== "video";
        if (view !== "video") {
          var frame = videoBox.querySelector("iframe,video");
          if (frame) {
            var src = frame.getAttribute("src");
            if (frame.tagName === "VIDEO") { try { frame.pause(); } catch (e) { /* ignore */ } }
            else if (src) { frame.setAttribute("src", src); }
          }
        }
      });
    });

    /* ---- colour swatches ---- */
    var nameBox = panel.querySelector("[data-color-name]");
    panel.querySelectorAll(".px-swatch").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.selectedColor = btn.getAttribute("data-color") || "";
        panel.querySelectorAll(".px-swatch").forEach(function (b) { b.classList.toggle("active", b === btn); });
        if (nameBox) nameBox.textContent = state.selectedColor;
        applyVariantSizes();
      });
    });

    /* ---- size guide ---- */
    var guideToggle = panel.querySelector("[data-guide-toggle]");
    if (guideToggle) {
      guideToggle.addEventListener("click", function () {
        var body = panel.querySelector(".px-guide");
        if (!body) return;
        body.hidden = !body.hidden;
        guideToggle.textContent = body.hidden ? "Size guide" : "Hide size guide";
      });
    }

    /* ---- add to cart with colour ---- */
    var addBtn = panel.querySelector("[data-px-add]");
    if (addBtn) {
      addBtn.addEventListener("click", function () {
        var owned = state.card;
        var title = txt(owned && owned.querySelector("h3")?.textContent) || txt(row.name) || "ShopNoz Dress";
        var price = txt(owned && owned.querySelector(".price b")?.textContent) || (row.price != null ? "৳" + Number(row.price).toLocaleString("en-US") : "");
        var img = (owned && owned.querySelector(".photo img")?.getAttribute("src")) || txt(row.image_url);
        var size = currentSize();
        if (!size || size === "Select Size") {
          warnSize(document.getElementById("quickDetailsSizeSelect") || (owned && owned.querySelector(".demo-size-select")));
          return;
        }
        window.addProductToCart(title, price, img, size, state.selectedColor || "");
      });
    }

    renderShare();
    renderRelated(modal);
  }

  function normalizeSpecs(specs) {
    if (!specs) return [];
    var obj = specs;
    if (typeof obj === "string") {
      try { obj = JSON.parse(obj); } catch (e) { return []; }
    }
    if (Array.isArray(obj)) {
      return obj.map(function (item, i) {
        if (item && typeof item === "object") {
          var k = item.key || item.name || item.label || ("#" + (i + 1));
          return [String(k), item.value != null ? String(item.value) : ""];
        }
        return ["#" + (i + 1), String(item == null ? "" : item)];
      }).filter(function (pair) { return pair[0]; });
    }
    if (typeof obj !== "object") return [];
    return Object.keys(obj).map(function (k) {
      var v = obj[k];
      if (v == null) return [k, ""];
      if (typeof v === "object") { try { v = JSON.stringify(v); } catch (e) { v = ""; } }
      return [k, String(v)];
    }).filter(function (pair) { return txt(pair[1]) !== ""; });
  }

  function guideTableHtml(text) {
    var lines = String(text).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var rows = lines.map(function (line) { return line.split("|").map(function (c) { return txt(c); }); });
    var isTable = rows.length >= 2 && rows.every(function (r) { return r.length >= 2; });
    if (!isTable) return esc(text);
    var head = rows.shift();
    return "<table><thead><tr>" + head.map(function (c) { return "<th>" + esc(c) + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) {
        return "<tr>" + head.map(function (_, i) { return "<td>" + esc(r[i] || "") + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
  }

  function renderShare() {
    var info = modalInfo();
    if (!info || document.getElementById("shopnozPxShare")) return;
    var meta = info.querySelector(".demo-meta");
    var host = meta || info;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "shopnozPxShare";
    btn.className = (meta ? "demo-pill " : "btn dark ") + "px-share";
    if (!meta) btn.style.marginTop = "10px";
    btn.textContent = "🔗 Share";
    btn.addEventListener("click", function () { shareProduct(state.row); });
    host.appendChild(btn);
  }

  function productShareUrl(row) {
    var card = state.card;
    var key = (row && (row.slug || row.id)) || (card && (card.getAttribute("data-slug") || card.getAttribute("data-product-id"))) ||
      slugify(card && card.querySelector("h3")?.textContent);
    var base = location.origin + location.pathname;
    return key ? base + "?p=" + encodeURIComponent(key) : base;
  }

  async function shareProduct(row) {
    var url = productShareUrl(row);
    var title = txt(row && row.name) || txt(state.card && state.card.querySelector("h3")?.textContent) || "ShopNoz";
    try {
      if (navigator.share) {
        await navigator.share({ title: title, text: title, url: url });
        return;
      }
    } catch (e) { /* user cancelled বা unsupported → clipboard */ }

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        var tmp = document.createElement("textarea");
        tmp.value = url;
        tmp.setAttribute("readonly", "");
        tmp.style.position = "fixed";
        tmp.style.opacity = "0";
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand("copy");
        document.body.removeChild(tmp);
      }
      toast("Product link copied");
    } catch (e) {
      toast("Couldn't copy the link");
    }
  }

  function relatedCardHtml(p) {
    var sizes = Array.isArray(p.sizes) && p.sizes.length ? p.sizes : ["M", "L", "XL"];
    var price = p.price != null ? "৳" + Number(p.price).toLocaleString("en-US") : "";
    var cat = p.category_label || "Premium Collection";
    var tag = p.badge || (p.new_arrival ? "New Arrival" : (p.featured ? "Premium" : "Limited"));
    /* গ্যালারি — admin থেকে আপলোড করা বাড়তি ছবি; মোডাল এগুলো দেখায় */
    var galleryList = [].concat(
      p.image_url ? [p.image_url] : [],
      Array.isArray(p.gallery) ? p.gallery : []
    ).filter(function (u, i, a) { return u && a.indexOf(u) === i; });
    var dataImages = galleryList.join("|");

    return '<div class="product shopnoz-gallery-product" data-images="' + esc(dataImages) + '" data-product-id="' + esc(p.id) + '" data-sku="' + esc(p.sku) + '" data-slug="' + esc(p.slug) + '" data-cat="' + esc(cat.toLowerCase()) + '">' +
      '<button class="demo-wishlist" type="button" onclick="toggleWishlist(this)">♡</button>' +
      '<div class="photo"><img src="' + esc(p.image_url) + '" alt="' + esc(p.name) + '" loading="lazy"></div>' +
      '<div class="pbody">' +
      '<div class="tag gold">' + esc(tag) + "</div>" +
      '<div class="pcat">' + esc(cat) + "</div>" +
      "<h3>" + esc(p.name) + "</h3>" +
      '<div class="price"><b>' + esc(price) + "</b></div>" +
      '<div class="pdesc">' + esc(p.description || "Premium ShopNoz collection item.") + "</div>" +
      '<select class="demo-size-select"><option>Select Size</option>' +
      sizes.map(function (s) { return "<option>" + esc(s) + "</option>"; }).join("") + "</select>" +
      '<button class="order" type="button" onclick="orderNowShopNoz(this)">Order Now</button>' +
      '<button class="cart-btn" type="button" onclick="addToCartFromCard(this)">Add to Cart</button>' +
      '<button class="demo-details-btn" type="button" onclick="openProductDemo(this)">Quick Details</button>' +
      "</div></div>";
  }

  function renderRelated(modal, products) {
    var list = products || [];
    var old = document.getElementById("shopnozPxRelated");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!list.length || !modal) return;

    var section = document.createElement("div");
    section.className = "px-related";
    section.id = "shopnozPxRelated";
    section.innerHTML = '<h3 class="px-related-title">You may also like</h3>' +
      '<div class="products px-related-grid">' + list.map(relatedCardHtml).join("") + "</div>";

    var grid = modal.querySelector(".demo-modal-grid");
    if (grid && grid.parentNode) grid.insertAdjacentElement("afterend", section);
    else {
      var box = modal.querySelector(".demo-modal-box") || modal;
      box.appendChild(section);
    }
  }

  /* ---------------- open / close ---------------- */

  function openModal(card, forcedRow) {
    var modal = getModal();
    if (!modal) return false;

    var title = txt(forcedRow && forcedRow.name) || txt(card && card.querySelector("h3")?.textContent) || "ShopNoz Dress";
    var price = txt(card && card.querySelector(".price b")?.textContent) ||
      (forcedRow && forcedRow.price != null ? "৳" + Number(forcedRow.price).toLocaleString("en-US") : "");
    var oldPrice = txt(card && card.querySelector(".price del")?.textContent) ||
      (forcedRow && forcedRow.old_price != null ? "৳" + Number(forcedRow.old_price).toLocaleString("en-US") : "");
    var desc = txt(card && card.querySelector(".pdesc")?.textContent) || txt(forcedRow && forcedRow.description);
    var img = (card && card.querySelector(".photo img")?.getAttribute("src")) || txt(forcedRow && forcedRow.image_url);

    setText("demoModalTitle", title);
    setText("demoModalPrice", price);
    setText("demoModalOld", oldPrice);
    setText("demoModalDesc", desc);
    var imgEl = document.getElementById("demoModalImg");
    if (imgEl && img) imgEl.setAttribute("src", img);
    var wa = document.getElementById("demoModalWhatsApp");
    if (wa) wa.setAttribute("href", "https://wa.me/8801719286390?text=" + encodeURIComponent("I want to order: " + title + " | Price: " + price));

    /* state reset */
    state.card = card || null;
    state.row = forcedRow || null;
    state.colors = [];
    state.variants = [];
    state.selectedColor = "";
    state.token += 1;
    var token = state.token;

    clearExtras();
    modal.classList.add("active");
    document.body.classList.add("px-modal-open");

    /* শেয়ার বাটন সবসময় থাকে — বিদ্যমান .demo-meta pill-এর মতোই দেখতে */
    renderShare();
    hydrate(token);
    return true;
  }

  async function hydrate(token) {
    var card = state.card;
    var row = state.row || (card ? await fetchRowFor(card) : null);
    if (token !== state.token) return;
    state.row = row;
    if (!row) return;

    var variants = await fetchVariants(row.id);
    if (token !== state.token) return;
    state.variants = variants || [];

    var colors = Array.isArray(row.colors) ? row.colors.filter(Boolean) : [];
    if (!colors.length) {
      colors = [];
      (state.variants || []).forEach(function (v) {
        var c = txt(v && v.color);
        if (c && colors.indexOf(c) === -1) colors.push(c);
      });
    }
    state.colors = colors;
    if (colors.length) state.selectedColor = colors[0];

    renderExtras();
    applyVariantSizes();

    /* quick-details-full-order-fix.js তার নিজের size select 160ms পরে বসায় —
       সেটার পরেও একবার ফিল্টার প্রয়োগ করা হয় (fallback: সব সাইজ)। */
    var tokenAtApply = token;
    [260, 720, 1500].forEach(function (delay) {
      setTimeout(function () {
        if (tokenAtApply !== state.token) return;
        applyVariantSizes();
      }, delay);
    });

    /* প্রথম swatch active + নাম দেখানো */
    var panel = document.getElementById("shopnozExtras");
    if (panel && colors.length) {
      var first = panel.querySelector(".px-swatch");
      if (first) first.classList.add("active");
      var nameBox = panel.querySelector("[data-color-name]");
      if (nameBox) nameBox.textContent = state.selectedColor;
    }

    var related = await fetchRelated(row);
    if (token !== state.token) return;
    renderRelated(getModal(), related);
  }

  /* ---------------- deep link ---------------- */

  function findCardByKey(key) {
    var raw = txt(key);
    if (!raw) return null;
    var cards = document.querySelectorAll(".product");
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (card.getAttribute("data-product-id") === raw) return card;
      if (card.getAttribute("data-sku") === raw) return card;
      if (card.getAttribute("data-slug") === raw) return card;
      if (slugify(card.querySelector("h3")?.textContent) === raw.toLowerCase()) return card;
    }
    return null;
  }

  async function openDeepLink(key, attempt) {
    var tries = typeof attempt === "number" ? attempt : 0;
    var card = findCardByKey(key);
    if (card) {
      openModal(card);
      var box = getModal()?.querySelector(".demo-modal-box");
      if (box && box.scrollIntoView) box.scrollIntoView({ block: "center" });
      return true;
    }
    if (tries < 3) {
      setTimeout(function () { openDeepLink(key, tries + 1); }, 900);
      return false;
    }
    var row = await fetchRowByKey(key);
    if (row) { openModal(null, row); return true; }
    return false;
  }

  /* ---------------- public API + hooks ---------------- */

  var previousOpen = window.openProductDemo;

  function openEntry(btn) {
    var card = btn && btn.closest ? btn.closest(".product") : null;
    if (card && getModal()) return openModal(card);
    if (typeof previousOpen === "function") return previousOpen(btn);
    return undefined;
  }

  window.openProductDemo = openEntry;

  window.ShopNozProductExtras = {
    open: openEntry,
    openDeepLink: openDeepLink,
    close: function () { closeModal(); },
    state: function () {
      return { row: state.row, colors: state.colors.slice(), variants: state.variants.slice(), selectedColor: state.selectedColor };
    },
    share: function () { return shareProduct(state.row); }
  };

  function closeModal() {
    var modal = getModal();
    if (modal) modal.classList.remove("active");
    document.body.classList.remove("px-modal-open");
    var frame = document.querySelector("#shopnozPxVideo iframe, #shopnozPxVideo video");
    if (frame && frame.tagName === "VIDEO") { try { frame.pause(); } catch (e) { /* ignore */ } }
  }

  /* legacy pages expect window.closeProductDemo */
  window.closeProductDemo = closeModal;

  /* ---------------- cart: colour-aware add-to-cart ---------------- */

  var baseAdd = window.addProductToCart;

  window.addProductToCart = function (title, price, img, size, color) {
    if (!color) {
      return typeof baseAdd === "function" ? baseAdd.apply(this, arguments) : undefined;
    }
    var cart;
    try { cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]"); } catch (e) { cart = []; }
    if (!Array.isArray(cart)) cart = [];

    var label = size || "Select Size";
    var key = title + "|" + label + "|" + color;
    var existing = cart.filter(function (item) { return item && item.key === key; })[0];
    if (existing) {
      existing.qty = (Number(existing.qty) || 1) + 1;
      if (!existing.color) existing.color = color;
    } else {
      cart.push({ key: key, title: title, price: price, img: img, size: label, color: color, qty: 1 });
    }
    try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* ignore */ }
    if (typeof window.updateCounts === "function") window.updateCounts();
    if (typeof window.renderCartPage === "function") window.renderCartPage();
    toast(color + " — added to Cart");
    return true;
  };

  /* ---------------- boot ---------------- */

  document.addEventListener("click", function (event) {
    var modal = getModal();
    if (!modal || !modal.classList.contains("active")) return;
    if (event.target === modal) closeModal();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
      var modal = getModal();
      if (modal && modal.classList.contains("active")) closeModal();
    }
  });

  function bootDeepLink() {
    var params = new URLSearchParams(location.search);
    var key = params.get("p");
    if (!key) return;
    openDeepLink(key, 0);
  }

  if (document.readyState === "complete") setTimeout(bootDeepLink, 700);
  else window.addEventListener("load", function () { setTimeout(bootDeepLink, 700); });
})();
