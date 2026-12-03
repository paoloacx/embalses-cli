// Pruebas del Worker sin red: `fetch` se sustituye por los JSON de ejemplo.
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { olvidarCache } from "../src/datos.js";
import worker from "../src/index.js";
import { manejarMcp } from "../src/servidor.js";

const dia = (iso) => Date.parse(iso + "T00:00:00Z") / 86_400_000;

const EMBALSES = {
  meta: {
    title: "Embalses España",
    generatedAt: "2026-12-01T16:00:33.059Z",
    sourceUpdatedAt: "2026-12-01T00:00:00.000Z",
    counts: { reservoirs: 2, withLevel: 2 },
    totals: { current: 1334, capacity: 2010, percentage: 66.4, variation: -1 },
    basins: [{ name: "Duero", count: 1, current: 100, capacity: 247, percentage: 40.5 }],
    communities: [{ name: "Castilla y León", count: 1, current: 100, capacity: 247, percentage: 40.5 }],
  },
  reservoirs: [
    {
      id: "miteco-1", name: "Aguilar", basin: "Duero", community: "Castilla y León",
      province: "Palencia", percentage: 40.5, current: 100, capacity: 247, variation: 1,
      lat: 42.8, lon: -4.3, sourceUpdatedAt: "2026-12-01T00:00:00.000Z", slug: "aguilar",
    },
    {
      id: "miteco-2", name: "Buendía", basin: "Tajo", community: "Castilla-La Mancha",
      province: "Cuenca", percentage: 70, current: 1234, capacity: 1763, variation: -2,
      lat: 40.4, lon: -2.7, sourceUpdatedAt: "2026-12-01T00:00:00.000Z", slug: "buendia",
    },
    {
      id: "miteco-3", name: "Sin dato", basin: "Baleares", community: "Baleares",
      province: "Baleares", percentage: null, current: null, capacity: 10, variation: null,
      lat: 39.6, lon: 2.9, slug: "sin-dato",
    },
  ],
};

const HISTORICO = {
  meta: {
    first: "2026-11-10", last: "2026-12-01", weeks: 4, reservoirs: 2, reliableFrom: 2010,
    coverageNote: "antes había menos embalses",
  },
  days: [dia("2026-11-10"), dia("2026-11-17"), dia("2026-11-24"), dia("2026-12-01")],
  national: [50, 51, 52, 53],
  coverage: [2, 2, 2, 2],
  basins: { Duero: [60, 61, 62, 63] },
  years: [
    { year: 2025, avg: 48, min: 45, max: 52, coverage: 2, weeks: 52 },
    { year: 2026, avg: 51.5, min: 50, max: 53, coverage: 2, weeks: 4 },
  ],
};

const RECORDS = {
  meta: { first: "1988-01-05", last: "2026-12-01", weeks: 2030, minWeeks: 50 },
  reservoirs: {
    "miteco-1": { max: 240, maxAt: "2013-03-26", min: 20, minAt: "1995-09-05", weeks: 2030 },
  },
};

const CATALOGO = {
  name: "Embalses España",
  version: "1.0",
  generatedAt: "2026-12-01T16:00:59.197Z",
  dataDate: "2026-12-01",
  counts: { embalses: 500, comunidades: 19, provincias: 51, cuencas: 26, estaciones: 121 },
  sources: [{ name: "MITECO · Boletín Hidrológico", url: "https://www.miteco.gob.es", usedFor: "Nivel y serie" }],
};

const RESPUESTAS = [
  ["/data/reservoirs.json", EMBALSES],
  ["/data/history.json", HISTORICO],
  ["/data/records.json", RECORDS],
  ["/api/catalog.json", CATALOGO],
];

function servidorFalso() {
  globalThis.fetch = async (url) => {
    const encontrado = RESPUESTAS.find(([ruta]) => String(url).endsWith(ruta));
    if (!encontrado) return new Response("no", { status: 404 });
    return new Response(JSON.stringify(encontrado[1]), { status: 200 });
  };
}

async function llamar(nombre, argumentos = {}) {
  const peticion = new Request("https://embalses.test/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "tools/call",
      params: { name: nombre, arguments: argumentos },
    }),
  });
  const respuesta = await worker.fetch(peticion, {});
  return respuesta.json();
}

