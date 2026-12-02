/* Kekkai : remplace Google Publisher Tag (gpt.js) par une version inerte compatible. */
(function () {
  var noop = function () {};
  var self = function () { return this; };
  var empty = function () { return []; };
  var slot = {
    addService: self, setTargeting: self, defineSizeMapping: self, setCollapseEmptyDiv: self,
    clearTargeting: self, setForceSafeFrame: self, setSafeFrameConfig: self, setConfig: self,
    getSlotElementId: function () { return ''; }, getAdUnitPath: function () { return ''; },
    getTargeting: empty, getTargetingKeys: empty, getResponseInformation: function () { return null; }
  };
  var pubads = {
    addEventListener: self, removeEventListener: self, enableSingleRequest: self, collapseEmptyDivs: self,
    disableInitialLoad: self, enableLazyLoad: self, setTargeting: self, clearTargeting: self,
    setRequestNonPersonalizedAds: self, setPrivacySettings: self, set: self, enableAsyncRendering: self,
    setCentering: self, updateCorrelator: self, enableVideoAds: self,
    refresh: noop, clear: noop, display: noop,
    get: function () { return null; }, getSlots: empty, getTargeting: empty, getTargetingKeys: empty,
    isInitialLoadDisabled: function () { return false; }
  };
  var gt = window.googletag || {};
  var queued = Array.isArray(gt.cmd) ? gt.cmd : [];
  gt.apiReady = true;
  gt.pubadsReady = true;
  gt.pubads = function () { return pubads; };
  gt.defineSlot = function () { return slot; };
  gt.defineOutOfPageSlot = function () { return slot; };
  gt.enableServices = noop;
  gt.display = noop;
  gt.destroySlots = function () { return true; };
  gt.setAdIframeTitle = noop;
  gt.getVersion = function () { return ''; };
  gt.companionAds = function () { return { setRefreshUnfilledSlots: noop, addEventListener: self }; };
  gt.content = function () { return { addEventListener: self, setContent: noop }; };
  gt.sizeMapping = function () { var b = { addSize: function () { return b; }, build: empty }; return b; };
  gt.cmd = { push: function (f) { try { f(); } catch (e) {} return 1; } };
  window.googletag = gt;
  queued.forEach(function (f) { try { f(); } catch (e) {} });
})();
