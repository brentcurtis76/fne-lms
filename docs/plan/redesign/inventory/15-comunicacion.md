# Comunicación (news and events)

Area `15-comunicacion`. Written by `scripts/redesign/inventory.mjs`; do not edit by hand (hand-written input goes in `annotations.json` and `areas.json`).
Read from commit `22738565d` (2026-12-03).

17 screen files, 26 API files, 34 pieces.

## Screens

| Address | File | Lines | Menu | Marks |
|---|---|---|---|---|
| `/admin/correos/campanas/[id]/envio` | `pages/admin/correos/campanas/[id]/envio.tsx` | 329 | — |  |
| `/admin/correos/campanas/[id]` | `pages/admin/correos/campanas/[id]/index.tsx` | 22 | — |  |
| `/admin/correos/campanas/[id]/informe` | `pages/admin/correos/campanas/[id]/informe.tsx` | 122 | — |  |
| `/admin/correos/campanas/[id]/progreso` | `pages/admin/correos/campanas/[id]/progreso.tsx` | 203 | — |  |
| `/admin/correos/campanas/[id]/vista-previa` | `pages/admin/correos/campanas/[id]/vista-previa.tsx` | 145 | — |  |
| `/admin/correos/campanas` | `pages/admin/correos/campanas/index.tsx` | 205 | Personas › Correos |  |
| `/admin/correos/campanas/nueva` | `pages/admin/correos/campanas/nueva.tsx` | 34 | — |  |
| `/admin/correos/contactos/[id]` | `pages/admin/correos/contactos/[id].tsx` | 105 | — |  |
| `/admin/correos/contactos` | `pages/admin/correos/contactos/index.tsx` | 352 | — |  |
| `/admin/correos/importar` | `pages/admin/correos/importar.tsx` | 152 | — |  |
| `/admin/correos/limite-diario` | `pages/admin/correos/limite-diario.tsx` | 115 | — |  |
| `/admin/correos/listas` | `pages/admin/correos/listas.tsx` | 249 | — |  |
| `/admin/correos/pasantias` | `pages/admin/correos/pasantias.tsx` | 90 | — |  |
| `/admin/correos/usuarios` | `pages/admin/correos/usuarios.tsx` | 59 | — |  |
| `/admin/correos/vista-previa` | `pages/admin/correos/vista-previa.tsx` | 192 | — |  |
| `/admin/events` | `pages/admin/events.tsx` | 580 | Comunicación › Eventos |  |
| `/admin/news` | `pages/admin/news.tsx` | 655 | Comunicación › Noticias |  |

## /admin/correos/campanas/[id]/envio

File `pages/admin/correos/campanas/[id]/envio.tsx` · 329 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/campaign-screens.ts:80`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/correos/campaign-screens.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (3)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Continuar» | `{toConfirm}` | `step === 'lists'` | `{listIds.length === 0 \|\| busy}` | `testid=correos-envio-continuar` | SendStep · l.247 |
| «Enviar ahora / Programar» | `{mode === 'now' ? sendNow : schedule}` | `!(step === 'lists')` | `{blocked !== null \|\| busy}` | `testid=correos-envio-enviar` | SendStep · l.292 |
| «Cambiar las listas» | `{backToLists}` | `!(step === 'lists')` | `{busy}` | `testid=correos-envio-volver` | SendStep · l.302 |

**Links** (1)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ver su progreso» | `/admin/correos/campanas/[*]/progreso` | `campaign.state !== 'draft'` |  | SendStep · l.87 |

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | date | `min={chileToday()}` |  | `!(step === 'lists') && mode === 'later'` | `testid=correos-envio-fecha` | SendStep · l.283 |
|  | time |  |  | `!(step === 'lists') && mode === 'later'` | `testid=correos-envio-hora` | SendStep · l.286 |

**Browser confirm()** (2)

| Question | When | Where |
|---|---|---|
| «¿Enviar ahora a {countPeople(people)}? / El envío empieza de inmediato, por partes y dentro del límite diario. Una vez que empieza, el contenido ya no se puede cambiar. / Enviar ahora» |  | sendNow · l.165 |
| «¿Programar el envío para el {when} (hora de Chile)? / Hoy serían {countPeople(people)}. Quién lo recibe se fija a esa hora. Puedes cancelar la programación hasta que empiece. / Programar» |  | schedule · l.206 |

**Moves to another page from code** (2)

| Goes to | How | When | Where |
|---|---|---|---|
| `/admin/correos/campanas/[*]/progreso` | `router.push` | `answer.status === 200 && answer.body?.ok` | sendNow · l.183 |
| `/admin/correos/campanas/[*]/progreso` | `router.push` | `answer.status === 200 && answer.body?.ok` | schedule · l.224 |

**Draws nothing when** (2)

| Condition | Where |
|---|---|
| `step !== 'confirm' \|\| stored === null` | SendStep · l.68 |
| `!alive` | SendStep · l.72 |

**Pieces placed here, with the texts and settings handed to them** (13)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: neutral · title: Esta campaña ya no es un borrador. | `campaign.state !== 'draft'` | `testid=correos-envio-no-borrador` | SendStep · l.86 |
| `ResultNotice` |  | `outcome` |  | SendStep · l.237 |
| `Card` |  | `step === 'lists'` |  | SendStep · l.243 |
| `CardBody` |  | `step === 'lists'` |  | SendStep · l.244 |
| `ListPicker` | idPrefix: correos-envio · help: Elige una o más. Cada persona recibe el correo una sola vez, aunque esté en varias. | `step === 'lists'` |  | SendStep · l.245 |
| `Card` |  | `!(step === 'lists')` |  | SendStep · l.266 |
| `CardBody` |  | `!(step === 'lists')` |  | SendStep · l.267 |
| `Field` | label: Cuándo | `!(step === 'lists')` |  | SendStep · l.275 |
| `Radio` | label: Enviar ahora | `!(step === 'lists')` | `testid=correos-envio-modo-ahora` | SendStep · l.276 |
| `Radio` | label: Programar | `!(step === 'lists')` | `testid=correos-envio-modo-programar` | SendStep · l.277 |
| `Field` | label: Fecha · help: En hora de Chile. | `!(step === 'lists') && mode === 'later'` |  | SendStep · l.282 |
| `Field` | label: Hora · help: En hora de Chile (24 horas). | `!(step === 'lists') && mode === 'later'` |  | SendStep · l.285 |
| `CampaignFrame` | current: envio · title: Listas y envío |  |  | CorreosCampanaEnvio · l.324 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «No se pudo leer la campaña guardada.» | SendStep · l.139 |
| «Vuelve a intentarlo con «Continuar».» | SendStep · l.139 |
| «No se envió.» | SendStep · l.178 |
| «No se programó.» | SendStep · l.219 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (4)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-envio-por-que id=correos-envio-por-que` | SendStep · l.258 |
| mark | `testid=correos-envio-numero` | SendStep · l.268 |
| mark | `testid=correos-envio-bloqueado id=correos-envio-bloqueado` | SendStep · l.306 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (3)

- `{outcome.text}` — SendStep · l.237, when `outcome`
- `{noListReason}` — SendStep · l.258, when `step === 'lists' && noListReason`
- `{blocked}` — SendStep · l.306, when `!(step === 'lists') && blocked`

**Other texts on screen** (3)

- «Solo un borrador se envía o se programa.» — SendStep · l.87, when `campaign.state !== 'draft'`
- «Contando a las personas… / {peopleSentence(people)}.» — SendStep · l.268, when `!(step === 'lists')`
- «Es el número de ahora: personas suscritas y confirmadas en las listas elegidas, cada una una sola vez, sin las bloqueadas.» — SendStep · l.272, when `!(step === 'lists')`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/ListPicker.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/ConfirmDialog.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:29` |
| `/api/admin/correos/campanas/destinatarios` | POST | `pages/admin/correos/campanas/[id]/envio.tsx:71` |
| `/api/admin/correos/listas` | ? | `components/correos/ListPicker.tsx:34` |

## /admin/correos/campanas/[id]

File `pages/admin/correos/campanas/[id]/index.tsx` · 22 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CampaignEditor.tsx:68`, `components/correos/campaign-screens.ts:55`, `components/correos/campaign-screens.ts:80`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `CampaignFrame` | current: contenido · title: Contenido de la campaña |  |  | CorreosCampanaContenido · l.17 |
| `CampaignEditor` |  |  |  | CorreosCampanaContenido · l.18 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| address value | `[id] (part of the address)` | l.1 |

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignEditor.tsx`
- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas` | POST | `components/correos/CampaignEditor.tsx:65` |
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:29` |

## /admin/correos/campanas/[id]/informe

File `pages/admin/correos/campanas/[id]/informe.tsx` · 122 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: nothing in the code (reached by typing the address, or from outside)
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/correos/campaign-screens.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Por qué se omitió a algunas personas» | h2 |  | Report · l.98 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!alive` | Report · l.63 |

**Pieces placed here, with the texts and settings handed to them** (17)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Table` |  |  |  | Rows · l.28 |
| `TableHead` |  |  |  | Rows · l.29 |
| `TableRow` |  |  |  | Rows · l.30 |
| `TableHeaderCell` |  |  |  | Rows · l.31 |
| `TableHeaderCell` |  |  |  | Rows · l.32 |
| `TableHeaderCell` |  |  |  | Rows · l.33 |
| `TableBody` |  |  |  | Rows · l.36 |
| `TableRow` |  | `each rows` | `testid={testPrefix}-{row.key}` | Rows · l.38 |
| `TableCell` | label: Qué | `each rows` |  | Rows · l.39 |
| `TableCell` | label: Cantidad | `each rows` |  | Rows · l.43 |
| `TableCell` | label: Porcentaje | `each rows` |  | Rows · l.46 |
| `Notice` | tone: error · title: No se pudo leer el informe. | `error` |  | Report · l.74 |
| `LoadingBlock` | label: Cargando el informe | `!report` |  | Report · l.79 |
| `Notice` | tone: neutral · title: La campaña todavía se está enviando. | `report.state === 'sending'` |  | Report · l.92 |
| `Rows` | label: Informe de la campaña · testPrefix: correos-informe |  |  | Report · l.96 |
| `Rows` | label: Personas omitidas, por motivo · testPrefix: correos-informe-omitido |  |  | Report · l.102 |
| `CampaignFrame` | current: informe · title: Informe de la campaña |  |  | CorreosCampanaInforme · l.117 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (5)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-informe-cantidad` | Rows · l.44 |
| mark | `testid=correos-informe-porcentaje` | Rows · l.47 |
| mark | `testid=correos-informe-resumen` | Report · l.83 |
| mark | `testid=correos-informe-personas` | Report · l.89 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (6)

- `{row.label}` — Rows · l.40, when `each rows`
- `{row.note}` — Rows · l.41, when `each rows && row.note`
- `{formatWhole(row.count)}` — Rows · l.44, when `each rows`
- `{row.percent}` — Rows · l.47, when `each rows`
- `{error}` — Report · l.74, when `error`
- `{countPeople(report.counts.people)}` — Report · l.89

**Other texts on screen** (10)

