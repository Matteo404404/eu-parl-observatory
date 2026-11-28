// Runs before the page paints: the saved theme, else the system setting.
(function () {
  var saved = null;
  try { saved = localStorage.getItem("euparl_theme"); } catch (e) {}
  var dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
