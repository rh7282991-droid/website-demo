/* ============================================================
   ShopNoz — DB-driven home hero banners + home section headings
   ------------------------------------------------------------
   শুধু index.html এর বিদ্যমান DOM ব্যবহার করে:
     #heroSliderTrack (.hero-slide) / .slider-dots / #homeSection-*
   DB খালি বা RPC/টেবিল না থাকলে (PGRST202 / PGRST205 / 404)
   হিরো স্লাইডার আর সেকশন হেডিং হুবহু আগের মতোই থাকে —
   কোনো layout/CSS পরিবর্তন হয় না।

   Public API (window):
     ShopNozBanners.load()        -> { banners, sections }
     ShopNozBanners.banners()     -> শেষ ফেচ করা banner rows
     ShopNozBanners.sections()    -> শেষ ফেচ করা section rows
   ============================================================ */

import { supabase, isSupabaseConfigured } from "./supabase-client.js";

const HERO_TRACK_ID = "heroSliderTrack";

/* key → index.html এর বিদ্যমান সেকশন হেডিং */
const SECTION_IDS = {
  new_arrivals: "homeSection-new_arrivals",
  featured: "homeSection-featured",
  best_sellers: "homeSection-best_sellers",
  luxury: "homeSection-luxury"
};

const logged = Object.create(null);
let bannersState = [];
let sectionsState = [];
let slideIndex = 0;
let ownSlider = false;
let autoplay = null;

/* ---------------- helpers ---------------- */

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[m]));
}

function txt(value) { return String(value == null ? "" : value).trim(); }

function infoOnce(key, message) {
  if (logged[key]) return;
  logged[key] = true;
  try { console.info("[ShopNoz] " + message); } catch (e) { /* ignore */ }
}

function isMissing(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || error.details || "");
  return code === "PGRST202" || code === "PGRST205" || code === "404" || code === "42P01" || code === "42883" ||
    /does not exist|schema cache|not find the (table|function)|Could not find the function/i.test(msg);
}

