/* DXF drawings. The file is edited in place: only coordinates, and the angles and sizes that depend on them, are rewritten.
   Layers, colours, styles, block symbols, text and everything else stay byte for byte as they were.
   Same rule as the other files: if anything cannot be converted, the whole file fails. */
globalThis.D23Dxf = (() => {
  const fail = m => { const x = new Error(m); x.plain = true; return x; };
  const RAD = Math.PI / 180, utf = new TextDecoder('utf-8'), low = u => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return s; };
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const FAR = 1000, atOrigin = (x, y) => Math.abs(x) < FAR && Math.abs(y) < FAR;   // no real system has both numbers this small inside Bhutan

  /** Calls f(record) for each group-0 record. A record holds its group codes and where each value lies in the file. */
  function records(u, f) {
    const n = u.length; let p = u[0] === 0xEF && u[1] === 0xBB ? 3 : 0, rec = null, a = 0, b = 0, line = 0;
    const next = () => { a = p; while (p < n && u[p] !== 10 && u[p] !== 13) p++; b = p; if (u[p] === 13) p++; if (u[p] === 10) p++; line++; };
    const damaged = () => fail(`This DXF file is damaged near line ${line}. Open it in your CAD software, save it as DXF again and retry. Nothing was converted.`);
    while (p < n) {
      const from = p; next(); let i = a, e = b; while (i < e && u[i] <= 32) i++; while (e > i && u[e - 1] <= 32) e--;
      if (i === e) { while (p < n && u[p] <= 32) p++; if (p >= n) break; throw damaged(); }
      let code = 0, neg = false; if (u[i] === 45) { neg = true; i++; } for (; i < e; i++) { const d = u[i] - 48; if (d < 0 || d > 9) throw damaged(); code = code * 10 + d; } if (neg) code = -code;
      if (p >= n) throw damaged();
      next();
      if (code === 0) { if (rec) { rec.to = from; f(rec); } let s = a, t = b; while (s < t && u[s] <= 32) s++; while (t > s && u[t - 1] <= 32) t--; rec = { type: low(u.subarray(s, t)).toUpperCase(), from, to: n, c: [], s: [], e: [] }; }
      else if (rec) { rec.c.push(code); rec.s.push(a); rec.e.push(b); }
      else if (code !== 999) throw damaged();
    }
    if (rec) f(rec);
    if (rec?.type !== 'EOF') throw fail('This DXF file is cut short (no end marker). Save it again from your CAD software. Nothing was converted.');
  }

  /** Follows sections and blocks. f(record, section, block name or null). */
  function walk(u, f) {
    let sec = '', block = null;
    const val = (r, code) => { const i = r.c.indexOf(code); return i < 0 ? '' : utf.decode(u.subarray(r.s[i], r.e[i])).trim(); };
    records(u, r => {
      if (r.type === 'SECTION') { sec = val(r, 2).toUpperCase(); f(r, sec, null, val); return; }
      if (r.type === 'ENDSEC') { f(r, sec, null, val); sec = ''; return; }
      if (sec === 'BLOCKS' && r.type === 'BLOCK') { block = val(r, 2).toUpperCase(); f(r, sec, block, val); return; }
      f(r, sec, block, val); if (r.type === 'ENDBLK') block = null;
    });
  }

  /** Names every coordinate, direction, angle and size in one drawing object, and passes each to h. */
  function visit(r, h, num, st) {
    const c = r.c; let end = c.findIndex(x => x >= 1000 || x === 101); if (end < 0) end = c.length;
    const find = (code, from = 0) => { for (let i = from; i < end; i++) if (c[i] === code) return i; return -1; }, get = (code, d) => { const i = find(code); return i < 0 ? d : num(r, i); };
    const flat = Math.abs(get(210, 0)) < 1e-6 && Math.abs(get(220, 0)) < 1e-6, m = flat && get(230, 1) < 0;      // m: drawn from below, so x is mirrored
    const own = () => { if (!flat) h.odd(`${r.type} tilted in 3D`); return flat; };
    const pt = (code, mir, soft, i = find(code)) => { if (i < 0) return; const j = c[i + 1] === code + 10 ? i + 1 : find(code + 10, i); if (j < 0) return; if (soft && atOrigin(num(r, i), num(r, j))) return; h.point(i, j, mir); return true; };
    const all = (code, mir) => { for (let i = 0; i < end; i++) if (c[i] === code) pt(code, mir, false, i); };
    const vec = code => { for (let i = 0; i < end; i++) if (c[i] === code && c[i + 1] === code + 10) h.vector(i, i + 1); };
    const turn = (code, sign, skipZero) => { const i = find(code); if (i >= 0 && !(skipZero && num(r, i) % 360 === 0)) h.turn(i, sign); }, size = code => { const i = find(code); if (i >= 0) h.size(i); }, rough = code => { const i = find(code); if (i >= 0) h.rough(i); };
    const s = m ? -1 : 1;
    switch (r.type) {
      case 'POINT': pt(10); h.dot(); break;
      case 'LINE': pt(10); pt(11); h.line(); break;
      case '3DFACE': for (const k of [10, 11, 12, 13]) pt(k); h.line(); break;
      case 'SOLID': case 'TRACE': if (own()) { for (const k of [10, 11, 13, 12]) pt(k, m); h.line(); } break;
      case 'XLINE': case 'RAY': pt(10); vec(11); h.dot(); break;
      case 'CIRCLE': if (own()) { pt(10, m); size(40); h.dot(); } break;
      case 'ARC': if (own()) { pt(10, m); size(40); turn(50, s); turn(51, s); h.dot(); } break;
      case 'ELLIPSE': pt(10); vec(11); h.dot(); break;
      case 'TEXT': case 'ATTRIB': case 'ATTDEF': {
        if (!own()) break;
        const placed = get(72, 0) || get(r.type === 'TEXT' ? 73 : 74, 0), done = placed && pt(11, m, true); pt(10, m, done); if (!placed) pt(11, m, true);
        turn(50, s, true); rough(40); h.text(r); embedded(); h.dot(); break;
      }
      case 'MTEXT': {
        pt(10); for (let i = 0; i < end; i++) if (c[i] === 11 && c[i + 1] === 21 && Math.abs(num(r, i + 1)) > 1e-9) h.vector(i, i + 1, true);
        turn(50, 1, true); rough(40); rough(41); h.text(r); embedded(); h.dot(); break;
      }
      case 'SHAPE': if (own()) { pt(10, m); turn(50, s, true); h.dot(); } break;
      case 'LWPOLYLINE': if (own()) { all(10, m); const b = []; for (let i = 0, k = -1; i < end; i++) if (c[i] === 10) b[++k] = 0; else if (c[i] === 42 && k >= 0) b[k] = s * num(r, i); h.area?.(get(70, 0) & 1, b, r); h.line(get(70, 0) & 1); } break;
      case 'POLYLINE': { const f = get(70, 0), solid = f & (8 | 16 | 64); st.poly = { m: !solid && m, closed: f & 1, mesh: f & (16 | 64), b: [], r }; if (!solid) own(); break; }
      case 'VERTEX': { const f = get(70, 0); if (!(f & 128 && !(f & 64))) { pt(10, st.poly?.m); if (st.poly?.mesh) h.dot(); else if (st.poly) { st.poly.b.push((st.poly.m ? -1 : 1) * get(42, 0)); if (f & 16) st.poly.frame = true; } } break; }
      case 'SEQEND': if (st.poly) { if (!st.poly.mesh && !st.poly.frame) h.area?.(st.poly.closed, st.poly.b, st.poly.r); h.line(st.poly.closed); } st.poly = null; break;
      case 'SPLINE': all(10); all(11); vec(12); vec(13); h.line(); break;
      case 'LEADER': all(10); h.line(); break;
      case 'MLINE': pt(10); all(11); vec(12); vec(13); h.line(); break;
      case 'IMAGE': case 'WIPEOUT': pt(10); vec(11); vec(12); h.dot(); break;
      case 'PDFUNDERLAY': case 'DWFUNDERLAY': case 'DGNUNDERLAY': if (own()) { pt(10, m); turn(50, s); rough(41); rough(42); rough(43); h.dot(); } break;
      case 'TOLERANCE': pt(10); vec(11); h.dot(); break;
      case 'DIMENSION': if (own()) { for (const k of [13, 14, 10, 15]) pt(k, false, true); pt(11, m, true); pt(16, m, true); turn(50, s); h.dimension(r); h.dot(); } break;
      case 'HATCH': if (own()) hatch(); break;
      case 'MULTILEADER': case 'MLEADER': multileader(); break;
      case 'INSERT': if (own()) { h.insert(r, find, get, m); h.dot(); } break;
      case 'ACAD_TABLE': { pt(10); const i = find(11); if (i >= 0 && c[i + 1] === 21) h.vector(i, i + 1, true); h.text(r); h.picture(); h.dot(); break; }      // its cells are drawn by a block that is placed at code 10
      case 'VIEWPORT': case 'ENDSEC': case 'ENDBLK': case 'BLOCK': break;
      default: h.odd(r.type);
    }
    function embedded() { if (c[end] !== 101) return; const i = c.indexOf(11, end), x = c.findIndex(k => k >= 1000); if (i > 0 && (x < 0 || i < x) && c[i + 1] === 21 && !atOrigin(num(r, i), num(r, i + 1))) h.point(i, i + 1, false); }
    /** An arrow note. Its geometry is in CONTEXT_DATA{ LEADER{ LEADER_LINE{ } } }, where the same code means something else at each level. */
    function multileader() {
      let at = '', points = 0; const later = [], cells = [], level = { 300: ['', 'note'], 302: ['note', 'leader'], 304: ['leader', 'line'], 305: ['line', 'leader'], 303: ['leader', 'note'], 301: ['note', 'end'] };
      const place = (i, code = c[i]) => { if (pt(code, false, true, i)) points++; }, pair = i => { if (c[i + 1] === c[i] + 10) later.push(() => h.vector(i, i + 1, true)); };
      for (let i = 0; i < end && at !== 'end'; i++) {
        const k = c[i], go = level[k]; if (go && go[0] === at) { if (at === 'line') h.line(); at = go[1]; continue; }
        if (at === 'note') {
          if (k === 10 || k === 12 || k === 15 || k === 110) { place(i); k === 10 ? h.dot() : h.skip(); }
          else if (k === 11 || k === 14) { if (Math.abs(num(r, i)) > 1e-6 || Math.abs(num(r, i + 1)) > 1e-6 || num(r, i + 2) < 0) return h.odd('MULTILEADER tilted in 3D'); }
          else if (k === 13 || k === 111 || k === 112) pair(i); else if (k === 42 || k === 46) later.push(() => h.rad(i));
          else if (k === 41 || k === 43 || k === 44 || k === 140 || k === 145 || k === 16 || k === 26 || k === 36) later.push(() => h.rough(i)); else if (k === 47) cells.push(i);
        } else if (at === 'leader') { if (k === 10 || k === 12 || k === 13) { place(i); h.skip(); } else if (k === 11) pair(i); else if (k === 40) later.push(() => h.rough(i)); }
        else if (at === 'line' && (k === 10 || k === 11 || k === 12)) { place(i); if (k !== 10) h.skip(); }
      }
      if (at !== 'end') throw fail('A multileader in this drawing could not be read. Nothing was converted.');
      if (cells.length === 16) { if (!atOrigin(num(r, cells[3]), num(r, cells[7]))) { h.point(cells[3], cells[7], false); h.skip(); points++; } for (const k of [0, 1, 2]) later.push(() => h.vector(cells[k], cells[k + 4], true)); }
      if (points) later.forEach(f => f()); h.text(r); h.picture();
    }
    function hatch() {
      let i = find(91); if (i < 0) return; let paths = num(r, i++);
      const p = k => { while (i < end && c[i] !== k) i++; if (i >= end) throw fail('A hatch in this drawing could not be read. Nothing was converted.'); return num(r, i++); };
      const xy = (k, f) => { p(k); f(i - 1, i); i++; }, point = (a, b) => h.point(a, b, m);
      while (paths-- > 0) {
        if (p(92) & 2) { p(72); p(73); let n = p(93); while (n-- > 0) xy(10, point); h.line(1); }
        else {
          let n = p(93);
          while (n-- > 0) {
            const t = p(72);
            if (t === 1) { xy(10, point); xy(11, point); }
            else if (t === 2) { xy(10, point); p(40); h.size(i - 1); p(50); const a = i - 1; p(51); const b = i - 1, dir = p(73) ? s : -s; h.turn(a, dir, true); h.turn(b, dir, true); }
            else if (t === 3) { xy(10, point); xy(11, (a, b) => h.vector(a, b, false, m)); p(40); p(50); p(51); p(73); }
            else if (t === 4) { p(94); p(73); p(74); p(95); let k = p(96); while (k-- > 0) xy(10, point); if (c[i] === 42) i++; if (c.indexOf(97, i) === i) { let f = p(97); while (f-- > 0) xy(11, point); for (const k of [12, 13]) if (c[i] === k) xy(k, (a, b) => h.vector(a, b, false, m)); } }
            else throw fail('A hatch in this drawing has an unknown edge type. Nothing was converted.');
          }
          h.line();
        }
      }
      const q = find(98, i); if (q < 0) return; let n = num(r, q); i = q + 1; while (n-- > 0 && i < end) xy(10, (a, b) => { if (!atOrigin(num(r, a), num(r, b))) h.point(a, b, m); }); h.skip();
    }
  }

  // ---- regions ---------------------------------------------------------------
  // A REGION is a flat area kept as a solid model (ACIS): binary in the ACDSDATA section since AutoCAD 2013, scrambled text in the object before that.
  // Its outlines are read from the model and written as closed polylines, which are then converted like any other.
  const no = () => fail('This drawing has a REGION with a shape that cannot be read here. In your CAD software, explode it, join the lines with PEDIT, save and try again. Nothing was converted.');

  /** Records of the model as { t: type, v: values }. A reference is { ref: n }, a true/false or forward/reversed is a boolean (true = reversed). */
  function sab(b) {
    const d = new DataView(b.buffer, b.byteOffset, b.length), big = low(b.subarray(0, 15)).endsWith('8'), out = []; let p = 15 + (big ? 32 : 16), rec = null, name = '';
    if (!/^(ASM|ACIS) BinaryFile[48]$/.test(low(b.subarray(0, 15)))) throw no();
    const int = () => { const v = big ? Number(d.getBigInt64(p, true)) : d.getInt32(p, true); p += big ? 8 : 4; return v; }, dbl = () => { const v = d.getFloat64(p, true); p += 8; return v; }, str = n => { const s = low(b.subarray(p, p + n)); p += n; return s; };
    const put = v => { if (rec) rec.v.push(v); };
    while (p < b.length) {
      const tag = b[p++];
      if (tag === 13 || tag === 14) { const s = str(b[p++]); if (!rec || name) { name = name ? name + '-' + s : s; if (tag === 13) { if (/^(End|Begin)-of/.test(name)) break; rec = { t: name, v: [] }; out.push(rec); name = ''; } } else put(s); }
      else if (tag === 17) { rec = null; name = ''; }
      else if (tag === 2) p++; else if (tag === 3) p += 2; else if (tag === 4 || tag === 21) put(int()); else if (tag === 5) { put(d.getFloat32(p, true)); p += 4; } else if (tag === 6) put(dbl());
      else if (tag === 7) { const n = b[p++]; put(str(n)); } else if (tag === 8) { const n = d.getUint16(p, true); p += 2; put(str(n)); } else if (tag === 9 || tag === 18) { const n = d.getUint32(p, true); p += 4; put(str(n)); }
      else if (tag === 10) put(true); else if (tag === 11) put(false); else if (tag === 12) put({ ref: int() }); else if (tag === 15 || tag === 16) put(tag === 15 ? '{' : '}');
      else if (tag === 19 || tag === 20) { put(dbl()); put(dbl()); put(dbl()); } else if (tag === 22) { put(dbl()); put(dbl()); } else if (tag === 23) p += 8; else throw no();
    }
    return out;
  }
  function sat(text) {
    const body = text.split('\n').slice(3).join(' '), out = [];
    for (const part of body.split('#')) {
      const w = part.trim().split(/\s+/); if (!w[0]) continue; if (/^-\d+$/.test(w[0])) w.shift(); if (/^(End|Begin)-of/.test(w[0])) break;
      out.push({ t: w[0], v: w.slice(1).map(x => x[0] === '$' ? { ref: Number(x.slice(1)) } : x === 'forward' ? false : x === 'reversed' ? true : isFinite(x) ? Number(x) : x) });
    }
    return out;
  }
  /** Closed outlines of a flat model: { z, loops: [[x, y, bulge], ...] }. */
  function outlines(m) {
    for (const { v } of m) if (v[0]?.ref !== undefined && typeof v[1] === 'number' && v[2]?.ref !== undefined) v.splice(1, 1);      // newer models number each record
    const refs = e => e.v.filter(v => v?.ref >= 0).map(v => m[v.ref]).filter(Boolean), to = (e, t) => refs(e).filter(x => t.test(x.t)), nums = e => e.v.filter(v => typeof v === 'number');
    const tf = m.filter(e => e.t === 'transform'); if (tf.length > 1) throw no();
    let T = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]; if (tf[0]) { const n = nums(tf[0]), i = n.length - 13; if (i < 0) throw no(); T = n.slice(i); }
    const turn = ([x, y, z]) => [x * T[0] + y * T[3] + z * T[6], x * T[1] + y * T[4] + z * T[7], x * T[2] + y * T[5] + z * T[8]], place = p => turn(p).map((v, i) => v * T[12] + T[9 + i]);
    const at = v => { const q = to(v, /^point$/)[0]; if (!q) throw no(); return place(nums(q).slice(-3)); };
    const loops = []; let z = null; const flat = p => { z ??= p[2]; if (Math.abs(p[2] - z) > 1e-4) throw fail('This drawing has a REGION tilted in 3D, which cannot be converted here. In your CAD software, explode it, save and try again. Nothing was converted.'); return p; };
    for (const loop of m.filter(e => e.t === 'loop')) {
      const first = to(loop, /^coedge$/)[0], pts = []; let c = first, n = 0; if (!first) throw no();
      do {
        const k = c.v.findIndex(v => v?.ref >= 0 && m[v.ref]?.t === 'edge'), before = c.v.slice(0, k).map((v, i) => [v, i]).filter(([v]) => v && typeof v === 'object'); if (k < 0 || before.length < 3 || typeof c.v[k + 1] !== 'boolean') throw no();
        const e = m[c.v[k].ref], back = c.v[k + 1], ends = to(e, /^vertex$/), g = e.v.findIndex(v => v?.ref >= 0 && /-curve$/.test(m[v.ref]?.t)); if (ends.length !== 2 || g < 0) throw no();
        const curve = m[e.v[g].ref], flip = e.v[g + 1] === true, a = flat(at(ends[back ? 1 : 0])), b = flat(at(ends[back ? 0 : 1]));
        if (curve.t === 'straight-curve') pts.push([a[0], a[1], 0]);
        else if (curve.t === 'ellipse-curve') {
          const q = curve.v.filter(v => typeof v === 'number').slice(0, 10), o = flat(place(q.slice(0, 3))), up = turn(q.slice(3, 6)); if (q.length < 10 || Math.abs(Math.abs(q[9]) - 1) > 1e-9 || Math.abs(Math.abs(up[2]) - 1) > 1e-6) throw no();
          const dir = (up[2] > 0 ? 1 : -1) * (flip ? -1 : 1) * (back ? -1 : 1), whole = Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9;
          if (whole) pts.push([a[0], a[1], dir], [2 * o[0] - a[0], 2 * o[1] - a[1], dir]);
          else { let w = dir * (Math.atan2(b[1] - o[1], b[0] - o[0]) - Math.atan2(a[1] - o[1], a[0] - o[0])); while (w <= 0) w += 2 * Math.PI; while (w > 2 * Math.PI) w -= 2 * Math.PI; pts.push([a[0], a[1], dir * Math.tan(w / 4)]); }
        } else throw no();
        const next = m[before.at(-3)[0].ref]; if (next?.t !== 'coedge' || ++n > m.length) throw no(); c = next;
      } while (c !== first);
      if (pts.length < 2) throw no(); loops.push(pts);
    }
    if (!loops.length) throw no(); return { z, loops };
  }
  /** The same drawing with these regions written as polylines. Works inside the given bytes where it fits, because drawings can be hundreds of MB. */
  function flatten(u, regions, models, seed) {
    const eol = u.indexOf(13) >= 0 && u.indexOf(13) < 400 ? '\r\n' : '\n', edits = [], text = (r, i) => low(u.subarray(r.s[i], r.e[i])), startOf = (r, i) => { let p = r.s[i] - 1; if (u[p] === 10 && u[p - 1] === 13) p--; while (p > 0 && u[p - 1] !== 10 && u[p - 1] !== 13) p--; return p; }; let count = 0, next = seed ? parseInt(text(...seed), 16) : NaN;
    for (const r of regions) {
      const cut = r.c.findIndex((c, i) => c === 100 && /^AcDbModelerGeometry$/i.test(text(r, i).trim())), five = r.c.indexOf(5), model = five < 0 ? null : models.get(text(r, five).trim().toUpperCase()); if (cut < 0) throw no(); let m;
      if (model) {
        const at = model.c.findIndex((c, i) => c === 2 && text(model, i).trim() === 'ASM_Data'); if (at < 0) throw no(); let size = 0, n = 0, i = model.c.indexOf(94, at); if (i < 0) throw no(); const b = new Uint8Array(size = Number(text(model, i)));
        while (model.c[++i] === 310) { const h = text(model, i).trim(); for (let k = 0; k + 1 < h.length && n < size; k += 2) b[n++] = parseInt(h.slice(k, k + 2), 16); } if (n !== size) throw no();
        m = sab(b); edits.push([model.from, model.to, '']);
      } else {
        let s = ''; for (let i = cut; i < r.c.length && r.c[i] < 1000; i++) if (r.c[i] === 1) s += (s ? '\n' : '') + text(r, i); else if (r.c[i] === 3) s += text(r, i); if (!s) throw no();
        m = sat(s.replace(/\^ /g, '^').replace(/[^\s]/g, c => String.fromCharCode(159 - c.charCodeAt(0))));
      }
      const { z, loops } = outlines(m), g = (c, v) => String(c).padStart(3) + eol + v + eol, head = low(u.subarray(startOf(r, 0), startOf(r, cut))), x = r.c.findIndex(c => c >= 1000), tail = x < 0 ? '' : low(u.subarray(startOf(r, x), r.to));
      edits.push([r.from, r.to, loops.map((p, k) => { let h = head; if (k) { if (!(next > 0) || five < 0) throw no(); const a = startOf(r, five) - startOf(r, 0), b = r.e[five] - startOf(r, 0); h = head.slice(0, a) + '  5' + eol + (next++).toString(16).toUpperCase() + head.slice(b); } return g(0, 'LWPOLYLINE') + h + g(100, 'AcDbPolyline') + g(90, p.length) + g(70, 1) + g(43, '0.0') + g(38, z.toFixed(6)) + p.map(([x, y, b]) => g(10, x.toFixed(9)) + g(20, y.toFixed(9)) + (b ? g(42, b.toFixed(15)) : '')).join('') + (k ? '' : tail); }).join('')]); count++;
    }
    if (seed && next > parseInt(text(...seed), 16)) edits.push([seed[0].s[seed[1]], seed[0].e[seed[1]], next.toString(16).toUpperCase()]);
    edits.sort((a, b) => a[0] - b[0]); const size = u.length + edits.reduce((n, [a, b, t]) => n + t.length - (b - a), 0);
    let out = u, p = 0, len = 0, safe = size <= u.length; if (safe) { let grow = 0, end = edits.at(-1)[1]; for (const [a, b, t] of edits) { grow += t.length - (b - a); if (grow > 0 && b < end) safe = false; } }
    if (!safe) out = new Uint8Array(size);
    for (const [a, b, t] of [...edits, [u.length, u.length, '']]) { if (safe) u.copyWithin(len, p, a); else out.set(u.subarray(p, a), len); len += a - p; for (let i = 0; i < t.length; i++) out[len++] = t.charCodeAt(i); p = b; }
    return { u: out.subarray(0, len), count };
  }

  // ---- objects of other programs (proxies) -------------------------------------
  // Civil 3D and similar programs add their own objects. Other software only sees a "proxy": hidden data that no one else can read, and sometimes a picture.
  // Often the picture is just a box with the name of the object in it, which must never be converted as if it were the real shape.
  // So a drawing with proxies stops with a list of them, and they are left out only when the viewer says so (opt.without).

  /** What a proxy is, for the viewer: { what, from, layer, picture: 'drawn', 'box' (a stand-in) or 'none' }. classes: the CLASSES section in order. */
  function proxy(u, r, classes) {
    const text = i => utf.decode(u.subarray(r.s[i], r.e[i])).trim(), val = c => { const i = r.c.indexOf(c); return i < 0 ? '' : text(i); }, k = classes[Number(val(91)) - 500] || ['', '', ''];
    let i = r.c.findIndex((c, i) => (c === 160 || c === 92) && r.c[i + 1] === 310), hex = ''; if (i > 0) while (r.c[++i] === 310) hex += text(i);
    const b = new Uint8Array(hex.length >> 1); for (let j = 0; j < b.length; j++) b[j] = parseInt(hex.slice(2 * j, 2 * j + 2), 16);
    const v = new DataView(b.buffer); let p = 8, shapes = 0, box = false;
    while (p + 8 <= b.length) {                              // parts of the picture: size, type, content
      const size = v.getInt32(p, true), type = v.getInt32(p + 4, true); if (size < 8 || p + size > b.length) { shapes++; break; }
      if (type >= 2 && type <= 13 || type >= 32 && type <= 33 || type === 36 || type === 38) shapes++;
      if (type === 10 || type === 11 || type === 36 || type === 38) { const s = low(b.subarray(p + 8, p + size)).replace(/\0/g, ''); if (k[1] ? s.includes(k[1]) : /[A-Z]\w*Db[A-Z]\w+/.test(s)) box = true; }
      p += size;
    }
    const from = (/Product Desc:\s*([^|]*)/i.exec(k[2]) || [])[1]?.trim() || k[2].split('|')[0] || '', what = (k[0] || 'unknown object').replace(/^A[A-Z]CC?_|^AEC_/, '').replace(/_/g, ' ').toLowerCase().replace(/ label(ing| group)$/, ' labels').replace(' staequ', ' station equation').replace(' vageompoint', ' vertical geometry point').replace(' geompoint', ' geometry point').replace(' designspeed', ' design speed');
    return { what, from, layer: val(8) || '0', picture: box ? 'box' : shapes ? 'drawn' : 'none' };
  }
  /** The same drawing without these records. The given bytes stay as they are, because the page may convert them again. */
  function leaveOut(u, list) {
    const out = new Uint8Array(u.length - list.reduce((n, r) => n + r.to - r.from, 0)); let p = 0, len = 0;
    for (const r of [...list].sort((a, b) => a.from - b.from)) { out.set(u.subarray(p, r.from), len); len += r.from - p; p = r.to; }
    out.set(u.subarray(p), len); return out;
  }
  const trimmed = new WeakMap();      // drawings that were already made without their proxies, for when the page asks something and converts again

  /** prj: text of a .prj file with the same name, if there is one. */
  const flattened = new WeakMap();      // drawings whose regions were already written as polylines, for when the page asks something and converts again
  function convertDxf(u, opt = {}, prj = '') {
    const may = k => opt.without === true ? k === 'proxy' : !!opt.without?.includes(k);      // what the viewer agreed to leave out: 'proxy' (objects of other programs), 'stray' (objects far from the drawing). 'wide' leaves nothing out: large blocks may be more than LIMIT off
    if (may('proxy') && trimmed.has(u)) { const t = trimmed.get(u); return without(t); }
    const given = u, { count: outlined = 0 } = flattened.get(u) || {}; if (outlined) u = flattened.get(given).u;
    if (low(u.subarray(0, 14)) === 'AutoCAD Binary') throw fail('This is a binary DXF. In your CAD software, save it as a normal (ASCII) DXF and try again. Nothing was converted.');
    if (low(u.subarray(0, 4)) === 'AC10') throw fail('This is a DWG file with a .dxf name. Save it as DXF first. Nothing was converted.');
    const num = (r, i) => { const v = Number(low(u.subarray(r.s[i], r.e[i]))); if (!isFinite(v)) throw fail(`This DXF file has a value that is not a number (${low(u.subarray(r.s[i], r.e[i])).trim().slice(0, 30)}). Nothing was converted.`); return v; };

    // ---- first pass: what is in the drawing, and how each block is used --------
    const blocks = new Map(), model = { uses: [], pts: [], odd: new Map() }; let labels = 0, dims = 0, entities = 0, geodata = false, xrefs = 0, scaled = 0; const regions = [], proxies = [], classes = [], models = new Map(); let seed = null; const groups = [];      // groups: [from, to, first point, first block use, end of points, end of uses, block or null] of each object
    const paper = n => /^[*$]PAPER_SPACE/.test(n), isModel = n => /^[*$]MODEL_SPACE$/.test(n), nothing = () => { };
    const survey = (into) => ({ point(i, j, m) { const x = num(this.r, i) * (m ? -1 : 1), y = num(this.r, j); into.pts.push([x, y]); }, vector: nothing, turn: nothing, rad: nothing, size: nothing, rough: nothing, line: nothing, dot: nothing, skip: nothing, picture: nothing,
      odd: t => into.odd.set(t, (into.odd.get(t) || 0) + 1), text(r) { let s = ''; r.c.forEach((k, i) => { if (k === 1 || k === 3 || k === 304) s += low(u.subarray(r.s[i], r.e[i])); }); if (/(^|\D)\d{6,7}(\.\d+)?(\D|$)/.test(s)) into.labels = (into.labels || 0) + 1; },
      dimension(r) { into.dims = (into.dims || 0) + 1; const i = r.c.indexOf(2); if (i >= 0) into.uses.push({ name: utf.decode(u.subarray(r.s[i], r.e[i])).trim().toUpperCase(), x: 0, y: 0, unit: true, k: 1, dim: true }); },
      insert(r, find, get, m) { const n = find(2), a = find(10), b = find(20); if (n < 0 || a < 0 || b < 0) return into.odd.set('damaged INSERT', 1); const sx = get(41, 1), sy = get(42, 1); into.uses.push({ name: utf.decode(u.subarray(r.s[n], r.e[n])).trim().toUpperCase(), x: num(r, a) * (m ? -1 : 1), y: num(r, b), k: Math.max(Math.abs(sx), Math.abs(sy)), sx, sy, a: get(50, 0) * RAD, m, many: get(70, 1) > 1 || get(71, 1) > 1, unit: !m && Math.abs(sx - 1) < 1e-9 && Math.abs(sy - 1) < 1e-9 && Math.abs(get(50, 0) % 360) < 1e-9 && get(70, 1) <= 1 && get(71, 1) <= 1 }); } });
    const top = survey(model); let cur = null, st = {};
    walk(u, (r, sec, name, val) => {
      if (sec === 'OBJECTS' && r.type === 'GEODATA') geodata = true;
      if (sec === 'CLASSES' && r.type === 'CLASS') { classes.push([val(r, 1), val(r, 2), val(r, 3)]); return; }
      if (sec === 'OBJECTS' && /^ACDB_MLEADEROBJECTCONTEXTDATA/.test(r.type)) scaled++;
      if (sec === 'BLOCKS' && r.type === 'BLOCK') { const g = k => { const i = r.c.indexOf(k); return i < 0 ? 0 : num(r, i); }; cur = { name, bx: g(10), by: g(20), xref: !!(g(70) & 4), uses: [], pts: [], odd: new Map(), mode: '' }; cur.h = survey(cur); st = {}; blocks.set(name, cur); return; }
      if (r.type === 'SECTION' || r.type === 'ENDSEC') { st = {}; if (sec === 'HEADER' && r.type === 'SECTION') { const i = r.c.findIndex((c, k) => c === 9 && low(u.subarray(r.s[k], r.e[k])).trim() === '$HANDSEED'); if (i >= 0 && r.c[i + 1] === 5) seed = [r, i + 1]; } return; }
      if (sec === 'ACDSDATA') { const i = r.type === 'ACDSRECORD' ? r.c.indexOf(320) : -1; if (i >= 0) models.set(low(u.subarray(r.s[i], r.e[i])).trim().toUpperCase(), r); return; }
      let h = null;
      if (sec === 'ENTITIES') { const i = r.c.indexOf(67); if (i >= 0 && num(r, i) === 1) return; h = top; if (!/^(VERTEX|SEQEND|ATTRIB|VIEWPORT)$/.test(r.type)) entities++; }
      else if (sec === 'BLOCKS' && cur && !paper(name)) h = isModel(name) ? top : cur.h;
      if (h) {
        const o = h === top ? model : cur, more = /^(VERTEX|ATTRIB|SEQEND)$/.test(r.type), p = o.pts.length, q = o.uses.length; h.r = r; visit(r, h, num, st);
        if (more && groups.length) { const g = groups.at(-1); g[1] = r.to; g[4] = o.pts.length; g[5] = o.uses.length; } else if (r.type !== 'ENDBLK') groups.push([r.from, r.to, p, q, o.pts.length, o.uses.length, o === model ? null : o]); if (r.type === 'REGION') regions.push([r, h === top ? null : cur]); else if (r.type === 'ACAD_PROXY_ENTITY') proxies.push([r, h === top ? null : cur]); }
    });
    if (!entities && !model.pts.length) throw fail('This drawing has nothing in its model space. Nothing was converted.');

    // A block is a symbol (it moves and turns with its insertion point), or holds real coordinates (its contents are converted), or is a piece:
    // its shape is far from its base point, and it is copied, turned or scaled. The insertion point of a piece means nothing, and its contents
    // cannot be converted for all copies at once. So each copy moves and turns in one piece around the place where its shape really is.
    const box = (b, seen = new Set()) => {                    // extent of a block's contents, with the blocks inside it
      if (b.box) return b.box; const o = [Infinity, Infinity, -Infinity, -Infinity], add = (x, y) => { o[0] = Math.min(o[0], x); o[1] = Math.min(o[1], y); o[2] = Math.max(o[2], x); o[3] = Math.max(o[3], y); };
      if (seen.has(b)) return o; seen.add(b); for (const p of b.pts) add(...p);
      for (const q of b.uses) { const i = blocks.get(q.name); if (!i) { add(q.x, q.y); continue; } const z = radius(i, seen) * q.k; if (q.unit && z < Infinity && isFinite(box(i, seen)[0])) { const w = box(i, seen); add(w[0] + q.x - i.bx, w[1] + q.y - i.by); add(w[2] + q.x - i.bx, w[3] + q.y - i.by); } else if (z > LARGE && z < Infinity && !q.many) { for (const p of corners(box(i, seen))) add(...placed(q, i, p)); } else { add(q.x - z, q.y - z); add(q.x + z, q.y + z); } }
      return b.box = o;
    };
    const LIMIT = .1, WORST = 1, LARGE = 150, AWAY = 10000, corners = o => [[o[0], o[1]], [o[2], o[1]], [o[0], o[3]], [o[2], o[3]]];
    /** Where a point of block b is when the block is placed as in q. */
    const placed = (q, b, [x, y]) => { const c = Math.cos(q.a || 0), s = Math.sin(q.a || 0), X = (x - b.bx) * (q.sx ?? 1), Y = (y - b.by) * (q.sy ?? 1); return [q.x + (q.m ? -1 : 1) * (X * c - Y * s), q.y + X * s + Y * c]; };
    /** Points all along the outside of a placed block, and of the last row and column of an array. */
    const rim = (q, b) => { const o = box(b), z = [], c = Math.cos(q.a || 0), s = Math.sin(q.a || 0); if (!isFinite(o[0])) return z; for (let i = 0; i <= 8; i++) { const x = o[0] + (o[2] - o[0]) * i / 8, y = o[1] + (o[3] - o[1]) * i / 8; z.push([x, o[1]], [x, o[3]], [o[0], y], [o[2], y]); } const at = z.map(p => placed(q, b, p)); return q.dx || q.dy ? [[0, 0], [q.dx, 0], [0, q.dy], [q.dx, q.dy]].flatMap(([X, Y]) => at.map(p => [p[0] + (q.m ? -1 : 1) * (X * c - Y * s), p[1] + X * s + Y * c])) : at; };
    /** The largest distance between where points come when they move as one piece, and their exact place. x, y: what the points are measured from. */
    const drift = (pts, move, x, y) => { let off = 0; for (const p of pts) { const w = D23.convert(x + p[0], y + p[1]), v = move(...p); off = Math.max(off, w ? Math.hypot(v[0] - w[0], v[1] - w[1]) : 9); } return off; };
    /** The middle of a placed block, and how far its shape reaches from there. */
    const middle = (q, b) => { const o = box(b), p = placed(q, b, [(o[0] + o[2]) / 2, (o[1] + o[3]) / 2]); return { p, r: Math.max(...corners(o).map(c => { const z = placed(q, b, c); return Math.hypot(z[0] - p[0], z[1] - p[1]); })) }; };
    const radius = (b, seen) => { const o = box(b, seen); return isFinite(o[0]) ? Math.max(...[[o[0], o[1]], [o[2], o[1]], [o[0], o[3]], [o[2], o[3]]].map(p => Math.hypot(p[0] - b.bx, p[1] - b.by))) : 0; };
    const explode = (n, r = 0) => fail(`Block "${n}" ${r > 500 && r < 1e7 ? `is turned or scaled and its contents are spread over about ${r < 1000 ? Math.round(r * 2 / 100) * 100 + ' m' : Math.round(r * 2 / 1000) + ' km'}, which is too wide to move exactly as one piece` : 'is used in a way that cannot be converted safely'}. In your CAD software, explode it, save and try again. Nothing was converted.`);
    let odd, pts; const pieces = new Set();
    const times = {}; for (const q of [...model.uses, ...[...blocks.values()].flatMap(b => b.uses)]) times[q.name] = (times[q.name] || 0) + 1;
    for (let again = true; again;) {                          // once more when a block turns out to be a piece
    again = false; for (const b of blocks.values()) { b.mode = ''; b.r = 0; }
    const work = model.uses.map(q => ({ ...q })), spots = [...work]; odd = new Map(model.odd); pts = [...model.pts]; labels = model.labels || 0; dims = model.dims || 0; xrefs = 0;
    while (work.length) {
      const q = work.pop(), b = blocks.get(q.name); if (!b) { if (q.dim) continue; throw fail(`Block "${q.name}" is used but missing from this drawing. Nothing was converted.`); }
      if (b.xref) { xrefs++; b.mode ||= 'xref'; continue; }
      const r = radius(b) * q.k, zero = atOrigin(q.x, q.y); let mode = 'symbol'; const piece = () => { if (!(r < Infinity) || q.many || q.dim) throw explode(q.name); pieces.add(q.name); again = true; };
      if (pieces.has(q.name)) { if (q.many) throw explode(q.name); b.mode = 'piece'; q.at = middle(q, b).p; continue; }
      if (zero && r >= FAR) { if (!q.unit) { piece(); break; } mode = 'world'; } else if (!zero && r > 150 && q.unit && times[q.name] === 1) mode = 'world';    // other large blocks move as one piece, if that is exact enough (see insert)
      if (mode === 'symbol' && (r >= AWAY || r > LARGE && !q.many && !q.dim)) { piece(); break; }      // such as a building plan in millimetres, placed at scale 0.001 and turned
      if (b.mode && (b.mode !== mode || mode === 'world' && (b.at.x !== q.x || b.at.y !== q.y))) { piece(); break; }
      const seen = b.mode; b.mode = mode; b.r = Math.max(b.r || 0, r);
      if (mode === 'world') {
        b.at = { x: q.x, y: q.y, zero }; if (seen) continue; const dx = q.x - b.bx, dy = q.y - b.by; labels += b.labels || 0; dims += b.dims || 0;
        for (const [t, n] of b.odd) odd.set(t, (odd.get(t) || 0) + n);
        for (const p of b.pts) pts.push([p[0] + dx, p[1] + dy]);
        for (const i of b.uses) { const z = { ...i, x: i.x + dx, y: i.y + dy }; work.push(z); spots.push(z); }
      }
    }
    if (!again) for (const q of spots) if (q.at) pts.push(q.at); else if (!atOrigin(q.x, q.y) && blocks.get(q.name)?.mode !== 'world') pts.push([q.x, q.y]);
    }
    if (odd.has('ACAD_PROXY_ENTITY') && [...odd.keys()].every(t => t === 'ACAD_PROXY_ENTITY' || t === 'REGION')) {      // the only thing in the way: the viewer can choose
      const list = proxies.filter(([, b]) => !b || b.mode === 'world').map(([r]) => r), kinds = new Map(); for (const r of list) { const k = proxy(u, r, classes), id = Object.values(k).join('|'); if (!kinds.has(id)) kinds.set(id, { ...k, n: 0 }); kinds.get(id).n++; }
      const t = { u: null, count: list.length, kinds: [...kinds.values()].sort((a, b) => b.n - a.n) }, by = [...new Set(t.kinds.map(k => k.from).filter(Boolean))].join(', ');
      if (!may('proxy')) throw Object.assign(fail(`This drawing has ${many(list.length, 'object', 'objects')} made by ${by || 'another program'} (ACAD_PROXY_ENTITY) that cannot be converted here. Nothing was converted.`), { leave: { id: 'proxy', count: t.count, by, kinds: t.kinds } });
      t.u = leaveOut(u, list); trimmed.set(given, t); return without(t);
    }
    if (odd.has('REGION')) {
      odd.delete('REGION');
      if (!odd.size) { const f = flatten(u, regions.filter(([, b]) => !b || b.mode === 'world').map(([r]) => r), models, seed); flattened.set(given, f); return convertDxf(given, opt, prj); }
    }
    if (odd.size) throw fail(`This drawing has objects that cannot be converted here: ${[...odd].map(([t, n]) => `${n} ${t}`).join(', ')}. In your CAD software, explode or remove them, save and try again. Nothing was converted.`);
    if (!pts.length) throw fail('This drawing has no coordinates to convert. Nothing was converted.');

    const warn = [], notes = [], s = D23.pick(prj, opt, warn, prj ? 'The .prj file' : 'This drawing', () => pts);
    if (s.deg) throw fail('Drawings in latitude and longitude cannot be converted here, because text and symbols have no size in degrees. Choose the grid it is on. Nothing was converted.');
    const lone = s.inv ? strays() : null;
    if (lone) {
      const by = [...new Set(lone.kinds.map(k => `${k.what} on layer "${k.layer}"`))], names = by.slice(0, 4).join(', ') + (by.length > 4 ? ` and ${by.length - 4} more kinds` : ''), one = lone.list.length === 1;
      if (!may('stray')) throw Object.assign(fail(`${many(lone.list.length, 'object lies', 'objects lie')} far away from the rest of this drawing, ${D23.outside(s)}: ${names}. Nothing was converted.`), { leave: { id: 'stray', count: lone.list.length, kinds: lone.kinds, where: s.name } });
      const r = convertDxf(leaveOut(u, lone.list), opt, prj); r.left = (r.left || 0) + lone.list.length;
      r.warn.unshift(`${many(lone.list.length, 'object', 'objects')} far away from the rest ${one ? 'is' : 'are'} NOT in the converted drawing, as you chose: ${names}. Your original drawing still has ${one ? 'it' : 'them'}.`); return r;
    }
    return D23.using(s, opt, s => write(s));

    /** Objects that cannot be converted because they lie far from Bhutan, when nearly everything else can: often left behind by accident. Null when there are none,
        or when they are so many that the chosen system is probably wrong. */
    function strays() {
      let real = 0, at23 = false; const list = [], mixed = [], out = (x, y) => { if (D23.convert(x, y, s)) return false; at23 = x > 380000 && x < 640000 && y > 100000 && y < 320000; return true; };
      for (const [from, to, p, q, p1, q1, o] of groups) {
        if (o && o.mode !== 'world' || p1 === p && q1 === q) continue; const w = o || model, dx = o ? o.at.x - o.bx : 0, dy = o ? o.at.y - o.by : 0; let bad = false; real++;
        for (let k = p; k < p1 && !bad; k++) bad = out(w.pts[k][0] + dx, w.pts[k][1] + dy);
        for (let k = q; k < q1 && !bad; k++) { const z = { ...w.uses[k], x: w.uses[k].x + dx, y: w.uses[k].y + dy }, b = blocks.get(z.name); if (!b || z.dim || b.mode === 'world' || b.mode === 'xref') continue; bad = b.mode === 'piece' ? out(...middle(z, b).p) : out(z.x, z.y); }
        if (bad) { list.push({ from, to }); if (at23) mixed.push(list.at(-1)); }
      }
      if (!list.length || list.length > real / 2 || !mixed.length && list.length > Math.max(1, real * .1)) return null;
      const at = new Map((mixed.length ? mixed : list).map(r => [r.from, r])), kinds = new Map(); walk(u, r => { if (!at.has(r.from)) return; const i = r.c.indexOf(8), k = { what: r.type.toLowerCase(), layer: i < 0 ? '0' : utf.decode(u.subarray(r.s[i], r.e[i])).trim() }, id = k.what + '|' + k.layer; if (!kinds.has(id)) kinds.set(id, { ...k, n: 0 }); kinds.get(id).n++; });
      if (mixed.length) { const on = [...new Set([...kinds.values()].sort((a, b) => b.n - a.n).map(k => `"${k.layer}"`))]; throw fail(`This drawing mixes two grids. Most of it is in ${s.name}, but ${many(mixed.length, 'object looks', 'objects look')} like DrukRef23 already, on ${on.length === 1 ? 'layer' : 'layers'} ${on.slice(0, 5).join(', ')}${on.length > 5 ? ` and ${on.length - 5} more` : ''}. In your CAD software, move those objects to a drawing of their own, and convert only the old part. Nothing was converted.`); }
      return { list, kinds: [...kinds.values()].sort((a, b) => b.n - a.n) };
    }

    /** Converts the rest, and says what is missing in the result. */
    function without(t) {
      const r = convertDxf(t.u, opt, prj), by = [...new Set(t.kinds.map(k => k.from).filter(Boolean))].join(', '); r.left = (r.left || 0) + t.count;
      r.warn.unshift(`${many(t.count, 'object', 'objects')} made by ${by || 'another program'} ${t.count === 1 ? 'is' : 'are'} NOT in the converted drawing, as you chose: ${t.kinds.map(k => `${k.n} ${k.what} on layer "${k.layer}"`).join(', ')}. Your original drawing still has ${t.count === 1 ? 'it' : 'them'}.`);
      return r;
    }

    // ---- second pass: write the new file ---------------------------------------
    function write(src) {
      let out = new Uint8Array(u.length + (u.length >> 4) + 1024), len = 0; const enc = t => { for (let i = 0; i < t.length; i++) out[len++] = t.charCodeAt(i); };
      const room = n => { if (len + n > out.length) { const b = new Uint8Array(Math.max(out.length * 1.5 | 0, len + n + 1024)); b.set(out.subarray(0, len)); out = b; } }, copy = (a, b) => { if (b <= a) return; room(b - a); out.set(u.subarray(a, b), len); len += b - a; };
      const eol = u.indexOf(13) >= 0 && u.indexOf(13) < 400 ? '\r\n' : '\n', edits = [], set = (r, i, t) => edits.push([r.s[i], r.e[i], t]), after = (r, i, t) => { let p = r.e[i]; if (u[p] === 13) p++; if (u[p] === 10) p++; edits.push([p, p, t]); };
      const flush = r => { let p = r.from; edits.sort((a, b) => a[0] - b[0]); for (const [a, b, t] of edits) { copy(p, a); room(t.length); enc(t); p = b; } copy(p, r.to); edits.length = 0; };
      const all = [Infinity, Infinity, -Infinity, -Infinity], draw = [], dots = [], areas = []; let path = []; let first = null, count = 0, line = [], stiff = 0, stiffest = 0, turned = 0, placedNow = 0, wide = new Map(), here = null, shown = 0, headAt = -1, head = null;
      const layer = r => { const i = r.c.indexOf(8); return i < 0 ? '0' : utf.decode(u.subarray(r.s[i], r.e[i])).trim(); };
      /** Notes how far the edges of a block that moves as one piece can be from their exact place. */
      const rigid = (r, title, off) => { if (off > .005) { stiff++; stiffest = Math.max(stiffest, off); } if (off > LIMIT) { const k = title + '|' + layer(r), z = wide.get(k); if (z) { z.n++; z.off = Math.max(z.off, off); } else wide.set(k, { name: title, layer: layer(r), n: 1, off }); } };
      const must = (r, x, y) => D23.must(x, y, `${r.type} on layer "${layer(r)}"`);
      const deg = v => (((v % 360) + 360) % 360).toFixed(8);
      /** how the new grid is turned and scaled against the old one at a place */
      const frame = (r, [x, y]) => { const a = must(r, x - 10, y), b = must(r, x + 10, y), c = must(r, x, y - 10), d = must(r, x, y + 10), p = b[0] - a[0] + d[1] - c[1], q = b[1] - a[1] - (d[0] - c[0]); return { t: Math.atan2(q, p), k: Math.hypot(p, q) / 40 }; };
      const back = b => b.new ??= (!b.at.zero && D23.convert(b.at.x, b.at.y)) || (b.still = true, [b.at.x, b.at.y]);      // still: at 0,0 or far outside Bhutan, so the block stays where it is and only its contents change
      const h = {
        put(i, j, m) { const r = this.r, o = this.b, dx = o ? o.at.x - o.bx : 0, dy = o ? o.at.y - o.by : 0, x = num(r, i) * (m ? -1 : 1) + dx, y = num(r, j) + dy, q = must(r, x, y), n = o ? back(o) : null, ex = o ? n[0] - o.bx : 0, ey = o ? n[1] - o.by : 0;
          set(r, i, ((q[0] - ex) * (m ? -1 : 1)).toFixed(6)); set(r, j, (q[1] - ey).toFixed(6)); here = [x, y]; count++; first ??= [`${r.type} on layer "${layer(r)}"`, [x, y], q]; all[0] = Math.min(all[0], q[0]); all[1] = Math.min(all[1], q[1]); all[2] = Math.max(all[2], q[0]); all[3] = Math.max(all[3], q[1]); return q; },
        point(i, j, m) { const q = this.put(i, j, m); path.push(q); if (shown < 600000) { line.push(q); shown++; } },
        get frame() { return this.f ??= frame(this.r, here); },
        vector(i, j, onlyTurn, m) { const { t, k } = this.frame, z = onlyTurn ? 1 : k, a = m ? -t : t, x = num(this.r, i), y = num(this.r, j); set(this.r, i, (z * (x * Math.cos(a) - y * Math.sin(a))).toFixed(10)); set(this.r, j, (z * (x * Math.sin(a) + y * Math.cos(a))).toFixed(10)); },
        turn(i, sign, raw) { const v = num(this.r, i) + sign * this.frame.t / RAD; set(this.r, i, raw ? v.toFixed(8) : deg(v)); },
        rad(i) { set(this.r, i, (num(this.r, i) + this.frame.t).toFixed(12)); },
        /** Leaves out the stored preview of an object (codes 160 and 310), which shows it at its old place. CAD software draws it again. */
        picture() { const { c, e } = this.r, i = c.indexOf(160); if (i < 1 || c[i + 1] !== 310) return; let j = i + 1; while (c[j + 1] === 310) j++; const past = p => { if (u[p] === 13) p++; if (u[p] === 10) p++; return p; }; edits.push([past(e[i - 1]), past(e[j]), '']); },
        size(i) { set(this.r, i, (num(this.r, i) * this.frame.k).toFixed(8)); },
        rough(i) { const k = this.frame.k; if (Math.abs(k - 1) > .005) set(this.r, i, (num(this.r, i) * k).toFixed(8)); },   // text heights change only for systems such as Web Mercator
        /** Keeps the area of a closed polyline, before and after. bulge: its curved sides. */
        area(closed, bulge, r) {
          let q = path; const n = q.length; if (n < 2 || bulge.length !== n) return; if (!closed) { if (n < 3 || Math.hypot(q[0].old[0] - q[n - 1].old[0], q[0].old[1] - q[n - 1].old[1]) > .001 * (src.deg ? 1e-5 : 1)) return; q = q.slice(0, -1); }
          const a = Math.abs(D23.ringArea(q, bulge)); if (a > .0005) areas.push([`${areas.length + 1}, layer "${layer(r)}"`, D23.metres(src) ? Math.abs(D23.ringArea(q.map(p => p.old), bulge)) : null, a]);
        },
        line(closed) { path = []; if (closed && line.length) line.push(line[0]); if (line.length > 1) draw.push(line); else dots.push(...line); line = []; }, dot() { path = []; dots.push(...line); line = []; }, skip() { path = []; line = []; }, odd: nothing, text: nothing, dimension: nothing,
        insert(r, find, get, m) {
          const b = blocks.get(utf.decode(u.subarray(r.s[find(2)], r.e[find(2)])).trim().toUpperCase()), i = find(10), j = find(20); if (b.mode === 'xref') return;
          if (b.mode === 'world') { const n = back(b), o = this.b; if (b.still) { if (o && (back(o)[0] !== o.at.x || o.new[1] !== o.at.y)) { set(r, i, (n[0] - (o.new[0] - o.bx)).toFixed(6)); set(r, j, (n[1] - (o.new[1] - o.by)).toFixed(6)); } return; } }
          if (b.mode === 'piece') {
            const o = this.b, dx = o ? o.at.x - o.bx : 0, dy = o ? o.at.y - o.by : 0, n = o ? back(o) : null, q = { x: num(r, i) * (m ? -1 : 1) + dx, y: num(r, j) + dy, sx: get(41, 1), sy: get(42, 1), a: get(50, 0) * RAD, m }, c = middle(q, b), to = D23.convert(...c.p), title = utf.decode(u.subarray(r.s[find(2)], r.e[find(2)])).trim(); if (!to) throw explode(title);
            here = c.p; const { t, k } = this.frame, move = (x, y) => [to[0] + k * (x * Math.cos(t) - y * Math.sin(t)), to[1] + k * (x * Math.sin(t) + y * Math.cos(t))];
            const off = drift(rim(q, b).map(p => [p[0] - c.p[0], p[1] - c.p[1]]), move, ...c.p); if (off > WORST) throw explode(title, c.r); rigid(r, title, off);
            const w = move(q.x - c.p[0], q.y - c.p[1]), add = []; set(r, i, ((w[0] - (o ? n[0] - o.bx : 0)) * (m ? -1 : 1)).toFixed(6)); set(r, j, (w[1] - (o ? n[1] - o.by : 0)).toFixed(6));
            for (const g of [41, 42, 43]) { const e = find(g), v = (get(g, 1) * k).toFixed(15); if (e < 0) add.push([g, v]); else set(r, e, v); }      // more digits than elsewhere, because the insertion point can be hundreds of kilometres away
            const e = find(50), v = ((((get(50, 0) + (m ? -t : t) / RAD) % 360) + 360) % 360).toFixed(13); if (e < 0) add.push([50, v]); else set(r, e, v);
            after(r, find(30) > 0 ? find(30) : j, add.map(([g, v]) => String(g).padStart(3) + eol + v + eol).join('')); count++; Math.hypot(q.x - c.p[0], q.y - c.p[1]) >= AWAY ? turned++ : placedNow++; line.push(to); first ??= [`${r.type} on layer "${layer(r)}"`, c.p, to];
            all[0] = Math.min(all[0], to[0]); all[1] = Math.min(all[1], to[1]); all[2] = Math.max(all[2], to[0]); all[3] = Math.max(all[3], to[1]); return;
          }
          this.point(i, j, m); if (b.mode !== 'symbol') return;
          const { t, k } = this.frame, big = (b.r || 0) + Math.hypot((get(70, 1) - 1) * get(44, 0), (get(71, 1) - 1) * get(45, 0)), title = utf.decode(u.subarray(r.s[find(2)], r.e[find(2)])).trim();      // with the rows and columns of an array
          if (big > 20) { const [x, y] = here, o = must(r, x, y), off = drift(rim({ x, y, sx: get(41, 1), sy: get(42, 1), a: get(50, 0) * RAD, m, dx: (get(70, 1) - 1) * get(44, 0), dy: (get(71, 1) - 1) * get(45, 0) }, b).map(p => [p[0] - x, p[1] - y]), (p, q) => [o[0] + k * (p * Math.cos(t) - q * Math.sin(t)), o[1] + k * (p * Math.sin(t) + q * Math.cos(t))], x, y); if (k && off > WORST) throw explode(title, big); rigid(r, title, off); }
          const last = find(30) > 0 ? find(30) : j, add = [];
          if (big * Math.abs(k - 1) > .001 || get(70, 1) > 1 || get(71, 1) > 1) for (const g of [41, 42, 43]) { const a = find(g); if (a < 0) add.push([g, k.toFixed(10)]); else set(r, a, (num(r, a) * k).toFixed(10)); }
          if (get(70, 1) > 1 || get(71, 1) > 1) for (const g of [44, 45]) { const a = find(g); if (a >= 0) set(r, a, (num(r, a) * k).toFixed(10)); }      // the distance between columns and rows
          if (big * Math.abs(t) > .001) { const a = find(50); if (a < 0) add.push([50, deg((m ? -t : t) / RAD)]); else this.turn(a, m ? -1 : 1); }
          if (add.length) after(r, last, add.map(([g, v]) => String(g).padStart(3) + eol + v + eol).join(''));
        },
      };
      /** Where a view looks: its target plus its centre, which is measured from the target and turned with the view. Kept in place when that is not in the drawing. */
      let tilted = 0; const view = r => {
        const [C, T, A, D] = r.type === 'VIEW' ? [10, 12, 50, 11] : [12, 17, 51, 16], at = k => r.c.indexOf(k), get = (k, z = 0) => at(k) < 0 ? z : num(r, at(k)), c = [get(C), get(C + 10)], t = [get(T), get(T + 10)], w = get(A) * RAD, cs = Math.cos(w), sn = Math.sin(w), up = get(D + 20, 1);
        const p = [t[0] + c[0] * cs + c[1] * sn, t[1] - c[0] * sn + c[1] * cs]; if (at(C) < 0 || at(C + 10) < 0 || atOrigin(...p)) return; const q = D23.convert(...p); if (!q) return;
        if (!(up > 0) || Math.hypot(get(D), get(D + 10)) > 1e-6 * up) return void tilted++;
        const put = (k, v) => { set(r, at(k), v[0].toFixed(6)); set(r, at(k + 10), v[1].toFixed(6)); }, m = [q[0] - p[0], q[1] - p[1]];
        if (atOrigin(...c) && at(T) >= 0 && at(T + 10) >= 0) put(T, [t[0] + m[0], t[1] + m[1]]); else put(C, [c[0] + m[0] * cs - m[1] * sn, c[1] + m[0] * sn + m[1] * cs]);
      };
      let st = {}, start = 0;
      walk(u, (r, sec, name) => {
        if (!start) { copy(0, r.from); start = 1; }
        if (r.type === 'SECTION' && sec === 'HEADER') { headAt = len; head = r; return; }      // written last, when the new extent is known
        if (r.type === 'SECTION' || r.type === 'ENDSEC' || r.type === 'BLOCK' || r.type === 'ENDBLK') { st = {}; return flush(r); }
        if ((r.type === 'VPORT' || r.type === 'VIEW') && sec === 'TABLES' || r.type === 'VIEWPORT') { view(r); return flush(r); }
        let go = false; h.b = null;
        if (sec === 'ENTITIES') { const i = r.c.indexOf(67); go = !(i >= 0 && num(r, i) === 1); }
        else if (sec === 'BLOCKS' && name && !paper(name)) { const b = blocks.get(name); go = isModel(name) || b.mode === 'world'; if (!isModel(name)) h.b = b; }
        if (go) { h.r = r; h.f = null; visit(r, h, num, st); }
        flush(r);
      });
      if (!first) throw fail('This drawing has no coordinates to convert. Nothing was converted.');
      if (wide.size && !may('wide')) {
        const kinds = [...wide.values()].sort((a, b) => b.off - a.off).map(z => ({ name: z.name, layer: z.layer, n: z.n, mm: Math.ceil(z.off * 1000) })), n = kinds.reduce((s, z) => s + z.n, 0);
        throw Object.assign(fail(`The outer edges of ${many(n, 'large block', 'large blocks')} would be more than ${LIMIT * 100} cm off: ${kinds.slice(0, 4).map(z => `"${z.name}" about ${z.mm} mm`).join(', ')}${kinds.length > 4 ? ` and ${kinds.length - 4} more` : ''}. In your CAD software, explode ${n === 1 ? 'it' : 'them'}, save and try again. Nothing was converted.`), { leave: { id: 'wide', count: n, limit: LIMIT * 100 + ' cm', kinds } });
      }
      if (tilted) warn.push(`${many(tilted, 'layout window or saved view looks', 'layout windows or saved views look')} at the drawing from the side and still ${tilted === 1 ? 'looks' : 'look'} at the old place. Set ${tilted === 1 ? 'it' : 'them'} again in your CAD software.`);
      if (head) {
        const tail = out.slice(headAt, len); len = headAt; let v = ''; const r = head;
        r.c.forEach((k, i) => { if (k === 9) v = low(u.subarray(r.s[i], r.e[i])).trim(); else if ((k === 10 || k === 20) && /^\$(EXT|LIM)(MIN|MAX)$/.test(v)) { const old = num(r, i), n = all[(v.endsWith('MAX') ? 2 : 0) + (k === 20 ? 1 : 0)]; if (v.startsWith('$EXT') || Math.abs(old) >= FAR) set(r, i, n.toFixed(6)); } });
        flush(r); room(tail.length); out.set(tail, len); len += tail.length;
      }
      if (stiff) warn.push(`${many(stiff, 'large block was', 'large blocks were')} moved and turned as one piece, so outer edges can be about ${Math.ceil(stiffest * 1000)} mm off${wide.size ? `, which is over the ${LIMIT * 100} cm limit and was accepted by you: ${[...new Set([...wide.values()].map(z => `"${z.name}"`))].slice(0, 4).join(', ')}` : ''}. For exact edges, explode in your CAD software first.`);
      if (turned) notes.push(`${many(turned, 'copy of a block', 'copies of blocks')} with a far-away insertion point ${turned === 1 ? 'was' : 'were'} moved and turned as one piece, around the place where the shape is. The insertion point is still far away.`);
      if (placedNow) notes.push(`${many(placedNow, 'large block', 'large blocks')}, such as a building plan, ${placedNow === 1 ? 'was' : 'were'} moved and turned as one piece, around the middle of the shape.`);
      if (labels) warn.push(`${many(labels, 'text item contains', 'text items contain')} numbers that look like coordinates or areas. The words in a drawing are not changed, so correct this yourself.`);
      if (dims) warn.push(`${many(dims, 'dimension was', 'dimensions were')} moved with the drawing. Update in your CAD software if the values must match the new grid.`);
      if (xrefs) warn.push(`This drawing uses ${many(xrefs, 'attached drawing', 'attached drawings')} (xref). Convert each one separately, or it will not line up.`);
      if (scaled) warn.push('This drawing has annotative multileaders. If you change the annotation scale, check that they stay in place.');
      if (geodata) warn.push('This drawing stores its own geographic location, which still names the old system. In AutoCAD or Civil 3D, set the coordinate system again to DrukRef23 / BNG2023.');
      warn.push(...D23.about(src, first[1]).warn);
      if (outlined) notes.push(`${many(outlined, 'region was', 'regions were')} written as closed polylines with the same corners, on the same layer. To make a region again, use the REGION command in your CAD software.`);
      notes.push('Layers, colours, block symbols, text and heights were kept as they were.');
      const world = [...blocks.values()].filter(b => b.mode === 'world' && !/^\*D/.test(b.name)).length; if (world) notes.push(`${many(world, 'block holds', 'blocks hold')} real coordinates, so the contents were converted too.`);
      return { from: src, data: out.slice(0, len), notes, warn, draw, dots, first, areas, shape: 'Closed polyline', counts: [['Objects', entities], ['Coordinates', count]] };
    }
  }
  return { convertDxf, records, walk };
})();
