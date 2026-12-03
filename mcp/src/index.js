// Worker del MCP de Embalses: JSON-RPC 2.0 por POST en /mcp, sin sesión y sin
// claves. Solo lee los JSON que ya publica la web de Embalses por HTTPS: aquí
// no hay base de datos, ni almacenamiento, ni nada que guardar.

import { VERSION, manejarMcp } from "./servidor.js";

const WEB = "https://embalses.mirloapps.es";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, GET, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version",
  "access-control-max-age": "86400",
};

const PAGINA = `<!doctype html>
<html lang="es">
<meta charset="utf-8">
<title>MCP · Embalses España</title>
<body style="font:16px/1.6 system-ui,sans-serif;max-width:44rem;margin:3rem auto;padding:0 1rem">
<h1>MCP · Embalses España</h1>
<p>Servidor <a href="https://modelcontextprotocol.io">MCP</a> con los datos del boletín hidrológico
semanal de MITECO: nivel de cada embalse, ranking por cuenca, comunidad o provincia, serie histórica
y récords.</p>
<p><code>POST /mcp</code> · JSON-RPC 2.0 sobre Streamable HTTP, sin sesión y sin clave.
<code>GET /health</code> devuelve el estado.</p>
<p>Herramientas: <code>nivel_embalse</code>, <code>ranking</code>, <code>historico</code>,
<code>records</code> y <code>estado_datos</code>.</p>
<p>Los mismos datos, con mapas y fichas por embalse, en la web
<a href="https://www.mirloapps.es/embalses/">mirloapps.es/embalses</a> y en las apps
<a href="https://apps.apple.com/es/app/embalses-espa%C3%B1a/id6758863322">iOS</a> y
<a href="https://play.google.com/store/apps/details?id=com.paoloac.embalses">Android</a>.</p>
<p>Datos: <a href="https://www.miteco.gob.es/es/agua/temas/evaluacion-de-los-recursos-hidricos/boletin-hidrologico/default.aspx">MITECO ·
Boletín hidrológico</a> · <a href="${WEB}">embalses.mirloapps.es</a>.</p>
</body>
</html>`;

export default {
  async fetch(peticion) {
    const url = new URL(peticion.url);

    if (peticion.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (url.pathname === "/mcp") {
      if (peticion.method !== "POST") {
        return new Response("este servidor MCP solo habla POST", {
          status: 405,
          headers: { allow: "POST", "content-type": "text/plain; charset=utf-8", ...CORS },
        });
      }
      return manejarMcp(peticion);
    }
    if (url.pathname === "/health") {
      return new Response(JSON.stringify({ status: "ok", servidor: "embalses-mcp", version: VERSION }), {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8", ...CORS },
      });
    }
    if (url.pathname === "/" && peticion.method === "GET") {
      return new Response(PAGINA, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
    }
    return new Response("no encontrado", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  },
};
