/**
 * Arma el paquete de la sección Fauna (catálogo común `fauna-especies.json`, paquete del país `fauna-AR.json` y límites
 * `limites-AR.json`, en `app/public/data/`) y copia las fotos a `app/public/fauna/`.
 *
 * Uso: `node tools/fauna-data/build.mjs ~/vikarg-fishing-work/fauna`
 *
 * La carpeta de trabajo (fuera del repo) tiene lo relevado por región (centro, cuyo, litoral, noa, patagonia): zonas.json (con
 * `reglas_app`: temporada, cupos por especie), permisos.json, protegidas.json y fuentes.json, y las fichas de especies
 * (especies-mamiferos.json, especies-aves.json) con sus fotos en listas/<id>.webp. Cada región se escribió con una forma un poco
 * distinta (lista o texto, provincias sueltas o bajo `provincias`): acá se normaliza todo.
 *
 * El estado de cada provincia (norma vigente, vieja, prohibida, sin norma, judicializada) no sale de los archivos: es una
 * decisión de lectura de las fuentes y está en `status.json`, junto a este script.
 *
 * Licencias: normas provinciales sin licencia declarada (se usan con atribución a cada organismo); fotos de Wikimedia Commons con
 * la licencia de cada una en las fichas.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { splitSpecies } from '../lib/species-split.mjs';
import { addNeighbors } from '../lib/limits.mjs';

const work = process.argv[2];
if (!work) {
  console.error('Uso: node tools/fauna-data/build.mjs <carpeta de trabajo de fauna>');
  process.exit(1);
}
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const opt = (f) => (existsSync(f) ? read(f) : null);
const REGIONS = ['centro', 'cuyo', 'litoral', 'noa', 'patagonia'];
const META = new Set(['region', 'fecha_consulta', 'nota', 'provincias', 'fuente']);
const status = read(here('./status.json'));
const alias = opt(join(work, 'alias.json')) ?? {};
const canon = (id) => alias[id] ?? id;

/** Las provincias de un archivo regional: sueltas en la raíz o bajo `provincias`. */
function byProvince(file) {
  const d = opt(file);
  if (!d) return {};
  const src = d.provincias && typeof d.provincias === 'object' ? d.provincias : d;
  return Object.fromEntries(Object.entries(src).filter(([k]) => !META.has(k)));
}

/** «no encontrado», «sin dato» y parecidos no se muestran. */
const clean = (v) => (typeof v === 'string' && /^(no encontrad|sin dato|no hallad)/i.test(v.trim()) ? undefined : v ?? undefined);
const firstUrl = (v) => {
  const u = clean(v);
  if (typeof u !== 'string') return undefined;
  const m = u.match(/https?:\/\/\S+/);
  return m ? m[0].replace(/[),.;]+$/, '') : undefined;
};

function protectedList(v) {
  if (!v) return [];
  if (typeof v === 'string') return [{ name: v }];
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'string' ? { name: x } : { name: x.nombre, rule: x.regla, source: x.fuente }));
  // Forma de Cuyo y Patagonia: { texto, ... }.
  const out = [];
  if (v.texto) out.push({ name: v.texto });
  for (const x of v.lista ?? v.areas ?? []) out.push(typeof x === 'string' ? { name: x } : { name: x.nombre, rule: x.regla, source: x.fuente });
  return out;
}

function sourceList(v) {
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return list
    .filter((x) => x && typeof x === 'object')
    .map((x) => ({
      title: x.documento ?? x.titulo ?? x.nombre,
      org: x.organismo,
      url: firstUrl(x.pagina_oficial) ?? firstUrl(x.url),
      date: x.fecha,
      validUntil: x.vigencia_hasta,
      confidence: x.confianza,
    }))
    .filter((x) => x.title);
}

function permit(v) {
  if (!v || typeof v !== 'object') return undefined;
  const prices = [];
  const p = v.precios_2026;
  if (p && typeof p === 'object')
    for (const [k, val] of Object.entries(p)) if (typeof val === 'number') prices.push({ type: k, price: `$ ${val.toLocaleString('es-AR')}` });
  const list = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string' && clean(s)) : typeof clean(x) === 'string' ? [x] : undefined);
  return {
    buyUrl: firstUrl(v.buyUrl) ?? firstUrl(v.buyUrl_menor),
    infoUrl: firstUrl(v.infoUrl),
    phone: list(v.phone),
    email: list(v.email),
    where: clean(v.where),
    prices: prices.length ? prices : undefined,
    priceDate: p?.fecha,
    requirements: list(v.requisitos),
  };
}

