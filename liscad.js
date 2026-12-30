/* Converted LISCAD jobs in other formats: a converted .see as LISCAD XML, and a converted .see or .xml as KML.
   Both start from the converted file itself, so every format holds the same positions.
   The places of the fields in a .see were found by comparing jobs with the XML that LISCAD exported from them; tests/liscad.mjs repeats that.
     Pnt  +32 height  +68, +70 symbols  +72, +74 their sizes  +76 bit 2 used for contours  +78 group  +80 bits 0 and 1 no height  +82 code  +91 name  +108 colour
     Str  +44 bit 0 a terrain setting that is not known, bit 2 break line, from bit 4 the group  +46 style  +58 code  +67 colour
     Ply  +44 bits 3 to 5 rounding of the area, from bit 6 the group  +52 line spacing  +55 bit 3 angles  +56, +58 symbol size  +60 hatch length  +64 code  +73, +74 colours
     Txt  +16 height  +40 size  +44 width  +46 line space  +48 direction  +50 letters that follow  +52 group + 1  +54 colour  +55 position (1 to 9) and, in bits 5 and 6, size on the ground
     Des  32 bytes: number, text, and at +31 what it belongs to (2 point, 4 line, 6 parcel)
     Grp  256 bytes each, the name first. sty, sym: the line styles and symbols, one after another */
