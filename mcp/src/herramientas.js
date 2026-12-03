// Las cinco herramientas del MCP. Cada una devuelve texto para el cliente y
// datos estructurados; las dos cosas citan a MITECO y la fecha del dato.

import {
  ErrorPeticion, atribucion, cadenaRequerida, cargar, diaISO, entero, fechaDeDia,
  fechaValida, miles, normalizar, parece, pestana, texto,
} from "./datos.js";

const WEB = "https://embalses.mirloapps.es";

function ficha(embalse, fechaDato) {
  return {
    id: embalse.id,
    nombre: embalse.name,
    cuenca: embalse.basin ?? null,
    comunidad: embalse.community ?? null,
    provincia: embalse.province ?? null,
    actual_hm3: embalse.current ?? null,
    capacidad_hm3: embalse.capacity ?? null,
    porcentaje: embalse.percentage ?? null,
    variacion_semanal_hm3: embalse.variation ?? null,
    fecha_dato: fechaDato,
    url: embalse.slug ? WEB + "/embalse/" + embalse.slug : null,
  };
}

function eligeMejores(embalses, buscado, limite) {
  const pedido = normalizar(buscado);
  const puntua = (embalse) => {
    const nombre = normalizar(embalse.name);
    if (nombre === pedido) return 0;
    if (nombre.startsWith(pedido)) return 1;
    if (nombre.split(" ").some((parte) => parte.startsWith(pedido))) return 2;
    return 3;
  };
  return embalses
    .filter((embalse) => parece(embalse.name, buscado))
    .sort((uno, otro) => puntua(uno) - puntua(otro) || uno.name.length - otro.name.length)
    .slice(0, limite);
}

function lineaEmbalse(embalse) {
  const partes = [embalse.name];
  const donde = [embalse.basin, embalse.community].filter(Boolean).join(" · ");
  if (donde) partes.push("(" + donde + ")");
  if (embalse.percentage === null || embalse.percentage === undefined) {
    partes.push("sin nivel publicado");
  } else {
    partes.push(
      texto(embalse.current) + " hm³ de " + texto(embalse.capacity) + " hm³ · " +
      texto(embalse.percentage) + " %",
    );
  }
  return partes.join(" ");
}

function variacion(valor) {
  if (valor === null || valor === undefined) return "sin variación";
  const cifra = Number(valor);
  const signo = cifra > 0 ? "+" : cifra < 0 ? "−" : "±";
  return signo + texto(Math.abs(cifra)) + " hm³ en la semana";
}

async function nivelEmbalse(argumentos) {
  const nombre = cadenaRequerida(argumentos.nombre, "nombre");
  const limite = entero(argumentos.limite, "limite", { minimo: 1, maximo: 20, defecto: 5 });
  const datos = await cargar("/data/reservoirs.json");
  const fecha = diaISO(datos.meta?.sourceUpdatedAt) || diaISO(datos.meta?.generatedAt);
  const encontrados = eligeMejores(datos.reservoirs ?? [], nombre, limite);
  if (!encontrados.length) {
    throw new ErrorPeticion(
      "ningún embalse se llama como «" + nombre + "». Prueba con una parte del nombre, sin tildes.",
    );
  }
  const fichas = encontrados.map((embalse) => ficha(embalse, fecha));
  const lineas = fichas.map((una) => lineaEmbalse({
    name: una.nombre, basin: una.cuenca, community: una.comunidad,
    current: una.actual_hm3, capacity: una.capacidad_hm3, percentage: una.porcentaje,
  }) + " · " + variacion(una.variacion_semanal_hm3));
  return {
    datos: {
      consulta: nombre,
      fecha_dato: fecha,
      coincidencias: fichas.length,
      embalses: fichas,
      atribucion: atribucion(fecha),
    },
    texto: [
      fichas.length === 1 ? "Un embalse para «" + nombre + "»" : fichas.length + " embalses para «" + nombre + "»",
      "",
      ...lineas,
      "",
      pestana(fecha),
    ].join("\n"),
  };
}

