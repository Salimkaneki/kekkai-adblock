/* Kekkai : remplace adsbygoogle.js. Le site croit que ses pubs se sont chargées. */
(function () {
  var a = window.adsbygoogle;
  if (!a || !a.loaded) {
    a = Array.isArray(a) ? a : [];
    a.loaded = true;
    a.push = function () { return 0; };
    window.adsbygoogle = a;
  }
  var mark = function () {
    document.querySelectorAll('ins.adsbygoogle').forEach(function (i) {
      i.setAttribute('data-adsbygoogle-status', 'done');
      i.setAttribute('data-ad-status', 'filled');
    });
  };
  mark();
  document.addEventListener('DOMContentLoaded', mark);
})();
