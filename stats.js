/* 닷지스튜디오 실적: stats.json을 읽어 숫자 카드를 채웁니다. */
(function () {
  var FALLBACK = {
    updated: "2026-12-07 03:55 KST",
    liveApps: 19,
    totalInstalls: null,
    storeVisitors28d: 37,
    installClicks28d: 14
  };

  function fmt(n) {
    if (typeof n !== "number" || !isFinite(n)) return "0";
    return Math.round(n).toLocaleString("ko-KR");
  }

  function animate(el, to, duration) {
    if (typeof to !== "number" || !isFinite(to)) {
      el.textContent = "0";
      return;
    }
    var reduced = false;
    try {
      reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (e) {}
    if (reduced || to === 0) {
      el.textContent = fmt(to);
      return;
    }
    var t0 = null;
    duration = duration || 900;
    function step(ts) {
      if (!t0) t0 = ts;
      var p = Math.min(1, (ts - t0) / duration);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(to * e);
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = fmt(to);
    }
    requestAnimationFrame(step);
  }

  function card(opts) {
    var art = document.createElement("article");
    art.className = "stats-card" + (opts.lead ? " stats-card--lead" : "");
    var label = document.createElement("p");
    label.className = "stats-label";
    label.textContent = opts.label;
    var num = document.createElement("p");
    num.className = "stats-num";
    var n = document.createElement("span");
    n.className = "stats-n";
    n.textContent = "0";
    num.appendChild(n);
    if (opts.unit) {
      var u = document.createElement("span");
      u.className = "stats-unit";
      u.textContent = opts.unit;
      num.appendChild(u);
    }
    art.appendChild(label);
    art.appendChild(num);
    art._target = opts.value;
    art._num = n;
    return art;
  }

  function numOr(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
  }

  function render(data) {
    var grid = document.getElementById("stats-grid");
    var updated = document.getElementById("stats-updated");
    if (!grid) return;
    grid.textContent = "";
    var cards = [];
    cards.push(card({ label: "출시 앱", value: data.liveApps, unit: "개", lead: true }));
    if (data.totalInstalls != null && data.totalInstalls !== "") {
      var total = Number(data.totalInstalls);
      if (isFinite(total)) {
        cards.push(card({ label: "누적 설치", value: total, unit: "회" }));
      }
    }
    cards.push(card({ label: "최근 28일 스토어 방문", value: data.storeVisitors28d, unit: "명" }));
    cards.push(card({ label: "최근 28일 설치 클릭", value: data.installClicks28d, unit: "회" }));
    cards.forEach(function (c) { grid.appendChild(c); });
    if (updated) {
      updated.textContent = data.updated ? ("기준: " + data.updated) : "";
    }

    var started = false;
    function start() {
      if (started) return;
      started = true;
      cards.forEach(function (c) { animate(c._num, c._target); });
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (ents) {
        for (var i = 0; i < ents.length; i++) {
          if (ents[i].isIntersecting) {
            start();
            io.disconnect();
            break;
          }
        }
      }, { threshold: 0.2 });
      var sec = document.getElementById("stats") || grid;
      io.observe(sec);
    } else {
      start();
    }
  }

  function load() {
    fetch("stats.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("http " + r.status);
        return r.json();
      })
      .then(function (data) {
        render({
          updated: data && data.updated ? data.updated : FALLBACK.updated,
          liveApps: numOr(data && data.liveApps, FALLBACK.liveApps),
          totalInstalls: data ? data.totalInstalls : FALLBACK.totalInstalls,
          storeVisitors28d: numOr(data && data.storeVisitors28d, FALLBACK.storeVisitors28d),
          installClicks28d: numOr(data && data.installClicks28d, FALLBACK.installClicks28d)
        });
      })
      .catch(function () { render(FALLBACK); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", load);
  } else {
    load();
  }
})();
