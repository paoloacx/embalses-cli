// Lectura de los JSON que publica la web de Embalses. Nada se guarda: cada
// dato se pide por HTTPS y, como mucho, se recuerda unos minutos en la memoria
// del isolate para no repetir la misma descarga dentro de una misma petición.

export const BASE = "https://embalses.mirloapps.es";
export const FUENTE = {
  nombre: "MITECO · Boletín hidrológico",
  url: "https://www.miteco.gob.es/es/agua/temas/evaluacion-de-los-recursos-hidricos/boletin-hidrologico/default.aspx",
};

// La web y las apps que publican estos mismos datos: van en cada respuesta.
export const APP = {
  nombre: "Embalses España",
  web: "https://www.mirloapps.es/embalses/",
  apps: [
    {
      plataforma: "iOS",
      tienda: "App Store",
      url: "https://apps.apple.com/es/app/embalses-espa%C3%B1a/id6758863322",
    },
    {
      plataforma: "Android",
      tienda: "Google Play",
      url: "https://play.google.com/store/apps/details?id=com.paoloac.embalses",
    },
  ],
};

const TTL_MS = 5 * 60 * 1000;
const memoria = new Map();

export class ErrorPeticion extends Error {}

/** Minúsculas, sin tildes y sin espacios de más: para comparar nombres. */
export function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function parece(texto, buscado) {
  const uno = normalizar(texto);
  const otro = normalizar(buscado);
  return otro.length > 0 && (uno === otro || uno.includes(otro));
}

/** Descarga un JSON de la web, con reintento y caché de cinco minutos. */
export async function cargar(ruta, { fetchImpl = globalThis.fetch, ahora = Date.now() } = {}) {
  const guardado = memoria.get(ruta);
  if (guardado && guardado.hasta > ahora) return guardado.datos;

  const url = BASE + ruta;
  let ultimoFallo = null;
  for (let intento = 0; intento < 2; intento += 1) {
    try {
      const respuesta = await fetchImpl(url, {
        headers: { accept: "application/json", "user-agent": "embalses-mcp/1.0" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!respuesta.ok) throw new Error("HTTP " + respuesta.status);
      const datos = await respuesta.json();
      memoria.set(ruta, { datos, hasta: ahora + TTL_MS });
      return datos;
    } catch (error) {
      ultimoFallo = error;
    }
  }
  throw new ErrorPeticion(
    "no se pudo leer " + url + " (" + (ultimoFallo?.message ?? "sin detalle") + "). " +
    "Es la web de Embalses la que publica estos datos; prueba de nuevo en un minuto.",
  );
}

export function olvidarCache() {
  memoria.clear();
}

/** Atribución, fecha y promoción que acompañan a cada respuesta. */
export function atribucion(fechaDato, extra = {}) {
  return {
    fuente: FUENTE.nombre,
    url: FUENTE.url,
    fecha_dato: fechaDato,
    app: {
      nombre: APP.nombre,
      web: APP.web,
      apps: APP.apps,
    },
    ...extra,
  };
}

export function pestana(fechaDato) {
  const tiendas = APP.apps.map((app) => app.plataforma + ": " + app.url).join(" · ");
  return [
    APP.nombre + " · web: " + APP.web + " · " + tiendas,
    "Fuente: " + FUENTE.nombre + " · " + FUENTE.url + " · dato del " + fechaDato,
  ].join("\n");
}

/** Número con coma decimal y sin ceros de relleno. */
export function numero(valor, cifras = 1) {
  if (valor === null || valor === undefined || Number.isNaN(Number(valor))) return null;
  return Number(Number(valor).toFixed(cifras));
}

export function texto(valor, cifras = 1) {
  const limpio = numero(valor, cifras);
  if (limpio === null) return "sin dato";
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: cifras,
  }).format(limpio);
}

export function miles(valor) {
  if (valor === null || valor === undefined) return "sin dato";
  return new Intl.NumberFormat("es-ES").format(valor);
}

export function fechaDeDia(dia) {
  return new Date(Number(dia) * 86_400_000).toISOString().slice(0, 10);
}

export function diaISO(instante) {
  if (!instante) return "";
  return String(instante).slice(0, 10);
}

/** Valida un entero con topes, sin recortar nada en silencio. */
export function entero(valor, nombre, { minimo = 1, maximo = 100, defecto = null } = {}) {
  if (valor === undefined || valor === null || valor === "") {
    if (defecto === null) throw new ErrorPeticion("falta " + nombre);
    return defecto;
  }
  const numeroCrudo = Number(valor);
  if (!Number.isInteger(numeroCrudo)) throw new ErrorPeticion(nombre + " tiene que ser un número entero");
  if (numeroCrudo < minimo || numeroCrudo > maximo) {
    throw new ErrorPeticion(nombre + " va de " + minimo + " a " + maximo + ", no " + numeroCrudo);
  }
  return numeroCrudo;
}

export function cadenaRequerida(valor, nombre) {
  const limpio = String(valor ?? "").trim();
  if (!limpio) throw new ErrorPeticion("falta " + nombre);
  return limpio;
}

export function fechaValida(valor, nombre) {
  const limpio = String(valor ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limpio)) {
    throw new ErrorPeticion(nombre + " va como AAAA-MM-DD, no «" + limpio + "»");
  }
  const cuando = new Date(limpio + "T00:00:00Z");
  if (Number.isNaN(cuando.getTime())) throw new ErrorPeticion(nombre + " no es una fecha real: " + limpio);
  return limpio;
}

/** Lista de nombres que coinciden, para poder decir «¿querías alguno de estos?». */
export function sugerencias(nombres, buscado, tope = 8) {
  const pedido = normalizar(buscado);
  return nombres
    .filter((nombre) => normalizar(nombre).includes(pedido.slice(0, 4)) || parece(nombre, buscado))
    .slice(0, tope);
}