- «Qué» — Rows · l.31
- «Cantidad» — Rows · l.32
- «Porcentaje» — Rows · l.33
- «· empezó el {formatChileDateTime(report.…}» — Report · l.85
- «· terminó el {formatChileDateTime(report.…}» — Report · l.86
- «· se detuvo el {formatChileDateTime(report.…}» — Report · l.87
- «en total.» — Report · l.89
- «Los números cambian mientras sale. Vuelve a cargar la página para verlos al día.» — Report · l.93, when `report.state === 'sending'`
- «Porcentajes sobre el total de omitidos.» — Report · l.101
- «Enviados, omitidos, resultado desconocido, no enviados y fallidos se cuentan sobre el total de personas; entregados, aperturas, clics, rebotes, spam y bajas, sobre los enviados.» — Report · l.105

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:29` |

## /admin/correos/campanas/[id]/progreso

File `pages/admin/correos/campanas/[id]/progreso.tsx` · 203 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `pages/admin/correos/campanas/[id]/envio.tsx:183`, `pages/admin/correos/campanas/[id]/envio.tsx:224`, `pages/admin/correos/campanas/[id]/envio.tsx:87`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/correos/campaign-screens.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Cancelar programación» | `{cancel}` | `!(!report) && state === 'scheduled'` |  | `testid=correos-progreso-cancelar` | Progress · l.137 |
| «Detener el resto» | `{stop}` | `!(!report) && !(state === 'scheduled') && state === 'sending'` |  | `testid=correos-progreso-detener` | Progress · l.179 |

**Browser confirm()** (2)

| Question | When | Where |
|---|---|---|
| «¿Detener el resto de esta campaña? / Es definitivo y no se puede deshacer: {countPeople(waiting)} que todavía esperan no recibirán este correo, y la campaña no se puede volver a enviar. Lo que ya salió no se recupera. / Detener el resto / danger» |  | stop · l.79 |
| «¿Cancelar la programación? / Es definitivo: esta campaña no se enviará nunca. Si quieres enviarla más adelante, tendrás que escribir una campaña nueva. / Cancelar programación / Volver / danger» |  | cancel · l.98 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!shouldRefresh(state, hidden)` | Progress · l.69 |

**Pieces placed here, with the texts and settings handed to them** (8)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ResultNotice` |  | `outcome` |  | Progress · l.118 |
| `Notice` | tone: error · title: No se pudo leer el progreso. | `error` |  | Progress · l.123 |
| `LoadingBlock` | label: Cargando el progreso | `!report && !(error)` |  | Progress · l.128 |
| `Card` |  | `!(!report) && state === 'scheduled'` |  | Progress · l.130 |
| `CardBody` |  | `!(!report) && state === 'scheduled'` |  | Progress · l.131 |
| `Card` |  | `!(!report) && !(state === 'scheduled')` |  | Progress · l.145 |
| `CardBody` |  | `!(!report) && !(state === 'scheduled')` |  | Progress · l.146 |
| `CampaignFrame` | current: progreso · title: Progreso de la campaña |  |  | CorreosCampanaProgreso · l.198 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «Envío detenido.» | Progress · l.91 |
| «Programación cancelada.» | Progress · l.109 |
| «Esta campaña no se enviará.» | Progress · l.109 |
| «No se canceló.» | Progress · l.110 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (8)

| Kind | What | Where |
|---|---|---|
| listener | `document.addEventListener('visibilitychange')` | Progress · l.63 |
| timer | `setInterval(…, PROGRESS_REFRESH_MS)` | Progress · l.70 |
| mark | `testid=correos-progreso-programada` | Progress · l.132 |
| mark | `testid=correos-progreso-estado` | Progress · l.148 |
| mark | `testid=correos-progreso-numeros` | Progress · l.153 |
| mark | `testid=correos-progreso-{row.key}` | Progress · l.157 |
| mark | `testid=correos-progreso-hoy` | Progress · l.164 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (5)

- `{outcome.text}` — Progress · l.118, when `outcome`
- `{error}` — Progress · l.123, when `error`
- `{stateWord(report.state, report.canc…}` — Progress · l.148, when `!(!report) && !(state === 'scheduled')`
- `{row.label}` — Progress · l.156, when `!(!report) && !(state === 'scheduled') && each progressRows(report.counts)`
- `{formatWhole(row.count)}` — Progress · l.157, when `!(!report) && !(state === 'scheduled') && each progressRows(report.counts)`

**Other texts on screen** (10)

- «Programada para el {formatChileDateTime(report.schedule…} (hora de Chile).» — Progress · l.132, when `!(!report) && state === 'scheduled'`
- «Empieza sola a esa hora, en no más de dos minutos. Quién la recibe se fija en ese momento.» — Progress · l.135, when `!(!report) && state === 'scheduled'`
- «Estado:» — Progress · l.148, when `!(!report) && !(state === 'scheduled')`
- «· empezó el» — Progress · l.149, when `!(!report) && !(state === 'scheduled') && report.send_started_at`
- «en total» — Progress · l.151, when `!(!report) && !(state === 'scheduled')`
- «Resultado desconocido: {UNKNOWN_EXPLANATION}» — Progress · l.163, when `!(!report) && !(state === 'scheduled') && report.counts.unknown > 0`
- «Hoy (día de Chile) salieron {formatWhole(report.went_today)} correos de campañas, de un límite diario de {formatWhole(report.daily_limit)} . De esta campaña, hoy: {formatWhole(report.counts.went_toda…} .» — Progress · l.164, when `!(!report) && !(state === 'scheduled')`
- «Se alcanzó el límite de hoy: lo que espera sale mañana.» — Progress · l.169, when `!(!report) && !(state === 'scheduled') && state === 'sending' && report.counts.waiting > 0 && report.went_today >= report.daily_limit`
- «La página está oculta: los números se actualizan al volver. / Los números se actualizan solos cada pocos segundos.» — Progress · l.172, when `!(!report) && !(state === 'scheduled') && shouldRefresh(state, false)`
- «Detener es definitivo: quienes todavía esperan no recibirán este correo.» — Progress · l.183, when `!(!report) && !(state === 'scheduled') && state === 'sending'`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/ConfirmDialog.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:29` |

## /admin/correos/campanas/[id]/vista-previa

File `pages/admin/correos/campanas/[id]/vista-previa.tsx` · 145 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: nothing in the code (reached by typing the address, or from outside)
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/correos/campaign-screens.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Enviarme una prueba» | `{sendTest}` |  | `{!preview}` | `testid=correos-campana-prueba` | Preview · l.69 |
| «{WIDTHS[key].label}» | `{() => setWidth(key)}` | `each (Object.keys(WIDTHS) as WidthKey[])` |  | `testid=correos-campana-ancho-{key}` | Preview · l.85 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| iframe · {`Vista previa del correo «${preview.subject}»`} | `!(loadError) && preview` | `testid=correos-campana-marco` | Preview · l.119 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!alive` | Preview · l.37 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ResultNotice` |  | `outcome` |  | Preview · l.78 |
| `Notice` | tone: error · title: No se pudo mostrar el correo. | `loadError` |  | Preview · l.107 |
| `LoadingBlock` | label: Dibujando la vista previa | `!(loadError) && !(preview)` |  | Preview · l.128 |
| `CampaignFrame` | current: vista-previa · title: Vista previa de la campaña |  |  | CorreosCampanaVistaPrevia · l.140 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `WIDTHS` | «Escritorio», «Teléfono» | l.18 |

**Other texts written in the code (safety net: not tied to an element by the script)** (3)

| Text | Where |
|---|---|
| «Prueba enviada.» | Preview · l.55 |
| «La enviamos solo a tu dirección{answer.body.to ? `, ${answe…}. Revisa tu bandeja de entrada.» | Preview · l.56 |
| «No se envió la prueba.» | Preview · l.60 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| role | `role=group` | Preview · l.83 |
| mark | `testid=correos-campana-preview-asunto` | Preview · l.101 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (3)

- `{outcome.text}` — Preview · l.78, when `outcome`
- `{preview.subject}` — Preview · l.101, when `preview`
- `{message}` — Preview · l.111, when `loadError && loadError.length > 1 && each loadError`

**Other texts on screen** (5)

- «La prueba llega solo a tu propia dirección, con «[PRUEBA]» en el asunto. No cuenta para el límite diario ni cambia la campaña.» — Preview · l.74
- «Ancho de la vista previa» (aria-label) — Preview · l.83
- «{frameWidth} px» — Preview · l.96
- «Asunto:» — Preview · l.101, when `preview`
- «Vuelve a cargar la página en un momento.» — Preview · l.108, when `loadError`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:29` |

## /admin/correos/campanas

File `pages/admin/correos/campanas/index.tsx` · 205 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: Personas › «Correos» → `/admin/correos/campanas` — admin only; the group: admin only (`Sidebar.tsx` l.445)
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CampaignFrame.tsx:84`, `components/correos/CorreosNav.tsx:11`, `components/layout/Sidebar.tsx:447`, `pages/admin/correos/campanas/nueva.tsx:18`, `pages/admin/correos/limite-diario.tsx:64`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`, `tests/e2e/correos-listas-contactos.spec.ts`; unit tests of the page: `__tests__/correos/campaign-screens.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | no | sent to /dashboard |
| equipo_directivo | no | sent to /dashboard |
| lider_generacion | no | sent to /dashboard |
| lider_comunidad | no | sent to /dashboard |
| supervisor_de_red | no | sent to /dashboard |
| community_manager | no | sent to /dashboard |
| docente | no | sent to /dashboard |
| encargado_licitacion | no | sent to /dashboard |

### What the page file itself draws

**Links** (1)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «{row.subject} / Campaña sin asunto» | `{campaignHref(row.id, row.state)}` | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.165 |

**Moves to another page from code** (1)

| Goes to | How | When | Where |
|---|---|---|---|
| `/admin/correos/campanas/nueva` | `router.push` |  | CorreosCampanas · l.131 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!isCurrent()` | CorreosCampanas · l.103 |

**Pieces placed here, with the texts and settings handed to them** (21)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Campañas de correo · breadcrumbs: Administración / Correos / Campañas |  |  | CorreosCampanas · l.119 |
| `PageHeader` | eyebrow: Correos · title: Campañas · description: Los correos a las listas: escríbelos, revísalos y envíalos. Las campañas no se borran. · primaryAction: Nueva campaña |  |  | CorreosCampanas · l.125 |
| `CorreosNav` | current: campanas |  |  | CorreosCampanas · l.135 |
| `Notice` | tone: error · title: No se pudieron cargar las campañas. | `error` |  | CorreosCampanas · l.139 |
| `LoadingBlock` | label: Cargando las campañas | `!(error) && !data` |  | CorreosCampanas · l.143 |
| `EmptyState` | title: Todavía no hay campañas · description: Escribe la primera con «Nueva campaña». Nada se envía hasta que lo confirmes. | `!(error) && !(!data) && data.total === 0` | `testid=correos-campanas-vacio` | CorreosCampanas · l.145 |
| `Table` | aria-label: Campañas de correo | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.152 |
| `TableHead` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.153 |
| `TableRow` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.154 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.155 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.156 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.157 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.158 |
| `TableBody` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.161 |
| `TableRow` |  | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` | `testid=correos-campana-fila` | CorreosCampanas · l.163 |
| `TableCell` | label: Asunto | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.164 |
| `TableCell` | label: Estado | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.169 |
| `Badge` |  | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` | `testid=correos-campana-fila-estado` | CorreosCampanas · l.170 |
| `TableCell` | label: Cuándo | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.174 |
| `TableCell` | label: Personas | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.175 |
| `Pager` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.197 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-campanas` | CorreosCampanas · l.124 |
| mark | `testid=correos-campana-fila-personas` | CorreosCampanas · l.178 |
| mark | `testid=correos-campana-fila-personas-error` | CorreosCampanas · l.182 |

**Values shown from data** (3)

- `{error}` — CorreosCampanas · l.139, when `error`
- `{stateWord(row.state, row.cancel_rea…}` — CorreosCampanas · l.170, when `!(error) && !(!data) && !(data.total === 0) && each data.campaigns`
- `{campaignWhen(row)}` — CorreosCampanas · l.174, when `!(error) && !(!data) && !(data.total === 0) && each data.campaigns`

**Other texts on screen** (7)

- «Asunto» — CorreosCampanas · l.155, when `!(error) && !(!data) && !(data.total === 0)`
- «Estado» — CorreosCampanas · l.156, when `!(error) && !(!data) && !(data.total === 0)`
- «Cuándo» — CorreosCampanas · l.157, when `!(error) && !(!data) && !(data.total === 0)`
- «Personas» — CorreosCampanas · l.158, when `!(error) && !(!data) && !(data.total === 0)`
- «No se pudo cargar» — CorreosCampanas · l.183, when `!(data.total === 0) && each data.campaigns && !(typeof people[row.id] === 'number') && people[row.id] === 'failed'`
- «el número de personas» — CorreosCampanas · l.183, when `!(data.total === 0) && each data.campaigns && !(typeof people[row.id] === 'number') && people[row.id] === 'failed'`, hidden by its class (`sr-only`); another control opens it or it is for screen readers
- «Todavía no se fija: se cuenta al enviar» — CorreosCampanas · l.188, when `!(data.total === 0) && each data.campaigns && !(typeof people[row.id] === 'number') && !(people[row.id] === 'failed')`, hidden by its class (`sr-only`); another control opens it or it is for screen readers

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CorreosNav.tsx`
- `components/correos/Pager.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas` | ? | `pages/admin/correos/campanas/index.tsx:63` |

## /admin/correos/campanas/nueva

File `pages/admin/correos/campanas/nueva.tsx` · 34 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `pages/admin/correos/campanas/index.tsx:131`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Nueva campaña · breadcrumbs: Administración / Correos / Nueva campaña |  |  | CorreosCampanaNueva · l.15 |
| `PageHeader` | eyebrow: Correos · Campaña · title: Nueva campaña · description: Escribe el asunto y el contenido. Guardar no envía nada: las listas y el envío vienen después. |  |  | CorreosCampanaNueva · l.21 |
| `CorreosNav` | current: campanas |  |  | CorreosCampanaNueva · l.26 |
| `CampaignEditor` |  |  |  | CorreosCampanaNueva · l.28 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-campana-nueva` | CorreosCampanaNueva · l.20 |

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignEditor.tsx`
- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas` | POST | `components/correos/CampaignEditor.tsx:65` |
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:29` |

## /admin/correos/contactos/[id]

File `pages/admin/correos/contactos/[id].tsx` · 105 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `pages/admin/correos/contactos/index.tsx:206`, `pages/admin/correos/contactos/index.tsx:254`, `pages/admin/correos/contactos/index.tsx:257`
- Tests: no browser test that CI runs.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Borrar a esta persona» | `{erase}` | `contact && !contact.erased` |  | `testid=correos-persona-borrar` | CorreosPersona · l.70 |

**Links** (1)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Volver a contactos» | `/admin/correos/contactos` |  |  | CorreosPersona · l.78 |

**Browser confirm()** (1)

| Question | When | Where |
|---|---|---|
| «danger / ¿Borrar a esta persona? / Se borran su correo, su nombre y su organización, también de los envíos pasados, y sale de todas las listas. Su dirección queda bloqueada para siempre: nadie podrá volver a agregarla. No se puede deshacer. / Borrar para siempre» |  | erase · l.37 |

**Pieces placed here, with the texts and settings handed to them** (7)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Contacto de correo · breadcrumbs: Administración / Correos / Contactos / Persona |  |  | CorreosPersona · l.58 |
| `PageHeader` | eyebrow: Correos · title: Persona borrada / Persona · description: Sus listas, el permiso registrado y si está bloqueada. |  |  | CorreosPersona · l.64 |
| `CorreosNav` | current: contactos |  |  | CorreosPersona · l.76 |
| `Notice` |  | `outcome` | `testid=correos-persona-aviso` | CorreosPersona · l.84 |
| `Notice` | tone: error · title: No se pudo mostrar a esta persona. | `loadError` |  | CorreosPersona · l.91 |
| `ContactDetails` |  | `!(loadError) && contact` |  | CorreosPersona · l.95 |
| `LoadingBlock` | label: Cargando a la persona | `!(loadError) && !(contact)` |  | CorreosPersona · l.97 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-persona-pagina` | CorreosPersona · l.63 |

**Values shown from data** (2)

- `{outcome.text}` — CorreosPersona · l.84, when `outcome`
- `{loadError}` — CorreosPersona · l.91, when `loadError`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/ContactDetails.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/ConfirmDialog.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/labels.ts`
- `lib/correos/reason.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/contactos/[id]` | ? | `pages/admin/correos/contactos/[id].tsx:25` |
| `/api/admin/correos/contactos/borrar` | POST | `pages/admin/correos/contactos/[id].tsx:46` |

## /admin/correos/contactos

File `pages/admin/correos/contactos/index.tsx` · 352 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:12`, `pages/admin/correos/contactos/[id].tsx:61`, `pages/admin/correos/contactos/[id].tsx:78`
- Tests: browser tests that CI runs: `tests/e2e/correos-importar.spec.ts`, `tests/e2e/correos-listas-contactos.spec.ts`; unit tests of the page: `__tests__/correos/parked-x.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Cancelar» | `{() => setDraft(null)}` |  |  |  | CorreosContactos · l.285 |
| «Agregar» (submits the form) |  |  |  | `testid=correos-persona-guardar` | CorreosContactos · l.288 |

**Links** (2)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ver a la persona» | `/admin/correos/contactos/[*]` | `outcome && outcome.contactId` |  | CorreosContactos · l.206 |
| «{row.email}» | `/admin/correos/contactos/[*]` | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` |  | CorreosContactos · l.257 |

**Other things that react to a click** (1)

| Element | Text | Does | Shown when | Where |
|---|---|---|---|---|
| `TableRow` | «{row.email} Bloqueada {fullName(row)} / — {row.organization} / — {formatDate(row.created_at)}» | `{() => router.push('/admin/correos/contactos/${row.id}')}` | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` | CorreosContactos · l.250 |

**Fields** (4)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | email |  |  | `draft` | `testid=correos-persona-correo id=correos-persona-email` | CorreosContactos · l.297 |
|  | text | `maxLength={200}` |  | `draft` | `testid=correos-persona-nombre` | CorreosContactos · l.308 |
|  | text | `maxLength={200}` |  | `draft` | `testid=correos-persona-apellido` | CorreosContactos · l.316 |
|  | text | `maxLength={200}` |  | `draft` | `testid=correos-persona-organizacion` | CorreosContactos · l.325 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{addOne}` | `draft` | CorreosContactos · l.295 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{draft !== null}` | title: Agregar persona | CorreosContactos · l.277 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «Elige al menos una lista.» | `setFormError` | `draft.list_ids.length === 0` | addOne · l.145 |

**Moves to another page from code** (1)

| Goes to | How | When | Where |
|---|---|---|---|
| `/admin/correos/contactos/[*]` | `router.push` | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` | CorreosContactos · l.254 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!isCurrent()` | CorreosContactos · l.122 |

**Pieces placed here, with the texts and settings handed to them** (29)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Contactos de correo · breadcrumbs: Administración / Correos / Contactos |  |  | CorreosContactos · l.180 |
| `PageHeader` | eyebrow: Correos · title: Contactos · description: Las personas a quienes podemos escribir. Busca por parte del correo, del nombre o de la organización. · searchPlaceholder: Buscar personas... · searchLabel: Buscar personas · primaryAction: Agregar persona |  |  | CorreosContactos · l.186 |
| `CorreosNav` | current: contactos |  |  | CorreosContactos · l.200 |
| `Notice` |  | `outcome` | `testid=correos-contactos-aviso` | CorreosContactos · l.203 |
| `Notice` | tone: error · title: No se pudo buscar. | `loadError` |  | CorreosContactos · l.215 |
| `LoadingBlock` | label: Buscando | `!(loadError) && !result` |  | CorreosContactos · l.219 |
| `EmptyState` | title: Nadie coincide con la búsqueda / Todavía no hay contactos · description: Prueba con otra parte del correo o del nombre. / Agrega una persona o importa un archivo. | `!(loadError) && !(!result) && result.items.length === 0` |  | CorreosContactos · l.221 |
| `Table` | aria-label: Contactos | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.226 |
| `Pager` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` | `testid=correos-contactos-paginas` | CorreosContactos · l.230 |
| `TableHead` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.240 |
| `TableRow` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.241 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.242 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.243 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.244 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.245 |
| `TableBody` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | CorreosContactos · l.248 |
| `TableRow` |  | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` | `testid=correos-contacto-fila` | CorreosContactos · l.250 |
| `TableCell` | label: Correo | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` |  | CorreosContactos · l.256 |
| `Badge` | tone: error | `!(!result) && !(result.items.length === 0) && each result.items && row.blocked` |  | CorreosContactos · l.261 |
| `TableCell` | label: Nombre | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` |  | CorreosContactos · l.266 |
| `TableCell` | label: Organización | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` |  | CorreosContactos · l.267 |
| `TableCell` | label: Agregada | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` |  | CorreosContactos · l.268 |
| `Field` | label: Correo | `draft` |  | CorreosContactos · l.296 |
| `Field` | label: Nombre | `draft` |  | CorreosContactos · l.307 |
| `Field` | label: Apellido | `draft` |  | CorreosContactos · l.315 |
| `Field` | label: Organización | `draft` |  | CorreosContactos · l.324 |
| `ListPicker` | idPrefix: correos-persona | `draft` |  | CorreosContactos · l.332 |
| `ReasonFields` | idPrefix: correos-persona | `draft` |  | CorreosContactos · l.333 |
| `Notice` | tone: error | `draft && formError` | `testid=correos-persona-error` | CorreosContactos · l.341 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `message` | «Esa dirección de correo no es válida. Revísala.» | addOne · l.139 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| scroll | `element.scrollIntoView()` | CorreosContactos · l.94 |
| mark | `testid=correos-contactos` | CorreosContactos · l.185 |

**Values shown from data** (5)

- `{loadError}` — CorreosContactos · l.215, when `loadError`
- `{fullName(row)} / —` — CorreosContactos · l.266, when `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items`
- `{row.organization} / —` — CorreosContactos · l.267, when `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items`
- `{formatDate(row.created_at)}` — CorreosContactos · l.268, when `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items`
- `{formError}` — CorreosContactos · l.341, when `draft && formError`

**Other texts on screen** (5)

- «Correo» — CorreosContactos · l.242, when `!(loadError) && !(!result) && !(result.items.length === 0)`
- «Nombre» — CorreosContactos · l.243, when `!(loadError) && !(!result) && !(result.items.length === 0)`
- «Organización» — CorreosContactos · l.244, when `!(loadError) && !(!result) && !(result.items.length === 0)`
- «Agregada» — CorreosContactos · l.245, when `!(loadError) && !(!result) && !(result.items.length === 0)`
- «Bloqueada» — CorreosContactos · l.262, when `!(!result) && !(result.items.length === 0) && each result.items && row.blocked`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CorreosNav.tsx`
- `components/correos/ListPicker.tsx`
- `components/correos/Pager.tsx`
- `components/correos/ReasonFields.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/reason.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/contactos` | POST | `pages/admin/correos/contactos/index.tsx:120`, `pages/admin/correos/contactos/index.tsx:154` |
| `/api/admin/correos/listas` | ? | `components/correos/ListPicker.tsx:34` |

## /admin/correos/importar

File `pages/admin/correos/importar.tsx` · 152 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:14`
- Tests: browser tests that CI runs: `tests/e2e/correos-importar.spec.ts`; unit tests of the page: `__tests__/correos/parked-x.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Importar otro archivo» | `{() => setCounts(null)}` | `counts` |  | `testid=correos-importar-otro` | CorreosImportar · l.105 |
| «Importar» (submits the form) |  | `!(counts)` | `{!ready}` | `testid=correos-importar-empezar` | CorreosImportar · l.128 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{start}` | `!(counts)` | CorreosImportar · l.112 |

**Messages set on the page** (8)

| Text | Set by | When | Where |
|---|---|---|---|
| «el archivo» | `missing.push` | `!file` | importMissingText · l.36 |
| «al menos una lista» | `missing.push` | `listIds.length === 0` | importMissingText · l.37 |
| «de dónde viene el permiso» | `missing.push` | `problems.basis` | importMissingText · l.38 |
| «la nota sobre el permiso» | `missing.push` | `problems.note` | importMissingText · l.39 |
| «la versión del aviso de privacidad» | `missing.push` | `problems.version` | importMissingText · l.40 |
| «Elige un archivo.» | `setError` | `!file` | start · l.63 |
| «Elige al menos una lista.» | `setError` | `listIds.length === 0` | start · l.64 |
| «El archivo es demasiado grande (más de 8 MB). No se importó nada: divídelo en archivos más pequeños.» | `setError` | `!(answer.status === 200 && answer.body) && answer.status === 413` | start · l.84 |

**Pieces placed here, with the texts and settings handed to them** (10)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Importar contactos · breadcrumbs: Administración / Correos / Importar archivo |  |  | CorreosImportar · l.89 |
| `PageHeader` | eyebrow: Correos · title: Importar un archivo · description: Agrega muchas personas de una vez desde un archivo CSV. Las direcciones bloqueadas y quienes se dieron de baja no se agregan. |  |  | CorreosImportar · l.95 |
| `CorreosNav` | current: importar |  |  | CorreosImportar · l.100 |
| `AddResult` |  | `counts` |  | CorreosImportar · l.104 |
| `Card` |  | `!(counts)` |  | CorreosImportar · l.110 |
| `CardBody` |  | `!(counts)` |  | CorreosImportar · l.111 |
| `CsvFilePicker` |  | `!(counts)` |  | CorreosImportar · l.113 |
| `ListPicker` | idPrefix: correos-importar | `!(counts)` |  | CorreosImportar · l.114 |
| `ReasonFields` | idPrefix: correos-importar · basisHelp: Vale para todas las personas del archivo. Se guarda junto a cada una, con la fecha de hoy y tu nombre. | `!(counts)` |  | CorreosImportar · l.115 |
| `Notice` | tone: error · title: No se importó nada. | `!(counts) && error` | `testid=correos-importar-error` | CorreosImportar · l.123 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `importMissingText()` | «Para importar falta elegir o escribir: {listed}.» | importMissingText · l.43 |

**Other texts written in the code (safety net: not tied to an element by the script)** (2)

| Text | Where |
|---|---|
| «Para importar falta elegir o escribir: {listed}.» | importMissingText · l.43 |
| «{missing} Vale para todo el archivo.» | CorreosImportar · l.68 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-importar` | CorreosImportar · l.94 |
| mark | `testid=correos-importar-falta id=correos-importar-falta` | CorreosImportar · l.139 |

**Values shown from data** (2)

- `{error}` — CorreosImportar · l.123, when `!(counts) && error`
- `{missingText}` — CorreosImportar · l.139, when `!(counts) && missingText`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/AddResult.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/CsvFilePicker.tsx`
- `components/correos/ListPicker.tsx`
- `components/correos/ReasonFields.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/labels.ts`
- `lib/correos/reason.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/importar` | POST | `pages/admin/correos/importar.tsx:74` |
| `/api/admin/correos/listas` | ? | `components/correos/ListPicker.tsx:34` |

## /admin/correos/limite-diario

File `pages/admin/correos/limite-diario.tsx` · 115 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:17`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Guardar» (submits the form) |  | `!(loadError) && !(limit === null)` |  | `testid=correos-limite-guardar` | CorreosLimiteDiario · l.102 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | text |  |  | `!(loadError) && !(limit === null)` | `testid=correos-limite-campo` | CorreosLimiteDiario · l.94 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{save}` | `!(loadError) && !(limit === null)` | CorreosLimiteDiario · l.88 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!alive` | CorreosLimiteDiario · l.29 |

**Pieces placed here, with the texts and settings handed to them** (9)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Límite diario de correos · breadcrumbs: Administración / Correos / Límite diario |  |  | CorreosLimiteDiario · l.61 |
| `PageHeader` | eyebrow: Correos · title: Límite diario · description: Cuántos correos de campañas pueden salir en un día de Chile, entre todas las campañas. Las confirmaciones y las pruebas no cuentan. |  |  | CorreosLimiteDiario · l.67 |
| `CorreosNav` | current: limite |  |  | CorreosLimiteDiario · l.72 |
| `ResultNotice` | tone: success · title: Límite guardado. | `saved` |  | CorreosLimiteDiario · l.75 |
| `Notice` | tone: error · title: No se pudo leer el límite. | `loadError` |  | CorreosLimiteDiario · l.80 |
| `LoadingBlock` | label: Cargando el límite | `!(loadError) && limit === null` |  | CorreosLimiteDiario · l.84 |
| `Card` |  | `!(loadError) && !(limit === null)` |  | CorreosLimiteDiario · l.86 |
| `CardBody` |  | `!(loadError) && !(limit === null)` |  | CorreosLimiteDiario · l.87 |
| `Field` | label: Nuevo límite diario · help: Un número entero mayor que cero. | `!(loadError) && !(limit === null)` |  | CorreosLimiteDiario · l.93 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «El límite diario ahora es {formatWhole(answer.body.dai…} correos.» | CorreosLimiteDiario · l.56 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-limite` | CorreosLimiteDiario · l.66 |
| mark | `testid=correos-limite-actual` | CorreosLimiteDiario · l.90 |

**Values shown from data** (3)

- `{saved.text}` — CorreosLimiteDiario · l.75, when `saved`
- `{loadError}` — CorreosLimiteDiario · l.80, when `loadError`
- `{formatWhole(limit)}` — CorreosLimiteDiario · l.90, when `!(loadError) && !(limit === null)`

**Other texts on screen** (2)

- «Ahora:» — CorreosLimiteDiario · l.90, when `!(loadError) && !(limit === null)`
- «correos por día. Lo que no cabe en un día sale al día siguiente.» — CorreosLimiteDiario · l.90, when `!(loadError) && !(limit === null)`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/ajustes` | ? | `pages/admin/correos/limite-diario.tsx:15` |

## /admin/correos/listas

File `pages/admin/correos/listas.tsx` · 249 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:13`
- Tests: browser tests that CI runs: `tests/e2e/correos-listas-contactos.spec.ts`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (4)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Editar» | `{() => { setFormError(null); setDraft({ id: list.id, name: list.name, descriptio…}` | `!(!lists) && !(lists.length === 0) && each lists && !(list.archived_at)` |  | `testid=correos-lista-editar` | CorreosListas · l.170 |
| «Archivar» | `{() => archive(list)}` | `!(!lists) && !(lists.length === 0) && each lists && !(list.archived_at)` |  | `testid=correos-lista-archivar` | CorreosListas · l.181 |
| «Cancelar» | `{() => setDraft(null)}` |  |  |  | CorreosListas · l.202 |
| «Guardar» (submits the form) |  |  |  | `testid=correos-lista-guardar` | CorreosListas · l.205 |

**Fields** (3)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | text | `maxLength={200}` |  | `draft` | `testid=correos-lista-nombre` | CorreosListas · l.219 |
|  | textarea | `maxLength={1000}` |  | `draft` | `testid=correos-lista-descripcion` | CorreosListas · l.227 |
|  | switch |  |  | `draft` | `testid=correos-lista-publica` | CorreosListas · l.235 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{save}` | `draft` | CorreosListas · l.212 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{draft !== null}` | title: Editar lista / Nueva lista | CorreosListas · l.195 |

**Browser confirm()** (1)

| Question | When | Where |
|---|---|---|
| «¿Archivar «{list.name}»? / La lista deja de ofrecerse para agregar personas y ya no se puede cambiar. Nadie pierde su historial en ella. / Archivar» |  | archive · l.90 |

**Messages set on the page** (2)

| Text | Set by | When | Where |
|---|---|---|---|
| «Lista guardada. / Lista creada.» | `setNotice` | `answer.status === 200 \|\| answer.status === 201` | save · l.83 |
| «Lista archivada.» | `setNotice` | `answer.status === 200` | archive · l.98 |

**Pieces placed here, with the texts and settings handed to them** (27)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Listas de correo · breadcrumbs: Administración / Correos / Listas |  |  | CorreosListas · l.104 |
| `PageHeader` | eyebrow: Correos · title: Listas · description: Cada persona puede estar en una o más listas. Las listas no se borran: se archivan. · primaryAction: Nueva lista |  |  | CorreosListas · l.110 |
| `CorreosNav` | current: listas |  |  | CorreosListas · l.123 |
| `Notice` | tone: neutral | `notice` | `testid=correos-listas-aviso` | CorreosListas · l.126 |
| `Notice` | tone: error · title: No se pudieron cargar las listas. | `loadError` |  | CorreosListas · l.133 |
| `LoadingBlock` | label: Cargando las listas | `!(loadError) && !lists` |  | CorreosListas · l.137 |
| `EmptyState` | title: Todavía no hay listas · description: Crea la primera con «Nueva lista». | `!(loadError) && !(!lists) && lists.length === 0` |  | CorreosListas · l.139 |
| `Table` | aria-label: Listas de correo | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.141 |
| `TableHead` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.142 |
| `TableRow` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.143 |
| `TableHeaderCell` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.144 |
| `TableHeaderCell` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.145 |
| `TableHeaderCell` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.146 |
| `TableHeaderCell` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.147 |
| `TableHeaderCell` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.148 |
| `TableBody` |  | `!(loadError) && !(!lists) && !(lists.length === 0)` |  | CorreosListas · l.153 |
| `TableRow` |  | `!(loadError) && !(!lists) && !(lists.length === 0) && each lists` | `testid=correos-lista-fila` | CorreosListas · l.155 |
| `TableCell` | label: Nombre | `!(loadError) && !(!lists) && !(lists.length === 0) && each lists` |  | CorreosListas · l.156 |
| `TableCell` | label: Pública | `!(loadError) && !(!lists) && !(lists.length === 0) && each lists` |  | CorreosListas · l.160 |
| `TableCell` | label: Suscritas | `!(loadError) && !(!lists) && !(lists.length === 0) && each lists` |  | CorreosListas · l.161 |
| `TableCell` | label: Estado | `!(loadError) && !(!lists) && !(lists.length === 0) && each lists` |  | CorreosListas · l.164 |
| `Badge` | tone: neutral | `!(!lists) && !(lists.length === 0) && each lists && list.archived_at` |  | CorreosListas · l.165 |
| `Badge` | tone: success | `!(!lists) && !(lists.length === 0) && each lists && !(list.archived_at)` |  | CorreosListas · l.165 |
| `TableCell` | label: Acciones | `!(loadError) && !(!lists) && !(lists.length === 0) && each lists` |  | CorreosListas · l.167 |
| `Notice` | tone: error | `draft && formError` | `testid=correos-lista-error` | CorreosListas · l.214 |
| `Field` | label: Nombre | `draft` |  | CorreosListas · l.218 |
| `Field` | label: Descripción · help: Para qué es la lista. Opcional. | `draft` |  | CorreosListas · l.226 |

**Other texts written in the code (safety net: not tied to an element by the script)** (2)

| Text | Where |
|---|---|
| «Lista pública» | CorreosListas · l.236 |
| «Una lista pública podrá ofrecerse a las personas para que se suscriban solas.» | CorreosListas · l.237 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-listas` | CorreosListas · l.109 |
| mark | `testid=correos-lista-suscritas` | CorreosListas · l.162 |

**Values shown from data** (6)

- `{notice}` — CorreosListas · l.126, when `notice`
- `{loadError}` — CorreosListas · l.133, when `loadError`
- `{list.name}` — CorreosListas · l.157, when `!(loadError) && !(!lists) && !(lists.length === 0) && each lists`
- `{list.description}` — CorreosListas · l.158, when `!(!lists) && !(lists.length === 0) && each lists && list.description`
- `{formatCount(list.subscribed)}` — CorreosListas · l.162, when `!(loadError) && !(!lists) && !(lists.length === 0) && each lists`
- `{formError}` — CorreosListas · l.214, when `draft && formError`

**Other texts on screen** (8)

- «Nombre» — CorreosListas · l.144, when `!(loadError) && !(!lists) && !(lists.length === 0)`
- «Pública» — CorreosListas · l.145, when `!(loadError) && !(!lists) && !(lists.length === 0)`
- «Suscritas» — CorreosListas · l.146, when `!(loadError) && !(!lists) && !(lists.length === 0)`
- «Estado» — CorreosListas · l.147, when `!(loadError) && !(!lists) && !(lists.length === 0)`
- «Acciones» — CorreosListas · l.149, when `!(loadError) && !(!lists) && !(lists.length === 0)`, hidden by its class (`sr-only`); another control opens it or it is for screen readers
- «Sí / No» — CorreosListas · l.160, when `!(loadError) && !(!lists) && !(lists.length === 0) && each lists`
- «Archivada» — CorreosListas · l.165, when `!(!lists) && !(lists.length === 0) && each lists && list.archived_at`
- «Activa» — CorreosListas · l.165, when `!(!lists) && !(lists.length === 0) && each lists && !(list.archived_at)`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CorreosNav.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/ConfirmDialog.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/listas` | ? | `pages/admin/correos/listas.tsx:49` |

## /admin/correos/pasantias

File `pages/admin/correos/pasantias.tsx` · 90 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:16`
- Tests: browser tests that CI runs: `tests/e2e/correos-importar.spec.ts`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Agregar interesados en pasantías · breadcrumbs: Administración / Correos / Interesados en pasantías |  |  | CorreosPasantias · l.33 |
| `PageHeader` | eyebrow: Correos · title: Interesados en pasantías · description: Solo aparecen quienes marcaron, en el formulario de pasantías, la casilla para recibir el boletín. |  |  | CorreosPasantias · l.39 |
| `CorreosNav` | current: pasantias |  |  | CorreosPasantias · l.44 |
| `PickPeople` | api: /api/admin/correos/pasantias · idsField: lead_ids · testPrefix: correos-pasantias · searchLabel: Buscar interesados por correo, nombre o institución · emptyTitle: Nadie coincide · emptyDescription: Solo aparecen quienes marcaron la casilla del boletín. · basisHelp: Marcaron la casilla del boletín en el formulario. La fecha y la versión del aviso de cada persona se guardan tal como quedaron. · columns: Nombre e institución / Correo / Marcó la casilla |  |  | CorreosPasantias · l.45 |
| `AddressText` |  |  |  | CorreosPasantias · l.74 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-pasantias` | CorreosPasantias · l.38 |
| mark | `testid=correos-pasantias-institucion` | CorreosPasantias · l.67 |

**Values shown from data** (3)

- `{nameOf(row)}` — CorreosPasantias · l.65
- `{row.institution}` — CorreosPasantias · l.67, when `row.institution`
- `{formatDate(row.marketing_opt_in_at)}` — CorreosPasantias · l.79

**Other texts on screen** (1)

- «aviso {row.marketing_notice_version}» — CorreosPasantias · l.80

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/AddResult.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/ListPicker.tsx`
- `components/correos/Pager.tsx`
- `components/correos/PickPeople.tsx`
- `components/correos/ReasonFields.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/reason.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/listas` | ? | `components/correos/ListPicker.tsx:34` |
| `/api/admin/correos/pasantias` | ? | `pages/admin/correos/pasantias.tsx:46` |

## /admin/correos/usuarios

File `pages/admin/correos/usuarios.tsx` · 59 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:15`
- Tests: browser tests that CI runs: `tests/e2e/correos-importar.spec.ts`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Agregar usuarios de la plataforma · breadcrumbs: Administración / Correos / Usuarios de la plataforma |  |  | CorreosUsuarios · l.29 |
| `PageHeader` | eyebrow: Correos · title: Usuarios de la plataforma · description: Agrega a personas del equipo y de los colegios que tienen un rol activo. Se copian su nombre y su correo tal como están hoy. |  |  | CorreosUsuarios · l.35 |
| `CorreosNav` | current: usuarios |  |  | CorreosUsuarios · l.40 |
| `PickPeople` | api: /api/admin/correos/usuarios · idsField: user_ids · testPrefix: correos-usuarios · searchLabel: Buscar usuarios por correo o nombre · emptyTitle: Nadie coincide · emptyDescription: Solo aparecen usuarios con un rol activo y un correo válido. · columns: Nombre / Correo |  |  | CorreosUsuarios · l.41 |
| `AddressText` |  |  |  | CorreosUsuarios · l.52 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-usuarios` | CorreosUsuarios · l.34 |

**Values shown from data** (1)

- `{nameOf(row)}` — CorreosUsuarios · l.51

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/AddResult.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/ListPicker.tsx`
- `components/correos/Pager.tsx`
- `components/correos/PickPeople.tsx`
- `components/correos/ReasonFields.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/reason.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/listas` | ? | `components/correos/ListPicker.tsx:34` |
| `/api/admin/correos/usuarios` | ? | `pages/admin/correos/usuarios.tsx:42` |

## /admin/correos/vista-previa

File `pages/admin/correos/vista-previa.tsx` · 192 lines · frame: MainLayout · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.21 `server redirect → /login?next=[*]  (when !viewer)`
  - l.28 `if (!(await isGlobalAdmin(service, viewer.id))) { return { redirect: { destination: '/dashboard', permanent: false } }; }`
  - l.29 `server redirect → /dashboard  (when !(await isGlobalAdmin(service, viewer.id)))`
- Linked from: nothing in the code (reached by typing the address, or from outside)
- Tests: no browser test that CI runs.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | sent to /dashboard |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Enviarme una prueba» | `{sendTest}` |  |  | `testid=correos-enviar-prueba` | CorreosVistaPrevia · l.136 |
| «{WIDTHS[key].label}» | `{() => setWidth(key)}` | `each (Object.keys(WIDTHS) as WidthKey[])` |  | `testid=correos-ancho-{key}` | CorreosVistaPrevia · l.150 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| iframe · Correo de ejemplo | `!(loadError) && preview` | `testid=correos-marco` | CorreosVistaPrevia · l.176 |

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login?next=[*]` | `server redirect` | `!viewer` | getServerSideProps · l.21 |
| `{forcedChangeRedirectPath(verdict)}` | `server redirect` | `verdict !== 'allowed'` | getServerSideProps · l.26 |
| `/dashboard` | `server redirect` | `!(await isGlobalAdmin(service, viewer.id))` | getServerSideProps · l.29 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `if (!(await isGlobalAdmin(service, viewer.id))) { return { redirect: { destination: '/dashboard', permanent: false } }; }` | getServerSideProps · l.28 |

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Vista previa de correos · breadcrumbs: Administración / Correos / Vista previa |  |  | CorreosVistaPrevia · l.125 |
| `PageHeader` | eyebrow: Correos · title: Vista previa del correo · description: Así se ve un correo de ejemplo con la marca de la Fundación. Puedes enviarte una prueba a tu propia dirección. |  |  | CorreosVistaPrevia · l.131 |
| `Notice` |  | `outcome` | `testid=correos-resultado` | CorreosVistaPrevia · l.143 |
| `Notice` | tone: error · title: No se pudo mostrar el correo. | `loadError` |  | CorreosVistaPrevia · l.172 |
| `LoadingBlock` | label: Cargando el correo de ejemplo | `!(loadError) && !(preview)` |  | CorreosVistaPrevia · l.185 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `WIDTHS` | «Escritorio», «Teléfono» | l.36 |

**Other texts written in the code (safety net: not tied to an element by the script)** (10)

| Text | Where |
|---|---|
| «Prueba enviada.» | describeSend · l.54 |
| «La enviamos a tu dirección{body.to ? `, ${body.to}` : …}. Revisa tu bandeja de entrada.» | describeSend · l.54 |
| «No se envió.» | describeSend · l.59 |
| «El servicio de correo no está configurado en este entorno, así que no salió ningún mensaje.» | describeSend · l.60 |
| «Tu cuenta está vinculada a un colegio de prueba, y a esas cuentas no les enviamos correos reales.» | describeSend · l.68 |
| «Tu cuenta no tiene una dirección de correo registrada.» | describeSend · l.72 |
| «El servicio de correo no aceptó el mensaje o no pudimos comprobar tu cuenta. Inténtalo de nuevo más tarde.» | describeSend · l.77 |
| «Tu sesión terminó. Vuelve a iniciar sesión.» | describeSend · l.80 |
| «Solo un administrador puede enviar la prueba.» | describeSend · l.81 |
| «Algo falló al enviar la prueba. Inténtalo de nuevo más tarde.» | describeSend · l.82 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-vista-previa` | CorreosVistaPrevia · l.130 |
| role | `role=group` | CorreosVistaPrevia · l.148 |

**Values shown from data** (1)

- `{outcome.text}` — CorreosVistaPrevia · l.143, when `outcome`

**Other texts on screen** (4)

- «Ancho de la vista previa» (aria-label) — CorreosVistaPrevia · l.148
- «{frameWidth} px» — CorreosVistaPrevia · l.161
- «Asunto:» — CorreosVistaPrevia · l.166, when `preview`
- «Vuelve a cargar la página en un momento.» — CorreosVistaPrevia · l.173, when `loadError`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/ui/kit/Button.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/vista-previa` | ? | `pages/admin/correos/vista-previa.tsx:34` |

## /admin/events

File `pages/admin/events.tsx` · 580 lines · frame: MainLayout

### Who reaches it

- Menu: Comunicación › «Eventos» → `/admin/events` — roles: admin, community_manager; the group: everyone signed in (`Sidebar.tsx` l.372)
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.61 `router.push → /login  (when !user)`
  - l.65 `primaryRole = await getUserPrimaryRole(user.id)`
  - l.67 `router.push → /dashboard  (when !['admin', 'community_manager'].includes(primaryRole))`
- Linked from: `components/layout/Sidebar.tsx:374`, `middleware.ts:218`
- Tests: no browser test that CI runs.
- QA scenarios that name this address: admin 2, community_manager 5, consultor 1, equipo_directivo 1, lider_comunidad 1, supervisor_de_red 1.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | no | sent to /dashboard |
| equipo_directivo | no | sent to /dashboard |
| lider_generacion | no | sent to /dashboard |
| lider_comunidad | no | sent to /dashboard |
| supervisor_de_red | no | sent to /dashboard |
| community_manager | yes | pass |
| docente | no | sent to /dashboard |
| encargado_licitacion | no | sent to /dashboard |

### What the page file itself draws

**Titles** (3)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Gestión de Eventos» | h1 |  | EventsManagement · l.278 |
| «Eliminar Evento» | h3 | `showDeleteConfirm` | EventsManagement · l.375 |
| «Editar Evento / Nuevo Evento» | h3 | `showModal` | EventsManagement · l.415 |

**Buttons** (7)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «+ Nuevo Evento» | `{() => { resetForm(); setShowModal(true); }}` |  |  |  | EventsManagement · l.279 |
| «Editar» | `{() => handleEdit(event)}` | `each events` |  |  | EventsManagement · l.345 |
| «Eliminar» | `{() => handleDelete(event.id!)}` | `each events` |  |  | EventsManagement · l.351 |
| «Eliminar» | `{confirmDelete}` | `showDeleteConfirm` |  |  | EventsManagement · l.392 |
| «Cancelar» | `{cancelDelete}` | `showDeleteConfirm` |  |  | EventsManagement · l.398 |
| «Cancelar» | `{() => { setShowModal(false); resetForm(); }}` | `showModal` |  |  | EventsManagement · l.555 |
| «Actualizar / Crear Evento» (submits the form) |  | `showModal` |  |  | EventsManagement · l.565 |

**Fields** (9)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Título *» | text | required |  | `showModal` |  | EventsManagement · l.426 |
| «Ubicación *» | text | «ej: Santiago, Chile o Virtual» · required |  | `showModal` |  | EventsManagement · l.440 |
| «Fecha Inicio *» | date | required |  | `showModal` |  | EventsManagement · l.456 |
| «Fecha Fin (opcional)» | date |  |  | `showModal` |  | EventsManagement · l.468 |
| «Hora (opcional)» | text | «ej: 10:00 - 12:00» |  | `showModal` |  | EventsManagement · l.482 |
| «Descripción» | textarea |  |  | `showModal` |  | EventsManagement · l.496 |
| «URL del Enlace» | text | «ejemplo.com o https://ejemplo.com» |  | `showModal` |  | EventsManagement · l.510 |
| «Texto del Enlace» | text | «ej: Inscríbete aquí» |  | `showModal` |  | EventsManagement · l.529 |
| «Publicado» | checkbox |  |  | `showModal` |  | EventsManagement · l.542 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{handleSubmit}` | `showModal` | EventsManagement · l.419 |

**Table columns** (5)

| Text | Shown when | Where |
|---|---|---|
| «Fecha» |  | EventsManagement · l.295 |
| «Título» |  | EventsManagement · l.298 |
| «Ubicación» |  | EventsManagement · l.301 |
| «Estado» |  | EventsManagement · l.304 |
| «Acciones» |  | EventsManagement · l.307 |

**Pop-ups** (2)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| «Eliminar Evento» | written in this file | `showDeleteConfirm` |  | EventsManagement · l.367 |
| «Editar Evento / Nuevo Evento» | written in this file | `showModal` |  | EventsManagement · l.412 |

**Toasts** (6)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Por favor completa todos los campos requeridos» | `!formData.title \|\| !formData.location \|\| !formData.date_start` | handleSubmit · l.96 |
| success | «Evento actualizado exitosamente. La línea de tiempo se actualizará automáticamente.» | `editingEvent?.id` | handleSubmit · l.144 |
| success | «Evento creado exitosamente» | `!(editingEvent?.id)` | handleSubmit · l.168 |
| error | «{errorMessage}» |  | handleSubmit · l.182 |
| success | «Evento eliminado exitosamente» |  | confirmDelete · l.218 |
| error | «Error al eliminar el evento» |  | confirmDelete · l.222 |

**Moves to another page from code** (2)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!user` | checkAuthorization · l.61 |
| `/dashboard` | `router.push` | `!['admin', 'community_manager'].includes(primaryRole)` | checkAuthorization · l.67 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `primaryRole = await getUserPrimaryRole(user.id)` | checkAuthorization · l.65 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `!isAuthorized \|\| loading` |  | EventsManagement · l.252 |
| `MainLayout` |  |  |  | EventsManagement · l.269 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Error al guardar el evento» | EventsManagement · l.181 |

**Values shown from data** (5)

- `{formatEventDate(event.date_start)} [- {formatEventDate(event.date_…}]` — EventsManagement · l.316, when `each events`
- `{event.time}` — EventsManagement · l.321, when `each events && event.time`
- `{event.title}` — EventsManagement · l.325, when `each events`
- `{event.description}` — EventsManagement · l.327, when `each events && event.description`
- `{event.location}` — EventsManagement · l.333, when `each events`

**Other texts on screen** (14)

- «Cargando...» — EventsManagement · l.261, when `!isAuthorized \|\| loading`
- «Publicado / Borrador» — EventsManagement · l.336, when `each events`
- «¿Estás seguro de que quieres eliminar este evento?» — EventsManagement · l.380, when `showDeleteConfirm`
- «&quot; {events.find(e => e.id === deletingE…} &quot;» — EventsManagement · l.383, when `showDeleteConfirm && deletingEventId && events.find(e => e.id === deletingEventId)`
- «Esta acción no se puede deshacer.» — EventsManagement · l.388, when `showDeleteConfirm`
- «Título *» (label) — EventsManagement · l.423, when `showModal`
- «Ubicación *» (label) — EventsManagement · l.437, when `showModal`
- «Fecha Inicio *» (label) — EventsManagement · l.453, when `showModal`
- «Fecha Fin (opcional)» (label) — EventsManagement · l.465, when `showModal`
- «Hora (opcional)» (label) — EventsManagement · l.479, when `showModal`
- «Descripción» (label) — EventsManagement · l.493, when `showModal`
- «URL del Enlace» (label) — EventsManagement · l.507, when `showModal`
- «Texto del Enlace» (label) — EventsManagement · l.526, when `showModal`
- «Publicado» (label) — EventsManagement · l.541, when `showModal`

**Reads and writes the database directly:** `table:events` (delete, insert, select, update)

### Pieces it uses (each is listed once, under "Pieces" below)

- `types/roles.ts`
- `utils/dateUtils.ts`
- `utils/roleUtils.ts`

## /admin/news

File `pages/admin/news.tsx` · 655 lines · frame: MainLayout

### Who reaches it

- Menu: Comunicación › «Noticias» → `/admin/news` — roles: admin, community_manager; the group: everyone signed in (`Sidebar.tsx` l.364)
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.12 `ALLOWED_ROLES = ['admin', 'community_manager']`
  - l.309 `Solo administradores y community managers pueden acceder a la gestión de noticias.`
  - l.312 `router.push → /  (when hasPermission === false)`
- Linked from: `components/layout/Sidebar.tsx:366`, `middleware.ts:218`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/urgent-anonymous-boundaries.spec.ts`, `tests/e2e/urgent-anonymous-current.spec.ts`.
- QA scenarios that name this address: admin 2, community_manager 9, consultor 1, equipo_directivo 1, lider_comunidad 1, supervisor_de_red 1.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | no | sent to /dashboard |
| equipo_directivo | no | sent to /dashboard |
| lider_generacion | no | sent to /dashboard |
| lider_comunidad | no | sent to /dashboard |
| supervisor_de_red | no | sent to /dashboard |
| community_manager | yes | pass |
| docente | no | sent to /dashboard |
| encargado_licitacion | no | sent to /dashboard |

### What the page file itself draws

**Titles** (3)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Acceso Denegado» | h1 | `hasPermission === false` | NewsAdmin · l.305 |
| «Gestión de Noticias» | h1 |  | NewsAdmin · l.336 |
| «Editar Noticia / Nueva Noticia» | h3 | `showModal` · screen size: `sm:block` | NewsAdmin · l.533 |

**Buttons** (10)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Volver al Inicio» | `{() => router.push('/')}` | `hasPermission === false` |  |  | NewsAdmin · l.311 |
| «Nueva Noticia» | `{() => { resetForm(); setShowModal(true); }}` |  |  |  | NewsAdmin · l.341 |
| «Crear primera noticia» | `{() => { resetForm(); setShowModal(true); }}` | `!(loading) && articles.length === 0` |  |  | NewsAdmin · l.364 |
| «Guardar» | `{() => handleQuickDateSave(article.id)}` | `!(loading) && !(articles.length === 0) && each articles && editingDateId === article.id` |  |  | NewsAdmin · l.453 |
| «Cancelar» | `{handleQuickDateCancel}` | `!(loading) && !(articles.length === 0) && each articles && editingDateId === article.id` |  |  | NewsAdmin · l.462 |
| «[icon EyeOffIcon]» · tooltip «{article.is_published ? 'Despublicar' : 'Publicar'}» | `{() => handleTogglePublish(article)}` | `!(loading) && !(articles.length === 0) && each articles` |  |  | NewsAdmin · l.487 |
| «[icon PencilIcon]» · tooltip «Editar» | `{() => openEditModal(article)}` | `!(loading) && !(articles.length === 0) && each articles` |  |  | NewsAdmin · l.498 |
| «[icon TrashIcon]» · tooltip «Eliminar» | `{() => handleDelete(article.id)}` | `!(loading) && !(articles.length === 0) && each articles` |  |  | NewsAdmin · l.505 |
| «Guardando... / Actualizar / Crear» | `{handleSave}` | `showModal` · screen size: `sm:block sm:flex` | `{saving}` |  | NewsAdmin · l.629 |
| «Cancelar» | `{() => { setShowModal(false); resetForm(); }}` | `showModal` · screen size: `sm:block sm:flex` |  |  | NewsAdmin · l.637 |

**Other things that react to a click** (1)

| Element | Text | Does | Shown when | Where |
|---|---|---|---|---|
| `div` | «{formatDate(article.display_date \|\| …}» · tooltip «Click para editar fecha» | `{() => handleQuickDateEdit(article)}` | `!(loading) && !(articles.length === 0) && each articles && !(editingDateId === article.id)` | NewsAdmin · l.473 |

**Fields** (5)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | date | also `onKeyDown={(e) => { if (e.key === 'Enter') { handleQuickDateSave(article.id); } else if (e…}` |  | `!(loading) && !(articles.length === 0) && each articles && editingDateId === article.id` |  | NewsAdmin · l.439 |
| «Título» | text | «Título de la noticia» |  | `showModal` · screen size: `sm:block` |  | NewsAdmin · l.544 |
| «Imagen Destacada» | file | disabled: `{uploading}` · accepts `image/*` |  | `showModal` · screen size: `sm:block` |  | NewsAdmin · l.559 |
| «Fecha de Publicación» | date |  |  | `showModal` · screen size: `sm:block` |  | NewsAdmin · l.586 |
| «Publicar ahora» | checkbox |  |  | `showModal` · screen size: `sm:block` | `id=is_published (id used by code)` | NewsAdmin · l.614 |

**Embedded media** (2)

| What | Shown when | Hook | Where |
|---|---|---|---|
| img · {article.featured_image} | `!(loading) && !(articles.length === 0) && each articles && article.featured_image` |  | NewsAdmin · l.403 |
| img · alt Preview · {featuredImage} | `showModal && featuredImage` · screen size: `sm:block` |  | NewsAdmin · l.572 |

**Table columns** (5)

| Text | Shown when | Where |
|---|---|---|
| «Título» | `!(loading) && !(articles.length === 0)` | NewsAdmin · l.380 |
| «Autor» | `!(loading) && !(articles.length === 0)` | NewsAdmin · l.383 |
| «Estado» | `!(loading) && !(articles.length === 0)` | NewsAdmin · l.386 |
| «Fecha» | `!(loading) && !(articles.length === 0)` | NewsAdmin · l.389 |
| «Acciones» | `!(loading) && !(articles.length === 0)` | NewsAdmin · l.392 |

**Pop-ups** (2)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| «Editar Noticia / Nueva Noticia» | written in this file | `showModal` |  | NewsAdmin · l.524 |
| «(sin título)» | written in this file | `showModal` |  | NewsAdmin · l.526 |

**Browser confirm()** (1)

| Question | When | Where |
|---|---|---|
| «¿Estás seguro de eliminar este artículo?» |  | handleDelete · l.167 |

**Toasts** (12)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar las noticias» |  | fetchArticles · l.100 |
| success | «Imagen subida exitosamente» | `url` | handleImageUpload · l.120 |
| error | «Error al subir la imagen» |  | handleImageUpload · l.124 |
| error | «El título y contenido son requeridos» | `!title \|\| !content` | handleSave · l.132 |
| success | «Artículo actualizado / Artículo creado» |  | handleSave · l.154 |
| error | «Error al guardar el artículo» |  | handleSave · l.160 |
| success | «Artículo eliminado» |  | handleDelete · l.176 |
| error | «Error al eliminar el artículo» |  | handleDelete · l.180 |
| success | «Artículo despublicado / Artículo publicado» |  | handleTogglePublish · l.197 |
| error | «Error al cambiar el estado de publicación» |  | handleTogglePublish · l.201 |
| success | «Fecha actualizada» |  | handleQuickDateSave · l.224 |
| error | «Error al actualizar la fecha» |  | handleQuickDateSave · l.230 |

**Messages set on the page** (5)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar noticias» | `throw (shown by whoever catches it)` | `!response.ok` | fetchArticles · l.94 |
| «Error al guardar» | `throw (shown by whoever catches it)` | `!response.ok` | handleSave · l.151 |
| «Error al eliminar» | `throw (shown by whoever catches it)` | `!response.ok` | handleDelete · l.174 |
| «Error al actualizar» | `throw (shown by whoever catches it)` | `!response.ok` | handleTogglePublish · l.195 |
| «Error al actualizar fecha» | `throw (shown by whoever catches it)` | `!response.ok` | handleQuickDateSave · l.222 |

**Moves to another page from code** (1)

| Goes to | How | When | Where |
|---|---|---|---|
| `/` | `router.push` | `hasPermission === false` | NewsAdmin · l.312 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `ALLOWED_ROLES = ['admin', 'community_manager']` | l.12 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | pageTitle: Gestión de Noticias | `hasPermission === null` |  | NewsAdmin · l.273 |
| `MainLayout` | pageTitle: Acceso Denegado | `hasPermission === false` |  | NewsAdmin · l.291 |
| `MainLayout` | pageTitle: Gestión de Noticias |  |  | NewsAdmin · l.324 |
| `TipTapEditor` |  | `showModal` · screen size: `sm:block` |  | NewsAdmin · l.603 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `method` | «PUT / POST» | handleSave · l.138 |

**Values shown from data** (2)

- `{article.title}` — NewsAdmin · l.410, when `!(loading) && !(articles.length === 0) && each articles`
- `{formatDate(article.display_date \|\| …}` — NewsAdmin · l.478, when `!(loading) && !(articles.length === 0) && each articles && !(editingDateId === article.id)`

**Other texts on screen** (15)

- «Verificando permisos...» — NewsAdmin · l.282, when `hasPermission === null`
- «Solo administradores y community managers pueden acceder a la gestión de noticias.» — NewsAdmin · l.309, when `hasPermission === false`
- «Crea y administra las noticias del sitio» — NewsAdmin · l.338
- «Cargando noticias...» — NewsAdmin · l.359, when `loading`
- «No hay noticias aún» — NewsAdmin · l.363, when `!(loading) && articles.length === 0`
- «/noticias/ {article.slug}» — NewsAdmin · l.413, when `!(loading) && !(articles.length === 0) && each articles`
- «{`${article.author.first_name \|\| ''}…} / Sin autor / Sin autor» — NewsAdmin · l.420, when `!(loading) && !(articles.length === 0) && each articles`
- «Publicado / Borrador» — NewsAdmin · l.428, when `!(loading) && !(articles.length === 0) && each articles`
- «Título» (label) — NewsAdmin · l.541, when `showModal`, screen size: `sm:block`
- «Imagen Destacada» (label) — NewsAdmin · l.555, when `showModal`, screen size: `sm:block`
- «Fecha de Publicación» (label) — NewsAdmin · l.583, when `showModal`, screen size: `sm:block`
- «Esta es la fecha que se mostrará en el artículo. Útil para artículos migrados o programados.» — NewsAdmin · l.594, when `showModal`, screen size: `sm:block`
- «Contenido» (label) — NewsAdmin · l.600, when `showModal`, screen size: `sm:block`
- «💡 Tip: Puedes pegar enlaces de YouTube directamente en el contenido y se mostrarán como videos reproducibles.» — NewsAdmin · l.608, when `showModal`, screen size: `sm:block`
- «Publicar ahora» (label) — NewsAdmin · l.621, when `showModal`, screen size: `sm:block`

### Pieces it uses (each is listed once, under "Pieces" below)

- `src/components/TipTapEditor.tsx`
- `types/roles.ts`
- `utils/authHelpers.ts`
- `utils/roleUtils.ts`
- `utils/storage.js`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/news` | DELETE, GET, PUT | `pages/admin/news.tsx:143`, `pages/admin/news.tsx:170`, `pages/admin/news.tsx:186`, `pages/admin/news.tsx:213` +1 |
| `/api/auth/session` | GET | `utils/authHelpers.ts:71` |

## Pieces

Components and helpers the screens above draw from. Each is listed once.

### components/correos/AddResult.tsx

Used by: `/admin/correos/importar`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!element` | AddResult · l.27 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | title: Listo. |  |  | AddResult · l.42 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `ROWS` | «Agregadas», «Repetidas o que ya estaban en esas listas», «Bloqueadas (no se agregaron)», «Se dieron de baja por decisión propia, no se volvieron a agregar», «Direcciones mal escritas» | l.6 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (6)

| Kind | What | Where |
|---|---|---|
| scroll | `element.scrollIntoView()` | AddResult · l.28 |
| role | `role=status aria-live=polite` | AddResult · l.34 |
| mark | `testid=correos-resultado` | AddResult · l.34 |
| mark | `testid=correos-resultado-{row.testId}` | AddResult · l.50 |
| mark | `testid=correos-resultado-total` | AddResult · l.57 |
| mark | `testid=correos-resultado-suma` | AddResult · l.62 |

**Values shown from data** (3)

- `{row.label}` — AddResult · l.49, when `each ROWS`
- `{fmt(counts[row.key])}` — AddResult · l.50, when `each ROWS`
- `{fmt(counts.total)}` — AddResult · l.57

**Other texts on screen** (3)

- «Se revisó / Se revisaron {countOf(counts.total, noun)} . Se agregó / Se agregaron {fmt(counts.accepted)} .» — AddResult · l.42
- «Total» — AddResult · l.56
- «Las cinco cifras suman {fmt(sum)}, el total. / Las cifras suman {fmt(sum)} y el total es {fmt(counts.total)}: avisa al equipo técnico.» — AddResult · l.62

### components/correos/CampaignEditor.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Bloques del correo» | h2 |  | CampaignEditor · l.171 |

**Buttons** (8)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Subir» · aria «{`Subir el bloque ${place}`}» | `{() => { setErrors(NO_ERRORS); setBlocks((current) => moveBlock(current, index, …}` | `each blocks && !(readOnly)` | `{index === 0}` | `testid=correos-bloque-subir` | CampaignEditor · l.191 |
| «Bajar» · aria «{`Bajar el bloque ${place}`}» | `{() => { setErrors(NO_ERRORS); setBlocks((current) => moveBlock(current, index, …}` | `each blocks && !(readOnly)` | `{index === blocks.length - 1}` | `testid=correos-bloque-bajar` | CampaignEditor · l.205 |
| «Quitar» · aria «{`Quitar el bloque ${place}`}» | `{() => { setErrors(NO_ERRORS); setBlocks((current) => removeBlock(current, index…}` | `each blocks && !(readOnly)` |  | `testid=correos-bloque-quitar` | CampaignEditor · l.219 |
| «Agregar texto» | `{() => add('text')}` | `!(readOnly)` |  | `testid=correos-agregar-texto` | CampaignEditor · l.303 |
| «Agregar imagen» | `{() => { if (campaign !== null) add('picture'); }}` | `!(readOnly)` | `{campaign === null}` | `testid=correos-agregar-imagen` | CampaignEditor · l.306 |
| «Agregar botón» | `{() => add('button')}` | `!(readOnly)` |  | `testid=correos-agregar-boton` | CampaignEditor · l.318 |
| «Guardar cambios / Guardar campaña» (submits the form) |  | `!(readOnly)` |  | `testid=correos-editor-guardar` | CampaignEditor · l.332 |
| «Cambiar imagen / Subir imagen» | `{() => inputRef.current?.click()}` | `!(readOnly)` | `{!canUpload}` |  | PictureFields · l.391 |

**Fields** (9)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | text | `maxLength={300} readOnly={readOnly}` |  |  | `testid=correos-editor-asunto` | CampaignEditor · l.146 |
|  | text | `maxLength={300} readOnly={readOnly}` |  |  | `testid=correos-editor-vista-previa` | CampaignEditor · l.159 |
|  | text | `readOnly={readOnly}` |  | `each blocks && block.kind === 'text'` | `testid=correos-bloque-titulo` | CampaignEditor · l.240 |
|  | textarea | `readOnly={readOnly}` |  | `each blocks && block.kind === 'text'` | `testid=correos-bloque-texto` | CampaignEditor · l.253 |
|  | text | `readOnly={readOnly}` |  | `each blocks && block.kind === 'button'` | `testid=correos-bloque-boton-texto` | CampaignEditor · l.278 |
|  | url | `readOnly={readOnly}` |  | `each blocks && block.kind === 'button'` | `testid=correos-bloque-boton-enlace` | CampaignEditor · l.286 |
| «Imagen» | file | disabled: `{!canUpload \|\| uploading}` · accepts `image/png,image/jpeg,image/gif,image/webp` |  | `!(readOnly)` · hidden by its class (`sr-only`); another control opens it or it is for screen readers | `testid=correos-bloque-imagen-archivo id=correos-bloque-{index}-archivo` | PictureFields · l.376 |
|  | text | `readOnly={readOnly}` |  |  | `testid=correos-bloque-imagen-descripcion` | PictureFields · l.412 |
|  | url | `readOnly={readOnly}` |  |  | `testid=correos-bloque-imagen-enlace` | PictureFields · l.420 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| img · alt {block.description \|\| 'Imagen del bloque, todavía sin descripción'} · {block.url} | `block.url` |  | PictureFields · l.372 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{save}` |  | CampaignEditor · l.123 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «La imagen pesa más de 2 MB. Elige una más liviana.» | `setUrlError` | `file.size > IMAGE_MAX_BYTES` | upload · l.91 |

**Moves to another page from code** (1)

| Goes to | How | When | Where |
|---|---|---|---|
| `/admin/correos/campanas/[*]?guardada=1` | `router.replace` | `answer.status === 201 && answer.body && typeof (answer.body as { id?: unknown }).id === 'string'` | save · l.68 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `readOnly = campaign !== null && !campaign.editable` | CampaignEditor · l.37 |

**Pieces placed here, with the texts and settings handed to them** (18)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: neutral · title: Solo lectura. | `readOnly && campaign` | `testid=correos-editor-solo-lectura` | CampaignEditor · l.125 |
| `ResultNotice` |  | `result` |  | CampaignEditor · l.131 |
| `Card` |  |  |  | CampaignEditor · l.143 |
| `CardBody` |  |  |  | CampaignEditor · l.144 |
| `Field` | label: Asunto · help: Lo que la persona ve primero en su bandeja de entrada. |  |  | CampaignEditor · l.145 |
| `Field` | label: Línea de vista previa · help: Opcional. El texto corto que algunas bandejas muestran después del asunto. |  |  | CampaignEditor · l.154 |
| `Notice` | tone: warning · title: El correo no tiene bloques. | `blocks.length === 0` |  | CampaignEditor · l.175 |
| `Card` |  | `each blocks` | `testid=correos-bloque` | CampaignEditor · l.184 |
| `CardHeader` |  | `each blocks` |  | CampaignEditor · l.185 |
| `CardTitle` |  | `each blocks` |  | CampaignEditor · l.186 |
| `CardBody` |  | `each blocks` |  | CampaignEditor · l.235 |
| `Notice` | tone: error | `each blocks && err.general` |  | CampaignEditor · l.236 |
| `Field` | label: Título · help: Opcional. | `each blocks && block.kind === 'text'` |  | CampaignEditor · l.239 |
| `Field` | label: Texto · help: **así** queda en negrita; [palabras](https://…) es un enlace; una línea que empieza con «- » es una viñeta; una línea en blanco separa párrafos. | `each blocks && block.kind === 'text'` |  | CampaignEditor · l.247 |
| `Field` | label: Texto del botón | `each blocks && block.kind === 'button'` |  | CampaignEditor · l.277 |
| `Field` | label: Enlace del botón · help: Empieza con https://, http:// o mailto:. | `each blocks && block.kind === 'button'` |  | CampaignEditor · l.285 |
| `Field` | label: Descripción de la imagen · help: Obligatoria. La leen los lectores de pantalla y se muestra cuando las imágenes están bloqueadas. |  |  | PictureFields · l.406 |
| `Field` | label: Enlace de la imagen · help: Opcional. Adónde lleva la imagen al hacer clic. |  |  | PictureFields · l.419 |

**Other texts written in the code (safety net: not tied to an element by the script)** (5)

| Text | Where |
|---|---|
| «Campaña guardada.» | CampaignEditor · l.45 |
| «Ya puedes agregar imágenes y ver la vista previa.» | CampaignEditor · l.45 |
| «Cambios guardados.» | CampaignEditor · l.72 |
| «No se guardó.» | CampaignEditor · l.79 |
| «Revisa los campos marcados.» | CampaignEditor · l.79 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| role | `role=group` | CampaignEditor · l.302 |
| mark | `testid=correos-agregar-imagen-por-que id=correos-agregar-imagen-por-que` | CampaignEditor · l.322 |
| mark | `testid=correos-bloque-imagen-error id={inputId}-error` | PictureFields · l.401 |

**Values shown from data** (3)

- `{message}` — CampaignEditor · l.136, when `result && errors.general.length > 0 && each errors.general`
- `{err.general}` — CampaignEditor · l.236, when `each blocks && err.general`
- `{errors.url}` — PictureFields · l.401, when `errors.url`

**Other texts on screen** (8)

- «Esta campaña está « {stateWord(campaign.state, campaign.…} » y su contenido ya no se puede cambiar.» — CampaignEditor · l.125, when `readOnly && campaign`
- «Agrega al menos un bloque de texto, imagen o botón.» — CampaignEditor · l.176, when `blocks.length === 0`
- «Bloque {place} : {kindWord.toLowerCase()}» — CampaignEditor · l.186, when `each blocks`
- «Agregar un bloque» (aria-label) — CampaignEditor · l.302, when `!(readOnly)`
- «Guarda la campaña una vez para agregar imágenes.» — CampaignEditor · l.323, when `!(readOnly) && campaign === null`
- «Guardar no envía nada.» — CampaignEditor · l.335, when `!(readOnly)`
- «Imagen» (label) — PictureFields · l.367
- «PNG, JPG, GIF o WEBP, de hasta 2 MB. / Guarda la campaña una vez para poder subir imágenes.» — PictureFields · l.394, when `!(readOnly)`

### components/correos/CampaignFrame.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas/nueva`, `/admin/correos/limite-diario`

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!element` | ResultNotice · l.149 |

**Pieces placed here, with the texts and settings handed to them** (8)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` | breadcrumbs: Administración / Correos |  |  | CampaignFrame · l.81 |
| `PageHeader` | eyebrow: Correos · Campaña · title: Campaña sin asunto |  |  | CampaignFrame · l.87 |
| `Badge` |  | `campaign` | `testid=correos-campana-estado` | CampaignFrame · l.94 |
| `CorreosNav` | current: campanas |  |  | CampaignFrame · l.101 |
| `TabLinks` | label: Partes de la campaña | `campaign` |  | CampaignFrame · l.103 |
| `Notice` | tone: error · title: No se pudo cargar la campaña. | `loadError` |  | CampaignFrame · l.116 |
| `LoadingBlock` | label: Cargando la campaña | `!(loadError) && !(campaign)` |  | CampaignFrame · l.122 |
| `Notice` |  |  |  | ResultNotice · l.155 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (4)

| Kind | What | Where |
|---|---|---|
| mark | `testid={testId}` | CampaignFrame · l.86 |
| scroll | `element.scrollIntoView()` | ResultNotice · l.150 |
| role | `role=status aria-live=polite` | ResultNotice · l.154 |
| mark | `testid={testId}` | ResultNotice · l.154 |

**Values shown from data** (3)

- `{stateWord(campaign.state, campaign.…}` — CampaignFrame · l.94, when `campaign`
- `{loadError}` — CampaignFrame · l.116, when `loadError`
- `{children}` — ResultNotice · l.155

**Other texts on screen** (1)

- «Estado:» — CampaignFrame · l.93, when `campaign`

### components/correos/ContactDetails.tsx

Used by: `/admin/correos/contactos/[id]`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Listas» | h2 |  | ContactDetails · l.92 |

**Pieces placed here, with the texts and settings handed to them** (21)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: error · title: Bloqueada. | `contact.block.blocked` | `testid=correos-persona-bloqueo` | ContactDetails · l.30 |
| `Card` |  |  |  | ContactDetails · l.36 |
| `CardHeader` |  |  |  | ContactDetails · l.37 |
| `CardTitle` |  |  |  | ContactDetails · l.38 |
| `CardBody` |  |  |  | ContactDetails · l.40 |
| `Table` | aria-label: Listas de la persona | `!(contact.memberships.length === 0)` |  | ContactDetails · l.98 |
| `TableHead` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.99 |
| `TableRow` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.100 |
| `TableHeaderCell` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.101 |
| `TableHeaderCell` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.102 |
| `TableHeaderCell` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.103 |
| `TableHeaderCell` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.104 |
| `TableHeaderCell` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.105 |
| `TableBody` |  | `!(contact.memberships.length === 0)` |  | ContactDetails · l.108 |
| `TableRow` |  | `!(contact.memberships.length === 0) && each contact.memberships` | `testid=correos-persona-lista` | ContactDetails · l.110 |
| `TableCell` | label: Lista | `!(contact.memberships.length === 0) && each contact.memberships` |  | ContactDetails · l.111 |
| `TableCell` | label: Estado | `!(contact.memberships.length === 0) && each contact.memberships` |  | ContactDetails · l.114 |
| `Badge` |  | `!(contact.memberships.length === 0) && each contact.memberships` | `testid=correos-persona-lista-estado` | ContactDetails · l.115 |
| `TableCell` | label: Permiso | `!(contact.memberships.length === 0) && each contact.memberships` |  | ContactDetails · l.124 |
| `TableCell` | label: Fecha del permiso | `!(contact.memberships.length === 0) && each contact.memberships` |  | ContactDetails · l.125 |
| `TableCell` | label: Cómo llegó | `!(contact.memberships.length === 0) && each contact.memberships` |  | ContactDetails · l.126 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (7)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-persona` | ContactDetails · l.28 |
| mark | `testid=correos-persona-correo` | ContactDetails · l.44 |
| mark | `testid=correos-persona-nombre` | ContactDetails · l.50 |
| mark | `testid=correos-persona-organizacion` | ContactDetails · l.56 |
| mark | `testid=correos-persona-motivo` | ContactDetails · l.66 |
| mark | `testid=correos-persona-fecha` | ContactDetails · l.73 |
| mark | `testid=correos-persona-bloqueada` | ContactDetails · l.83 |

**Values shown from data** (11)

- `{name} / —` — ContactDetails · l.50
- `{contact.organization} / —` — ContactDetails · l.56
- `{labelFor(JOINED_VIA_LABELS, contact…}` — ContactDetails · l.62
- `{formatDate(contact.basis_recorded_a…}` — ContactDetails · l.73
- `{contact.basis_note} / —` — ContactDetails · l.79
- `{member.list_name}` — ContactDetails · l.112, when `!(contact.memberships.length === 0) && each contact.memberships`
- `{labelFor(STATE_LABELS, member.state)}` — ContactDetails · l.115, when `!(contact.memberships.length === 0) && each contact.memberships`
- `{labelFor(UNSUBSCRIBED_BY_LABELS, me…} , {formatDate(member.unsubscribed_at)}` — ContactDetails · l.119, when `!(contact.memberships.length === 0) && each contact.memberships && member.state === 'unsubscribed' && member.unsubscribed_by`
- `{labelFor(LEGAL_BASIS_LABELS as Reco…}` — ContactDetails · l.124, when `!(contact.memberships.length === 0) && each contact.memberships`
- `{formatDate(member.basis_recorded_at)}` — ContactDetails · l.125, when `!(contact.memberships.length === 0) && each contact.memberships`
- `{labelFor(JOINED_VIA_LABELS, member.…}` — ContactDetails · l.126, when `!(contact.memberships.length === 0) && each contact.memberships`

**Other texts on screen** (19)

- «{labelFor(BLOCK_REASON_LABELS, conta…} (desde el {formatDate(contact.block.si…}) . No se le puede volver a agregar ni escribir.» — ContactDetails · l.30, when `contact.block.blocked`
- «Datos» — ContactDetails · l.38
- «Correo» — ContactDetails · l.43
- «{contact.email} / Borrado» — ContactDetails · l.44
- «Nombre» — ContactDetails · l.49
- «Organización» — ContactDetails · l.55
- «Cómo llegó» — ContactDetails · l.61
- «Permiso registrado» — ContactDetails · l.65
- «{labelFor(LEGAL_BASIS_LABELS as Reco…} (aviso {contact.consent_notice_vers…})» — ContactDetails · l.66
- «Fecha del permiso» — ContactDetails · l.72
- «Nota sobre el permiso» — ContactDetails · l.78
- «Bloqueada» — ContactDetails · l.82
- «Sí: {labelFor(BLOCK_REASON_LABEL…} / No» — ContactDetails · l.83
- «No está en ninguna lista.» — ContactDetails · l.96, when `contact.memberships.length === 0`
- «Lista» — ContactDetails · l.101, when `!(contact.memberships.length === 0)`
- «Estado» — ContactDetails · l.102, when `!(contact.memberships.length === 0)`
- «Permiso» — ContactDetails · l.103, when `!(contact.memberships.length === 0)`
- «Fecha del permiso» — ContactDetails · l.104, when `!(contact.memberships.length === 0)`
- «Cómo llegó» — ContactDetails · l.105, when `!(contact.memberships.length === 0)`

### components/correos/CorreosNav.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `TabLinks` | label: Secciones de Correos |  |  | CorreosNav · l.22 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `ITEMS` | «Campañas», «Contactos», «Listas», «Importar archivo», «Usuarios de la plataforma», «Interesados en pasantías», «Límite diario» | l.10 |

### components/correos/CsvFilePicker.tsx

Used by: `/admin/correos/importar`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Elegir otro archivo / Elegir archivo» | `{() => inputRef.current?.click()}` |  | `{disabled}` |  | CsvFilePicker · l.75 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Archivo CSV» | file | disabled: `{disabled}` · accepts `.csv,text/csv,text/plain` |  | hidden by its class (`sr-only`); another control opens it or it is for screen readers | `testid=correos-importar-archivo` | CsvFilePicker · l.64 |

**Messages set on the page** (2)

| Text | Set by | When | Where |
|---|---|---|---|
| «El archivo pesa más de 8 MB. Divídelo en archivos más pequeños.» | `setError` | `picked.size > MAX_CSV_BYTES` | choose · l.37 |
| «No se pudo leer el archivo. Inténtalo de nuevo.» | `setError` |  | choose · l.52 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: error · title: No se pudo usar el archivo. | `error` |  | CsvFilePicker · l.87 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-importar-nombre` | CsvFilePicker · l.78 |

**Values shown from data** (1)

- `{error}` — CsvFilePicker · l.87, when `error`

**Other texts on screen** (3)

- «Archivo CSV» (label) — CsvFilePicker · l.61
- «{file.name} ({formatFileSize(file.size)}) / Ningún archivo elegido» — CsvFilePicker · l.78
- «La primera fila nombra las columnas: «correo» (obligatoria), y si quieres «nombre», «apellido» y «organización». Separado por comas o por punto y coma. Hasta 20.000 filas.» — CsvFilePicker · l.83

### components/correos/ListPicker.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | checkbox | disabled: `{disabled}` |  | `each lists` | `testid={idPrefix}-lista id={idPrefix}-lista-{list.id}` | ListPicker · l.58 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!alive` | ListPicker · l.35 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: error · title: No se pudieron cargar las listas. | `error` |  | ListPicker · l.44 |
| `LoadingBlock` | label: Cargando las listas | `!lists` |  | ListPicker · l.45 |
| `Notice` | tone: warning · title: No hay listas. | `lists.length === 0` |  | ListPicker · l.47 |
| `Field` | label: Listas |  |  | ListPicker · l.56 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Elige una o más. La persona queda suscrita a cada una.» | ListPicker · l.20 |

**Values shown from data** (1)

- `{error}` — ListPicker · l.44, when `error`

**Other texts on screen** (1)

- «Crea una lista antes de agregar personas.» — ListPicker · l.47, when `lists.length === 0`

### components/correos/Pager.tsx

Used by: `/admin/correos/campanas`, `/admin/correos/contactos`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Anterior» | `{() => onPageChange(current - 1)}` |  | `{current <= 1}` | `testid={testId ? '${testId}-previous' : undefined}` | Pager · l.40 |
| «Siguiente» | `{() => onPageChange(current + 1)}` |  | `{current >= pages}` | `testid={testId ? '${testId}-next' : undefined}` | Pager · l.49 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid={testId}` | Pager · l.31 |
| mark | `testid={testId ? '${testId}-range' : undefined}` | Pager · l.36 |

**Other texts on screen** (2)

- «Paginación» (aria-label) — Pager · l.31
- «Mostrando 0 de {countOf(0, noun)} / Mostrando {range} de {countOf(total, noun)}» — Pager · l.36

### components/correos/PickPeople.tsx

Used by: `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Agregar más personas» | `{() => setCounts(null)}` | `counts` |  | `testid={testPrefix}-otra-vez` | PickPeople · l.156 |
| «Agregar a las listas» (submits the form) |  |  |  | `testid={testPrefix}-agregar` | PickPeople · l.280 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | checkbox |  |  | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` | `testid={testPrefix}-elegir` | PickPeople · l.232 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{add}` |  | PickPeople · l.258 |

**Messages set on the page** (2)

| Text | Set by | When | Where |
|---|---|---|---|
| «Marca al menos una persona.» | `setError` | `picked.size === 0` | add · l.130 |
| «Elige al menos una lista.» | `setError` | `listIds.length === 0` | add · l.131 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!isCurrent()` | PickPeople · l.107 |

**Pieces placed here, with the texts and settings handed to them** (21)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AddResult` |  | `counts` |  | PickPeople · l.155 |
| `SearchInput` |  |  | `testid={testPrefix}-buscar` | PickPeople · l.166 |
| `Notice` | tone: error · title: No se pudo cargar la lista. | `loadError` |  | PickPeople · l.176 |
| `LoadingBlock` | label: Cargando | `!(loadError) && !result` |  | PickPeople · l.180 |
| `Pager` |  | `!(loadError) && !(!result) && result.items.length === 0 && (result.page > 1 \|\| result.total > result.pageSize)` | `testid={testPrefix}-paginas` | PickPeople · l.191 |
| `EmptyState` |  | `!(loadError) && !(!result) && result.items.length === 0 && (!(result.page > 1 \|\| result.total > result.pageSize))` |  | PickPeople · l.201 |
| `Table` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.204 |
| `Pager` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` | `testid={testPrefix}-paginas` | PickPeople · l.208 |
| `TableHead` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.218 |
| `TableRow` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.219 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.220 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0) && each columns` |  | PickPeople · l.224 |
| `TableBody` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.228 |
| `TableRow` |  | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` | `testid={testPrefix}-fila` | PickPeople · l.230 |
| `TableCell` | label: Elegir | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` |  | PickPeople · l.231 |
| `TableCell` |  | `!(!result) && !(result.items.length === 0) && each result.items && each columns` |  | PickPeople · l.240 |
| `Card` |  |  |  | PickPeople · l.256 |
| `CardBody` |  |  |  | PickPeople · l.257 |
| `ListPicker` |  |  |  | PickPeople · l.264 |
| `ReasonFields` |  |  |  | PickPeople · l.265 |
| `Notice` | tone: error · title: No se agregó a nadie. | `error` | `testid={testPrefix}-error` | PickPeople · l.275 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| mark | `testid={testPrefix}-pagina-vacia` | PickPeople · l.186 |
| mark | `testid={testPrefix}-ocultas` | PickPeople · l.250 |
| mark | `testid={testPrefix}-elegidas` | PickPeople · l.259 |

**Values shown from data** (4)

- `{loadError}` — PickPeople · l.176, when `loadError`
- `{column.header}` — PickPeople · l.224, when `!(loadError) && !(!result) && !(result.items.length === 0) && each columns`
- `{column.cell(row)}` — PickPeople · l.240, when `!(!result) && !(result.items.length === 0) && each result.items && each columns`
- `{error}` — PickPeople · l.275, when `error`

**Other texts on screen** (5)

- «Las personas de esta página no se pueden agregar. Pasa a la página siguiente para ver a las demás. / Las personas de esta página no se pueden agregar, y no hay más páginas. Vuelve a la página anterior.» — PickPeople · l.186, when `!(loadError) && !(!result) && result.items.length === 0 && (result.page > 1 \|\| result.total > result.pageSize)`
- «Elegir» — PickPeople · l.221, when `!(loadError) && !(!result) && !(result.items.length === 0)`, hidden by its class (`sr-only`); another control opens it or it is for screen readers
- «Elegir a {rowLabel(row)}» — PickPeople · l.233, when `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items`, hidden by its class (`sr-only`); another control opens it or it is for screen readers
- «En esta página hay {formatCount(result.hidden)} persona que no se ofrece / personas que no se ofrecen : no tienen un correo válido o están vinculadas a un colegio de prueba.» — PickPeople · l.250, when `result?.hidden`
- «Todavía no marcaste a nadie. / Marcaste {formatCount(picked.size)} {picked.size === 1 ? 'person…}.» — PickPeople · l.259

### components/correos/ReasonFields.tsx

Used by: `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | textarea | `maxLength={MAX_NOTE_LENGTH}` |  |  | `testid={idPrefix}-nota id={idPrefix}-nota` | ReasonFields · l.103 |
|  | text | `maxLength={100}` |  | `value.legal_basis === 'consent_form' && versionFromForm` | `testid={idPrefix}-version id={idPrefix}-version` | ReasonFields · l.114 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Field` | label: ¿De dónde viene el permiso para escribirles? |  |  | ReasonFields · l.88 |
| `Radio` |  | `each allowed` | `testid={idPrefix}-motivo-{basis} id={idPrefix}-motivo-{basis}` | ReasonFields · l.90 |
| `Field` | label: Nota sobre el permiso · help: Cómo y cuándo lo dieron. Queda guardada junto a cada persona. |  |  | ReasonFields · l.102 |
| `Field` | label: Versión del aviso de privacidad que aceptaron | `value.legal_basis === 'consent_form' && versionFromForm` |  | ReasonFields · l.113 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| scroll | `element.scrollIntoView()` | focusControl · l.58 |

### components/correos/api.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `failureText()` | «Tu sesión terminó. Vuelve a iniciar sesión.», «Solo un administrador puede hacer esto.», «No hay conexión. Revisa tu internet e inténtalo de nuevo.», «Algo falló. Inténtalo de nuevo en un momento.» | failureText · l.27 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «Tu sesión terminó. Vuelve a iniciar sesión.» | failureText · l.27 |
| «Solo un administrador puede hacer esto.» | failureText · l.28 |
| «No hay conexión. Revisa tu internet e inténtalo de nuevo.» | failureText · l.29 |
| «Algo falló. Inténtalo de nuevo en un momento.» | failureText · l.30 |

### components/correos/campaign-screens.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/limite-diario`

**Texts kept in lists and helpers in the code (labels, options, status names)** (12)

| Name | Texts | Where |
|---|---|---|
| `STATE_WORDS` | «Borrador», «Programada», «Enviándose», «Enviada», «Enviada con errores», «Detenida», «Cancelada» | l.19 |
| `TAB_LABELS` | «Contenido», «Vista previa», «Listas y envío», «Progreso», «Informe» | l.71 |
| `TIME_MESSAGES` | «Escribe una fecha y una hora válidas.», «Esa hora no existe en Chile ese día por el cambio de horario. Elige otra hora.», «Elige una fecha y hora que todavía no hayan pasado.» | l.124 |
| `BLOCK_KIND_WORDS` | «Texto», «Imagen», «Botón» | l.259 |
| `UNSCHEDULED_NOTICE` | «Se quitó la programación.», «Las listas de esta campaña programada cambiaron, así que ya no saldrá a la hora que tenía y volvió a ser un borrador. Para que se envíe, vuelve a programarla o…» | l.347 |
| `SKIP_REASON_WORDS` | «Se borraron sus datos», «Su dirección está bloqueada (rebote, spam o a mano)», «Se dio de baja de todos los correos», «Ya no está en ninguna de las listas elegidas», «Las reglas de envío no permiten escribir a esa dirección» | l.422 |
| `UNKNOWN_EXPLANATION` | «No sabemos si estos correos llegaron: el servicio de correo no confirmó la entrega a tiempo. No se vuelven a enviar.» | l.430 |
| `LIMIT_INVALID` | «Escribe un número entero entre 1 y 1.000.000.» | l.507 |
| `stateWord()` | «Cancelada: no había nadie a quien enviar» | stateWord · l.41 |
| `campaignWhen()` | «Programada para el {formatChileDateTime(campaig…}», «Empezó el {formatChileDateTime(campaig…}», «Terminó el {formatChileDateTime(campaig…}», «Detenida el {formatChileDateTime(campaig…}», «Cancelada el {formatChileDateTime(campaig…}», «Editada el {formatChileDateTime(campaig…}» | campaignWhen · l.191 |
| `sendBlockedReason()` | «Elige al menos una lista para poder enviar.», «Estamos contando a cuántas personas les llegaría.», «Con las listas elegidas no hay nadie a quien escribir ahora. Elige otra lista.» | sendBlockedReason · l.336 |
| `peopleSentence()` | «Se enviará a {countPeople(people)}» | peopleSentence · l.354 |

**Other texts written in the code (safety net: not tied to an element by the script)** (28)

| Text | Where |
|---|---|
| «Cancelada: no había nadie a quien enviar» | stateWord · l.41 |
| «Estado desconocido» | stateWord · l.42 |
| «{date.trim()}T{time.trim()}:00{sign}{pad(Math.floor(abs / 60))}:{pad(abs % 60)}» | chileTimeToInstant · l.159 |
| «Programada para el {formatChileDateTime(campaig…}» | campaignWhen · l.191 |
| «Empezó el {formatChileDateTime(campaig…}» | campaignWhen · l.193 |
| «Terminó el {formatChileDateTime(campaig…}» | campaignWhen · l.196 |
| «Detenida el {formatChileDateTime(campaig…}» | campaignWhen · l.198 |
| «Cancelada el {formatChileDateTime(campaig…}» | campaignWhen · l.200 |
| «Editada el {formatChileDateTime(campaig…}» | campaignWhen · l.202 |
| «Elige al menos una lista para poder enviar.» | sendBlockedReason · l.336 |
| «Estamos contando a cuántas personas les llegaría.» | sendBlockedReason · l.337 |
| «Con las listas elegidas no hay nadie a quien escribir ahora. Elige otra lista.» | sendBlockedReason · l.338 |
| «Las listas de esta campaña programada cambiaron, así que ya no saldrá a la hora que tenía y volvió a ser un borrador. Para que se envíe, vuelve a programarla o envíala ahora.» | UNSCHEDULED_NOTICE · l.349 |
| «Se enviará a {countPeople(people)}» | peopleSentence · l.354 |
| «Enviados» | reportRows · l.450 |
| «Entregados» | reportRows · l.451 |
| «Aperturas (aproximado)» | reportRows · l.452 |
| «Aproximado: algunos programas de correo abren o bloquean las imágenes por su cuenta.» | reportRows · l.452 |
| «Clics» | reportRows · l.453 |
| «Rebotes» | reportRows · l.454 |
| «Marcados como spam» | reportRows · l.455 |
| «Bajas» | reportRows · l.456 |
| «Omitidos» | reportRows · l.457 |
| «Resultado desconocido» | reportRows · l.458 |
| «No enviados (se detuvo el envío)» | reportRows · l.459 |
| «Fallidos» | reportRows · l.460 |
| «Esperando» | progressRows · l.478 |
| «Saliendo ahora» | progressRows · l.479 |

### components/ui/kit/Button.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{content}» | `{(event) => { if (loading) { // Not clickable while it works; also keeps a submi…}` |  |  |  | l.159 |

**Links** (3)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «{content}» |  | `typeof rest.href === 'string' && inert` |  | l.131 |
| «{content}» | `{href}` | `typeof rest.href === 'string' && href.startsWith('/')` |  | l.145 |
| «{content}» | `{href}` | `typeof rest.href === 'string'` |  | l.151 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `SpinnerMark` |  | `loading` |  | l.120 |

### components/ui/kit/Card.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{children}» |  |  |  |  | l.68 |

**Links** (1)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «{children}» | `{href}` | `typeof rest.href === 'string'` |  | l.60 |

**Values shown from data** (1)

- `{children}` — l.50, when `!rest.interactive`

### components/ui/kit/ConfirmDialog.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/contactos/[id]`, `/admin/correos/listas`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{cancelLabel}» | `{onCancel}` |  | `{loading}` | `testid={testId ? '${testId}-cancel' : undefined}` | ConfirmDialog · l.80 |
| «{confirmLabel}» | `{onConfirm}` |  |  | `testid={testId ? '${testId}-confirm' : undefined}` | ConfirmDialog · l.89 |

**Pop-ups** (2)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{open}` |  | ConfirmDialog · l.68 |
| `ConfirmDialog` | component | `{pending !== null}` |  | useConfirm · l.167 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `DEFAULT_CONFIRM_TITLE` | «Confirmar acción» | l.115 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Cancelar» | ConfirmDialog · l.49 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| focus | `cancelRef.current.focus()` | ConfirmDialog · l.65 |

**Values shown from data** (1)

- `{message}` — ConfirmDialog · l.100, when `message && typeof message === 'string'`

### components/ui/kit/Dialog.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/listas`

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `RadixDialog.Close` | aria-label: Cerrar | `dismissable` | `testid={testId ? '${testId}-close' : undefined}` | Dialog · l.193 |
| `X` | aria-hidden: true | `dismissable` |  | Dialog · l.204 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (5)

| Kind | What | Where |
|---|---|---|
| lookup | `querySelectorAll({FOCUSABLE})` | firstFocusable · l.75 |
| mark | `testid={testId}` | Dialog · l.130 |
| focus | `candidate.focus()` | Dialog · l.151 |
| focus | `box.focus()` | Dialog · l.154 |
| focus | `target.focus()` | Dialog · l.160 |

**Values shown from data** (5)

- `{eyebrow}` — Dialog · l.179, when `eyebrow`
- `{title}` — Dialog · l.180
- `{description}` — Dialog · l.189, when `description`
- `{children}` — Dialog · l.208
- `{footer}` — Dialog · l.218, when `footer`

### components/ui/kit/EmptyState.tsx

Used by: `/admin/correos/campanas`, `/admin/correos/contactos`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Values shown from data** (3)

- `{title}` — l.43
- `{description}` — l.52, when `description`
- `{action}` — l.54, when `action`

### components/ui/kit/Field.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Fields** (6)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | {type} |  |  |  |  | l.229 |
|  | textarea |  |  |  |  | l.237 |
|  | select |  |  |  |  | l.248 |
|  | {type} |  |  |  |  | l.268 |
| «{label}» | {kind} | required |  |  |  | Choice · l.304 |
| «{label}» | checkbox |  |  |  |  | l.363 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AlertCircle` | aria-hidden: true | `error` |  | Field · l.133 |
| `ChevronDown` | aria-hidden: true | hidden by its class (`hidden`); another control opens it or it is for screen readers |  | l.251 |
| `Search` | aria-hidden: true |  |  | l.264 |
| `Check` | aria-hidden: true | `kind === 'checkbox'` · hidden by its class (`hidden`); another control opens it or it is for screen readers |  | Choice · l.314 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `AT_LEAST_ONE` | «Marca al menos una opción.» | l.181 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| lookup | `querySelectorAll(input[type="checkbox"])` | boxes · l.194 |
| listener | `group.addEventListener('change')` | useAtLeastOneTicked · l.203 |
| listener | `form.addEventListener('reset')` | useAtLeastOneTicked · l.204 |

**Values shown from data** (5)

- `{help}` — Field · l.127, when `help`
- `{children}` — Field · l.157, when `group`
- `{children}` — Field · l.170
- `{help}` — Choice · l.330, when `help`
- `{help}` — l.389, when `help`

**Other texts on screen** (4)

- «{label} {mark}» (label) — Field · l.152, when `group`
- «{label} {mark}» (label) — Field · l.166
- «{label}» (label) — Choice · l.302
- «{label}» (label) — l.358

### components/ui/kit/Loading.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| role | `role=status` | l.94 |

**Values shown from data** (1)

- `{label}` — l.105

### components/ui/kit/Notice.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Values shown from data** (1)

- `{title}` — l.68, when `title`

### components/ui/kit/PageHeader.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{title}» | h1 |  | l.93 |

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{secondaryAction.icon} {secondaryAction.label}» | `{secondaryAction.onClick}` | `hasActions && secondaryAction` |  | `testid={secondaryAction['data-testid']}` | l.110 |
| «{primaryAction.icon} {primaryAction.label}» | `{primaryAction.onClick}` | `hasActions && primaryAction` |  | `testid={primaryAction['data-testid']}` | l.116 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `SearchInput` |  | `hasActions && onSearchChange` |  | l.100 |

**Other texts written in the code (safety net: not tied to an element by the script)** (2)

| Text | Where |
|---|---|
| «Buscar...» | PageHeader · l.59 |
| «Buscar» | PageHeader · l.60 |

**Values shown from data** (4)

- `{eyebrow}` — l.78, when `eyebrow`
- `{icon}` — l.88, when `icon`
- `{description}` — l.94, when `description`
- `{children}` — l.124, when `children`

### components/ui/kit/Table.tsx

Used by: `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{children}» | `{onSort}` | `sortable` |  |  | l.148 |

**Table columns** (1)

| Text | Shown when | Where |
|---|---|---|
| «{children} / {children}» |  | l.139 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Icon` | aria-hidden: true | `sortable` |  | l.158 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (5)

| Kind | What | Where |
|---|---|---|
| role | `role=table` | l.47 |
| role | `role=rowgroup` | l.72 |
| role | `role=rowgroup` | l.81 |
| role | `role=row` | l.98 |
| role | `role=cell` | l.189 |

**Values shown from data** (2)

- `{children}` — l.47
- `{label}` — l.213, when `named`

### components/ui/kit/Tabs.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Links** (1)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «{item.label}» | `{item.href}` | `each items` | `testid={item['data-testid']}` | TabLinks · l.206 |

### lib/api-auth.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Messages set on the page** (2)

| Text | Set by | When | Where |
|---|---|---|---|
| «Server configuration error» | `throw (shown by whoever catches it)` | `!supabaseUrl \|\| !serviceRoleKey` | createServiceRoleClient · l.113 |
| «Failed to initialize admin connection» | `throw (shown by whoever catches it)` |  | createServiceRoleClient · l.125 |

**Reads and writes the database directly:** `table:profiles` (select)

### lib/auth/forced-password-change.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `verdictFromProfile()` | «required / allowed» | verdictFromProfile · l.254 |

### lib/correos-host/page-guard.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login?next=[*]` | `server redirect` | `!viewer` | correosAdminPage · l.17 |
| `{forcedChangeRedirectPath(verdict)}` | `server redirect` | `verdict !== 'allowed'` | correosAdminPage · l.22 |
| `/dashboard` | `server redirect` | `!(await isGlobalAdmin(service, viewer.id))` | correosAdminPage · l.25 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `if (!(await isGlobalAdmin(service, viewer.id))) { return { redirect: { destination: '/dashboard', permanent: false } }; }` | correosAdminPage · l.24 |

### lib/correos/labels.ts

Used by: `/admin/correos/contactos/[id]`, `/admin/correos/importar`

**Texts kept in lists and helpers in the code (labels, options, status names)** (5)

| Name | Texts | Where |
|---|---|---|
| `STATE_LABELS` | «Suscrito», «Pendiente», «Se dio de baja» | l.3 |
| `JOINED_VIA_LABELS` | «Agregada a mano», «Importada desde un archivo», «Usuario de la plataforma», «Interesada en pasantías», «Formulario de inscripción», «Formulario antiguo», «Otro origen» | l.9 |
| `UNSUBSCRIBED_BY_LABELS` | «por decisión propia», «por un administrador» | l.19 |
| `BLOCK_REASON_LABELS` | «Su correo rebotó de forma permanente», «Marcó un correo nuestro como spam», «Bloqueada a mano», «Los envíos a su dirección fallaron», «Bloqueada», «Se borraron sus datos» | l.24 |
| `formatFileSize()` | «0 bytes» | formatFileSize · l.68 |

### lib/correos/reason.ts

Used by: `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `LEGAL_BASIS_LABELS` | «Dio su consentimiento en un formulario», «Tiene una relación de trabajo con nosotros», «Lo verificamos a mano con la persona» | l.11 |
| `REASON_MESSAGES` | «Elige de dónde viene el permiso para escribirles. No hay una opción marcada de antemano.», «Ese motivo no corresponde a esta forma de agregar personas.», «Escribe una nota sobre el permiso: cómo y cuándo lo dieron.», «La nota puede tener hasta {MAX_NOTE_LENGTH} caracteres.», «Indica la versión del aviso de privacidad que aceptaron en el formulario.», «La versión del aviso puede tener hasta {MAX_NOTICE_VERSION_LENGTH} caracteres.» | l.29 |

### src/components/TipTapEditor.tsx

Used by: `/admin/news`

**Buttons** (3)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{item.label}» · tooltip «{item.title}» · aria «{item.ariaLabel}» | `{item.action}` |  | `{!isEnabled}` |  | renderButton · l.91 |
| «Reducir / Expandir» · tooltip «{isFullscreen ? 'Minimizar (Esc)' : 'Maximizar'}» · aria «{isFullscreen ? 'Minimizar editor' : 'Maximizar editor'}» | `{onToggleFullscreen}` | `expandable && onToggleFullscreen` |  |  | MenuBar · l.122 |
| «Cerrar» · tooltip «Cerrar (Esc)» · aria «Cerrar pantalla completa» | `{() => setIsFullscreen(false)}` |  |  |  | TipTapEditor · l.383 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| «Editor en pantalla completa» | written in this file |  |  | TipTapEditor · l.375 |

**Draws nothing when** (5)

| Condition | Where |
|---|---|
| `!editor` | MenuBar · l.73 |
| `!editor \|\| editor.isFocused` | TipTapEditor · l.185 |
| `current === next` | TipTapEditor · l.188 |
| `!isFullscreen` | TipTapEditor · l.193 |
| `!editor` | TipTapEditor · l.348 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Icon` | aria-hidden: true |  |  | renderButton · l.101 |
| `Minimize2Icon` | aria-hidden: true | `expandable && onToggleFullscreen && isFullscreen` |  | MenuBar · l.130 |
| `Maximize2Icon` | aria-hidden: true | `expandable && onToggleFullscreen && !(isFullscreen)` |  | MenuBar · l.132 |
| `XIcon` | aria-hidden: true |  |  | TipTapEditor · l.390 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `toolbarGroups` | «Negrita», «Negrita (Ctrl+B)», «Cursiva», «Cursiva (Ctrl+I)», «Subrayado», «Subrayar», «Subrayado (Ctrl+U)», «Encabezado nivel 2», «Título 2», «Encabezado 2 (Ctrl+Alt+2)», «Encabezado nivel 3», «Título 3», «Encabezado 3 (Ctrl+Alt+3)», «Lista con viñetas», «Viñetas», «Lista con viñetas (Ctrl+Shift+8)», «Lista numerada», «Números», «Lista numerada (Ctrl+Shift+7)», «Deshacer», «Deshacer (Ctrl+Z)», «Rehacer», «Rehacer (Ctrl+Shift+Z)» | TipTapEditor · l.206 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (11)

| Kind | What | Where |
|---|---|---|
| role | `role=toolbar` | MenuBar · l.108 |
| listener | `window.addEventListener('keydown')` | TipTapEditor · l.197 |
| focus | `editor.chain().focus()` | TipTapEditor · l.213 |
| focus | `editor.chain().focus()` | TipTapEditor · l.226 |
| focus | `editor.chain().focus()` | TipTapEditor · l.239 |
| focus | `editor.chain().focus()` | TipTapEditor · l.257 |
| focus | `editor.chain().focus()` | TipTapEditor · l.271 |
| focus | `editor.chain().focus()` | TipTapEditor · l.290 |
| focus | `editor.chain().focus()` | TipTapEditor · l.303 |
| focus | `editor.chain().focus()` | TipTapEditor · l.321 |
| focus | `editor.chain().focus()` | TipTapEditor · l.334 |

**Values shown from data** (1)

- `{group.buttons.map(renderButton)}` — MenuBar · l.114, when `each toolbarGroups`

**Other texts on screen** (2)

- «Formato de texto» (aria-label) — MenuBar · l.108
- «Editor» — TipTapEditor · l.382

### types/roles.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`, `/admin/events`, `/admin/news`

**Texts kept in lists and helpers in the code (labels, options, status names)** (3)

| Name | Texts | Where |
|---|---|---|
| `ROLE_NAMES` | «Administrador Global», «Consultor FNE», «Equipo Directivo», «Líder de Generación», «Líder de Comunidad», «Supervisor de Red», «Community Manager», «Docente», «Encargado de Licitacion» | l.305 |
| `ROLE_DESCRIPTIONS` | «Staff de FNE con control total de la plataforma. Pueden pertenecer a comunidades para colaboración.», «Consultores FNE asignados a colegios específicos. Pueden pertenecer a comunidades para colaboración.», «Administradores a nivel de colegio. Pueden pertenecer a comunidades para colaboración.», «Líderes de generaciones Tractor/Innova. Pueden pertenecer a comunidades para colaboración.», «Líderes de Comunidades de Crecimiento (2-16 miembros). Crean automáticamente su propia comunidad.», «Supervisores con acceso limitado a reportes de una red específica de colegios. Pueden inscribirse en cursos como estudiantes.», «Gestores de comunidad con acceso a panel, perfil, aprendizaje, cursos y rendición de gastos.», «Docentes participantes en cursos. Pueden pertenecer a comunidades para colaboración.», «Encargados de procesos de licitacion en establecimientos educacionales. Gestionan el proceso de contratacion de ATEs bajo Ley SEP.» | l.318 |
| `ROLE_ORGANIZATIONAL_REQUIREMENTS` | «Global role - no organizational scope required», «Must be assigned to a specific school», «Must be assigned to a specific school and generation», «Must be assigned to a school (community auto-created)», «Network-level role - no specific school required», «Content management role - no organizational scope required», «Must be assigned to a specific school for procurement management» | l.342 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «Unknown role type: {roleType}» | validateRoleAssignment · l.413 |
| «Role "{ROLE_NAMES[roleType]}" requires a school assignment» | validateRoleAssignment · l.421 |
| «Role "{ROLE_NAMES[roleType]}" requires a generation assignment» | validateRoleAssignment · l.429 |
| «Role "{ROLE_NAMES[roleType]}" requires a community assignment» | validateRoleAssignment · l.437 |

### utils/authHelpers.ts

Used by: `/admin/news`

**Access checks in the code** (3)

| Line of code | Where |
|---|---|
| `{ effectiveRole, isAdmin } = await getEffectiveRoleAndStatus(supabase, contextUser.id)` | getEnhancedUserInfo · l.32 |
| `{ effectiveRole, isAdmin } = await getEffectiveRoleAndStatus(supabase, session.user.id)` | getEnhancedUserInfo · l.52 |
| `{ effectiveRole, isAdmin } = await getEffectiveRoleAndStatus(supabase, sessionData.user.id)` | getEnhancedUserInfo · l.76 |

### utils/dateUtils.ts

Used by: `/admin/events`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `months` | «ENE», «FEB», «MAR», «ABR», «MAY», «JUN», «JUL», «AGO», «SEP», «OCT», «NOV», «DIC» | formatEventDate · l.35 |

### utils/roleUtils.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`, `/admin/events`, `/admin/news`

**Access checks in the code** (7)

| Line of code | Where |
|---|---|
| `return await isGlobalAdmin(supabase, userId);` | hasAdminPrivileges · l.161 |
| `userRoles = await getUserRoles(supabase, userId)` | getEffectiveRoleAndStatus · l.1151 |
| `highestRole = getHighestRole(userRoles)` | getEffectiveRoleAndStatus · l.1152 |
| `isAdmin = await hasAdminPrivileges(supabase, userId)` | getEffectiveRoleAndStatus · l.1158 |
| `isAdmin = await hasAdminPrivileges(supabase, userId)` | getEffectiveRoleAndStatus · l.1158 |
| `userRoles = await getUserRoles(supabase, userId)` | getUserPrimaryRole · l.1186 |
| `highestRole = getHighestRole(userRoles)` | getUserPrimaryRole · l.1187 |

**Reads and writes the database directly:** `table:generations` (select), `table:growth_communities` (select), `table:schools` (select), `table:user_roles` (select), `table:user_roles_cache` (select)

### utils/storage.js

Used by: `/admin/news`

**Reads and writes the database directly:** `bucket:{bucketName}` (getPublicUrl, list, upload)

## API files of this area

| Address | File | Methods | Screens that call it | Also named in |
|---|---|---|---|---|
| `/api/admin/correos/ajustes` | `pages/api/admin/correos/ajustes.ts` |  | `/admin/correos/limite-diario` | `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/routes-access.test.ts`, `pages/admin/correos/limite-diario.tsx`, `tests/e2e/correos-campanas.spec.ts` |
| `/api/admin/correos/campanas/[id]/cancelar` | `pages/api/admin/correos/campanas/[id]/cancelar.ts` |  | **no screen** | `__tests__/correos/campaign-routes.test.ts` |
| `/api/admin/correos/campanas/[id]/detener` | `pages/api/admin/correos/campanas/[id]/detener.ts` |  | **no screen** | `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx` |
| `/api/admin/correos/campanas/[id]/enviar` | `pages/api/admin/correos/campanas/[id]/enviar.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/routes-access.test.ts` |
| `/api/admin/correos/campanas/[id]/ganador` | `pages/api/admin/correos/campanas/[id]/ganador.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/routes-access.test.ts` |
| `/api/admin/correos/campanas/[id]/imagen` | `pages/api/admin/correos/campanas/[id]/imagen.ts` |  | **no screen** | `__tests__/correos/campaign-routes.test.ts` |
| `/api/admin/correos/campanas/[id]` | `pages/api/admin/correos/campanas/[id]/index.ts` |  | `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas/nueva` | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/routes-access.test.ts`, `components/correos/CampaignFrame.tsx` |
| `/api/admin/correos/campanas/[id]/informe` | `pages/api/admin/correos/campanas/[id]/informe.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/routes-access.test.ts`, `tests/e2e/correos-campanas.spec.ts` |
| `/api/admin/correos/campanas/[id]/programar` | `pages/api/admin/correos/campanas/[id]/programar.ts` |  | **no screen** | `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx` |
| `/api/admin/correos/campanas/[id]/prueba` | `pages/api/admin/correos/campanas/[id]/prueba.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/routes-access.test.ts` |
| `/api/admin/correos/campanas/[id]/vista-previa` | `pages/api/admin/correos/campanas/[id]/vista-previa.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/routes-access.test.ts` |
| `/api/admin/correos/campanas/destinatarios` | `pages/api/admin/correos/campanas/destinatarios.ts` |  | `/admin/correos/campanas/[id]/envio` | `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `pages/admin/correos/campanas/[id]/envio.tsx` |
| `/api/admin/correos/campanas` | `pages/api/admin/correos/campanas/index.ts` |  | `/admin/correos/campanas`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva` | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/campaign-unsubscribe.test.ts`, `components/correos/CampaignEditor.tsx` +2 |
| `/api/admin/correos/contactos/[id]` | `pages/api/admin/correos/contactos/[id].ts` |  | `/admin/correos/contactos/[id]` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/contactos/[id].tsx` |
| `/api/admin/correos/contactos/borrar` | `pages/api/admin/correos/contactos/borrar.ts` |  | `/admin/correos/contactos/[id]` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/contactos/[id].tsx`, `tests/e2e/correos-listas-contactos.spec.ts` |
| `/api/admin/correos/contactos` | `pages/api/admin/correos/contactos/index.ts` |  | `/admin/correos/contactos` | `pages/admin/correos/contactos/index.tsx`, `tests/e2e/correos-campanas.spec.ts`, `tests/e2e/correos-listas-contactos.spec.ts` |
| `/api/admin/correos/importar` | `pages/api/admin/correos/importar.ts` |  | `/admin/correos/importar` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/importar.tsx`, `tests/e2e/correos-importar.spec.ts` |
| `/api/admin/correos/listas/[id]` | `pages/api/admin/correos/listas/[id].ts` |  | **no screen** | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts` |
| `/api/admin/correos/listas` | `pages/api/admin/correos/listas/index.ts` |  | `/admin/correos/campanas/[id]/envio`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios` | `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/parked-x.test.tsx`, `components/correos/ListPicker.tsx`, `pages/admin/correos/listas.tsx`, `tests/e2e/correos-campanas.spec.ts` +2 |
| `/api/admin/correos/pasantias` | `pages/api/admin/correos/pasantias.ts` |  | `/admin/correos/pasantias` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/pasantias.tsx`, `tests/e2e/correos-importar.spec.ts` |
| `/api/admin/correos/usuarios` | `pages/api/admin/correos/usuarios.ts` |  | `/admin/correos/usuarios` | `__tests__/correos/parked-x.test.tsx`, `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/usuarios.tsx`, `tests/e2e/correos-importar.spec.ts` |
| `/api/admin/correos/vista-previa` | `pages/api/admin/correos/vista-previa.ts` | GET, POST | `/admin/correos/vista-previa` | `__tests__/correos/vista-previa-api.test.ts`, `pages/admin/correos/vista-previa.tsx` |
| `/api/admin/news` | `pages/api/admin/news.ts` | DELETE, GET, POST, PUT | `/admin/news` | `pages/admin/news.tsx` |
| `/api/news/[slug]` | `pages/api/news/[slug].ts` | GET | **no screen** |  |
| `/api/news` | `pages/api/news/index.ts` | GET | `/`, `/dashboard`, `/noticias`, `/noticias/[slug]` | `__tests__/helpers/panelFakes.tsx`, `__tests__/pages/dashboard.clasico.test.tsx`, `__tests__/pages/dashboard.nuevo.test.tsx`, `__tests__/pages/dashboard.samePanel.test.tsx`, `components/site/news.ts` +3 |
| `/api/public/events` | `pages/api/public/events.ts` | GET | `/noticias` | `pages/noticias.tsx` |

