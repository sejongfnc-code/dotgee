/* 닷지스튜디오 실적: stats.json을 읽어 숫자 카드를 채웁니다. */
(function () {
  var FALLBACK = {
    updated: "2026-12-07 03:55 KST",
    liveApps: 19,
    totalInstalls: null,
    storeVisitors28d: 37,
    installClicks28d: 14
  };


  // "출시 N일째": 첫 앱 출시일(2026-12-04)을 1일째로, Asia/Seoul 날짜 기준 (오늘 - 출시일) + 1. 끝없이 늘어남(1,000일째 등, 천 단위 콤마).
  var LAUNCH_DATE = "2026-12-04";
  function seoulToday() {
    try {
      var parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return o.year + "-" + o.month + "-" + o.day;
    } catch (e) {
      return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    }
  }
  function dayNumber(ymd) {
    var a = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || "");
    var b = /^(\d{4})-(\d{2})-(\d{2})/.exec(LAUNCH_DATE);
    if (!a || !b) return null;
    var diff = (Date.UTC(+a[1], +a[2] - 1, +a[3]) - Date.UTC(+b[1], +b[2] - 1, +b[3])) / 86400000;
    return Math.max(1, Math.round(diff) + 1);
  }
  function sinceLaunchLabel(suffix) {
    var n = dayNumber(seoulToday());
    return "출시 " + (n == null ? "" : n.toLocaleString("ko-KR")) + "일째 " + suffix;
  }
  // 출시 이후 누적 값이 있으면 그것을, 없으면 최근 28일 값을 씁니다(출시 28일 이내에는 둘이 같음).
  function preferSince(since, window28) {
    var n = Number(since);
    return (since != null && since !== "" && isFinite(n)) ? n : window28;
  }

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
    cards.push(card({ label: sinceLaunchLabel("스토어 방문"), value: preferSince(data.visitorsSinceLaunch, data.storeVisitors28d), unit: "명" }));
    cards.push(card({ label: sinceLaunchLabel("설치 클릭"), value: preferSince(data.clicksSinceLaunch, data.installClicks28d), unit: "회" }));
    cards.forEach(function (c) { grid.appendChild(c); });
    var ts = document.getElementById("stats-timestamp");
    if (ts) {
      var t = data.updatedAt || (data.updated ? String(data.updated).replace(/\s*\(.*\)$/, "") : "");
      ts.textContent = t;
    }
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
          installClicks28d: numOr(data && data.installClicks28d, FALLBACK.installClicks28d),
          visitorsSinceLaunch: data ? data.visitorsSinceLaunch : null,
          clicksSinceLaunch: data ? data.clicksSinceLaunch : null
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
