/* Thin layer over GDAL (gdal/gdal3WebAssembly.js, from gdal3.js 2.8.1) for GeoDatabase, GeoPackage and raster files.
   In the page it runs as a Web Worker, so the page stays usable. Tests load it directly.
   It only runs GDAL commands: the DrukRef rules and checks are in gis.js. */
globalThis.D23Engine = async ({ CModule, wasm, data, gsb }) => {
  let log = [];
  const M = { wasmBinary: wasm, getPreloadedPackage: () => data, locateFile: f => f, print: t => log.push(t), printErr: t => log.push(t),
    preRun: [({ ENV }) => Object.assign(ENV, { PROJ_LIB: '/usr/share/proj', PROJ_DATA: '/usr/share/proj', GDAL_DATA: '/usr/share/gdal', GDAL_NUM_THREADS: '0', CPL_LOG_ERRORS: 'ON', PROJ_NETWORK: 'OFF' })] };
  await CModule(M);
  const FS = M.FS, call = (n, ret, ...a) => M.ccall(n, ret, a.map(x => typeof x === 'string' ? 'string' : 'number'), a);
  call('GDALAllRegister', null);
  FS.mkdirTree('/grid'); FS.writeFile('/grid/d03tod23.gsb', gsb);

  const text = s => { const n = M.lengthBytesUTF8(s) + 1, p = M._malloc(n); M.stringToUTF8(s, p, n); return p; };
  function argv(list) {
    const p = M._malloc((list.length + 1) * 4), all = list.map(text);
    all.forEach((q, i) => M.setValue(p + i * 4, q, '*')); M.setValue(p + list.length * 4, 0, '*');
    return { p, free() { all.forEach(q => M._free(q)); M._free(p); } };
  }
  const RASTER = 2, VECTOR = 4;
  function open(path, flags) {
    log = []; call('CPLErrorReset', null);
    const ds = call('GDALOpenEx', 'number', path, flags | 0x40, 0, 0, 0);
    if (!ds) throw new Error(log.join(' ') || 'could not open');
    return ds;
  }
  function info(path, flags, fn, args) {
    const ds = open(path, flags), a = argv(args), o = call(fn + 'OptionsNew', 'number', a.p, 0);
    try { return JSON.parse(call(fn, 'string', ds, o)); } finally { call(fn + 'OptionsFree', null, o); a.free(); call('GDALClose', null, ds); }
  }
  /** Runs one GDAL command. Any GDAL error fails it, even when an output file was made. */
  function run(fn, optNew, optFree, flags, dst, src, args, viaList) {
    const ds = open(src, flags), a = argv(args), o = call(optNew, 'number', a.p, 0), l = M._malloc(4), use = M._malloc(4);
    M.setValue(l, ds, '*'); M.setValue(use, 0, 'i32');
    let out = 0;
    try {
      if (!o) throw new Error(log.join(' ') || 'the options were refused');
      out = viaList ? call(fn, 'number', dst, 0, 1, l, o, use) : call(fn, 'number', dst, ds, o, use);
    } finally { if (out) call('GDALClose', null, out); if (o) call(optFree, null, o); a.free(); M._free(l); M._free(use); call('GDALClose', null, ds); }
    // Code 11341 is newer than this engine's list of codes. The full definition is passed in, so that one message is harmless.
    const bad = log.filter(t => /^ERROR|FAILURE/i.test(t) && !/proj_create_from_database: crs not found/.test(t));
    if (!out || bad.length) throw new Error(bad.join(' ') || log.join(' ') || 'nothing was written');
    return log;
  }
  const walk = (dir, rel = '') => FS.readdir(dir).filter(n => n !== '.' && n !== '..').flatMap(n => { const p = dir + '/' + n; return FS.isDir(FS.stat(p).mode) ? walk(p, rel + n + '/') : [[rel + n, p]]; });
  const drop = p => { if (!FS.analyzePath(p).exists) return; if (FS.isDir(FS.stat(p).mode)) { FS.readdir(p).forEach(n => n !== '.' && n !== '..' && drop(p + '/' + n)); FS.rmdir(p); } else FS.unlink(p); };
  function srs(def) {
    const h = call('OSRNewSpatialReference', 'number', 0); log = [];
    if (call('OSRSetFromUserInput', 'number', h, def)) { call('OSRDestroySpatialReference', null, h); throw new Error('unknown coordinate system'); }
    call('OSRSetAxisMappingStrategy', null, h, 0);           // x is always easting or longitude
    return h;
  }
  return {
    /** The full description of an EPSG code or any other definition GDAL accepts. */
    wkt(def) {
      const h = srs(def), l = M._malloc(4);
      try { call('OSRExportToWkt', 'number', h, l); return M.UTF8ToString(M.getValue(l, '*')); } finally { M._free(l); call('OSRDestroySpatialReference', null, h); }
    },
    /** [x, y, x, y, ...] in `def` to WGS 84 longitude and latitude in degrees. A point that fails gives NaN. Heights (z) are optional; between old datums they move a point by centimetres. */
    points(def, xy, z) {
      const n = xy.length / 2, a = srs(def), b = srs('+proj=longlat +datum=WGS84 +no_defs'), p = M._malloc(n * 24 + 8), out = new Float64Array(n * 2); log = [];
      const t = call('OCTNewCoordinateTransformation', 'number', a, b);
      try {
        if (!t) throw new Error('no transformation to WGS 84 was found');
        for (let i = 0; i < n; i++) { M.setValue(p + i * 8, xy[2 * i], 'double'); M.setValue(p + (n + i) * 8, xy[2 * i + 1], 'double'); M.setValue(p + (2 * n + i) * 8, z?.[i] || 0, 'double'); }
        call('OCTTransform', 'number', t, n, p, p + n * 8, p + n * 16);
        for (let i = 0; i < n; i++) { const x = M.getValue(p + i * 8, 'double'), y = M.getValue(p + (n + i) * 8, 'double'), ok = Math.abs(x) <= 360 && Math.abs(y) <= 90; out[2 * i] = ok ? x : NaN; out[2 * i + 1] = ok ? y : NaN; }
        return out;
      } finally { M._free(p); if (t) call('OCTDestroyCoordinateTransformation', null, t); call('OSRDestroySpatialReference', null, a); call('OSRDestroySpatialReference', null, b); }
    },
    put(files) { for (const [p, b] of files) { FS.mkdirTree(p.replace(/\/[^/]*$/, '')); FS.writeFile(p, b, { canOwn: true }); } },
    vectorInfo: p => info(p, VECTOR, 'GDALVectorInfo', ['-json', '-so', '-al']),
    rasterInfo: (p, more = []) => info(p, RASTER, 'GDALInfo', ['-json', ...more]),
    hasRaster(p) { try { call('GDALClose', null, open(p, RASTER)); return true; } catch { return false; } },
    vector: (dst, src, args) => run('GDALVectorTranslate', 'GDALVectorTranslateOptionsNew', 'GDALVectorTranslateOptionsFree', VECTOR, dst, src, args, true),
    warp: (dst, src, args) => run('GDALWarp', 'GDALWarpAppOptionsNew', 'GDALWarpAppOptionsFree', RASTER, dst, src, args, true),
    picture: (dst, src, args) => run('GDALTranslate', 'GDALTranslateOptionsNew', 'GDALTranslateOptionsFree', RASTER, dst, src, args, false),
    read: p => FS.isDir(FS.stat(p).mode) ? walk(p).map(([n, q]) => [n, FS.readFile(q)]) : [['', FS.readFile(p)]],
    drop,
  };
};