function ordenaPorPorcentaje(lista, orden) {
  const conNivel = lista.filter((elemento) => elemento.porcentaje !== null && elemento.porcentaje !== undefined);
  const sinNivel = lista.filter((elemento) => elemento.porcentaje === null || elemento.porcentaje === undefined);
  conNivel.sort((uno, otro) => (orden === "vacios" ? uno.porcentaje - otro.porcentaje : otro.porcentaje - uno.porcentaje));
  return [...conNivel, ...sinNivel];
}

function agrupaciones(datos, ambito) {
  if (ambito === "cuenca") return datos.meta?.basins ?? [];
  if (ambito === "comunidad") return datos.meta?.communities ?? [];
  // provincia: no viene sumada en el meta, se calcula con los embalses
  const mapa = new Map();
  for (const embalse of datos.reservoirs ?? []) {
    if (!embalse.province) continue;
    const actual = mapa.get(embalse.province) ?? { name: embalse.province, count: 0, current: 0, capacity: 0, missing: 0 };
    actual.count += 1;
    if (embalse.current === null || embalse.current === undefined) actual.missing += 1;
    else {
      actual.current += Number(embalse.current);
      actual.capacity += Number(embalse.capacity ?? 0);
    }
    mapa.set(embalse.province, actual);
  }
  return [...mapa.values()].map((grupo) => ({
    name: grupo.name,
    count: grupo.count,
    current: Math.round(grupo.current * 10) / 10,
    capacity: Math.round(grupo.capacity * 10) / 10,
    percentage: grupo.capacity ? Math.round((1000 * grupo.current) / grupo.capacity) / 10 : null,
  }));
}

