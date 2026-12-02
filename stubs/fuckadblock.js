/* Kekkai : remplace FuckAdBlock / BlockAdBlock. Répond toujours « pas de bloqueur détecté ». */
(function () {
  function F() {}
  F.prototype.onDetected = function () { return this; };
  F.prototype.onNotDetected = function (fn) { try { fn(); } catch (e) {} return this; };
  F.prototype.on = function (detected, fn) { if (!detected) { try { fn(); } catch (e) {} } return this; };
  F.prototype.check = function () { return false; };
  F.prototype.emitEvent = function () { return this; };
  F.prototype.clearEvent = function () {};
  F.prototype.setOption = function () { return this; };
  window.FuckAdBlock = window.BlockAdBlock = window.SniffAdBlock = F;
  window.fuckAdBlock = window.blockAdBlock = window.sniffAdBlock = new F();
})();
