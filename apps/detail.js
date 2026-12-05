/* Fullscreen image viewer for apps/<id>.html (tap an image; arrows/swipe/Esc) */
(function () {
  var links = Array.prototype.slice.call(document.querySelectorAll("a[data-lb]"));
  var dlg = document.getElementById("lb");
  if (!dlg || !links.length || typeof dlg.showModal !== "function") return;
  var img = dlg.querySelector("img"), cnt = dlg.querySelector(".ap-lb-c");
  var idx = 0;
  function show(i) {
    idx = (i + links.length) % links.length;
    img.src = links[idx].getAttribute("href");
    img.alt = (links[idx].querySelector("img") || {}).alt || "";
    cnt.textContent = (idx + 1) + " / " + links.length;
  }
  links.forEach(function (a, i) {
    a.addEventListener("click", function (e) { e.preventDefault(); show(i); dlg.showModal(); });
  });
  dlg.querySelector(".ap-lb-x").addEventListener("click", function () { dlg.close(); });
  dlg.querySelector(".ap-lb-p").addEventListener("click", function () { show(idx - 1); });
  dlg.querySelector(".ap-lb-n").addEventListener("click", function () { show(idx + 1); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
  document.addEventListener("keydown", function (e) {
    if (!dlg.open) return;
    if (e.key === "ArrowLeft") show(idx - 1);
    if (e.key === "ArrowRight") show(idx + 1);
  });
  var sx = null;
  dlg.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
  dlg.addEventListener("touchend", function (e) {
    if (sx === null) return;
    var dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
  });
})();