async function ranking(argumentos) {
  const ambito = String(argumentos.ambito ?? "nacional").toLowerCase();
  if (!["nacional", "cuenca", "comunidad", "provincia"].includes(ambito)) {
    throw new ErrorPeticion("ambito es nacional, cuenca, comunidad o provincia");
  }
  const limite = entero(argumentos.limite, "limite", { minimo: 1, maximo: 100, defecto: 10 });
  const orden = String(argumentos.orden ?? "llenos").toLowerCase();
  if (!["llenos", "vacios"].includes(orden)) throw new ErrorPeticion("orden es llenos o vacios");
  const nombre = argumentos.nombre === undefined || argumentos.nombre === null
    ? "" : String(argumentos.nombre).trim();
  if (ambito === "nacional" && nombre) throw new ErrorPeticion("el ranking nacional no lleva nombre");

  const datos = await cargar("/data/reservoirs.json");
  const fecha = diaISO(datos.meta?.sourceUpdatedAt) || diaISO(datos.meta?.generatedAt);
  const criterio = orden === "vacios" ? "los más vacíos primero" : "los más llenos primero";

  if (!nombre) {
    if (ambito === "nacional") {
      const lista = ordenaPorPorcentaje(
        (datos.reservoirs ?? []).map((embalse) => ({
          nombre: embalse.name, porcentaje: embalse.percentage, actual: embalse.current,
          capacidad: embalse.capacity, cuenca: embalse.basin, provincia: embalse.province,
          comunidad: embalse.community,
        })),
        orden,
      ).slice(0, limite);
      const total = (datos.reservoirs ?? []).filter((e) => e.percentage !== null && e.percentage !== undefined).length;
      return {
        datos: {
          ambito, criterio, fecha_dato: fecha, total_con_nivel: total,
          resultados: lista.map((uno) => ({
            nombre: uno.nombre, porcentaje: uno.porcentaje, actual_hm3: uno.actual,
            capacidad_hm3: uno.capacidad, cuenca: uno.cuenca, comunidad: uno.comunidad, provincia: uno.provincia,
          })),
          atribucion: atribucion(fecha),
        },
        texto: [
          "Ranking nacional de embalses · " + criterio,
          "",
          ...lista.map((uno, indice) =>
            (indice + 1) + ". " + uno.nombre + " — " + texto(uno.porcentaje) + " % (" +
            texto(uno.actual) + " de " + texto(uno.capacidad) + " hm³) · " + (uno.cuenca ?? "")),
          "",
          pestana(fecha),
        ].join("\n"),
      };
    }
    const grupos = ordenaPorPorcentaje(
      agrupaciones(datos, ambito).map((grupo) => ({
        nombre: grupo.name, porcentaje: grupo.percentage, actual: grupo.current,
        capacidad: grupo.capacity, embalses: grupo.count,
      })),
      orden,
    ).slice(0, limite);
    return {
      datos: {
        ambito, criterio, fecha_dato: fecha,
        resultados: grupos.map((grupo) => ({
          nombre: grupo.nombre, porcentaje: grupo.porcentaje, actual_hm3: grupo.actual,
          capacidad_hm3: grupo.capacidad, embalses: grupo.embalses,
        })),
        atribucion: atribucion(fecha),
      },
      texto: [
        "Ranking por " + ambito + " · " + criterio,
        "",
        ...grupos.map((grupo, indice) =>
          (indice + 1) + ". " + grupo.nombre + " — " + texto(grupo.porcentaje) + " % · " +
          miles(grupo.embalses) + " embalses"),
        "",
        pestana(fecha),
      ].join("\n"),
    };
  }

  const nombres = agrupaciones(datos, ambito).map((grupo) => grupo.name);
  const elegido = nombres.find((candidato) => parece(candidato, nombre) || normalizar(candidato) === normalizar(nombre));
  if (!elegido) {
    throw new ErrorPeticion(
      "no hay ninguna " + ambito + " que se llame «" + nombre + "». Las que hay: " +
      nombres.slice(0, 12).join(", ") + (nombres.length > 12 ? "…" : ""),
    );
  }
  const campo = ambito === "cuenca" ? "basin" : ambito === "comunidad" ? "community" : "province";
  const dentro = (datos.reservoirs ?? []).filter((embalse) => normalizar(embalse[campo]) === normalizar(elegido));
  const lista = ordenaPorPorcentaje(
    dentro.map((embalse) => ({
      nombre: embalse.name, porcentaje: embalse.percentage, actual: embalse.current,
      capacidad: embalse.capacity, cuenca: embalse.basin, provincia: embalse.province,
      comunidad: embalse.community, id: embalse.id, slug: embalse.slug,
    })),
    orden,
  );
  const recortada = lista.slice(0, limite);
  return {
    datos: {
      ambito, nombre: elegido, criterio, fecha_dato: fecha, embalses_en_total: lista.length,
      resultados: recortada.map((uno) => ({
        nombre: uno.nombre, porcentaje: uno.porcentaje, actual_hm3: uno.actual,
        capacidad_hm3: uno.capacidad, cuenca: uno.cuenca, comunidad: uno.comunidad,
        provincia: uno.provincia, url: uno.slug ? WEB + "/embalse/" + uno.slug : null,
      })),
      atribucion: atribucion(fecha),
    },
    texto: [
      "Embalses de " + (ambito === "cuenca" ? "la cuenca " : "la " + ambito + " ") + elegido +
      " · " + criterio + " · " + lista.length + " con dato",
      "",
      ...recortada.map((uno, indice) =>
        (indice + 1) + ". " + uno.nombre + " — " + texto(uno.porcentaje) + " % (" +
        texto(uno.actual) + " de " + texto(uno.capacidad) + " hm³)"),
      "",
      pestana(fecha),
    ].join("\n"),
  };
}