beforeEach(() => {
  olvidarCache();
  servidorFalso();
});

describe("protocolo", () => {
  test("initialize contesta versión, servidor e instrucciones con MITECO", async () => {
    const peticion = new Request("https://embalses.test/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0", id: 7, method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {} },
      }),
    });
    const datos = await (await worker.fetch(peticion, {})).json();
    assert.equal(datos.id, 7);
    assert.equal(datos.result.protocolVersion, "2025-06-18");
    assert.equal(datos.result.serverInfo.name, "embalses-mcp");
    assert.match(datos.result.instructions, /MITECO/);
  });

  test("una versión de protocolo desconocida cae en la más reciente", async () => {
    const peticion = new Request("https://embalses.test/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "1999-01-01" } }),
    });
    const datos = await (await worker.fetch(peticion, {})).json();
    assert.equal(datos.result.protocolVersion, "2025-06-18");
  });

  test("tools/list devuelve exactamente las cinco herramientas", async () => {
    const peticion = new Request("https://embalses.test/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    });
    const datos = await (await worker.fetch(peticion, {})).json();
    assert.deepEqual(
      datos.result.tools.map((herramienta) => herramienta.name).sort(),
      ["estado_datos", "historico", "nivel_embalse", "ranking", "records"],
    );
    for (const herramienta of datos.result.tools) {
      assert.equal(herramienta.inputSchema.type, "object");
    }
  });

  test("GET /mcp responde 405 con Allow: POST", async () => {
    const respuesta = await worker.fetch(new Request("https://embalses.test/mcp"), {});
    assert.equal(respuesta.status, 405);
    assert.equal(respuesta.headers.get("allow"), "POST");
  });

  test("un método desconocido da -32601 y una notificación 202", async () => {
    const raro = await manejarMcp(new Request("https://embalses.test/mcp", {
      method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "resources/list" }),
    }));
    assert.equal((await raro.json()).error.code, -32601);

    const notificacion = await manejarMcp(new Request("https://embalses.test/mcp", {
      method: "POST", body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    }));
    assert.equal(notificacion.status, 202);
  });

  test("/health y / contestan", async () => {
    const salud = await worker.fetch(new Request("https://embalses.test/health"), {});
    assert.equal((await salud.json()).status, "ok");
    const portada = await worker.fetch(new Request("https://embalses.test/"), {});
    assert.match(await portada.text(), /MITECO/);
  });
});

