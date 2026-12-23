# Statuspage

Muchos servicios en línea publican su estado en una página hecha con
[Atlassian Statuspage](https://www.atlassian.com/software/statuspage): GitHub,
Cloudflare, Discord, OpenAI, Dropbox, Reddit, Nabu Casa (Home Assistant
Cloud), Ring, SmartThings… Esta integración lleva esas páginas a Gladys: cada
servicio seguido se convierte en un dispositivo con su nivel de alerta, sus
incidentes en curso y sus mantenimientos, las escenas reaccionan cuando empieza
o termina un incidente, y un widget del panel lo muestra todo de un vistazo.

Lee la API pública de las páginas (`/api/v2/summary.json`): sin cuenta ni
clave. Las páginas de incident.io que sirven el mismo formato también
funcionan.

Probada con las páginas reales de GitHub, Cloudflare, Discord, OpenAI, Notion,
Supabase, Nabu Casa, Scaleway y otras el 23/12/2026: todo operativo,
incidentes en curso, mantenimientos, componentes degradados, una página que no
es una Statuspage, una dirección sin página. Sus comentarios son bienvenidos en
[las issues](https://github.com/guim31/gladys-statuspage/issues).

## Lo que necesita

- Gladys Assistant 5.1.0 o posterior.
- Acceso a internet desde Gladys.

## Primeros pasos

### 1. Añadir los servicios que seguir

En Gladys, **Integraciones → Statuspage → Descubrir**: los servicios conocidos
ya aparecen (Atlassian, Box, Claude, Cloudflare, DigitalOcean, Discord, Docker,
Dropbox, ecobee, Epic Games, Figma, GitHub, Jira, Linear, Nabu Casa, Netlify,
Notion, npm, OpenAI, Reddit, Ring, Scaleway, Sentry, SmartThings, Supabase,
Tailscale, Twilio, Ubiquiti, Vercel). Añada los que le interesen: solo se leen
los servicios añadidos.

### 2. Otras páginas (opcional)

En **Configuración**, **Otras páginas de estado**: las direcciones de otras
páginas hechas con Statuspage, separadas por comas, por ejemplo
`https://status.example.com`. También vale una URL copiada del navegador. Cada
página se comprueba (debe responder a la API v2 de Statuspage) y luego se
propone en la pestaña Descubrir con su nombre. Una página que no responde, o
que no es una Statuspage, se indica bajo el nombre de la integración.

### 3. Componentes (opcional)

Una página de estado enumera componentes («Actions» y «Git Operations» en
GitHub, «WARP» en Cloudflare). En **Componentes que seguir**, escriba sus
nombres como en la página, separados por comas: cada uno encontrado en una
página seguida se propone en la pestaña Descubrir como un dispositivo propio,
llamado «GitHub · Actions». Las mayúsculas y los acentos no cuentan. Los
componentes de un servicio conocido aparecen una vez añadido el servicio.

### 4. Opciones

- **Intervalo de actualización**: 5, 10, 15 o 30 minutos. Una petición por
  página seguida cada vez.
- **Idioma de los nombres**: el idioma de los nombres de las funciones
  (fijados al añadir un dispositivo), de los estados y de los resultados de
  escena. Francés por defecto.

**Probar las páginas** lee al momento cada página seguida e indica cuántas han
respondido, los incidentes y los mantenimientos en curso, o lo que ha fallado.

## Los dispositivos

Un servicio tiene cinco funciones:

| Función                    | Valor                                                                                                             |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Nivel de alerta**        | 0 a 3: el indicador de estado de la página (ninguno, menor, grave, crítico). Gladys muestra «Sin riesgo» a «Alto» |
| **Estado**                 | lo mismo en palabras: Operativo, Interrupción menor, Interrupción grave, Interrupción crítica, En mantenimiento   |
| **Incidentes en curso**    | los incidentes sin resolver                                                                                       |
| **Incidente en curso**     | el título del más reciente, «Ningún incidente» si no hay                                                          |
| **Mantenimiento en curso** | sí mientras dura un mantenimiento                                                                                 |

Un componente tiene tres: **Nivel de alerta** (0 operativo, 1 rendimiento
degradado, 2 interrupción parcial, 3 interrupción grave), **Estado** y
**Mantenimiento en curso**.

Los dispositivos aparecen «inaccesibles» mientras su página no responde, igual
que un componente retirado de su página.

## Panel

El widget **Servicios en línea** muestra tres mosaicos (servicios afectados,
incidentes en curso, mantenimientos), luego los incidentes (título, servicio) y
cada servicio seguido, los más afectados primero. En sus ajustes, elija
servicios o componentes (vacío: todos los servicios seguidos), y oculte los
incidentes o el botón **Actualizar**, que vuelve a leer las páginas.

## Escenas

### Disparadores

- **Empieza un incidente**: un servicio seguido declara un nuevo incidente.
  Filtros: los servicios, el impacto (sin impacto, menor, grave, crítico).
  Variables: el servicio, el título del incidente, su impacto, el enlace al
  incidente.
- **Termina un incidente**: se resuelve un incidente. Filtro: los servicios.
  Variables: el servicio, el título, la duración en minutos.

Los incidentes ya abiertos cuando una página se lee por primera vez no se
anuncian. Un reinicio de Gladys o de la integración no pierde nada: lo que
empezó o terminó entretanto se anuncia una vez.

### Acciones

- **Estado de un servicio**: para un servicio o un componente, el nivel de
  alerta, el estado, los incidentes en curso y sus títulos, el mantenimiento, y
  una frase como «GitHub: Interrupción menor. Incidentes en curso: Actions
  delayed.».
- **Resumen de los servicios**: para todos los servicios seguidos, o los
  elegidos, cuántos están afectados y cuáles, los incidentes en curso, los
  mantenimientos y una frase para un mensaje.

### Ideas de escenas

- Cuando empiece un incidente en Nabu Casa, enviar un mensaje: «El acceso
  remoto puede fallar: {{title}}».
- Cada mañana, leer el resumen de los servicios y enviar su frase.
- Una condición «nivel de alerta de GitHub ≥ 2» antes de una escena que
  dependa de ello.

## Solución de problemas

- **«Dirección no válida»**: la dirección no es una dirección web. Escríbala
  como `https://status.example.com`.
- **«No es una página de Statuspage (API v2)»**: la página está hecha con otra
  herramienta (Better Stack, Instatus, status.io…). Solo se leen Statuspage y
  su formato.
- **«Ninguna página de estado aquí»**: la página responde 404 en
  `/api/v2/summary.json`. Compruebe la dirección en el sitio del servicio.
- **«Ninguna página responde»**: Gladys no accede a internet.
- Un componente no se propone: compruebe su nombre en la página, y que el
  servicio está añadido (o su dirección escrita en la configuración).

## Límites

- Cada cinco minutos como mucho: una página de estado cambia cuando su equipo
  publica una actualización, a menudo después del inicio de la avería.
- El estado es el que declara el servicio: una avería que aún no ha reconocido
  no se ve.
- La API pública de Statuspage no tiene clave ni cuota documentada; la
  integración lee cada página seguida una vez por intervalo, con un User-Agent
  claro.
- Un incidente conserva su título en el idioma de la página (a menudo inglés).
- Sin relación con Atlassian ni con los servicios citados.
