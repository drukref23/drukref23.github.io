/* Any projection to DrukRef23 / BNG2023 (EPSG:11341).
   DrukRef03 systems: inverse projection, official NTv2 shift grid d03tod23.gsb, Lambert Conformal Conic.
   WGS 84 systems: inverse projection, then Lambert, as in the official EPSG link (no shift, about 1 m).
   Other systems: the map engine (PROJ) first gives WGS 84 positions; see gis.js.
   No page code here, so tests can run it alone.
   Rule for every file type: if any coordinate cannot be converted, the whole file fails. */
globalThis.D23 = (() => {
  const A = 6378137, F = 1 / 298.257222101, RAD = Math.PI / 180, SEC = RAD / 3600;

  // ---- projections: each gives [latitude, longitude] in radians from [x, y] --------
  function tm({ a, f, cm, k, fe, fn, lat0 }) {
    const E2 = f * (2 - f), E = Math.sqrt(E2), n = f / (2 - f), n2 = n * n, n3 = n2 * n, n4 = n3 * n, AR = a / (1 + n) * (1 + n2 / 4 + n4 / 64) * k;
    const BETA = [n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360, n2 / 48 + n3 / 15 - 437 * n4 / 1440, 17 * n3 / 480 - 37 * n4 / 840, 4397 * n4 / 161280];
    const ALPHA = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180, 13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280];
    const s0 = Math.sin(lat0 * RAD), chi = Math.atan(Math.sinh(Math.atanh(s0) - E * Math.atanh(E * s0))), xi0 = chi + ALPHA.reduce((s, v, i) => s + v * Math.sin(2 * (i + 1) * chi), 0);
    return (e, nn) => {
      const xi = (nn - fn) / AR + xi0, eta = (e - fe) / AR;
      let x = xi, h = eta;
      BETA.forEach((b, i) => { const m = 2 * (i + 1); x -= b * Math.sin(m * xi) * Math.cosh(m * eta); h -= b * Math.cos(m * xi) * Math.sinh(m * eta); });
      const sh = Math.sinh(h), c = Math.cos(x), tp = Math.sin(x) / Math.hypot(sh, c);
      let t = tp / (1 - E2);
      for (let i = 0; i < 6; i++) {
        const r = Math.hypot(1, t), s = Math.sinh(E * Math.atanh(E * t / r)), ti = t * Math.hypot(1, s) - s * r;
        const d = (tp - ti) / Math.hypot(1, ti) * (1 + (1 - E2) * t * t) / ((1 - E2) * r);
        t += d;
        if (Math.abs(d) < 1e-15) break;
      }
      return [Math.atan(t), cm * RAD + Math.atan2(sh, c)];
    };
  }
  /** Lambert Conformal Conic, both ways. sp1 = sp2 = lat0 with a scale k is the one-parallel form. */
  function lcc({ a, f, cm, k, fe, fn, lat0, sp1, sp2 }) {
    const E2 = f * (2 - f), E = Math.sqrt(E2), mOf = p => Math.cos(p) / Math.sqrt(1 - E2 * Math.sin(p) ** 2), tOf = p => { const s = E * Math.sin(p); return Math.tan(Math.PI / 4 - p / 2) / ((1 - s) / (1 + s)) ** (E / 2); };
    const p1 = sp1 * RAD, p2 = sp2 * RAD, N = Math.abs(p1 - p2) < 1e-10 ? Math.sin(p1) : Math.log(mOf(p1) / mOf(p2)) / Math.log(tOf(p1) / tOf(p2)), R = a * k * mOf(p1) / (N * tOf(p1) ** N), R0 = R * tOf(lat0 * RAD) ** N;
    return {
      forward(lat, lon) { const r = R * tOf(lat) ** N, th = N * (lon - cm * RAD); return [fe + r * Math.sin(th), fn + R0 - r * Math.cos(th)]; },
      inverse(e, nn) {
        const x = e - fe, y = R0 - (nn - fn), sg = Math.sign(N), t = (sg * Math.hypot(x, y) / R) ** (1 / N); let p = Math.PI / 2 - 2 * Math.atan(t);
        for (let i = 0; i < 12; i++) { const s = E * Math.sin(p), q = Math.PI / 2 - 2 * Math.atan(t * ((1 - s) / (1 + s)) ** (E / 2)), d = q - p; p = q; if (Math.abs(d) < 1e-15) break; }
        return [p, cm * RAD + Math.atan2(sg * x, sg * y) / N];
      },
    };
  }
  const BNG = lcc({ a: A, f: F, cm: 90, k: 1, fe: 500000, fn: 200000, lat0: 27.5, sp1: 27.65, sp2: 26.9 });

  // ---- source systems ----------------------------------------------------
  /** One system the data can be in. datum: dr03, dr23, wgs84 or other. inv is null when only the map engine can read it.
      via 'dr03' means WGS 84 data that was made from DrukRef03 maps, so it needs the shift grid. */
  function system(name, datum, type, p = {}, via = 'now') {
    const q = { a: A, rf: datum === 'wgs84' ? 298.257223563 : 298.257222101, cm: 0, k: 1, fe: 0, fn: 0, lat0: 0, ...p }, g = { ...q, f: 1 / q.rf }, el = `+a=${q.a} +rf=${q.rf}`, at = `+lat_0=${q.lat0} +lon_0=${q.cm} +k_0=${q.k} +x_0=${q.fe} +y_0=${q.fn} ${el}`;
    const s = { name, datum, type, deg: type === 'geo', grid: datum === 'dr03' || datum === 'wgs84' && via === 'dr03', inv: null, pipe: '', sig: [datum, type, ...['cm', 'k', 'fe', 'fn', 'lat0', 'sp1', 'sp2'].map(i => q[i] === undefined ? '' : (+q[i]).toFixed(8))].join() };
    if (type === 'geo') { s.inv = (x, y) => [y * RAD, x * RAD]; s.pipe = '+step +proj=unitconvert +xy_in=deg +xy_out=rad'; }
    if (type === 'tm') { s.inv = tm(g); s.pipe = `+step +inv +proj=tmerc ${at}`; }
    if (type === 'lcc') { s.inv = lcc(g).inverse; s.pipe = `+step +inv +proj=lcc +lat_1=${q.sp1} +lat_2=${q.sp2} ${at}`; }
    if (type === 'web') { s.inv = (x, y) => [Math.atan(Math.sinh(y / A)), x / A]; s.pipe = '+step +inv +proj=webmerc +ellps=WGS84'; }
    return s;
  }
  // EPSG:5292 to 5311, all with false easting 250,000 and false northing -2,500,000
  const DZ = [['Bumthang', 90 + 44 / 60], ['Chhukha', 89.55], ['Dagana', 89.85], ['Gasa', 90 + 2 / 60], ['Ha', 90.15], ['Lhuentse', 91 + 8 / 60], ['Mongar', 91 + 14 / 60], ['Paro', 89.35], ['Pemagatshel', 91.35], ['Punakha', 89.85], ['Samdrup Jongkhar', 91 + 34 / 60], ['Samtse', 89 + 4 / 60], ['Sarpang', 90 + 16 / 60], ['Thimphu', 89.55], ['Trashigang', 91.75], ['Trongsa', 90.5], ['Tsirang', 90 + 10 / 60], ['Wangdue Phodrang', 90 + 7 / 60], ['Yangtse', 91 + 34 / 60], ['Zhemgang', 90 + 52 / 60]];
  /** key: [group, name, datum, type, parameters] */
  const LIST = {
    5266: ['DrukRef03', 'DrukRef03 / Bhutan National Grid', 'dr03', 'tm', { cm: 90, fe: 250000 }], 5264: ['DrukRef03', 'DrukRef03 latitude and longitude', 'dr03', 'geo'],
    ...Object.fromEntries(DZ.map(([n, cm], i) => [5292 + i, ['DrukRef03 dzongkhag grids', `DrukRef03 / ${n} TM`, 'dr03', 'tm', { cm, fe: 250000, fn: -2500000 }]])),
    4326: ['WGS 84', 'WGS 84 latitude and longitude', 'wgs84', 'geo'], 32645: ['WGS 84', 'WGS 84 / UTM zone 45N', 'wgs84', 'tm', { cm: 87, k: .9996, fe: 500000 }], 32646: ['WGS 84', 'WGS 84 / UTM zone 46N', 'wgs84', 'tm', { cm: 93, k: .9996, fe: 500000 }], 3857: ['WGS 84', 'WGS 84 / Web Mercator', 'wgs84', 'web'],
    11226: ['DrukRef23', 'DrukRef23 latitude and longitude', 'dr23', 'geo'],
  };
  const source = (key, via) => LIST[key] && system(LIST[key][1], ...LIST[key].slice(2, 4), LIST[key][4], via);
  const DR03 = source(5266);
  /** Reads a coordinate system description (.prj or WKT). Null when there is none; `isNew` when it is BNG2023 already. */
  function describe(wkt, via) {
    if (!wkt || !/\w\s*\[/.test(wkt) || /^\s*(ENGCRS|LOCAL_CS|ENGINEERINGCRS)/i.test(wkt)) return null;
    const w = wkt.split(/,\s*VERT(?:_CS|CS|CRS)\s*\[/i)[0], proj = /PROJ(?:CS|CRS|ECTEDCRS)\s*\[\s*"([^"]+)/i.exec(w), geog = /GEO(?:GCS|GCRS|GRAPHICCRS)\s*\[\s*"([^"]+)/i.exec(w), name = ((proj || geog || /"([^"]+)/.exec(w) || [])[1] || 'an unnamed system').replace(/_/g, ' ');
    const num = k => { const m = new RegExp(`PARAMETER\\s*\\[\\s*"(?:${k.replace(/ /g, '[_ ]')})"\\s*,\\s*([-\\d.eE+]+)`, 'i').exec(w); return m ? Number(m[1]) : undefined; };
    const dn = (/(?:DATUM|ENSEMBLE)\s*\[\s*"([^"]+)/i.exec(w) || [])[1] || '', method = ((/(?:PROJECTION|METHOD)\s*\[\s*"([^"]+)/i.exec(w) || [])[1] || '').replace(/_/g, ' '), el = /(?:SPHEROID|ELLIPSOID)\s*\[\s*"[^"]*"\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(w);
    const p = { cm: num('Longitude of natural origin|Longitude of false origin|Central Meridian|Longitude Of Center|Longitude Of Origin') ?? 0, lat0: num('Latitude of natural origin|Latitude of false origin|Latitude Of Origin|Latitude Of Center') ?? 0, k: num('Scale factor at natural origin|Scale Factor') ?? 1, fe: num('False easting|Easting at false origin') ?? 0, fn: num('False northing|Northing at false origin') ?? 0 };
    const isTm = /^(Transverse Mercator|Gauss Kruger)$/i.test(method), isLcc = /^Lambert (Conformal Conic|Conic Conformal)( ?\(?[12]SP\)?)?$/i.test(method), sp1 = num('Latitude of 1st standard parallel|Standard Parallel 1'), sp2 = num('Latitude of 2nd standard parallel|Standard Parallel 2');
    if (proj && (/drukref[\s_]*23|BNG2023/i.test(proj[1]) || isLcc && p.fe === 500000 && p.fn === 200000 && [sp1, sp2].sort().join() === '26.9,27.65')) return { isNew: true, name };
    if (isTm && p.cm === 90 && p.fe === 250000 && !p.fn && !p.lat0 && p.k === 1) return { ...DR03, name };      // the national grid, also when a copy names its datum differently
    const datum = /Bhutan[_ ]National[_ ]Geodetic|DRUKREF[_ ]?03/i.test(dn) ? 'dr03' : /Bhutan[_ ]2023|DRUKREF[_ ]?23/i.test(dn) ? 'dr23' : /^(D_)?(WGS[_ ]?(19)?84|World[_ ]Geodetic[_ ]System[_ ]1984([_ ]ensemble)?)$/i.test(dn) ? 'wgs84' : 'other';
    const other = { ...system(name, 'other', 'other'), def: wkt, sig: 'other,' + name.toLowerCase().replace(/[^a-z0-9]/g, '') };
    // only plain cases are calculated here: metres, degrees, Greenwich and a known datum
    const units = [...w.matchAll(/(?:^|[^A-Z])(LENGTHUNIT|ANGLEUNIT|SCALEUNIT|UNIT)\s*\[\s*"[^"]*"\s*,\s*([\d.eE+-]+)/gi)].map(m => Number(m[2])), odd = units.some(u => Math.abs(u - 1) > 1e-9 && Math.abs(u - RAD) > 1e-9), pm = /PRIMEM\s*\[\s*"[^"]*"\s*,\s*([-\d.]+)/i.exec(w), tow = /TOWGS84\s*\[([^\]]*)/i.exec(w);
    if (!proj && !geog) return { ...other, bad: true };
    if (datum === 'other' || odd || pm && Number(pm[1]) || /BOUNDCRS/i.test(w) || tow && tow[1].split(',').some(v => Number(v))) return other;
    if (!proj) return system(name, datum, 'geo', {}, via);
    if (/Popular Visualisation|Auxiliary Sphere/i.test(method) || /Pseudo-Mercator/i.test(name) && !p.fe && !p.fn) return p.cm || p.fe || p.fn ? other : system(name, datum, 'web', {}, via);
    if (!el) return other;
    const e = { a: Number(el[1]), rf: Number(el[2]) };
    if (isTm) return system(name, datum, 'tm', { ...e, ...p }, via);
    if (isLcc && (sp2 !== undefined && sp1 !== undefined ? p.k === 1 : sp1 === undefined || Math.abs(sp1 - p.lat0) < 1e-9)) return system(name, datum, 'lcc', { ...e, ...p, sp1: sp1 ?? p.lat0, sp2: sp2 ?? sp1 ?? p.lat0 }, via);
    return other;
  }
  // ---- working out a system that is not named ----------------------------
  let P = null;                                              // coarse map of registered land and dzongkhags (places.js); optional
  const loadPlaces = p => {
    P = { ...p, land: Uint8Array.from(atob(p.land), c => c.charCodeAt(0)), W: Math.ceil(p.cols / 8), H: Math.ceil(p.rows / 8) }; P.main = new Uint8Array(P.W * P.H);
    for (let r = 0; r < P.rows; r++) for (let c = 0; c < P.cols; c++) if (land(r, c)) P.main[(r >> 3) * P.W + (c >> 3)] = dzAt(r, c) || 255;   // 2 km blocks with registered land, and their dzongkhag
  };
  // A rival answer is ruled out only when it is well away from any place it could belong to: 1 block (2 to 4 km) from registered land,
  // 2 blocks (4 to 6 km) for a dzongkhag grid. Measured with tests/detect.mjs: looser rules gave wrong answers for surveys off registered land.
  const reach = (r, c, o) => { const REACH = o.length ? 2 : 1; r >>= 3; c >>= 3; for (let i = Math.max(0, r - REACH); i <= Math.min(P.H - 1, r + REACH); i++) for (let j = Math.max(0, c - REACH); j <= Math.min(P.W - 1, c + REACH); j++) { const v = P.main[i * P.W + j]; if (v && (!o.length || o.includes(v))) return true; } return false; };
  const land = (r, c) => { if (r < 0 || c < 0 || r >= P.rows || c >= P.cols) return 0; const i = r * P.cols + c; return P.land[i >> 3] >> (7 - (i & 7)) & 1; };
  const dzAt = (r, c) => r < 0 || c < 0 || r >= P.rows || c >= P.cols ? 0 : P.dz.charCodeAt((r >> 3) * Math.ceil(P.cols / 8) + (c >> 3)) - 64;
  const cellOf = ([lat, lon]) => [Math.floor((P.top - lat) / P.step), Math.floor((lon - P.left) / P.step)];
  /** Name of the dzongkhag at a latitude and longitude, or '' when unknown. */
  const placeAt = ll => P ? DZ[dzAt(...cellOf(ll)) - 1]?.[0] || '' : '';
  /** Compares every listed system with the map. pts: source coordinates. text: words that may name the system, such as the file name.
      Gives { list, best, sure, why }. sure only when one answer is left. */
  function detect(pts, text = '') {
    const some = pts.length > 300 ? pts.filter((_, i) => i % Math.ceil(pts.length / 300) === 0) : pts, at = middle(pts), by = new Map();
    for (const { key, name, where: w } of fits(at)) {        // grids with the same numbers (such as Thimphu and Chhukha) are one answer
      const s = source(key), g = by.get(s.sig); if (g) { g.keys.push(key); g.name += ` or ${LIST[key][1].replace('DrukRef03 / ', '')} (the same grid)`; } else by.set(s.sig, { key, keys: [key], name, where: w, s, hit: 0, near: 0, able: false, place: placeAt(w) });
    }
    for (const g of by.values()) if (g.keys.length > 1) {     // the same grid under two names: use the name of the place it lands in
      const nm = k => LIST[k][1].replace('DrukRef03 / ', ''), k = g.keys.find(k => nm(k) === g.place + ' TM');
      if (k) { g.key = k; g.name = `${LIST[k][1]} (the same grid as ${g.keys.filter(x => x !== k).map(nm).join(' and ')})`; }
    }
    const list = [...by.values()], own = g => g.keys.filter(k => k >= 5292 && k <= 5311).map(k => k - 5291);
    if (P) for (const g of list) {
      const o = own(g);
      for (const p of some) {
        const q = convert(...p, g.s); if (!q) continue; const [r, c] = cellOf(where(...q));
        if (land(r, c) && (!o.length || o.includes(dzAt(r, c)))) g.hit++;
        let n = false; for (let i = -1; i < 2 && !n; i++) for (let j = -1; j < 2 && !n; j++) n = !!land(r + i, c + j) && (!o.length || o.includes(dzAt(r + 4 * i, c + 4 * j)) || o.includes(dzAt(r, c)));
        if (n) g.near++;
        g.able ||= reach(r, c, o);
      }
      g.hit /= some.length; g.near /= some.length;
    }
    list.sort((a, b) => b.hit - a.hit || b.near - a.near || (b.key === '5266') - (a.key === '5266'));
    const best = list[0], out = { list, best, sure: false, why: '' }, rest = list.slice(1); if (!best) return out;
    const yes = (g, why) => ({ list, best: g, sure: true, why });
    if (list.every(g => g.s.deg)) return yes(list.find(g => g.key === '4326') || best, 'the numbers are degrees inside Bhutan');
    const said = list.find(g => g.keys.some(k => named(k, text)));
    if (list.length === 1) return yes(best, 'it is the only listed projection that puts the data in or near Bhutan');
    if (P && said && said.near > .5) return yes(said, 'the name given with the data says so, and the location agrees');
    if (P && best.hit >= .5 && rest.every(g => !g.able)) return yes(best, `every other possible projection puts it several kilometres away from ${own(best).length ? 'the dzongkhag it belongs to' : 'any registered land in Bhutan'}`);
    out.likely = !!P && best.hit >= .9 && rest.every(g => g.near <= .1); return out;
  }
  function named(key, text) {
    const t = ` ${text.replace(/[_\-.\/\\]+/g, ' ')} `;
    if (key === '32645' || key === '32646') return new RegExp(`\\b(utm|zone)\\s*(zone\\s*)?${key.slice(-2)}\\s*n?\\b`, 'i').test(t);
    if (key === '5266') return /\bdruk\s?ref\s?03\b|\bnational grid\b|\bBhutan TM\b/i.test(t);
    const d = LIST[key][1].match(/\/ (.*) TM$/)?.[1]; return !!d && new RegExp(`\\b${d === 'Ha' ? '(Haa|Ha TM)' : d}\\b`, 'i').test(t);
  }
  /** Called for a file that does not name its system, when the page set opt.confirm. Gives the detected system, or stops the file so
      that the page can ask. The answer comes back as opt.unnamed, which never overrides what a file says. */
  function settle(m, pts, opt, warn, text = '', doubt = '') {
    const at = middle(pts), d = detect(pts, `${opt.label || ''} ${text}`), info = { text: m + doubt, at, found: d };
    if (at && !d.list.length) throw fail(`${m} ${whyOutside(at[0], at[1], DR03)} If it is in another system, choose it under "Your data is in". Nothing was converted.`);
    if (!d.sure || doubt) throw Object.assign(fail(m + doubt), { ask: true, ...info });
    opt.found?.(info);
    warn.push(`${m} It was detected as ${d.best.name}, because ${d.why}. Check the location shown.${d.best.key === '32645' ? ' Old Indian maps on UTM 45N have similar numbers but are a few hundred metres different.' : ''}`);
    return source(d.best.key, opt.via);
  }
  const middle = pts => pts.length ? [0, 1].map(i => pts.map(p => p[i]).sort((a, b) => a - b)[pts.length >> 1]) : null;
  /** The listed systems that would put this coordinate in or near Bhutan, with the place each gives. */
  const fits = at => at ? Object.keys(LIST).flatMap(key => { const q = convert(...at, source(key)); return q ? [{ key, name: LIST[key][1], where: where(...q) }] : []; }) : [];
  /** Chooses the system for one file from what it says and what the viewer chose. */
  function pick(wkt, opt, warn, what, pts) {
    const d = describe(wkt, opt.via);
    if (d?.isNew) throw fail(`${what} says this is already DrukRef23 (${d.name}). Nothing was converted.`);
    if (d?.bad) throw fail(`${what} names a system that is not a map projection or latitude and longitude (${d.name}). Nothing was converted.`);
    if (!d) {
      const mine = opt.src || opt.unnamed;
      if (!mine && opt.confirm) return settle(`${what} does not name its projection.`, pts(), opt, warn);
      warn.push(`${what} does not name its projection. It was treated as ${(mine || DR03).name}${mine ? ', as you chose' : ''}. Check the location shown.`); return mine || DR03;
    }
    if (opt.src && opt.src.sig !== d.sig) {
      if (opt.src.inv || d.inv) throw fail(`${what} says the data is in "${d.name}", but you chose "${opt.src.name}". Choose "Automatic" to use what the file says. Nothing was converted.`);
      warn.push(`The file's own system, "${d.name}", was used.`);
    }
    return d;
  }
  /** What the viewer should know about the route taken. at: one source coordinate. */
  function about(s, at) {
    const warn = [], notes = [];
    if (s.datum === 'wgs84') {
      const g = s.inv(...at), a = shift(...g), d = a && Math.hypot(...BNG.forward(...a).map((v, i) => v - BNG.forward(...g)[i])), by = d ? ` Here the two differ by ${d.toFixed(2)} m.` : '';
      if (s.grid) warn.push(`This WGS 84 data was treated as made from DrukRef03 maps, as you chose, so the shift grid was used.${by}`);
      else warn.push(`This WGS 84 data was treated as recent GPS or satellite positions and placed directly on DrukRef23. The official accuracy of this link is about 1 m. If the data was made from DrukRef03 maps, change "WGS 84 data came from".${by}`);
    }
    if (s.datum === 'other') warn.push(`"${s.name}" is on a different datum or an uncommon projection. It was converted through WGS 84 with the best general method available here. This is often several metres out, and 20 m or more for old Indian datums, so check it against known points and do not use it for cadastral work without that check.`);
    return { warn, notes };
  }
  // ---- shift grid --------------------------------------------------------
  let G = null;
  function floats(b64) {
    const s = atob(b64), u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return new Float32Array(u.buffer);
  }
  function loadGrid(g) {
    G = { ...g, lat: floats(g.lat), lon: floats(g.lon) };
    if (G.lat.length !== G.rows * G.cols || G.lon.length !== G.rows * G.cols) throw new Error('The shift grid is incomplete.');
  }
  /** The same grid as an NTv2 file, for GDAL. Accuracy columns are not used in the calculation and are 0. */
  function gsb() {
    const n = G.rows * G.cols, u = new Uint8Array(176 + 176 + n * 16 + 16), v = new DataView(u.buffer); let p = 0;
    const put = (k, x) => { u.set(new TextEncoder().encode(k.padEnd(8)), p); if (typeof x === 'string') u.set(new TextEncoder().encode(x.padEnd(8)), p + 8); else if (x[0] === 'i') v.setInt32(p + 8, x[1], true); else v.setFloat64(p + 8, x[1], true); p += 16; };
    put('NUM_OREC', ['i', 11]); put('NUM_SREC', ['i', 11]); put('NUM_FILE', ['i', 1]); put('GS_TYPE', 'SECONDS'); put('VERSION', 'NTv2.0'); put('SYSTEM_F', 'DR03'); put('SYSTEM_T', 'DR23');
    for (const k of ['F', 'T']) { put('MAJOR_' + k, ['d', A]); put('MINOR_' + k, ['d', A * (1 - F)]); }
    put('SUB_NAME', 'BHUTAN'); put('PARENT', 'NONE'); put('CREATED', ''); put('UPDATED', '');
    put('S_LAT', ['d', G.S_LAT]); put('N_LAT', ['d', G.S_LAT + (G.rows - 1) * G.LAT_INC]); put('E_LONG', ['d', G.E_LONG]); put('W_LONG', ['d', G.E_LONG + (G.cols - 1) * G.LONG_INC]);
    put('LAT_INC', ['d', G.LAT_INC]); put('LONG_INC', ['d', G.LONG_INC]); put('GS_COUNT', ['i', n]);
    for (let i = 0; i < n; i++, p += 16) { v.setFloat32(p, G.lat[i], true); v.setFloat32(p + 4, G.lon[i], true); }
    put('END', ['d', 0]);
    return u;
  }
  function shift(lat, lon) {
    const la = lat / SEC, lw = -lon / SEC, r = (la - G.S_LAT) / G.LAT_INC, c = (lw - G.E_LONG) / G.LONG_INC;
    if (!(r >= 0 && c >= 0 && r <= G.rows - 1 && c <= G.cols - 1)) return null;
    const r0 = Math.min(Math.floor(r), G.rows - 2), c0 = Math.min(Math.floor(c), G.cols - 2), y = r - r0, x = c - c0, i = r0 * G.cols + c0, j = i + G.cols;
    const mix = a => (1 - y) * ((1 - x) * a[i] + x * a[i + 1]) + y * ((1 - x) * a[j] + x * a[j + 1]);
    return [(la + mix(G.lat)) * SEC, -(lw + mix(G.lon)) * SEC];
  }
  const near = g => g[0] >= 25 * RAD && g[0] <= 30 * RAD && g[1] >= 87 * RAD && g[1] <= 94 * RAD;
  let SRC = DR03;                                            // the system of the file being converted
  /** Position on DrukRef23 in radians, or null outside the official grid (DrukRef03) or away from Bhutan (others). */
  function geo(x, y, s) { if (!isFinite(x) || !isFinite(y)) return null; const g = s.inv(x, y); return !g ? null : s.grid ? shift(g[0], g[1]) : near(g) ? g : null; }
  /** [easting, northing] in DrukRef23, or null when the point cannot be converted. x is easting or longitude. */
  function convert(x, y, s = SRC) { const g = geo(x, y, s); return g && BNG.forward(g[0], g[1]); }
  /** Latitude and longitude in degrees of a DrukRef23 easting and northing. */
  function where(e, nn) { return BNG.inverse(e, nn).map(v => v / RAD); }
  /** Runs one conversion with its source system. `opt.wrap` supplies positions for systems only the map engine can read. */
  function using(s, opt, f) {
    if (!s.inv) { if (!opt.wrap) throw fail(`"${s.name}" needs the map engine. Nothing was converted.`); s = opt.wrap(s); }
    SRC = s; try { return f(s); } finally { SRC = DR03; }
  }  /** Local area scale between the two grids. */
  function areaScale(e, nn) {
    const a = convert(e - 50, nn), b = convert(e + 50, nn), c = convert(e, nn - 50), d = convert(e, nn + 50);
    return a && b && c && d ? Math.abs((b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])) / 10000 : null;
  }
  function whyOutside(e, nn, s = SRC) {
    const pickIt = n => ` If so, choose "${n}" under "Your data is in" and try again.`;
    if (s.sig !== DR03.sig) return `Check that "${s.name}" is the right system for this data.`;
    if (e > 380000 && e < 640000 && nn > 100000 && nn < 320000) return 'These coordinates look like DrukRef23 already, so this file may have been converted before.';
    if (e > 87 && e < 94 && nn > 25 && nn < 30) return 'These look like longitudes and latitudes.' + pickIt(LIST[4326][1]);
    if (nn > 2.9e6 && nn < 3.2e6 && e > 600000 && e < 1200000) return 'These coordinates look like UTM zone 45N, not DrukRef03.' + pickIt(LIST[32645][1]);
    if (nn > 200000 && nn < 800000) return 'These coordinates may be on a dzongkhag grid. If so, choose that grid under "Your data is in" and try again.';
    if (Math.abs(e) < 100000 && Math.abs(nn) < 100000) return 'These look like local coordinates, such as a building plan or site grid, which have no known position on the map.';
    return 'They are not DrukRef03 national grid coordinates inside Bhutan.';
  }
  const fail = m => { const x = new Error(m); x.plain = true; return x; };
  const outside = s => s.grid ? 'outside the official shift grid' : 'not in or near Bhutan';
  function must(e, nn, name) {
    const p = convert(e, nn);
    if (!p) throw fail(`${name} (${e}, ${nn}) is ${outside(SRC)}. ${whyOutside(e, nn)} Nothing was converted.`);
    p.old = [e, nn]; return p;                               // kept for the report of areas
  }

  // ---- report: how areas changed -------------------------------------------
  /** Area inside a closed line, positive when it runs anticlockwise. bulge: how much each side curves (DXF code 42), if it does. */
  function ringArea(q, bulge) {
    let s = 0; const o = q[0], n = q.length;
    for (let i = 0; i < n; i++) {
      const a = q[i], b = q[(i + 1) % n], k = bulge?.[i] || 0; s += ((a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1])) / 2;
      if (k) { const c = Math.hypot(b[0] - a[0], b[1] - a[1]), t = 4 * Math.atan(k), r = c * (1 + k * k) / (4 * k); s += r * r * (t - Math.sin(t)) / 2; }
    }
    return s;
  }
  /** Can an area in system s be compared in square metres? */
  const metres = s => !s.deg && s.datum !== 'other';
  /** LISCAD files store the area of each parcel. One that would change by more than the limit keeps its original area there (asked for by the owner of this converter).
      Only for DrukRef03: other systems, such as UTM, have another scale, and their old areas would be wrong here. */
  const holds = (src, a, b) => src.datum === 'dr03' && !!over(a, b);
  const holdWarn = n => `${n === 1 ? '1 parcel' : n + ' parcels'} would change in area by more than ${OVER * 100}%. The original area was kept in the file for ${n === 1 ? 'it' : 'these'}, so it is not exactly the area inside the new coordinates. LISCAD gives the new area if you calculate it again.`;
  /** The area that the converted file holds for one line of the report. */
  const inFile = (r, a) => r.held && over(a[1], a[2]) ? a[1] : a[2];
  /** The areas of one result, before and after, added up. Null when the original has none in square metres. */
  function changes(r) {
        const both = r.areas.filter(a => a[1] !== null); return both.length ? { n: both.length, before: both.reduce((t, a) => t + a[1], 0), after: both.reduce((t, a) => t + inFile(r, a), 0) } : null;
  }

  /** Areas that change by more than this part of their original size are highlighted: 0.05%. */
  const OVER = .0005;
  /** 1 when area b is larger than a by more than the limit, -1 when smaller, 0 when within it or when there is no original area. */
  const over = (a, b) => a > 0 && Math.abs(b / a - 1) > OVER ? Math.sign(b - a) : 0;
  /** One line of the report: name, area before, area after and, only when it is highlighted, its outlines. */
  const sized = (name, a, b, rings) => over(a, b) ? [name, a, b, rings()] : [name, a, b];

  const PRJ = 'PROJCS["DrukRef23_BNG2023",GEOGCS["GCS_DrukRef23",DATUM["D_National_Reference_Frame_of_Bhutan_2023",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",200000.0],PARAMETER["Central_Meridian",90.0],PARAMETER["Standard_Parallel_1",27.65],PARAMETER["Standard_Parallel_2",26.9],PARAMETER["Latitude_Of_Origin",27.5],UNIT["Meter",1.0],AUTHORITY["EPSG",11341]]';

  // ---- LISCAD / e-Sakor XML ----------------------------------------------
  const attr = (tag, k) => { const m = new RegExp(`[\\s]${k}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(tag); return m ? (m[2] ?? m[3]) : null; };
  const setAttr = (tag, k, v) => tag.replace(new RegExp(`([\\s]${k}\\s*=\\s*)("[^"]*"|'[^']*')`), (_, a) => `${a}"${v}"`);
  const pair = s => { const t = (s || '').trim().split(/[\s,;]+/); if (t.length < 2 || !t[0] || !t[1]) return null; const p = [Number(t[0]), Number(t[1])]; return isFinite(p[0]) && isFinite(p[1]) ? p : null; };
  const fix = (p, d = 6) => p[0].toFixed(d) + ' ' + p[1].toFixed(d);
  const words = s => (s || '').trim().split(/\s+/).filter(Boolean);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function shoelace(q) { let s = 0; const o = q[0]; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += (a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1]); } return Math.abs(s) / 2; }

  function decodeText(u8) {
    if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8);
    if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8);
    const m = /^[^>]*encoding\s*=\s*["']([^"']+)/i.exec(new TextDecoder('latin1').decode(u8.subarray(0, 200)));
    try { return new TextDecoder(m ? m[1] : 'utf-8', { fatal: true }).decode(u8); } catch { return new TextDecoder('windows-1252').decode(u8); }
  }

  /** The system in a LISCAD <Projection> section: null when there is none, `{ label }` when it is not one that can be recognised for certain. */
  function xmlSystem(t, via) {
    const m = /<Projection\b[\s\S]*?(?:<\/Projection>|\/>)/.exec(t)?.[0]; if (!m) return null;
    const head = /^<[^>]*>/.exec(m)[0], label = attr(head, 'name') || 'an unnamed projection', p = /<TransverseMercator\s[^>]*>/.exec(m)?.[0];
    if (/drukref[\s_]*23|BNG[\s_]*2023/i.test(label)) return { isNew: true, label };
    const n = k => { const v = attr(p, k); return v === null ? NaN : deg(v); }, a = Number(attr(/<Ellipsoid\s[^>]*>/.exec(m)?.[0] || '', 'a')), rf = Number(/<inverseF>\s*([\d.]+)/.exec(m)?.[1]);
    if (!p || a !== A || !(Math.abs(rf - 298.257222) < 2e-6) || !/^met(re|er)s?$/i.test(attr(head, 'units') || '')) return { label };
    const key = Object.keys(LIST).find(k => { const [, , , type, q] = LIST[k]; return type === 'tm' && Math.abs(n('centralMeridian') - q.cm) < 1e-7 && n('falseEast') === q.fe && n('falseNorth') === (q.fn || 0) && Math.abs(n('scaleFactor') - (q.k || 1)) < 1e-9 && n('falseLat') === 0; });
    return !key || LIST[key][2] === 'wgs84' && rf < 298.2572229 ? { label } : { ...source(key, via), label, ...(key === '5266' ? {} : { name: label }) };
  }
  function convertXml(u8, opt = {}) {
    const t = decodeText(u8), warn = [];
    if (!/<SEEDB[\s>]/.test(t)) throw fail('This is not a LISCAD or e-Sakor XML file (no SEEDB section). Nothing was converted.');
    const d = xmlSystem(t, opt.via), said = d?.sig ? d : null; let mine = opt.src || !said && opt.unnamed;
    if (d?.isNew) throw fail(`This XML file says it is already DrukRef23 (${d.label}). Nothing was converted.`);
    const why = d ? `This XML file names its projection only as "${d.label}", which cannot be recognised for certain.` : 'This XML file does not name its projection.';
    if (!said && !mine && opt.confirm) mine = settle(why, [...t.matchAll(/<Point\s[^>]*>/g)].map(m => pair(attr(m[0], 'coords'))).filter(Boolean), opt, warn, d?.label);
    else if (!said) warn.push(`${why} It was treated as ${(mine || DR03).name}${mine ? ', as you chose' : ''}. Check the location shown.`);
    else if (opt.src && opt.src.sig !== said.sig) warn.push(`This XML file says it is in "${said.label}", but you chose "${opt.src.name}", and your choice was used. Choose "Automatic" to use what the file says.`);
    return using(mine || said || DR03, opt, s => xml(t, s, warn));
  }
  function xml(t, src, warn) {
    if (src.deg) throw fail('LISCAD and e-Sakor XML files hold eastings and northings, not latitudes and longitudes. Choose the grid they are on. Nothing was converted.');
    const notes = [], old = new Map(), now = new Map();
    let blank = 0, undef = 0, zero = 0, firstName = '';
    t = t.replace(/<Point\s[^>]*>/g, tag => {
      const num = attr(tag, 'num'), raw = attr(tag, 'coords'), name = `Point ${attr(tag, 'id') || num}`, p = pair(raw);
      if (!p) throw fail(`${name} has no readable coordinates. Nothing was converted.`);
      const q = must(p[0], p[1], name);
      if (old.has(num)) warn.push(`Point number ${num} appears more than once. Check the lines that use it.`);
      if (!old.size) firstName = name;
      old.set(num, p); now.set(num, q);
      const z = attr(tag, 'elevation');
      if (z === null) blank++;
      else if (/^\s*(undefined|none|null|nan)?\s*$/i.test(z)) { undef++; tag = tag.replace(/\s+elevation\s*=\s*("[^"]*"|'[^']*')/, ''); }
      else if (Number(z) === 0) zero++;
      return setAttr(tag, 'coords', fix(q));
    });
    if (!old.size) throw fail('No points were found in this file. Nothing was converted.');

    const lines = new Map(), draw = [], odd = new Set();
    let nLines = 0, scaledLines = 0;
    t = t.replace(/<(\w+)(\s[^>]*?\spnts\s*=[^>]*?)(\/>|>([\s\S]*?)<\/\1>)/g, whole => {
      const open = /^<[^>]*>/.exec(whole)[0], kind = /^<(\w+)/.exec(open)[1], num = attr(open, 'num'), ids = words(attr(open, 'pnts'));
      const lost = ids.filter(i => !old.has(i));
      if (lost.length) throw fail(`Line ${num} uses point ${lost[0]}, which is not in the file. Nothing was converted.`);
      lines.set(num, ids); nLines++;
      const a = ids.map(i => old.get(i)), b = ids.map(i => now.get(i));
      draw.push(b);
      if (ids.length < 2) return whole;
      const ra = [0], rb = [0];
      for (let i = 1; i < a.length; i++) { ra.push(ra[i - 1] + dist(a[i - 1], a[i])); rb.push(rb[i - 1] + dist(b[i - 1], b[i])); }
      const len = attr(open, 'length'), L0 = Number(len), exact = kind === 'StraightLine' && (!len || Math.abs(L0 - ra.at(-1)) <= Math.max(0.002, L0 * 1e-6));
      const k = Math.sqrt(areaScale(...a[0]) || 1);
      if (kind !== 'StraightLine') odd.add(kind);
      if (!exact) scaledLines++;
      let head = open;
      if (len && isFinite(L0)) head = setAttr(head, 'length', (exact ? rb.at(-1) : L0 * k).toFixed(6));
      let i = 0;
      return head + whole.slice(open.length).replace(/<PT\s[^>]*>/g, pt => {
        const r = attr(pt, 'runningDist'), j = i++;
        return r === null || r === '' || !isFinite(Number(r)) ? pt : setAttr(pt, 'runningDist', (exact && j < rb.length ? rb[j] : Number(r) * k).toFixed(6));
      });
    });

    let held = 0, nPoly = 0, exactPoly = 0, scaledPoly = 0;
    const areas = [];
    t = t.replace(/<Polygon\s[^>]*>/g, tag => {
      nPoly++;
      const name = attr(tag, 'desc') || attr(tag, 'id') || attr(tag, 'num'), c = pair(attr(tag, 'coords')), ids = [];
      let ok = true;
      for (const w of words(attr(tag, 'lines'))) {           // a minus sign means the line is followed backwards
        const l = lines.get(w.replace(/^-/, ''));
        if (!l) { ok = false; break; }
        const d = w[0] === '-' ? [...l].reverse() : l;
        ids.push(...(ids.length && ids.at(-1) === d[0] ? d.slice(1) : d));
      }
      if (ids.length > 1 && ids[0] === ids.at(-1)) ids.pop();
      const s = attr(tag, 'area'), a0 = Number(s);
      if (s && isFinite(a0) && a0 > 0) {
        const calc = ok && ids.length > 2 ? shoelace(ids.map(i => old.get(i))) : NaN, same = Math.abs(calc - a0) <= Math.max(0.005, a0 * 1e-5);
        const at = ids.length ? old.get(ids[0]) : c, k = at && areaScale(...at), a1 = same ? shoelace(ids.map(i => now.get(i))) : k ? a0 * k : null;
        if (a1 === null) warn.push(`Parcel ${name}: the area could not be updated.`);
        else { same ? exactPoly++ : scaledPoly++; areas.push(sized(name, a0, a1, () => ok ? [ids.map(i => now.get(i))] : [])); if (holds(src, a0, a1)) held++; else tag = setAttr(tag, 'area', a1.toFixed(6)); }
      }
      if (c) { const q = convert(c[0], c[1]); if (q) tag = setAttr(tag, 'coords', fix(q)); else warn.push(`Parcel ${name}: its label position (${c[0]}, ${c[1]}) is outside the grid and was left as it was.`); }
      return tag;
    });

    let other = 0, otherLeft = 0;
    t = t.replace(/<(?!Point[\s/>]|Polygon[\s/>])\w+\s[^>]*\scoords\s*=[^>]*>/g, tag => {
      const p = pair(attr(tag, 'coords')), q = p && convert(p[0], p[1]);
      if (q) { other++; return setAttr(tag, 'coords', fix(q)); }
      otherLeft++; return tag;
    });
    if (other) notes.push(`${other} other positioned items (such as text) were converted.`);
    if (otherLeft) warn.push(`${otherLeft} other items hold positions that are not coordinates in this system. They were left as they were.`);
    let label = 0;
    t = t.replace(/<Projection\b[^>]*?(\/>|>[\s\S]*?<\/Projection>)/g, () => { label++; return ''; });
    if (label) notes.push('The old projection label was removed. In LISCAD, set the projection to DrukRef23_BNG2023.');
    if (undef) notes.push(`${undef} points had an undefined height. Their height was left blank, not set to 0.`);
    if (blank) notes.push(`${blank} points have no height. They stay blank.`);
    if (zero) warn.push(`${zero} points already had a height of exactly 0 in the original. Do not use them for levels or contours.`);
    if (held) warn.push(holdWarn(held));
    if (scaledPoly) warn.push(`${scaledPoly} parcel areas do not match their straight outlines, so they were adjusted by the grid scale instead of recalculated.`);
    if (scaledLines) warn.push(`${scaledLines} line lengths do not match straight lines between their points, so they were adjusted by the grid scale.`);
    if (odd.size) warn.push(`Contains line types other than straight lines (${[...odd].join(', ')}). Check their shape in LISCAD.`);
    t = t.replace(/^\uFEFF?(<\?xml[^>]*?encoding\s*=\s*["'])([^"']+)/i, (_, a) => a + 'utf-8');
    const first = [...old.keys()][0];
    warn.push(...about(src, old.get(first)).warn);
    return { from: src, data: new TextEncoder().encode(t), notes, warn, draw, dots: [...now.values()], areas, held, first: [firstName, old.get(first), now.get(first)],
      counts: [['Points', old.size], ['Lines', nLines], ['Parcels', nPoly]].filter(c => c[1]) };
  }

  // ---- Shapefile: only X, Y and the extents change; heights and records stay ----
  function convertShp(src) {
    const u = src.slice(), v = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (u.length < 100 || v.getInt32(0) !== 9994) throw fail('The .shp file is damaged or is not a shapefile. Nothing was converted.');
    const end = Math.min(u.length, v.getInt32(24) * 2), draw = [], dots = [], box = [Infinity, Infinity, -Infinity, -Infinity];
    if (v.getInt32(24) * 2 > u.length) throw fail('The .shp file is cut short. Nothing was converted.');
    let pos = 100, rec = 0, count = 0, first = null; const areas = [];
    const point = (o, b) => {
      const x = v.getFloat64(o, true), y = v.getFloat64(o + 8, true), q = must(x, y, `Record ${rec}`);
      if (!first) first = ['First vertex', [x, y], q];
      v.setFloat64(o, q[0], true); v.setFloat64(o + 8, q[1], true); count++;
      for (const w of b ? [b, box] : [box]) { w[0] = Math.min(w[0], q[0]); w[1] = Math.min(w[1], q[1]); w[2] = Math.max(w[2], q[0]); w[3] = Math.max(w[3], q[1]); }
      return q;
    };
    while (pos + 12 <= end) {
      rec = v.getInt32(pos); const len = v.getInt32(pos + 4) * 2, s = pos + 8, type = v.getInt32(s, true), base = type % 10;
      if (len < 4 || s + len > end) throw fail(`Record ${rec} in the .shp file is damaged. Nothing was converted.`);
      if (type === 0) { /* empty shape */ }
      else if (base === 1 && type < 30) dots.push(point(s + 4));
      else if ([3, 5, 8].includes(base) && type < 30 || type === 31) {
        const multi = base === 8, np = multi ? 0 : v.getInt32(s + 36, true), n = v.getInt32(s + (multi ? 36 : 40), true), at = s + (multi ? 40 : 44 + np * (type === 31 ? 8 : 4)), b = [Infinity, Infinity, -Infinity, -Infinity], q = [];
        if (n < 0 || np < 0 || at + n * 16 > s + len) throw fail(`Record ${rec} in the .shp file is damaged. Nothing was converted.`);
        for (let i = 0; i < n; i++) q.push(point(at + i * 16, b));
        if (n) b.forEach((x, i) => v.setFloat64(s + 4 + i * 8, x, true));
        if (multi) for (const p of q) dots.push(p);
        else {
          const parts = Array.from({ length: np }, (_, i) => q.slice(v.getInt32(s + 44 + i * 4, true), i + 1 < np ? v.getInt32(s + 48 + i * 4, true) : n)); draw.push(...parts);
          if (base === 5) { const sum = f => Math.abs(parts.reduce((t, l) => l.length ? t + ringArea(l.map(f)) : t, 0)); areas.push(sized(`Record ${rec}`, metres(SRC) ? sum(p => p.old) : null, sum(p => p), () => parts)); }      // holes run the other way round, so they are taken off
        }
      } else throw fail(`Shape type ${type} is not supported. Nothing was converted.`);
      pos = s + len;
    }
    if (!count) throw fail('This shapefile has no shapes in it. Nothing was converted.');
    box.forEach((x, i) => v.setFloat64(36 + i * 8, x, true));
    return { data: u, head: u.slice(36, 68), draw, dots, areas, first, z: v.getInt32(32, true) > 10 && v.getInt32(32, true) < 20, counts: [['Vertices', count]] };
  }
  function dbfInfo(u) {
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength), out = [], n = v.getUint16(8, true);
    for (let p = 32; p + 32 <= n && u[p] !== 13; p += 32) out.push(String.fromCharCode(...u.subarray(p, p + 11)).split('\0')[0]);
    return { rows: v.getUint32(4, true), measured: out.filter(f => /area|acre|perim|length|^leng|east|north|^x$|^y$|_x$|_y$|coord/i.test(f)) };
  }
  /** All vertices of a .shp file, read by a trial run that keeps the coordinates it is given. */
  function shpPoints(u) { const pts = []; if (u) using({ ...source(4326), inv: (x, y) => { pts.push([x, y]); return [27.5 * RAD, 90 * RAD]; } }, {}, () => convertShp(u)); return pts; }
  /** files: Map of lower-case extension to bytes, for one shapefile */
  function convertShapefile(files, stem, opt = {}) {
    const warn = [], s = pick(files.has('prj') ? new TextDecoder('latin1').decode(files.get('prj')) : '', opt, warn, files.has('prj') ? 'The .prj file' : 'This shapefile has no .prj file, so it', () => shpPoints(files.get('shp')));
    return using(s, opt, s => shapefile(files, stem, s, warn));
  }
  function shapefile(files, stem, src, warn) {
    const notes = [], r = convertShp(files.get('shp')), out = [];
    warn.push(...about(src, r.first[1]).warn);
    for (const [ext, b] of files) {
      if (['prj', 'sbn', 'sbx', 'qix', 'fbn', 'fbx', 'shp.xml', 'qmd', 'qpj'].includes(ext)) continue;
      let d = b;
      if (ext === 'shp') d = r.data;
      if (ext === 'shx') { d = b.slice(); d.set(r.head, 36); }
      out.push([`${stem}.${ext}`, d]);
    }
    out.push([`${stem}.prj`, new TextEncoder().encode(PRJ)]);
    if (files.has('dbf')) {
      const i = dbfInfo(files.get('dbf')); r.counts.unshift(['Records', i.rows]);
      if (i.measured.length) warn.push(`These columns look like stored measurements or coordinates and were not changed: ${i.measured.join(', ')}. Recalculate them in your GIS if you need DrukRef23 values.`);
    } else warn.push('There is no .dbf file, so the attribute table is missing.');
    if (!files.has('shx')) warn.push('There is no .shx file. Most GIS software needs it. Add it and convert again.');
    if (r.z) notes.push('Heights (Z values) were kept unchanged.');
    return { from: src, files: out, notes, warn, draw: r.draw, dots: r.dots, first: r.first, counts: r.counts, areas: r.areas, shape: 'Polygon' };
  }

  // ---- CSV / text points -------------------------------------------------
  function split(line, sep) {
    if (sep === ' ') return line.match(/\S+|\s+/g)?.reduce((a, x) => (/\S/.test(x) ? a.push(x) : a.length ? a.gap.push(x) : a.lead = x, a), Object.assign([], { gap: [], lead: '' })) || [];
    const out = []; let cur = '', q = false, quoted = false;  // a quote mark inside a cell, as in 28'17", is only text
    for (const ch of line) { if (ch === '"' && (quoted || !cur.trim())) { q = !q; quoted = true; } if (ch === sep && !q) { out.push(cur); cur = ''; quoted = false; } else cur += ch; }
    out.push(cur); return out;
  }
  const val = s => { const t = String(s ?? '').trim().replace(/^"|"$/g, '').trim(); return /^[-+]?\d[\d,]*(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : NaN; };
  /** Degrees from 27.4716, 27 28 17.8, 27°28'17.8"N and similar. */
  const deg = s => { const t = String(s ?? '').trim().replace(/^"|"$/g, '').replace(/""/g, '"').trim(), m = /^([-+]?\d+(?:\.\d+)?)(?:\s*[°d:\s]\s*(\d+(?:\.\d+)?)(?:\s*['′’m:\s]\s*(\d+(?:\.\d+)?)\s*["″”s]?|\s*['′’m]?)|\s*°)?\s*([NE])?$/i.exec(t); return m && !(m[2] >= 60) && !(m[3] >= 60) ? Number(m[1]) + ((m[2] || 0) / 60 + (m[3] || 0) / 3600) * (m[1][0] === '-' ? -1 : 1) : NaN; };
  function convertCsv(u8, opt = {}) {
    const text = decodeText(u8), eol = text.includes('\r\n') ? '\r\n' : '\n', rows = text.split(/\r\n|\n|\r/), body = rows.filter(r => r.trim());
    if (!body.length) throw fail('This file is empty.');
    const sep = [',', ';', '\t'].map(s => [s, body.slice(0, 20).filter(r => split(r, s).length > 1).length]).sort((a, b) => b[1] - a[1])[0], S = sep[1] ? sep[0] : ' ';
    const cells = body.map(r => split(r, S)), isE = x => x > 100000 && x < 450000, isN = x => x > 2.9e6 && x < 3.2e6, wide = Math.max(...cells.map(c => c.length));
    const best = f => { let b = [-1, 0]; for (let c = 0; c < wide; c++) { const k = cells.filter(r => f(val(r[c]))).length; if (k > b[1]) b = [c, k]; } return b[0]; };
    /** the pair of columns that puts most rows in Bhutan */
    const pairFor = s => {
      const some = cells.length > 200 ? cells.filter((_, i) => i % Math.ceil(cells.length / 200) === 0) : cells, v = some.map(r => r.map(s.deg ? deg : val)), W = Math.min(wide, 40); let b = [-1, -1, 0];
      for (let i = 0; i < W; i++) for (let j = 0; j < W; j++) if (i !== j) { const k = v.filter(r => isFinite(r[i]) && isFinite(r[j]) && convert(r[i], r[j], s)).length; if (k > b[2]) b = [i, j, k]; }
      return b[2] * 2 >= Math.max(1, some.length - 1) ? b : null;
    };
    const mine = opt.src || opt.unnamed; let s = mine || DR03, ce = -1, cn = -1; const warn = [];
    if (s.sig === DR03.sig) {
      ce = best(isE); cn = best(isN);
      if ((ce < 0 || cn < 0) && !mine) for (const k of [4326, 32645]) {
        const t = source(k, opt.via), b = pairFor(t);
        if (b) { [ce, cn] = b; s = t; if (!opt.confirm) warn.push(`This file does not state a coordinate system. The numbers look like ${t.name}, so it was treated as that. Check the location shown.`); break; }
      }
    } else if (s.inv) { const b = pairFor(s); if (b) [ce, cn] = b; }
    else { const h = cells[0].map(c => c.trim().replace(/"/g, '')); ce = h.findIndex(c => /^(e|x|east|easting|lon|long|longitude)\b/i.test(c)); cn = h.findIndex(c => /^(n|y|north|northing|lat|latitude)\b/i.test(c)); if (ce < 0 || cn < 0) throw fail('For this system, the first row must name the columns, such as Easting and Northing. Nothing was converted.'); }
    if (!mine && opt.confirm) {                              // a CSV has no place to name its system, so the viewer is always asked
      let c = ce >= 0 && cn >= 0 ? [ce, cn] : null;
      for (const k of [32646, 5305, 5292, 5300, 3857]) c ??= pairFor(source(k));
      // numbers already in DrukRef23 can pass for a dzongkhag grid with its columns swapped: believe the column names, or say so
      const named = i => (/^"?\s*(?:(e|x|east\w*|lon\w*)|(?:n|y|north\w*|lat\w*))\b/i.exec(cells[0][i] || '') || []), swapped = c && !named(c[0])[1] && named(c[0])[0] && named(c[1])[1], new23 = (a, b) => a > 380000 && a < 640000 && b > 100000 && b < 320000;
      if (swapped) c = null;
      const read = s.deg ? deg : val, pts = c ? cells.map(r => [read(r[c[0]]), read(r[c[1]])]).filter(p => p.every(isFinite)) : [];
      const m = middle(pts), heads = c && [cells[0][c[0]], cells[0][c[1]]].every(h => !isFinite(read(h))) ? cells[0].join(' ') : '', sure = !c || named(c[0])[1] && named(c[1])[0];
      if (m) { s = settle('A CSV or text file does not name its projection.', pts, opt, warn, heads, !sure && (new23(m[0], m[1]) || new23(m[1], m[0])) ? ' These numbers also look like DrukRef23. If this file has been converted before, do not convert it again.' : ''); [ce, cn] = c; }
    }
    if (mine) warn.push(`A CSV or text file does not name its projection. It was treated as ${s.name}, as you chose. Check the location shown.`);
    if (ce < 0 || cn < 0) {
      const nums = cells.map(r => r.map(val).filter(x => x > 50000)).find(r => r.length > 1);
      if (s.sig !== DR03.sig) throw fail(`No coordinates in or near Bhutan were found for "${s.name}". Check that this is the right system. Nothing was converted.`);
      throw fail(`No DrukRef03 eastings and northings were found. ${nums ? whyOutside(nums[0], nums[1]) : 'Each row needs an easting and a northing.'} Nothing was converted.`);
    }
    return using(s, opt, s => csv(u8, rows, eol, S, ce, cn, s, warn));
  }
  function csv(u8, rows, eol, S, ce, cn, src, warn) {
    const read = src.deg ? deg : val;
    const out = [], dots = []; let count = 0, first = null, head = null, k = 0, skipped = [];
    rows.forEach((row, line) => {
      if (!row.trim()) { out.push(row); return; }
      const c = split(row, S), e = read(c[ce]), nn = read(c[cn]);
      if (!isFinite(e) || !isFinite(nn)) {
        const figures = c.filter(x => isFinite(val(x))).length; if (!count && !skipped.length && figures <= (k++ ? 0 : 1)) head = c; else skipped.push(line + 1);      // titles and column names come before the first point
        out.push(row); return;
      }
      const q = must(e, nn, `Row ${line + 1}`), d = src.deg ? 3 : Math.max(3, ...[c[ce], c[cn]].map(s => (String(s).split('.')[1] || '').replace(/\D/g, '').length));
      if (!first) first = [`Row ${line + 1}`, [e, nn], q];
      c[ce] = q[0].toFixed(Math.min(d, 6)); c[cn] = q[1].toFixed(Math.min(d, 6)); dots.push(q); count++;
      out.push(S === ' ' ? c.lead + c.map((x, i) => x + (c.gap[i] || '')).join('') : c.join(S));
    });
    if (!count) throw fail("No rows with coordinates were found. Nothing was converted.");
    if (skipped.length) throw fail(`Row ${skipped[0]} has no readable easting and northing${skipped.length > 1 ? ` (and ${skipped.length - 1} more rows)` : ''}. Fix or remove it, then try again. Nothing was converted.`);
    const nm = i => head && head[i] ? `"${head[i].trim().replace(/"/g, '')}"` : `column ${i + 1}`;
    const notes = [`Easting was read from ${nm(ce)} and northing from ${nm(cn)}. All other columns are unchanged.`];
    if (src.deg) {                                           // a column called Latitude must not hold a northing
      notes[0] = `Longitude was read from ${nm(ce)} and latitude from ${nm(cn)}. They now hold the easting and the northing. All other columns are unchanged.`;
      if (head) { const c = [...head]; c[ce] = 'Easting'; c[cn] = 'Northing'; const i = rows.findIndex(r => r.trim()); out[i] = S === ' ' ? head.lead + c.map((x, i) => x + (head.gap[i] || '')).join('') : c.join(S); }
    }
    // a second pair of coordinates in the same rows, such as the end point of a line, stays in the old system: say so
    const table = rows.filter(r => r.trim()).map(r => split(r, S)).filter(c => isFinite(read(c[ce])) && isFinite(read(c[cn]))), range = src.deg ? .5 : 30000, more = [];
    for (let i = 0; i < Math.max(...table.map(c => c.length)); i++) if (i !== ce && i !== cn && table.filter(c => { const v = read(c[i]); return isFinite(v) && (!src.deg || /[.°\s:]/.test(String(c[i]).trim())) && (Math.abs(v - first[1][0]) < range || Math.abs(v - first[1][1]) < range); }).length * 2 > table.length) more.push(nm(i));
    if (more.length) warn.push(`${more.join(', ')} also ${more.length === 1 ? 'looks' : 'look'} like coordinates but ${more.length === 1 ? 'was' : 'were'} NOT converted. Only one pair in each row is converted. If you need the others, put them in a file of their own.`);
    warn.push(...about(src, first[1]).warn);
    return { from: src, data: new TextEncoder().encode((u8[0] === 0xEF ? '\uFEFF' : '') + out.join(eol).replace(/^\uFEFF/, '')), notes, warn, draw: [], dots, first, areas: [], counts: [['Points', count]] };
  }

  // ---- ZIP ---------------------------------------------------------------
  const CRC = Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xEDB88320 ^ (i >>> 1) : i >>> 1; return i >>> 0; });
  const crc = u => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const pipe = async (u, s) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(s)).arrayBuffer());
  async function unzip(u) {
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength); let e = u.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw fail('This ZIP file is damaged.');
    const out = []; let p = v.getUint32(e + 16, true), total = 0;
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
      if (v.getUint32(p, true) !== 0x02014b50) throw fail('This ZIP file is damaged.');
      const flag = v.getUint16(p + 8, true), how = v.getUint16(p + 10, true), want = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      const name = new TextDecoder(flag & 2048 ? 'utf-8' : 'windows-1252').decode(u.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/');  // some Windows tools write backslashes
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
      if (name.endsWith('/') || name.startsWith('__MACOSX')) continue;
      if (flag & 1) throw fail('This ZIP file has a password. Unzip it first.');
      if ((total += full) > 1.5e9) throw fail('This ZIP file is too large to open here.');
      if (how !== 0 && how !== 8) throw fail('This ZIP file uses a compression method that cannot be opened here. Unzip it first.');
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u.subarray(s, s + size), d = how ? await pipe(raw, new DecompressionStream('deflate-raw')) : raw.slice();
      if (crc(d) !== want) throw fail(`"${name}" in the ZIP file is damaged.`);
      out.push([name, d]);
    }
    return out;
  }
  async function zip(files) {
    const parts = [], dir = [], d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(); let off = 0, dl = 0;
    for (const [name, u] of files) {
      const nb = new TextEncoder().encode(name), z = await pipe(u, new CompressionStream('deflate-raw')), c = crc(u);
      const h = (central) => { const b = new Uint8Array((central ? 46 : 30) + nb.length), v = new DataView(b.buffer), o = central ? 2 : 0; v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true); if (central) v.setUint16(4, 20, true); v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 2048, true); v.setUint16(8 + o, 8, true); v.setUint16(10 + o, time, true); v.setUint16(12 + o, day, true); v.setUint32(14 + o, c, true); v.setUint32(18 + o, z.length, true); v.setUint32(22 + o, u.length, true); v.setUint16(26 + o, nb.length, true); if (central) v.setUint32(42, off, true); b.set(nb, central ? 46 : 30); return b; };
      const l = h(false), k = h(true); parts.push(l, z); dir.push(k); off += l.length + z.length; dl += k.length;
    }
    const b = new Uint8Array(22), v = new DataView(b.buffer); v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, dl, true); v.setUint32(16, off, true);
    return new Uint8Array(await new Blob([...parts, ...dir, b]).arrayBuffer());
  }

  return { loadGrid, gsb, convert, where, areaScale, ringArea, metres, changes, OVER, over, sized, holds, holdWarn, inFile, whyOutside, outside, LIST, source, fits, detect, placeAt, loadPlaces, settle, using, must, describe, pick, about, deg, DR03, convertXml, convertShapefile, convertCsv, unzip, zip, PRJ };
})();
