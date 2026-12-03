# embalses

Consulta desde el terminal el boletín hidrológico semanal del MITECO: cuánta agua tiene un embalse, cuánto ha cambiado en la última semana y cómo queda frente a la misma semana de los años anteriores.

## De dónde salen los datos

Cada martes el Ministerio para la Transición Ecológica publica el [boletín hidrológico](https://www.miteco.gob.es/es/agua/temas/evaluacion-de-los-recursos-hidricos/boletin-hidrologico.html). En esa misma página cuelga un ZIP con `BD-Embalses.mdb`, una base de datos Access con la serie semanal desde octubre de 1987: 402 embalses repartidos en 16 cuencas, con capacidad total, agua almacenada y una marca para los de uso hidroeléctrico. Los datos van siempre a martes.

El script descarga el ZIP, lee el `.mdb` con mdbtools y guarda el resultado en una base SQLite en caché. La primera ejecución tarda unos quince segundos; las siguientes, menos de una décima de segundo.

## Requisitos

Python 3.9 o superior y mdbtools. No hay que instalar ningún paquete de Python: todo va con la biblioteca estándar.

mdbtools es la pieza que sabe abrir el Access.

```
brew install mdbtools          # macOS
sudo apt install mdbtools      # Debian, Ubuntu
sudo pacman -S mdbtools        # Arch
```

Al reconstruir la caché, el script comprueba que `mdb-tables` y `mdb-export` están disponibles y, si falta alguno, lo dice con el comando que hay que ejecutar.

## Instalación

```
git clone https://github.com/paoloacx/embalses-cli.git
cd embalses-cli
install -m 755 embalses /usr/local/bin/embalses
```

Si no quieres copiarlo al PATH, también funciona tal cual con `./embalses`.

## Comandos

Los tres aceptan `--json` y `--csv`. Los ejemplos de aquí abajo están hechos con el boletín del 24 de noviembre de 2026, así que los números cambiarán en la próxima publicación.

### buscar

Lista los embalses que coincidan con el nombre. No distingue mayúsculas ni tildes y vale con un trozo del nombre.

```
$ embalses buscar agui
Aguijón, El       Guadiana
Aguilar           Duero
Torre del Águila  Guadalquivir
```

Imprime el nombre y la cuenca. Si no hay coincidencias, sale con código 1.

### estado

Último dato de un embalse, la variación respecto a la semana anterior y el mismo dato en la misma semana de cada año del que hay datos.

```
$ embalses estado Aguilar
Aguilar — Duero
  Último dato        2026-11-24   100,0 hm³ de 247,0 hm³ (40,5 %)
  Semana anterior    2026-11-17   99,0 hm³   +1,0 hm³ (+1,0 %)

  Misma semana de años anteriores
    año   fecha       agua actual       %  variación
    2025  2025-11-25    143,0 hm³  57,9 %  -43,0 hm³  (-30,1 %)
    2024  2024-11-26    163,0 hm³  66,0 %  -63,0 hm³  (-38,7 %)
    2023  2023-11-21     74,0 hm³  30,0 %  +26,0 hm³  (+35,1 %)
    ...
    1988  1988-11-22     ...
```

La columna `variación` compara el último dato con el de ese año, y el porcentaje entre paréntesis es la variación relativa. Para cada año se toma el martes más cercano a la misma fecha, con un margen de siete días, de forma que la comparación cae en la semana equivalente y no en un dato de otro mes.

La tabla llega hasta 1988 si el embalse tiene serie desde entonces. Algunos empezaron después y su comparación es más corta.

Si el nombre coincide con varios embalses, imprime un bloque por cada uno.

### cuenca

Lo mismo, pero sumando todos los embalses de una cuenca.

```
$ embalses cuenca Segura
Cuenca: Segura
  Embalses con dato  15
  Último dato        2026-11-24   522,0 hm³ de 1.140,0 hm³ (45,8 %)
  Semana anterior    2026-11-17   530,0 hm³   -8,0 hm³ (-1,5 %)

  Misma semana de años anteriores
    año   fecha       agua actual       %   variación
    2025  2025-11-25    234,0 hm³  20,5 %  +288,0 hm³  (+123,1 %)
    ...
```

El nombre de la cuenca se busca igual que los embalses, por texto. Por ejemplo, `embalses cuenca cataluna` encuentra "Cuencas Internas de Cataluña", y `embalses cuenca interna` devuelve las dos cuencas internas porque coinciden las dos.

Las capacidades y los volúmenes van en hm³. El porcentaje es el agua almacenada sobre la capacidad total de ese mismo día, que en algunos embalses ha cambiado con los años.

## JSON y CSV

Con `--json` sale una lista con un objeto por embalse o por cuenca. En `estado` cada objeto trae `embalse`, `cuenca`, `ultimo`, `semana_anterior` y `anios_anteriores`; en `cuenca`, donde no hay embalse, trae `cuenca` y el resto igual. Los campos numéricos van con punto decimal y `null` cuando no se pueden calcular.

```
$ embalses estado Aguilar --json
[
  {
    "embalse": "Aguilar",
    "cuenca": "Duero",
    "ultimo": {
      "fecha": "2026-11-24",
      "agua_total_hm3": 247.0,
      "agua_actual_hm3": 100.0,
      "porcentaje": 40.5
    },
    "semana_anterior": {
      "fecha": "2026-11-17",
      "agua_total_hm3": 247.0,
      "agua_actual_hm3": 99.0,
      "porcentaje": 40.1,
      "variacion_hm3": 1.0,
      "variacion_pct": 1.0
    },
    ...
  }
]
```

En las cuencas, `ultimo` lleva además `embalses_con_dato`.

`--csv` da una fila por observación, en formato largo: una para el último dato, otra para la semana anterior y una por cada año. La columna `referencia` dice cuál es cada una (`actual`, `semana_anterior` o el año). Es el formato que conviene si vas a cargar esto en una hoja de cálculo o en pandas.

```
$ embalses estado Aguilar --csv
embalse,cuenca,referencia,fecha,agua_total_hm3,agua_actual_hm3,porcentaje,variacion_hm3,variacion_pct
Aguilar,Duero,actual,2026-11-24,247.0,100.0,40.5,,
Aguilar,Duero,semana_anterior,2026-11-17,247.0,99.0,40.1,1.0,1.0
Aguilar,Duero,2025,2025-11-25,247.0,143.0,57.9,-43.0,-30.1
```

En `cuenca` las columnas son las mismas salvo que desaparece `embalse`, porque la primera ya es la cuenca.

## Caché

Los datos se guardan en `~/.cache/embalses`, unos 33 MB. En cada ejecución se comprueba si el ZIP ha cambiado, y solo se vuelve a procesar cuando el ministerio publica uno nuevo. Esa comprobación se hace como mucho una vez cada seis horas, así que si el boletín sale a media mañana puede que la primera consulta del día todavía devuelva el de la semana pasada.

Para forzar la descarga basta con borrar la carpeta:

```
rm -rf ~/.cache/embalses
```

Una caché válida puede consultarse sin mdbtools. Si no hay red, el programa avisa por stderr y responde con lo que tenga en caché. La ubicación se puede mover con `XDG_CACHE_HOME`.

## Dependencia del boletín del MITECO

Todo lo que imprime el programa sale del ZIP semanal del ministerio, así que depende de que ese fichero siga publicándose y mantenga la estructura. El enlace se busca en la página del boletín, de modo que si el ministerio cambia la ruta, el programa la encuentra igual. Lo que sí rompería el programa es un cambio en el contenido de la base: hoy tiene una única tabla, `T_Datos Embalses 1988-2026`, con los campos `AMBITO_NOMBRE`, `EMBALSE_NOMBRE`, `FECHA`, `AGUA_TOTAL`, `AGUA_ACTUAL` y `ELECTRICO_FLAG`, y las fechas y los decimales vienen en formato español, con coma.

El proyecto no tiene nada que ver con el MITECO. Los datos son suyos; esto es solo una forma cómoda de consultarlos.

## Versión web

Si prefieres no pasar por el terminal, los mismos datos con mapas y series por cuenca, comunidad autónoma y embalse están en [embalses.mirloapps.es](https://embalses.mirloapps.es/).

## MCP

Los mismos datos, para asistentes de IA: un servidor [MCP](https://modelcontextprotocol.io) en
Cloudflare con cinco herramientas —`nivel_embalse`, `ranking`, `historico`, `records` y
`estado_datos`— que lee por HTTPS los JSON que publica la web y no guarda nada.

```json
{
  "mcpServers": {
    "embalses": {
      "url": "https://embalses-mcp.paolocorreyero.workers.dev/mcp"
    }
  }
}
```

Cada respuesta cita la fuente (MITECO), dice la fecha del dato y enlaza a la
[web](https://www.mirloapps.es/embalses/) y a las apps ([iOS](https://apps.apple.com/es/app/embalses-espa%C3%B1a/id6758863322),
[Android](https://play.google.com/store/apps/details?id=com.paoloac.embalses)). El código, las
herramientas y cómo desplegarlo están en [`mcp/`](mcp/README.md).

## Pruebas ampliadas (28 de noviembre de 2026)

Ejecutadas en Linux: comparación exacta de las 725.717 filas de los 402 embalses con el MDB original; sumas de las 16 cuencas; 2.460 ejecuciones de comandos con texto, JSON y CSV sobre la caché real. Probados nombres con acentos, mayúsculas, comas y fragmentos; cero, nulos, serie corta, red caída y ausencia de caché.

Corregidos: búsqueda literal de `%` y `_`, capacidad cero visible, uso de caché sin mdbtools, rechazo de números inválidos/no finitos y descarga sin petición condicional cuando falta la base local. Una observación antigua no se etiqueta como semana anterior si no dista exactamente siete días. Caché corrupta: error explícito y código 2, sin números inventados. Sin coincidencias: código 1 y diagnóstico por stderr, también con JSON/CSV. No se han ejecutado pruebas en macOS ni Windows.

## Licencia

GPL-3.0. Puedes usar, copiar y modificar el código. Si distribuyes una versión modificada, tiene que ir con esta misma licencia y con el código a la vista. Las versiones publicadas antes de este cambio siguen bajo MIT para quien ya las tenga.
