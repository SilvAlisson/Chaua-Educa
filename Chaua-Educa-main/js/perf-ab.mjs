// Test-only switches, deliberately ignored on ordinary game links.
export const PERF_AB_OPTIONS = Object.freeze([
 'snow-v4',
 'snow-off',
 'snow-mask-off',
 'snow-flakes-off',
 'static-season-bg'
]);

export function resolvePerfVariant(search = '') {
 const params = new URLSearchParams(search);
 if (params.get('perf-test') !== '1') return 'snow-v4';
 const requested = params.get('perf-ab') || 'snow-v4';
 return PERF_AB_OPTIONS.includes(requested) ? requested : 'snow-v4';
}

export function buildPerfTestUrl(currentHref = 'http://127.0.0.1/', options = {}) {
 const url = new URL(currentHref);
 const clearKeys = ['perf-test', 'perf-ab', 'perf-level', 'perf-hz', 'perf-replay', 'clima', 'weather'];
 for (const key of clearKeys) url.searchParams.delete(key);
 if (options.enabled === false) return url.toString();
 url.searchParams.set('perf-test', '1');
 const ab = PERF_AB_OPTIONS.includes(options.ab) ? options.ab : 'snow-v4';
 url.searchParams.set('perf-ab', ab);
 if (options.level === 'deep') url.searchParams.set('perf-level', 'deep');
 if (Number(options.hz) === 120) url.searchParams.set('perf-hz', '120');
 if (options.replay) url.searchParams.set('perf-replay', '1');
 const weather = typeof options.weather === 'string' ? options.weather.toLowerCase() : '';
 if (['winter', 'storm', 'rain', 'autumn', 'summer', 'spring'].includes(weather)) {
  url.searchParams.set('clima', weather);
 }
 return url.toString();
}

export const PERF_AB_VARIANT = resolvePerfVariant(typeof location === 'undefined' ? '' : location.search);