function rangoDeFechas(argumentos, metadatos) {
  const desde = argumentos.desde ? fechaValida(argumentos.desde, "desde") : null;
  const hasta = argumentos.hasta ? fechaValida(argumentos.hasta, "hasta") : null;
  const anios = argumentos.anios === undefined || argumentos.anios === null
    ? null : entero(argumentos.anios, "anios", { minimo: 1, maximo: 40 });
  const ultimo = desde || hasta ? null : diaISO(metadatos.last);
  let primero = desde;
  let final = hasta;
  if (!primero && !final) {
    const porDefecto = anios ?? 5;
    const corte = new Date((ultimo || new Date().toISOString().slice(0, 10)) + "T00:00:00Z");
    corte.setUTCFullYear(corte.getUTCFullYear() - porDefecto);
    primero = corte.toISOString().slice(0, 10);
    final = ultimo || new Date().toISOString().slice(0, 10);
  } else if (!primero) {
    primero = anios ? restarAnios(final, anios) : "1988-01-01";
  } else if (!final) {
    final = ultimo || new Date().toISOString().slice(0, 10);
  }
  if (primero > final) throw new ErrorPeticion("desde (" + primero + ") es posterior a hasta (" + final + ")");
  return { desde: primero, hasta: final, anios };
}

function restarAnios(fecha, anios) {
  const cuando = new Date(fecha + "T00:00:00Z");
  cuando.setUTCFullYear(cuando.getUTCFullYear() - anios);
  return cuando.toISOString().slice(0, 10);
}

async function historico(argumentos) {
  const ambito = String(argumentos.ambito ?? "nacional").toLowerCase();
  if (!["nacional", "cuenca"].includes(ambito)) throw new ErrorPeticion("ambito es nacional o cuenca");
  const agrupar = String(argumentos.agrupar ?? "semana").toLowerCase();
  if (!["semana", "anio"].includes(agrupar)) throw new ErrorPeticion("agrupar es semana o anio");

  const datos = await cargar("/data/history.json");
  const meta = datos.meta ?? {};
  const fecha = diaISO(meta.last);
  const rango = rangoDeFechas(argumentos, meta);

  let serie = datos.national ?? [];
  let etiqueta = "España";
  if (ambito === "cuenca") {
    const nombre = cadenaRequerida(argumentos.nombre, "nombre");
    const cuencas = Object.keys(datos.basins ?? {});
    const elegida = cuencas.find((cuenca) => parece(cuenca, nombre));
    if (!elegida) {
      throw new ErrorPeticion("no hay serie por cuenca para «" + nombre + "». Las cuencas son: " + cuencas.join(", "));
    }
    serie = datos.basins[elegida] ?? [];
    etiqueta = elegida;
  }

  const dias = datos.days ?? [];
  const cobertura = datos.coverage ?? [];
  const puntos = [];
  for (let indice = 0; indice < dias.length; indice += 1) {
    const dia = fechaDeDia(dias[indice]);
    if (dia < rango.desde || dia > rango.hasta) continue;
    puntos.push({ fecha: dia, porcentaje: serie[indice] ?? null, embalses_con_dato: cobertura[indice] ?? null });
  }
  const conDato = puntos.filter((punto) => punto.porcentaje !== null);
  if (!conDato.length) {
    throw new ErrorPeticion("entre " + rango.desde + " y " + rango.hasta + " no hay semanas con dato");
  }
  const valores = conDato.map((punto) => Number(punto.porcentaje));
  const resumen = {
    puntos: puntos.length,
    primero: conDato[0].fecha,
    ultimo: conDato[conDato.length - 1].fecha,
    minimo: Math.min(...valores),
    maximo: Math.max(...valores),
    media: Math.round((valores.reduce((suma, valor) => suma + valor, 0) / valores.length) * 10) / 10,
    minimo_en: conDato[valores.indexOf(Math.min(...valores))].fecha,
    maximo_en: conDato[valores.indexOf(Math.max(...valores))].fecha,
  };

  const avisos = [];
  if (meta.reliableFrom && Number(rango.desde.slice(0, 4)) < Number(meta.reliableFrom)) {
    avisos.push("antes de " + meta.reliableFrom + " el boletín cubría menos embalses: " + (meta.coverageNote ?? ""));
  }

  if (agrupar === "anio") {
    const anios = (datos.years ?? [])
      .filter((anio) => anio.year >= Number(rango.desde.slice(0, 4)) && anio.year <= Number(rango.hasta.slice(0, 4)))
      .map((anio) => ({
        anio: anio.year, media: anio.avg, minimo: anio.min, maximo: anio.max,
        semanas: anio.weeks, embalses_con_dato: anio.coverage,
      }));
    if (!anios.length) throw new ErrorPeticion("no hay años con dato en ese rango");
    return {
      datos: {
        ambito, nombre: etiqueta, agrupar, desde: rango.desde, hasta: rango.hasta,
        fecha_dato: fecha, anios, avisos, atribucion: atribucion(fecha),
      },
      texto: [
        "Serie anual · " + etiqueta + " · " + rango.desde + " a " + rango.hasta,
        "",
        "año   media   mínimo   máximo   semanas",
        ...anios.map((anio) =>
          anio.anio + "  " + texto(anio.media) + " %   " + texto(anio.minimo) + " %   " +
          texto(anio.maximo) + " %   " + anio.semanas),
        "",
        ...avisos,
        pestana(fecha),
      ].join("\n"),
    };
  }

  return {
    datos: {
      ambito, nombre: etiqueta, agrupar, desde: rango.desde, hasta: rango.hasta,
      fecha_dato: fecha, resumen, semanas: puntos, avisos, atribucion: atribucion(fecha),
    },
    texto: [
      "Serie semanal · " + etiqueta + " · " + rango.desde + " a " + rango.hasta,
      resumen.puntos + " semanas con dato · mínimo " + texto(resumen.minimo) + " % (" +
      resumen.minimo_en + ") · máximo " + texto(resumen.maximo) + " % (" + resumen.maximo_en +
      ") · media " + texto(resumen.media) + " %",
      "",
      ...puntos.filter((punto) => punto.porcentaje !== null).slice(-12).map((punto) =>
        punto.fecha + "  " + texto(punto.porcentaje) + " %  (" + miles(punto.embalses_con_dato) + " embalses)"),
      "",
      ...avisos,
      pestana(fecha),
    ].join("\n"),
  };
}

