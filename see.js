/* LISCAD project files (.see) to DrukRef23 / BNG2023, written back as .see.
   The file is a compound document with one stream per table. Only positions, and the numbers calculated from them, are changed,
   each in its own place; every other byte stays as LISCAD wrote it. The layout was worked out from 1,243 LISCAD 12 files and their
   LISCAD XML exports. Anything that does not fit the layout stops the file.
     Pnt 112 bytes  +16 easting  +24 northing  +64 number  +91 name
     Xps  32 bytes  +0 easting  +8 northing  +16 line  +20 point  +24 previous  +28 next (vertices of lines)
     Str  72 bytes  +0 length  +24 number  +28 box  +48 kind
     Ply  80 bytes  +0 easting  +8 northing  +16 area  +24 number  +28 box
     Txt  72 bytes  +0 easting  +8 northing  +50 letters in the text that follows
     TIN/x/Faces 44 bytes  +0 three points (-1 when deleted)  +12 three neighbours  +24 box
     wnd           +33 easting  +41 northing of the first window, the second 230 bytes further
     Hdr           +448 projection  +684 box  +1665 kind of projection
     Ipt, Ist, Ixs, Ipl, Ixa  indexes (number, place in the table); a record that is not in its index was deleted */
globalThis.D23See = (() => {
  const fail = m => Object.assign(new Error(m), { plain: true }), STOP = ' Nothing was converted.', DAMAGED = 'This .see file is damaged or was not saved completely. Open it in LISCAD, save it as a new file and try again.' + STOP;
  const XML = ' In LISCAD, export it as LISCAD XML and convert that file here.' + STOP;
  const isSee = u => u.length > 512 && [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((b, i) => u[i] === b);
  const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);

  /** Streams of a compound file, as { data, map }. map lists where the bytes sit in the file, so that they can be written back. */
  function open(u) {
    const d = view(u), ss = 1 << d.getUint16(30, true), ms = 1 << d.getUint16(32, true), cut = d.getUint32(56, true), at = s => (s + 1) * ss, i32 = p => d.getInt32(p, true), per = ss / 4, most = u.length / ms + 1;
    if (![512, 4096].includes(ss) || ms !== 64) throw 0;
    const fatS = []; for (let i = 0; i < 109; i++) { const s = i32(76 + 4 * i); if (s >= 0) fatS.push(s); }
    for (let x = i32(68), n = 0; x >= 0; x = i32(at(x) + ss - 4)) { if (++n > most) throw 0; for (let i = 0; i < per - 1; i++) { const s = i32(at(x) + 4 * i); if (s >= 0) fatS.push(s); } }
    const table = list => { const o = new Int32Array(list.length * per); list.forEach((s, k) => { for (let i = 0; i < per; i++) o[k * per + i] = i32(at(s) + 4 * i); }); return o; };
    const follow = (s, t) => { const o = []; for (; s >= 0; s = t[s]) { if (s >= t.length || o.length > most) throw 0; o.push(s); } return o; };
    const fat = table(fatS), mini = table(follow(i32(60), fat)), ents = [], out = new Map();
    for (const s of follow(i32(48), fat)) for (let p = at(s); p < at(s) + ss; p += 128) { let name = ''; for (let i = 0, n = d.getUint16(p + 64, true); i < n / 2 - 1; i++) name += String.fromCharCode(d.getUint16(p + 2 * i, true)); ents.push({ name, type: u[p + 66], l: i32(p + 68), r: i32(p + 72), c: i32(p + 76), start: i32(p + 116), size: d.getUint32(p + 120, true) }); }
    const base = follow(ents[0].start, fat); let steps = 0;
    const visit = (i, path) => {
      if (i < 0) return; const e = ents[i]; if (!e || ++steps > ents.length) throw 0;
      visit(e.l, path); visit(e.r, path);
      if (e.type === 1 || e.type === 5) visit(e.c, e.type === 5 ? '' : path + e.name + '/');
      else if (e.type === 2) {
        const big = e.size >= cut, k = big ? ss : ms, map = !e.size ? [] : big ? follow(e.start, fat).map(at) : follow(e.start, mini).map(s => at(base[Math.floor(s * ms / ss)]) + s * ms % ss), data = new Uint8Array(e.size);
        if (map.length * k < e.size) throw 0;
        for (let q = 0, j = 0; q < e.size; q += k, j++) { const n = Math.min(k, e.size - q); if (map[j] + n > u.length) throw 0; data.set(u.subarray(map[j], map[j] + n), q); }
        out.set(path + e.name, { data, map, k });
      }
    };
    visit(0, ''); return out;
  }
  const write = (u, { data, map, k }) => { for (let q = 0, j = 0; q < data.length; q += k, j++) u.set(data.subarray(q, Math.min(q + k, data.length)), map[j]); };
  /** All [number, place] pairs of an index, in order. Pages are 4096 bytes, numbered from 1; the first one only points to the root.
      A number on an upper page is an entry too (about one in 508): its place is at +20 of the first lowest page under it. */
  function pairs(b) {
    const v = view(b), o = [], go = (p, d, key) => {
      const a = (p - 1) * 4096; if (d > 9 || p < 2 || a + 4096 > b.length) throw 0;
      const inner = v.getInt32(a, true), n = v.getInt32(a + 16, true); if (n < 0 || n > 509) throw 0;
      if (inner) go(v.getInt32(a + 20, true), d + 1, key); else if (key !== undefined) o.push([key, v.getInt32(a + 20, true)]);
      for (let i = 0; i < n; i++) { const x = v.getInt32(a + 24 + 8 * i, true), y = v.getInt32(a + 28 + 8 * i, true); if (inner) go(y, d + 1, x); else o.push([x, y]); }
    };
    if (b.length >= 4096 && v.getInt32(0, true)) go(v.getInt32(0, true), 0); return o;
  }

  // The projection exactly as LISCAD writes it for BNG2023: "Bhutan LCC", from 101 files that are already on it
  const BLOCK = '1a2d4454fb21f93f0000000080841e4100000000006a0841efb1e7c02e0cde3f4e918310a6e2de3f3cfefd66c1b7de3f00000040a65458411de01a14c43f584169f1eb941da47240fff03ef4906b7b3f330155393754dd3facaff8fb40956d4132bb0500fcb201003cd90a00d1580400ef97ee3ec671fc3ef844c63f4dcccd3f0000000042687574616e204c4343' + '00'.repeat(22);
  const LABEL = 'Bhutan LCC', AT = 448, KIND = 1665;
  const text = (b, p, n) => { let s = ''; for (let i = p; i < p + n && b[i]; i++) s += String.fromCharCode(b[i]); return s.trim(); };

  /** What the file says about its projection: { label } plus a system when it is one of the listed ones. */
  function system(h, via) {
    const v = view(h), g = i => v.getFloat64(AT + 8 * i, true), label = text(h, 580, 32) || 'an unnamed projection', RAD = Math.PI / 180, cm = g(0) / RAD, kind = h[KIND], is = (a, b, t = 1e-7) => Math.abs(a - b) < t;
    if (kind === 32) return is(cm, 90) && g(1) === 500000 && g(2) === 200000 && is(g(3) / RAD, 26.9) && is(g(4) / RAD, 27.65) && is(g(5) / RAD, 27.5) ? { isNew: true, label } : { label };
    if (kind !== 16 || g(5) !== 6378137) return { label };
    const rf = g(7), key = Object.keys(D23.LIST).find(k => { const [, , , type, q] = D23.LIST[k]; return type === 'tm' && is(cm, q.cm) && is(g(1), 0) && g(2) === (q.fe || 0) && g(3) === (q.fn || 0) && is(g(4), q.k || 1, 1e-9); });
    if (!key || Math.abs(rf - (D23.LIST[key][2] === 'wgs84' ? 298.257223563 : 298.257222101)) > 1e-7) return { label };
    return { ...D23.source(key, via), label, ...(key === '5266' ? {} : { name: label }) };
  }

  function convert(u8, opt = {}) {
    if (!isSee(u8)) throw fail('This is not a LISCAD .see file, or it is damaged.' + STOP);
    let s; try { s = open(u8); } catch (e) { if (e instanceof RangeError || e === 0 || e instanceof TypeError) throw fail(DAMAGED); throw e; }
    const get = n => s.get(n)?.data; if (!['Pnt', 'Xps', 'Str', 'Ply', 'Hdr', 'Xpy', 'Ipt', 'Ist', 'Ixs', 'Ipl', 'Ixa'].every(get)) throw fail('This file is not a LISCAD project, although it ends in .see.' + STOP);
    const h = get('Hdr'), ver = h.length >= 3370 ? view(h).getInt32(0, true) : 0;
    if (ver !== 2401) throw fail(`This .see file was saved by a LISCAD version that this page does not know (${ver || 'unreadable'}).` + XML);
    for (const [n, { data }] of s) {
      if (/^Bitmap\/.*\/Ctrl$/i.test(n)) throw fail('This .see file has a background image placed in it, which cannot be moved to DrukRef23 here. In LISCAD, remove the image, save a copy and add that copy.' + STOP);
      if (data.length > (n === 'SGSs' ? 2 : 0) && !/^(Pnt|Xps|Str|Ply|Hdr|Xpy|wnd|Txt|Des|Grp|sty|sym|SGSs|I[a-z]\w*|Bitmap\/Draw_Order|TIN\/[^/]+\/(Faces|Header))$/.test(n)) throw fail(`This .see file holds a kind of data that this page does not know ("${n}"), so it may contain positions that would be missed.` + XML);
    }
    const warn = [], d = system(h, opt.via), said = d.sig ? d : null; let mine = opt.src || !said && opt.unnamed;
    if (d.isNew) throw fail(`This .see file says it is already DrukRef23 (${d.label}).` + STOP);
    const P = view(get('Pnt')); let live; try { live = pairs(get('Ipt')); } catch { throw fail(DAMAGED); }
    if (get('Pnt').length % 112 || live.some(([n, o]) => o % 112 || o < 0 || o + 112 > P.byteLength || P.getInt32(o + 64, true) !== n)) throw fail(DAMAGED);
    if (!live.length) throw fail('No points were found in this file.' + STOP);
    const why = `This .see file names its projection only as "${d.label}", which cannot be recognised for certain.`;
    if (!said && !mine && opt.confirm) mine = D23.settle(why, live.map(([, o]) => [P.getFloat64(o + 16, true), P.getFloat64(o + 24, true)]), opt, warn, d.label);
    else if (!said) warn.push(`${why} It was treated as ${(mine || D23.DR03).name}${mine ? ', as you chose' : ''}. Check the location shown.`);
    else if (opt.src && opt.src.sig !== said.sig) warn.push(`This .see file says it is in "${said.label}", but you chose "${opt.src.name}", and your choice was used. Choose "Automatic" to use what the file says.`);
    return D23.using(mine || said || D23.DR03, opt, src => run(u8, s, src, warn, live));
  }

  function run(u8, s, src, warn, live) {
    if (src.deg) throw fail('LISCAD files hold eastings and northings, not latitudes and longitudes. Choose the grid they are on.' + STOP);
    const get = n => s.get(n)?.data, V = n => view(get(n)), P = V('Pnt'), X = V('Xps'), S = V('Str'), Y = V('Ply'), Q = V('Xpy'), H = V('Hdr'), b = get('Pnt'), done = new Set(['Pnt', 'Xps', 'Str', 'Ply', 'Hdr']);
    const xy = (v, o) => [v.getFloat64(o, true), v.getFloat64(o + 8, true)], put = (v, o, q) => { v.setFloat64(o, q[0], true); v.setFloat64(o + 8, q[1], true); };
    const boxOf = l => l.reduce((a, q) => [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[0]), Math.max(a[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]).map((v, i) => i < 2 ? Math.floor(v) : Math.ceil(v));
    const getBox = (v, o) => [0, 4, 8, 12].map(i => v.getInt32(o + i, true)), putBox = (v, o, w) => w.forEach((x, i) => v.setInt32(o + 4 * i, x, true)), same = (a, c) => a.every((x, i) => x === c[i]);
    const long = l => { let t = 0; for (let i = 1; i < l.length; i++) t += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return t; };
    const shape = q => { let t = 0; const o = q[0]; for (let i = 0; i < q.length; i++) { const a = q[i], c = q[(i + 1) % q.length]; t += (a[0] - o[0]) * (c[1] - o[1]) - (c[0] - o[0]) * (a[1] - o[1]); } return Math.abs(t) / 2; };

    // read everything that is in use before changing anything
    let lines, parcels, members; const first = new Map();
    try {
      lines = pairs(get('Ist')); parcels = pairs(get('Ipl')); members = new Map(); for (const [n, o] of pairs(get('Ixs'))) if (!first.has(n)) first.set(n, o);
      for (const [n, o] of pairs(get('Ixa'))) { if (Q.getInt32(o, true) !== n) throw 0; if (!members.has(n)) members.set(n, []); members.get(n).push(Q.getInt32(o + 4, true)); }
      if (lines.some(([n, o]) => o % 72 || S.getInt32(o + 24, true) !== n) || parcels.some(([n, o]) => o % 80 || Y.getInt32(o + 24, true) !== n)) throw 0;
    } catch (e) { if (e instanceof RangeError || e === 0) throw fail(DAMAGED); throw e; }

    const now = new Map(), dots = []; let zero = 0, head = null;
    const name = o => `Point ${text(b, o + 91, 16) || P.getInt32(o + 64, true)}`;
    for (const [, o] of live) { const p = xy(P, o + 16), q = D23.must(p[0], p[1], name(o)); head ||= [name(o), p, q]; now.set(o, [p, q]); dots.push(q); if (P.getFloat64(o + 32, true) === 0) zero++; }

    const chain = new Map(), draw = []; let empty = 0;
    for (const [n, o] of lines) {
      const a = [], c = [], at = []; let p = first.get(n) ?? -1;
      while (p >= 0) {
        if (p % 32 || p + 32 > X.byteLength || X.getInt32(p + 16, true) !== n || at.length > X.byteLength / 32) throw fail(`Line ${n} in this file is damaged.${XML}`);
        const e = xy(X, p); a.push(e); c.push(D23.must(e[0], e[1], `A corner of line ${n}`)); at.push(p); p = X.getInt32(p + 28, true);
      }
      const L = S.getFloat64(o, true), kind = S.getUint8(o + 48) & 14;
      if (kind) throw fail(`This .see file has curved lines (line ${n} is one), which cannot be rewritten safely here.${XML}`);
      if (!a.length) { if (L) throw fail(`Line ${n} in this file is damaged.${XML}`); empty++; continue; }
      if (Math.abs(long(a) - L) > Math.max(.002, L * 1e-5) || !same(getBox(S, o + 28), boxOf(a))) throw fail(`Line ${n} has a length or extent that does not match its points, so it may not be a straight line.${XML}`);
      chain.set(n, { a, c, at, o }); draw.push(c);
    }

    const rings = []; let scaled = 0;
    for (const [n, o] of parcels) {
      const own = members.get(n) || [], label = text(get('Ply'), o + 64, 14), p = xy(Y, o), a0 = Y.getFloat64(o + 16, true), l = own.map(i => chain.get(Math.abs(i)));
      if (!l.length || l.some(x => !x)) throw fail(`Parcel ${label || n} uses a line that is not in the file.${XML}`);
      const order = [], left = l.slice(1), meet = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < .001;   // the lines in the order they join, each forwards or backwards
      let end = l[0].a.at(-1); order.push([l[0], false]);
      if (left.length && !left.some(x => meet(x.a[0], end) || meet(x.a.at(-1), end))) { order[0][1] = true; end = l[0].a[0]; }
      while (left.length) { let i = left.findIndex(x => meet(x.a[0], end) || meet(x.a.at(-1), end)); if (i < 0) i = 0; const x = left.splice(i, 1)[0], back = !meet(x.a[0], end); order.push([x, back]); end = back ? x.a[0] : x.a.at(-1); }
      const ring = k => order.flatMap(([x, back]) => (back ? [...x[k]].reverse() : x[k]).slice(0, -1)), wide = k => boxOf(l.flatMap(x => x[k]));
      const exact = Math.abs(shape(ring('a')) - a0) <= Math.max(.005, a0 * 1e-5), k = exact ? 1 : D23.areaScale(...l[0].a[0]), q = D23.convert(...p);
      if (!q || !k) throw fail(`The label of parcel ${label || n} (${p.join(', ')}) is outside the area that can be converted.${XML}`);
      if (!exact) scaled++;
      rings.push({ o, q, a: exact ? shape(ring('c')) : a0 * k, box: wide('c'), ring: ring('c'), show: [label || `Parcel ${n}`, a0] });
    }

    const texts = []; if (get('Txt')?.length) { const T = V('Txt'); let o = 0; while (o + 72 <= T.byteLength) { const n = T.getInt16(o + 50, true); if (n < 0) throw fail(DAMAGED); texts.push([T, o, xy(T, o)]); o += 72 + n; } if (o !== T.byteLength) throw fail(DAMAGED); done.add('Txt'); }
    const placed = texts.map(([T, o, p]) => [T, o, D23.must(p[0], p[1], 'A text')]);

    const faces = []; let surfaces = 0;
    for (const n of s.keys()) if (/^TIN\/.*\/Faces$/.test(n) && get(n).length) {
      const F = V(n); if (F.byteLength % 44) throw fail(DAMAGED); surfaces++; done.add(n);
      for (let o = 0; o < F.byteLength; o += 44) {
        if (F.getInt32(o, true) === -1) continue;
        // a model can still use points that were deleted from the drawing: they move with it. LISCAD's box may be a little wider than the points
        const three = [0, 4, 8].map(i => { const q = F.getInt32(o + i, true); if (q < 0 || q % 112 || q + 112 > P.byteLength) return null; if (!now.has(q)) { const p = xy(P, q + 16), c = D23.convert(...p); if (!c) return null; now.set(q, [p, c]); } return now.get(q); });
        const w = getBox(F, o + 24), old = three.every(Boolean) && boxOf(three.map(t => t[0]));
        if (!old || three.some(([p]) => p[0] < w[0] - .01 || p[0] > w[2] + .01 || p[1] < w[1] - .01 || p[1] > w[3] + .01) || old.some((v, i) => Math.abs(v - w[i]) > 3)) throw fail(`The terrain model "${n.split('/')[1]}" does not match the points in this file. In LISCAD, delete or rebuild it, save a copy and add that copy.` + STOP);
        faces.push([F, o + 24, boxOf(three.map(t => t[1])).map((v, i) => i < 2 ? v - Math.max(0, old[i] - w[i]) : v + Math.max(0, w[i] - old[i]))]);
      }
    }

    // write
    for (const [o, [, q]] of now) put(P, o + 16, q);
    for (const { c, at, o } of chain.values()) { at.forEach((p, i) => put(X, p, c[i])); S.setFloat64(o, long(c), true); putBox(S, o + 28, boxOf(c)); }
    let held = 0; for (const r of rings) { put(Y, r.o, r.q); if (D23.holds(src, r.show[1], r.a)) held++; else Y.setFloat64(r.o + 16, r.a, true); putBox(Y, r.o + 28, r.box); }
    for (const f of placed) put(...f);
    for (const f of faces) putBox(...f);
    const all = boxOf(dots); putBox(H, 684, all);
    if (get('wnd')) { const W = V('wnd'); for (let o = 33; o + 16 <= W.byteLength; o += 230) { const p = xy(W, o); put(W, o, D23.convert(...p) || [(all[0] + all[2]) / 2, (all[1] + all[3]) / 2]); } done.add('wnd'); }
    const h = get('Hdr'); for (let i = 0; i < BLOCK.length / 2; i++) h[AT + i] = parseInt(BLOCK.substr(2 * i, 2), 16); h[KIND] = 32; h[KIND + 1] = 1; h[KIND + 2] = 0;
    const out = u8.slice(); for (const n of done) write(out, s.get(n));

    const notes = [`The projection saved in the file is now "${LABEL}", LISCAD's settings for DrukRef23 / BNG2023. You do not need to set it again.`, 'Codes, styles, groups, descriptions and heights were kept as they were.'];
    if (texts.length) notes.push(`${texts.length} texts were moved with the data.`);
    if (surfaces) notes.push(`${surfaces} terrain model${surfaces > 1 ? 's were' : ' was'} kept and moved with the points.`);
    if (empty) warn.push(`${empty} lines in the original have no points. They were left as they were.`);
    if (zero) warn.push(`${zero} points already had a height of exactly 0 in the original. Do not use them for levels or contours.`);
    if (held) warn.push(D23.holdWarn(held));
    if (scaled) warn.push(`${scaled} parcel areas do not match their straight outlines, so they were adjusted by the grid scale instead of recalculated.`);
    warn.push('Open the converted file in LISCAD and check it before you save over or delete the original.');
    warn.push(...D23.about(src, head[1]).warn);
    return { from: src, data: out, notes, warn, draw, dots, held, areas: rings.map(r => D23.sized(...r.show, r.a, () => [r.ring])), first: head, counts: [['Points', live.length], ['Lines', lines.length], ['Parcels', parcels.length]].filter(c => c[1]) };
  }
  return { isSee, convert, open, pairs, system };
})();
