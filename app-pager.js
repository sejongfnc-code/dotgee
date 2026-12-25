/* 앱 목록 가로 페이지 넘김 (2026-12-25)
   - 기존 .app-card 들을 순서 그대로 페이지(창)로 나눠 옆으로 넘깁니다.
   - 데스크톱 3열 x 3줄 = 9개, 태블릿 3열 x 2줄 = 6개, 휴대폰 2열 x 2줄 = 4개.
   - 좌/우 화살표, 페이지 번호 클릭, 터치 스와이프, 키보드 ←/→ 지원.
   - JS가 동작하지 않으면 기존 세로 목록 그대로 보입니다. */
(function () {
  var apps = document.getElementById("apps");
  if (!apps) return;
  var wrap = apps.querySelector(".wrap");
  if (!wrap) return;
  var cards = Array.prototype.slice.call(wrap.querySelectorAll("li.app-card"));
  if (!cards.length) return;

  var featured = wrap.querySelectorAll(".app-grid-featured li.app-card");
  Array.prototype.forEach.call(featured, function (c) { c.classList.add("is-featured"); });

  var pager = document.createElement("div");
  pager.className = "app-pager";
  pager.setAttribute("role", "region");
  pager.setAttribute("aria-roledescription", "페이지 넘김");
  pager.setAttribute("aria-label", "앱 목록 페이지");

  function bar(pos) {
    var b = document.createElement("div");
    b.className = "app-pager-bar app-pager-bar-" + pos;
    b.innerHTML =
      '<div class="app-pager-nav">' +
      '<button type="button" class="app-pager-arrow app-pager-prev" aria-label="이전 페이지">‹</button>' +
      '<span class="app-pager-badge" aria-live="polite"></span>' +
      '<button type="button" class="app-pager-arrow app-pager-next" aria-label="다음 페이지">›</button>' +
      '</div>' +
      '<div class="app-pager-nums" role="group" aria-label="페이지 번호"></div>';
    return b;
  }
  var topBar = bar("top");
  var bottomBar = bar("bottom");

  var stage = document.createElement("div");
  stage.className = "app-pager-stage";
  var viewport = document.createElement("div");
  viewport.className = "app-pager-viewport";
  var track = document.createElement("div");
  track.className = "app-pager-track";
  viewport.appendChild(track);
  stage.appendChild(viewport);

  // 기존 목록 자리에 페이저를 넣고, 원래 목록(ul)과 구분선은 숨깁니다.
  var firstList = wrap.querySelector(".app-featured-box") || wrap.querySelector("ul.app-grid");
  wrap.insertBefore(pager, firstList);
  pager.appendChild(topBar);
  pager.appendChild(stage);
  pager.appendChild(bottomBar);
  // 원래 목록(ul)만 숨기고, "닷지스튜디오 대표 앱" 제목은 페이지 넘김 위에 그대로 둡니다.
  Array.prototype.forEach.call(wrap.querySelectorAll("ul.app-grid"), function (el) {
    if (!el.classList.contains("app-pager-page")) el.classList.add("app-pager-source");
  });

  var page = 0;
  var pages = [];
  var perPage = 0;
  var cols = 0;

  function layout() {
    var w = window.innerWidth;
    if (w >= 960) return { cols: 3, per: 9 };
    if (w >= 640) return { cols: 3, per: 6 };
    return { cols: 2, per: 4 };
  }

  function build() {
    var L = layout();
    if (L.per === perPage && L.cols === cols && pages.length) return;
    var firstCardIndex = page * (perPage || L.per);
    perPage = L.per;
    cols = L.cols;
    track.innerHTML = "";
    pages = [];
    for (var i = 0; i < cards.length; i += perPage) {
      var ul = document.createElement("ul");
      ul.className = "app-grid app-pager-page";
      ul.style.setProperty("--pager-cols", String(cols));
      ul.setAttribute("aria-label", (pages.length + 1) + "페이지");
      cards.slice(i, i + perPage).forEach(function (c) { ul.appendChild(c); });
      track.appendChild(ul);
      pages.push(ul);
    }
    page = Math.min(Math.floor(firstCardIndex / perPage), pages.length - 1);
    if (page < 0) page = 0;
    renderNums();
    show(page, true);
  }

  function renderNums() {
    [topBar, bottomBar].forEach(function (b) {
      var box = b.querySelector(".app-pager-nums");
      box.innerHTML = "";
      for (var i = 0; i < pages.length; i++) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "app-pager-num";
        btn.textContent = String(i + 1);
        btn.setAttribute("data-page", String(i));
        btn.setAttribute("aria-label", (i + 1) + "번 페이지로 이동");
        box.appendChild(btn);
      }
    });
  }

  function show(n, instant) {
    if (!pages.length) return;
    page = Math.max(0, Math.min(n, pages.length - 1));
    if (instant) track.classList.add("is-instant");
    track.style.transform = "translateX(" + (-page * 100) + "%)";
    if (instant) {
      void track.offsetWidth;
      track.classList.remove("is-instant");
    }
    pages.forEach(function (p, i) {
      var active = i === page;
      p.setAttribute("aria-hidden", active ? "false" : "true");
      Array.prototype.forEach.call(p.querySelectorAll("button, a"), function (el) {
        if (active) el.removeAttribute("tabindex");
        else el.setAttribute("tabindex", "-1");
      });
    });
    [topBar, bottomBar].forEach(function (b) {
      b.querySelector(".app-pager-badge").textContent = (page + 1) + " / " + pages.length + " 페이지";
      Array.prototype.forEach.call(b.querySelectorAll(".app-pager-num"), function (btn) {
        var on = Number(btn.getAttribute("data-page")) === page;
        btn.classList.toggle("is-active", on);
        if (on) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
      });
      b.querySelector(".app-pager-prev").disabled = page === 0;
      b.querySelector(".app-pager-next").disabled = page === pages.length - 1;
    });
    // 페이지 높이를 현재 페이지에 맞춤 (안쪽 여백 포함, 카드 아래가 잘리지 않게)
    var cs = getComputedStyle(viewport);
    var pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    viewport.style.height = Math.ceil(pages[page].getBoundingClientRect().height + pad) + "px";
  }

  function go(n) { show(n, false); }

  pager.addEventListener("click", function (e) {
    var t = e.target.closest ? e.target.closest("button") : null;
    if (!t || !pager.contains(t)) return;
    if (t.classList.contains("app-pager-prev")) go(page - 1);
    else if (t.classList.contains("app-pager-next")) go(page + 1);
    else if (t.classList.contains("app-pager-num")) go(Number(t.getAttribute("data-page")));
  });

  // 터치·마우스 끌기 스와이프
  var sx = 0, sy = 0, dx = 0, dragging = false, horizontal = null, pid = null, suppressClick = false;
  viewport.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.target.closest && e.target.closest("dialog")) return;
    dragging = true; horizontal = null; sx = e.clientX; sy = e.clientY; dx = 0; pid = e.pointerId;
  });
  viewport.addEventListener("pointermove", function (e) {
    if (!dragging || e.pointerId !== pid) return;
    dx = e.clientX - sx;
    var dy = e.clientY - sy;
    if (horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      horizontal = Math.abs(dx) > Math.abs(dy);
      if (horizontal) {
        track.classList.add("is-dragging");
        try { viewport.setPointerCapture(pid); } catch (err) {}
      } else {
        dragging = false;
      }
    }
    if (horizontal) {
      var w = viewport.clientWidth || 1;
      var shift = dx;
      if ((page === 0 && dx > 0) || (page === pages.length - 1 && dx < 0)) shift = dx / 3;
      track.style.transform = "translateX(calc(" + (-page * 100) + "% + " + shift + "px))";
    }
  });
  function endDrag(e) {
    if (!dragging || (pid !== null && e.pointerId !== pid)) { dragging = false; return; }
    dragging = false;
    track.classList.remove("is-dragging");
    if (horizontal) {
      suppressClick = Math.abs(dx) > 8;
      var threshold = Math.min(80, (viewport.clientWidth || 320) * 0.18);
      if (dx <= -threshold) go(page + 1);
      else if (dx >= threshold) go(page - 1);
      else show(page, false);
      setTimeout(function () { suppressClick = false; }, 0);
    }
    horizontal = null; pid = null;
  }
  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);
  viewport.addEventListener("click", function (e) {
    if (suppressClick) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // 키보드 ←/→ : 앱 영역 안에 포커스가 있거나, 상세창이 닫혀 있고 입력 중이 아닐 때
  document.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (document.querySelector("dialog[open]")) return;
    var a = document.activeElement;
    if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable)) return;
    if (a && a !== document.body && !apps.contains(a)) return;
    e.preventDefault();
    go(e.key === "ArrowRight" ? page + 1 : page - 1);
  });

  var rt = null;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { build(); show(page, true); }, 120);
  });
  window.addEventListener("load", function () { show(page, true); });

  // 주소 #앱id 로 들어오면 그 앱이 있는 페이지로 이동
  function pageOfDialog(id) {
    var dlg = document.getElementById(id);
    var card = dlg && dlg.closest("li.app-card");
    if (!card) return -1;
    var idx = cards.indexOf(card);
    return idx < 0 ? -1 : Math.floor(idx / perPage);
  }

  build();
  apps.classList.add("app-pager-ready");
  if (location.hash) {
    var p = pageOfDialog(location.hash.slice(1));
    if (p >= 0) show(p, true);
  }
  window.appPager = {
    go: go,
    get page() { return page; },
    get pages() { return pages.length; },
    get perPage() { return perPage; },
    get total() { return cards.length; }
  };
})();