async function records(argumentos) {
  const nombre = cadenaRequerida(argumentos.nombre, "nombre");
  const limite = entero(argumentos.limite, "limite", { minimo: 1, maximo: 20, defecto: 5 });
  const [reservorios, marcas] = await Promise.all([
    cargar("/data/reservoirs.json"),
    cargar("/data/records.json"),
  ]);
  const fecha = diaISO(reservorios.meta?.sourceUpdatedAt) || diaISO(marcas.meta?.last);
  const encontrados = eligeMejores(reservorios.reservoirs ?? [], nombre, limite);
  if (!encontrados.length) {
    throw new ErrorPeticion("ningún embalse se llama como «" + nombre + "».");
  }
  const filas = [];
  for (const embalse of encontrados) {
    const marca = (marcas.reservoirs ?? {})[embalse.id];
    if (!marca) continue;
    const capacidad = Number(embalse.capacity ?? 0);
    filas.push({
      id: embalse.id,
      nombre: embalse.name,
      cuenca: embalse.basin ?? null,
      capacidad_hm3: embalse.capacity ?? null,
      maximo_hm3: marca.max,
      maximo_en: marca.maxAt,
      maximo_porcentaje: capacidad ? Math.round((1000 * Number(marca.max)) / capacidad) / 10 : null,
      minimo_hm3: marca.min,
      minimo_en: marca.minAt,
      minimo_porcentaje: capacidad ? Math.round((1000 * Number(marca.min)) / capacidad) / 10 : null,
      semanas: marca.weeks,
    });
  }
  if (!filas.length) throw new ErrorPeticion("no hay récords publicados para «" + nombre + "».");
  return {
    datos: {
      consulta: nombre,
      fecha_dato: fecha,
      serie_desde: diaISO(marcas.meta?.first),
      serie_hasta: diaISO(marcas.meta?.last),
      minimo_semanas: marcas.meta?.minWeeks ?? null,
      embalses: filas,
      atribucion: atribucion(fecha),
    },
    texto: [
      filas.length === 1 ? "Récords de un embalse" : "Récords de " + filas.length + " embalses",
      "",
      ...filas.flatMap((fila) => [
        fila.nombre + " (" + (fila.cuenca ?? "") + ")",
        "  máximo  " + texto(fila.maximo_hm3) + " hm³ (" + texto(fila.maximo_porcentaje) + " %) el " + fila.maximo_en,
        "  mínimo  " + texto(fila.minimo_hm3) + " hm³ (" + texto(fila.minimo_porcentaje) + " %) el " + fila.minimo_en,
        "  " + miles(fila.semanas) + " semanas de serie · capacidad " + texto(fila.capacidad_hm3) + " hm³",
      ]),
      "",
      "Serie desde " + diaISO(marcas.meta?.first) + " hasta " + diaISO(marcas.meta?.last) + ".",
      pestana(fecha),
    ].join("\n"),
  };
}