function zone(z) {
  const r = z.reglas_app ?? {};
  const t = r.temporada ?? {};
  return {
    id: z.id,
    name: z.nombre,
    limits: clean(z.limites),
    text: z.descripcion_literal ?? z.descripcion,
    methods: clean(z.metodos_armas ?? z.metodos),
    reserves: clean(z.cotos),
    closed: r.cerrado ?? null,
    season: t.from || t.to || t.note ? { from: t.from ?? undefined, to: t.to ?? undefined, note: clean(t.note) } : undefined,
    species: Object.entries(r.especies ?? {}).map(([id, s]) => ({
      id: canon(id),
      bag: s.cupo ?? undefined,
      sex: s.sexo ?? undefined,
      note: s.note ?? undefined,
      from: s.from ?? undefined,
      to: s.to ?? undefined,
      group: s.cupo_grupo ?? undefined,
      groupTotal: s.cupo_grupo_total ?? undefined,
      perVehicle: s.cupo_vehiculo ?? undefined,
    })),
  };
}

const provinces = [];
for (const region of REGIONS) {
  const zonas = byProvince(join(work, region, 'zonas.json'));
  const permisos = byProvince(join(work, region, 'permisos.json'));
  const protegidas = byProvince(join(work, region, 'protegidas.json'));
  const fuentes = byProvince(join(work, region, 'fuentes.json'));
  for (const [name, zs] of Object.entries(zonas)) {
    const st = status[name];
    if (!st) throw new Error(`Falta el estado de ${name} en status.json`);
    // Si la norma da una especie como cazable y también como protegida, manda la protección: sale de las zonas y se avisa.
    const { protectedSpecies = {}, urbanDepartments: _u, ...info } = st;
    const zonesOut = (Array.isArray(zs) ? zs : []).map(zone).map((z) => ({ ...z, species: z.species.filter((s) => !protectedSpecies[s.id]) }));
    provinces.push({
      name,
      region,
      ...info,
      zones: zonesOut,
      permit: permit(permisos[name]),
      protectedSpecies: Object.keys(protectedSpecies).length ? Object.entries(protectedSpecies).map(([id, note]) => ({ id: canon(id), note })) : undefined,
      protected: protectedList(protegidas[name]),
      sources: sourceList(fuentes[name]),
    });
  }
}
// Jurisdicciones sin norma de caza relevada (CABA): solo su estado, aviso y fuentes.
for (const [name, st] of Object.entries(status)) {
  if (name.startsWith('_') || !st.noZones || provinces.some((p) => p.name === name)) continue;
  const { noZones: _n, sources = [], urbanDepartments: _u, ...info } = st;
  provinces.push({ name, region: 'centro', ...info, zones: [], protected: [], sources });
}
const missing = Object.keys(status).filter((k) => !k.startsWith('_') && !provinces.some((p) => p.name === k));
if (missing.length) throw new Error(`Provincias de status.json sin datos: ${missing.join(', ')}`);