function safeUrl(raw) {
  const url = txt(raw);
  if (!url) return "";
  /* absolute + relative (products.html, /index.html, ?p=x) 둘 다 허용,
     শুধু স্ক্রিপ্ট-ইনজেকশন স্কিম বাদ */
  if (/^(javascript|data|vbscript):/i.test(url.replace(/[\u0000-\u001F\s]/g, ""))) return "";
  if (/["'<>]/.test(url)) return "";
  return url;
}

/* ---------------- banners ---------------- */

async function fetchBanners(placement) {
  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase.rpc("active_banners", { p_placement: placement });
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    const now = Date.now();
    /* সার্ভার schedule ফিল্টার করে; ভবিষ্যতের starts_at ডিফেন্সিভভাবে বাদ */
    return rows.filter((row) => {
      if (!row || !safeUrl(row.image_url)) return false;
      if (row.starts_at) {
        const start = Date.parse(row.starts_at);
        if (Number.isFinite(start) && start > now) return false;
      }
      if (row.ends_at) {
        const end = Date.parse(row.ends_at);
        if (Number.isFinite(end) && end <= now) return false;
      }
      return true;
    });
  } catch (error) {
    if (isMissing(error)) infoOnce("banners", "active_banners() RPC missing — home hero slider stays as before.");
    else try { console.warn("[ShopNoz] banners load failed", error && error.message ? error.message : error); } catch (e) { /* ignore */ }
    return [];
  }
}

function slideHtml(banner, index) {
  const img = safeUrl(banner.image_url);
  const title = txt(banner.title);
  const subtitle = txt(banner.subtitle);
  const link = safeUrl(banner.link_url);
  const target = /^https?:/i.test(link) ? ' target="_blank" rel="noopener"' : "";
  const caption = (title || subtitle || link)
    ? `<div class="px-hero-caption">` +
      (title ? `<h2>${esc(title)}</h2>` : "") +
      (subtitle ? `<p>${esc(subtitle)}</p>` : "") +
      (link ? `<a class="btn blue" href="${esc(link)}"${target}>${esc(title ? "Buy Now" : "View")}</a>` : "") +
      `</div>`
    : "";
  return `<div class="hero-slide">` +
    `<img src="${esc(img)}" alt="${esc(title || "ShopNoz banner")}" decoding="async" ${index === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}>` +
    caption +
    `</div>`;
}

function hideHero() {
  const box = document.querySelector(".premium-hero-slider");
  if (box) box.style.display = "none";
}

function applyBanners(rows) {
  const track = document.getElementById(HERO_TRACK_ID);

  /* Supabase-এ একটাও banner না থাকলে স্লাইডারটা দেখাব না —
     আগে HTML-এর স্ট্যাটিক ছবিগুলো ফলব্যাক হিসেবে থেকে যেত (ডেমো)। */
  if (!track || !rows.length) {
    hideHero();
    return false;
  }

  track.innerHTML = rows.map((row, i) => slideHtml(row, i)).join("");

  const dotsBox = document.querySelector(".slider-dots");
  if (dotsBox) {
    dotsBox.innerHTML = rows.map((_, i) =>
      `<button class="dot${i === 0 ? " active" : ""}" type="button" onclick="goHeroSlide(${i})" aria-label="Slide ${i + 1}"></button>`
    ).join("");
  }

  slideIndex = 0;
  ownSlider = true;
  paint();

  /* পুরনো updateheroslider.js hard-coded ৫ স্লাইডে চলে — তাই
     একই নামের global ফাংশনগুলো ডাইনামিক সংখ্যা দিয়ে রিপ্লেস করা হয়। */
  window.goHeroSlide = (index) => {
    const count = track.children.length || 1;
    slideIndex = ((Number(index) || 0) % count + count) % count;
    paint();
  };
  window.moveHeroSlide = (dir) => {
    const count = track.children.length || 1;
    slideIndex = (slideIndex + (Number(dir) || 1) + count) % count;
    paint();
  };

  if (autoplay) clearInterval(autoplay);
  autoplay = setInterval(() => window.moveHeroSlide(1), 5200);
  return true;
}

function paint() {
  const track = document.getElementById(HERO_TRACK_ID);
  if (!track || !ownSlider) return;
  track.style.transform = `translateX(-${slideIndex * 100}%)`;
  document.querySelectorAll(".slider-dots .dot").forEach((dot, i) => {
    dot.classList.toggle("active", i === slideIndex);
  });
}

/* ---------------- home sections ---------------- */

async function fetchSections() {
  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase
      .from("home_sections")
      .select("key,title,subtitle,kind,limit_count,sort_order,active")
      .eq("active", true)
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  } catch (error) {
    if (isMissing(error)) infoOnce("sections", "home_sections table missing — section headings stay as before.");
    else try { console.warn("[ShopNoz] home sections load failed", error && error.message ? error.message : error); } catch (e) { /* ignore */ }
    return [];
  }
}

function applySections(rows) {
  let touched = 0;
  (rows || []).forEach((row) => {
    const key = txt(row && row.key);
    const id = SECTION_IDS[key];
    if (!id) return;
    const heading = document.getElementById(id);
    if (!heading) return;

    const title = txt(row.title);
    if (title) heading.textContent = title;

    const subtitle = txt(row.subtitle);
    if (subtitle) {
      let sub = heading.nextElementSibling;
      if (!sub || !sub.classList || !sub.classList.contains("px-section-sub")) {
        sub = document.createElement("p");
        sub.className = "px-section-sub";
        heading.insertAdjacentElement("afterend", sub);
      }
      sub.textContent = subtitle;
    }
    touched += 1;
  });
  return touched;
}

/* ---------------- boot ---------------- */

export async function load() {
  const [banners, sections] = await Promise.all([fetchBanners("home_top"), fetchSections()]);
  bannersState = banners;
  sectionsState = sections;
  try { applyBanners(banners); } catch (e) { /* design অপরিবর্তিত থাকবে */ }
  try { applySections(sections); } catch (e) { /* design অপরিবর্তিত থাকবে */ }
  return { banners, sections };
}

window.ShopNozBanners = {
  load,
  banners: () => bannersState.slice(),
  sections: () => sectionsState.slice()
};

if (document.readyState === "complete") load();
else window.addEventListener("load", load);