async function estadoDatos() {
  const [catalogo, reservorios, historia, marcas] = await Promise.all([
    cargar("/api/catalog.json"),
    cargar("/data/reservoirs.json"),
    cargar("/data/history.json"),
    cargar("/data/records.json"),
  ]);
  const fecha = diaISO(catalogo.dataDate) || diaISO(reservorios.meta?.sourceUpdatedAt);
  const resumen = {
    fecha_dato: fecha,
    generado: catalogo.generatedAt ?? null,
    version: catalogo.version ?? null,
    embalses: catalogo.counts?.embalses ?? null,
    comunidades: catalogo.counts?.comunidades ?? null,
    provincias: catalogo.counts?.provincias ?? null,
    cuencas: catalogo.counts?.cuencas ?? null,
    con_nivel: reservorios.meta?.counts?.withLevel ?? null,
    total_nacional_hm3: reservorios.meta?.totals?.current ?? null,
    capacidad_nacional_hm3: reservorios.meta?.totals?.capacity ?? null,
    porcentaje_nacional: reservorios.meta?.totals?.percentage ?? null,
    variacion_semanal_hm3: reservorios.meta?.totals?.variation ?? null,
    serie: {
      desde: diaISO(historia.meta?.first),
      hasta: diaISO(historia.meta?.last),
      semanas: historia.meta?.weeks ?? null,
      embalses: historia.meta?.reservoirs ?? null,
      fiable_desde: historia.meta?.reliableFrom ?? null,
    },
    records: {
      desde: diaISO(marcas.meta?.first),
      hasta: diaISO(marcas.meta?.last),
      minimo_semanas: marcas.meta?.minWeeks ?? null,
    },
    fuentes: (catalogo.sources ?? []).map((fuente) => ({
      nombre: fuente.name, url: fuente.url, para_que: fuente.usedFor,
    })),
    atribucion: atribucion(fecha),
  };
  return {
    datos: resumen,
    texto: [
      "Estado de los datos · " + fecha,
      "",
      "Embalses: " + miles(resumen.embalses) + " en total, " + miles(resumen.con_nivel) + " con nivel publicado.",
      "Agua embalsada: " + texto(resumen.total_nacional_hm3) + " hm³ de " +
      texto(resumen.capacidad_nacional_hm3) + " hm³ (" + texto(resumen.porcentaje_nacional) + " %). " +
      "Variación semanal: " + texto(resumen.variacion_semanal_hm3) + " hm³.",
      "Serie histórica: " + resumen.serie.desde + " a " + resumen.serie.hasta + " · " +
      miles(resumen.serie.semanas) + " semanas · fiable desde " + resumen.serie.fiable_desde + ".",
      "Récords: " + resumen.records.desde + " a " + resumen.records.hasta + ".",
      "",
      pestana(fecha),
    ].join("\n"),
  };
}

