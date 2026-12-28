/* AutoCAD drawings, the way back: a finished DXF is written as DWG, by dwg/acadts.js (acad-ts 3.11.0 with small repairs).
   In the page this file runs as a Web Worker, one for each drawing. */
globalThis.D23DwgOut = (() => {
  /** Puts right what the reader of acad-ts gets wrong, and leaves out what its writer gets wrong. */
  function repair(doc) {
    const T = AcadTs;
    for (const b of doc.blockRecords) {
      if (b.flags) { b.units = b.flags; b.flags = 0; }                                                   // a block's unit was taken for its flags: 4 (mm) then means "outside drawing", and its contents are lost
      for (const e of b.entities) if ('clipType' in e && e.clipBoundaryVertices) e.clipType = e.clipBoundaryVertices.length > 2 ? T.ClipType.Polygonal : T.ClipType.Rectangular;
    }
    const all = [...doc.getCadObjects()], seen = new Set(all); for (const b of doc.blockRecords) for (const e of b.entities) for (const x of e.attributes || []) if (!seen.has(x)) all.push(x);     // the attributes of a placed block are not in the list
    for (const o of all) {
      if (/^ATT(DEF|RIB)$/.test(o.objectName)) { o.isReallyLocked ||= !!o.version; o.version = 0; if (!o.attributeType) o.attributeType = 1; }                    // the locked mark was taken for a version, and the type was left empty
      if (o.objectName === 'DIMENSION') {
        o.lineSpacingFactor ||= 1;
        if (o.subclassMarker === 'AcDbAlignedDimension') { const p = o.firstPoint, q = o.secondPoint, n = o.normal, d = [q.x - p.x, q.y - p.y, q.z - p.z], h = d[0] * n.x + d[1] * n.y + d[2] * n.z, L = Math.hypot(d[0] - h * n.x, d[1] - h * n.y, d[2] - h * n.z); Object.defineProperty(o, 'measurement', { value: L }); }      // measured in the plane of the dimension, as AutoCAD does, not through the heights
      }
      const a = o.objectName === 'MTEXT' && o.alignmentPoint; if (a) { const L = Math.hypot(a.x, a.y, a.z); o.alignmentPoint = L ? new T.XYZ(a.x / L, a.y / L, a.z / L) : new T.XYZ(1, 0, 0); }   // a text's direction must be exactly 1 long; a text without one is a straight one
    }
    // two kinds of hidden record are written wrongly, and AutoCAD then refuses the whole drawing: the link between a dimension and its line, and the sizes of an attribute at other scales
    const seenDicts = new Set(), clean = d => {
      if (!d?.entryNames || seenDicts.has(d)) return; seenDicts.add(d);
      for (const n of [...d.entryNames]) { const o = d.get(n); if (/^(DIMASSOC|ACDB_MTEXTATTRIBUTEOBJECTCONTEXTDATA_CLASS)$/.test(o?.objectName)) d.remove(n); else clean(o); }
    };
    clean(doc.rootDictionary); for (const o of all) clean(o.entryNames ? o : o.xDictionary);
  }
  /** DXF bytes to DWG bytes, in the drawing's own version (R2000 at the lowest; 2010 for 2007, which is written wrongly), or in the version asked for. */
  function write(dxf, version) {
    const T = AcadTs, V = T.ACadVersion, doc = T.DxfReader.readFromStream(dxf, () => { }), v = version ? V[version] : doc.header.version === V.AC1021 ? V.AC1024 : Math.max(doc.header.version, V.AC1015);
    repair(doc); doc.header.version = v; return T.DwgWriter.writeToBuffer(doc, null, () => { });
  }
  /** The objects of a DXF by their handle: type, number of positions, and the positions added up. */
  function list(u) {
    const m = new Map(), dec = new TextDecoder('latin1'); let owner = null;
    D23Dxf.walk(u, (r, sec) => {
      if (sec !== 'ENTITIES' && sec !== 'BLOCKS' || /^(SECTION|ENDSEC|BLOCK|ENDBLK|SEQEND)$/.test(r.type)) return;
      const one = /^(MTEXT|HATCH|LEADER|MULTILEADER|DIMENSION|VIEWPORT|OLE2FRAME|WIPEOUT|IMAGE|SPLINE|ACAD_TABLE|ACAD_PROXY_ENTITY|3DSOLID|REGION|BODY|SURFACE)$/.test(r.type);      // these can be written in more than one correct way: only the first position counts
      let h = '', n = 0, x = 0, y = 0;
      for (let i = 0; i < r.c.length; i++) {
        const c = r.c[i]; if (c >= 1000 || c === 101) break;
        if (c === 5 && !h) { h = dec.decode(u.subarray(r.s[i], r.e[i])).trim().toUpperCase().replace(/^0+(?=.)/, ''); continue; }
        if (c !== 10 && c !== 20 && (one || c !== 11 && c !== 21)) continue;
        const v = Number(dec.decode(u.subarray(r.s[i], r.e[i]))); if (c < 20) { x += v; n++; } else { y += v; if (one) break; }
      }
      if (r.type === 'VERTEX') { if (owner) { owner.n++; owner.x += x; owner.y += y; } return; }
      const o = { t: r.type, n, x, y }; owner = r.type === 'POLYLINE' ? o : null; if (h) m.set(h, o);
    });
    return m;
  }
  /** Compares the new DWG, read back by the other reader, with the DXF it was made from. '' when every object is there and in its place. */
  function check(dxf, back) {
    const A = list(dxf), B = list(back), near = (p, q, n) => Math.abs(p - q) <= 1e-5 * Math.max(1, n) + 1e-10 * Math.abs(p); let gone = 0, moved = 0, eg = '';
    for (const [h, a] of A) {
      const b = B.get(h); if (!b || b.t !== a.t) { gone++; eg ||= `${a.t} ${h}`; }
      else if (b.n !== a.n || !near(a.x, b.x, a.n) || !near(a.y, b.y, a.n)) { moved++; eg ||= `${a.t} ${h}: ${a.n} ${a.x} ${a.y} / ${b.n} ${b.x} ${b.y}`; }
    }
    return gone || moved ? `${gone} missing, ${moved} different, first ${eg}` : '';
  }
  return { write, check };
})();

if (typeof importScripts === 'function') {
  onmessage = async ({ data: u }) => {
    let loaded = false;
    try {
      importScripts('lock.js', 'dxf.js', 'dwg/dwgdxf.js', 'dwg/acadts.js');
      const r = await fetch('dwg/dwgdxf_bg.wasm'); if (!r.ok) throw new Error('not found');
      await DwgDxf.init({ module_or_path: await r.arrayBuffer() }); loaded = true; D23Lock();
      const dwg = D23DwgOut.write(u), bad = D23DwgOut.check(u, DwgDxf.convertDwgToDxf(dwg)); if (bad) throw new Error('not the same: ' + bad);
      postMessage({ dwg }, [dwg.buffer]);
    } catch (e) { postMessage({ error: String(e?.message ?? e), loaded }); }
  };
}