globalThis.D23Liscad = (() => {
  const fail = m => Object.assign(new Error(m), { plain: true }), view = b => new DataView(b.buffer, b.byteOffset, b.byteLength), cp = new TextDecoder('windows-1252');
  const str = (b, p, n) => { let e = p; while (e < p + n && b[e]) e++; return cp.decode(b.subarray(p, e)); };
  const esc = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"\r\n\t]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\n': '&#10;', '\t': '&#9;', '\r': '' })[c]);
  const raw = s => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, h, n) => d || h ? String.fromCodePoint(d ? +d : parseInt(h, 16)) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[n.toLowerCase()] ?? m);
  const NONE = -9999, AT = ['upperLeft', 'upperCentre', 'upperRight', 'middleLeft', 'middleCentre', 'middleRight', 'lowerLeft', 'lowerCentre', 'lowerRight'];

  /** Pieces of text, encoded in blocks, because the XML of a town is too long for one string. */
  function paper() { const parts = []; let now = []; const flush = () => { if (now.length) parts.push(new TextEncoder().encode(now.join(''))); now = []; }; return { put(s) { now.push(s); if (now.length > 20000) flush(); }, done(type) { flush(); return new Blob(parts, { type }); } }; }

  /** Everything in use in a converted .see, as plain objects. */
  function readSee(u8) {
    const s = D23See.open(u8), get = n => s.get(n)?.data || new Uint8Array(0), pairs = n => D23See.pairs(get(n)), b = get('Pnt'), P = view(b), X = view(get('Xps')), sb = get('Str'), S = view(sb), yb = get('Ply'), Y = view(yb), Q = view(get('Xpy')), db = get('Des'), tb = get('Txt'), T = view(tb), gb = get('Grp');
    const desc = new Map(); for (const [n, o] of pairs('Ids')) desc.set((db[o + 31] & 6) + '|' + n, str(db, o + 4, 27));
    const groups = []; for (let o = 0; o + 256 <= gb.length; o += 256) groups.push(str(gb, o, 64));
    const points = pairs('Ipt').map(([num, o]) => ({ num, e: P.getFloat64(o + 16, true), n: P.getFloat64(o + 24, true), z: (b[o + 80] & 3) === 3 ? NaN : P.getFloat64(o + 32, true), sym: [P.getInt16(o + 68, true), P.getInt16(o + 70, true)], size: [P.getInt16(o + 72, true), P.getInt16(o + 74, true)], contour: !!(b[o + 76] & 4), group: P.getInt16(o + 78, true), code: str(b, o + 82, 9), id: str(b, o + 91, 16), colour: b[o + 108], desc: desc.get('2|' + num) || '' }));
    const first = new Map(); for (const [n, o] of pairs('Ixs')) if (!first.has(n)) first.set(n, o);
    const lines = []; for (const [num, o] of pairs('Ist')) {
      const at = [], pnts = []; for (let p = first.get(num) ?? -1; p >= 0; p = X.getInt32(p + 28, true)) { at.push([X.getFloat64(p, true), X.getFloat64(p + 8, true)]); pnts.push(X.getInt32(p + 20, true)); }
      if (at.length) lines.push({ num, at, pnts, length: S.getFloat64(o, true), odd: !!(sb[o + 44] & 1), brk: !!(sb[o + 44] & 4), group: S.getUint16(o + 44, true) >> 4, style: S.getInt16(o + 46, true), code: str(sb, o + 58, 9), colour: sb[o + 67], desc: desc.get('4|' + num) || '' });
    }
    const mem = new Map(); for (const [n, o] of pairs('Ixa')) { if (!mem.has(n)) mem.set(n, []); mem.get(n).push(Q.getInt32(o + 4, true)); }
    const parcels = pairs('Ipl').map(([num, o]) => ({ num, e: Y.getFloat64(o, true), n: Y.getFloat64(o + 8, true), area: Y.getFloat64(o + 16, true), rnd: yb[o + 44] >> 3 & 7, group: Y.getUint16(o + 44, true) >> 6, spc: yb[o + 52], angles: !!(yb[o + 55] & 8), size: [Y.getInt16(o + 56, true), Y.getInt16(o + 58, true)], hatch: Y.getInt16(o + 60, true), code: str(yb, o + 64, 9), colour: yb[o + 73], fillColour: yb[o + 74], lines: mem.get(num) || [], desc: desc.get('6|' + num) || '' }));
    const texts = []; for (let o = 0; o + 72 <= tb.length;) { const n = T.getUint16(o + 50, true); texts.push({ e: T.getFloat64(o, true), n: T.getFloat64(o + 8, true), z: T.getFloat64(o + 16, true), size: T.getInt32(o + 40, true), wide: T.getInt16(o + 44, true), space: T.getInt16(o + 46, true), dir: T.getInt16(o + 48, true), group: Math.max(0, tb[o + 52] - 1), colour: tb[o + 54], place: AT[(tb[o + 55] & 15) - 1] || 'middleLeft', ground: !!(tb[o + 55] & 96), code: str(tb, o + 56, 9), text: str(tb, o + 72, n) }); o += 72 + n; }
    return { groups, points, lines, parcels, texts, styles: tables(get('sty'), true), symbols: tables(get('sym'), false), models: [...s].filter(([n, x]) => /^TIN\/.*\/Faces$/.test(n) && x.data.length).length };
  }
  /** The line styles or symbols as LISCAD writes them in XML. Null when they do not fit the known layout. */
  function tables(b, style) {
    const v = view(b), out = [], hex = w => w.map(x => (x & 65535).toString(16).toUpperCase().padStart(4, '0')).join(''); let p = 0;
    const word = () => { const x = v.getUint16(p, true); p += 2; return x; }, words = n => Array.from({ length: n }, word), name = () => { const n = b[p++], s = cp.decode(b.subarray(p, p + n)); p += n; if (p > b.length) throw 0; return [s, [n, ...[...s].map(c => c.charCodeAt(0))]]; };
    try {
      const count = word();
      for (let i = 0; i < count; i++) {
        if (style) { const [nm, n] = name(), head = words(4), blocks = []; for (let k = 0; k < head[3]; k++) { const h = words(4); blocks.unshift([...h, ...words(2 * h[3])]); } out.push([nm, hex([...n, ...head, ...blocks.flat()])]); }
        else { const c = word(), [nm, n] = name(), w = words(2); out.push([nm, hex([...w, c, ...words(2 * c), ...n])]); }
      }
      return p === b.length ? out : null;
    } catch { return null; }
  }

  /** A converted .see as LISCAD XML: { blob, notes }. */
  function seeToXml(u8) {
    const m = readSee(u8), o = paper(), put = o.put, has = new Set(m.points.map(p => p.num)), by = new Map(m.lines.map(l => [String(l.num), l])), lost = m.lines.find(l => l.pnts.some(p => !has.has(p))), f6 = v => v.toFixed(6), xy = p => `${f6(p.e)} ${f6(p.n)}`, z = p => p.z > NONE ? ` elevation="${f6(p.z)}"` : '', notes = [];
    if (lost) throw fail(`The LISCAD XML could not be made, because line ${lost.num} uses a point that was deleted from the job. Use the .see file.`);
    put('<?xml version="1.0" encoding="utf-8"?>\r\n<SEEDB>\r\n<Groups>\r\n'); m.groups.forEach((g, i) => put(`<Group displayed="true" name="${esc(g)}" num="${i}"/>\r\n`)); put('</Groups>\r\n');
    for (const [t, box, tag] of [[m.symbols, 'Symbols', 'Symbol'], [m.styles, 'LineStyles', 'LineStyle']]) if (t?.length) { put(`<${box}>\r\n`); t.forEach(([n, d], i) => put(`<${tag} num="${i}" name="${esc(n)}" definition="${d}"/>\r\n`)); put(`</${box}>\r\n`); }
    put('<Points>\r\n');
    for (const p of m.points) put(`<Point coords="${xy(p)}"${z(p)} num="${p.num}" id="${esc(p.id)}" code="${esc(p.code)}" desc="${esc(p.desc)}" group="${p.group}" contour="${p.contour}"${m.symbols ? ` symbolNum1="${p.sym[0]}" symbolNum2="${p.sym[1]}"` : ''} symbolSize1="${p.size[0]}" symbolSize2="${p.size[1]}" colour="${p.colour}"/>\r\n`);
    put('</Points>\r\n<Lines>\r\n');
    for (const l of m.lines) {
      put(`<StraightLine num="${l.num}" pnts="${l.pnts.join(' ')}" group="${l.group}" code="${esc(l.code)}" desc="${esc(l.desc)}" breakLine="${l.brk}" length="${f6(l.length)}" colour="${l.colour}"${m.styles ? ` style="${l.style}"` : ''}>`); let d = 0;
      l.at.forEach((q, i) => { if (i) d += Math.hypot(q[0] - l.at[i - 1][0], q[1] - l.at[i - 1][1]); put(`<PT runningDist="${f6(d)}" pos="${i + 1}"/>`); }); put('</StraightLine>\r\n');
    }
    put('</Lines>\r\n');
    if (m.parcels.length) { put('<Polygons>\r\n'); for (const y of m.parcels) put(`<Polygon num="${y.num}" code="${esc(y.code)}" group="${y.group}" desc="${esc(y.desc)}" edgeHatchLength="${y.hatch}" symHeight="${y.size[0]}" symWidth="${y.size[1]}" angles="${y.angles}" lineSpc="${y.spc}" colour="${y.colour}" hatchingColour="${y.fillColour}" areaRnd="${y.rnd}" coords="${xy(y)}" lines="${(ring(y, by, true) || y.lines).join(' ')}" area="${f6(y.area)}"/>\r\n`); put('</Polygons>\r\n'); }
    if (m.texts.length) { put('<Texts>\r\n'); m.texts.forEach((t, i) => put(`<Text num="${i + 1}" coords="${xy(t)}"${z(t)} text="${esc(t.text)}" location="${t.place}" code="${esc(t.code)}" group="${t.group}" modelTextUnits="${t.ground}" heightWidthRatio="${t.wide}" height="${t.size}" colour="${t.colour}" lineSpace="${t.space}" direc="${t.dir}"/>\r\n`)); put('</Texts>\r\n'); }
    put('</SEEDB>\r\n');
    notes.push('In LISCAD, set the projection of the XML to DrukRef23_BNG2023. Some display settings, such as parcel fills and hidden groups, are only in the .see file.');
    if (m.models) notes.push('The XML has no terrain model. Use the .see file for that, or build it again.');
    const odd = m.lines.filter(l => l.odd).length; if (odd) notes.push(`${odd} ${odd === 1 ? 'line has' : 'lines have'} a terrain setting that is only in the .see file. Check boundary and hard break lines before you build a terrain model from the XML.`);
    if (!m.styles || !m.symbols) notes.push('Line styles or symbols could not be read, so the XML leaves them out.');
    return { blob: o.done('application/xml'), notes };
  }

  /** The same objects from a converted XML, as far as a map needs them. */
  function readXml(u8) {
    const t = new TextDecoder().decode(u8), at = s => { const o = {}; for (const m of s.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) o[m[1]] = raw(m[2] ?? m[3]); return o; }, two = s => (s || '').trim().split(/[\s,;]+/).map(Number), num = v => v === undefined || !v.trim() || !isFinite(v) ? NaN : +v;
    const pts = new Map(), points = [], lines = [], parcels = [], texts = [], groups = []; let left = 0;
    const base = a => ({ num: a.num, code: a.code || '', desc: a.desc || '', group: +a.group || 0 });
    for (const m of t.matchAll(/<(Group|Point|Polygon|Text)\s([^>]*)>/g)) {
      const a = at(m[2]), [e, n] = two(a.coords); if (m[1] === 'Group') { groups[+a.num] = a.name || ''; continue; } if (!isFinite(e) || !isFinite(n)) continue;
      const q = { ...base(a), e, n, z: num(a.elevation) };
      if (m[1] === 'Point') { q.id = a.id || a.num; pts.set(a.num, q); points.push(q); } else if (m[1] === 'Text') { if (a.deleted !== 'true') texts.push({ ...q, text: a.text || '' }); } else parcels.push({ ...q, area: num(a.area), desc: q.desc || a.id || '', lines: (a.lines || '').trim().split(/\s+/).filter(Boolean) });
    }
    for (const m of t.matchAll(/<(\w+)(\s[^>]*?\spnts\s*=[^>]*)>/g)) {
      const a = at(m[2]), p = (a.pnts || '').trim().split(/\s+/).map(i => pts.get(i)).filter(Boolean).map(q => [q.e, q.n]), c = pts.get(a.centre); let path = p;
      if (m[1] === 'Circle' || m[1] === 'Arc') path = c && curve(p, [c.e, c.n], m[1] === 'Circle', +a.length); else if (m[1] !== 'StraightLine') left++;
      if (!path) { path = p; left++; }
      if (path.length > 1) lines.push({ ...base(a), at: path, length: num(a.length) });
    }
    return { groups, points, lines, parcels, texts, left };
  }
  /** Short straight steps along a circle or an arc. An arc goes the way round that has the length in the file. */
  function curve(p, c, full, length) {
    if (!p.length) return null; const ang = q => Math.atan2(q[1] - c[1], q[0] - c[0]), r = Math.hypot(p[0][0] - c[0], p[0][1] - c[1]), a = ang(p[0]), T = 2 * Math.PI; if (!(r > 0)) return null;
    let turn = T; if (!full) { if (p.length < 2) return null; const l = ((ang(p.at(-1)) - a) % T + T) % T, off = w => Math.abs(Math.abs(w) * r - length); turn = off(l) <= off(l - T) ? l : l - T; if (off(turn) > Math.max(.05, length * .01)) return null; }
    const n = Math.max(4, Math.ceil(Math.abs(turn) / (Math.PI / 36))), o = Array.from({ length: n + 1 }, (_, i) => [c[0] + r * Math.cos(a + turn * i / n), c[1] + r * Math.sin(a + turn * i / n)]); if (!full) { o[0] = p[0]; o[n] = p.at(-1); } return o;
  }
  /** The outline of a parcel: its lines joined end to end. Null when they do not close. signs: gives the line numbers instead, with a minus for a line that is followed backwards. */
  function ring(y, by, signs) {
    const l = y.lines.map(n => by.get(String(Math.abs(n)))); if (!l.length || l.some(x => !x)) return null; const meet = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .002;
    const walk = back => { const rest = l.slice(1), out = back ? [...l[0].at].reverse() : [...l[0].at], way = new Map([[l[0], back ? -1 : 1]]); while (rest.length) { const end = out.at(-1), i = rest.findIndex(x => meet(x.at[0], end) || meet(x.at.at(-1), end)); if (i < 0) return null; const [x] = rest.splice(i, 1), on = meet(x.at[0], end); way.set(x, on ? 1 : -1); out.push(...(on ? x.at : [...x.at].reverse()).slice(1)); } out.ways = [...way].map(([x, w]) => w * x.num); return out.length > 3 && meet(out[0], out.at(-1)) ? out : null; };
    const o = walk(false) || walk(true); if (!o) return null; if (signs) return o.ways; o[o.length - 1] = o[0]; let s = 0; for (let i = 1; i < o.length; i++) s += (o[i - 1][0] - o[0][0]) * (o[i][1] - o[0][1]) - (o[i][0] - o[0][0]) * (o[i - 1][1] - o[0][1]); return s < 0 ? o.reverse() : o;
  }

  /** A converted .see or .xml as KML: { blob, notes }. KML always holds latitude and longitude. */
  function toKml(u8, name) {
    const m = D23See.isSee(u8) ? readSee(u8) : readXml(u8), o = paper(), put = o.put, by = new Map(m.lines.map(l => [String(l.num), l])), notes = [], pos = (e, n) => { const [lat, lon] = D23.where(e, n); return `${lon.toFixed(9)},${lat.toFixed(9)}`; };
    const path = l => l.map(q => pos(...q)).join(' '), data = rows => `<ExtendedData>${rows.filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => `<Data name="${k}"><value>${esc(v)}</value></Data>`).join('')}</ExtendedData>`, group = x => m.groups[x.group] || '', high = p => p.z > NONE ? p.z.toFixed(3) : '';
    const folder = (title, list, f) => { if (!list.length) return; put(`<Folder><name>${title}</name>\n`); for (const x of list) put(f(x)); put('</Folder>\n'); }; let open = 0;
    put(`<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(name)}</name>\n<Style id="parcel"><LineStyle><color>ff00a5ff</color><width>2.5</width></LineStyle><PolyStyle><color>3300a5ff</color></PolyStyle><IconStyle><scale>0</scale></IconStyle><LabelStyle><scale>0.9</scale></LabelStyle></Style>\n<Style id="line"><LineStyle><color>ff00ffff</color><width>1.8</width></LineStyle></Style>\n<Style id="point"><IconStyle><scale>0.4</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle><LabelStyle><scale>0.6</scale></LabelStyle></Style>\n<Style id="text"><IconStyle><scale>0</scale></IconStyle><LabelStyle><scale>0.8</scale></LabelStyle></Style>\n`);
    folder('Parcels', m.parcels, y => { const r = ring(y, by), label = `<Point><coordinates>${pos(y.e, y.n)}</coordinates></Point>`; if (!r) open++; return `<Placemark><name>${esc(y.desc || y.code || 'Parcel ' + y.num)}</name><styleUrl>#parcel</styleUrl>${data([['Parcel number', y.num], ['Code', y.code], ['Group', group(y)], ['Area', isFinite(y.area) ? y.area.toFixed(3) : '']])}${r ? `<MultiGeometry>${label}<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${path(r)}</coordinates></LinearRing></outerBoundaryIs></Polygon></MultiGeometry>` : label}</Placemark>\n`; });
    folder('Lines', m.lines, l => `<Placemark><name>${esc(l.desc || l.code || 'Line ' + l.num)}</name><styleUrl>#line</styleUrl>${data([['Line number', l.num], ['Code', l.code], ['Group', group(l)], ['Length', isFinite(l.length) ? l.length.toFixed(3) : '']])}<LineString><tessellate>1</tessellate><coordinates>${path(l.at)}</coordinates></LineString></Placemark>\n`);
    folder('Points', m.points, p => `<Placemark><name>${esc(p.id || p.num)}</name><styleUrl>#point</styleUrl>${data([['Code', p.code], ['Description', p.desc], ['Group', group(p)], ['Easting', p.e.toFixed(3)], ['Northing', p.n.toFixed(3)], ['Height', high(p)]])}<Point><coordinates>${pos(p.e, p.n)}</coordinates></Point></Placemark>\n`);
    folder('Texts', m.texts, x => `<Placemark><name>${esc(x.text)}</name><styleUrl>#text</styleUrl><Point><coordinates>${pos(x.e, x.n)}</coordinates></Point></Placemark>\n`);
    put('</Document></kml>\n');
    notes.push('KML is for Google Earth and similar maps. It holds latitude and longitude, not eastings and northings. Everything is drawn on the ground, and heights are in the details of each point.');
    if (open) notes.push(`${open} ${open === 1 ? 'parcel does' : 'parcels do'} not have a closed outline, so the KML shows only the label.`);
    if (m.left) notes.push(`${m.left} curved ${m.left === 1 ? 'line is' : 'lines are'} drawn with straight lines between the points in the KML.`);
    return { blob: o.done('application/vnd.google-earth.kml+xml'), notes };
  }
  return { readSee, readXml, seeToXml, toKml };
})();