describe("nivel_embalse", () => {
  test("devuelve el nivel y la fecha del dato", async () => {
    const datos = await llamar("nivel_embalse", { nombre: "agui" });
    assert.equal(datos.result.isError, false);
    const embalse = datos.result.structuredContent.embalses[0];
    assert.equal(embalse.nombre, "Aguilar");
    assert.equal(embalse.actual_hm3, 100);
    assert.equal(embalse.porcentaje, 40.5);
    assert.equal(embalse.fecha_dato, "2026-12-01");
    assert.equal(datos.result.structuredContent.atribucion.fecha_dato, "2026-12-01");
    assert.equal(datos.result.structuredContent.atribucion.fuente, "MITECO");
    assert.match(datos.result.content[0].text, /Fuente: MITECO\n?$/);
    assert.match(datos.result.content[0].text, /datos del 2026-12-01/);
    assert.doesNotMatch(datos.result.content[0].text, /miteco\.gob\.es/);
  });

  test("cada respuesta promociona la web y las dos apps", async () => {
    const datos = await llamar("nivel_embalse", { nombre: "aguilar" });
    const texto = datos.result.content[0].text;
    assert.match(texto, /https:\/\/www\.mirloapps\.es\/embalses\//);
    assert.match(texto, /apps\.apple\.com\/es\/app\/embalses/);
    assert.match(texto, /play\.google\.com\/store\/apps\/details\?id=com\.paoloac\.embalses/);
    const app = datos.result.structuredContent.atribucion.app;
    assert.equal(app.nombre, "Embalses España");
    assert.equal(app.web, "https://www.mirloapps.es/embalses/");
    assert.deepEqual(app.apps.map((una) => una.plataforma), ["iOS", "Android"]);
  });

  test("sin coincidencias es un error que se explica", async () => {
    const datos = await llamar("nivel_embalse", { nombre: "zzzz" });
    assert.equal(datos.result.isError, true);
    assert.match(datos.result.content[0].text, /ningún embalse/);
  });

  test("un nombre que coincide con varios los devuelve ordenados", async () => {
    const datos = await llamar("nivel_embalse", { nombre: "a", limite: 2 });
    assert.equal(datos.result.isError, false);
    assert.ok(datos.result.structuredContent.embalses.length <= 2);
  });

  test("limite fuera de rango se dice, no se recorta", async () => {
    const datos = await llamar("nivel_embalse", { nombre: "aguilar", limite: 500 });
    assert.equal(datos.result.isError, true);
    assert.match(datos.result.content[0].text, /va de 1 a 20/);
  });
});

describe("ranking", () => {
  test("ranking de embalses dentro de una cuenca", async () => {
    const datos = await llamar("ranking", { ambito: "cuenca", nombre: "duero" });
    const filas = datos.result.structuredContent.resultados;
    assert.equal(filas.length, 1);
    assert.equal(filas[0].nombre, "Aguilar");
    assert.equal(datos.result.structuredContent.nombre, "Duero");
  });

  test("sin nombre ordena las cuencas", async () => {
    const datos = await llamar("ranking", { ambito: "cuenca" });
    assert.equal(datos.result.structuredContent.resultados[0].nombre, "Duero");
  });

  test("los más vacíos primero cambia el orden", async () => {
    const datos = await llamar("ranking", { ambito: "nacional", orden: "vacios", limite: 1 });
    assert.equal(datos.result.structuredContent.resultados[0].nombre, "Aguilar");
  });

  test("una cuenca que no existe lista las que hay", async () => {
    const datos = await llamar("ranking", { ambito: "cuenca", nombre: "manzanares" });
    assert.equal(datos.result.isError, true);
    assert.match(datos.result.content[0].text, /Duero/);
  });
});

describe("historico", () => {
  test("serie nacional entre dos fechas", async () => {
    const datos = await llamar("historico", { desde: "2026-11-17", hasta: "2026-12-01" });
    const contenido = datos.result.structuredContent;
    assert.equal(contenido.semanas.length, 3);
    assert.equal(contenido.resumen.ultimo, "2026-12-01");
    assert.equal(contenido.resumen.minimo, 51);
    assert.equal(contenido.resumen.maximo, 53);
  });

  test("por cuenca y agrupado por año", async () => {
    const datos = await llamar("historico", {
      ambito: "cuenca", nombre: "duero", desde: "2025-01-01", hasta: "2026-12-31", agrupar: "anio",
    });
    const anios = datos.result.structuredContent.anios;
    assert.equal(anios.length, 2);
    assert.equal(anios[1].anio, 2026);
  });

  test("una cuenca sin serie lo dice con la lista", async () => {
    const datos = await llamar("historico", { ambito: "cuenca", nombre: "baleares" });
    assert.equal(datos.result.isError, true);
    assert.match(datos.result.content[0].text, /Duero/);
  });

  test("antes de 2010 avisa de la cobertura", async () => {
    const datos = await llamar("historico", { desde: "2000-01-01", hasta: "2026-12-01" });
    assert.ok(datos.result.structuredContent.avisos.some((aviso) => aviso.includes("2010")));
  });
});

describe("records", () => {
  test("máximo y mínimo con sus fechas", async () => {
    const datos = await llamar("records", { nombre: "aguilar" });
    const fila = datos.result.structuredContent.embalses[0];
    assert.equal(fila.maximo_hm3, 240);
    assert.equal(fila.maximo_en, "2013-03-26");
    assert.equal(fila.minimo_hm3, 20);
    assert.match(datos.result.content[0].text, /2030 semanas|2\.030 semanas/);
  });
});

describe("estado_datos", () => {
  test("fecha del dato y fuentes", async () => {
    const datos = await llamar("estado_datos");
    const contenido = datos.result.structuredContent;
    assert.equal(contenido.fecha_dato, "2026-12-01");
    assert.equal(contenido.embalses, 500);
    assert.equal(contenido.fuentes[0].nombre.startsWith("MITECO"), true);
    assert.match(datos.result.content[0].text, /mirloapps\.es\/embalses/);
  });
});
