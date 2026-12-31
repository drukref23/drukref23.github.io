/* GeoDatabase, GeoPackage and raster conversion. GDAL (engine.js) does the work with the same steps as core.js,
   then every vertex drawn is compared with core.js, which was written separately.
   Same rule as the other files: if anything cannot be converted, the whole file fails.
   `gdal(op, ...args)` runs one engine operation and returns a promise. */
globalThis.D23Gis = gdal => {
  const fail = m => { const x = new Error(m); x.plain = true; return x; };
  const RAD = Math.PI / 180, OLD = '+proj=tmerc +lat_0=0 +lon_0=90 +k=1 +x_0=250000 +y_0=0 +ellps=GRS80 +units=m +no_defs';
  const NEW = 'PROJCS["DrukRef23 / BNG2023",GEOGCS["DrukRef23",DATUM["National_Reference_Frame_of_Bhutan_2023",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",27.5],PARAMETER["central_meridian",90],PARAMETER["standard_parallel_1",27.65],PARAMETER["standard_parallel_2",26.9],PARAMETER["false_easting",500000],PARAMETER["false_northing",200000],UNIT["metre",1],AXIS["Easting",EAST],AXIS["Northing",NORTH],AUTHORITY["EPSG","11341"]]';
  // For systems on another datum: the same target with its official link to WGS 84, so that PROJ includes the datum change
  const LINKED = NEW.replace('298.257222101]]', '298.257222101],TOWGS84[0,0,0,0,0,0,0]]');
  /** GDAL options that convert from system s. */
  const how = s => s.inv ? ['-s_srs', s.deg ? '+proj=longlat +ellps=GRS80 +no_defs' : OLD, '-t_srs', NEW, '-ct', `+proj=pipeline ${s.pipe}${s.grid ? ' +step +proj=hgridshift +grids=/grid/d03tod23.gsb' : ''} +step +proj=lcc +lat_1=27.65 +lat_2=26.9 +lat_0=27.5 +lon_0=90 +x_0=500000 +y_0=200000 +ellps=GRS80`] : ['-s_srs', s.def, '-t_srs', LINKED];

  /** Positions from the map engine for a system core.js cannot calculate, as a stand-in system that plays them back in order. */
  async function played(s, xy, z) {
    let ll; try { ll = await gdal('points', s.def, xy, z); } catch (e) { if (e?.plain) throw e; throw fail(`"${s.name}" could not be converted by the map engine. Nothing was converted.`); }
    let i = 0;
    return { ...s, inv(x, y) { if (xy[2 * i] !== x || xy[2 * i + 1] !== y) throw new Error('positions out of order'); const g = [ll[2 * i + 1] * RAD, ll[2 * i] * RAD]; i++; return g; } };
  }
  /** DrukRef23 coordinates of a list of points in system s (null where a point cannot be converted). */
  async function many(s, pts) { const t = s.inv ? s : await played(s, pts.flatMap(p => [p[0], p[1]]), pts.map(p => p[2] || 0)); return pts.map(p => { const q = D23.convert(p[0], p[1], t); if (q) q.old = [p[0], p[1]]; return q; }); }
  /** Runs an XML, shapefile or CSV conversion. When the map engine is needed, the first pass collects the coordinates and the second uses the answers. */
  async function simple(f, opt) {
    let s = null; const xy = [], first = f({ ...opt, wrap: x => { s = x; return { ...x, inv: (a, b) => { xy.push(a, b); return [27.5 * RAD, 90 * RAD]; } }; } });
    if (!s) return first;
    const t = await played(s, xy); return f({ ...opt, wrap: () => t });
  }
  /** Reads what a viewer typed as "another system": an EPSG code, or the text of a .prj file. */
  async function custom(text, via) {
    const t = text.trim(), code = /^(?:EPSG\s*:?\s*)?(\d{4,6})$/i.exec(t)?.[1];
    if (!code && !/\w\s*\[/.test(t)) throw fail('Enter an EPSG code, such as 24345, or paste the text of a .prj file.');
    if (code === '11341') throw fail('EPSG:11341 is DrukRef23 / BNG2023 itself.');
    if (code && D23.LIST[code]) return D23.source(code, via);
    let wkt = t; try { wkt = await gdal('wkt', code ? 'EPSG:' + code : t); } catch (e) { if (e?.plain) throw e; throw fail(code ? `EPSG:${code} was not found. Check the code.` : 'This text is not a coordinate system that can be read.'); }
    const s = D23.describe(wkt, via);
    if (s?.isNew) throw fail('This is DrukRef23 / BNG2023 itself.');
    if (!s || s.bad) throw fail('This is not a map projection or latitude and longitude.');
    return s;
  }
  const list = a => a.length > 4 ? `${a.slice(0, 4).join(', ')} and ${a.length - 4} more` : a.join(', ');
  const inBhutan = b => b[0] > 300000 && b[2] < 720000 && b[1] > 80000 && b[3] < 350000;
  const measured = f => /area|acre|perim|length|^leng|east|north|^x$|^y$|_x$|_y$|coord/i.test(f);
  function reason(e, what) {
    const t = String(e?.message ?? e);
    if (e?.plain) return e;
    if (/memory|abort|unreachable/i.test(t)) return fail(`${what} needs more memory than a web page can use. Use the desktop tool for this one. Nothing was converted.`);
    if (/reproject|transform|outside of grid|grid/i.test(t)) return fail(`${what} has coordinates that cannot be converted, because they are outside the official shift grid or not in this system. Nothing was converted.`);
    if (/not recognized|could not open|Cannot open|No such file/i.test(t)) return fail(`${what} could not be opened. It may be damaged, incomplete or an older format. Nothing was converted.`);
    return fail(`${what} could not be converted (${t.replace(/\s+/g, ' ').slice(0, 220)}). Nothing was converted.`);
  }
  let job = 0;

  // ---- GeoDatabase and GeoPackage ----------------------------------------
  /** files: [[name inside the .gdb, bytes]], or [['', bytes]] for a GeoPackage */
  async function vector(kind, files, stem, opt = {}) {
    const gdb = kind === 'gdb', what = gdb ? 'This GeoDatabase' : 'This GeoPackage', dir = '/job' + ++job, src = `${dir}/in.${kind}`, dst = `${dir}/out.${kind}`, name = `${stem}.${kind}`;
    try {
      await gdal('put', files.map(([n, b]) => [n ? `${src}/${n}` : src, b]));
      let info;
      try { info = await gdal('vectorInfo', src); } catch (e) { if (!gdb && await gdal('hasRaster', src)) throw fail('This GeoPackage holds only pictures (raster tiles). Export them to GeoTIFF first. Nothing was converted.'); throw e; }
      const warn = [], notes = [], layers = info.layers.map(l => { const g = l.geometryFields?.[0], d = g ? D23.describe(g.coordinateSystem?.wkt, opt.via) : null; return { src: d && !d.isNew ? d : opt.src || opt.unnamed || D23.DR03, name: l.name, n: l.featureCount, type: g?.type, ext: g?.extent, fields: (l.fields || []).map(f => f.name), sys: !g ? null : !d ? '' : d.isNew ? 'new' : d.bad ? 'bad' : 'known' }; });
      const spatial = layers.filter(l => l.sys !== null), kept = spatial.filter(l => l.sys === 'new'), other = spatial.filter(l => l.sys === 'bad'), clash = opt.src ? spatial.filter(l => l.sys === 'known' && l.src.sig !== opt.src.sig && (opt.src.inv || l.src.inv)) : [], unsure = spatial.filter(l => l.sys === '');
      if (!spatial.length) throw fail(`${what} has no map layers. Nothing was converted.`);
      if (kept.length === spatial.length) throw fail(`${what} says it is already in DrukRef23. Nothing was converted.`);
      if (other.length) throw fail(`These layers are not on a map projection or latitude and longitude: ${list(other.map(l => `${l.name} (${l.src.name})`))}. Remove them first. Nothing was converted.`);
      if (clash.length) throw fail(`You chose "${opt.src.name}", but these layers say something else: ${list(clash.map(l => `${l.name} (${l.src.name})`))}. Choose "Automatic" to use what each layer says. Nothing was converted.`);
      if (kept.length) warn.push(`${kept.length} layers say they are already in DrukRef23 and were copied unchanged: ${list(kept.map(l => l.name))}.`);
      const lost = kept.filter(l => l.n && l.ext && !inBhutan(l.ext));
      if (lost.length) warn.push(`These layers are labelled DrukRef23 but lie outside Bhutan, so they were probably converted twice before: ${list(lost.map(l => l.name))}. Do not use them. Convert their originals instead.`);
      const mine = opt.src || opt.unnamed, blank = unsure.filter(l => l.n);
      if (blank.length && !mine && opt.confirm) {
        const pts = [];
        for (const l of blank) {                             // some vertices of each layer that does not name its system
          const f = dir + '/s.json'; await gdal('vector', f, src, ['-f', 'GeoJSON', '-limit', '400', '-select', '', ...(/curve|circular|surface/i.test(l.type) && !/polyhedral/i.test(l.type) ? ['-nlt', /polygon|surface/i.test(l.type) ? 'MULTIPOLYGON' : 'MULTILINESTRING'] : []), l.name]);
          const t = JSON.parse(new TextDecoder().decode((await gdal('read', f))[0][1])); await gdal('drop', f);
          const down = c => { if (typeof c?.[0] === 'number') pts.push([c[0], c[1]]); else c?.forEach(down); }; t.features.forEach(x => (x.geometry?.geometries || [x.geometry]).forEach(g => down(g?.coordinates)));
        }
        const s = D23.settle(`${blank.length === spatial.length ? what : 'Part of ' + what.replace('This', 'this')} does not name its projection. Layers: ${list(blank.map(l => l.name))}.`, pts, opt, warn, blank.map(l => l.name).join(' '));
        unsure.forEach(l => { l.src = s; });
      } else if (unsure.length) warn.push(`These layers do not name their projection and were treated as ${unsure[0].src.name}${mine ? ', as you chose' : ''}: ${list(unsure.map(l => l.name))}. Check the location shown.`);

      const from = [...new Map(spatial.filter(l => l.sys !== 'new').map(l => [l.src.sig, l.src])).values()], unlike = from.length > 1;
      if (unlike) notes.push(`The layers were in different systems: ${list(from.map(s => s.name))}. Each was converted from its own.`);
      const group = new Map(); (info.rootGroup?.groups || []).forEach(g => (g.layerNames || []).forEach(n => group.set(n, g.name)));
      const curved = spatial.filter(l => /curve|circular|surface/i.test(l.type) && !/polyhedral/i.test(l.type));
      const base = ['-f', gdb ? 'OpenFileGDB' : 'GPKG', '-gt', '65536'];
      const make = async extra => {
        await gdal('drop', dst);
        if (!group.size && !kept.length && !unlike && spatial.every(l => l.n)) return void await gdal('vector', dst, src, [...base, ...extra, ...how(from[0])]);
        let first = true;                                   // one layer at a time: feature datasets, DrukRef23 layers and empty layers (which GDAL cannot convert) need their own options
        for (const l of layers) {
          await gdal('vector', dst, src, [...base, ...extra, ...(first ? [] : ['-update']), ...(group.has(l.name) ? ['-lco', 'FEATURE_DATASET=' + group.get(l.name)] : []), '-nln', l.name, ...(l.sys === null || l.sys === 'new' ? [] : l.n ? how(l.src) : ['-a_srs', NEW]), l.name]);
          first = false;
        }
      };
      try { await make([]); } catch (e) {
        if (/reproject|transform|memory|abort/i.test(String(e?.message))) throw e;
        await make(['-unsetFid']); warn.push('The original record numbers (OBJECTID) could not be kept, so new ones were given. Check anything that links to them.');
      }

      // check the result: same layers, same records, and coordinates against core.js
      const after = await gdal('vectorInfo', dst), found = new Map(after.layers.map(l => [l.name, l]));
      for (const l of layers) { const m = found.get(l.name); if (!m || m.featureCount !== l.n) throw fail(`Layer ${l.name} did not copy completely (${m ? m.featureCount : 0} of ${l.n} records). Nothing was converted.`); }
      const draw = [], dots = [], areas = [], flat = l => /polygon/i.test(l.type) && !curved.includes(l); let first = null, checked = 0; const told = new Set();
      for (const l of spatial) {
        if (!l.n || l.sys === 'new') continue;
        const shape = async (path, f) => { const as = ['-f', 'GeoJSON', '-limit', '20000', '-select', '', '-lco', 'COORDINATE_PRECISION=' + (l.src.deg ? 12 : 6)]; try { await gdal('vector', f, path, [...as, l.name]); } catch (e) { if (!/unsupported as a GeoJSON/.test(e?.message)) throw e; if (!curved.includes(l)) curved.push(l); await gdal('drop', f); await gdal('vector', f, path, [...as, '-nlt', /polygon|surface/i.test(l.type) ? 'MULTIPOLYGON' : 'MULTILINESTRING', l.name]); } const t = new TextDecoder().decode((await gdal('read', f))[0][1]); await gdal('drop', f); return JSON.parse(t).features.map(x => x.geometry).filter(Boolean); };
        const a = await shape(src, dir + '/a.json'), b = await shape(dst, dir + '/b.json'), exact = !curved.includes(l);
        const lines = (g, out) => { if (g.type === 'GeometryCollection') g.geometries.forEach(x => lines(x, out)); else (function down(c) { if (!c.length) return; if (typeof c[0] === 'number') out.push([c]); else if (typeof c[0][0] === 'number') out.push(c); else c.forEach(down); })(g.coordinates); return out; };
        const la = a.flatMap(g => lines(g, [])), lb = b.flatMap(g => lines(g, []));
        if (la.length !== lb.length) throw fail(`Layer ${l.name} did not pass the check after conversion. Nothing was converted.`);
        if (flat(l)) {                                       // each record: its outlines less its holes
          const size = g => g.type === 'GeometryCollection' ? g.geometries.reduce((t, x) => t + size(x), 0) : (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []).reduce((t, p) => t + p.reduce((u, ring, i) => ring.length ? u + (i ? -1 : 1) * Math.abs(D23.ringArea(ring)) : u, 0), 0);
          b.forEach((g, i) => areas.push(D23.sized(`${l.name}, record ${i + 1}`, D23.metres(l.src) ? size(a[i]) : null, size(g), () => lines(g, []))));
        }
        const bad = () => fail(`Layer ${l.name} did not pass the check after conversion. Nothing was converted.`), Q = [], V = [];
        lb.forEach((p, i) => {                               // curves are drawn as short lines, so only their ends can be compared
          const all = la[i], q = exact ? all : [all[0], all.at(-1)], r = exact ? p : [p[0], p.at(-1)]; if (q.length !== r.length) throw bad();
          for (const v of q) Q.push(v); for (const v of r) V.push(v); q.forEach((v, j) => { r[j].old = [v[0], v[1]]; r[j].src = l.src; });
          if (/Point/i.test(l.type) || p.length === 1) dots.push(...p); else draw.push(p);
        });
        (await many(l.src, Q)).forEach((w, j) => { if (!w) throw fail(`Layer ${l.name} has a point (${Q[j][0]}, ${Q[j][1]}) that is ${D23.outside(l.src)}. ${D23.whyOutside(Q[j][0], Q[j][1], l.src)} Nothing was converted.`); if (Math.hypot(w[0] - V[j][0], w[1] - V[j][1]) > 0.001) throw bad(); checked++; if (!first) first = [`${l.name}, first point`, Q[j].slice(0, 2), w, l.src]; });
        if (Q.length && !told.has(l.src.sig)) { told.add(l.src.sig); warn.push(...D23.about(l.src, Q[0]).warn.filter(t => !warn.includes(t))); }
      }
      for (const l of spatial) {                              // whole extent, including records past the first 20,000
        const b = l.n && l.sys !== 'new' && found.get(l.name).geometryFields?.[0]?.extent, c = b && [D23.where(b[0], b[1]), D23.where(b[2], b[3])];
        if (c && !(c[0][0] > 24 && c[1][0] < 31 && c[0][1] > 86 && c[1][1] < 95)) throw fail(`Layer ${l.name} has points that are not in or near Bhutan. ${D23.whyOutside(0, 0, l.src)} Nothing was converted.`);
      }
      if (!first) throw fail(`${what} has no shapes to convert. Nothing was converted.`);

      const cols = [...new Set(spatial.filter(l => l.sys !== 'new').flatMap(l => l.fields.filter(measured).filter(f => !(gdb && /^shape_(length|area)$/i.test(f))).map(f => `${l.name}.${f}`)))];
      if (cols.length) warn.push(`These columns look like stored measurements or coordinates and were not changed: ${list(cols)}. Recalculate them in your GIS if you need DrukRef23 values.`);
      if (curved.length) warn.push(`These layers contain true curves: ${list(curved.map(l => l.name))}. Check their shape in your GIS.`);
      if (gdb) notes.push('Topology rules, network datasets, subtypes, attachments links and metadata are not carried over. Rebuild them in ArcGIS if you use them.');
      if (await gdal('hasRaster', src)) warn.push('It also holds raster pictures, which were not copied. Export them to GeoTIFF and convert them separately.');
      if (spatial.some(l => /Z/.test(String(l.type).replace(/^.*?(Z?M?)$/, '$1')))) notes.push('Heights (Z values) were kept unchanged.');
      notes.push(`${checked.toLocaleString('en-US')} converted points were checked against a ${from.every(s => s.inv) ? 'second, separate calculation' : 'second calculation'}. All agree within 1 mm.`);
      const out = (await gdal('read', dst)).map(([n, b]) => [n ? `${name}/${n}` : name, b]);
      return { from: first[3], all: from, files: out, stem, kept: kept.length, notes, warn, draw, dots, first, areas, shape: 'Polygon', some: spatial.some(l => l.sys !== 'new' && l.n > 20000 && /polygon/i.test(l.type)), curved: spatial.some(l => /polygon|surface/i.test(l.type) && curved.includes(l)), counts: [['Layers', layers.length], ['Records', layers.reduce((s, l) => s + l.n, 0)]] };
    } catch (e) { throw reason(e, what); } finally { await gdal('drop', dir).catch(() => { }); }
  }

  // ---- Raster ------------------------------------------------------------
  /** files: [[name, bytes]] with the raster first, then its .tfw, .prj, .hdr and similar */
  async function raster(files, stem, resampling = 'near', opt = {}) {
    const what = 'This raster', dir = '/job' + ++job, src = `${dir}/in/${files[0][0]}`, dst = `${dir}/out.tif`;
    try {
      await gdal('put', files.map(([n, b]) => [`${dir}/in/${n}`, b]));
      const i = await gdal('rasterInfo', src), warn = [], notes = [], [w, h] = i.size, g = i.geoTransform;
      if (!g) throw fail('This raster has no position (no georeferencing). Add its world file, such as .tfw. Nothing was converted.');
      const at = (x, y) => [g[0] + x * g[1] + y * g[2], g[3] + x * g[4] + y * g[5]], edge = [], s = D23.pick(i.coordinateSystem?.wkt, opt, warn, 'This raster', () => [.1, .3, .5, .7, .9].flatMap(x => [.1, .3, .5, .7, .9].map(y => at(x * w, y * h))));
      for (let k = 0; k <= 20; k++) for (const [x, y] of [[k / 20, 0], [k / 20, 1], [0, k / 20], [1, k / 20], [k / 20, .5]]) edge.push(at(x * w, y * h));
      const conv = await many(s, edge), mid = at(w / 2, h / 2), centre = (await many(s, [mid]))[0], miss = conv.findIndex(q => !q);
      if (miss >= 0 || !centre) { const p = miss >= 0 ? edge[miss] : mid; throw fail(`Part of this raster (${p.map(v => v.toFixed(s.deg ? 5 : 1)).join(', ')}) is ${D23.outside(s)}. ${D23.whyOutside(...p, s)} Nothing was converted.`); }
      const moved = conv; warn.push(...D23.about(s, mid).warn);

      const bands = i.bands, t = bands[0].type, none = bands.every(b => b.noDataValue === undefined), alpha = bands.some(b => b.colorInterpretation === 'Alpha' || b.mask?.flags?.includes('PER_DATASET')), fill = [];
      if (none && !alpha) {
        if (/^Float/.test(t)) fill.push('-dstnodata', '-9999');
        else if (/^Int(16|32)$/.test(t)) fill.push('-dstnodata', '-32768');
        else if (bands.length === 3) fill.push('-dstalpha');
        else warn.push('Thin gaps at the edges hold the value 0, because this raster has no "no data" value.');
        if (fill[0] === '-dstnodata') notes.push(`Thin gaps at the edges are marked as "no data" (${fill[1]}).`);
      }
      const method = ['near', 'bilinear', 'cubic', 'cubicspline', 'lanczos'].includes(resampling) ? resampling : 'near';
      await gdal('warp', dst, src, ['-of', 'GTiff', ...how(s), '-et', '0.0005', '-r', method, '-wm', '128', ...fill, '-co', 'TILED=YES', '-co', 'COMPRESS=LZW', '-co', 'BIGTIFF=IF_SAFER']);

      const o = await gdal('rasterInfo', dst, ['-mm']), G = o.geoTransform, px = Math.max(G[1], -G[5]), box = [G[0], G[3] + o.size[1] * G[5], G[0] + o.size[0] * G[1], G[3]], xs = moved.map(p => p[0]), ys = moved.map(p => p[1]), want = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      if (box.some((v, k) => Math.abs(v - want[k]) > 2.5 * px)) throw fail('The converted raster did not pass the position check. Nothing was converted.');
      if (method !== 'near') warn.push('The pixel values were smoothed by the method you chose. Use "Nearest" for land-use classes or codes.');
      else notes.push('Pixel values are the original ones (nearest pixel). They were not averaged.');
      notes.push(`Pixel size: ${s.deg ? (Math.abs(g[1]) * 3600).toPrecision(6) + ' arc seconds' : Math.abs(g[1]).toPrecision(6) + (s.inv ? ' m' : ' units')} before, ${G[1].toPrecision(6)} m after. A raster can sit up to about one pixel from the exact position.`);
      const png = dir + '/p.png', c = Math.min(1, 1000 / Math.max(...o.size)), rgb = bands.length >= 3 && t === 'Byte';
      let image = null;
      try { await gdal('picture', png, dst, ['-of', 'PNG', '-outsize', String(Math.max(1, Math.round(o.size[0] * c))), String(Math.max(1, Math.round(o.size[1] * c))), ...(rgb ? ['-b', '1', '-b', '2', '-b', '3'] : ['-b', '1', ...(o.bands[0].colorTable || o.bands[0].computedMin === undefined ? [] : ['-ot', 'Byte', '-scale', String(o.bands[0].computedMin), String(o.bands[0].computedMax + 1e-6), '1', '255', '-a_nodata', '0'])])]); image = (await gdal('read', png))[0][1]; } catch { /* the picture is only a preview */ }
      return { from: s, files: [[stem + '.tif', (await gdal('read', dst))[0][1]]], stem, notes, warn, image, draw: [], dots: [], first: ['Centre', mid, centre], areas: [], counts: [['Pixels', o.size[0] * o.size[1]], ['Bands', o.bands.length]] };
    } catch (e) { throw reason(e, what); } finally { await gdal('drop', dir).catch(() => { }); }
  }
  return { vector, raster, simple, custom, many };
};
