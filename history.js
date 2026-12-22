/* 닷지스튜디오 날짜별 판매 기록: sales-history.json을 읽어 하루씩 넘겨 보는 달력 뷰어. */
(function () {
  // 사장님 전용: "닷지스튜디오 실적" 제목 줄 오른쪽 빈 공간(안 보이는 버튼)을 7번 연속 누르면 열림.
  // 닫으면 다시 7번 눌러야 열림.
  var sec = document.getElementById("history");
  var title = document.getElementById("stats-title");
  if (sec && title) {
    var hit = document.createElement("button");
    hit.type = "button";
    hit.setAttribute("aria-hidden", "true");
    hit.tabIndex = -1;
    hit.style.cssText = "position:absolute;top:0;bottom:0;right:0;left:0;opacity:0;background:transparent;border:0;padding:0;margin:0;cursor:default;-webkit-tap-highlight-color:transparent;";
    var holder = document.createElement("span");
    holder.style.cssText = "flex:1 1 auto;position:relative;align-self:stretch;min-height:1em;";
    holder.appendChild(hit);
    title.style.display = "flex";
    title.style.alignItems = "center";
    title.appendChild(holder);
    var taps = 0, last = 0;
    hit.addEventListener("click", function () {
      var now = Date.now();
      taps = (now - last < 1500) ? taps + 1 : 1;
      last = now;
      if (taps >= 7) {
        taps = 0;
        sec.hidden = false; sec.style.display = "";
        sec.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    var head = sec.querySelector("h2");
    if (head) {
      var close = document.createElement("button");
      close.type = "button";
      close.textContent = "닫기 ✕";
      close.style.cssText = "margin-left:auto;font-size:14px;padding:6px 12px;border-radius:999px;border:1px solid rgba(212,175,55,.5);background:transparent;color:#d4af37;cursor:pointer;";
      head.style.display = "flex";
      head.style.alignItems = "center";
      head.appendChild(close);
      close.addEventListener("click", function () {
        sec.hidden = true; sec.style.display = "none";
        taps = 0; last = 0;
        document.getElementById("stats").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }
  var root = document.getElementById("history");
  if (!root) return;
  var mount = document.getElementById("hist-mount");
  if (!mount) return;

  var WD = ["일", "월", "화", "수", "목", "금", "토"];
  var days = [];
  var idx = 0;
  var calOpen = false;
  var calYear = 0;
  var calMonth = 0; // 0-11

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function fmt(n) { return Math.round(n).toLocaleString("ko-KR"); }
  // 비율: 정수면 소수점 없이, 아니면 소수 한 자리
  function pct(x) {
    var v = Math.round(x * 1000) / 10;
    return (v === Math.round(v) ? String(Math.round(v)) : v.toFixed(1)) + "%";
  }
  // "출시 N일째": 첫 앱 출시일(2026-12-04)을 1일째로, 그날 기록의 날짜(YYYY-MM-DD) 기준 (날짜 - 출시일) + 1. 끝없이 늘어남(천 단위 콤마).
  var LAUNCH_DATE = "2026-12-04";
  function launchDayNumber(ymd) {
    var a = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || "");
    var b = /^(\d{4})-(\d{2})-(\d{2})/.exec(LAUNCH_DATE);
    if (!a || !b) return null;
    var diff = (Date.UTC(+a[1], +a[2] - 1, +a[3]) - Date.UTC(+b[1], +b[2] - 1, +b[3])) / 86400000;
    return Math.max(1, Math.round(diff) + 1);
  }
  // 오늘 날짜(YYYY-MM-DD, 한국시간 Asia/Seoul 기준)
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
  // 개시일을 "261204"처럼 YYMMDD 형식으로
  function launchShortText() {
    var b = /^(\d{4})-(\d{2})-(\d{2})/.exec(LAUNCH_DATE);
    return b ? b[1].slice(-2) + b[2] + b[3] : LAUNCH_DATE;
  }
  function sinceLaunchText(ymd) {
    var n = launchDayNumber(ymd);
    return "출시 " + (n == null ? "" : n.toLocaleString("ko-KR")) + "일째";
  }
  // 출시 이후 누적 값이 있으면 그것을, 없으면 최근 28일 값을 씁니다(출시 28일 이내에는 둘이 같음).
  function preferSince(since, window28) {
    return isNum(since) ? since : window28;
  }

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    if (!m) return null;
    return { y: +m[1], m: +m[2] - 1, d: +m[3] };
  }
  function weekday(p) { return WD[new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay()]; }
  function label(s) {
    var p = parseDate(s);
    return p ? (s + " (" + weekday(p) + ")") : String(s);
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  /* ---------- 틀 ---------- */
  var box = el("div", "hist-box");
  var head = el("div", "hist-head");
  var prevBtn = el("button", "hist-nav", "‹");
  prevBtn.type = "button";
  prevBtn.setAttribute("aria-label", "이전 날");
  var dateBtn = el("button", "hist-date");
  dateBtn.type = "button";
  dateBtn.setAttribute("aria-haspopup", "dialog");
  dateBtn.setAttribute("aria-expanded", "false");
  var dateText = el("span", "hist-date-text");
  var dateCaret = el("span", "hist-date-caret", "▾");
  dateBtn.appendChild(dateText);
  dateBtn.appendChild(dateCaret);
  var nextBtn = el("button", "hist-nav", "›");
  nextBtn.type = "button";
  nextBtn.setAttribute("aria-label", "다음 날");
  head.appendChild(prevBtn);
  head.appendChild(dateBtn);
  head.appendChild(nextBtn);

  var cal = el("div", "hist-cal");
  cal.hidden = true;
  cal.setAttribute("role", "dialog");
  cal.setAttribute("aria-label", "기록이 있는 날짜 고르기");

  var pos = el("p", "hist-pos");
  var stage = el("div", "hist-stage");
  stage.tabIndex = 0;
  stage.setAttribute("aria-label", "하루 기록. 좌우로 밀거나 방향키로 날짜를 넘길 수 있어요");
  var hint = el("p", "hist-hint", "좌우로 밀면 하루씩 넘어가요 · 날짜를 누르면 달력이 열려요");

  box.appendChild(head);
  box.appendChild(cal);
  box.appendChild(pos);
  box.appendChild(stage);
  box.appendChild(hint);
  mount.textContent = "";
  mount.appendChild(box);

  /* ---------- 하루 카드 ---------- */
  function summaryCard(labelText, value, unit, prefix) {
    var a = el("article", "stats-card");
    a.appendChild(el("p", "stats-label", labelText));
    var n = el("p", "stats-num");
    if (prefix) n.appendChild(el("span", "stats-unit", prefix));
    n.appendChild(el("span", "stats-n", fmt(value)));
    if (unit) n.appendChild(el("span", "stats-unit", unit));
    a.appendChild(n);
    return a;
  }

  function listBlock(title) {
    var b = el("section", "hist-block");
    b.appendChild(el("h3", "hist-block-title", title));
    return b;
  }

  /* 앱별 획득: 출시된 앱 전부를 보여 줌.
     앱 목록 = stats.json perApp 이름 ∪ 그날 기록 acquisitions 이름 ∪ scripts/play_apps.json 이름 (하드코딩 없음).
     그날 기록에 값이 없는 앱은 0회(±0). 정렬: 획득 많은 순, 같으면 이름순. */
  var appCatalog = [];
  var perAppStats = {}; // stats.json perApp 이름 -> {visitors28d, installClicks28d, purchases}
  function addNames(list) {
    list.forEach(function (n) {
      if (typeof n === "string" && n.trim() && appCatalog.indexOf(n.trim()) < 0) appCatalog.push(n.trim());
    });
  }
  function acquisitionsForDay(day) {
    var have = {};
    (Array.isArray(day.acquisitions) ? day.acquisitions : []).forEach(function (r) {
      if (r && typeof r.name === "string" && r.name.trim() && isNum(r.total)) have[r.name.trim()] = r;
    });
    var names = appCatalog.slice();
    Object.keys(have).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
    var rows = names.map(function (n) {
      var r = have[n];
      return { name: n, total: r ? r.total : 0, change: (r && isNum(r.change)) ? r.change : 0 };
    });
    rows.sort(function (a, b) {
      if (b.total !== a.total) return b.total - a.total;
      return a.name.localeCompare(b.name, "ko");
    });
    return rows;
  }

  function buildCard(day) {
    var card = el("div", "hist-card");
    var any = false;

    var grid = el("div", "stats-grid hist-grid");
    if (isNum(day.liveApps)) grid.appendChild(summaryCard("출시 앱", day.liveApps, "개"));
    if (isNum(day.totalInstalls)) grid.appendChild(summaryCard("누적 설치", day.totalInstalls, "회"));
    if (isNum(preferSince(day.visitorsSinceLaunch, day.storeVisitors28d))) grid.appendChild(summaryCard(sinceLaunchText(day.date) + " 스토어 방문", preferSince(day.visitorsSinceLaunch, day.storeVisitors28d), "명"));
    if (isNum(preferSince(day.clicksSinceLaunch, day.installClicks28d))) grid.appendChild(summaryCard(sinceLaunchText(day.date) + " 설치 클릭", preferSince(day.clicksSinceLaunch, day.installClicks28d), "회"));
    if (isNum(preferSince(day.revenueSinceLaunch, day.revenue28d))) grid.appendChild(summaryCard(sinceLaunchText(day.date) + " 매출", preferSince(day.revenueSinceLaunch, day.revenue28d), "", "₩"));
    if (grid.children.length) { card.appendChild(grid); any = true; }

    var rev = Array.isArray(day.revenueByApp) ? day.revenueByApp.filter(function (r) { return r && r.name && isNum(r.krw); }) : [];
    if (rev.length) {
      var rb = listBlock("앱별 매출 (" + sinceLaunchText(day.date) + ")");
      var ul = el("ul", "hist-list");
      rev.forEach(function (r) {
        var li = el("li", "hist-row");
        li.appendChild(el("span", "hist-name", r.name));
        li.appendChild(el("span", "hist-val", "₩" + fmt(r.krw)));
        ul.appendChild(li);
      });
      rb.appendChild(ul);
      card.appendChild(rb);
      any = true;
    }

    var acqRows = acquisitionsForDay(day);
    if (acqRows.length) {
      var ab = listBlock("앱별 획득 (" + sinceLaunchText(day.date) + ")");
      ab.appendChild(el("p", "hist-acq-legend", "클릭률 = 스토어 방문 중 설치 버튼 누른 비율 · 구입전환율 = 설치(획득) 중 구매 비율"));
      var ul2 = el("ul", "hist-list hist-acq-grid");
      acqRows.forEach(function (r) {
        var li = el("li", "hist-row");
        var nm = el("span", "hist-name", r.name);
        nm.title = r.name;
        li.appendChild(nm);
        var v = el("span", "hist-val");
        var acq = el("span", "hist-acq", fmt(r.total) + "회");
        var ch = isNum(r.change) ? r.change : 0;
        var cls = ch > 0 ? " hist-up" : (ch < 0 ? " hist-down" : " hist-flat");
        var txt = ch > 0 ? ("+" + fmt(ch)) : (ch < 0 ? ("−" + fmt(-ch)) : "±0");
        acq.appendChild(el("span", "hist-change" + cls, txt));
        v.appendChild(acq);
        var st = perAppStats[r.name] || {};
        // 클릭률 = 설치 클릭 ÷ 스토어 방문 (방문 0 또는 없음 → '-')
        var ctr = "-";
        if (isNum(st.visitors28d) && st.visitors28d > 0 && isNum(st.installClicks28d)) ctr = pct(st.installClicks28d / st.visitors28d);
        // 구입전환율 = 구매 건수 ÷ 획득 (purchases 없음, 또는 구매 > 획득(100% 초과) → '-')
        var conv = "-";
        if (isNum(st.purchases) && st.purchases <= r.total) conv = r.total > 0 ? pct(st.purchases / r.total) : "0%";
        v.appendChild(el("span", "hist-sep", "·"));
        v.appendChild(el("span", "hist-rate", "클릭률 " + ctr));
        v.appendChild(el("span", "hist-sep", "·"));
        v.appendChild(el("span", "hist-rate", "구입 " + conv));
        li.appendChild(v);
        ul2.appendChild(li);
      });
      ab.appendChild(ul2);
      card.appendChild(ab);
      any = true;
    }

    var al = Array.isArray(day.alerts) ? day.alerts.filter(function (t) { return typeof t === "string" && t; }) : [];
    if (al.length) {
      var lb = listBlock("플레이 콘솔 알림");
      var ul3 = el("ul", "hist-alerts");
      al.forEach(function (t) { ul3.appendChild(el("li", "", t)); });
      lb.appendChild(ul3);
      card.appendChild(lb);
      any = true;
    }

    if (!any) card.appendChild(el("p", "hist-empty", "이 날은 기록된 숫자가 없어요."));
    if (day.updated) card.appendChild(el("p", "stats-updated hist-updated", "기준: " + day.updated));
    return card;
  }

  var animating = 0;
  function show(newIdx, dir) {
    if (!days.length) return;
    newIdx = Math.max(0, Math.min(days.length - 1, newIdx));
    var changed = newIdx !== idx || !stage.firstChild;
    idx = newIdx;
    var day = days[idx];
    dateText.textContent = label(day.date);
    // 대표님 지시(261219 20시): "N / M일 (12/4 개시)" — N = 선택한 날짜가 개시일(2026-12-04)로부터 몇 일째인지,
    // M = 개시일로부터 오늘(한국시간)까지 총 몇 일째인지(선택 날짜가 오늘보다 뒤면 N 이상으로). 기록 순번/개수는 쓰지 않음.
    var dn = launchDayNumber(day.date);
    var tn = launchDayNumber(seoulToday());
    var total = Math.max(tn == null ? 1 : tn, dn == null ? 1 : dn);
    pos.textContent = (dn == null ? "" : dn.toLocaleString("ko-KR") + " / ") + total.toLocaleString("ko-KR") + "일 (" + launchShortText() + " 개시)";
    prevBtn.disabled = idx <= 0;
    nextBtn.disabled = idx >= days.length - 1;
    var card = buildCard(day);
    stage.textContent = "";
    stage.appendChild(card);
    if (changed && dir) {
      card.classList.add(dir > 0 ? "hist-in-right" : "hist-in-left");
      var t = ++animating;
      setTimeout(function () { if (t === animating) card.classList.remove("hist-in-right", "hist-in-left"); }, 320);
    }
    if (calOpen) renderCal();
  }

  /* 오른쪽으로 밀면(→) 이전 날, 왼쪽으로 밀면(←) 다음 날 */
  function step(delta) {
    var n = idx + delta;
    if (n < 0 || n > days.length - 1) return;
    show(n, delta);
  }

  /* ---------- 달력 ---------- */
  function hasMap() {
    var m = {};
    days.forEach(function (d, i) { m[d.date] = i; });
    return m;
  }
  function monthKey(y, m) { return y * 12 + m; }
  function bounds() {
    var first = parseDate(days[0].date), last = parseDate(days[days.length - 1].date);
    return { min: monthKey(first.y, first.m), max: monthKey(last.y, last.m) };
  }

  function renderCal() {
    var b = bounds();
    var map = hasMap();
    cal.textContent = "";
    var top = el("div", "hist-cal-top");
    var pm = el("button", "hist-cal-nav", "‹");
    pm.type = "button";
    pm.setAttribute("aria-label", "이전 달");
    pm.disabled = monthKey(calYear, calMonth) <= b.min;
    var title = el("span", "hist-cal-title", calYear + "년 " + (calMonth + 1) + "월");
    var nm = el("button", "hist-cal-nav", "›");
    nm.type = "button";
    nm.setAttribute("aria-label", "다음 달");
    nm.disabled = monthKey(calYear, calMonth) >= b.max;
    pm.addEventListener("click", function () { calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCal(); });
    nm.addEventListener("click", function () { calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCal(); });
    top.appendChild(pm); top.appendChild(title); top.appendChild(nm);
    cal.appendChild(top);

    var g = el("div", "hist-cal-grid");
    WD.forEach(function (w, i) {
      g.appendChild(el("span", "hist-cal-wd" + (i === 0 ? " is-sun" : (i === 6 ? " is-sat" : "")), w));
    });
    var firstDow = new Date(Date.UTC(calYear, calMonth, 1)).getUTCDay();
    var dim = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    for (var i = 0; i < firstDow; i++) g.appendChild(el("span", "hist-cal-pad"));
    for (var d = 1; d <= dim; d++) {
      var key = calYear + "-" + pad(calMonth + 1) + "-" + pad(d);
      if (map.hasOwnProperty(key)) {
        var btn = el("button", "hist-cal-day has" + (map[key] === idx ? " is-selected" : ""), String(d));
        btn.type = "button";
        btn.setAttribute("aria-label", label(key) + " 기록 보기");
        (function (k) {
          btn.addEventListener("click", function () {
            var to = map[k];
            closeCal();
            show(to, to === idx ? 0 : (to > idx ? 1 : -1));
          });
        })(key);
        g.appendChild(btn);
      } else {
        g.appendChild(el("span", "hist-cal-day", String(d)));
      }
    }
    cal.appendChild(g);
    cal.appendChild(el("p", "hist-cal-note", "금색으로 표시된 날에 기록이 있어요"));
  }

  function openCal() {
    var p = parseDate(days[idx].date);
    calYear = p.y; calMonth = p.m;
    calOpen = true;
    renderCal();
    cal.hidden = false;
    dateBtn.setAttribute("aria-expanded", "true");
    box.classList.add("is-cal-open");
  }
  function closeCal() {
    calOpen = false;
    cal.hidden = true;
    dateBtn.setAttribute("aria-expanded", "false");
    box.classList.remove("is-cal-open");
  }

  dateBtn.addEventListener("click", function () { if (!days.length) return; calOpen ? closeCal() : openCal(); });
  prevBtn.addEventListener("click", function () { step(-1); });
  nextBtn.addEventListener("click", function () { step(1); });
  document.addEventListener("click", function (e) {
    if (calOpen && !cal.contains(e.target) && !dateBtn.contains(e.target)) closeCal();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && calOpen) { closeCal(); dateBtn.focus(); }
  });
  stage.addEventListener("keydown", function (e) {
    if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { step(1); e.preventDefault(); }
  });

  /* ---------- 밀기/드래그 (터치, 펜, 마우스 공통) ---------- */
  var drag = null;
  stage.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), moved: false };
  });
  stage.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      drag.moved = true;
      stage.classList.add("is-dragging");
      try { stage.setPointerCapture(e.pointerId); } catch (err) {}
    }
    if (drag.moved) {
      var c = stage.firstChild;
      if (c) c.style.transform = "translateX(" + Math.max(-90, Math.min(90, dx * 0.5)) + "px)";
    }
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    var wasMoved = drag.moved;
    drag = null;
    stage.classList.remove("is-dragging");
    var c = stage.firstChild;
    if (c) c.style.transform = "";
    if (cancelled || !wasMoved) return;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.2) step(dx < 0 ? 1 : -1);
  }
  stage.addEventListener("pointerup", function (e) { endDrag(e, false); });
  stage.addEventListener("pointercancel", function (e) { endDrag(e, true); });
  stage.addEventListener("dragstart", function (e) { e.preventDefault(); });

  /* ---------- 불러오기 ---------- */
  function fail(msg) {
    box.classList.add("is-empty");
    stage.textContent = "";
    stage.appendChild(el("p", "hist-empty", msg));
    dateText.textContent = "기록 없음";
    pos.textContent = "";
    hint.hidden = true;
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    dateBtn.disabled = true;
  }

  function getJson(url) {
    return fetch(url + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .catch(function () { return null; });
  }
  Promise.all([
    getJson("sales-history.json"),
    getJson("stats.json"),
    getJson("scripts/play_apps.json")
  ]).then(function (res) {
      var data = res[0], stats = res[1], map = res[2];
      if (!data) { fail("판매 기록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요."); return; }
      if (stats && Array.isArray(stats.perApp)) {
        addNames(stats.perApp.map(function (x) { return x && x.name; }));
        stats.perApp.forEach(function (x) { if (x && typeof x.name === "string") perAppStats[x.name.trim()] = x; });
      }
      if (map && typeof map === "object") var hidden = Array.isArray(map._released_false) ? map._released_false : [];
      addNames(Object.keys(map).filter(function (k) { return k.charAt(0) !== "_" && hidden.indexOf(k) < 0; }).map(function (k) { return map[k]; }));
      var list = data && Array.isArray(data.days) ? data.days : [];
      // 대표님 지시(261215 09:32): 날짜별 기록은 매일 날짜를 보여 주지 않고,
      // 구글 플레이 콘솔 데이터가 새로 반영된 날(구글 집계 기준)만 달력과 넘기기 목록에 둔다.
      days = list.filter(function (d) {
          if (!d || !parseDate(d.date)) return false;
          return typeof d.updated === "string" && d.updated.indexOf("구글 집계") >= 0;
        })
        .sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
      if (!days.length) { fail("아직 쌓인 기록이 없어요."); return; }
      if (days.length < 2) hint.hidden = true;
      show(days.length - 1, 0);
    });
})();
