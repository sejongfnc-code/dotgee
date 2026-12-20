/* 앱 상세창의 '▶ 홍보 영상' 버튼 → 세로형(9:16) 유튜브 쇼츠 모달 (2026-12-20) */
(function () {
  var VIDEOS = {
    bikedualcam: { id: "kRgt5FDO7Hw", name: "바이크 블랙박스" },
    cctv:        { id: "1eDCl_qLTIw", name: "공폰CCTV" },
    familysos:   { id: "mQ86GKwQay8", name: "가족SOS" },
    gajjacall:   { id: "2M56X4MNeOA", name: "가짜전화" },
    idphoto:     { id: "gBMvE4LmiXw", name: "증명사진 1분 완성" },
    mypetsphone: { id: "F3vQtbOrxRw", name: "마이펫'S 폰" },
    timershot:   { id: "N3EqOLo1CMo", name: "스크린샷 타이머" },
    translator:  { id: "arloKH_RpqQ", name: "오프라인번역기" }
  };

  var dlg = document.createElement("dialog");
  dlg.className = "promo-video-dialog";
  dlg.setAttribute("aria-label", "홍보 영상");
  dlg.innerHTML =
    '<div class="pv-bar"><span class="pv-title"></span>' +
    '<button type="button" class="pv-close" aria-label="영상 닫기">닫기</button></div>' +
    '<div class="pv-frame"></div>' +
    '<div class="pv-foot"><a class="pv-yt" href="#" target="_blank" rel="noopener">유튜브에서 보기</a></div>';
  document.body.appendChild(dlg);
  var frame = dlg.querySelector(".pv-frame");

  function stop() { frame.innerHTML = ""; }
  function close() { if (dlg.open) dlg.close(); else stop(); }
  dlg.querySelector(".pv-close").addEventListener("click", close);
  dlg.addEventListener("close", stop);
  dlg.addEventListener("cancel", stop);
  dlg.addEventListener("click", function (e) { if (e.target === dlg) close(); });

  function open(appId) {
    var v = VIDEOS[appId];
    if (!v) return;
    dlg.querySelector(".pv-title").textContent = v.name + " 홍보 영상";
    dlg.querySelector(".pv-yt").href = "https://youtube.com/shorts/" + v.id;
    var f = document.createElement("iframe");
    f.src = "https://www.youtube.com/embed/" + v.id + "?autoplay=1&rel=0&playsinline=1";
    f.title = v.name + " 홍보 영상";
    f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    f.allowFullscreen = true;
    f.referrerPolicy = "strict-origin-when-cross-origin";
    frame.innerHTML = "";
    frame.appendChild(f);
    if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
  }

  Object.keys(VIDEOS).forEach(function (appId) {
    var app = document.getElementById(appId);
    if (!app || !app.classList.contains("app-detail")) return;
    var body = app.querySelector(".app-detail-body");
    if (!body || body.querySelector(".promo-video-btn")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "promo-video-btn";
    btn.setAttribute("data-video-app", appId);
    btn.innerHTML = '<span class="pv-play" aria-hidden="true">▶</span> 홍보 영상';
    btn.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); open(appId); });
    body.insertBefore(btn, body.firstChild);
  });
})();
