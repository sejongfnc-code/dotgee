/* App detail layer: Back closes the floating dialog first.
   Merge into /workspace/dotgee/index.html by replacing the existing
   <script> that calls showModal / replaceState. The intro animation
   must not call history.pushState. */
(function () {
  if (!window.history || !history.pushState) return;

  var closingFromPop = false;

  function dialogs() {
    return document.querySelectorAll("dialog.app-detail");
  }
  function openDialog(dlg) {
    if (dlg && typeof dlg.showModal === "function" && !dlg.open) dlg.showModal();
  }
  function closeOpenDialogs() {
    dialogs().forEach(function (dlg) {
      if (dlg.open) {
        closingFromPop = true;
        try { dlg.close(); } finally { closingFromPop = false; }
      }
    });
  }
  function openApp(id) {
    var dlg = document.getElementById(id);
    if (!dlg || !dlg.classList.contains("app-detail")) return;
    openDialog(dlg);
    var st = history.state;
    if (!st || st.app !== id) {
      history.pushState({ app: id }, "", "#" + id);
    }
  }

  document.querySelectorAll(".app-tile").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var id = btn.getAttribute("data-app");
      if (id) openApp(id);
    });
  });

  dialogs().forEach(function (dlg) {
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) {
        if (history.state && history.state.app) history.back();
        else dlg.close();
      }
    });
    /* 닫기 (form method=dialog) and Escape both close the dialog natively.
       After that, drop the pushed history entry so Back stays consistent. */
    dlg.addEventListener("close", function () {
      if (closingFromPop) return;
      if (history.state && history.state.app === dlg.id) history.back();
    });
  });

  window.addEventListener("popstate", function (e) {
    var id = e.state && e.state.app;
    if (id) openDialog(document.getElementById(id));
    else closeOpenDialogs();
  });

  if (location.hash) {
    var id = location.hash.slice(1);
    if (document.getElementById(id) && document.getElementById(id).classList.contains("app-detail")) {
      history.replaceState({ app: null }, "", location.pathname + location.search);
      openApp(id);
    }
  }
})();