if (typeof importScripts === 'function') {
  let engine = null;
  const SIZE = { 'gdal/gdal3WebAssembly.wasm': 28219835, 'gdal/gdal-data.bin': 11595145 }, ALL = Object.values(SIZE).reduce((a, b) => a + b);
  let got = 0;
  async function get(url) {
    const u = new Uint8Array(SIZE[url]), parts = url === 'gdal/gdal3WebAssembly.wasm' ? ['gdal/gdal3WebAssembly.part1.bin', 'gdal/gdal3WebAssembly.part2.bin'] : [url]; let at = 0;
    for (const p of parts) { const r = await fetch(p); if (!r.ok) throw new Error('The map engine could not be downloaded.'); const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; u.set(value, at); at += value.length; got += value.length; postMessage({ progress: got / ALL }); } }
    if (at !== u.length) throw new Error('The map engine did not download fully.');
    return u;
  }
  onmessage = async ({ data: { id, op, args } }) => {
    try {
      let r;
      if (op === 'init') {
        importScripts('lock.js', 'gdal/gdal3WebAssembly.js');
        const [wasm, data] = await Promise.all(Object.keys(SIZE).map(get));
        engine = await D23Engine({ CModule, wasm, data: data.buffer, gsb: args[0] }); D23Lock();
      } else r = engine[op](...args);
      postMessage({ id, ok: r ?? null }, op === 'read' ? r.map(f => f[1].buffer) : []);
    } catch (e) { postMessage({ id, error: String(e?.message ?? e), dead: e instanceof WebAssembly.RuntimeError || /abort|memory/i.test(String(e)) }); }
  };
}