// Fichas: una por especie (los alias apuntan a la ficha canónica).
const imgOut = here('../../app/public/fauna/');
mkdirSync(imgOut, { recursive: true });
const species = [];
/** «No consta como Monumento Natural…» no es un monumento: solo se guarda cuando la ficha nombra uno. */
const monument = (m) => (typeof m === 'string' && m.trim() && !/^(no |sin |ninguno)/i.test(m.trim()) ? m : undefined);
const credits = { ...(opt(join(work, 'imagenes.json')) ?? {}), ...(opt(join(work, 'imagenes-aves.json')) ?? {}), ...(opt(join(work, 'imagenes-protegidas.json')) ?? {}), ...(opt(join(work, 'imagenes-reptiles.json')) ?? {}), ...(opt(join(work, 'imagenes-artropodos.json')) ?? {}), ...(opt(join(work, 'imagenes-artropodos-nuevos.json')) ?? {}), ...(opt(join(work, 'imagenes-comunes.json')) ?? {}), ...(opt(join(work, 'imagenes-marinas.json')) ?? {}) };
// Las protegidas (amenazadas y monumentos naturales que no se cazan) traen su grupo en cada ficha (`grupo`).
for (const [file, group] of [['especies-mamiferos.json', 'mammal'], ['especies-aves.json', 'bird'], ['especies-protegidas.json', null], ['especies-reptiles.json', 'reptile'], ['especies-artropodos.json', 'arthropod'], ['especies-artropodos-nuevos.json', 'arthropod'], ['especies-comunes.json', 'common'], ['especies-marinas.json', 'common']]) {
  const d = opt(join(work, file));
  if (!d) continue;
  const list = Array.isArray(d.especies) ? d.especies : Object.values(d).filter((x) => x && typeof x === 'object' && x.id);
  for (const sp of list) {
    if (alias[sp.id]) continue;
    const img = join(work, 'listas', `${sp.id}.webp`);
    let image;
    if (existsSync(img)) {
      copyFileSync(img, join(imgOut, `${sp.id}.webp`));
      image = `${sp.id}.webp`;
    }
    // Crédito de la foto (autor, licencia y página en Wikimedia Commons): se muestra debajo de la imagen.
    const c = credits[sp.id] ?? sp.imagen;
    const { imagen: _, grupo, monumento_natural, por_que, caza, venenosa, mordedura, picadura, vector, nombre_gbif: _g, ...rest } = sp;
    species.push({
      ...rest,
      group: group ?? grupo ?? 'mammal',
      image,
      imageCredit: c ? { author: c.credit, license: c.license, url: c.url } : undefined,
      // Ficha de una especie que no se caza en ningún lado (no figura en ninguna norma de caza).
      ...(group === null && { protectedOnly: true, naturalMonument: monument(monumento_natural), whyListed: por_que || undefined }),
      // Reptiles: caza prohibida (por defecto), regulada (solo programas o cupos habilitados) o sin regla específica; y si es venenosa.
      // Insectos y arácnidos: no se cazan ni están protegidos; importan por la picadura y por las enfermedades que transmiten.
      // Su estado de conservación no se evaluó (no viene al caso): no se muestra.
      ...(file.startsWith('especies-artropodos') && { estado_conservacion: undefined, whyListed: por_que || undefined, venomous: venenosa || undefined, bite: picadura || undefined, vector: vector || undefined }),
      // Fauna común (cuis, comadreja, hornero…): ni cazable ni amenazada salvo que la ficha diga «prohibida».
      // Fauna común y fauna marina y costera: misma forma (grupo en cada ficha; «prohibida» si está protegida).
      ...((file === 'especies-comunes.json' || file === 'especies-marinas.json') && {
        group: grupo ?? 'mammal',
        protectedOnly: caza === 'prohibida',
        naturalMonument: monument(monumento_natural),
        whyListed: por_que || undefined,
        venomous: venenosa || undefined,
        bite: mordedura || picadura || undefined,
        vector: vector || undefined,
      }),
      ...(file === 'especies-reptiles.json' && {
        protectedOnly: caza !== 'regulada' && caza !== 'sin-regla',
        regulated: caza === 'regulada' || undefined,
        naturalMonument: monument(monumento_natural),
        whyListed: por_que || undefined,
        venomous: venenosa || undefined,
        bite: mordedura || undefined,
      }),
    });
  }
}
// Especie amenazada en la categorización nacional (Amenazada, Vulnerable, En peligro): no se caza en ninguna provincia, aunque una
// norma le dé cupo. Sale de las zonas y la provincia que la nombraba la muestra en «Dónde no se caza».
const THREAT = /^(amenazada|vulnerable|en peligro)/i;
for (const sp of species) {
  const ec = sp.estado_conservacion ?? {};
  const nat = String(ec.nacional_argentina ?? ec.argentina ?? '').trim();
  if (THREAT.test(nat)) sp.threatened = nat.replace(/\s*\(.*$/, '');
}
const threatened = new Map(species.filter((s) => s.threatened).map((s) => [s.id, s.threatened]));
for (const p of provinces)
  for (const z of p.zones) {
    for (const s of z.species)
      if (threatened.has(s.id) && !p.protectedSpecies?.some((x) => x.id === s.id))
        (p.protectedSpecies ??= []).push({ id: s.id, note: `La norma le da cupo, pero hoy es especie ${threatened.get(s.id)} en la categorización nacional: no se caza.` });
    z.species = z.species.filter((s) => !threatened.has(s.id));
  }
// Dónde se encuentra: registros de GBIF por departamento (occurrences.mjs).
const presence = opt(join(work, 'gbif', 'presencia.json'));
if (presence) for (const sp of species) if (presence.species[sp.id]) sp.presence = presence.species[sp.id].depts;
// Crustáceos y moluscos: la ficha completa y sus reglas están en Pesca (tools/fishing-data/shellfish.mjs); acá van para «Especies» y
// «Fauna en mi zona», con el enlace a Pesca.
{
  const inv = opt(join(work, '..', 'invertebrados', 'especies.json'));
  const invCredits = opt(join(work, '..', 'invertebrados', 'imagenes.json')) ?? {};
  for (const sp of inv?.especies ?? []) {
    const img = join(work, '..', 'invertebrados', 'listas', `${sp.id}.webp`);
    let image;
    if (existsSync(img)) {
      copyFileSync(img, join(imgOut, `${sp.id}.webp`));
      image = `${sp.id}.webp`;
    }
    const c = invCredits[sp.id];
    const { grupo: _g, agua: _a, reglas_resumen: _r, marea_roja, invasora, por_que, ...rest } = sp;
    species.push({ ...rest, group: 'shellfish', image, imageCredit: c?.file ? { author: c.credit, license: c.license, url: c.url } : undefined, fishLink: `/fishing/shellfish/${sp.id}`, redTide: marea_roja || undefined, invasive: invasora || undefined, whyListed: por_que || undefined, presence: presence?.species[sp.id]?.depts });
  }
}
// Especies que no están en Argentina, con ficha propia por otro país (Chile: `chile/fichas-nuevas.json`, etapa 3b de
// docs/investigaciones/chile-fauna.md). Entran al catálogo común, pero no al paquete de Argentina: lo del país (origen, hábitat,
// nombres locales) lo pone el generador de ese país (build-cl.mjs). Fotos en `chile/imagenes/<id>.webp`, créditos en `chile/imagenes.json`.
// Los mariscos de Chile (`chile/fichas-mariscos.json`, etapa 1 de docs/investigaciones/chile-pesca.md) van igual, con el enlace a Pesca.
const onlyAbroad = new Set();
for (const [dir, file] of [['chile', 'fichas-nuevas.json'], ['chile', 'fichas-mariscos.json']]) {
  const d = opt(join(work, dir, file));
  if (!d) continue;
  const fotoCredits = opt(join(work, dir, 'imagenes.json')) ?? {};
  for (const sp of d.especies) {
    // El catálogo es común: un id repetido pisaría la ficha (y la foto) de otra especie.
    if (species.some((s) => s.id === sp.id)) throw new Error(`${dir}/${file}: «${sp.id}» ya tiene ficha en el catálogo`);
    const img = join(work, dir, 'imagenes', `${sp.id}.webp`);
    let image;
    if (existsSync(img)) {
      copyFileSync(img, join(imgOut, `${sp.id}.webp`));
      image = `${sp.id}.webp`;
    }
    const c = fotoCredits[sp.id];
    // Foto de licencia no comercial (iNaturalist CC BY-NC): la app la cambia por la libre anterior (`libre`) en una copia paga.
    let commercialImage;
    if (c?.nonCommercial && c.libre && existsSync(join(work, dir, 'imagenes', c.libre.file))) {
      copyFileSync(join(work, dir, 'imagenes', c.libre.file), join(imgOut, c.libre.file));
      commercialImage = { image: c.libre.file, imageCredit: { author: c.libre.credit, license: c.libre.license, url: c.libre.url } };
    }
    const { grupo, venenosa, mordedura, picadura, vector, marea_roja, foto: _fo, por_que: _p, caza: _c, monumento_natural: _m, fecha_ficha: _f, nota_identificacion: _n, ...rest } = sp;
    species.push({
      ...rest,
      group: grupo,
      ...(grupo === 'shellfish' && { fishLink: `/fishing/shellfish/${sp.id}`, redTide: marea_roja || undefined }),
      image,
      imageCredit: c ? { author: c.credit, license: c.license, url: c.url, ...(c.nonCommercial && { nonCommercial: true }) } : undefined,
      ...(commercialImage && { commercialImage }),
      venomous: venenosa || undefined,
      bite: mordedura || picadura || undefined,
      vector: vector || undefined,
    });
    onlyAbroad.add(sp.id);
  }
}
const known = new Set(species.map((s) => s.id));
const unknown = new Set(provinces.flatMap((p) => p.zones.flatMap((z) => z.species.map((s) => s.id))).filter((id) => !known.has(id)));
if (unknown.size) console.warn(`Especies de las zonas sin ficha: ${[...unknown].join(', ')}`);

// Departamentos (IGN, simplificados por departments.mjs) y qué departamentos toca cada zona (departamentos-zonas.json, del relevamiento).
const depts = opt(join(work, 'ign', 'departamentos-simple.json'));
const deptZones = opt(join(work, 'departamentos-zonas.json')) ?? {};
const vedasMunicipales = opt(join(work, 'vedas-municipales.json'));
/** Fuera del mapa de la provincia: la Antártida y las islas del Atlántico Sur estiran el de Tierra del Fuego hasta hacerlo ilegible. */
const SKIP_DEPT = /antártida|atlántico sur/i;
// Al renovar la norma cambia el id de la zona: el mapeo viejo queda huérfano y la zona sale sin departamentos (Tucumán, 2026).
const zoneIds = new Set(provinces.flatMap((p) => p.zones.map((z) => z.id)));
for (const id of Object.keys(deptZones)) if (!zoneIds.has(id)) console.warn(`departamentos-zonas.json: «${id}» no es ninguna zona`);
if (depts)
  for (const p of provinces) {
    const list = (depts.provinces[p.name] ?? []).filter((d) => !SKIP_DEPT.test(d.name));
    if (!list.length) continue;
    p.departments = list.map((d) => ({ name: d.name, rings: d.rings }));
    const names = new Set(list.map((d) => d.name));
    for (const z of p.zones) {
      const dz = deptZones[z.id];
      if (!dz) continue;
      const ok = (n) => {
        if (!names.has(n)) console.warn(`${z.id}: departamento desconocido «${n}»`);
        return names.has(n);
      };
      z.departments = {
        total: (dz.total ?? []).filter(ok),
        partial: Object.fromEntries(Object.entries(dz.parcial ?? {}).filter(([n]) => ok(n))),
        closed: (dz.veda ?? []).filter(ok),
        rest: dz.resto ?? null,
        note: dz.nota || undefined,
        // Ubicado a mano por rutas, sin mapa oficial: la app lo avisa como aproximado.
        approx: dz.aproximado || undefined,
      };
      // Vedas municipales (Buenos Aires: lista oficial de la temporada, vedas-municipales.json): esos partidos van en veda.
      const vm = vedasMunicipales?.provincia === p.name ? vedasMunicipales.zonas?.[z.id] : undefined;
      if (vm?.length) {
        const set = new Set(vm.filter(ok));
        z.departments.total = z.departments.total.filter((n) => !set.has(n));
        for (const n of set) delete z.departments.partial[n];
        z.departments.closed = [...new Set([...z.departments.closed, ...set])];
        z.departments.note = `Partidos en veda pedida por el municipio (lista oficial de la Dirección de Flora y Fauna, temporada 2026): ${[...set].join(', ')}. En el resto rige la norma provincial.`;
        z.departments.closedNotes = Object.fromEntries([...set].map((n) => [n, 'Veda pedida por el municipio (lista oficial de la Dirección de Flora y Fauna, temporada 2026).']));
      }
      // Departamentos urbanos (status.json): en la práctica no se caza, aunque la zona los habilite.
      const urban = status[p.name]?.urbanDepartments;
      if (urban) {
        const set = new Set(urban.list);
        z.departments.total = z.departments.total.filter((n) => !set.has(n));
        for (const n of set) delete z.departments.partial[n];
        z.departments.urban = Object.fromEntries(urban.list.filter((n) => names.has(n)).map((n) => [n, urban.note]));
      }
    }
  }

// Vecinos de cada departamento (también de otras provincias), para «Fauna en mi zona» cuando un departamento no tiene registros
// (p. ej. Hurlingham: GBIF usa un mapa viejo que lo cuenta dentro de Morón).
addNeighbors(provinces.filter((p) => p.departments).map((p) => ({ name: p.name, depts: p.departments })));
// Se escriben tres archivos (punto 15, especies compartidas entre países; docs/investigaciones/cobertura-por-pais.md §4):
// - `fauna-especies.json`: el catálogo común (lo que no depende del país: ficha, foto, traducciones, UICN), uno para todos los países;
// - `fauna-AR.json`: el paquete del país (qué especies están, dónde se las vio, nombres locales, caza, amenaza nacional);
// - `limites-AR.json`: los límites de 2.º nivel (departamentos del IGN), que usan Fauna, Plantas, Hongos y Granja.
// La app los vuelve a unir en la misma forma de antes (app/src/modules/fauna/fauna.ts, `mergeFauna`).
// Con hora: la app compara esta marca para saber si la copia guardada es vieja (con solo la fecha, dos versiones del mismo día no se actualizaban).
const generatedAt = new Date().toISOString().slice(0, 19) + 'Z';
/** Campos de la ficha que dependen del país (van al paquete del país). El resto va al catálogo común; del estado de conservación, solo la UICN es común. */
// `origen` y `habitat_distribucion` hablan del país («introducida en Argentina…», «en el NOA…»): van al paquete de cada país (decisión del dueño, 2026-12-04).
const COUNTRY_FIELDS = ['presence', 'origen', 'habitat_distribucion', 'otros_nombres', 'sinonimos', 'threatened', 'protectedOnly', 'naturalMonument', 'regulated', 'whyListed', 'provincias_con_caza', 'regiones_con_caza_en_normativa_relevada', 'aviso', 'aviso_exotica_regional'];
const { catalog, local } = splitSpecies(species, { country: COUNTRY_FIELDS, nested: { estado_conservacion: ['uicn'] } });
// Textos neutros (etapa 3c de docs/investigaciones/chile-fauna.md): un campo de la ficha que habla de Argentina (normas
// provinciales, teléfonos, organismos) queda tal cual en el paquete de Argentina, y el catálogo común lleva una versión neutra,
// que es la que ven los demás países. La app une los dos con el paquete del país por encima (`mergeSpecies`), así que Argentina
// ve lo mismo que antes. `textos-neutros.json`: { id: { campo: texto neutro } }.
const neutral = opt(join(work, 'textos-neutros.json')) ?? {};
for (const [id, fields] of Object.entries(neutral)) {
  if (id.startsWith('_')) continue;
  const common = catalog.find((s) => s.id === id);
  if (!common) throw new Error(`textos-neutros.json: «${id}» no está en el catálogo`);
  const own = local.find((s) => s.id === id);
  for (const [f, text] of Object.entries(fields)) {
    if (typeof common[f] !== 'string') throw new Error(`textos-neutros.json: «${id}» no tiene el campo de texto «${f}» en el catálogo`);
    if (own && !onlyAbroad.has(id)) own[f] = common[f];
    common[f] = text;
  }
}
const limits = {
  version: 1,
  generatedAt,
  country: 'AR',
  /** Nombre del 1.º y 2.º nivel en este país (en Buenos Aires, «partido»). */
  levels: ['provincia', 'departamento'],
  source: { name: 'Instituto Geográfico Nacional (IGN)', license: 'CC BY 4.0', url: 'https://wms.ign.gob.ar/geoserver/ign/ows', date: '2026-11-26' },
  regions: provinces.filter((p) => p.departments).map((p) => ({ name: p.name, depts: p.departments })),
};
const country = {
  version: 2,
  generatedAt,
  country: 'AR',
  catalog: 'fauna-especies.json',
  limits: 'limites-AR.json',
  provinces: provinces.map(({ departments: _d, ...p }) => p),
  species: local.filter((s) => !onlyAbroad.has(s.id)),
  presenceSource: presence ? { name: presence.source, date: presence.date } : undefined,
};
const outs = [
  ['fauna-especies.json', { version: 1, generatedAt, species: catalog }],
  ['fauna-AR.json', country],
  ['limites-AR.json', limits],
];
for (const [file, data] of outs) {
  const dest = here(`../../app/public/data/${file}`);
  writeFileSync(dest, JSON.stringify(data));
  console.log(`${file}: ${Math.round(JSON.stringify(data).length / 1024)} KB`);
}
console.log(`${provinces.length} provincias, ${provinces.reduce((n, p) => n + p.zones.length, 0)} zonas, ${species.length} fichas`);
