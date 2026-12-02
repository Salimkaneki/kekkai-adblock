(function exposeDomainUtils(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KekkaiDomain = api;
})(globalThis, () => {
  const SECOND_LEVEL_DOMAINS = new Set(['co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'ne', 'or', 'go']);
  const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;

  function normalizeHost(host) {
    return String(host || '').trim().toLowerCase().replace(/\.$/, '');
  }

  function baseDomain(host) {
    const value = normalizeHost(host).replace(/^www\./, '');
    if (!value || value.startsWith('[') || IPV4.test(value) || !value.includes('.')) return value;

    const parts = value.split('.');
    if (parts.length > 2 && SECOND_LEVEL_DOMAINS.has(parts[parts.length - 2]) && parts[parts.length - 1].length === 2) {
      return parts.slice(-3).join('.');
    }
    return parts.slice(-2).join('.');
  }

  function hostMatches(host, list) {
    const value = normalizeHost(host);
    return !!value && list.some((item) => {
      const domain = normalizeHost(item);
      return domain && (value === domain || value.endsWith(`.${domain}`));
    });
  }

  function sameSite(a, b) {
    const left = normalizeHost(a);
    const right = normalizeHost(b);
    return !!left && !!right && baseDomain(left) === baseDomain(right);
  }

  function hostOf(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? normalizeHost(parsed.hostname) : '';
    } catch {
      return '';
    }
  }

  return { normalizeHost, baseDomain, hostMatches, sameSite, hostOf };
});