export const HERRAMIENTAS = [
  {
    name: "nivel_embalse",
    title: "Nivel de un embalse",
    description:
      "Cuánta agua tiene un embalse ahora: hectómetros cúbicos, capacidad, porcentaje y variación de la " +
      "última semana. Busca por nombre, sin tildes y con una parte basta. Datos del boletín hidrológico de MITECO.",
    inputSchema: {
      type: "object",
      properties: {
        nombre: { type: "string", description: "Nombre o parte del nombre: «Aguilar», «Buendía»." },
        limite: { type: "integer", minimum: 1, maximum: 20, default: 5, description: "Cuántos embalses devolver si el nombre coincide con varios." },
      },
      required: ["nombre"],
      additionalProperties: false,
    },
    ejecutar: nivelEmbalse,
  },
  {
    name: "ranking",
    title: "Ranking de embalses",
    description:
      "Embalses ordenados por porcentaje de llenado, dentro de una cuenca, comunidad o provincia, o de " +
      "toda España. Sin nombre, ordena las cuencas, comunidades o provincias entre sí. Datos de MITECO.",
    inputSchema: {
      type: "object",
      properties: {
        ambito: {
          type: "string", enum: ["nacional", "cuenca", "comunidad", "provincia"], default: "nacional",
          description: "Sobre qué agrupar: nacional, cuenca, comunidad o provincia.",
        },
        nombre: {
          type: "string",
          description: "Cuenca, comunidad o provincia concreta: «Duero», «Andalucía», «Ávila». Sin nombre, se ordenan los grupos entre sí.",
        },
        limite: { type: "integer", minimum: 1, maximum: 100, default: 10, description: "Cuántas filas devolver." },
        orden: {
          type: "string", enum: ["llenos", "vacios"], default: "llenos",
          description: "Los más llenos primero o los más vacíos primero.",
        },
      },
      additionalProperties: false,
    },
    ejecutar: ranking,
  },
  {
    name: "historico",
    title: "Serie histórica",
    description:
      "Serie semanal o anual del agua embalsada en España o en una cuenca, entre dos fechas o para los " +
      "últimos años. Serie nacional desde 1988, del boletín hidrológico de MITECO.",
    inputSchema: {
      type: "object",
      properties: {
        ambito: { type: "string", enum: ["nacional", "cuenca"], default: "nacional" },
        nombre: { type: "string", description: "Cuenca, si ambito es «cuenca»: «Duero», «Ebro»." },
        desde: { type: "string", description: "Primer día, AAAA-MM-DD." },
        hasta: { type: "string", description: "Último día, AAAA-MM-DD." },
        anios: { type: "integer", minimum: 1, maximum: 40, description: "Alternativa a las fechas: cuántos años hacia atrás." },
        agrupar: { type: "string", enum: ["semana", "anio"], default: "semana", description: "Punto por semana o resumen por año." },
      },
      additionalProperties: false,
    },
    ejecutar: historico,
  },
  {
    name: "records",
    title: "Récords de un embalse",
    description:
      "El máximo y el mínimo de agua almacenada de un embalse en toda su serie, con las fechas en que " +
      "ocurrieron y las semanas de datos disponibles. Fuente: MITECO.",
    inputSchema: {
      type: "object",
      properties: {
        nombre: { type: "string", description: "Nombre o parte del nombre del embalse." },
        limite: { type: "integer", minimum: 1, maximum: 20, default: 5 },
      },
      required: ["nombre"],
      additionalProperties: false,
    },
    ejecutar: records,
  },
  {
    name: "estado_datos",
    title: "Estado de los datos",
    description:
      "De cuándo son los datos: fecha del boletín, total nacional, cobertura de la serie histórica y " +
      "récords, y las fuentes citadas con su enlace (MITECO).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    ejecutar: estadoDatos,
  },
];
