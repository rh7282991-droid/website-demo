/* ============================================================
   ShopNoz — PWA bootstrap
   ------------------------------------------------------------
   • <link rel="manifest"> না থাকলে যোগ করে
   • শুধু https অথবা localhost-এ /sw.js register করে
   • একবারই log করে, কোনো registration unregister করে না
   ============================================================ */
(function () {
  "use strict";

  if (window.__shopnozPwaLoaded) return;
  window.__shopnozPwaLoaded = true;

  var LOG_PREFIX = "[ShopNoz PWA]";
  var logged = false;

  function logOnce(message) {
    if (logged) return;
    logged = true;
    try { console.info(LOG_PREFIX + " " + message); } catch (e) { /* ignore */ }
  }

  /* ---------- 1. manifest link ---------- */
  function ensureManifest() {
    if (document.head.querySelector('link[rel="manifest"]')) return;
    var link = document.createElement("link");
    link.rel = "manifest";
    link.href = "manifest.webmanifest";
    document.head.appendChild(link);
  }

  /* ---------- 2. service worker ---------- */
  function isSecureContextAllowed() {
    var host = String(location.hostname || "");
    var isLocal = host === "localhost" || host === "127.0.0.1" || host === "::1" || /\.localhost$/.test(host);
    return location.protocol === "https:" || isLocal;
  }

  function register() {
    if (!("serviceWorker" in navigator)) return;
    if (!isSecureContextAllowed()) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" })
      .then(function (reg) {
        logOnce("service worker registered (scope: " + (reg.scope || "/") + ")");
      })
      .catch(function (err) {
        logOnce("service worker registration skipped: " + (err && err.message ? err.message : "unknown error"));
      });
  }

  ensureManifest();

  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
})();
