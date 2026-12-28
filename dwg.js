/* AutoCAD drawings (DWG). Step 1 of 3: the drawing is turned into DXF here, step 2 is the normal DXF conversion in dxf.js, step 3 writes a DWG again in dwgout.js.
   The reading is done by dwg/dwgdxf.js (dwgdxf 2.1.1, built on acadrust). In the page this file runs as a Web Worker, one for
   each drawing, so a drawing that crashes the reader cannot disturb the next one. Tests load it directly. */
globalThis.D23Dwg = (() => {
  const low = (u, a, b) => { let s = ''; for (; a < b; a++) s += String.fromCharCode(u[a]); return s.trim(); };
  const UNKNOWN = /^\$DIM(ALT)?MZ[FS]$/, INHERIT = [6, 62, 420, 48, 370];

  /** Small repairs to the reader's DXF: settings AutoCAD does not know are left out, and the points of a polyline get its line type and colour. */
  function tidy(u) {
    const edits = [], next = p => { if (u[p] === 13) p++; if (u[p] === 10) p++; return p; };
    const start = s => { let p = s - 1; if (u[p] === 10 && u[p - 1] === 13) p--; while (p > 0 && u[p - 1] !== 10 && u[p - 1] !== 13) p--; return p; };   // of the pair whose value begins at s
    const eol = u[u.indexOf(10) - 1] === 13 ? '\r\n' : '\n'; let line = null, header = false;
    D23Dxf.records(u, r => {
      const end = r.c.findIndex(c => c >= 1000), own = c => { const i = r.c.indexOf(c); return i >= 0 && (end < 0 || i < end) ? i : -1; };
      if (r.type === 'SECTION' && !header && low(u, r.s[0], r.e[0]) === 'HEADER') {
        header = true;
        for (let i = 1; i < r.c.length; i++) if (r.c[i] === 9 && UNKNOWN.test(low(u, r.s[i], r.e[i]))) { let j = i + 1; while (j < r.c.length && r.c[j] !== 9) j++; edits.push([start(r.s[i]), next(r.e[j - 1]), '']); }
      }
      if (r.type === 'POLYLINE') line = INHERIT.map(c => { const i = own(c); return i < 0 ? null : [c, low(u, r.s[i], r.e[i])]; }).filter(Boolean);
      else if (r.type === 'VERTEX' || r.type === 'SEQEND') {
        const at = own(8), t = at < 0 || !line ? '' : line.filter(([c]) => own(c) < 0).map(([c, v]) => String(c).padStart(3) + eol + v + eol).join('');
        if (t) { const p = next(r.e[at]); edits.push([p, p, t]); } if (r.type === 'SEQEND') line = null;
      } else line = null;
    });
    if (!edits.length) return u;
    const out = new Uint8Array(u.length + edits.reduce((n, [a, b, t]) => n + t.length - (b - a), 0)); let at = 0, p = 0;
    for (const [a, b, t] of edits) { out.set(u.subarray(p, a), at); at += a - p; for (let i = 0; i < t.length; i++) out[at++] = t.charCodeAt(i); p = b; }
    out.set(u.subarray(p), at); return out;
  }

  /** Is this a DWG, whatever its name? */
  const isDwg = u => /^AC1\d\d\d$/.test(low(u, 0, 6));
  /** Why this file cannot be read, or ''. */
  const refuse = u => {
    const v = low(u, 0, 6); if (/^AC10(12|14|15|18|21|24|27|32)$/.test(v)) return '';
    return /^(AC|MC)\d/.test(v) ? 'This DWG was saved by a very old or a newer, unknown version of AutoCAD. In AutoCAD, save it as DXF, then add the .dxf file. Nothing was converted.' : 'This is not a DWG drawing, or it is damaged. Open it in your CAD software, save it again and retry. Nothing was converted.';
  };
  return { tidy, isDwg, refuse };
})();

if (typeof importScripts === 'function') {
  onmessage = async ({ data: u }) => {
    let loaded = false;
    try {
      importScripts('lock.js', 'dxf.js', 'dwg/dwgdxf.js');
      const r = await fetch('dwg/dwgdxf_bg.wasm'); if (!r.ok) throw new Error('not found');
      await DwgDxf.init({ module_or_path: await r.arrayBuffer() }); loaded = true; D23Lock();
      const dxf = D23Dwg.tidy(DwgDxf.convertDwgToDxf(u)); postMessage({ dxf }, [dxf.buffer]);
    } catch (e) { postMessage({ error: String(e?.message ?? e), loaded }); }
  };
}
