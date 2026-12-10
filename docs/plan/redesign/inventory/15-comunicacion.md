# Comunicación (news and events)

Area `15-comunicacion`. Written by `scripts/redesign/inventory.mjs`; do not edit by hand (hand-written input goes in `annotations.json` and `areas.json`).
Read from commit `51afe412f` (2026-12-09).

17 screen files, 27 API files, 62 pieces.

## Screens

| Address | File | Lines | Menu | Marks |
|---|---|---|---|---|
| `/admin/correos/campanas/[id]/envio` | `pages/admin/correos/campanas/[id]/envio.tsx` | 536 | — |  |
| `/admin/correos/campanas/[id]` | `pages/admin/correos/campanas/[id]/index.tsx` | 43 | — |  |
| `/admin/correos/campanas/[id]/informe` | `pages/admin/correos/campanas/[id]/informe.tsx` | 194 | — |  |
| `/admin/correos/campanas/[id]/progreso` | `pages/admin/correos/campanas/[id]/progreso.tsx` | 281 | — |  |
| `/admin/correos/campanas/[id]/vista-previa` | `pages/admin/correos/campanas/[id]/vista-previa.tsx` | 201 | — |  |
| `/admin/correos/campanas` | `pages/admin/correos/campanas/index.tsx` | 213 | Comunicación › Correos |  |
| `/admin/correos/campanas/nueva` | `pages/admin/correos/campanas/nueva.tsx` | 70 | — |  |
| `/admin/correos/contactos/[id]` | `pages/admin/correos/contactos/[id].tsx` | 105 | — |  |
| `/admin/correos/contactos` | `pages/admin/correos/contactos/index.tsx` | 352 | — |  |
| `/admin/correos/importar` | `pages/admin/correos/importar.tsx` | 152 | — |  |
| `/admin/correos/limite-diario` | `pages/admin/correos/limite-diario.tsx` | 115 | — |  |
| `/admin/correos/listas` | `pages/admin/correos/listas.tsx` | 249 | — |  |
| `/admin/correos/pasantias` | `pages/admin/correos/pasantias.tsx` | 92 | — |  |
| `/admin/correos/usuarios` | `pages/admin/correos/usuarios.tsx` | 77 | — |  |
| `/admin/correos/vista-previa` | `pages/admin/correos/vista-previa.tsx` | 176 | — |  |
| `/admin/events` | `pages/admin/events.tsx` | 580 | Comunicación › Eventos |  |
| `/admin/news` | `pages/admin/news.tsx` | 655 | Comunicación › Noticias |  |

## /admin/correos/campanas/[id]/envio

File `pages/admin/correos/campanas/[id]/envio.tsx` · 536 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/campaign-screens.ts:82`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`; unit tests of the page: `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/envio-gmail-r8.test.tsx`.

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

**Buttons** (5)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Continuar» | `{toConfirm}` | `step === 'lists'` | `{listIds.length === 0 \|\| busy}` | `testid=correos-envio-continuar` | SendStep · l.413 |
| «Enviar sin prueba A/B» | `{sendWithoutAb}` | `!(step === 'lists') && tooSmall` | `{busy}` | `testid=correos-envio-sin-ab` | SendStep · l.457 |
| «Cambiar las listas» | `{backToLists}` | `!(step === 'lists') && tooSmall` | `{busy}` | `testid=correos-envio-volver` | SendStep · l.460 |
| «Enviar ahora / Programar» | `{mode === 'now' ? sendNow : schedule}` | `!(step === 'lists') && !(tooSmall)` | `{blocked !== null \|\| busy}` | `testid=correos-envio-enviar` | SendStep · l.497 |
| «Cambiar las listas» | `{backToLists}` | `!(step === 'lists') && !(tooSmall)` | `{busy}` | `testid=correos-envio-volver` | SendStep · l.507 |

**Links** (1)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ver su progreso» | `/admin/correos/campanas/[*]/progreso` | `campaign.state !== 'draft'` |  | SendStep · l.145 |

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | date | `min={chileToday()}` |  | `!(step === 'lists') && !(tooSmall) && mode === 'later'` | `testid=correos-envio-fecha` | SendStep · l.488 |
|  | time |  |  | `!(step === 'lists') && !(tooSmall) && mode === 'later'` | `testid=correos-envio-hora` | SendStep · l.491 |

**Browser confirm()** (3)

| Question | When | Where |
|---|---|---|
| «¿Enviar ahora a {countPeople(people)}? / El envío empieza de inmediato, por partes y dentro del límite diario. Una vez que empieza, el contenido ya no se puede cambiar. / Enviar ahora» |  | sendNow · l.266 |
| «¿Enviar sin prueba A/B? / Se quita la prueba A/B de esta campaña: todas las personas recibirán la versión A. Todavía no se envía nada; después confirmas el envío como siempre. / Quitar la prueba A/B / Volver» |  | sendWithoutAb · l.306 |
| «¿Programar el envío para el {when} (hora de Chile)? / Hoy serían {countPeople(people)}. Quién lo recibe se fija a esa hora. Puedes cancelar la programación hasta que empiece. / Programar» |  | schedule · l.361 |

**Moves to another page from code** (2)

| Goes to | How | When | Where |
|---|---|---|---|
| `/admin/correos/campanas/[*]/progreso` | `router.push` | `answer.status === 200 && answer.body?.ok` | sendNow · l.288 |
| `/admin/correos/campanas/[*]/progreso` | `router.push` | `answer.status === 200 && answer.body?.ok` | schedule · l.383 |

**Draws nothing when** (3)

| Condition | Where |
|---|---|
| `step !== 'confirm' \|\| stored === null` | SendStep · l.109 |
| `!alive` | SendStep · l.114 |
| `step !== 'confirm'` | SendStep · l.130 |

**Pieces placed here, with the texts and settings handed to them** (16)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: neutral · title: Esta campaña ya no es un borrador. | `campaign.state !== 'draft'` | `testid=correos-envio-no-borrador` | SendStep · l.144 |
| `ResultNotice` |  | `outcome` |  | SendStep · l.403 |
| `Card` |  | `step === 'lists'` |  | SendStep · l.409 |
| `CardBody` |  | `step === 'lists'` |  | SendStep · l.410 |
| `ListPicker` | idPrefix: correos-envio · help: Elige una o más. Cada persona recibe el correo una sola vez, aunque esté en varias. | `step === 'lists'` |  | SendStep · l.411 |
| `Card` |  | `!(step === 'lists')` |  | SendStep · l.432 |
| `CardBody` |  | `!(step === 'lists')` |  | SendStep · l.433 |
| `Notice` | tone: warning | `!(step === 'lists') && (clippedA \|\| clippedB)` | `testid=correos-envio-gmail-cortado` | SendStep · l.442 |
| `Notice` | tone: warning | `!(step === 'lists') && tooSmall` |  | SendStep · l.452 |
| `Notice` | tone: warning | `!(step === 'lists') && !(tooSmall) && groups && abtestSizeHint(groups.perVersion)` | `testid=correos-envio-ab-orientacion` | SendStep · l.473 |
| `Field` | label: Cuándo | `!(step === 'lists') && !(tooSmall)` |  | SendStep · l.480 |
| `Radio` | label: Enviar ahora | `!(step === 'lists') && !(tooSmall)` | `testid=correos-envio-modo-ahora` | SendStep · l.481 |
| `Radio` | label: Programar | `!(step === 'lists') && !(tooSmall)` | `testid=correos-envio-modo-programar` | SendStep · l.482 |
| `Field` | label: Fecha · help: En hora de Chile. | `!(step === 'lists') && !(tooSmall) && mode === 'later'` |  | SendStep · l.487 |
| `Field` | label: Hora · help: En hora de Chile (24 horas). | `!(step === 'lists') && !(tooSmall) && mode === 'later'` |  | SendStep · l.490 |
| `CampaignFrame` | current: envio · title: Listas y envío |  |  | CorreosCampanaEnvio · l.531 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `AUDIENCE_CHANGED` | «La cantidad de personas cambió. Revisa el número y confirma de nuevo.» | l.64 |
| `clippedWhich` | «Pasa con las versiones A y B. / Pasa con la versión A. / Pasa con la versión B.» | SendStep · l.158 |

**Other texts written in the code (safety net: not tied to an element by the script)** (6)

