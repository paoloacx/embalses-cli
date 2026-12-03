# MCP de Embalses

Servidor [MCP](https://modelcontextprotocol.io) con el boletín hidrológico semanal de MITECO: nivel de
cada embalse, ranking por cuenca, comunidad o provincia, serie histórica y récords. Corre como Worker
de Cloudflare y **solo lee** los JSON que publica <https://embalses.mirloapps.es>: no hay base de
datos, ni almacenamiento, ni claves.

```
POST /mcp     JSON-RPC 2.0 sobre Streamable HTTP, sin sesión y sin clave
GET  /mcp     405 (solo admite POST)
GET  /health  estado del Worker
```

## Conectarlo

```json
{
  "mcpServers": {
    "embalses": {
      "url": "https://embalses-mcp.paolocorreyero.workers.dev/mcp"
    }
  }
}
```

## La web y las apps

Cada respuesta lleva la fecha del dato y el enlace a la web y a las apps que publican lo mismo con
mapas y fichas por embalse:

- Web: <https://www.mirloapps.es/embalses/>
- iOS: <https://apps.apple.com/es/app/embalses-espa%C3%B1a/id6758863322>
- Android: <https://play.google.com/store/apps/details?id=com.paoloac.embalses>

## Herramientas

| Herramienta | Para qué |
|---|---|
| `nivel_embalse` | agua embalsada, capacidad, porcentaje y variación semanal de un embalse, por nombre |
| `ranking` | embalses ordenados por porcentaje de llenado dentro de una cuenca, comunidad o provincia; sin nombre, ordena los grupos entre sí |
| `historico` | serie semanal o anual del agua embalsada en España o en una cuenca, por fechas o por años |
| `records` | máximo y mínimo de un embalse en toda su serie, con las fechas |
| `estado_datos` | fecha del dato, total nacional, cobertura de las series y fuentes citadas |

Todas las respuestas llevan `structuredContent` para programas y un texto para leer, y las dos cosas
citan la fuente (`Fuente: MITECO`, sin enlace), dicen la fecha del dato y enlazan a la web y a las
apps. Si un nombre no existe, el error dice qué
nombres sí hay; si un límite se pasa del máximo, dice cuál es el máximo y no recorta nada en
silencio.

## Ejemplo

```sh
curl -s https://embalses-mcp.paolocorreyero.workers.dev/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"nivel_embalse","arguments":{"nombre":"Aguilar"}}}'
```

```
Un embalse para «Aguilar»

Aguilar (Duero · Castilla y León) 103 hm³ de 247 hm³ · 41,7 % · +3 hm³ en la semana

Embalses España · web: https://www.mirloapps.es/embalses/ · iOS: … · Android: … · datos del 2026-12-01
Fuente: MITECO
```

## Datos

Salen de estos cinco ficheros de la web, sin transformarlos:

| Fichero | Qué aporta |
|---|---|
| `/data/reservoirs.json` | niveles, capacidad, cuenca, comunidad, provincia y totales |
| `/data/history.json` | serie semanal nacional y por cuenca, resumen anual y estacional |
| `/data/records.json` | máximos y mínimos por embalse |
| `/data/regions.json` | comunidades y provincias en GeoJSON |
| `/api/catalog.json` | fuentes, fecha del dato y recuentos |

Los cuatro primeros se piden por HTTPS en cada consulta, con un recordatorio en memoria del isolate de
cinco minutos para no repetir la misma descarga; en disco no se guarda nada. `regions.json` no se
descarga: la comunidad y la provincia de cada embalse ya vienen en `reservoirs.json`.

Los datos son del **boletín hidrológico del MITECO**: los publica la web de Embalses y este servidor
solo los lee.

## Qué recursos usa

Un Worker y ya está: sin base de datos, sin almacenamiento de objetos, sin KV, sin cron y sin claves
que guardar. Cada consulta pide a la web solo los ficheros que necesita y no deja nada detrás.

## Desarrollo

```sh
cd mcp
npm install
npm test          # 20 pruebas sin red, con fetch sustituido por JSON de ejemplo
npm run dev       # http://localhost:8787/mcp
npm run deploy    # npx wrangler deploy
```

El despliegue crea el Worker `embalses-mcp` en tu cuenta y queda en
`https://embalses-mcp.<tu-subdominio>.workers.dev/mcp`. No hay que crear ninguna base de datos ni
pegar ningún secreto.