| Text | Where |
|---|---|
| «No se pudo leer la campaña guardada.» | SendStep · l.206 |
| «Vuelve a intentarlo con «Continuar».» | SendStep · l.206 |
| «No se envió.» | SendStep · l.273 |
| «No se quitó la prueba A/B.» | SendStep · l.324 |
| «Vuelve a intentarlo.» | SendStep · l.334 |
| «No se programó.» | SendStep · l.368 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (8)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-envio-por-que id=correos-envio-por-que` | SendStep · l.424 |
| mark | `testid=correos-envio-numero` | SendStep · l.434 |
| mark | `testid=correos-envio-gmail-cortado-version` | SendStep · l.443 |
| mark | `testid=correos-envio-ab-pequena` | SendStep · l.451 |
| mark | `testid=correos-envio-ab` | SendStep · l.468 |
| mark | `testid=correos-envio-ab-grupos` | SendStep · l.469 |
| mark | `testid=correos-envio-bloqueado id=correos-envio-bloqueado` | SendStep · l.511 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (6)

- `{outcome.text}` — SendStep · l.403, when `outcome`
- `{noListReason}` — SendStep · l.424, when `step === 'lists' && noListReason`
- `{clippedWhich}` — SendStep · l.443, when `!(step === 'lists') && (clippedA \|\| clippedB)`
- `{abtestGroupsSentence(groups.perVers…}` — SendStep · l.469, when `!(step === 'lists') && !(tooSmall) && groups`
- `{abtestSizeHint(groups.perVersion)}` — SendStep · l.473, when `!(step === 'lists') && !(tooSmall) && groups && abtestSizeHint(groups.perVersion)`
- `{blocked}` — SendStep · l.511, when `!(step === 'lists') && !(tooSmall) && blocked`

**Other texts on screen** (4)

- «Solo un borrador se envía o se programa.» — SendStep · l.145, when `campaign.state !== 'draft'`
- «Contando a las personas… / {peopleSentence(people)}.» — SendStep · l.434, when `!(step === 'lists')`
- «Es el número de ahora: personas suscritas y confirmadas en las listas elegidas, cada una una sola vez, sin las bloqueadas.» — SendStep · l.438, when `!(step === 'lists')`
- «Una prueba A/B necesita al menos una persona para cada versión. Puedes enviar esta campaña sin prueba A/B: todas las personas recibirán la versión A. No se ha enviado nada.» — SendStep · l.453, when `!(step === 'lists') && tooSmall`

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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/limits.ts`
- `lib/correos/validate.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:40` |
| `/api/admin/correos/campanas/destinatarios` | POST | `pages/admin/correos/campanas/[id]/envio.tsx:113` |
| `/api/admin/correos/listas` | ? | `components/correos/ListPicker.tsx:34` |

## /admin/correos/campanas/[id]

File `pages/admin/correos/campanas/[id]/index.tsx` · 43 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CampaignEditor.tsx:345`, `components/correos/campaign-screens.ts:57`, `components/correos/campaign-screens.ts:82`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`; unit tests of the page: `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/design-picker-r8.test.tsx`.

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
| `CampaignFrame` | current: contenido · title: Contenido de la campaña |  |  | CorreosCampanaContenido · l.38 |
| `CampaignEditor` |  |  |  | CorreosCampanaContenido · l.39 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| address value | `[id] (part of the address)` | l.1 |

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/BlockDrag.tsx`
- `components/correos/BlockSettings.tsx`
- `components/correos/CampaignEditor.tsx`
- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/EmailPicture.tsx`
- `components/correos/LiveEmail.tsx`
- `components/correos/RichTextEditor.tsx`
- `components/correos/TestAddress.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/correos/editing-lock.ts`
- `components/correos/rich-convert.ts`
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
- `lib/correos-host/brand.ts`
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/blocks.ts`
- `lib/correos/limits.ts`
- `lib/correos/template.tsx`
- `lib/correos/validate.ts`
- `lib/legal/privacy-notice.ts`
- `lib/utils/app-url.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas` | POST | `components/correos/CampaignEditor.tsx:329` |
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:40` |
| `/api/admin/correos/campanas/vista-previa-viva` | ? | `components/correos/LiveEmail.tsx:27` |

## /admin/correos/campanas/[id]/informe

File `pages/admin/correos/campanas/[id]/informe.tsx` · 194 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: nothing in the code (reached by typing the address, or from outside)
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`.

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

**Titles** (5)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Prueba A/B» | h2 |  | AbtestPart · l.81 |
| «Versión {version} (grupo de prueba, {countPeople(abtest.slices[VERSION_S…} ) Ganadora» | h3 | `each (['A', 'B'] as AbtestVersion[])` | AbtestPart · l.97 |
| «Resto de las personas, versión {abtest.winner} / Resto de las personas (esperan la versión ganadora) ( {countPeople(abtest.slices.rest.peop…} )» | h3 |  | AbtestPart · l.107 |
| «Toda la campaña» | h2 | `report.abtest` | Report · l.163 |
| «Por qué se omitió a algunas personas» | h2 |  | Report · l.170 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!alive` | Report · l.125 |

**Pieces placed here, with the texts and settings handed to them** (21)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Table` |  |  |  | Rows · l.44 |
| `TableHead` |  |  |  | Rows · l.45 |
| `TableRow` |  |  |  | Rows · l.46 |
| `TableHeaderCell` |  |  |  | Rows · l.47 |
| `TableHeaderCell` |  |  |  | Rows · l.48 |
| `TableHeaderCell` |  |  |  | Rows · l.49 |
| `TableBody` |  |  |  | Rows · l.52 |
| `TableRow` |  | `each rows` | `testid={testPrefix}-{row.key}` | Rows · l.54 |
| `TableCell` | label: Qué | `each rows` |  | Rows · l.55 |
| `TableCell` | label: Cantidad | `each rows` |  | Rows · l.59 |
| `TableCell` | label: Porcentaje | `each rows` |  | Rows · l.62 |
| `Notice` | tone: warning | `hint` | `testid=correos-informe-ab-orientacion` | AbtestPart · l.90 |
| `Badge` | tone: success | `each (['A', 'B'] as AbtestVersion[]) && abtest.winner === version` |  | AbtestPart · l.100 |
| `Rows` | label: Versión {version}, grupo de prueba | `each (['A', 'B'] as AbtestVersion[])` |  | AbtestPart · l.102 |
| `Rows` | label: Resto de las personas · testPrefix: correos-informe-resto |  |  | AbtestPart · l.111 |
| `Notice` | tone: error · title: No se pudo leer el informe. | `error` |  | Report · l.138 |
| `LoadingBlock` | label: Cargando el informe | `!report` |  | Report · l.143 |
| `Notice` | tone: neutral · title: La campaña todavía se está enviando. | `report.state === 'sending'` |  | Report · l.156 |
| `Rows` | label: Informe de la campaña · testPrefix: correos-informe |  |  | Report · l.168 |
| `Rows` | label: Personas omitidas, por motivo · testPrefix: correos-informe-omitido |  |  | Report · l.174 |
| `CampaignFrame` | current: informe · title: Informe de la campaña |  |  | CorreosCampanaInforme · l.189 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (9)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-informe-cantidad` | Rows · l.60 |
| mark | `testid=correos-informe-porcentaje` | Rows · l.63 |
| mark | `testid=correos-informe-ab` | AbtestPart · l.80 |
| mark | `testid=correos-informe-ab-resultado` | AbtestPart · l.85 |
| mark | `testid=correos-informe-version-{version.toLowerCase()}` | AbtestPart · l.96 |
| mark | `testid=correos-informe-resto` | AbtestPart · l.106 |
| mark | `testid=correos-informe-resumen` | Report · l.147 |
| mark | `testid=correos-informe-personas` | Report · l.153 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (8)

- `{row.label}` — Rows · l.56, when `each rows`
- `{row.note}` — Rows · l.57, when `each rows && row.note`
- `{formatWhole(row.count)}` — Rows · l.60, when `each rows`
- `{row.percent}` — Rows · l.63, when `each rows`
- `{verdict}` — AbtestPart · l.85, when `verdict`
- `{hint}` — AbtestPart · l.90, when `hint`
- `{error}` — Report · l.138, when `error`
- `{countPeople(report.counts.people)}` — Report · l.153

**Other texts on screen** (10)

- «Qué» — Rows · l.47
- «Cantidad» — Rows · l.48
- «Porcentaje» — Rows · l.49
- «· empezó el {formatChileDateTime(report.…}» — Report · l.149
- «· terminó el {formatChileDateTime(report.…}» — Report · l.150
- «· se detuvo el {formatChileDateTime(report.…}» — Report · l.151
- «en total.» — Report · l.153
- «Los números cambian mientras sale. Vuelve a cargar la página para verlos al día.» — Report · l.157, when `report.state === 'sending'`
- «Porcentajes sobre el total de omitidos.» — Report · l.173
- «Enviados, omitidos, resultado desconocido, no enviados y fallidos se cuentan sobre el total de personas; entregados, aperturas, clics, rebotes, spam y bajas, sobre los enviados.» — Report · l.177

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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:40` |

## /admin/correos/campanas/[id]/progreso

File `pages/admin/correos/campanas/[id]/progreso.tsx` · 281 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `pages/admin/correos/campanas/[id]/envio.tsx:145`, `pages/admin/correos/campanas/[id]/envio.tsx:288`, `pages/admin/correos/campanas/[id]/envio.tsx:383`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`.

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
| «Prueba A/B» | h2 | `!(!report) && !(state === 'scheduled') && report.abtest` | Progress · l.215 |

**Buttons** (3)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Cancelar programación» | `{cancel}` | `!(!report) && state === 'scheduled'` |  | `testid=correos-progreso-cancelar` | Progress · l.173 |
| «Elegir la versión {version}» | `{() => pick(version)}` | `!(state === 'scheduled') && report.abtest && canPickWinner(report) && each (['A', 'B'] as AbtestVersion[])` |  | `testid=correos-progreso-elegir-{version.toLowerCase()}` | Progress · l.238 |
| «Detener el resto» | `{stop}` | `!(!report) && !(state === 'scheduled') && state === 'sending'` |  | `testid=correos-progreso-detener` | Progress · l.257 |

**Browser confirm()** (3)

| Question | When | Where |
|---|---|---|
| «¿Detener el resto de esta campaña? / Es definitivo y no se puede deshacer: {countPeople(waiting)} que todavía esperan no recibirán este correo, y la campaña no se puede volver a enviar. Lo que ya salió no se recupera. / Detener el resto / danger» |  | stop · l.91 |
| «¿Elegir la versión {version}? / La versión {version} se enviará al resto de las personas. Esta decisión no se puede cambiar. / Elegir la versión {version} / Volver» |  | pick · l.111 |
| «¿Cancelar la programación? / Es definitivo: esta campaña no se enviará nunca. Si quieres enviarla más adelante, tendrás que escribir una campaña nueva. / Cancelar programación / Volver / danger» |  | cancel · l.134 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!shouldRefresh(state, hidden)` | Progress · l.81 |

**Pieces placed here, with the texts and settings handed to them** (10)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ResultNotice` |  | `outcome` |  | Progress · l.154 |
| `Notice` | tone: error · title: No se pudo leer el progreso. | `error` |  | Progress · l.159 |
| `LoadingBlock` | label: Cargando el progreso | `!report && !(error)` |  | Progress · l.164 |
| `Card` |  | `!(!report) && state === 'scheduled'` |  | Progress · l.166 |
| `CardBody` |  | `!(!report) && state === 'scheduled'` |  | Progress · l.167 |
| `Card` |  | `!(!report) && !(state === 'scheduled')` |  | Progress · l.181 |
| `CardBody` |  | `!(!report) && !(state === 'scheduled')` |  | Progress · l.182 |
| `Card` |  | `!(!report) && !(state === 'scheduled') && report.abtest` | `testid=correos-progreso-ab` | Progress · l.213 |
| `CardBody` |  | `!(!report) && !(state === 'scheduled') && report.abtest` |  | Progress · l.214 |
| `CampaignFrame` | current: progreso · title: Progreso de la campaña |  |  | CorreosCampanaProgreso · l.276 |

**Other texts written in the code (safety net: not tied to an element by the script)** (7)

| Text | Where |
|---|---|
| «Envío detenido.» | Progress · l.103 |
| «Elegiste la versión {version}.» | Progress · l.125 |
| «El resto de las personas la recibe en los próximos minutos, dentro del límite diario.» | Progress · l.125 |
| «No se eligió la versión.» | Progress · l.127 |
| «Programación cancelada.» | Progress · l.145 |
| «Esta campaña no se enviará.» | Progress · l.145 |
| «No se canceló.» | Progress · l.146 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (12)

| Kind | What | Where |
|---|---|---|
| listener | `document.addEventListener('visibilitychange')` | Progress · l.75 |
| timer | `setInterval(…, PROGRESS_REFRESH_MS)` | Progress · l.82 |
| mark | `testid=correos-progreso-programada` | Progress · l.168 |
| mark | `testid=correos-progreso-estado` | Progress · l.184 |
| mark | `testid=correos-progreso-numeros` | Progress · l.189 |
| mark | `testid=correos-progreso-{row.key}` | Progress · l.193 |
| mark | `testid=correos-progreso-hoy` | Progress · l.200 |
| mark | `testid=correos-progreso-ab-fase` | Progress · l.216 |
| mark | `testid=correos-progreso-ab-decision` | Progress · l.220 |
| mark | `testid=correos-progreso-ab-ganador` | Progress · l.225 |
| mark | `testid=correos-progreso-ab-resto` | Progress · l.229 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (6)

- `{outcome.text}` — Progress · l.154, when `outcome`
- `{error}` — Progress · l.159, when `error`
- `{stateWord(report.state, report.canc…}` — Progress · l.184, when `!(!report) && !(state === 'scheduled')`
- `{row.label}` — Progress · l.192, when `!(!report) && !(state === 'scheduled') && each progressRows(report.counts)`
- `{formatWhole(row.count)}` — Progress · l.193, when `!(!report) && !(state === 'scheduled') && each progressRows(report.counts)`
- `{winnerSentence(report.abtest, picke…}` — Progress · l.225, when `!(!report) && !(state === 'scheduled') && report.abtest && report.abtest.winner`

**Other texts on screen** (14)

- «Programada para el {formatChileDateTime(report.schedule…} (hora de Chile).» — Progress · l.168, when `!(!report) && state === 'scheduled'`
- «Empieza sola a esa hora, en no más de dos minutos. Quién la recibe se fija en ese momento.» — Progress · l.171, when `!(!report) && state === 'scheduled'`
- «Estado:» — Progress · l.184, when `!(!report) && !(state === 'scheduled')`
- «· empezó el» — Progress · l.185, when `!(!report) && !(state === 'scheduled') && report.send_started_at`
- «en total» — Progress · l.187, when `!(!report) && !(state === 'scheduled')`
- «Resultado desconocido: {UNKNOWN_EXPLANATION}» — Progress · l.199, when `!(!report) && !(state === 'scheduled') && report.counts.unknown > 0`
- «Hoy (día de Chile) salieron {formatWhole(report.went_today)} correos de campañas, de un límite diario de {formatWhole(report.daily_limit)} . De esta campaña, hoy: {formatWhole(report.counts.went_toda…} .» — Progress · l.200, when `!(!report) && !(state === 'scheduled')`
- «Se alcanzó el límite de hoy: lo que espera sale mañana.» — Progress · l.205, when `!(!report) && !(state === 'scheduled') && state === 'sending' && report.counts.waiting > 0 && report.went_today >= report.daily_limit`
- «La página está oculta: los números se actualizan al volver. / Los números se actualizan solos cada pocos segundos.» — Progress · l.208, when `!(!report) && !(state === 'scheduled') && shouldRefresh(state, false)`
- «{phaseSentence(report.state, report.…} / La prueba empieza cuando la campaña empiece a enviarse.» — Progress · l.216, when `!(!report) && !(state === 'scheduled') && report.abtest`
- «La versión ganadora se elige sola el {formatChileDateTime(report.abtest.d…} (hora de Chile).» — Progress · l.220, when `!(!report) && !(state === 'scheduled') && report.abtest && report.abtest.phase === 'waiting' && !report.abtest.winner`
- «Esperan la versión ganadora: {countPeople(report.abtest.slices.re…} .» — Progress · l.229, when `!(state === 'scheduled') && report.abtest && !(report.abtest.winner) && (report.abtest.phase === 'testing' \|\| report.abtest.phase === 'waiting')`
- «Puedes elegir la versión ganadora a mano, sin esperar. Es definitivo.» — Progress · l.235, when `!(!report) && !(state === 'scheduled') && report.abtest && canPickWinner(report)`
- «Detener es definitivo: quienes todavía esperan no recibirán este correo.» — Progress · l.261, when `!(!report) && !(state === 'scheduled') && state === 'sending'`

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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:40` |

## /admin/correos/campanas/[id]/vista-previa

File `pages/admin/correos/campanas/[id]/vista-previa.tsx` · 201 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: nothing in the code (reached by typing the address, or from outside)
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`.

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
| «Versión {key}» | `{() => { setVersion(key); setOutcome(null); }}` | `abOn && each (['A', 'B'] as Version[])` | `{sending}` | `testid=correos-campana-version-{key.toLowerCase()}` | Preview · l.97 |
| «Enviar una prueba de la versión {version} / Enviar prueba» (submits the form) |  |  | `{!preview}` | `testid=correos-campana-prueba` | Preview · l.132 |
| «{WIDTHS[key].label}» | `{() => setWidth(key)}` | `each (Object.keys(WIDTHS) as WidthKey[])` |  | `testid=correos-campana-ancho-{key}` | Preview · l.141 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| iframe · {`Vista previa del correo «${preview.subject}»`} | `!(loadError) && preview` | `testid=correos-campana-marco` | Preview · l.175 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{(event) => { event.preventDefault(); void sendTest(); }}` |  | Preview · l.115 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!alive` | Preview · l.60 |

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `TestAddressField` | note: No cuenta para el límite diario ni cambia la campaña. |  | `id=correos-campana-prueba-destino` | Preview · l.124 |
| `TestResult` |  | `outcome` |  | Preview · l.137 |
| `Notice` | tone: error · title: No se pudo mostrar el correo. | `loadError` |  | Preview · l.163 |
| `LoadingBlock` | label: Dibujando la vista previa | `!(loadError) && !(preview)` |  | Preview · l.184 |
| `CampaignFrame` | current: vista-previa · title: Vista previa de la campaña |  |  | CorreosCampanaVistaPrevia · l.196 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `WIDTHS` | «Computador», «Teléfono» | l.36 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (5)

| Kind | What | Where |
|---|---|---|
| role | `role=group` | Preview · l.95 |
| mark | `testid=correos-campana-version` | Preview · l.95 |
| role | `role=group` | Preview · l.139 |
| mark | `testid=correos-campana-preview-asunto` | Preview · l.157 |
| address value | `[id] (part of the address)` | l.1 |

**Values shown from data** (2)

- `{preview.subject}` — Preview · l.157, when `preview`
- `{message}` — Preview · l.167, when `loadError && loadError.length > 1 && each loadError`

**Other texts on screen** (6)

- «Versión que se muestra y se prueba» (aria-label) — Preview · l.95, when `abOn`
- «La vista previa y la prueba son de la versión {version} .» — Preview · l.112, when `abOn`
- «Ancho de la vista previa» (aria-label) — Preview · l.139
- «{frameWidth} px» — Preview · l.152
- «Asunto:» — Preview · l.157, when `preview`
- «Vuelve a cargar la página en un momento.» — Preview · l.164, when `loadError`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/TestAddress.tsx`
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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:40` |

## /admin/correos/campanas

File `pages/admin/correos/campanas/index.tsx` · 213 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: Comunicación › «Correos» → `/admin/correos/campanas` — admin only; the group: everyone signed in (`Sidebar.tsx` l.380)
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CampaignFrame.tsx:98`, `components/correos/CorreosNav.tsx:21`, `components/layout/Sidebar.tsx:382`, `pages/admin/correos/campanas/nueva.tsx:50`, `pages/admin/correos/limite-diario.tsx:64`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`, `tests/e2e/correos-listas-contactos.spec.ts`; unit tests of the page: `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`.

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
| «{row.subject} / Campaña sin asunto» | `{campaignHref(row.id, row.state)}` | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.167 |

**Moves to another page from code** (1)

| Goes to | How | When | Where |
|---|---|---|---|
| `/admin/correos/campanas/nueva` | `router.push` |  | CorreosCampanas · l.133 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!isCurrent()` | CorreosCampanas · l.105 |

**Pieces placed here, with the texts and settings handed to them** (22)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AdminShell` | pageTitle: Campañas de correo · breadcrumbs: Administración / Correos / Campañas |  |  | CorreosCampanas · l.121 |
| `PageHeader` | eyebrow: Correos · title: Campañas · description: Los correos a las listas: escríbelos, revísalos y envíalos. Las campañas no se borran. · primaryAction: Nueva campaña |  |  | CorreosCampanas · l.127 |
| `CorreosNav` | current: campanas |  |  | CorreosCampanas · l.137 |
| `Notice` | tone: error · title: No se pudieron cargar las campañas. | `error` |  | CorreosCampanas · l.141 |
| `LoadingBlock` | label: Cargando las campañas | `!(error) && !data` |  | CorreosCampanas · l.145 |
| `EmptyState` | title: Todavía no hay campañas · description: Escribe la primera con «Nueva campaña». Nada se envía hasta que lo confirmes. | `!(error) && !(!data) && data.total === 0` | `testid=correos-campanas-vacio` | CorreosCampanas · l.147 |
| `Table` | aria-label: Campañas de correo | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.154 |
| `TableHead` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.155 |
| `TableRow` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.156 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.157 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.158 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.159 |
| `TableHeaderCell` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.160 |
| `TableBody` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.163 |
| `TableRow` |  | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` | `testid=correos-campana-fila` | CorreosCampanas · l.165 |
| `TableCell` | label: Asunto | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.166 |
| `Badge` | tone: info | `!(!data) && !(data.total === 0) && each data.campaigns && row.abtest_on` | `testid=correos-campana-fila-ab` | CorreosCampanas · l.171 |
| `TableCell` | label: Estado | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.177 |
| `Badge` |  | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` | `testid=correos-campana-fila-estado` | CorreosCampanas · l.178 |
| `TableCell` | label: Cuándo | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.182 |
| `TableCell` | label: Personas | `!(error) && !(!data) && !(data.total === 0) && each data.campaigns` |  | CorreosCampanas · l.183 |
| `Pager` |  | `!(error) && !(!data) && !(data.total === 0)` |  | CorreosCampanas · l.205 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-campanas` | CorreosCampanas · l.126 |
| mark | `testid=correos-campana-fila-personas` | CorreosCampanas · l.186 |
| mark | `testid=correos-campana-fila-personas-error` | CorreosCampanas · l.190 |

**Values shown from data** (3)

- `{error}` — CorreosCampanas · l.141, when `error`
- `{stateWord(row.state, row.cancel_rea…}` — CorreosCampanas · l.178, when `!(error) && !(!data) && !(data.total === 0) && each data.campaigns`
- `{campaignWhen(row)}` — CorreosCampanas · l.182, when `!(error) && !(!data) && !(data.total === 0) && each data.campaigns`

**Other texts on screen** (9)

- «Asunto» — CorreosCampanas · l.157, when `!(error) && !(!data) && !(data.total === 0)`
- «Estado» — CorreosCampanas · l.158, when `!(error) && !(!data) && !(data.total === 0)`
- «Cuándo» — CorreosCampanas · l.159, when `!(error) && !(!data) && !(data.total === 0)`
- «Personas» — CorreosCampanas · l.160, when `!(error) && !(!data) && !(data.total === 0)`
- «A/B» — CorreosCampanas · l.172, when `!(!data) && !(data.total === 0) && each data.campaigns && row.abtest_on`
- «Prueba A/B» — CorreosCampanas · l.173, when `!(!data) && !(data.total === 0) && each data.campaigns && row.abtest_on`, hidden by its class (`sr-only`); another control opens it or it is for screen readers
- «No se pudo cargar» — CorreosCampanas · l.191, when `!(data.total === 0) && each data.campaigns && !(typeof people[row.id] === 'number') && people[row.id] === 'failed'`
- «el número de personas» — CorreosCampanas · l.191, when `!(data.total === 0) && each data.campaigns && !(typeof people[row.id] === 'number') && people[row.id] === 'failed'`, hidden by its class (`sr-only`); another control opens it or it is for screen readers
- «Todavía no se fija: se cuenta al enviar» — CorreosCampanas · l.196, when `!(data.total === 0) && each data.campaigns && !(typeof people[row.id] === 'number') && !(people[row.id] === 'failed')`, hidden by its class (`sr-only`); another control opens it or it is for screen readers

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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas` | ? | `pages/admin/correos/campanas/index.tsx:65` |

## /admin/correos/campanas/nueva

File `pages/admin/correos/campanas/nueva.tsx` · 70 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `pages/admin/correos/campanas/index.tsx:133`
- Tests: browser tests that CI runs: `tests/e2e/correos-campanas.spec.ts`, `tests/e2e/correos-editor-en-correo.spec.ts`; unit tests of the page: `__tests__/correos/design-picker-r8.test.tsx`.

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
| `AdminShell` | pageTitle: Nueva campaña · breadcrumbs: Administración / Correos / Nueva campaña |  |  | CorreosCampanaNueva · l.47 |
| `PageHeader` | eyebrow: Correos · Campaña · title: Nueva campaña · description: Escribe el asunto y el contenido. Guardar no envía nada: las listas y el envío vienen después. |  |  | CorreosCampanaNueva · l.53 |
| `CorreosNav` | current: campanas |  |  | CorreosCampanaNueva · l.58 |
| `StartingDesignPicker` |  | `start === null` |  | CorreosCampanaNueva · l.61 |
| `CampaignEditor` |  | `!(start === null)` |  | CorreosCampanaNueva · l.63 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-campana-nueva` | CorreosCampanaNueva · l.52 |

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/BlockDrag.tsx`
- `components/correos/BlockSettings.tsx`
- `components/correos/CampaignEditor.tsx`
- `components/correos/CampaignFrame.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/EmailPicture.tsx`
- `components/correos/LiveEmail.tsx`
- `components/correos/RichTextEditor.tsx`
- `components/correos/StartingDesignPicker.tsx`
- `components/correos/TestAddress.tsx`
- `components/correos/api.ts`
- `components/correos/campaign-screens.ts`
- `components/correos/editing-lock.ts`
- `components/correos/rich-convert.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/ConfirmDialog.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Tabs.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/brand.ts`
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos/blocks.ts`
- `lib/correos/designs.ts`
- `lib/correos/limits.ts`
- `lib/correos/template.tsx`
- `lib/correos/validate.ts`
- `lib/legal/privacy-notice.ts`
- `lib/utils/app-url.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/campanas` | POST | `components/correos/CampaignEditor.tsx:329` |
| `/api/admin/correos/campanas/[id]` | ? | `components/correos/CampaignFrame.tsx:40` |
| `/api/admin/correos/campanas/vista-previa-viva` | ? | `components/correos/LiveEmail.tsx:27` |

## /admin/correos/contactos/[id]

File `pages/admin/correos/contactos/[id].tsx` · 105 lines · frame: none · getServerSideProps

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
| `AdminShell` | pageTitle: Contacto de correo · breadcrumbs: Administración / Correos / Contactos / Persona |  |  | CorreosPersona · l.58 |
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
- `lib/correos-host/import-sources.ts`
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

File `pages/admin/correos/contactos/index.tsx` · 352 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:22`, `pages/admin/correos/contactos/[id].tsx:61`, `pages/admin/correos/contactos/[id].tsx:78`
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
| `AdminShell` | pageTitle: Contactos de correo · breadcrumbs: Administración / Correos / Contactos |  |  | CorreosContactos · l.180 |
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
- `lib/correos-host/import-sources.ts`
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

File `pages/admin/correos/importar.tsx` · 152 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:24`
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
| `AdminShell` | pageTitle: Importar contactos · breadcrumbs: Administración / Correos / Importar archivo |  |  | CorreosImportar · l.89 |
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
- `lib/correos-host/import-sources.ts`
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

File `pages/admin/correos/limite-diario.tsx` · 115 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:27`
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
| `AdminShell` | pageTitle: Límite diario de correos · breadcrumbs: Administración / Correos / Límite diario |  |  | CorreosLimiteDiario · l.61 |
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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/ajustes` | ? | `pages/admin/correos/limite-diario.tsx:15` |

## /admin/correos/listas

File `pages/admin/correos/listas.tsx` · 249 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/correos/CorreosNav.tsx:23`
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
| `AdminShell` | pageTitle: Listas de correo · breadcrumbs: Administración / Correos / Listas |  |  | CorreosListas · l.104 |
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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/listas` | ? | `pages/admin/correos/listas.tsx:49` |

## /admin/correos/pasantias

File `pages/admin/correos/pasantias.tsx` · 92 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `lib/correos-host/import-sources.ts:20`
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
| `AdminShell` | pageTitle: Agregar interesados en pasantías · breadcrumbs: Administración / Correos / Interesados en pasantías |  |  | CorreosPasantias · l.33 |
| `PageHeader` | eyebrow: Correos · title: Interesados en pasantías · description: Solo aparecen quienes marcaron, en el formulario de pasantías, la casilla para recibir el boletín. |  |  | CorreosPasantias · l.39 |
| `CorreosNav` | current: pasantias |  |  | CorreosPasantias · l.44 |
| `PickPeople` | api: /api/admin/correos/pasantias · idsField: lead_ids · testPrefix: correos-pasantias · searchLabel: Buscar interesados por correo, nombre o institución · emptyTitle: Nadie coincide · emptyDescription: Solo aparecen quienes marcaron la casilla del boletín. · hiddenReason: no tienen un correo válido o están vinculadas a un colegio de prueba · basisHelp: Marcaron la casilla del boletín en el formulario. La fecha y la versión del aviso de cada persona se guardan tal como quedaron. · columns: Nombre e institución / Correo / Marcó la casilla |  |  | CorreosPasantias · l.45 |
| `AddressText` |  |  |  | CorreosPasantias · l.76 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-pasantias` | CorreosPasantias · l.38 |
| mark | `testid=correos-pasantias-institucion` | CorreosPasantias · l.69 |

**Values shown from data** (3)

- `{nameOf(row)}` — CorreosPasantias · l.67
- `{row.institution}` — CorreosPasantias · l.69, when `row.institution`
- `{formatDate(row.marketing_opt_in_at)}` — CorreosPasantias · l.81

**Other texts on screen** (1)

- «aviso {row.marketing_notice_version}» — CorreosPasantias · l.82

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/AddProgress.tsx`
- `components/correos/AddResult.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/ListPicker.tsx`
- `components/correos/PageTickBox.tsx`
- `components/correos/Pager.tsx`
- `components/correos/PeopleFilters.tsx`
- `components/correos/PickPeople.tsx`
- `components/correos/ReasonFields.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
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
- `lib/correos-host/import-sources.ts`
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

File `pages/admin/correos/usuarios.tsx` · 77 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `lib/correos-host/import-sources.ts:19`
- Tests: browser tests that CI runs: `tests/e2e/correos-importar.spec.ts`; browser tests CI skips: `tests/e2e/correos-size.spec.ts`; unit tests of the page: `__tests__/correos/people-move-r7.test.tsx`.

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
| `AddressText` |  | `each screen.columns && column.address` |  | CorreosUsuarios · l.45 |
| `AdminShell` | breadcrumbs: Administración / Correos |  |  | CorreosUsuarios · l.50 |
| `PageHeader` | eyebrow: Correos |  |  | CorreosUsuarios · l.56 |
| `CorreosNav` | current: usuarios |  |  | CorreosUsuarios · l.57 |
| `PickPeople` | api: /api/admin/correos/usuarios · testPrefix: correos-usuarios · emptyTitle: Nadie coincide |  |  | CorreosUsuarios · l.58 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-usuarios` | CorreosUsuarios · l.55 |

**Values shown from data** (1)

- `{text}` — CorreosUsuarios · l.46, when `each screen.columns && column.primary`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/AddProgress.tsx`
- `components/correos/AddResult.tsx`
- `components/correos/CorreosNav.tsx`
- `components/correos/ListPicker.tsx`
- `components/correos/PageTickBox.tsx`
- `components/correos/Pager.tsx`
- `components/correos/PeopleFilters.tsx`
- `components/correos/PickPeople.tsx`
- `components/correos/ReasonFields.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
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
- `lib/correos-host/import-sources.ts`
- `lib/correos-host/page-guard.ts`
- `lib/correos-host/people.ts`
- `lib/correos-host/staff.ts`
- `lib/correos/address.ts`
- `lib/correos/people-screen.ts`
- `lib/correos/reason.ts`
- `lib/email/outbound-policy.ts`
- `lib/signups.ts`
- `lib/types/tenant-kind.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/listas` | ? | `components/correos/ListPicker.tsx:34` |
| `/api/admin/correos/usuarios` | ? | `pages/admin/correos/usuarios.tsx:59` |

## /admin/correos/vista-previa

File `pages/admin/correos/vista-previa.tsx` · 176 lines · frame: none · getServerSideProps

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: nothing in the code (reached by typing the address, or from outside)
- Tests: browser tests that CI runs: `tests/e2e/correos-editor-en-correo.spec.ts`; unit tests of the page: `__tests__/correos/campaign-screens.test.tsx`.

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
| «Enviar prueba» (submits the form) |  |  |  | `testid=correos-enviar-prueba` | CorreosVistaPrevia · l.124 |
| «{WIDTHS[key].label}» | `{() => setWidth(key)}` | `each (Object.keys(WIDTHS) as WidthKey[])` |  | `testid=correos-ancho-{key}` | CorreosVistaPrevia · l.134 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| iframe · Correo de ejemplo | `!(loadError) && preview` | `testid=correos-marco` | CorreosVistaPrevia · l.160 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{(event) => { event.preventDefault(); void sendTest(); }}` |  | CorreosVistaPrevia · l.108 |

**Pieces placed here, with the texts and settings handed to them** (6)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AdminShell` | pageTitle: Vista previa de correos · breadcrumbs: Administración / Correos / Vista previa |  |  | CorreosVistaPrevia · l.96 |
| `PageHeader` | eyebrow: Correos · title: Vista previa del correo · description: Así se ve un correo de ejemplo con la marca de la Fundación. Puedes enviar una prueba a una dirección. |  |  | CorreosVistaPrevia · l.102 |
| `TestAddressField` |  |  | `id=correos-prueba-destino` | CorreosVistaPrevia · l.117 |
| `TestResult` |  | `outcome` |  | CorreosVistaPrevia · l.130 |
| `Notice` | tone: error · title: No se pudo mostrar el correo. | `loadError` |  | CorreosVistaPrevia · l.156 |
| `LoadingBlock` | label: Cargando el correo de ejemplo | `!(loadError) && !(preview)` |  | CorreosVistaPrevia · l.169 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `WIDTHS` | «Computador», «Teléfono» | l.37 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-vista-previa` | CorreosVistaPrevia · l.101 |
| role | `role=group` | CorreosVistaPrevia · l.132 |

**Other texts on screen** (4)

- «Ancho de la vista previa» (aria-label) — CorreosVistaPrevia · l.132
- «{frameWidth} px» — CorreosVistaPrevia · l.145
- «Asunto:» — CorreosVistaPrevia · l.150, when `preview`
- «Vuelve a cargar la página en un momento.» — CorreosVistaPrevia · l.157, when `loadError`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/correos/TestAddress.tsx`
- `components/correos/api.ts`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `lib/api-auth.ts`
- `lib/auth/forced-password-change.ts`
- `lib/correos-host/brand.ts`
- `lib/correos-host/page-guard.ts`
- `types/roles.ts`
- `utils/roleUtils.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/correos/vista-previa` | ? | `pages/admin/correos/vista-previa.tsx:35` |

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

### components/correos/AddProgress.tsx

Used by: `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `words` | «Agregando: {formatCount(done)} de {formatCount(total)} {peopleWord(total)}» | AddProgress · l.11 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (4)

| Kind | What | Where |
|---|---|---|
| mark | `testid={testId}` | AddProgress · l.13 |
| role | `role=progressbar` | AddProgress · l.14 |
| role | `role=status aria-live=polite` | AddProgress · l.25 |
| mark | `testid={testId ? '${testId}-texto' : undefined}` | AddProgress · l.25 |

**Values shown from data** (1)

- `{words}` — AddProgress · l.25

**Other texts on screen** (1)

- «Agregando a las personas marcadas» (aria-label) — AddProgress · l.14

### components/correos/AddResult.tsx

Used by: `/admin/correos/importar`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!element` | AddResult · l.44 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | title: Listo. |  |  | AddResult · l.61 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `ROWS` | «Agregadas», «Repetidas o que ya estaban en esas listas», «Bloqueadas (no se agregaron)», «Se dieron de baja por decisión propia, no se volvieron a agregar», «Direcciones mal escritas» | l.6 |
| `LEFT_OUT_LABEL` | «No se agregaron porque ya no se les puede escribir» | l.24 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (7)

| Kind | What | Where |
|---|---|---|
| scroll | `element.scrollIntoView()` | AddResult · l.45 |
| role | `role=status aria-live=polite` | AddResult · l.53 |
| mark | `testid=correos-resultado` | AddResult · l.53 |
| mark | `testid=correos-resultado-{row.testId}` | AddResult · l.69 |
| mark | `testid=correos-resultado-fuera` | AddResult · l.77 |
| mark | `testid=correos-resultado-total` | AddResult · l.84 |
| mark | `testid=correos-resultado-suma` | AddResult · l.89 |

**Values shown from data** (5)

- `{row.label}` — AddResult · l.68, when `each ROWS`
- `{fmt(counts[row.key])}` — AddResult · l.69, when `each ROWS`
- `{LEFT_OUT_LABEL}` — AddResult · l.76, when `withLeftOut`
- `{fmt(leftOut ?? 0)}` — AddResult · l.77, when `withLeftOut`
- `{fmt(total)}` — AddResult · l.84

**Other texts on screen** (3)

- «Se revisó / Se revisaron {countOf(total, noun)} . Se agregó / Se agregaron {fmt(counts.accepted)} .» — AddResult · l.61
- «Total» — AddResult · l.83
- «Las {withLeftOut ? 'seis' : 'cin…} cifras suman {fmt(sum)}, el total. / Las cifras suman {fmt(sum)} y el total es {fmt(total)}: avisa al equipo técnico.» — AddResult · l.89

### components/correos/BlockDrag.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «[icon GripIcon]» · tooltip «{label}» · aria «{label}» |  |  |  | `testid={testId}` | DragHandle · l.281 |

**Other gestures (keys, hover, drag, blur)** (1)

| Element | Reacts to | Shown when | Where |
|---|---|---|---|
| `DndContext` | `onDragStart={start} · onDragEnd={end}` |  | BlockSortList · l.187 |

**Other texts written in the code (safety net: not tied to an element by the script)** (9)

| Text | Where |
|---|---|
| «Arrastrar el bloque {place} de {count}: {kind.toLowerCase()}{of}» | DRAG_WORDS · l.42 |
| «Para mover este bloque, pulsa Espacio o Intro. Después usa las flechas arriba y abajo para cambiarlo de lugar.» | DRAG_WORDS · l.45 |
| «Pulsa Espacio o Intro para dejarlo ahí, o Escape para dejarlo donde estaba.» | DRAG_WORDS · l.46 |
| «Bloque {kind} tomado. Posición {place} de {count}.» | DRAG_WORDS · l.47 |
| «Bloque {kind} movido a la posición {place} de {count}.» | DRAG_WORDS · l.48 |
| «Bloque {kind} fuera de la lista. Si lo sueltas aquí, vuelve a su lugar.» | DRAG_WORDS · l.49 |
| «Bloque {kind} soltado en la posición {place} de {count}.» | DRAG_WORDS · l.50 |
| «Bloque {kind} soltado fuera de la lista. Volvió a la posición {place} de {count}.» | DRAG_WORDS · l.51 |
| «Movimiento cancelado. El bloque volvió a la posición {place} de {count}.» | DRAG_WORDS · l.52 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| lookup | `querySelector([data-drag-handle="{key}"])` | run · l.120 |

**Values shown from data** (2)

- `{children}` — BlockSortList · l.196
- `{children(drag)}` — SortableBlock · l.234

### components/correos/BlockSettings.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Buttons** (3)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{SETTINGS_WORDS.noBackground}» | `{() => onChoose(null)}` |  |  | `testid={t('correos-bloque-fondo-ninguno')}` | BackgroundField · l.118 |
| «{entry.label}» | `{() => onChoose(entry.key)}` | `each offered` |  | `testid={t('correos-bloque-fondo-${entry.key}')}` | BackgroundField · l.123 |
| «Cambiar imagen / Subir imagen» · aria «{nameSuffix ? `${value.url ? 'Cambiar imagen' : 'Subir imagen'}${nameSuffix}` : …}» | `{() => inputRef.current?.click()}` | `!(readOnly)` | `{!canUpload}` |  | PictureFields · l.241 |

**Fields** (8)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Imagen» | file | disabled: `{!canUpload \|\| uploading}` · accepts `image/png,image/jpeg,image/gif,image/webp` |  | `!(readOnly)` · hidden by its class (`sr-only`); another control opens it or it is for screen readers | `testid={ids.file}` | PictureFields · l.226 |
|  | text | `readOnly={readOnly}` |  |  | `testid={ids.description}` | PictureFields · l.267 |
|  | url | `readOnly={readOnly}` |  | `withLink` | `testid={ids.link}` | PictureFields · l.271 |
| «{`${SETTINGS_WORDS.picture}${of}`}» | checkbox | disabled: `{pictureLocked}` |  | `each COLUMN_SIDES && !(readOnly)` | `testid={t('${base}-con-imagen')}` | ColumnsFields · l.368 |
| «{`${SETTINGS_WORDS.text}${of}`}» | checkbox |  |  | `each COLUMN_SIDES && !(readOnly)` | `testid={t('${base}-con-texto')}` | ColumnsFields · l.386 |
| «{`${SETTINGS_WORDS.button}${of}`}» | checkbox |  |  | `each COLUMN_SIDES && !(readOnly)` | `testid={t('${base}-con-boton')}` | ColumnsFields · l.393 |
| «{`Texto del botón${of}`}» | text | `readOnly={readOnly}` |  | `each COLUMN_SIDES && value.button` | `testid={t('${base}-boton-texto')}` | ColumnsFields · l.452 |
| «{`Enlace del botón${of}`}» | url | `readOnly={readOnly}` |  | `each COLUMN_SIDES && value.button` | `testid={t('${base}-boton-enlace')}` | ColumnsFields · l.464 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| img · alt {value.description \|\| 'Imagen del bloque, todavía sin descripción'} · {value.url} | `value.url` |  | PictureFields · l.222 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `pictureLocked` | ColumnsFields · l.375 |

**Pieces placed here, with the texts and settings handed to them** (7)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Field` | label: Altura del espacio |  |  | SpacerField · l.153 |
| `Radio` | label: {capital(SPACER_HEIGHT_NAMES…} ({SPACER_PIXELS[height]} px) | `each SPACER_HEIGHTS` | `testid={t('correos-bloque-espacio-${SPACER_IDS[height]}')}` | SpacerField · l.155 |
| `Field` | label: Descripción de la imagen · help: Obligatoria. La leen los lectores de pantalla y se muestra cuando las imágenes están bloqueadas. |  |  | PictureFields · l.261 |
| `Field` | label: Enlace de la imagen · help: Opcional. Adónde lleva la imagen al hacer clic. | `withLink` |  | PictureFields · l.270 |
| `RichTextEditor` | label: Texto del {name} | `each COLUMN_SIDES && value.text !== undefined` |  | ColumnsFields · l.437 |
| `Field` | label: Texto del botón | `each COLUMN_SIDES && value.button` |  | ColumnsFields · l.451 |
| `Field` | label: Enlace del botón · help: Empieza con https://, http:// o mailto:. | `each COLUMN_SIDES && value.button` |  | ColumnsFields · l.463 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `of` | «del {name}{nameSuffix}» | ColumnsFields · l.349 |

**Other texts written in the code (safety net: not tied to an element by the script)** (10)

| Text | Where |
|---|---|
| «Color de fondo» | SETTINGS_WORDS · l.20 |
| «Sin fondo» | SETTINGS_WORDS · l.21 |
| «Solo los colores de la marca sobre los que el texto se lee bien.» | SETTINGS_WORDS · l.22 |
| «Se quitó el color de algunas palabras porque no se leía sobre el nuevo fondo.» | SETTINGS_WORDS · l.23 |
| «Una línea fina de lado a lado, en el color de la marca. No tiene nada que ajustar.» | SETTINGS_WORDS · l.25 |
| «Qué lleva este lado» | SETTINGS_WORDS · l.26 |
| «Este lado está vacío. Un lado puede quedar vacío, pero no los dos.» | SETTINGS_WORDS · l.27 |
| «Botón» | SETTINGS_WORDS · l.30 |
| «Guarda la campaña una vez para poder subir imágenes.» | SETTINGS_WORDS · l.31 |
| «Guarda la campaña una vez para agregar imágenes.» | SETTINGS_WORDS · l.33 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (8)

| Kind | What | Where |
|---|---|---|
| mark | `testid={t('correos-bloque-fondo-actual')}` | BackgroundField · l.105 |
| role | `role=group` | BackgroundField · l.113 |
| role | `role=status` | BackgroundField · l.139 |
| mark | `testid={t('correos-bloque-color-quitado')}` | BackgroundField · l.139 |
| mark | `testid={ids.error} id={inputId}-error` | PictureFields · l.256 |
| mark | `testid={t(base)}` | ColumnsFields · l.364 |
| role | `role=group` | ColumnsFields · l.367 |
| mark | `testid={t('${base}-imagen-por-que')} id={t(base)}-{block.key}-imagen-por-que` | ColumnsFields · l.401 |

**Values shown from data** (8)

- `{SETTINGS_WORDS.background} : {SETTINGS_WORDS.noBackground.toLower…} / {chosen?.label} / {current}` — BackgroundField · l.105, when `readOnly \|\| !brand`
- `{SETTINGS_WORDS.background}` — BackgroundField · l.114
- `{SETTINGS_WORDS.backgroundHelp}` — BackgroundField · l.136
- `{notice}` — BackgroundField · l.139, when `notice`
- `{SETTINGS_WORDS.uploadKinds} / {SETTINGS_WORDS.uploadHint}` — PictureFields · l.251, when `!(readOnly)`
- `{errors.url}` — PictureFields · l.256, when `errors.url`
- `{SETTINGS_WORDS.pictureNeedsSave}` — ColumnsFields · l.401, when `each COLUMN_SIDES && !(readOnly) && pictureLocked`
- `{SETTINGS_WORDS.sideEmpty}` — ColumnsFields · l.407, when `each COLUMN_SIDES && !sideHasSomething(value)`

**Other texts on screen** (2)

- «Imagen» (label) — PictureFields · l.217
- «{label}» (label) — ColumnsFields · l.365, when `each COLUMN_SIDES`

### components/correos/CampaignEditor.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{LIVE_WORDS.title}» | h2 | `showPicture && look && brand` | CampaignEditor · l.851 |
| «Bloques de la versión B / Bloques del correo» | h2 |  | BlocksEditor · l.1270 |

**Buttons** (7)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Guardar cambios / Guardar campaña» (submits the form) |  | `!(readOnly)` | `{uploadsPending > 0}` | `testid=correos-editor-guardar` | CampaignEditor · l.771 |
| «Guardar y enviar prueba» | `{() => void saveAndTest()}` | `testOffered` | `{uploadsPending > 0}` | `testid=correos-editor-guardar-prueba` | CampaignEditor · l.806 |
| «{PICTURE_WORDS.edit} / {PICTURE_WORDS.real}» | `{() => { setRightSide(mode); setSelected(null); }}` | `pictureOffered && each (['editar', 'real'] as const)` |  | `testid=correos-editor-modo-{mode}` | CampaignEditor · l.833 |
| «Subir» · aria «{`Subir el bloque ${place}${of}`}» | `{() => { clearErrors(); setBlocks((current) => moveBlock(current, index, -1)); }}` | `!(readOnly)` | `{index === 0}` | `testid={t('correos-bloque-subir')}` | card · l.1054 |
| «Bajar» · aria «{`Bajar el bloque ${place}${of}`}» | `{() => { clearErrors(); setBlocks((current) => moveBlock(current, index, 1)); }}` | `!(readOnly)` | `{index === blocks.length - 1}` | `testid={t('correos-bloque-bajar')}` | card · l.1068 |
| «Quitar» · aria «{`Quitar el bloque ${place}${of}`}» | `{() => { clearErrors(); // Release 9, fix 4: a removed block's uploads end with …}` | `!(readOnly)` |  | `testid={t('correos-bloque-quitar')}` | card · l.1082 |
| «{capital(name)}» · aria «{`Agregar ${name}${of}`}» | `{() => { if (!needsSave) add(kind); }}` | `!(readOnly) && each BLOCK_KINDS` | `{needsSave}` | `testid={t(ADD_IDS[kind])}` | BlocksEditor · l.1304 |

**Fields** (10)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | text | `maxLength={300} readOnly={readOnly}` |  |  | `testid=correos-editor-asunto` | CampaignEditor · l.630 |
|  | text | `maxLength={300} readOnly={readOnly}` |  |  | `testid=correos-editor-vista-previa` | CampaignEditor · l.644 |
|  | switch | disabled: `{abAddLocked && !abOn}` |  | `!(readOnly)` | `testid=correos-editor-ab-activar` | CampaignEditor · l.678 |
|  | text | `maxLength={300}` |  | `!(readOnly) && abOn` | `testid=correos-editor-asunto-b` | CampaignEditor · l.700 |
|  | text | `maxLength={300}` |  | `!(readOnly) && abOn` | `testid=correos-editor-vista-previa-b` | CampaignEditor · l.703 |
|  | text |  |  | `!(readOnly) && abOn` | `testid=correos-editor-ab-porcentaje` | CampaignEditor · l.724 |
|  | text |  |  | `!(readOnly) && abOn` | `testid=correos-editor-ab-espera` | CampaignEditor · l.733 |
|  | text | `readOnly={readOnly}` |  | `block.kind === 'text'` | `testid={t('correos-bloque-titulo')}` | card · l.1117 |
|  | text | `readOnly={readOnly}` |  | `block.kind === 'button'` | `testid={t('correos-bloque-boton-texto')}` | card · l.1201 |
|  | url | `readOnly={readOnly}` |  | `block.kind === 'button'` | `testid={t('correos-bloque-boton-enlace')}` | card · l.1209 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{save}` |  | CampaignEditor · l.595 |

**Browser confirm()** (1)

| Question | When | Where |
|---|---|---|
| «¿Usar el mismo contenido que la versión A? / Se descartan los bloques propios de la versión B. La versión B mantiene su asunto y su línea de vista previa. / Usar el mismo contenido / Mantener el contenido propio» |  | chooseSameBody · l.543 |

**Moves to another page from code** (1)

| Goes to | How | When | Where |
|---|---|---|---|
| `{address}` | `router.replace` |  | openSaved · l.423 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `readOnly = campaign !== null && !campaign.editable` | CampaignEditor · l.135 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!focusOnOpen.current` | CampaignEditor · l.143 |

**Pieces placed here, with the texts and settings handed to them** (49)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `EditingLock.Provider` |  |  |  | CampaignEditor · l.594 |
| `Notice` | tone: neutral · title: Solo lectura. | `readOnly && campaign` | `testid=correos-editor-solo-lectura` | CampaignEditor · l.606 |
| `ResultNotice` |  | `result` |  | CampaignEditor · l.615 |
| `Card` |  |  |  | CampaignEditor · l.627 |
| `CardBody` |  |  |  | CampaignEditor · l.628 |
| `Field` | label: Asunto · help: Lo que la persona ve primero en su bandeja de entrada. |  |  | CampaignEditor · l.629 |
| `Field` | label: Línea de vista previa · help: Opcional. El texto corto que algunas bandejas muestran después del asunto. |  |  | CampaignEditor · l.639 |
| `BlocksEditor` | version: A |  |  | CampaignEditor · l.655 |
| `Card` |  | `!(readOnly)` | `testid=correos-editor-ab` | CampaignEditor · l.676 |
| `CardBody` |  | `!(readOnly)` |  | CampaignEditor · l.677 |
| `Notice` | tone: warning | `!(readOnly) && storedOn.current && !abOn` | `testid=correos-editor-ab-aviso-eliminar` | CampaignEditor · l.688 |
| `Field` | label: Asunto de la versión B · help: Obligatorio con la prueba A/B. Lo que ven primero quienes reciben la versión B. | `!(readOnly) && abOn` |  | CampaignEditor · l.699 |
| `Field` | label: Línea de vista previa de la versión B · help: Opcional. | `!(readOnly) && abOn` |  | CampaignEditor · l.702 |
| `Field` | label: Contenido de la versión B | `!(readOnly) && abOn` |  | CampaignEditor · l.705 |
| `Radio` | label: El mismo contenido que la versión A | `!(readOnly) && abOn` | `testid=correos-editor-ab-mismo` | CampaignEditor · l.706 |
| `Radio` | label: Contenido propio para la versión B · help: Empieza como una copia de los bloques de la versión A. Los cambios posteriores a la versión A no la cambian. | `!(readOnly) && abOn` | `testid=correos-editor-ab-propio` | CampaignEditor · l.713 |
| `Field` | label: Porcentaje de personas por versión · help: Número entero entre {AB_SHARE.min} y {AB_SHARE.max}. | `!(readOnly) && abOn` |  | CampaignEditor · l.723 |
| `Field` | label: Horas de espera antes de decidir · help: Número entero entre {AB_WAIT_HOURS.min} y {AB_WAIT_HOURS.max}. | `!(readOnly) && abOn` |  | CampaignEditor · l.732 |
| `BlocksEditor` | version: B | `!readOnly && abOn && ownBody` |  | CampaignEditor · l.752 |
| `TestAddressField` |  | `testOffered` | `id=correos-editor-prueba-destino` | CampaignEditor · l.799 |
| `TestResult` |  | `testOffered && testOutcome` |  | CampaignEditor · l.825 |
| `VersionChooser` |  | `showPicture && look && brand && abOn` |  | CampaignEditor · l.854 |
| `LiveNotices` |  | `showPicture && look && brand` |  | CampaignEditor · l.856 |
| `EmailPicture` |  | `showPicture && look && brand` |  | CampaignEditor · l.857 |
| `LiveEmailPanel` |  | `!(showPicture && look && brand)` |  | CampaignEditor · l.870 |
| `Card` |  |  | `testid=correos-editor-ab-solo-lectura` | AbtestReadOnly · l.889 |
| `CardHeader` |  |  |  | AbtestReadOnly · l.890 |
| `CardTitle` |  |  |  | AbtestReadOnly · l.891 |
| `CardBody` |  |  |  | AbtestReadOnly · l.893 |
| `BlocksEditor` | version: B | `campaign.blocksB` |  | AbtestReadOnly · l.910 |
| `Card` |  |  | `testid={t('correos-bloque')}` | card · l.1019 |
| `CardHeader` |  |  |  | card · l.1026 |
| `DragHandle` |  | `drag` |  | card · l.1029 |
| `CardTitle` |  |  |  | card · l.1037 |
| `CardBody` |  |  |  | card · l.1100 |
| `Notice` | tone: error | `otherMessages.length > 0` | `testid={t('correos-bloque-errores')}` | card · l.1102 |
| `Field` | label: Título · help: Opcional. | `block.kind === 'text'` |  | card · l.1116 |
| `RichTextEditor` | label: Texto · help: Usa los botones para dar formato: negrita, títulos, tamaño, viñetas, enlaces y colores de la marca. | `block.kind === 'text'` |  | card · l.1124 |
| `RichTextEditor` | label: Texto del recuadro · help: El recuadro destaca este texto del resto del correo. | `block.kind === 'highlight'` |  | card · l.1141 |
| `PictureFields` | inputId: {isB ? 'correos-b-bloque' : …}-{index}-archivo | `block.kind === 'picture'` |  | card · l.1157 |
| `PictureFields` | inputId: {isB ? 'correos-b-cabecera' …}-{index}-archivo | `block.kind === 'header-picture'` |  | card · l.1178 |
| `Field` | label: Texto del botón | `block.kind === 'button'` |  | card · l.1200 |
| `Field` | label: Enlace del botón · help: Empieza con https://, http:// o mailto:. | `block.kind === 'button'` |  | card · l.1208 |
| `ColumnsFields` |  | `block.kind === 'columns'` |  | card · l.1220 |
| `SpacerField` |  | `block.kind === 'spacer'` |  | card · l.1237 |
| `BackgroundField` |  | `takesBackground(block.kind)` |  | card · l.1246 |
| `SortableBlock` |  | `each blocks && !(readOnly)` |  | BlocksEditor · l.1262 |
| `Notice` | tone: warning · title: La versión B no tiene bloques. / El correo no tiene bloques. | `blocks.length === 0` |  | BlocksEditor · l.1274 |
| `BlockSortList` | place: list | `!(readOnly)` |  | BlocksEditor · l.1279 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (4)

| Name | Texts | Where |
|---|---|---|
| `key` | «blocks / blocksB» | upload · l.509 |
| `pictureVersion` | «B / A» | CampaignEditor · l.578 |
| `of` | «de la versión B» | BlocksEditor · l.968 |
| `suffix` | «del bloque {place}{of}» | BlocksEditor · l.1001 |

**Other texts written in the code (safety net: not tied to an element by the script)** (7)

| Text | Where |
|---|---|
| «Campaña guardada.» | CampaignEditor · l.203 |
| «Ya puedes agregar imágenes y ver la vista previa.» | CampaignEditor · l.203 |
| «No se guardó.» | CampaignEditor · l.300 |
| «Revisa los campos marcados.» | CampaignEditor · l.311 |
| «Cambios guardados.» | CampaignEditor · l.352 |
| «La imagen pesa más de 2 MB. Elige una más liviana.» | CampaignEditor · l.452 |
| «Envía dos versiones a una parte de las personas y, después de la espera, la que tenga más clics al resto.» | CampaignEditor · l.680 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (22)

| Kind | What | Where |
|---|---|---|
| focus | `subjectField.current.focus()` | CampaignEditor · l.145 |
| timer | `setTimeout(…, ms)` | after · l.237 |
| lookup | `querySelector([data-block-key="{key}"])` | selectBlock · l.588 |
| scroll | `card.scrollIntoView()` | selectBlock · l.589 |
| mark | `testid=correos-editor-campos` | CampaignEditor · l.604 |
| mark | `testid=correos-editor-ya-sale` | CampaignEditor · l.609 |
| mark | `testid=correos-editor-ab-programada id=correos-editor-ab-programada` | CampaignEditor · l.693 |
| mark | `testid=correos-editor-ab-campos` | CampaignEditor · l.698 |
| mark | `testid=correos-editor-ab-plan` | CampaignEditor · l.742 |
| mark | `testid=correos-editor-guardar-por-que id=correos-editor-guardar-por-que` | CampaignEditor · l.783 |
| mark | `testid=correos-editor-prueba-despues` | CampaignEditor · l.790 |
| mark | `testid=correos-editor-prueba` | CampaignEditor · l.798 |
| mark | `testid=correos-editor-prueba-programada` | CampaignEditor · l.820 |
| role | `role=group` | CampaignEditor · l.831 |
| mark | `testid=correos-editor-modo` | CampaignEditor · l.831 |
| mark | `testid=correos-editor-en-correo-panel` | CampaignEditor · l.850 |
| mark | `testid=correos-editor-ab-asunto-b` | AbtestReadOnly · l.896 |
| mark | `testid={t('correos-bloque-seleccionado')}` | card · l.1043 |
| mark | `testid={isB ? 'correos-editor-bloques-b' : undefined}` | BlocksEditor · l.1269 |
| role | `role=group` | BlocksEditor · l.1295 |
| mark | `id={headingId}-agregar` | BlocksEditor · l.1296 |
| mark | `testid={t('correos-agregar-imagen-por-que')}` | BlocksEditor · l.1323 |

**Values shown from data** (15)

- `{message}` — CampaignEditor · l.620, when `result && errors.general.length > 0 && each errors.general`
- `{AB_MESSAGES.removeB}` — CampaignEditor · l.688, when `!(readOnly) && storedOn.current && !abOn`
- `{AB_MESSAGES.scheduledNoAdd}` — CampaignEditor · l.693, when `!(readOnly) && abAddLocked`
- `{LOCK_WORDS.uploadPending}` — CampaignEditor · l.783, when `!(readOnly) && uploadsPending > 0`
- `{campaign.subjectB} / —` — AbtestReadOnly · l.896
- `{campaign.previewLineB} / —` — AbtestReadOnly · l.898
- `{share} %` — AbtestReadOnly · l.902
- `{wait}` — AbtestReadOnly · l.904
- `{abtestPlanSentence(share, wait)}` — AbtestReadOnly · l.906
- `{PICTURE_WORDS.selectedCard}` — card · l.1043, when `isSelected`
- `{message}` — card · l.1108, when `otherMessages.length > 0 && !(otherMessages.length === 1) && each otherMessages`
- `{SETTINGS_WORDS.divider}` — card · l.1235, when `block.kind === 'divider'`
- `{card(null)}` — BlocksEditor · l.1260, when `each blocks && readOnly`
- `{card}` — BlocksEditor · l.1262, when `each blocks && !(readOnly)`
- `{cards}` — BlocksEditor · l.1279, when `!(readOnly)`

**Other texts on screen** (20)

- «Esta campaña está «» — CampaignEditor · l.607, when `readOnly && campaign`
- «» y su contenido ya no se puede cambiar.» — CampaignEditor · l.607, when `readOnly && campaign`
- «Ya empezó a enviarse, así que desde aquí no se envía ninguna prueba.» — CampaignEditor · l.609, when `readOnly && campaign && STARTED.includes(campaign.state)`
- «{abtestPlanSentence(share, wait)} / Escribe el porcentaje y las horas para ver qué pasará.» — CampaignEditor · l.742, when `!(readOnly) && abOn`
- «Guardar no envía nada.» — CampaignEditor · l.781, when `!(readOnly)`
- «La prueba se puede enviar cuando la campaña esté guardada.» — CampaignEditor · l.791, when `!(readOnly) && campaign === null`
- «Esta campaña está programada para el {formatChileDateTime(campaign.schedu…} (hora de Chile). Guardar cambia lo que saldrá a esa hora; la programación se mantiene.» — CampaignEditor · l.820, when `testOffered && campaign?.state === 'scheduled' && campaign.scheduled_at`
- «El correo como lo verán las personas» (aria-label) — CampaignEditor · l.829
- «Prueba A/B» — AbtestReadOnly · l.891
- «Asunto de la versión B» — AbtestReadOnly · l.895
- «Línea de vista previa de la versión B» — AbtestReadOnly · l.897
- «Contenido de la versión B» — AbtestReadOnly · l.899
- «Contenido propio para la versión B / El mismo contenido que la versión A» — AbtestReadOnly · l.900
- «Porcentaje de personas por versión» — AbtestReadOnly · l.901
- «Horas de espera antes de decidir» — AbtestReadOnly · l.903
- «Bloque» — card · l.1038
- «La imagen ocupa todo el ancho del correo, de borde a borde.» — card · l.1177, when `block.kind === 'header-picture'`
- «Agrega al menos un bloque de texto, imagen o botón.» — BlocksEditor · l.1275, when `blocks.length === 0`
- «Agregar bloque {of}» — BlocksEditor · l.1296, when `!(readOnly)`
- «Guarda la campaña una vez para agregar imágenes.» — BlocksEditor · l.1324, when `!(readOnly) && !canUpload`

### components/correos/CampaignFrame.tsx

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas/nueva`, `/admin/correos/limite-diario`

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!element` | ResultNotice · l.163 |

**Pieces placed here, with the texts and settings handed to them** (8)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AdminShell` | breadcrumbs: Administración / Correos |  |  | CampaignFrame · l.95 |
| `PageHeader` | eyebrow: Correos · Campaña · title: Campaña sin asunto |  |  | CampaignFrame · l.101 |
| `Badge` |  | `campaign` | `testid=correos-campana-estado` | CampaignFrame · l.108 |
| `CorreosNav` | current: campanas |  |  | CampaignFrame · l.115 |
| `TabLinks` | label: Partes de la campaña | `campaign` |  | CampaignFrame · l.117 |
| `Notice` | tone: error · title: No se pudo cargar la campaña. | `loadError` |  | CampaignFrame · l.130 |
| `LoadingBlock` | label: Cargando la campaña | `!(loadError) && !(campaign)` |  | CampaignFrame · l.136 |
| `Notice` |  |  |  | ResultNotice · l.169 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (4)

| Kind | What | Where |
|---|---|---|
| mark | `testid={testId}` | CampaignFrame · l.100 |
| scroll | `element.scrollIntoView()` | ResultNotice · l.164 |
| role | `role=status aria-live=polite` | ResultNotice · l.168 |
| mark | `testid={testId}` | ResultNotice · l.168 |

**Values shown from data** (3)

- `{stateWord(campaign.state, campaign.…}` — CampaignFrame · l.108, when `campaign`
- `{loadError}` — CampaignFrame · l.130, when `loadError`
- `{children}` — ResultNotice · l.169

**Other texts on screen** (1)

- «Estado:» — CampaignFrame · l.107, when `campaign`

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
| `TabLinks` | label: Secciones de Correos |  |  | CorreosNav · l.38 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `BEFORE_SOURCES` | «Campañas», «Contactos», «Listas», «Importar archivo» | l.20 |
| `AFTER_SOURCES` | «Límite diario» | l.27 |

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

### components/correos/EmailPicture.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Other things that react to a click** (1)

| Element | Text | Does | Shown when | Where |
|---|---|---|---|---|
| `div` | «{kindWord} : {PICTURE_WORDS.notDrawn}» · aria «{`${PICTURE_WORDS.block(index + 1, count, kindWord)}${selected ? PICTURE_WORDS.s…}» · also `onKeyDown={(event) => { if (event.target !== event.currentTarget \|\| (event.key !== 'Enter'…}` | `{() => onSelect(block.key)}` |  | PictureBlock · l.492 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| iframe · {title} |  | `testid=correos-editor-en-correo-marco` | PictureFrame · l.201 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `event.target !== event.currentTarget \|\| (event.key !== 'Enter' && event.key !== ' ')` | PictureBlock · l.506 |

**Pieces placed here, with the texts and settings handed to them** (6)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `BlockSortList` | place: picture |  |  | EmailPicture · l.335 |
| `LogoImage` |  |  |  | EmailPicture · l.368 |
| `RichToolbar` |  |  |  | SharedToolbar · l.427 |
| `HeaderPictureView` |  | `header` |  | PictureBlock · l.513 |
| `BlockView` |  | `!(header)` |  | PictureBlock · l.515 |
| `DragHandle` |  | `!(header)` |  | PictureBlock · l.528 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `WIDE_QUERY` | «(min-width: 1280px)» | l.71 |
| `PICTURE_MAX_HEIGHT` | «max(24rem, calc(100vh - 14rem))» | l.151 |

**Other texts written in the code (safety net: not tied to an element by the script)** (11)

| Text | Where |
|---|---|
| «Qué se muestra» | PICTURE_WORDS · l.56 |
| «Editar en el correo» | PICTURE_WORDS · l.57 |
| «Correo real» | PICTURE_WORDS · l.58 |
| «El correo, para escribir en él» | PICTURE_WORDS · l.59 |
| «Haz clic en un texto para escribir en él. Haz clic en un bloque para verlo marcado en el formulario, con sus ajustes.» | PICTURE_WORDS · l.60 |
| «Bloque {place} de {count}: {kind.toLowerCase()}» | PICTURE_WORDS · l.61 |
| «Seleccionado en el correo» | PICTURE_WORDS · l.63 |
| «Texto del {block.toLowerCase()}» | PICTURE_WORDS · l.66 |
| «Texto del lado {place === 'left' ? 'izquier…} del {block.toLowerCase()}» | PICTURE_WORDS · l.66 |
| «Todavía no se ve en el correo: completa sus ajustes en el formulario.» | PICTURE_WORDS · l.67 |
| «<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">» | FRAME_DOCUMENT · l.143 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (11)

| Kind | What | Where |
|---|---|---|
| listener | `query.addEventListener('change')` | useWideScreen · l.82 |
| lookup | `getElementById('correos-en-correo-raiz')` | take · l.167 |
| lookup | `getElementById('correos-en-correo-raiz')` | PictureFrame · l.184 |
| listener | `document.addEventListener('mousedown')` | EmailPicture · l.270 |
| focus | `wrapper.focus()` | onKeyDown · l.293 |
| mark | `testid=correos-editor-en-correo` | EmailPicture · l.324 |
| mark | `testid=correos-editor-en-correo-caja` | EmailPicture · l.330 |
| role | `role=region` | EmailPicture · l.349 |
| mark | `testid=correos-editor-en-correo-hoja` | EmailPicture · l.349 |
| mark | `testid=correos-editor-en-correo-pie` | EmailPicture · l.390 |
| mark | `testid=correos-editor-en-correo-vacio` | PictureBlock · l.519 |

**Values shown from data** (8)

- `{PICTURE_WORDS.help}` — EmailPicture · l.325
- `{PICTURE_RULES}` — EmailPicture · l.334
- `{block(row.header as EditorBlock, tr…}` — EmailPicture · l.372, when `each rows && row.header`
- `{row.blocks.map((item) => block(item…}` — EmailPicture · l.376, when `each rows && !(row.header)`
- `{line}` — EmailPicture · l.392, when `each drawBrand.footerLines`
- `{words.unsubscribe}` — EmailPicture · l.398
- `{words.preferences}` — EmailPicture · l.400
- `{kindWord} : {PICTURE_WORDS.notDrawn}` — PictureBlock · l.519, when `!(drawn)`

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

### components/correos/LiveEmail.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{LIVE_WORDS.title}» | h2 |  | LiveEmailPanel · l.280 |

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Versión {name}» | `{() => version.choose(name)}` | `each (['A', 'B'] as const)` |  | `testid=correos-editor-ver-{name.toLowerCase()}` | VersionChooser · l.210 |
| «{LIVE_WORDS.computer} / {LIVE_WORDS.phone}» | `{() => setWidth(key)}` | `each (Object.keys(LIVE_WIDTHS) as LiveWidth[])` |  | `testid=correos-editor-ancho-{key}` | LiveEmailPanel · l.287 |

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| iframe · {LIVE_WORDS.frame} | `state.html !== null` | `testid=correos-editor-correo` | LiveEmailPanel · l.312 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: warning | `state.html !== null && state.tooLarge` | `testid=correos-editor-gmail-cortado` | LiveNotices · l.265 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `LIVE_SUBJECT_STAND_IN` | «Sin asunto» | l.76 |

**Other texts written in the code (safety net: not tied to an element by the script)** (15)

| Text | Where |
|---|---|
| «Falta el asunto: escríbelo para poder guardar el correo.» | LIVE_WORDS · l.39 |
| «todavía sin asunto» | LIVE_WORDS · l.41 |
| «Preparando el correo…» | LIVE_WORDS · l.42 |
| «El correo no se puede mostrar todavía:» | LIVE_WORDS · l.43 |
| «El correo de abajo no tiene tus últimos cambios:» | LIVE_WORDS · l.44 |
| «No se pudo actualizar el correo; se intentará de nuevo en un momento.» | LIVE_WORDS · l.45 |
| «Vista del correo» | LIVE_WORDS · l.46 |
| «Ancho del correo» | LIVE_WORDS · l.47 |
| «Computador» | LIVE_WORDS · l.48 |
| «Teléfono» | LIVE_WORDS · l.49 |
| «Versión que se muestra» | LIVE_WORDS · l.50 |
| «Asunto:» | LIVE_WORDS · l.51 |
| «y {n} {n === 1 ? 'cosa más' : 'cos…} por revisar.» | LIVE_WORDS · l.52 |
| «cosa más» | LIVE_WORDS · l.52 |
| «cosas más» | LIVE_WORDS · l.52 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (10)

| Kind | What | Where |
|---|---|---|
| timer | `setTimeout(…, wait)` | send · l.160 |
| timer | `setTimeout(…, delayMs)` | useLiveEmail · l.163 |
| role | `role=group` | VersionChooser · l.208 |
| role | `role=status aria-live=polite` | LiveNotices · l.249 |
| mark | `testid=correos-editor-vista-viva-aviso` | LiveNotices · l.249 |
| mark | `testid=correos-editor-vista-viva-sin-asunto` | LiveNotices · l.250 |
| mark | `testid=correos-editor-vista-viva-faltas` | LiveNotices · l.253 |
| mark | `testid=correos-editor-vista-viva` | LiveEmailPanel · l.279 |
| role | `role=group` | LiveEmailPanel · l.285 |
| mark | `testid=correos-editor-vista-viva-asunto` | LiveEmailPanel · l.306 |

**Values shown from data** (7)

- `{LIVE_WORDS.noSubject}` — LiveNotices · l.250, when `noSubject`
- `{line}` — LiveNotices · l.251, when `line`
- `{message}` — LiveNotices · l.255, when `listProblems && each shownProblems`
- `{LIVE_WORDS.more(moreProblems)}` — LiveNotices · l.259, when `listProblems && moreProblems > 0`
- `{GMAIL_CLIP_MESSAGES.help}` — LiveNotices · l.265, when `state.html !== null && state.tooLarge`
- `{LIVE_WORDS.subject}` — LiveEmailPanel · l.307, when `state.html !== null`
- `{LIVE_WORDS.subjectNotYet}` — LiveEmailPanel · l.307, when `state.html !== null && !(state.subject)`

**Other texts on screen** (1)

- «{frameWidth} px» — LiveEmailPanel · l.299

### components/correos/PageTickBox.tsx

Used by: `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | checkbox | disabled: `{disabled}` |  |  | `testid={testId}` | PageTickBox · l.32 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `PAGE_TICK_LABEL` | «Marcar a todas las personas de esta página» | l.10 |

**Values shown from data** (1)

- `{PAGE_TICK_LABEL}` — PageTickBox · l.34, when `!(showLabel)`, hidden by its class (`sr-only`); another control opens it or it is for screen readers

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

### components/correos/PeopleFilters.tsx

Used by: `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | select | disabled: `{disabled}` |  | `each filters` | `testid={testPrefix}-filtro-{filter.key}` | PeopleFilters · l.28 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `filters.length === 0` | PeopleFilters · l.23 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Field` |  | `each filters` |  | PeopleFilters · l.27 |

### components/correos/PickPeople.tsx

Used by: `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Buttons** (7)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Agregar más personas» | `{() => setFinished(null)}` | `finished` |  | `testid={testPrefix}-otra-vez` | PickPeople · l.392 |
| «Marcar a todas las personas encontradas / Marcar a todas las personas encontradas ({formatCount(found)})» | `{() => collectEveryone()}` |  | `{frozen \|\| collecting \|\| !found}` | `testid={testPrefix}-todos` | PickPeople · l.433 |
| «Intentar de nuevo» | `{() => collectEveryone(collectFailure)}` | `collectFailure && collectFailure.canRetry` | `{frozen}` | `testid={testPrefix}-todos-reintentar` | PickPeople · l.455 |
| «Quitar todas las marcas» | `{removeAllTicks}` |  | `{frozen \|\| (picked.size === 0 && !collecting)}` | `testid={testPrefix}-quitar-marcas` | PickPeople · l.601 |
| «Continuar» | `{goOn}` | `run?.stop` |  | `testid={testPrefix}-continuar` | PickPeople · l.653 |
| «Dejar hasta aquí» | `{leaveHere}` | `run?.stop` |  | `testid={testPrefix}-dejar` | PickPeople · l.656 |
| «{addLabel}» (submits the form) |  |  | `{frozen}` | `testid={testPrefix}-agregar` | PickPeople · l.663 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | checkbox | disabled: `{frozen}` |  | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` | `testid={testPrefix}-elegir` | PickPeople · l.550 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{add}` |  | PickPeople · l.593 |

**Browser confirm()** (1)

| Question | When | Where |
|---|---|---|
| «¿Agregar a {formatCount(ids.length)} {peopleWord(ids.length)}? / Vas a agregar {formatCount(ids.length)} {peopleWord(ids.length)} a {formatCount(lists)} {listWord(lists)}. Todavía no existe una pantalla para quitar personas de una lista. ¿Continuar? / Sí, agregar / No, volver» | `ids.length > setup.limits.confirmAbove` | add · l.357 |

**Messages set on the page** (5)

| Text | Set by | When | Where |
|---|---|---|---|
| «Algo falló. Inténtalo de nuevo en un momento.» | `setSetupError` | `!(answer.status === 200 && isSetupAnswer(answer.body))` | PickPeople · l.191 |
| «Marca al menos una persona.» | `setError` | `picked.size === 0` | add · l.333 |
| «Elige al menos una lista.» | `setError` | `listIds.length === 0` | add · l.334 |
| «No se pudo preparar el envío por grupos: {setupError} Recarga la página. / La pantalla todavía se está preparando. Inténtalo de nuevo en un momento.» | `setError` | `!setup` | add · l.343 |
| «Espera a que termine de reunir a las personas, o quita las marcas.» | `setError` | `collecting` | add · l.353 |

**Draws nothing when** (2)

| Condition | Where |
|---|---|
| `!current` | PickPeople · l.187 |
| `!isCurrent()` | PickPeople · l.207 |

**Pieces placed here, with the texts and settings handed to them** (31)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AddResult` |  | `finished` |  | PickPeople · l.391 |
| `SearchInput` |  |  | `testid={testPrefix}-buscar` | PickPeople · l.409 |
| `PeopleFilters` |  | `setup` |  | PickPeople · l.422 |
| `Notice` | tone: error · title: No se pudieron cargar los filtros. | `setupError` | `testid={testPrefix}-filtros-error` | PickPeople · l.426 |
| `Notice` | tone: error · title: No se pudo marcar a todas las personas encontradas. | `collectFailure` | `testid={testPrefix}-reuniendo-error` | PickPeople · l.452 |
| `Notice` | tone: error · title: No se pudo cargar la lista. | `loadError` |  | PickPeople · l.472 |
| `LoadingBlock` | label: Cargando | `!(loadError) && !result` |  | PickPeople · l.476 |
| `Pager` |  | `!(loadError) && !(!result) && result.items.length === 0 && (result.page > 1 \|\| result.total > result.pageSize)` | `testid={testPrefix}-paginas` | PickPeople · l.487 |
| `EmptyState` |  | `!(loadError) && !(!result) && result.items.length === 0 && (!(result.page > 1 \|\| result.total > result.pageSize))` |  | PickPeople · l.497 |
| `PageTickBox` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` · hidden by its class (`hidden`); another control opens it or it is for screen readers | `testid={testPrefix}-todos-pagina-movil` | PickPeople · l.504 |
| `Table` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.513 |
| `Pager` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` | `testid={testPrefix}-paginas` | PickPeople · l.517 |
| `TableHead` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.527 |
| `TableRow` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.528 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.529 |
| `PageTickBox` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` | `testid={testPrefix}-todos-pagina` | PickPeople · l.532 |
| `TableHeaderCell` |  | `!(loadError) && !(!result) && !(result.items.length === 0) && each columns` |  | PickPeople · l.542 |
| `TableBody` |  | `!(loadError) && !(!result) && !(result.items.length === 0)` |  | PickPeople · l.546 |
| `TableRow` |  | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` | `testid={testPrefix}-fila` | PickPeople · l.548 |
| `TableCell` | label: Elegir | `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items` |  | PickPeople · l.549 |
| `TableCell` |  | `!(!result) && !(result.items.length === 0) && each result.items && each columns` |  | PickPeople · l.559 |
| `Notice` | tone: warning · title: Se detuvo: se procesaron {formatCount(stopped.done)} de {formatCount(stopped.total)} {peopleWord(stopped.total)}. | `stopped` |  | PickPeople · l.578 |
| `AddResult` |  | `stopped && stopped.totals.asked > 0` |  | PickPeople · l.586 |
| `Card` |  |  |  | PickPeople · l.591 |
| `CardBody` |  |  |  | PickPeople · l.592 |
| `Notice` | tone: warning · title: Son demasiadas personas para una vez. | `overCeiling && ceiling !== null` | `testid={testPrefix}-tope` | PickPeople · l.614 |
| `ListPicker` |  |  |  | PickPeople · l.620 |
| `ReasonFields` |  |  |  | PickPeople · l.629 |
| `Notice` | tone: error · title: No se agregó a nadie. | `error` | `testid={testPrefix}-error` | PickPeople · l.640 |
| `AddProgress` |  | `run` | `testid={testPrefix}-progreso` | PickPeople · l.644 |
| `Notice` | tone: warning · title: Se detuvo: se procesaron {formatCount(run.done)} de {formatCount(run.total)} {peopleWord(run.total)}. | `run?.stop` |  | PickPeople · l.647 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `addLabel` | «Agregar {formatCount(picked.size)} {peopleWord(picked.size)} a {formatCount(listIds.length)} {listWord(listIds.length)} / Agregar a las listas» | PickPeople · l.400 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Un grupo de {formatCount(run.stop.size)} {peopleWord(run.stop.size)} no se agregó: {run.stop.message} Si continúas, se vuelve a enviar ese grupo y luego los demás.» | PickPeople · l.650 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (12)

| Kind | What | Where |
|---|---|---|
| focus | `ceilingNotice.current.focus()` | add · l.350 |
| role | `role=status aria-live=polite` | PickPeople · l.448 |
| mark | `testid={testPrefix}-reuniendo` | PickPeople · l.448 |
| mark | `testid={testPrefix}-pagina-vacia` | PickPeople · l.482 |
| mark | `testid={testPrefix}-todos-pagina-movil-caja` | PickPeople · l.503 |
| mark | `testid={testPrefix}-todos-pagina-caja` | PickPeople · l.531 |
| mark | `testid={testPrefix}-ocultas` | PickPeople · l.570 |
| mark | `testid={testPrefix}-hasta-aqui` | PickPeople · l.577 |
| mark | `testid={testPrefix}-elegidas` | PickPeople · l.596 |
| mark | `testid={testPrefix}-permiso-para` | PickPeople · l.623 |
| role | `role=status aria-live=polite` | PickPeople · l.646 |
| mark | `testid={testPrefix}-detenido` | PickPeople · l.646 |

**Values shown from data** (5)

- `{setupError}` — PickPeople · l.426, when `setupError`
- `{loadError}` — PickPeople · l.472, when `loadError`
- `{column.header}` — PickPeople · l.542, when `!(loadError) && !(!result) && !(result.items.length === 0) && each columns`
- `{column.cell(row)}` — PickPeople · l.559, when `!(!result) && !(result.items.length === 0) && each result.items && each columns`
- `{error}` — PickPeople · l.640, when `error`

**Other texts on screen** (10)

- «Reuniendo a las personas… {formatCount(collected ?? 0)} hasta ahora» — PickPeople · l.448
- «{collectFailure.message} Las marcas que ya tenías siguen igual.» — PickPeople · l.453, when `collectFailure`
- «Las personas de esta página no se pueden agregar. Pasa a la página siguiente para ver a las demás. / Las personas de esta página no se pueden agregar, y no hay más páginas. Vuelve a la página anterior.» — PickPeople · l.482, when `!(loadError) && !(!result) && result.items.length === 0 && (result.page > 1 \|\| result.total > result.pageSize)`
- «Elegir a {rowLabel(row)}» — PickPeople · l.551, when `!(loadError) && !(!result) && !(result.items.length === 0) && each result.items`, hidden by its class (`sr-only`); another control opens it or it is for screen readers
- «En esta página hay {formatCount(result.hidden)} persona que no se ofrece / personas que no se ofrecen : {hiddenReason}. / .» — PickPeople · l.570, when `result?.hidden`
- «No se sabe qué pasó con un grupo de {formatCount(stopped.unknown)} {peopleWord(stopped.unknown)}. Las demás no se agregaron. Puedes cambiar las marcas, las listas o el permiso y volver a agregar: quienes ya habían entrado aparecerán como «…» — PickPeople · l.578, when `stopped`
- «Todavía no marcaste a nadie. / Marcaste {formatCount(picked.size)} {peopleWord(picked.size)}.» — PickPeople · l.596
- «Marcaste {formatCount(picked.size)} personas y el máximo por vez es {formatCount(ceiling)}. Acota con los filtros o quita marcas.» — PickPeople · l.614, when `overCeiling && ceiling !== null`
- «Este permiso se registrará para la persona marcada. / Este permiso se registrará para las {formatCount(picked.size)} personas marcadas.» — PickPeople · l.623, when `!reasonPerPerson && picked.size > 0`
- «No se sabe qué pasó con un grupo de {formatCount(run.stop.size)} {peopleWord(run.stop.size)}. Si continúas, quienes ya habían entrado aparecerán como "ya estaban en la lista". / Un grupo de {formatCount(run.stop.size)} {peopleWord(run.stop…» — PickPeople · l.647, when `run?.stop`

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

### components/correos/RichTextEditor.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Buttons** (6)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{children}» · tooltip «{tip ?? label}» · aria «{label}» · also `onMouseDown={(event) => event.preventDefault()}` | `{onPress}` |  | `{disabled}` | `testid={testId}` | ToolButton · l.498 |
| «{RICH_EDITOR_WORDS.linkSet}» | `{setLink}` | `panel === 'link' && !off` |  | `testid={t('correos-texto-enlace-poner')}` | RichToolbar · l.765 |
| «{RICH_EDITOR_WORDS.linkRemove}» | `{removeLink}` | `panel === 'link' && !off && active('link')` |  | `testid={t('correos-texto-enlace-quitar')}` | RichToolbar · l.769 |
| «{RICH_EDITOR_WORDS.cancel}» | `{() => { setPanel(null); setLinkError(null); editor?.commands.focus(); }}` | `panel === 'link' && !off` |  | `testid={t('correos-texto-enlace-cancelar')}` | RichToolbar · l.773 |
| «{entry.label}» · also `onMouseDown={(event) => event.preventDefault()}` | `{() => { run((c) => c.setMark(COLOR_MARK, { key: entry.key })); setPanel(null); }}` | `panel === 'color' && !off && each offered` |  | `testid={t('correos-texto-color-${entry.key}')}` | RichToolbar · l.799 |
| «{RICH_EDITOR_WORDS.noColor}» · also `onMouseDown={(event) => event.preventDefault()}` | `{() => { run((c) => c.unsetMark(COLOR_MARK)); setPanel(null); }}` | `panel === 'color' && !off` |  | `testid={t('correos-texto-color-ninguno')}` | RichToolbar · l.815 |

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «{label} *» | textarea |  |  |  | `testid={testId} id={auto}-campo` | OldTextField · l.212 |
| «{RICH_EDITOR_WORDS.linkField}» | url | also `onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); setLink(); } …}` |  | `panel === 'link' && !off` | `testid={t('correos-texto-enlace-campo')} id={linkPanelId}-campo` | RichToolbar · l.731 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AlignLeft` | aria-hidden: true |  |  | RichToolbar · l.678 |
| `AlignCenter` | aria-hidden: true |  |  | RichToolbar · l.688 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `HEADING_SIZE_RESET` | «[&_h2_[data-correos-size]]:!text-[length:inherit] [&_h3_[data-correos-size]]:!text-[length:inherit]» | l.147 |

**Other texts written in the code (safety net: not tied to an element by the script)** (23)

| Text | Where |
|---|---|
| «Formato del texto» | RICH_EDITOR_WORDS · l.29 |
| «Negrita» | RICH_EDITOR_WORDS · l.30 |
| «Cursiva» | RICH_EDITOR_WORDS · l.31 |
| «Título grande» | RICH_EDITOR_WORDS · l.32 |
| «Título pequeño» | RICH_EDITOR_WORDS · l.33 |
| «Letra pequeña» | RICH_EDITOR_WORDS · l.34 |
| «Letra normal» | RICH_EDITOR_WORDS · l.35 |
| «Letra grande» | RICH_EDITOR_WORDS · l.36 |
| «Alinear a la izquierda» | RICH_EDITOR_WORDS · l.37 |
| «Centrar» | RICH_EDITOR_WORDS · l.38 |
| «Alinear el texto a la izquierda» | RICH_EDITOR_WORDS · l.40 |
| «Centrar el texto» | RICH_EDITOR_WORDS · l.41 |
| «Viñetas» | RICH_EDITOR_WORDS · l.42 |
| «Sin color» | RICH_EDITOR_WORDS · l.45 |
| «Dirección del enlace» | RICH_EDITOR_WORDS · l.46 |
| «Empieza con https://, http:// o mailto:.» | RICH_EDITOR_WORDS · l.47 |
| «Poner enlace» | RICH_EDITOR_WORDS · l.48 |
| «Quitar enlace» | RICH_EDITOR_WORDS · l.49 |
| «Cancelar» | RICH_EDITOR_WORDS · l.50 |
| «Esa dirección no sirve: escribe una dirección completa que empiece con https://, http:// o mailto:.» | RICH_EDITOR_WORDS · l.51 |
| «Ningún color de la marca se lee sobre este fondo.» | RICH_EDITOR_WORDS · l.52 |
| «Este texto se escribió antes del editor nuevo y es más largo de lo que el editor nuevo permite, así que lo ves tal como se escribió, con sus símbolos (**negrita**, [texto](dirección), «- » para una viñeta). Puedes guardar el correo así: se enviará igual que antes. Cuando lo acortes y lo guardes, la…» | RICH_EDITOR_WORDS · l.54 |
| «Lo que pasa del límite:» | RICH_EDITOR_WORDS · l.55 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (20)

| Kind | What | Where |
|---|---|---|
| role | `role=note` | OldTextField · l.208 |
| mark | `testid={testId}-antiguo id={auto}-aviso` | OldTextField · l.208 |
| listener | `element.addEventListener('keydown')` | useTabLeavesList · l.404 |
| mark | `id={auto}-label` | RichSurface · l.438 |
| lookup | `querySelectorAll(button:not([disabled]))` | moveFocus · l.520 |
| focus | `next.focus()` | moveFocus · l.525 |
| focus | `editor.chain().focus()` | run · l.545 |
| focus | `linkInput.current.focus()` | openLink · l.570 |
| focus | `linkInput.current.focus()` | setLink · l.579 |
| focus | `editor.chain().focus()` | setLink · l.584 |
| focus | `editor.chain().focus()` | setLink · l.586 |
| role | `role=toolbar` | RichToolbar · l.600 |
| mark | `testid={t('correos-texto-enlace-panel')} id={auto}-enlace` | RichToolbar · l.727 |
| focus | `editor?.commands.focus()` | RichToolbar · l.748 |
| mark | `id={linkPanelId}-ayuda` | RichToolbar · l.756 |
| role | `role=alert` | RichToolbar · l.760 |
| mark | `testid={t('correos-texto-enlace-error')} id={linkPanelId}-error` | RichToolbar · l.760 |
| focus | `editor?.commands.focus()` | RichToolbar · l.779 |
| role | `role=group` | RichToolbar · l.790 |
| mark | `testid={t('correos-texto-colores')} id={auto}-color` | RichToolbar · l.790 |

**Values shown from data** (8)

- `{RICH_EDITOR_WORDS.oldTooLong} {RICH_EDITOR_WORDS.oldTooLon…} {why}` — OldTextField · l.208
- `{help}` — OldTextField · l.224, when `help`
- `{error}` — OldTextField · l.229, when `error`
- `{help}` — RichSurface · l.451, when `help`
- `{error}` — RichSurface · l.456, when `error`
- `{RICH_EDITOR_WORDS.linkHelp}` — RichToolbar · l.756, when `panel === 'link' && !off`
- `{linkError}` — RichToolbar · l.760, when `panel === 'link' && !off && linkError`
- `{RICH_EDITOR_WORDS.noColors}` — RichToolbar · l.797, when `panel === 'color' && !off && offered.length === 0`

**Other texts on screen** (11)

- «{label} *» (label) — OldTextField · l.200
- «N» — RichToolbar · l.608
- «K» — RichToolbar · l.613
- «T1» — RichToolbar · l.624
- «T2» — RichToolbar · l.633
- «A» — RichToolbar · l.644
- «A» — RichToolbar · l.655
- «A» — RichToolbar · l.666
- «Enlace» — RichToolbar · l.704
- «Color» — RichToolbar · l.717
- «{RICH_EDITOR_WORDS.linkField}» (label) — RichToolbar · l.728, when `panel === 'link' && !off`

### components/correos/StartingDesignPicker.tsx

Used by: `/admin/correos/campanas/nueva`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Elige cómo empezar» | h2 |  | StartingDesignPicker · l.40 |

**Other things that react to a click** (1)

| Element | Text | Does | Shown when | Where |
|---|---|---|---|---|
| `Card` | «{design.name} {design.description}» | `{() => choose(design)}` | `each designs` | StartingDesignPicker · l.56 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` | tone: neutral · title: Los diseños con imágenes no están disponibles ahora. | `options === null` |  | StartingDesignPicker · l.48 |
| `Card` |  | `each designs` | `testid={DESIGN_TEST_IDS[design.key]}` | StartingDesignPicker · l.56 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=correos-disenos` | StartingDesignPicker · l.39 |
| role | `role=list` | StartingDesignPicker · l.53 |

**Values shown from data** (2)

- `{design.name}` — StartingDesignPicker · l.59, when `each designs`
- `{design.description}` — StartingDesignPicker · l.60, when `each designs`

**Other texts on screen** (2)

- «Cada diseño trae bloques con textos e imágenes de muestra que luego cambias. Nada se guarda hasta que guardes la campaña.» — StartingDesignPicker · l.44
- «No se pudo leer la dirección del sitio, que las imágenes necesitan.» — StartingDesignPicker · l.49, when `options === null`

### components/correos/TestAddress.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas/nueva`, `/admin/correos/vista-previa`

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «{TEST_ADDRESS_WORDS.label}» | email | «{TEST_ADDRESS_WORDS.placeholder}» · disabled: `{disabled}` · also `onKeyDown={(event) => { if (event.key !== 'Enter') return; // Never the surrounding form's…}` |  |  | `testid={testId}` | TestAddressField · l.270 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `event.key !== 'Enter'` | TestAddressField · l.282 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` |  |  | `testid={testId}` | TestResult · l.303 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (7)

| Name | Texts | Where |
|---|---|---|
| `TEST_ADDRESS_WORDS` | «Enviar la prueba a», «Una prueba es un solo mensaje, a esta única dirección, con «[PRUEBA]» en el asunto.», «Prueba enviada.», «No se envió la prueba.», «Escribe la dirección a la que quieres enviar la prueba.», «Escribe una sola dirección de correo válida, sin nombre ni otras direcciones.», «Esa dirección está dada de baja o bloqueada en Correos: no se le envían correos, tampoco pruebas.», «En esta instalación la prueba solo puede ir a tu propia dirección. Escribe tu dirección o déjala como estaba.», «El envío de correos no está configurado en este ambiente.», «No se pudo enviar la prueba. Inténtalo de nuevo en un momento.», «Tu cuenta no tiene una dirección de correo registrada.», «El correo tiene algo que no es válido. Revísalo y vuelve a intentarlo.», «Tu sesión terminó. Vuelve a iniciar sesión.», «Solo un administrador puede enviar la prueba.», «No hay conexión. Revisa tu internet e inténtalo de nuevo.», «Los cambios se guardaron.» | l.28 |
| `words` | «un minuto / unos {minutes} minutos» | waitSentence · l.53 |
| `where` | «a {to}» | describeTestAnswer · l.160 |
| `text` | «Enviamos la versión {version}{where}. Revisa esa bandeja de entrada. / La enviamos{where}. Revisa esa bandeja de entrada.» | describeTestAnswer · l.161 |
| `waitSentence()` | «Ya enviaste 20 pruebas en la última hora. Podrás enviar otra en {words}.» | waitSentence · l.54 |
| `sentTitle()` | «Prueba de la versión {version} enviada.» | sentTitle · l.129 |
| `notSentTitle()` | «No se envió la prueba de la versión {version}.» | notSentTitle · l.133 |

**Other texts written in the code (safety net: not tied to an element by the script)** (3)

| Text | Where |
|---|---|
| «Ya enviaste 20 pruebas en la última hora. Podrás enviar otra en {words}.» | waitSentence · l.54 |
| «Prueba de la versión {version} enviada.» | sentTitle · l.129 |
| «No se envió la prueba de la versión {version}.» | notSentTitle · l.133 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| storage | `localStorage: {rememberedKey(adminId)}` | readRemembered · l.67 |
| mark | `testid={testId}-bloque` | TestAddressField · l.265 |
| mark | `testid={testId}-ayuda id={id}-ayuda` | TestAddressField · l.292 |

**Values shown from data** (3)

- `{children}` — TestAddressField · l.290, when `children`
- `{TEST_ADDRESS_WORDS.help} {note}` — TestAddressField · l.292
- `{outcome.text}` — TestResult · l.303

**Other texts on screen** (1)

- «{TEST_ADDRESS_WORDS.label}» (label) — TestAddressField · l.266

### components/correos/api.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `failureText()` | «Tu sesión terminó. Vuelve a iniciar sesión.», «Solo un administrador puede hacer esto.», «No hay conexión. Revisa tu internet e inténtalo de nuevo.», «Algo falló. Inténtalo de nuevo en un momento.» | failureText · l.51 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «Tu sesión terminó. Vuelve a iniciar sesión.» | failureText · l.51 |
| «Solo un administrador puede hacer esto.» | failureText · l.52 |
| «No hay conexión. Revisa tu internet e inténtalo de nuevo.» | failureText · l.53 |
| «Algo falló. Inténtalo de nuevo en un momento.» | failureText · l.54 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| timer | `setTimeout(…, init.timeoutMs)` | callApi · l.21 |
| listener | `signal.addEventListener('abort')` | callApi · l.28 |

### components/correos/campaign-screens.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/limite-diario`

**Texts kept in lists and helpers in the code (labels, options, status names)** (27)

| Name | Texts | Where |
|---|---|---|
| `STATE_WORDS` | «Borrador», «Programada», «Enviándose», «Enviada», «Enviada con errores», «Detenida», «Cancelada» | l.21 |
| `TAB_LABELS` | «Contenido», «Vista previa», «Listas y envío», «Progreso», «Informe» | l.73 |
| `TIME_MESSAGES` | «Escribe una fecha y una hora válidas.», «Esa hora no existe en Chile ese día por el cambio de horario. Elige otra hora.», «Elige una fecha y hora que todavía no hayan pasado.» | l.126 |
| `BLOCK_KIND_WORDS` | «Texto», «Imagen», «Botón», «Dos columnas», «Línea divisoria», «Espacio», «Imagen de cabecera», «Recuadro destacado» | l.368 |
| `VERSION_B_BLOCK_PREFIX` | «Versión B:» | l.399 |
| `UNSCHEDULED_NOTICE` | «Se quitó la programación.», «Las listas de esta campaña programada cambiaron, así que ya no saldrá a la hora que tenía y volvió a ser un borrador. Para que se envíe, vuelve a programarla o…» | l.512 |
| `SKIP_REASON_WORDS` | «Se borraron sus datos», «Su dirección está bloqueada (rebote, spam o a mano)», «Se dio de baja de todos los correos», «Ya no está en ninguna de las listas elegidas», «Las reglas de envío no permiten escribir a esa dirección» | l.612 |
| `UNKNOWN_EXPLANATION` | «No sabemos si estos correos llegaron: el servicio de correo no confirmó la entrega a tiempo. No se vuelven a enviar.» | l.620 |
| `LIMIT_INVALID` | «Escribe un número entero entre 1 y 1.000.000.» | l.697 |
| `AB_MESSAGES` | «Escribe el asunto de la versión B: con la prueba A/B activada es obligatorio.», «Escribe un número entero entre {AB_SHARE.min} y {AB_SHARE.max}.», «Escribe un número entero de horas entre {AB_WAIT_HOURS.min} y {AB_WAIT_HOURS.max}.», «Estas listas tienen muy pocas personas para una prueba A/B.», «Esta campaña ya está programada. Para agregar una prueba A/B, cancela primero la programación.», «Al guardar se eliminará la versión B (su asunto y su contenido). Esta acción no se puede deshacer.» | l.709 |
| `receive` | «recibe / reciben» | abtestGroupsSentence · l.752 |
| `wait` | «espera / esperan» | abtestGroupsSentence · l.753 |
| `AB_REPORT_HINT` | «Con tan pocas personas por versión, este resultado es solo una orientación.» | l.769 |
| `UNKNOWN_PICKER` | «una persona administradora» | l.777 |
| `stateWord()` | «Cancelada: no había nadie a quien enviar» | stateWord · l.43 |
| `campaignWhen()` | «Programada para el {formatChileDateTime(campaig…}», «Empezó el {formatChileDateTime(campaig…}», «Terminó el {formatChileDateTime(campaig…}», «Detenida el {formatChileDateTime(campaig…}», «Cancelada el {formatChileDateTime(campaig…}», «Editada el {formatChileDateTime(campaig…}» | campaignWhen · l.193 |
| `sendBlockedReason()` | «Elige al menos una lista para poder enviar.», «Estamos contando a cuántas personas les llegaría.», «Con las listas elegidas no hay nadie a quien escribir ahora. Elige otra lista.» | sendBlockedReason · l.501 |
| `peopleSentence()` | «Se enviará a {countPeople(people)}» | peopleSentence · l.519 |
| `hoursWord()` | «1 hora / {formatWhole(hours)} horas» | hoursWord · l.728 |
| `abtestPlanSentence()` | «El {share} % recibe la versión A y otro {share} % la versión B. {hoursWord(waitHours)} después del último correo de prueba, la versión con más clics se envía sola al resto.» | abtestPlanSentence · l.733 |
| `abtestGroupsSentence()` | «Prueba A/B: {countPeople(perVersion)} {receive} la versión A, {countPeople(perVersion)} la versión B y {countPeople(rest)} {wait} la versión ganadora.» | abtestGroupsSentence · l.754 |
| `abtestSizeHint()` | «Con {countPeople(perVersion)} por versión, el resultado de la prueba será solo una orientación.» | abtestSizeHint · l.765 |
| `otherVersion()` | «B / A» | otherVersion · l.780 |
| `winnerSentence()` | «Ganó la versión {winner}, por clics.», «Ganó la versión {winner}: {percent(n[winner].clicked, …} de clics frente a {percent(n[other].clicked, n…}.», «Hubo muy pocos clics para decidir, así que decidieron las aperturas: ganó la versión {winner}.», «Hubo muy pocos clics para decidir (menos de 10 en cada versión), así que decidieron las aperturas: ganó la versión {winner}, con {percent(n[winner].opened, n…} de aperturas frente a {percent(n[other].opened, n[…}.», «Empate: se envió la versión {winner}.», «No hubo datos para comparar: se envió la versión {winner}.», «La versión {winner} fue elegida a mano por {name}, el {formatChileDateTime(abtest.…}.», «Ganó la versión {winner}.» | winnerSentence · l.791 |
| `noDecisionSentence()` | «Los correos de prueba se están enviando. La versión ganadora se elige después de la espera.», «La prueba terminó y se espera el resultado: la versión ganadora se elige el {formatChileDateTime(abtest.…} (hora de Chile).», «La campaña se detuvo antes de elegir una versión ganadora: no se eligió ninguna.», «La campaña terminó sin elegir una versión ganadora.» | noDecisionSentence · l.812 |
| `phaseSentence()` | «La prueba se está enviando: el {abtest.share} % recibe la versión A y otro {abtest.share} % la versión B.», «La prueba terminó. Se espera el resultado antes de enviar al resto.», «Decidida: el resto recibe la versión {abtest.winner}.» | phaseSentence · l.824 |
| `pickRefusalSentence()` | «Esta prueba ya tiene una versión ganadora: la versión {winner}. No se puede elegir otra. / Esta prueba ya tiene una versión ganadora. No se puede elegir otra.», «Esta campaña se detuvo: ya no se elige una versión ganadora.», «La versión ganadora se puede elegir solo cuando la campaña ya empezó a enviarse.», «Esta campaña ya terminó: ya no se elige una versión ganadora.», «Esta campaña no tiene prueba A/B.», «Elige la versión A o la versión B.», «No encontramos esa campaña.» | pickRefusalSentence · l.840 |

**Other texts written in the code (safety net: not tied to an element by the script)** (54)

| Text | Where |
|---|---|
| «Cancelada: no había nadie a quien enviar» | stateWord · l.43 |
| «Estado desconocido» | stateWord · l.44 |
| «{date.trim()}T{time.trim()}:00{sign}{pad(Math.floor(abs / 60))}:{pad(abs % 60)}» | chileTimeToInstant · l.161 |
| «Programada para el {formatChileDateTime(campaig…}» | campaignWhen · l.193 |
| «Empezó el {formatChileDateTime(campaig…}» | campaignWhen · l.195 |
| «Terminó el {formatChileDateTime(campaig…}» | campaignWhen · l.198 |
| «Detenida el {formatChileDateTime(campaig…}» | campaignWhen · l.200 |
| «Cancelada el {formatChileDateTime(campaig…}» | campaignWhen · l.202 |
| «Editada el {formatChileDateTime(campaig…}» | campaignWhen · l.204 |
| «Elige al menos una lista para poder enviar.» | sendBlockedReason · l.501 |
| «Estamos contando a cuántas personas les llegaría.» | sendBlockedReason · l.502 |
| «Con las listas elegidas no hay nadie a quien escribir ahora. Elige otra lista.» | sendBlockedReason · l.503 |
| «Las listas de esta campaña programada cambiaron, así que ya no saldrá a la hora que tenía y volvió a ser un borrador. Para que se envíe, vuelve a programarla o envíala ahora.» | UNSCHEDULED_NOTICE · l.514 |
| «Se enviará a {countPeople(people)}» | peopleSentence · l.519 |
| «Enviados» | reportRows · l.640 |
| «Entregados» | reportRows · l.641 |
| «Aperturas (aproximado)» | reportRows · l.642 |
| «Aproximado: algunos programas de correo abren o bloquean las imágenes por su cuenta.» | reportRows · l.642 |
| «Clics» | reportRows · l.643 |
| «Rebotes» | reportRows · l.644 |
| «Marcados como spam» | reportRows · l.645 |
| «Bajas» | reportRows · l.646 |
| «Omitidos» | reportRows · l.647 |
| «Resultado desconocido» | reportRows · l.648 |
| «No enviados (se detuvo el envío)» | reportRows · l.649 |
| «Fallidos» | reportRows · l.650 |
| «Esperando» | progressRows · l.668 |
| «Saliendo ahora» | progressRows · l.669 |
| «El {share} % recibe la versión A y otro {share} % la versión B. {hoursWord(waitHours)} después del último correo de prueba, la versión con más clics se envía sola al resto.» | abtestPlanSentence · l.733 |
| «Prueba A/B: {countPeople(perVersion)} {receive} la versión A, {countPeople(perVersion)} la versión B y {countPeople(rest)} {wait} la versión ganadora.» | abtestGroupsSentence · l.754 |
| «Con {countPeople(perVersion)} por versión, el resultado de la prueba será solo una orientación.» | abtestSizeHint · l.765 |
| «Ganó la versión {winner}, por clics.» | winnerSentence · l.791 |
| «Ganó la versión {winner}: {percent(n[winner].clicked, …} de clics frente a {percent(n[other].clicked, n…}.» | winnerSentence · l.792 |
| «Hubo muy pocos clics para decidir, así que decidieron las aperturas: ganó la versión {winner}.» | winnerSentence · l.794 |
| «Hubo muy pocos clics para decidir (menos de 10 en cada versión), así que decidieron las aperturas: ganó la versión {winner}, con {percent(n[winner].opened, n…} de aperturas frente a {percent(n[other].opened, n[…}.» | winnerSentence · l.795 |
| «Empate: se envió la versión {winner}.» | winnerSentence · l.797 |
| «No hubo datos para comparar: se envió la versión {winner}.» | winnerSentence · l.799 |
| «La versión {winner} fue elegida a mano por {name}, el {formatChileDateTime(abtest.…}.» | winnerSentence · l.802 |
| «Ganó la versión {winner}.» | winnerSentence · l.805 |
| «Los correos de prueba se están enviando. La versión ganadora se elige después de la espera.» | noDecisionSentence · l.812 |
| «La prueba terminó y se espera el resultado: la versión ganadora se elige el {formatChileDateTime(abtest.…} (hora de Chile).» | noDecisionSentence · l.814 |
| «La campaña se detuvo antes de elegir una versión ganadora: no se eligió ninguna.» | noDecisionSentence · l.816 |
| «La campaña terminó sin elegir una versión ganadora.» | noDecisionSentence · l.817 |
| «La prueba se está enviando: el {abtest.share} % recibe la versión A y otro {abtest.share} % la versión B.» | phaseSentence · l.824 |
| «La prueba terminó. Se espera el resultado antes de enviar al resto.» | phaseSentence · l.826 |
| «Decidida: el resto recibe la versión {abtest.winner}.» | phaseSentence · l.827 |
| «Esta prueba ya tiene una versión ganadora: la versión {winner}. No se puede elegir otra.» | pickRefusalSentence · l.841 |
| «Esta prueba ya tiene una versión ganadora. No se puede elegir otra.» | pickRefusalSentence · l.842 |
| «Esta campaña se detuvo: ya no se elige una versión ganadora.» | pickRefusalSentence · l.844 |
| «La versión ganadora se puede elegir solo cuando la campaña ya empezó a enviarse.» | pickRefusalSentence · l.846 |
| «Esta campaña ya terminó: ya no se elige una versión ganadora.» | pickRefusalSentence · l.848 |
| «Esta campaña no tiene prueba A/B.» | pickRefusalSentence · l.850 |
| «Elige la versión A o la versión B.» | pickRefusalSentence · l.852 |
| «No encontramos esa campaña.» | pickRefusalSentence · l.854 |

### components/correos/editing-lock.ts

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Moves to another page from code** (1)

| Goes to | How | When | Where |
|---|---|---|---|
| `{address}` | `window.location.assign` |  | to · l.39 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `LOCK_WORDS` | «No sabemos si la campaña se guardó.», «El servidor tardó demasiado en responder: puede que la campaña se haya guardado o que no. Antes de volver a guardar, revisa la lista de campañas: si ya aparece…», «No sabemos si los cambios se guardaron.», «El servidor tardó demasiado en responder. Tus cambios siguen aquí: vuelve a guardar.», «Campaña guardada.», «Abriendo su página…», «Todavía no se puede guardar.», «Espera a que termine de subir la imagen para guardar.», «La imagen tardó demasiado en subir. Inténtalo de nuevo.», «La imagen no se subió porque se estaban guardando los cambios. Vuelve a elegirla.» | l.44 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «El servidor tardó demasiado en responder: puede que la campaña se haya guardado o que no. Antes de volver a guardar, revisa la lista de campañas: si ya aparece, ábrela desde ahí, para no crear otra igual.» | LOCK_WORDS · l.47 |

### components/correos/rich-convert.ts

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `runToDoc()` | «text / text» | runToDoc · l.321 |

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

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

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

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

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

### lib/correos-host/brand.ts

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`, `/admin/correos/vista-previa`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `TEST_ACCOUNT_NOT_SENT_TEXT` | «Tu cuenta está vinculada a un colegio de prueba, y a esas cuentas no les enviamos correos reales.» | l.39 |

**Other texts written in the code (safety net: not tied to an element by the script)** (9)

| Text | Where |
|---|---|
| «Fundación Nueva Educación» | generaBrand · l.47 |
| «Azul» | generaBrand · l.72 |
| «Azul profundo» | generaBrand · l.73 |
| «Dorado» | generaBrand · l.74 |
| «Ocre» | generaBrand · l.75 |
| «Tinta» | generaBrand · l.76 |
| «Papel» | generaBrand · l.77 |
| «Blanco» | generaBrand · l.78 |
| «Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"» | generaBrand · l.81 |

### lib/correos-host/import-sources.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Other texts written in the code (safety net: not tied to an element by the script)** (2)

| Text | Where |
|---|---|
| «Usuarios de la plataforma» | CORREOS_IMPORT_SOURCES · l.19 |
| «Interesados en pasantías» | CORREOS_IMPORT_SOURCES · l.20 |

### lib/correos-host/page-guard.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas`, `/admin/correos/campanas/nueva`, `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/limite-diario`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios`, `/admin/correos/vista-previa`

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login?next=[*]` | `server redirect` | `!viewer` | correosAdminPage · l.37 |
| `{forcedChangeRedirectPath(verdict)}` | `server redirect` | `verdict !== 'allowed'` | correosAdminPage · l.42 |
| `/dashboard` | `server redirect` | `!(await isGlobalAdmin(service, viewer.id))` | correosAdminPage · l.45 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `if (!(await isGlobalAdmin(service, viewer.id))) { return { redirect: { destination: '/dashboard', permanent: false } }; }` | correosAdminPage · l.44 |

### lib/correos-host/people.ts

Used by: `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `PEOPLE` | «Agregar usuarios de la plataforma», «Usuarios de la plataforma», «Agrega a personas del equipo y de los colegios que tienen un rol activo. Se copian su nombre y su correo tal como están hoy.», «Buscar usuarios por correo o nombre», «Solo aparecen usuarios con un rol activo y un correo válido.», «no tienen un correo válido o están vinculadas a un colegio de prueba», «Nombre», «Correo» | l.13 |

### lib/correos-host/staff.ts

Used by: `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `STAFF_SELECT` | «id, first_name, last_name, name, email, user_roles!user_roles_user_id_fkey!inner(id)» | l.53 |
| `STAFF_SOURCE` | «No se pudo leer la lista de usuarios. Inténtalo de nuevo en un momento.» | l.216 |

**Other texts written in the code (safety net: not tied to an element by the script)** (3)

| Text | Where |
|---|---|
| «Colegio {id}» | schoolOptions · l.100 |
| «Colegio» | STAFF_FILTERS · l.112 |
| «Rol» | STAFF_FILTERS · l.113 |

**Reads and writes the database directly:** `table:profiles` (select), `table:schools` (select)

### lib/correos/address.ts

Used by: `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `quotedValue()` | «"{value.replace(/[\\"]/g, (ch…}"» | quotedValue · l.121 |

### lib/correos/blocks.ts

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «línea divisoria» | BLOCK_KIND_NAMES · l.30 |

### lib/correos/designs.ts

Used by: `/admin/correos/campanas/nueva`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `STARTING_DESIGNS` | «Boletín», «Una imagen de cabecera, una introducción y tres noticias con imagen, para un resumen de novedades.», «Invitación», «Un evento con la fecha y el lugar en un recuadro destacado, y un botón.», «Comunicado», «Un título y algunos párrafos de texto, sin imágenes, para un aviso o un mensaje formal.», «En blanco», «Un correo vacío para armarlo bloque por bloque.» | l.176 |

**Other texts written in the code (safety net: not tied to an element by the script)** (20)

| Text | Where |
|---|---|
| «Imagen de muestra de la noticia: formas grises.» | newsItem · l.73 |
| «Título de la noticia» | newsItem · l.78 |
| «Escribe aquí el texto de tu noticia.» | newsItem · l.78 |
| «Imagen de muestra: formas grises sobre un fondo claro.» | newsletter · l.90 |
| «Título del boletín» | newsletter · l.97 |
| «Escribe aquí una introducción breve: qué trae este número y por qué vale la pena leerlo.» | newsletter · l.98 |
| «Ver más novedades» | newsletter · l.107 |
| «Nombre del evento» | invitation · l.123 |
| «Escribe aquí una invitación breve: de qué se trata, a quién está dirigido y por qué vale la pena asistir.» | invitation · l.124 |
| «Fecha:» | invitation · l.133 |
| «día, mes y hora» | invitation · l.133 |
| «Lugar:» | invitation · l.133 |
| «dirección del evento» | invitation · l.133 |
| «Más información» | invitation · l.136 |
| «Título del comunicado» | announcement · l.152 |
| «Escribe aquí el mensaje principal en pocas líneas.» | announcement · l.153 |
| «Agrega en este párrafo los detalles que quien lee necesita conocer: qué cambia, desde cuándo y qué debe hacer.» | announcement · l.154 |
| «Si hace falta, usa un párrafo más para las preguntas frecuentes o para dónde pedir ayuda.» | announcement · l.155 |
| «Escribe aquí un saludo de cierre.» | announcement · l.165 |
| «Nombre y cargo de quien firma» | announcement · l.165 |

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

### lib/correos/limits.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Other texts written in the code (safety net: not tied to an element by the script)** (2)

| Text | Where |
|---|---|
| «Gmail mostrará este correo cortado» | GMAIL_CLIP_MESSAGES · l.79 |
| «Gmail esconde el final de los correos largos detrás de un enlace; acorta el texto o quita algunos bloques.» | GMAIL_CLIP_MESSAGES · l.80 |

### lib/correos/people-screen.ts

Used by: `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `FROM_RECORD_HELP` | «La fecha y la versión del aviso de privacidad se toman del registro de cada persona. Quien no las tenga registradas no se agrega.» | l.77 |

### lib/correos/reason.ts

Used by: `/admin/correos/contactos/[id]`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/pasantias`, `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `LEGAL_BASIS_LABELS` | «Dio su consentimiento en un formulario», «Tiene una relación de trabajo con nosotros», «Lo verificamos a mano con la persona» | l.13 |
| `REASON_MESSAGES` | «Elige de dónde viene el permiso para escribirles. No hay una opción marcada de antemano.», «Ese motivo no corresponde a esta forma de agregar personas.», «Escribe una nota sobre el permiso: cómo y cuándo lo dieron.», «La nota puede tener hasta {MAX_NOTE_LENGTH} caracteres.», «Indica la versión del aviso de privacidad que aceptaron en el formulario.», «La versión del aviso puede tener hasta {MAX_NOTICE_VERSION_LENGTH} caracteres.» | l.31 |

### lib/correos/template.tsx

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{label}» |  |  |  |  | ButtonTable · l.442 |

**Links** (4)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «[icon InlineParts]» | `{part.href}` | `each parts` |  | InlineParts · l.190 |
| «{runs}» | `{piece.href}` (new tab) | `each richPieces(content)` |  | RichInlineView · l.254 |
| «{picture}» | `{href}` | `href` |  | PictureBlockView · l.422 |
| «{picture}» | `{href}` (new tab) | `href` |  | SizedPicture · l.621 |

**Draws nothing when** (11)

| Condition | Where |
|---|---|
| `!node \|\| typeof node !== 'object'` | RichBodyView · l.283 |
| `node.type !== 'paragraph' && node.type !== 'heading'` | RichBodyView · l.296 |
| `!src` | PictureBlockView · l.410 |
| `!href \|\| !label?.trim()` | ButtonBlockView · l.481 |
| `!colors` | ColoredTextBlockView · l.519 |
| `!href \|\| !label?.trim() \|\| !colors` | ColoredButtonBlockView · l.532 |
| `!colors` | HighlightBlockView · l.559 |
| `!pixels` | SpacerBlockView · l.595 |
| `!src` | SizedPicture · l.614 |
| `background !== null && !there` | ColumnsBlockView · l.707 |
| `!src` | HeaderPictureView · l.760 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ColoredBox` | padding: 20px |  |  | ColoredButtonBlockView · l.536 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (7)

| Name | Texts | Where |
|---|---|---|
| `LIST_LINK_WORDS` | «Darse de baja», «Preferencias de correo», «Unsubscribe», «Email preferences» | l.51 |
| `RICH_MARGINS` | «0 0 16px 0», «0 0 8px 0», «0 0 0 24px», «0 0 4px 0» | l.214 |
| `Tag` | «h3 / h2» | RichBodyView · l.306 |
| `BOX_PADDING` | «20px 20px 4px 20px» | l.508 |
| `PAGE_PADDING` | «24px 0» | l.831 |
| `LIST_LINKS_MARGIN` | «12px 0 0 0» | l.858 |
| `alignOf()` | «center / left» | alignOf · l.264 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| role | `role=presentation` | ButtonTable · l.438 |

**Values shown from data** (11)

- `{part.value}` — InlineParts · l.181, when `each parts && part.type === 'text'`
- `{out}` — RichRunView · l.234, when `run.italic === true`
- `{out}` — RichRunView · l.235, when `run.bold === true`
- `{out}` — RichRunView · l.236, when `color \|\| size`
- `{runs}` — RichInlineView · l.250, when `each richPieces(content) && !piece.href`
- `{inner}` — RichBodyView · l.308, when `each nodes && node.type === 'heading'`
- `{inner}` — RichBodyView · l.318, when `each nodes`
- `{title.trim()}` — TextContent · l.360, when `title?.trim()`
- `{children}` — ColoredBox · l.498
- `{picture}` — ColumnSideView · l.661, when `side?.picture && isPlainObjectValue(side.picture)`
- `{sides}` — ColumnsBlockView · l.747, when `there`

### lib/correos/validate.ts

Used by: `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `unknownShape` | «{name} tiene un formato que no se reconoce.» | validateRichBody · l.91 |

**Other texts written in the code (safety net: not tied to an element by the script)** (11)

| Text | Where |
|---|---|
| «{name} tiene más de {formatWhole(MAX_RICH_NODES)} párrafos, títulos o listas.» | validateRichBody · l.96 |
| «{name} tiene un párrafo, título o punto sin texto reconocible.» | validateRichBody · l.101 |
| «{name} tiene más de {formatWhole(MAX_RICH_RUNS)} trozos de texto.» | validateRichBody · l.102 |
| «{name} tiene un salto de línea escrito dentro del texto.» | validateRichBody · l.113 |
| «{name} tiene un tamaño de letra que no se reconoce.» | validateRichBody · l.120 |
| «{name} tiene un título con tamaño de letra; los títulos tienen su propio tamaño.» | validateRichBody · l.121 |
| «{name} tiene un enlace de más de {formatWhole(MAX_RICH_LINK_L…} caracteres.» | validateRichBody · l.128 |
| «{name} usa un color que no está en la lista de colores de la marca.» | validateRichBody · l.134 |
| «{name} tiene una lista de más de {formatWhole(MAX_RICH_LIST_I…} puntos.» | validateRichBody · l.152 |
| «{name} tiene una alineación que no se reconoce.» | validateRichBody · l.159 |
| «{name} tiene un título de un tamaño que no se reconoce.» | validateRichBody · l.160 |

### lib/email/outbound-policy.ts

Used by: `/admin/correos/usuarios`

**Reads and writes the database directly:** `table:profiles` (select), `table:schools` (select), `table:user_roles` (select)

### lib/legal/privacy-notice.ts

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `LEGAL_IDENTITY` | «Fundación Nueva Educación», «Fundación Instituto Relacional», «RUT 65.166.503-5», «Carlos Silva Vildósola 10448», «La Reina, Santiago», «Chile» | l.46 |

### lib/signups.ts

Used by: `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `ROLE_LABEL_BY_TYPE` | «Admin», «Consultor», «Equipo Directivo», «Líder Generación», «Líder Comunidad», «Community Manager», «Docente», «Supervisor de Red», «Encargado Licitación» | l.313 |

### lib/types/tenant-kind.ts

Used by: `/admin/correos/usuarios`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `SCHOOL_TENANT_CONTROLS_SELECT` | «id, tenant_kind, internal_zoom_testing_enabled» | l.57 |

### lib/utils/app-url.ts

Used by: `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva`

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «No se puede resolver la URL pública de la aplicación en producción. / Configure NEXT_PUBLIC_BASE_URL (o NEXT_PUBLIC_SITE_URL / NEXT_PUBLIC_APP_URL) / con una URL http(s) válida. El encabezado Host no se usa en producción / porque lo controla el cliente.» | `throw (shown by whoever catches it)` | `isProduction()` | getAppBaseUrl · l.97 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `protocol` | «http / https» | getAppBaseUrl · l.113 |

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
| `/api/admin/correos/campanas/[id]/enviar` | `pages/api/admin/correos/campanas/[id]/enviar.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/rich-text-routes.test.ts`, `__tests__/correos/routes-access.test.ts` |
| `/api/admin/correos/campanas/[id]/ganador` | `pages/api/admin/correos/campanas/[id]/ganador.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/routes-access.test.ts` |
| `/api/admin/correos/campanas/[id]/imagen` | `pages/api/admin/correos/campanas/[id]/imagen.ts` |  | **no screen** | `__tests__/correos/campaign-routes.test.ts` |
| `/api/admin/correos/campanas/[id]` | `pages/api/admin/correos/campanas/[id]/index.ts` |  | `/admin/correos/campanas/[id]`, `/admin/correos/campanas/[id]/envio`, `/admin/correos/campanas/[id]/informe`, `/admin/correos/campanas/[id]/progreso`, `/admin/correos/campanas/[id]/vista-previa`, `/admin/correos/campanas/nueva` | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/design-picker-r8.test.tsx` +9 |
| `/api/admin/correos/campanas/[id]/informe` | `pages/api/admin/correos/campanas/[id]/informe.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/routes-access.test.ts`, `tests/e2e/correos-campanas.spec.ts` |
| `/api/admin/correos/campanas/[id]/programar` | `pages/api/admin/correos/campanas/[id]/programar.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/rich-text-routes.test.ts` |
| `/api/admin/correos/campanas/[id]/prueba` | `pages/api/admin/correos/campanas/[id]/prueba.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/rich-text-routes.test.ts`, `__tests__/correos/routes-access.test.ts` |
| `/api/admin/correos/campanas/[id]/vista-previa` | `pages/api/admin/correos/campanas/[id]/vista-previa.ts` |  | **no screen** | `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/rich-text-routes.test.ts`, `__tests__/correos/routes-access.test.ts` +1 |
| `/api/admin/correos/campanas/destinatarios` | `pages/api/admin/correos/campanas/destinatarios.ts` |  | `/admin/correos/campanas/[id]/envio` | `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/envio-gmail-r8.test.tsx`, `pages/admin/correos/campanas/[id]/envio.tsx` |
| `/api/admin/correos/campanas` | `pages/api/admin/correos/campanas/index.ts` |  | `/admin/correos/campanas`, `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva` | `__tests__/correos/arrastrar-r9.test.tsx`, `__tests__/correos/campaign-routes-abtest.test.ts`, `__tests__/correos/campaign-routes.test.ts`, `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx` +8 |
| `/api/admin/correos/campanas/vista-previa-viva` | `pages/api/admin/correos/campanas/vista-previa-viva.ts` |  | `/admin/correos/campanas/[id]`, `/admin/correos/campanas/nueva` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/vista-previa-viva.test.ts`, `components/correos/LiveEmail.tsx` |
| `/api/admin/correos/contactos/[id]` | `pages/api/admin/correos/contactos/[id].ts` |  | `/admin/correos/contactos/[id]` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/contactos/[id].tsx` |
| `/api/admin/correos/contactos/borrar` | `pages/api/admin/correos/contactos/borrar.ts` |  | `/admin/correos/contactos/[id]` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/contactos/[id].tsx`, `tests/e2e/correos-listas-contactos.spec.ts` |
| `/api/admin/correos/contactos` | `pages/api/admin/correos/contactos/index.ts` |  | `/admin/correos/contactos` | `pages/admin/correos/contactos/index.tsx`, `tests/e2e/correos-campanas.spec.ts`, `tests/e2e/correos-listas-contactos.spec.ts` |
| `/api/admin/correos/importar` | `pages/api/admin/correos/importar.ts` |  | `/admin/correos/importar` | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/importar.tsx`, `tests/e2e/correos-importar.spec.ts` |
| `/api/admin/correos/listas/[id]` | `pages/api/admin/correos/listas/[id].ts` |  | **no screen** | `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts` |
| `/api/admin/correos/listas` | `pages/api/admin/correos/listas/index.ts` |  | `/admin/correos/campanas/[id]/envio`, `/admin/correos/contactos`, `/admin/correos/importar`, `/admin/correos/listas`, `/admin/correos/pasantias`, `/admin/correos/usuarios` | `__tests__/correos/campaign-screens-abtest.test.tsx`, `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/envio-gmail-r8.test.tsx`, `__tests__/correos/parked-x.test.tsx`, `__tests__/correos/people-move-r7.test.tsx` +6 |
| `/api/admin/correos/pasantias` | `pages/api/admin/correos/pasantias.ts` |  | `/admin/correos/pasantias` | `__tests__/correos/picker-r6.test.tsx`, `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts`, `pages/admin/correos/pasantias.tsx`, `tests/e2e/correos-importar.spec.ts` |
| `/api/admin/correos/usuarios` | `pages/api/admin/correos/usuarios.ts` |  | `/admin/correos/usuarios` | `__tests__/correos/parked-x.test.tsx`, `__tests__/correos/people-move-r7.test.tsx`, `__tests__/correos/picker-r6.test.tsx`, `__tests__/correos/routes-access.test.ts`, `__tests__/correos/routes-people.test.ts` +2 |
| `/api/admin/correos/vista-previa` | `pages/api/admin/correos/vista-previa.ts` | GET, POST | `/admin/correos/vista-previa` | `__tests__/correos/campaign-screens.test.tsx`, `__tests__/correos/vista-previa-api.test.ts`, `__tests__/lib/email/admin-typed-test-rule.test.ts`, `pages/admin/correos/vista-previa.tsx` |
| `/api/admin/news` | `pages/api/admin/news.ts` | DELETE, GET, POST, PUT | `/admin/news` | `pages/admin/news.tsx` |
| `/api/news/[slug]` | `pages/api/news/[slug].ts` | GET | **no screen** |  |
| `/api/news` | `pages/api/news/index.ts` | GET | `/`, `/dashboard`, `/noticias`, `/noticias/[slug]` | `__tests__/helpers/panelFakes.tsx`, `__tests__/pages/dashboard.clasico.test.tsx`, `__tests__/pages/dashboard.nuevo.test.tsx`, `__tests__/pages/dashboard.samePanel.test.tsx`, `components/site/news.ts` +3 |
| `/api/public/events` | `pages/api/public/events.ts` | GET | `/noticias` | `pages/noticias.tsx` |

