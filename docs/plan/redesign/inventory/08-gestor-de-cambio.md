# Gestor de Cambio (registros, context, migration plan, results)

Area `08-gestor-de-cambio`. Written by `scripts/redesign/inventory.mjs`; do not edit by hand (hand-written input goes in `annotations.json` and `areas.json`).
Read from commit `51afe412f` (2026-12-09).

16 screen files, 41 API files, 86 pieces.

## Screens

| Address | File | Lines | Menu | Marks |
|---|---|---|---|---|
| `/admin/assessment-builder/[templateId]/expectations` | `pages/admin/assessment-builder/[templateId]/expectations.tsx` | 1836 | — |  |
| `/admin/assessment-builder/[templateId]` | `pages/admin/assessment-builder/[templateId]/index.tsx` | 3256 | — |  |
| `/admin/assessment-builder/create` | `pages/admin/assessment-builder/create.tsx` | 459 | — |  |
| `/admin/assessment-builder` | `pages/admin/assessment-builder/index.tsx` | 804 | Gestor de Cambio › Constructor de Registros |  |
| `/admin/context-questions` | `pages/admin/context-questions/index.tsx` | 798 | Gestor de Cambio › Preguntas de Contexto |  |
| `/admin/context-questions/overview` | `pages/admin/context-questions/overview.tsx` | 525 | Gestor de Cambio › Resumen Respuestas |  |
| `/demo/assessments/[templateId]` | `pages/demo/assessments/[templateId]/index.tsx` | 480 | — | Looks like a leftover but is in use |
| `/demo/assessments/[templateId]/results` | `pages/demo/assessments/[templateId]/results.tsx` | 453 | — | Looks like a leftover but is in use |
| `/demo/assessments` | `pages/demo/assessments/index.tsx` | 226 | — | Looks like a leftover but is in use |
| `/directivo/assessments/dashboard` | `pages/directivo/assessments/dashboard.tsx` | 92 | Reportes › Panel de Resultados |  |
| `/docente/assessments/[instanceId]` | `pages/docente/assessments/[instanceId]/index.tsx` | 122 | — |  |
| `/docente/assessments/[instanceId]/results` | `pages/docente/assessments/[instanceId]/results.tsx` | 253 | — |  |
| `/docente/assessments` | `pages/docente/assessments/index.tsx` | 443 | Mi Aprendizaje › Feedback; Gestor de Cambio › Mis Registros |  |
| `/school/migration-plan` | `pages/school/migration-plan/index.tsx` | 914 | Gestor de Cambio › Plan de Migración |  |
| `/school/transversal-context/edit` | `pages/school/transversal-context/edit.tsx` | 1087 | — |  |
| `/school/transversal-context` | `pages/school/transversal-context/index.tsx` | 1884 | Gestor de Cambio › Contexto Transversal; Vías de Transformación › Contexto Transversal |  |

## /admin/assessment-builder/[templateId]/expectations

File `pages/admin/assessment-builder/[templateId]/expectations.tsx` · 1836 lines · frame: MainLayout

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.180 `router.push → /login  (when !session?.user)`
  - l.801 `router.push → /login`
  - l.1001 `No tienes permiso para editar expectativas.`
- Linked from: `pages/admin/assessment-builder/[templateId]/index.tsx:1643`, `pages/admin/assessment-builder/[templateId]/index.tsx:1785`, `pages/api/qa/seed-codebase-index.ts:200`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/assessment-builder-expectations-editor.spec.ts`; unit tests of the page: `__tests__/pages/admin/assessment-builder-expectations-editor.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Titles** (9)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Acceso Denegado» | h1 | `hasPermission === false` | ExpectationsEditor · l.1000 |
| «Template no encontrado» | h1 | `!template` | ExpectationsEditor · l.1026 |
| «{template.name}» | h2 |  | ExpectationsEditor · l.1113 |
| «Procesos Generativos» | h4 | `weightObjectives.length > 0 && isWeightDistributorOpen` | ExpectationsEditor · l.1264 |
| «Practicas Generativas» | h5 | `weightObjectives.length > 0 && isWeightDistributorOpen && each currentYearObjs && expandedWeightObjective === obj.id && obj.modules.length > 0` | ExpectationsEditor · l.1327 |
| «Indicadores» | h6 | `each currentYearObjs && expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0` | ExpectationsEditor · l.1395 |
| «Sin indicadores» | h4 | `moduleExpectations.length === 0` | ExpectationsEditor · l.1558 |
| «{module.moduleOrder} . {module.moduleName}» | h3 | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1573 |
| «Leyenda:» | h4 | `moduleExpectations.length > 0` | ExpectationsEditor · l.1765 |

**Tabs** (1)

| Text | Does | Shown when | Where |
|---|---|---|---|
| «Año {yr}» | `{() => setSelectedWeightYear(yr)}` | `weightObjectives.length > 0 && isWeightDistributorOpen && each [1, 2, 3, 4, 5]` | ExpectationsEditor · l.1183 |

**Buttons** (13)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Guardando... / Guardar Cambios» | `{handleSaveAll}` | `isDraft && isAdmin` | `{isSaving \|\| !hasChanges}` |  | ExpectationsEditor · l.1072 |
| «Distribución de Pesos» | `{() => setIsWeightDistributorOpen(prev => !prev)}` | `weightObjectives.length > 0` |  |  | ExpectationsEditor · l.1151 |
| «[icon ChevronUp]» · aria «{isWeightDistributorOpen ? 'Cerrar distribución de pesos' : 'Abrir distribución …}» | `{() => setIsWeightDistributorOpen(prev => !prev)}` | `weightObjectives.length > 0` |  |  | ExpectationsEditor · l.1166 |
| «Copiar de...» | `{() => setShowCopyDropdown(prev => !prev)}` | `weightObjectives.length > 0 && isWeightDistributorOpen` | `{!isDraft \|\| !isAdmin}` |  | ExpectationsEditor · l.1207 |
| «Año {yr} [(predeterminado)]» | `{() => handleCopyFromYear(yr)}` | `weightObjectives.length > 0 && isWeightDistributorOpen && showCopyDropdown && each [1, 2, 3, 4, 5] .filter((yr) => yr !== selectedWe…` |  |  | ExpectationsEditor · l.1221 |
| «Guardando... / Guardar Año {selectedWeightYear}» | `{() => handleSaveYearWeights()}` | `weightObjectives.length > 0 && isWeightDistributorOpen && isDraft && isAdmin && weightsDirtyByYear[selectedWeightYear]` | `{isSavingWeights}` |  | ExpectationsEditor · l.1237 |
| «Distribuir equitativamente» | `{() => { const percents = distributeEquitably(currentYearObjs.length); setYearWe…}` | `weightObjectives.length > 0 && isWeightDistributorOpen && isDraft && isAdmin && currentYearObjs.length > 1` |  |  | ExpectationsEditor · l.1270 |
| «{obj.name} %» | `{() => setExpandedWeightObjective(prev => prev === obj.id ? null : obj.id)}` | `weightObjectives.length > 0 && isWeightDistributorOpen && each currentYearObjs` |  |  | ExpectationsEditor · l.1289 |
| «Distribuir equitativamente» | `{() => { const percents = distributeEquitably(obj.modules.length); setYearWeight…}` | `isWeightDistributorOpen && each currentYearObjs && expandedWeightObjective === obj.id && obj.modules.length > 0 && isDraft && isAdmin && obj.modules.length > 1` |  |  | ExpectationsEditor · l.1333 |
| «{mod.name} %» | `{() => setExpandedWeightModule(prev => prev === mod.id ? null : mod.id)}` | `isWeightDistributorOpen && each currentYearObjs && expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules` |  |  | ExpectationsEditor · l.1354 |
| «Distribuir equitativamente» | `{() => { const percents = distributeEquitably(mod.indicators.length); setYearWei…}` | `expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0 && isDraft && isAdmin && mod.indicators.length > 1` |  |  | ExpectationsEditor · l.1401 |
| «[icon Info]» · aria «{`Ver descriptores de nivel para ${indicator.indicatorName}`}» | `{() => setExpandedDescriptors(prev => prev === indicator.indicatorId ? null : in…}` | `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators && indicator.indicatorCategory === 'profundidad' && indicator.levelDescriptors` |  |  | ExpectationsEditor · l.1633 |
| «Guardando... / Guardar» | `{handleSaveAll}` | `hasChanges && isAdmin` | `{isSaving}` |  | ExpectationsEditor · l.1822 |

**Links** (8)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ir al Panel» | `/dashboard` | `hasPermission === false` |  | ExpectationsEditor · l.1002 |
| «Ir al Panel» |  | `hasPermission === false` |  | ExpectationsEditor · l.1003 |
| «Volver a la lista» | `/admin/assessment-builder` | `!template` |  | ExpectationsEditor · l.1027 |
| «Volver a la lista» |  | `!template` |  | ExpectationsEditor · l.1028 |
| «Volver al template» | `/admin/assessment-builder/[*]` |  |  | ExpectationsEditor · l.1060 |
| «Volver al template» |  |  |  | ExpectationsEditor · l.1061 |
| «Ir al editor de template» | `/admin/assessment-builder/[*]` | `moduleExpectations.length === 0` |  | ExpectationsEditor · l.1562 |
| «Ir al editor de template» |  | `moduleExpectations.length === 0` |  | ExpectationsEditor · l.1563 |

**Fields** (11)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | checkbox | disabled: `{disabled}` |  | `indicator.indicatorCategory === 'cobertura'` |  | renderYearCell · l.821 |
| «{`Cantidad de frecuencia: ${cellLabel}`}» | text | «-» · disabled: `{disabled}` |  | `indicator.indicatorCategory === 'frecuencia'` | `testid={draftKey}` | renderYearCell · l.845 |
| «{`Periodo de frecuencia: ${cellLabel}`}» | select | disabled: `{disabled}` | «(lista) día / año / {u.substring(0, 3)}» | `indicator.indicatorCategory === 'frecuencia'` | `testid={draftKey}-unit` | renderYearCell · l.869 |
|  | checkbox | disabled: `{disabled}` |  | `indicator.indicatorCategory === 'traspaso'` |  | renderYearCell · l.894 |
|  | checkbox | disabled: `{disabled}` |  | `indicator.indicatorCategory === 'detalle'` |  | renderYearCell · l.909 |
|  | select | disabled: `{disabled}` | «-», «0», «1», «2», «3», «4» |  |  | renderYearCell · l.923 |
| «{`Peso de ${obj.name} (%) Año ${selectedWeightYear}`}» | number | disabled: `{!isDraft \|\| !isAdmin \|\| currentYearObjs.length === 1}` · `min=0 max=100 step=1` |  | `weightObjectives.length > 0 && isWeightDistributorOpen && each currentYearObjs` |  | ExpectationsEditor · l.1300 |
| «{`Peso de ${mod.name} (%) Año ${selectedWeightYear}`}» | number | disabled: `{!isDraft \|\| !isAdmin \|\| obj.modules.length === 1}` · `min=0 max=100 step=1` |  | `isWeightDistributorOpen && each currentYearObjs && expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules` |  | ExpectationsEditor · l.1365 |
| «{`Peso de ${ind.name} (%) Año ${selectedWeightYear}`}» | number | disabled: `{!isDraft \|\| !isAdmin \|\| mod.indicators.length === 1}` · `min=0 max=100 step=1` |  | `expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0 && each mod.indicators` |  | ExpectationsEditor · l.1466 |
|  | select | disabled: `{!isDraft \|\| !isAdmin}` | «0», «1», «2» | `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators` |  | ExpectationsEditor · l.1689 |
|  | select | disabled: `{!isDraft \|\| !isAdmin}` | «0», «1», «2» | `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators && requiresDual && indicator.expectationsGI` |  | ExpectationsEditor · l.1727 |

**Table columns** (8)

| Text | Shown when | Where |
|---|---|---|
| «Indicador» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1582 |
| «Tipo» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1585 |
| «Año 1» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1588 |
| «Año 2» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1591 |
| «Año 3» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1594 |
| «Año 4» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1597 |
| «Año 5» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1600 |
| «Toler.» | `!(moduleExpectations.length === 0) && each moduleExpectations` | ExpectationsEditor · l.1603 |

**Toasts** (18)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar datos» |  | ExpectationsEditor · l.468 |
| error | «{FREQUENCY_COUNT_ERROR}» | `invalidFrequencyCells.length > 0` | handleSaveAll · l.571 |
| error | «{FREQUENCY_RANGE_ERROR}» | `blockingOutOfRangeCells.length > 0` | handleSaveAll · l.577 |
| success | «No hay cambios para guardar» | `updates.length === 0` | handleSaveAll · l.606 |
| success | «{updates.length} expectativa{updates.length !== 1 ? 's' …} guardada{updates.length !== 1 ? 's' …}» |  | handleSaveAll · l.634 |
| error | «Error al guardar expectativas» |  | handleSaveAll · l.637 |
| error | «Los pesos de los procesos deben sumar 100% (actual: {s}%)» | `weightObjectives.length > 1 && Math.abs(s - 100) > 0.5` | handleSaveWeights · l.663 |
| error | «Los pesos de las prácticas de "{obj.name}" deben sumar 100% (actual: {s}%)» | `obj.modules.length > 1 && Math.abs(s - 100) > 0.5` | handleSaveWeights · l.671 |
| error | «Los pesos de los indicadores de "{mod.name}" deben sumar 100% (actual: {s}%)» | `mod.indicators.length > 1 && Math.abs(s - 100) > 0.5` | handleSaveWeights · l.679 |
| success | «Distribución de pesos guardada» |  | handleSaveWeights · l.706 |
| error | «Error al guardar pesos» |  | handleSaveWeights · l.709 |
| error | «Los pesos de los procesos del Año {selectedWeightYear} deben sumar 100% (actual: {s}%)» | `currentYearObjs.length > 1 && Math.abs(s - 100) > 0.5` | handleSaveYearWeights · l.724 |
| error | «Los pesos de las prácticas de "{obj.name}" (Año {selectedWeightYear}) deben sumar 100% (actual: {s}%)» | `obj.modules.length > 1 && Math.abs(s - 100) > 0.5` | handleSaveYearWeights · l.732 |
| error | «Los pesos de los indicadores de "{mod.name}" (Año {selectedWeightYear}) deben sumar 100% (actual: {s}%)» | `mod.indicators.length > 1 && Math.abs(s - 100) > 0.5` | handleSaveYearWeights · l.740 |
| success | «Pesos del Año {selectedWeightYear} guardados» |  | handleSaveYearWeights · l.769 |
| error | «Error al guardar pesos por año» |  | handleSaveYearWeights · l.772 |
| error | «No hay datos de pesos disponibles para Año {sourceYear}» | `!sourceWeights \|\| sourceWeights.length === 0` | handleCopyFromYear · l.782 |
| success | «Pesos copiados del Año {sourceYear}{sourceLabel} al Año {selectedWeightYear}» |  | handleCopyFromYear · l.794 |

**Messages set on the page** (3)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar expectativas» | `throw (shown by whoever catches it)` | `!expectationsRes.ok` | ExpectationsEditor · l.235 |
| «Error al guardar pesos» | `throw (shown by whoever catches it)` | `!response.ok` | handleSaveWeights · l.702 |
| «Error al guardar pesos por año» | `throw (shown by whoever catches it)` | `!response.ok` | handleSaveYearWeights · l.764 |

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.180 |
| `/admin/assessment-builder` | `router.push` |  | ExpectationsEditor · l.469 |
| `/login` | `router.push` |  | handleLogout · l.801 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!templateId \|\| typeof templateId !== 'string' \|\| !user \|\| hasPermission === false` | ExpectationsEditor · l.227 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `hasPermission === false` |  | ExpectationsEditor · l.989 |
| `MainLayout` |  | `!template` |  | ExpectationsEditor · l.1015 |
| `MainLayout` |  |  |  | ExpectationsEditor · l.1042 |
| `ResponsiveFunctionalPageHeader` | title: Calibración |  |  | ExpectationsEditor · l.1051 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (4)

| Name | Texts | Where |
|---|---|---|
| `FREQUENCY_COUNT_ERROR` | «No se guardaron los cambios: la cantidad de frecuencia debe ser un número entero mayor o igual a 0.» | l.110 |
| `FREQUENCY_RANGE_ERROR` | «No se guardaron los cambios: hay expectativas de frecuencia fuera del rango o de los pasos que permite el indicador.» | l.113 |
| `details` | «: {data.details.join('; ')}» | handleSaveAll · l.620 |
| `giRow` | «GI {renderYearCell(module.moduleId, ind…} {renderYearCell(module.moduleId, ind…} {renderYearCell(module.moduleId, ind…} {renderYearCell(module.moduleId, ind…} {renderYearCell(module.moduleId, ind…} 0 1 2» | ExpectationsEditor · l.1710 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «{ind.indicatorCode \|\| ind.in…} ({generationType}, Año {yearKey.slice(4)})» | ExpectationsEditor · l.531 |
| «{ind.indicatorCode \|\| ind.in…} ({generationType}, Año {yearKey.slice(4)}): {violation.message}» | ExpectationsEditor · l.556 |
| «{indicator.indicatorName}, {generationType}, Año {yearKey.slice(4)}» | ExpectationsEditor · l.840 |
| «Abrir distribución de pesos» | ExpectationsEditor · l.1170 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (12)

| Kind | What | Where |
|---|---|---|
| focus | `document.getElementById(invalidFrequencyCells[0].….focus()` | handleSaveAll · l.572 |
| focus | `document.getElementById(blockingOutOfRangeCells[0….focus()` | handleSaveAll · l.578 |
| storage | `localStorage: rememberMe` | handleLogout · l.799 |
| storage | `sessionStorage: sessionOnly` | handleLogout · l.800 |
| role | `role=tabpanel` | ExpectationsEditor · l.1178 |
| mark | `id=year-weight-panel` | ExpectationsEditor · l.1178 |
| role | `role=tablist` | ExpectationsEditor · l.1181 |
| role | `role=alert` | ExpectationsEditor · l.1516 |
| mark | `testid=frequency-count-error id=frequency-count-error` | ExpectationsEditor · l.1516 |
| role | `role=alert` | ExpectationsEditor · l.1531 |
| mark | `testid=frequency-range-error id=frequency-range-error` | ExpectationsEditor · l.1531 |
| address value | `[templateId] (part of the address)` | l.1 |

**Values shown from data** (10)

- `{stats.configured}` — ExpectationsEditor · l.1069
- `{stats.total}` — ExpectationsEditor · l.1069
- `{ind.name}` — ExpectationsEditor · l.1460, when `expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0 && each mod.indicators`
- `{FREQUENCY_COUNT_ERROR}` — ExpectationsEditor · l.1524, when `showFrequencyErrors && invalidFrequencyCells.length > 0`
- `{cell.label}` — ExpectationsEditor · l.1547, when `outOfRangeCells.length > 0 && each outOfRangeCells`
- `{indicator.indicatorCode}` — ExpectationsEditor · l.1627, when `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators && indicator.indicatorCode`
- `{indicator.indicatorName}` — ExpectationsEditor · l.1631, when `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators`
- `{level}` — ExpectationsEditor · l.1649, when `each module.indicators && expandedDescriptors === indicator.indicatorId && indicator.levelDescriptors && each (['level0', 'level1', 'level2', 'level3', 'level4… && desc`
- `{desc}` — ExpectationsEditor · l.1650, when `each module.indicators && expandedDescriptors === indicator.indicatorId && indicator.levelDescriptors && each (['level0', 'level1', 'level2', 'level3', 'level4… && desc`
- `{gtRow} {giRow}` — ExpectationsEditor · l.1748, when `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators`

**Other texts on screen** (69)

- «Cargando...» — ExpectationsEditor · l.981, when `loading \|\| hasPermission === null`
- «No tienes permiso para editar expectativas.» — ExpectationsEditor · l.1001, when `hasPermission === false`
- «de» — ExpectationsEditor · l.1069
- «indicadores configurados» — ExpectationsEditor · l.1069
- «Solo lectura (consultor) / Solo lectura (publicado)» — ExpectationsEditor · l.1083, when `!(isDraft && isAdmin)`
- «Cómo calibrar el template:» — ExpectationsEditor · l.1094
- «Profundidad (0-4):» — ExpectationsEditor · l.1096
- «Selecciona el nivel de madurez esperado para cada año de transformación» — ExpectationsEditor · l.1096
- «Cobertura:» — ExpectationsEditor · l.1097
- «Marca si se espera que el indicador esté implementado en ese año» — ExpectationsEditor · l.1097
- «Frecuencia:» — ExpectationsEditor · l.1098
- «Ingresa el valor mínimo esperado (ej: 4 veces por semestre)» — ExpectationsEditor · l.1098
- «Traspaso:» — ExpectationsEditor · l.1099
- «Marca si se espera que el evaluador adjunte evidencia y sugerencias de mejora ese año» — ExpectationsEditor · l.1099
- «Detalle:» — ExpectationsEditor · l.1100
- «Marca si se espera que el evaluador responda la selección múltiple ese año» — ExpectationsEditor · l.1100
- «Tolerancia:» — ExpectationsEditor · l.1101
- «Define cuántos niveles por debajo de lo esperado se considera &quot;en camino&quot; (0-2)» — ExpectationsEditor · l.1101
- «Deja en blanco (-) si no hay expectativa definida para ese año» — ExpectationsEditor · l.1102
- «Pesos:» — ExpectationsEditor · l.1103
- «Distribuye la importancia relativa (%) de cada proceso, práctica e indicador. Deben sumar 100% en cada nivel.» — ExpectationsEditor · l.1103
- «Área: {AREA_LABELS[template.area]}» — ExpectationsEditor · l.1115
- «Nivel: {template.gradeName}» — ExpectationsEditor · l.1116, when `template.gradeName`
- «Versión: {template.version}» — ExpectationsEditor · l.1117
- «Borrador / Publicado» — ExpectationsEditor · l.1118
- «Este nivel requiere» — ExpectationsEditor · l.1132, when `template.requiresDualExpectations`
- «expectativas duales» — ExpectationsEditor · l.1132, when `template.requiresDualExpectations`
- «: configure tanto» — ExpectationsEditor · l.1132, when `template.requiresDualExpectations`
- «GT» — ExpectationsEditor · l.1134, when `template.requiresDualExpectations`
- «como» — ExpectationsEditor · l.1136, when `template.requiresDualExpectations`
- «GI» — ExpectationsEditor · l.1138, when `template.requiresDualExpectations`
- «para cada indicador.» — ExpectationsEditor · l.1140, when `template.requiresDualExpectations`
- «Cambios sin guardar» (title) — ExpectationsEditor · l.1162, when `weightObjectives.length > 0 && Object.values(weightsDirtyByYear).some(Boolean)`
- «Cambios sin guardar» (aria-label) — ExpectationsEditor · l.1162, when `weightObjectives.length > 0 && Object.values(weightsDirtyByYear).some(Boolean)`
- «Año de transformación» (aria-label) — ExpectationsEditor · l.1181, when `weightObjectives.length > 0 && isWeightDistributorOpen`
- «Cambios sin guardar» (title) — ExpectationsEditor · l.1199, when `weightObjectives.length > 0 && isWeightDistributorOpen && each [1, 2, 3, 4, 5] && weightsDirtyByYear[yr]`
- «Cambios sin guardar para Año {selectedWeightYear}» — ExpectationsEditor · l.1253, when `weightObjectives.length > 0 && isWeightDistributorOpen && weightsDirtyByYear[selectedWeightYear]`
- «Total: {weightSum(currentYearObjs)} %» — ExpectationsEditor · l.1266, when `weightObjectives.length > 0 && isWeightDistributorOpen`
- «Total: {weightSum(obj.modules)} %» — ExpectationsEditor · l.1329, when `weightObjectives.length > 0 && isWeightDistributorOpen && each currentYearObjs && expandedWeightObjective === obj.id && obj.modules.length > 0`
- «Total: {weightSum(mod.indicators)} %» — ExpectationsEditor · l.1397, when `each currentYearObjs && expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0`
- «Sin expectativa para Año {selectedWeightYear} — no participará en el registro» (title) — ExpectationsEditor · l.1437, when `expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0 && each mod.indicators`
- «Cob / Frec / Tras / Det / Prof» — ExpectationsEditor · l.1444, when `expandedWeightObjective === obj.id && obj.modules.length > 0 && each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0 && each mod.indicators`
- «(sin expectativa)» — ExpectationsEditor · l.1462, when `each obj.modules && expandedWeightModule === mod.id && mod.indicators.length > 0 && each mod.indicators && isInactive`
- «Revisa: {invalidFrequencyCells.map(cell => c…}» — ExpectationsEditor · l.1525, when `showFrequencyErrors && invalidFrequencyCells.length > 0`
- «1 expectativa de frecuencia no calza con las reglas de su indicador / {outOfRangeCells.length} expectativas de frecuencia no calzan con las reglas de sus indicadores (mínimo, máximo o pasos). No se podrá publicar el template hasta corregir…» — ExpectationsEditor · l.1539, when `outOfRangeCells.length > 0`
- «Agrega módulos e indicadores al template antes de configurar expectativas.» — ExpectationsEditor · l.1560, when `moduleExpectations.length === 0`
- «Cambios sin guardar» (title) — ExpectationsEditor · l.1622, when `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators && hasDirtyRows`
- «GT» — ExpectationsEditor · l.1662, when `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators && requiresDual`
- «Cob / Frec / Tras / Det / Prof» — ExpectationsEditor · l.1665, when `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators && !(requiresDual)`
- «GI» — ExpectationsEditor · l.1718, when `!(moduleExpectations.length === 0) && each moduleExpectations && each module.indicators && requiresDual && indicator.expectationsGI`
- «Tipos de generación:» — ExpectationsEditor · l.1770, when `moduleExpectations.length > 0 && template?.requiresDualExpectations`
- «GT» — ExpectationsEditor · l.1773, when `moduleExpectations.length > 0 && template?.requiresDualExpectations`
- «Generacion Tractor (expectativas mas altas)» — ExpectationsEditor · l.1774, when `moduleExpectations.length > 0 && template?.requiresDualExpectations`
- «GI» — ExpectationsEditor · l.1777, when `moduleExpectations.length > 0 && template?.requiresDualExpectations`
- «Generacion Innova (expectativas adaptadas)» — ExpectationsEditor · l.1778, when `moduleExpectations.length > 0 && template?.requiresDualExpectations`
- «Tipos de indicador:» — ExpectationsEditor · l.1784, when `moduleExpectations.length > 0`
- «Cob» — ExpectationsEditor · l.1787, when `moduleExpectations.length > 0`
- «Cobertura (Si/No implementado)» — ExpectationsEditor · l.1788, when `moduleExpectations.length > 0`
- «Frec» — ExpectationsEditor · l.1791, when `moduleExpectations.length > 0`
- «Frecuencia (minimo esperado por periodo)» — ExpectationsEditor · l.1792, when `moduleExpectations.length > 0`
- «Prof» — ExpectationsEditor · l.1795, when `moduleExpectations.length > 0`
- «Profundidad (niveles 0-4)» — ExpectationsEditor · l.1796, when `moduleExpectations.length > 0`
- «Tras» — ExpectationsEditor · l.1799, when `moduleExpectations.length > 0`
- «Traspaso (Se espera evidencia y mejoras ese ano)» — ExpectationsEditor · l.1800, when `moduleExpectations.length > 0`
- «Det» — ExpectationsEditor · l.1803, when `moduleExpectations.length > 0`
- «Detalle (Se espera que el evaluador complete la seleccion multiple ese ano)» — ExpectationsEditor · l.1804, when `moduleExpectations.length > 0`
- «Tolerancia:» — ExpectationsEditor · l.1809, when `moduleExpectations.length > 0`
- «Número de niveles por debajo del esperado que se considera &quot;en camino&quot;. Por ejemplo, si el esperado es nivel 3 y tolerancia es 1, alcanzar nivel 2 se considera &quot;en camino&quot;.» — ExpectationsEditor · l.1809, when `moduleExpectations.length > 0`
- «Hay cambios sin guardar» — ExpectationsEditor · l.1821, when `hasChanges && isAdmin`

**Reads and writes the database directly:** `table:profiles` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/layout/FunctionalPageHeader.tsx`
- `lib/services/assessment-builder/frequencyConfig.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/assessment-builder/templates/[templateId]/expectations` | GET, PUT | `pages/admin/assessment-builder/[templateId]/expectations.tsx:232`, `pages/admin/assessment-builder/[templateId]/expectations.tsx:612`, `pages/admin/assessment-builder/[templateId]/expectations.tsx:694`, `pages/admin/assessment-builder/[templateId]/expectations.tsx:756` |

## /admin/assessment-builder/[templateId]

File `pages/admin/assessment-builder/[templateId]/index.tsx` · 3256 lines · frame: MainLayout

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.1381 `router.push → /login`
  - l.1429 `No tienes permiso para editar templates de registro.`
  - l.1470 `canEdit = !isArchived && isAdmin`
- Linked from: `pages/admin/assessment-builder/[templateId]/expectations.tsx:1060`, `pages/admin/assessment-builder/[templateId]/expectations.tsx:1562`, `pages/admin/assessment-builder/create.tsx:218`, `pages/admin/assessment-builder/index.tsx:335`, `pages/admin/assessment-builder/index.tsx:608`, `pages/api/qa/seed-codebase-index.ts:195`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/assessment-frequency-validation.spec.ts`; unit tests of the page: `__tests__/api/assessment-builder/duplicate-from-editor.test.ts`, `__tests__/api/assessment-builder/publish-indicator-count.test.ts`, `__tests__/pages/admin/assessment-builder-delivery-preview-text.test.ts`, `__tests__/pages/admin/assessment-builder-frequency.test.tsx`, `__tests__/pages/admin/assessment-builder-publish.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Titles** (17)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Acceso Denegado» | h1 | `hasPermission === false` | TemplateEditor · l.1428 |
| «Template no encontrado» | h1 | `!template` | TemplateEditor · l.1454 |
| «Este template tiene registros en uso» | h4 | `!isDraft && usageStats?.hasResponses` | TemplateEditor · l.1507 |
| «{template.name}» | h2 | `!(isEditingTemplate)` | TemplateEditor · l.1566 |
| «{ENTITY_LABELS.objectives}» | h3 |  | TemplateEditor · l.1829 |
| «Sin {ENTITY_LABELS.objectives.toLowerCas…}» | h4 | `objectives.length === 0` | TemplateEditor · l.1847 |
| «{ENTITY_LABELS.modules} ( {objectiveModules.length} )» | h4 | `!(objectives.length === 0) && each objectives && objective.isExpanded` | TemplateEditor · l.1945 |
| «{ENTITY_LABELS.indicators} ( {(module.indicators \|\| []).length} )» | h5 | `objective.isExpanded && !(objectiveModules.length === 0) && each objectiveModules && module.isExpanded` | TemplateEditor · l.2052 |
| «Acceso Demo» | h3 | `template.status === 'published' && !isArchived && isAdmin` | TemplateEditor · l.2186 |
| «Editar {ENTITY_LABELS.objective} / Nuevo {ENTITY_LABELS.objective}» | h3 | `isObjectiveModalOpen` | TemplateEditor · l.2373 |
| «Editar {ENTITY_LABELS.module} / Nueva {ENTITY_LABELS.module}» | h3 | `isModuleModalOpen` | TemplateEditor · l.2438 |
| «Editar {ENTITY_LABELS.indicator} / Nuevo {ENTITY_LABELS.indicator}» | h3 | `isIndicatorModalOpen` | TemplateEditor · l.2522 |
| «Historial de Versiones» | h3 | `isVersionHistoryOpen` | TemplateEditor · l.2947 |
| «Vista Previa del Evaluador» | h3 | `isPreviewOpen && previewModule` | TemplateEditor · l.3031 |
| «{previewModule.name}» | h4 | `isPreviewOpen && previewModule` | TemplateEditor · l.3047 |
| «{indicator.name}» | h5 | `isPreviewOpen && previewModule && !(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted` | TemplateEditor · l.3095 |
| «Confirmar Eliminación» | h3 | `showDeleteConfirm && deleteConfirmData` | TemplateEditor · l.3208 |

**Buttons** (59)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Guardando... / Guardar» | `{handleUpdateTemplate}` | `isEditingTemplate` | `{isSaving}` |  | TemplateEditor · l.1545 |
| «Cancelar» | `{() => { setIsEditingTemplate(false); setTemplateForm({ name: template.name, des…}` | `isEditingTemplate` |  |  | TemplateEditor · l.1552 |
| «[icon Edit2]» · tooltip «Editar información» · aria «Editar información del template» | `{() => setIsEditingTemplate(true)}` | `!isEditingTemplate && canEdit` |  |  | TemplateEditor · l.1584 |
| «[icon History]» · tooltip «Historial de versiones» · aria «Ver historial de versiones» | `{openVersionHistory}` | `!isEditingTemplate` |  |  | TemplateEditor · l.1593 |
| «¿Eliminar?» | `{executeConfirm}` | `isDraft && isAdmin && pendingConfirm?.key === 'delete-draft-template'` |  |  | TemplateEditor · l.1618 |
| «Cancelar» | `{cancelConfirm}` | `isDraft && isAdmin && pendingConfirm?.key === 'delete-draft-template'` |  |  | TemplateEditor · l.1624 |
| «Eliminando... / Eliminar» · tooltip «Eliminar template» | `{handleDelete}` | `isDraft && isAdmin && !(pendingConfirm?.key === 'delete-draft-template')` | `{isDeleting}` |  | TemplateEditor · l.1632 |
| «Sí, publicar» | `{() => executePublish()}` | `isDraft && isAdmin && publishStep === 'confirm'` |  | `testid=publish-confirm-btn` | TemplateEditor · l.1658 |
| «Cancelar» | `{() => setPublishStep(null)}` | `isDraft && isAdmin && publishStep === 'confirm'` |  | `testid=publish-cancel-btn` | TemplateEditor · l.1665 |
| «Publicando... / Publicar» · tooltip «{modules.length === 0 ? `Agrega ${ENTITY_LABELS.modules.toLowerCase()} e indicad…}» | `{handlePublish}` | `isDraft && isAdmin && !(publishStep === 'confirm')` | `{isPublishing \|\| modules.length === 0}` | `testid=publish-btn` | TemplateEditor · l.1674 |
| «Eliminando... / Eliminar» · tooltip «Eliminar template» | `{handleDelete}` | `!(isDraft) && isArchived && isAdmin` | `{isDeleting}` |  | TemplateEditor · l.1696 |
| «Restaurando... / Restaurar» | `{handleRestore}` | `!(isDraft) && isArchived && isAdmin` | `{isArchiving}` |  | TemplateEditor · l.1705 |
| «¿Confirmar?» | `{executeConfirm}` | `!(isDraft) && isArchived && isAdmin && pendingConfirm?.key === 'duplicate-template'` |  |  | TemplateEditor · l.1715 |
| «Cancelar» | `{cancelConfirm}` | `!(isDraft) && isArchived && isAdmin && pendingConfirm?.key === 'duplicate-template'` |  |  | TemplateEditor · l.1721 |
| «Creando borrador... / Editar (Nueva Versión)» | `{confirmDuplicate}` | `!(isDraft) && isArchived && isAdmin && !(pendingConfirm?.key === 'duplicate-template')` | `{isDuplicating}` |  | TemplateEditor · l.1729 |
| «¿Archivar?» | `{executeConfirm}` | `!(isDraft) && !(isArchived) && isAdmin && pendingConfirm?.key === 'archive-template'` |  |  | TemplateEditor · l.1760 |
| «Cancelar» | `{cancelConfirm}` | `!(isDraft) && !(isArchived) && isAdmin && pendingConfirm?.key === 'archive-template'` |  |  | TemplateEditor · l.1766 |
| «Archivando... / Archivar» · tooltip «Archivar template» | `{confirmArchive}` | `!(isDraft) && !(isArchived) && isAdmin && !(pendingConfirm?.key === 'archive-template')` | `{isArchiving}` |  | TemplateEditor · l.1774 |
| «¿Confirmar?» | `{executeConfirm}` | `!(isDraft) && !(isArchived) && isAdmin && pendingConfirm?.key === 'duplicate-template'` |  |  | TemplateEditor · l.1794 |
| «Cancelar» | `{cancelConfirm}` | `!(isDraft) && !(isArchived) && isAdmin && pendingConfirm?.key === 'duplicate-template'` |  |  | TemplateEditor · l.1800 |
| «Duplicando... / Duplicar» · tooltip «Crear copia borrador» | `{confirmDuplicate}` | `!(isDraft) && !(isArchived) && isAdmin && !(pendingConfirm?.key === 'duplicate-template')` | `{isDuplicating}` |  | TemplateEditor · l.1808 |
| «Agregar {ENTITY_LABELS.objective}» | `{() => openObjectiveModal()}` | `canEdit` |  | `testid=add-objective-btn` | TemplateEditor · l.1833 |
| «Agregar {ENTITY_LABELS.objective}» | `{() => openObjectiveModal()}` | `objectives.length === 0 && canEdit` |  |  | TemplateEditor · l.1852 |
| «# {objIndex + 1} {objective.name} {objectiveModules.length} {ENTITY_LABELS.modules.toLowerCase()} / {ENTITY_LABELS.module.toLowerCase()} [{objective.description}]» · aria «{`${objective.isExpanded ? 'Contraer' : 'Expandir'} ${ENTITY_LABELS.objective.to…}» | `{() => setObjectives(prev => prev.map(o => o.id === objective.id ? { ...o, isExp…}` | `!(objectives.length === 0) && each objectives` |  |  | TemplateEditor · l.1875 |
| «[icon Edit2]» · tooltip «{`Editar ${ENTITY_LABELS.objective.toLowerCase()}`}» · aria «{`Editar ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}» | `{() => openObjectiveModal(objective)}` | `!(objectives.length === 0) && each objectives && canEdit` |  |  | TemplateEditor · l.1904 |
| «¿Eliminar?» | `{executeConfirm}` | `!(objectives.length === 0) && each objectives && canEdit && pendingConfirm?.key === 'delete-objective-${objective.id}'` |  |  | TemplateEditor · l.1914 |
| «Cancelar» | `{cancelConfirm}` | `!(objectives.length === 0) && each objectives && canEdit && pendingConfirm?.key === 'delete-objective-${objective.id}'` |  |  | TemplateEditor · l.1920 |
| «[icon Trash2]» · tooltip «{`Eliminar ${ENTITY_LABELS.objective.toLowerCase()}`}» · aria «{`Eliminar ${ENTITY_LABELS.objective.toLowerCase()}: ${objective.name}`}» | `{() => confirmDeleteObjective(objective)}` | `!(objectives.length === 0) && each objectives && canEdit && !(pendingConfirm?.key === 'delete-objective-${objective.id}')` |  |  | TemplateEditor · l.1928 |
| «Agregar {ENTITY_LABELS.module}» | `{() => openModuleModal(objective.id)}` | `!(objectives.length === 0) && each objectives && objective.isExpanded && canEdit` |  | `testid=add-module-btn` | TemplateEditor · l.1949 |
| «# {modIndex + 1} {module.name} [{module.description}]» | `{() => toggleModuleExpand(module.id)}` | `each objectives && objective.isExpanded && !(objectiveModules.length === 0) && each objectiveModules` |  |  | TemplateEditor · l.1973 |
| «[icon Eye]» · tooltip «Vista previa del evaluador» · aria «{`Vista previa del evaluador: ${module.name}`}» | `{() => openModulePreview(module)}` | `each objectives && objective.isExpanded && !(objectiveModules.length === 0) && each objectiveModules` |  |  | TemplateEditor · l.1993 |
| «[icon Edit2]» · tooltip «{`Editar ${ENTITY_LABELS.module.toLowerCase()}`}» · aria «{`Editar ${ENTITY_LABELS.module.toLowerCase()}: ${module.name}`}» | `{() => openModuleModal(objective.id, module)}` | `objective.isExpanded && !(objectiveModules.length === 0) && each objectiveModules && canEdit` |  |  | TemplateEditor · l.2003 |
| «¿Eliminar?» | `{executeConfirm}` | `!(objectiveModules.length === 0) && each objectiveModules && canEdit && pendingConfirm?.key === 'delete-module-${module.id}'` |  |  | TemplateEditor · l.2013 |
| «Cancelar» | `{cancelConfirm}` | `!(objectiveModules.length === 0) && each objectiveModules && canEdit && pendingConfirm?.key === 'delete-module-${module.id}'` |  |  | TemplateEditor · l.2019 |
| «[icon Trash2]» · tooltip «{`Eliminar ${ENTITY_LABELS.module.toLowerCase()}`}» · aria «{`Eliminar ${ENTITY_LABELS.module.toLowerCase()}: ${module.name}`}» | `{() => confirmDeleteModule(module)}` | `!(objectiveModules.length === 0) && each objectiveModules && canEdit && !(pendingConfirm?.key === 'delete-module-${module.id}')` |  |  | TemplateEditor · l.2027 |
| «Agregar» | `{() => openIndicatorModal(module.id)}` | `!(objectiveModules.length === 0) && each objectiveModules && module.isExpanded && canEdit` |  | `testid=add-indicator-btn` | TemplateEditor · l.2056 |
| «[icon Edit2]» · tooltip «Editar indicador» · aria «{`Editar indicador: ${indicator.name}`}» | `{() => openIndicatorModal(module.id, indicator)}` | `!(!module.indicatorsLoaded) && (!((module.indicators \|\| []).length === 0)) && (each (module.indicators \|\| [])) && canEdit` |  |  | TemplateEditor · l.2116 |
| «¿Eliminar?» | `{executeConfirm}` | `(each (module.indicators \|\| [])) && canEdit && !isLockedCobertura && pendingConfirm?.key === 'delete-indicator-${indicator.id}'` |  |  | TemplateEditor · l.2127 |
| «Cancelar» | `{cancelConfirm}` | `(each (module.indicators \|\| [])) && canEdit && !isLockedCobertura && pendingConfirm?.key === 'delete-indicator-${indicator.id}'` |  |  | TemplateEditor · l.2133 |
| «[icon Trash2]» · tooltip «Eliminar indicador» · aria «{`Eliminar indicador: ${indicator.name}`}» | `{() => confirmDeleteIndicator(module.id, indicator)}` | `(each (module.indicators \|\| [])) && canEdit && !isLockedCobertura && !(pendingConfirm?.key === 'delete-indicator-${indicator.id}')` |  |  | TemplateEditor · l.2141 |
| «Acceso Demo {demoUsers.length} usuario s con acceso» | `{handleDemoSectionToggle}` | `template.status === 'published' && !isArchived && isAdmin` |  |  | TemplateEditor · l.2179 |
| «Copiar enlace demo» | `{copyDemoLink}` | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen` |  |  | TemplateEditor · l.2203 |
| «{u.full_name} / {u.email} [{u.email}] [Seleccionado]» | `{() => { if (selectedDemoUsers.includes(u.id)) { setSelectedDemoUsers(prev => pr…}` | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && demoSearchResults.length > 0 && each demoSearchResults` |  |  | TemplateEditor · l.2239 |
| «[icon X]» | `{() => setSelectedDemoUsers(prev => prev.filter(id => id !== uid))}` | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && selectedDemoUsers.length > 0 && each selectedDemoUsers` |  |  | TemplateEditor · l.2280 |
| «Otorgando... / Otorgar Acceso» | `{handleGrantDemoAccess}` | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && selectedDemoUsers.length > 0` | `{grantingAccess}` |  | TemplateEditor · l.2289 |
| «Revocando... / Revocar» | `{() => handleRevokeDemoAccess(du.user_id)}` | `isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0) && each demoUsers` | `{revokingUserId === du.user_id}` |  | TemplateEditor · l.2340 |
| «Cancelar» | `{() => setIsObjectiveModalOpen(false)}` | `isObjectiveModalOpen` |  |  | TemplateEditor · l.2407 |
| «Guardando... / Actualizar / Crear» | `{handleSaveObjective}` | `isObjectiveModalOpen` | `{isSaving}` |  | TemplateEditor · l.2413 |
| «Cancelar» | `{() => setIsModuleModalOpen(false)}` | `isModuleModalOpen` |  |  | TemplateEditor · l.2490 |
| «Guardando... / Actualizar / Crear» | `{handleSaveModule}` | `isModuleModalOpen` | `{isSaving}` |  | TemplateEditor · l.2496 |
| «[icon X]» · aria «Eliminar opción» | `{() => { const newOptions = indicatorForm.detalleOptions.filter((_, i) => i !== …}` | `isIndicatorModalOpen && indicatorForm.category === 'detalle' && each indicatorForm.detalleOptions && indicatorForm.detalleOptions.length > 2` |  |  | TemplateEditor · l.2800 |
| «Agregar opción» | `{() => { setIndicatorForm({ ...indicatorForm, detalleOptions: [...indicatorForm.…}` | `isIndicatorModalOpen && indicatorForm.category === 'detalle' && indicatorForm.detalleOptions.length < 15` |  |  | TemplateEditor · l.2816 |
| «Cancelar» | `{() => setIsIndicatorModalOpen(false)}` | `isIndicatorModalOpen` |  |  | TemplateEditor · l.2914 |
| «Guardando... / Actualizar / Crear» | `{handleSaveIndicator}` | `isIndicatorModalOpen` | `{isSaving}` | `testid=indicator-save-btn` | TemplateEditor · l.2920 |
| «×» | `{() => setIsVersionHistoryOpen(false)}` | `isVersionHistoryOpen` |  |  | TemplateEditor · l.2950 |
| «Cerrar» | `{() => setIsVersionHistoryOpen(false)}` | `isVersionHistoryOpen` |  |  | TemplateEditor · l.3004 |
| «[icon X]» · aria «Cerrar vista previa» | `{() => setIsPreviewOpen(false)}` | `isPreviewOpen && previewModule` |  |  | TemplateEditor · l.3034 |
| «Cancelar» | `{() => { setShowDeleteConfirm(false); setDeleteConfirmData(null); }}` | `showDeleteConfirm && deleteConfirmData` |  |  | TemplateEditor · l.3231 |
| «Eliminando... / Eliminar Permanentemente» | `{() => executeDelete(true)}` | `showDeleteConfirm && deleteConfirmData` | `{isDeleting}` |  | TemplateEditor · l.3240 |

**Links** (12)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ir al Panel» | `/dashboard` | `hasPermission === false` |  | TemplateEditor · l.1430 |
| «Ir al Panel» |  | `hasPermission === false` |  | TemplateEditor · l.1431 |
| «Volver a la lista» | `/admin/assessment-builder` | `!template` |  | TemplateEditor · l.1455 |
| «Volver a la lista» |  | `!template` |  | TemplateEditor · l.1456 |
| «Volver a la lista» | `/admin/assessment-builder` |  |  | TemplateEditor · l.1490 |
| «Volver a la lista» |  |  |  | TemplateEditor · l.1491 |
| «Calibración» | `/admin/assessment-builder/[*]/expectations` | `isDraft` |  | TemplateEditor · l.1643 |
| «Calibración» |  | `isDraft` |  | TemplateEditor · l.1644 |
| «Probar Demo» | `/demo/assessments/[*]` | `!(isDraft) && !(isArchived)` |  | TemplateEditor · l.1751 |
| «Probar Demo» |  | `!(isDraft) && !(isArchived)` |  | TemplateEditor · l.1752 |
| «Calibración» | `/admin/assessment-builder/[*]/expectations` | `!(isDraft) && !(isArchived)` |  | TemplateEditor · l.1785 |
| «Calibración» |  | `!(isDraft) && !(isArchived)` |  | TemplateEditor · l.1786 |

**Other things that react to a click** (5)

| Element | Text | Does | Shown when | Where |
|---|---|---|---|---|
| `div` |  | `{() => setIsObjectiveModalOpen(false)}` | `isObjectiveModalOpen` | TemplateEditor · l.2365 |
| `div` |  | `{() => setIsModuleModalOpen(false)}` | `isModuleModalOpen` | TemplateEditor · l.2430 |
| `div` |  | `{() => setIsIndicatorModalOpen(false)}` | `isIndicatorModalOpen` | TemplateEditor · l.2514 |
| `div` |  | `{() => setIsVersionHistoryOpen(false)}` | `isVersionHistoryOpen` | TemplateEditor · l.2938 |
| `div` |  | `{() => setIsPreviewOpen(false)}` | `isPreviewOpen && previewModule` | TemplateEditor · l.3020 |

**Fields** (33)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Nombre» | text |  |  | `isEditingTemplate` |  | TemplateEditor · l.1528 |
| «Descripción» | textarea |  |  | `isEditingTemplate` |  | TemplateEditor · l.1537 |
| «Agregar usuarios» | text | «Buscar por nombre o email...» |  | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen` |  | TemplateEditor · l.2223 |
| «Nombre *» | text | «{`Ej: ${ENTITY_LABELS.objective} 1`}» |  | `isObjectiveModalOpen` | `id=objective-name (id used by code)` | TemplateEditor · l.2382 |
| «Descripción» | textarea | «Descripción del objetivo...» |  | `isObjectiveModalOpen` | `id=objective-description (id used by code)` | TemplateEditor · l.2394 |
| «Nombre *» | text | «Ej: Conocimiento del Estudiante» |  | `isModuleModalOpen` | `id=module-name (id used by code)` | TemplateEditor · l.2447 |
| «Descripción» | textarea | «Ej: Práctica centrada en conocer el contexto de cada estudiante» |  | `isModuleModalOpen` | `id=module-description (id used by code)` | TemplateEditor · l.2459 |
| «Instrucciones» | textarea | «Ej: Para evaluar esta práctica, revise los registros de entrevistas individuales y compare con el plan de acompañamiento...» |  | `isModuleModalOpen` | `id=module-instructions (id used by code)` | TemplateEditor · l.2474 |
| «Nombre *» | text | «Ej: Conocimiento de contextos» |  | `isIndicatorModalOpen` | `id=indicator-name (id used by code)` | TemplateEditor · l.2533 |
| «Código» | text | «Ej: P1.1» |  | `isIndicatorModalOpen` | `id=indicator-code (id used by code)` | TemplateEditor · l.2544 |
| «Descripción» | textarea | «Descripción del indicador...» |  | `isIndicatorModalOpen` | `id=indicator-description (id used by code)` | TemplateEditor · l.2557 |
| «Orientaciones para interpretar el indicador» | textarea | «Instrucciones para el LLM al interpretar este indicador en el informe...» |  | `isIndicatorModalOpen` | `id=indicator-evaluation-guidance (id used by code)` | TemplateEditor · l.2574 |
| «Categoría *» | select | disabled: `{isFirstIndicatorLocked}` | «Cobertura (Sí/No)», «Frecuencia (Número)», «Profundidad (Niveles 0-4)», «Traspaso (Evidencia + Sugerencias)», «Detalle (Selección múltiple)» | `isIndicatorModalOpen` | `id=indicator-category (id used by code)` | TemplateEditor · l.2592 |
| «Por {FREQUENCY_UNIT_LABELS[unit]}» | checkbox |  |  | `isIndicatorModalOpen && indicatorForm.category === 'frecuencia' && each FREQUENCY_UNIT_OPTIONS` | `testid=frequency-allowed-unit-{unit}` | TemplateEditor · l.2629 |
| «Período por defecto *» | select |  | «(lista) Por {FREQUENCY_UNIT_LABELS[unit]}» | `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'` | `testid=frequency-default-unit id=frequency-default-unit (id used by code)` | TemplateEditor · l.2667 |
| «Valor mínimo» | number |  |  | `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'` | `testid=frequency-min id=frequency-min (id used by code)` | TemplateEditor · l.2694 |
| «Valor máximo» | number |  |  | `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'` | `testid=frequency-max id=frequency-max (id used by code)` | TemplateEditor · l.2705 |
| «Paso» | number | `min={0}` |  | `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'` | `testid=frequency-step id=frequency-step (id used by code)` | TemplateEditor · l.2716 |
| «Enlace de Evidencia (URL)» | text | «https://...» · disabled: `true` |  | `isIndicatorModalOpen && indicatorForm.category === 'traspaso'` |  | TemplateEditor · l.2750 |
| «Sugerencias de Mejora» | textarea | «Describe las sugerencias de mejora...» · disabled: `true` |  | `isIndicatorModalOpen && indicatorForm.category === 'traspaso'` |  | TemplateEditor · l.2761 |
| «{`Opción ${idx + 1}`}» | text | «{`Opción ${idx + 1}`}» · `maxLength={200}` |  | `isIndicatorModalOpen && indicatorForm.category === 'detalle' && each indicatorForm.detalleOptions` |  | TemplateEditor · l.2787 |
| «Nivel 0 - No implementado» | text | «Descriptor para nivel 0...» |  | `isIndicatorModalOpen && indicatorForm.category === 'profundidad'` |  | TemplateEditor · l.2852 |
| «Nivel 1 - Inicial» | text | «Descriptor para nivel 1...» |  | `isIndicatorModalOpen && indicatorForm.category === 'profundidad'` |  | TemplateEditor · l.2864 |
| «Nivel 2 - En desarrollo» | text | «Descriptor para nivel 2...» |  | `isIndicatorModalOpen && indicatorForm.category === 'profundidad'` |  | TemplateEditor · l.2876 |
| «Nivel 3 - Consolidado» | text | «Descriptor para nivel 3...» |  | `isIndicatorModalOpen && indicatorForm.category === 'profundidad'` |  | TemplateEditor · l.2888 |
| «Nivel 4 - Ejemplar» | text | «Descriptor para nivel 4...» |  | `isIndicatorModalOpen && indicatorForm.category === 'profundidad'` |  | TemplateEditor · l.2900 |
| «Sí» | radio | `{'preview-${indicator.id}'}` |  | `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'cobertura'` |  | TemplateEditor · l.3105 |
| «No» | radio | `{'preview-${indicator.id}'}` |  | `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'cobertura'` |  | TemplateEditor · l.3113 |
| «Valor» | number | «Valor» · disabled: `true` |  | `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'frecuencia'` |  | TemplateEditor · l.3123 |
| «{level} : {desc}» | radio | `{'preview-prof-${indicator.id}'}` · disabled: `true` |  | `each sorted && indicator.category === 'profundidad' && each ([0, 1, 2, 3, 4] as const) && desc` |  | TemplateEditor · l.3132 |
| «Adjunte link a carpeta con evidencia de sus respuestas» | url | «https://...» · disabled: `true` |  | `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'traspaso'` |  | TemplateEditor · l.3145 |
| «Mejoras sugeridas» | textarea | «¿Con la experiencia adquirida, qué mejoras sugieres...?» · disabled: `true` |  | `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'traspaso'` |  | TemplateEditor · l.3152 |
| «{opt}» | checkbox | disabled: `true` |  | `(!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'detalle' && (each (indicator.detalleOptions \|\| []))` |  | TemplateEditor · l.3161 |

**Table columns** (4)

| Text | Shown when | Where |
|---|---|---|
| «Nombre» | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0)` | TemplateEditor · l.2313 |
| «Email» | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0)` | TemplateEditor · l.2316 |
| «Acceso otorgado» | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0)` | TemplateEditor · l.2319 |
| «Acción» | `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0)` | TemplateEditor · l.2322 |

**Pop-ups** (11)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| «Editar {ENTITY_LABELS.objective} / Nuevo {ENTITY_LABELS.objective}» | written in this file | `isObjectiveModalOpen` |  | TemplateEditor · l.2363 |
| «Editar {ENTITY_LABELS.objective} / Nuevo {ENTITY_LABELS.objective}» | written in this file | `isObjectiveModalOpen` |  | TemplateEditor · l.2367 |
| «Editar {ENTITY_LABELS.module} / Nueva {ENTITY_LABELS.module}» | written in this file | `isModuleModalOpen` |  | TemplateEditor · l.2428 |
| «Editar {ENTITY_LABELS.module} / Nueva {ENTITY_LABELS.module}» | written in this file | `isModuleModalOpen` |  | TemplateEditor · l.2432 |
| «Editar {ENTITY_LABELS.indicator} / Nuevo {ENTITY_LABELS.indicator}» | written in this file | `isIndicatorModalOpen` |  | TemplateEditor · l.2512 |
| «Editar {ENTITY_LABELS.indicator} / Nuevo {ENTITY_LABELS.indicator}» | written in this file | `isIndicatorModalOpen` |  | TemplateEditor · l.2516 |
| «Historial de Versiones» | written in this file | `isVersionHistoryOpen` |  | TemplateEditor · l.2936 |
| «Historial de Versiones» | written in this file | `isVersionHistoryOpen` |  | TemplateEditor · l.2940 |
| «Vista Previa del Evaluador» | written in this file | `isPreviewOpen && previewModule` |  | TemplateEditor · l.3018 |
| «Vista Previa del Evaluador» | written in this file | `isPreviewOpen && previewModule` |  | TemplateEditor · l.3022 |
| «Confirmar Eliminación» | written in this file | `showDeleteConfirm && deleteConfirmData` |  | TemplateEditor · l.3206 |

**Toasts** (49)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar el template» |  | TemplateEditor · l.403 |
| success | «Template actualizado» |  | handleUpdateTemplate · l.439 |
| error | «Error al actualizar el template» |  | handleUpdateTemplate · l.442 |
| error | «El nombre del objetivo es requerido» | `!objectiveForm.name.trim()` | handleSaveObjective · l.466 |
| success | «{ENTITY_LABELS.objective} actualizado» | `editingObjective` | handleSaveObjective · l.494 |
| success | «{ENTITY_LABELS.objective} creado» | `!(editingObjective)` | handleSaveObjective · l.513 |
| error | «{msg}» |  | handleSaveObjective · l.519 |
| success | «{ENTITY_LABELS.objective} eliminado» |  | handleDeleteObjective · l.542 |
| error | «{msg}» |  | handleDeleteObjective · l.545 |
| error | «El nombre de la {ENTITY_LABELS.module} es requerido» | `!moduleForm.name.trim()` | handleSaveModule · l.569 |
| success | «{ENTITY_LABELS.module} actualizada» | `editingModule` | handleSaveModule · l.599 |
| success | «{ENTITY_LABELS.module} creada» | `!(editingModule)` | handleSaveModule · l.621 |
| error | «Error al guardar la {ENTITY_LABELS.module.toLowe…}» |  | handleSaveModule · l.627 |
| success | «{ENTITY_LABELS.module} eliminada» |  | handleDeleteModule · l.648 |
| error | «{msg}» |  | handleDeleteModule · l.651 |
| error | «El nombre del indicador es requerido» | `!indicatorForm.name.trim()` | handleSaveIndicator · l.776 |
| error | «{result.error!}» | `indicatorForm.category === 'profundidad' && !result.valid` | handleSaveIndicator · l.790 |
| error | «Los indicadores de frecuencia requieren al menos un período permitido» | `indicatorForm.category === 'frecuencia' && indicatorForm.frequencyUnitOptions.length === 0` | handleSaveIndicator · l.799 |
| error | «Configuración de frecuencia incompleta: {check.errors[0]}» | `indicatorForm.category === 'frecuencia' && !check.valid` | handleSaveIndicator · l.804 |
| error | «Los indicadores de detalle requieren al menos 2 opciones» | `indicatorForm.category === 'detalle' && filledOptions.length < 2` | handleSaveIndicator · l.813 |
| error | «Las opciones de detalle no pueden repetirse» | `indicatorForm.category === 'detalle' && unique.size !== filledOptions.length` | handleSaveIndicator · l.818 |
| success | «Indicador actualizado» | `editingIndicator` | handleSaveIndicator · l.885 |
| plain | «Atención: {data.expectationWarnings.le…} expectativa(s) ya no calzan con las nuevas reglas / y deben corregirse en Expectativas antes de publicar. {data.expectationWarnings.jo…}» | `editingIndicator && Array.isArray(data.expectationWarnings) && data.expectationWarnings.length > 0` | handleSaveIndicator · l.889 |
| success | «Indicador creado» | `!(editingIndicator)` | handleSaveIndicator · l.919 |
| error | «{msg}» |  | handleSaveIndicator · l.925 |
| success | «Indicador eliminado» |  | handleDeleteIndicator · l.952 |
| plain | «Los códigos de indicadores pueden no coincidir con el orden actual» |  | handleDeleteIndicator · l.953 |
| error | «{msg}» |  | handleDeleteIndicator · l.956 |
| error | «El template debe tener al menos una {ENTITY_LABELS.module.toLowe…} para ser publicado» | `modules.length === 0` | handlePublish · l.965 |
| error | «{indicatorBlocker}» | `indicatorBlocker` | handlePublish · l.971 |
| success | «Template publicado correctamente» |  | executePublish · l.1023 |
| error | «Error al publicar template» |  | executePublish · l.1026 |
| success | «Nueva versión borrador creada. Ahora puedes editar.» |  | handleDuplicate · l.1048 |
| error | «Error al duplicar template» |  | handleDuplicate · l.1053 |
| success | «Template archivado correctamente» |  | handleArchive · l.1092 |
| error | «Error al archivar template» |  | handleArchive · l.1096 |
| success | «Template restaurado correctamente» |  | handleRestore · l.1117 |
| error | «Error al restaurar template» |  | handleRestore · l.1122 |
| error | «Los templates publicados deben ser archivados antes de eliminarse» | `!template.is_archived` | handleDelete · l.1140 |
| success | «Template eliminado correctamente» |  | handleDelete · l.1165 |
| error | «Error al eliminar template» |  | handleDelete · l.1169 |
| success | «Template eliminado correctamente» |  | executeDelete · l.1194 |
| error | «Error al eliminar template» |  | executeDelete · l.1198 |
| success | «Acceso demo otorgado» |  | handleGrantDemoAccess · l.1329 |
| error | «Error al otorgar acceso demo» |  | handleGrantDemoAccess · l.1335 |
| success | «Acceso demo revocado» |  | handleRevokeDemoAccess · l.1357 |
| error | «Error al revocar acceso demo» |  | handleRevokeDemoAccess · l.1360 |
| success | «Enlace copiado al portapapeles» |  | copyDemoLink · l.1371 |
| error | «No se pudo copiar el enlace» |  | copyDemoLink · l.1373 |

**Messages set on the page** (19)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar el template» | `throw (shown by whoever catches it)` | `!templateRes.ok` | TemplateEditor · l.375 |
| «Error al actualizar el template» | `throw (shown by whoever catches it)` | `!response.ok` | handleUpdateTemplate · l.433 |
| «Error al actualizar el objetivo» | `throw (shown by whoever catches it)` | `editingObjective && !response.ok` | handleSaveObjective · l.487 |
| «Error al crear el objetivo» | `throw (shown by whoever catches it)` | `!(editingObjective) && !response.ok` | handleSaveObjective · l.508 |
| «Error al eliminar el objetivo» | `throw (shown by whoever catches it)` | `!response.ok` | handleDeleteObjective · l.536 |
| «Error al actualizar la {ENTITY_LABELS.module}» | `throw (shown by whoever catches it)` | `editingModule && !response.ok` | handleSaveModule · l.592 |
| «Error al crear la {ENTITY_LABELS.module}» | `throw (shown by whoever catches it)` | `!(editingModule) && !response.ok` | handleSaveModule · l.616 |
| «Error al eliminar la {ENTITY_LABELS.module}» | `throw (shown by whoever catches it)` | `!response.ok` | handleDeleteModule · l.644 |
| «Error al crear el indicador» | `throw (shown by whoever catches it)` | `!(editingIndicator) && !response.ok` | handleSaveIndicator · l.908 |
| «Error al eliminar el indicador» | `throw (shown by whoever catches it)` | `!response.ok` | handleDeleteIndicator · l.942 |
| «preview failed» | `throw (shown by whoever catches it)` | `!response.ok` | loadDeliveryPreview · l.987 |
| «Error al publicar» | `throw (shown by whoever catches it)` | `!response.ok` | executePublish · l.1017 |
| «Error al duplicar» | `throw (shown by whoever catches it)` | `!response.ok` | handleDuplicate · l.1044 |
| «Error al archivar template» | `throw (shown by whoever catches it)` | `!response.ok` | handleArchive · l.1089 |
| «Error al restaurar template» | `throw (shown by whoever catches it)` | `!response.ok` | handleRestore · l.1114 |
| «Error al eliminar template» | `throw (shown by whoever catches it)` | `!response.ok` | handleDelete · l.1162 |
| «Error al eliminar template» | `throw (shown by whoever catches it)` | `!response.ok` | executeDelete · l.1191 |
| «Error al otorgar acceso demo» | `throw (shown by whoever catches it)` | `!response.ok` | handleGrantDemoAccess · l.1327 |
| «Error al revocar acceso demo» | `throw (shown by whoever catches it)` | `!response.ok` | handleRevokeDemoAccess · l.1355 |

**Moves to another page from code** (5)

| Goes to | How | When | Where |
|---|---|---|---|
| `/admin/assessment-builder/[*]` | `router.push` |  | handleDuplicate · l.1050 |
| `/admin/assessment-builder` | `router.push` |  | handleArchive · l.1093 |
| `/admin/assessment-builder` | `router.push` |  | handleDelete · l.1166 |
| `/admin/assessment-builder` | `router.push` |  | executeDelete · l.1195 |
| `/login` | `router.push` |  | handleLogout · l.1381 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `canEdit = !isArchived && isAdmin` | TemplateEditor · l.1470 |

**Draws nothing when** (4)

| Condition | Where |
|---|---|
| `!templateId \|\| typeof templateId !== 'string' \|\| !userId \|\| hasPermission === false` | TemplateEditor · l.367 |
| `!template` | TemplateEditor · l.1260 |
| `previewCoberturaAnswer === null` | TemplateEditor · l.3075 |
| `previewCoberturaAnswer === false` | TemplateEditor · l.3076 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `hasPermission === false` |  | TemplateEditor · l.1417 |
| `MainLayout` |  | `!template` |  | TemplateEditor · l.1443 |
| `MainLayout` |  |  |  | TemplateEditor · l.1473 |
| `ResponsiveFunctionalPageHeader` | title: Constructor de Registros |  |  | TemplateEditor · l.1482 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (9)

| Name | Texts | Where |
|---|---|---|
| `STATUS_LABELS` | «Borrador», «Publicado», «Archivado» | l.58 |
| `msg` | «Error al guardar el objetivo» | handleSaveObjective · l.518 |
| `msg` | «Error al eliminar el objetivo» | handleDeleteObjective · l.544 |
| `msg` | «Error al eliminar la {ENTITY_LABELS.module}» | handleDeleteModule · l.650 |
| `msg` | «Error al guardar el indicador» | handleSaveIndicator · l.924 |
| `msg` | «Error al eliminar el indicador» | handleDeleteIndicator · l.955 |
| `publishIndicatorBlocker()` | «El template debe tener al menos un indicador para ser publicado» | publishIndicatorBlocker · l.95 |
| `publishDeliveryPreviewText()` | «Calculando cuántos cursos lo recibirán…», «No se pudo calcular cuántos cursos lo recibirán. Puede publicar igualmente.», «Al publicar, {preview.courses} curso(s) con docente asignado recibirán este registro.», «Al publicar, {preview.schools} escuela(s) con responsable asignado recibirán este registro.», «Por ahora ningún curso recibirá este registro; llegará cuando se asigne un docente o responsable.» | publishDeliveryPreviewText · l.106 |
| `TemplateEditor()` | «Para publicar: {check.errors[0]}» | TemplateEditor · l.2729 |

**Other texts written in the code (safety net: not tied to an element by the script)** (8)

| Text | Where |
|---|---|
| «Calculando cuántos cursos lo recibirán…» | publishDeliveryPreviewText · l.106 |
| «No se pudo calcular cuántos cursos lo recibirán. Puede publicar igualmente.» | publishDeliveryPreviewText · l.107 |
| «Al publicar, {preview.courses} curso(s) con docente asignado recibirán este registro.» | publishDeliveryPreviewText · l.109 |
| «Al publicar, {preview.schools} escuela(s) con responsable asignado recibirán este registro.» | publishDeliveryPreviewText · l.112 |
| «Por ahora ningún curso recibirá este registro; llegará cuando se asigne un docente o responsable.» | publishDeliveryPreviewText · l.114 |
| «Error al actualizar el indicador» | TemplateEditor · l.869 |
| «Agrega {ENTITY_LABELS.modules.toLow…} e indicadores antes de publicar» | TemplateEditor · l.1679 |
| «Publicar template» | TemplateEditor · l.1679 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (9)

| Kind | What | Where |
|---|---|---|
| listener | `document.addEventListener('keydown')` | TemplateEditor · l.326 |
| storage | `localStorage: rememberMe` | handleLogout · l.1379 |
| storage | `sessionStorage: sessionOnly` | handleLogout · l.1380 |
| mark | `testid=publish-delivery-preview` | TemplateEditor · l.1654 |
| mark | `testid=objective-card` | TemplateEditor · l.1868 |
| mark | `testid=module-card` | TemplateEditor · l.1967 |
| mark | `testid=indicator-row` | TemplateEditor · l.2078 |
| mark | `testid=frequency-config-hint` | TemplateEditor · l.2730 |
| address value | `[templateId] (part of the address)` | l.1 |

**Values shown from data** (19)

- `{statusStyle.label}` — TemplateEditor · l.1567, when `!(isEditingTemplate)`
- `{template.description}` — TemplateEditor · l.1572, when `!(isEditingTemplate) && template.description`
- `{publishDeliveryPreviewText(delivery…}` — TemplateEditor · l.1654, when `isDraft && isAdmin && publishStep === 'confirm'`
- `{module.instructions}` — TemplateEditor · l.2046, when `!(objectiveModules.length === 0) && each objectiveModules && module.isExpanded && module.instructions`
- `# {indIndex + 1}` — TemplateEditor · l.2085, when `module.isExpanded && !(!module.indicatorsLoaded) && (!((module.indicators \|\| []).length === 0)) && (each (module.indicators \|\| []))`
- `{indicator.code}` — TemplateEditor · l.2090, when `!(!module.indicatorsLoaded) && (!((module.indicators \|\| []).length === 0)) && (each (module.indicators \|\| [])) && indicator.code`
- `{indicator.name}` — TemplateEditor · l.2094, when `module.isExpanded && !(!module.indicatorsLoaded) && (!((module.indicators \|\| []).length === 0)) && (each (module.indicators \|\| []))`
- `{CATEGORY_LABELS[indicator.category]}` — TemplateEditor · l.2097, when `module.isExpanded && !(!module.indicatorsLoaded) && (!((module.indicators \|\| []).length === 0)) && (each (module.indicators \|\| []))`
- `{du.full_name} / —` — TemplateEditor · l.2330, when `isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0) && each demoUsers`
- `{du.email}` — TemplateEditor · l.2333, when `isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0) && each demoUsers`
- `{new Date(du.granted_at).toLocaleDat…}` — TemplateEditor · l.2336, when `isDemoSectionOpen && !(loadingDemoUsers) && !(demoUsers.length === 0) && each demoUsers`
- `{new Date(version.createdAt).toLocal…}` — TemplateEditor · l.2983, when `isVersionHistoryOpen && !(loadingVersions) && !(versions.length === 0) && each versions`
- `{version.stats.modules} {ENTITY_LABELS.modules.toLowerCase()}` — TemplateEditor · l.2995, when `isVersionHistoryOpen && !(loadingVersions) && !(versions.length === 0) && each versions`
- `{previewModule.description}` — TemplateEditor · l.3049, when `isPreviewOpen && previewModule && previewModule.description`
- `{previewModule.instructions}` — TemplateEditor · l.3054, when `isPreviewOpen && previewModule && previewModule.instructions`
- `{CATEGORY_LABELS[indicator.category]}` — TemplateEditor · l.3082, when `isPreviewOpen && previewModule && !(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted`
- `{indicator.code}` — TemplateEditor · l.3092, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.code`
- `{indicator.description}` — TemplateEditor · l.3097, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.description`
- `• {deleteConfirmData.counts.modules} {ENTITY_LABELS.modules.toLowerCase()}` — TemplateEditor · l.3223, when `showDeleteConfirm && deleteConfirmData && deleteConfirmData.counts`

**Other texts on screen** (97)

- «Cargando...» — TemplateEditor · l.1409, when `loading \|\| hasPermission === null`
- «No tienes permiso para editar templates de registro.» — TemplateEditor · l.1429, when `hasPermission === false`
- «Hay {usageStats.instanceCount} registro s asignado s con {usageStats.responseCount} respuesta s registrada s . Los cambios que realices afectarán a los nuevos registros. Las respuestas existentes mantendrán su snapshot actual.» — TemplateEditor · l.1510, when `!isDraft && usageStats?.hasResponses`
- «Nombre» (label) — TemplateEditor · l.1527, when `isEditingTemplate`
- «Descripción» (label) — TemplateEditor · l.1536, when `isEditingTemplate`
- «Vía de Evolución: {AREA_LABELS[template.area]}» — TemplateEditor · l.1575, when `!(isEditingTemplate)`
- «Versión: {template.version}» — TemplateEditor · l.1576, when `!(isEditingTemplate)`
- «Modo edición - Puedes modificar el template / Modo lectura - Solo visualización» — TemplateEditor · l.1612, when `isDraft`
- «¿Publicar este template?» — TemplateEditor · l.1653, when `isDraft && isAdmin && publishStep === 'confirm'`
- «Template archivado v {template.version} - No disponible para nuevos registros» — TemplateEditor · l.1692, when `!(isDraft) && isArchived`
- «Template publicado v{template.version} - Puedes editar / Template publicado v{template.version} - Solo lectura» — TemplateEditor · l.1745, when `!(isDraft) && !(isArchived)`
- «(con {usageStats.responseCount} respuestas)» — TemplateEditor · l.1747, when `!(isDraft) && !(isArchived) && usageStats?.hasResponses`
- «{objectives.length} objetivo s» — TemplateEditor · l.1830
- «Agrega {ENTITY_LABELS.objectives.toLowerCas…} para organizar las {ENTITY_LABELS.modules.toLowerCase()} e indicadores que componen el registro» — TemplateEditor · l.1848, when `objectives.length === 0`
- «Sin {ENTITY_LABELS.modules.toLowerCase()} . Agrega {ENTITY_LABELS.modules.toLow…} usando el botón de arriba.» — TemplateEditor · l.1961, when `!(objectives.length === 0) && each objectives && objective.isExpanded && objectiveModules.length === 0`
- «Instrucciones:» — TemplateEditor · l.2045, when `!(objectiveModules.length === 0) && each objectiveModules && module.isExpanded && module.instructions`
- «Cargando indicadores...» — TemplateEditor · l.2068, when `!(objectiveModules.length === 0) && each objectiveModules && module.isExpanded && !module.indicatorsLoaded`
- «Sin indicadores. Agrega indicadores usando el botón de arriba.» — TemplateEditor · l.2070, when `each objectiveModules && module.isExpanded && !(!module.indicatorsLoaded) && ((module.indicators \|\| []).length === 0)`
- «{ENTITY_LABELS.indicator} de cobertura bloqueado (primer {ENTITY_LABELS.indicator.toL…})» (title) — TemplateEditor · l.2087, when `!(!module.indicatorsLoaded) && (!((module.indicators \|\| []).length === 0)) && (each (module.indicators \|\| [])) && isLockedCobertura`
- «/demo/assessments/ {template.id}» — TemplateEditor · l.2210, when `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen`
- «Agregar usuarios» (label) — TemplateEditor · l.2217, when `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen`
- «Buscando...» — TemplateEditor · l.2231, when `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && demoSearching`
- «Cargando usuarios...» — TemplateEditor · l.2303, when `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && loadingDemoUsers`
- «Ningún usuario tiene acceso demo a este template.» — TemplateEditor · l.2306, when `template.status === 'published' && !isArchived && isAdmin && isDemoSectionOpen && !(loadingDemoUsers) && demoUsers.length === 0`
- «Nombre *» (label) — TemplateEditor · l.2379, when `isObjectiveModalOpen`
- «Descripción» (label) — TemplateEditor · l.2393, when `isObjectiveModalOpen`
- «Nombre *» (label) — TemplateEditor · l.2444, when `isModuleModalOpen`
- «Descripción» (label) — TemplateEditor · l.2458, when `isModuleModalOpen`
- «Breve resumen de esta práctica. Aparece como subtítulo bajo el nombre — siempre visible para el evaluador. (1-2 oraciones)» — TemplateEditor · l.2468, when `isModuleModalOpen`
- «Instrucciones» (label) — TemplateEditor · l.2473, when `isModuleModalOpen`
- «Guía detallada para el evaluador. Aparece en un recuadro azul al expandir la sección. Explica qué evidencia buscar y cómo evaluar los indicadores.» — TemplateEditor · l.2483, when `isModuleModalOpen`
- «Nombre *» (label) — TemplateEditor · l.2530, when `isIndicatorModalOpen`
- «Código» (label) — TemplateEditor · l.2543, when `isIndicatorModalOpen`
- «Descripción» (label) — TemplateEditor · l.2556, when `isIndicatorModalOpen`
- «Aparece como texto de ayuda junto al indicador cuando el evaluador lo completa. Aclara qué se está midiendo.» — TemplateEditor · l.2566, when `isIndicatorModalOpen`
- «Orientaciones para interpretar el indicador» (label) — TemplateEditor · l.2571, when `isIndicatorModalOpen`
- «Instrucciones para la IA al generar el informe a partir de las respuestas del registro. Ejemplo: &quot;Realizar esto más de una vez al año no es necesario — no señalar baja frecuencia como problema.&quot;» — TemplateEditor · l.2583, when `isIndicatorModalOpen`
- «Categoría *» (label) — TemplateEditor · l.2589, when `isIndicatorModalOpen`
- «El primer indicador de cada práctica siempre es de tipo Cobertura» — TemplateEditor · l.2609, when `isIndicatorModalOpen && isFirstIndicatorLocked`
- «Períodos permitidos» — TemplateEditor · l.2618, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «(selecciona al menos uno)» — TemplateEditor · l.2620, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «El docente podrá elegir entre estas opciones al responder» — TemplateEditor · l.2624, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «Por {FREQUENCY_UNIT_LABELS[unit]}» (label) — TemplateEditor · l.2628, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia' && each FREQUENCY_UNIT_OPTIONS`
- «Debes seleccionar al menos un período» — TemplateEditor · l.2659, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia' && indicatorForm.frequencyUnitOptions.length === 0`
- «Período por defecto *» (label) — TemplateEditor · l.2664, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «Se muestra seleccionado al docente hasta que elija otro período permitido» — TemplateEditor · l.2681, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «Rango de puntuación» — TemplateEditor · l.2686, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «El puntaje del indicador se normaliza entre el mínimo y el máximo. Requerido para publicar.» — TemplateEditor · l.2689, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «Valor mínimo» (label) — TemplateEditor · l.2693, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «Valor máximo» (label) — TemplateEditor · l.2704, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «Paso» (label) — TemplateEditor · l.2715, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia'`
- «Para publicar: {check.errors[0]}» — TemplateEditor · l.2730, when `isIndicatorModalOpen && indicatorForm.category === 'frecuencia' && !(check.valid)`
- «Vista previa de campos Traspaso» — TemplateEditor · l.2741, when `isIndicatorModalOpen && indicatorForm.category === 'traspaso'`
- «Los docentes verán estos dos campos al responder este indicador» — TemplateEditor · l.2743, when `isIndicatorModalOpen && indicatorForm.category === 'traspaso'`
- «Enlace de Evidencia (URL)» (label) — TemplateEditor · l.2747, when `isIndicatorModalOpen && indicatorForm.category === 'traspaso'`
- «Sugerencias de Mejora» (label) — TemplateEditor · l.2758, when `isIndicatorModalOpen && indicatorForm.category === 'traspaso'`
- «Opciones de selección» — TemplateEditor · l.2776, when `isIndicatorModalOpen && indicatorForm.category === 'detalle'`
- «(mínimo 2, máximo 15)» — TemplateEditor · l.2778, when `isIndicatorModalOpen && indicatorForm.category === 'detalle'`
- «El evaluador podrá marcar todas las que aplican» — TemplateEditor · l.2782, when `isIndicatorModalOpen && indicatorForm.category === 'detalle'`
- «Debes ingresar al menos 2 opciones» — TemplateEditor · l.2832, when `isIndicatorModalOpen && indicatorForm.category === 'detalle' && indicatorForm.detalleOptions.map(o => o.trim()).filter(o => o.length > 0).length < 2`
- «Descriptores de nivel» — TemplateEditor · l.2842, when `isIndicatorModalOpen && indicatorForm.category === 'profundidad'`
- «(al menos uno requerido)» — TemplateEditor · l.2844, when `isIndicatorModalOpen && indicatorForm.category === 'profundidad'`
- «Nivel 0 - No implementado» (label) — TemplateEditor · l.2849, when `isIndicatorModalOpen && indicatorForm.category === 'profundidad'`
- «Nivel 1 - Inicial» (label) — TemplateEditor · l.2861, when `isIndicatorModalOpen && indicatorForm.category === 'profundidad'`
- «Nivel 2 - En desarrollo» (label) — TemplateEditor · l.2873, when `isIndicatorModalOpen && indicatorForm.category === 'profundidad'`
- «Nivel 3 - Consolidado» (label) — TemplateEditor · l.2885, when `isIndicatorModalOpen && indicatorForm.category === 'profundidad'`
- «Nivel 4 - Ejemplar» (label) — TemplateEditor · l.2897, when `isIndicatorModalOpen && indicatorForm.category === 'profundidad'`
- «Cargando versiones...» — TemplateEditor · l.2960, when `isVersionHistoryOpen && loadingVersions`
- «No hay versiones publicadas aún.» — TemplateEditor · l.2966, when `isVersionHistoryOpen && !(loadingVersions) && versions.length === 0`
- «Publica el template para crear la primera versión.» — TemplateEditor · l.2969, when `isVersionHistoryOpen && !(loadingVersions) && versions.length === 0`
- «Versión {version.version}» — TemplateEditor · l.2980, when `isVersionHistoryOpen && !(loadingVersions) && !(versions.length === 0) && each versions`
- «{version.stats.objectives} objetivos» — TemplateEditor · l.2994, when `!(loadingVersions) && !(versions.length === 0) && each versions && version.stats.objectives > 0`
- «{version.stats.indicators} indicadores» — TemplateEditor · l.2996, when `isVersionHistoryOpen && !(loadingVersions) && !(versions.length === 0) && each versions`
- «Así verá esta práctica quien complete el registro» — TemplateEditor · l.3032, when `isPreviewOpen && previewModule`
- «Cargando indicadores...» — TemplateEditor · l.3062, when `isPreviewOpen && previewModule && !previewModule.indicatorsLoaded`
- «Esta práctica aún no tiene indicadores.» — TemplateEditor · l.3064, when `isPreviewOpen && previewModule && !(!previewModule.indicatorsLoaded) && ((previewModule.indicators \|\| []).length === 0)`
- «Sí» (label) — TemplateEditor · l.3104, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'cobertura'`
- «No» (label) — TemplateEditor · l.3112, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'cobertura'`
- «{level} : {desc}» (label) — TemplateEditor · l.3131, when `each sorted && indicator.category === 'profundidad' && each ([0, 1, 2, 3, 4] as const) && desc`
- «Adjunte link a carpeta con evidencia de sus respuestas» (label) — TemplateEditor · l.3142, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'traspaso'`
- «El archivo enlazado debe ser accesible para cualquier persona con el link» — TemplateEditor · l.3146, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'traspaso'`
- «Mejoras sugeridas» (label) — TemplateEditor · l.3149, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'traspaso'`
- «Selecciona todas las que aplican:» — TemplateEditor · l.3158, when `!(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'detalle'`
- «{opt}» (label) — TemplateEditor · l.3160, when `(!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'detalle' && (each (indicator.detalleOptions \|\| []))`
- «Sin opciones definidas» — TemplateEditor · l.3166, when `(!((previewModule.indicators \|\| []).length === 0)) && each sorted && indicator.category === 'detalle' && ((!indicator.detalleOptions \|\| indicator.detalleOptions.length === 0))`
- «Seleccione Sí o No para ver cómo se comporta el registro» — TemplateEditor · l.3178, when `isPreviewOpen && previewModule && !(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && previewCoberturaAnswer === null && sorted.length > 1`
- «Esta práctica no se implementa en este establecimiento» — TemplateEditor · l.3183, when `isPreviewOpen && previewModule && !(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && previewCoberturaAnswer === false`
- «Los demás indicadores no se mostrarán al evaluador» — TemplateEditor · l.3184, when `isPreviewOpen && previewModule && !(!previewModule.indicatorsLoaded) && (!((previewModule.indicators \|\| []).length === 0)) && previewCoberturaAnswer === false`
- «Comportamiento real:» — TemplateEditor · l.3195, when `isPreviewOpen && previewModule`
- «El primer indicador (Cobertura) actúa como filtro. Pruebe seleccionando Sí o No arriba para ver cómo cambia la vista del evaluador.» — TemplateEditor · l.3195, when `isPreviewOpen && previewModule`
- «¿Estás seguro de eliminar el template» — TemplateEditor · l.3212, when `showDeleteConfirm && deleteConfirmData`
- «&quot; {template.name} &quot;» — TemplateEditor · l.3212, when `showDeleteConfirm && deleteConfirmData`
- «⚠️ Este template tiene datos asociados:» — TemplateEditor · l.3217, when `showDeleteConfirm && deleteConfirmData && deleteConfirmData.counts`
- «• {deleteConfirmData.counts.instances} registros» — TemplateEditor · l.3220, when `showDeleteConfirm && deleteConfirmData && deleteConfirmData.counts`
- «• {deleteConfirmData.counts.responses} respuestas» — TemplateEditor · l.3221, when `showDeleteConfirm && deleteConfirmData && deleteConfirmData.counts`
- «• {deleteConfirmData.counts.snapshots} versiones guardadas» — TemplateEditor · l.3222, when `showDeleteConfirm && deleteConfirmData && deleteConfirmData.counts`
- «Esta acción es permanente y no se puede deshacer.» — TemplateEditor · l.3226, when `showDeleteConfirm && deleteConfirmData && deleteConfirmData.counts`

**Reads and writes the database directly:** `table:profiles` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/layout/FunctionalPageHeader.tsx`
- `lib/services/assessment-builder/frequencyConfig.ts`
- `lib/validation/profundidadValidator.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/assessment-builder/templates/[templateId]` | DELETE, GET, PUT | `pages/admin/assessment-builder/[templateId]/index.tsx:1147`, `pages/admin/assessment-builder/[templateId]/index.tsx:1181`, `pages/admin/assessment-builder/[templateId]/index.tsx:1182`, `pages/admin/assessment-builder/[templateId]/index.tsx:372` +1 |
| `/api/admin/assessment-builder/templates/[templateId]/archive` | POST | `pages/admin/assessment-builder/[templateId]/index.tsx:1083`, `pages/admin/assessment-builder/[templateId]/index.tsx:1108` |
| `/api/admin/assessment-builder/templates/[templateId]/delivery-preview` | GET | `pages/admin/assessment-builder/[templateId]/index.tsx:986` |
| `/api/admin/assessment-builder/templates/[templateId]/demo-access` | DELETE, GET, POST | `pages/admin/assessment-builder/[templateId]/index.tsx:1264`, `pages/admin/assessment-builder/[templateId]/index.tsx:1318`, `pages/admin/assessment-builder/[templateId]/index.tsx:1346` |
| `/api/admin/assessment-builder/templates/[templateId]/duplicate` | POST | `pages/admin/assessment-builder/[templateId]/index.tsx:1036` |
| `/api/admin/assessment-builder/templates/[templateId]/modules` | GET, POST | `pages/admin/assessment-builder/[templateId]/index.tsx:396`, `pages/admin/assessment-builder/[templateId]/index.tsx:602` |
| `/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]` | DELETE, PUT | `pages/admin/assessment-builder/[templateId]/index.tsx:578`, `pages/admin/assessment-builder/[templateId]/index.tsx:638` |
| `/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]/indicators` | GET, POST | `pages/admin/assessment-builder/[templateId]/index.tsx:1213`, `pages/admin/assessment-builder/[templateId]/index.tsx:1242`, `pages/admin/assessment-builder/[templateId]/index.tsx:898` |
| `/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]/indicators/[indicatorId]` | DELETE, PUT | `pages/admin/assessment-builder/[templateId]/index.tsx:858`, `pages/admin/assessment-builder/[templateId]/index.tsx:936` |
| `/api/admin/assessment-builder/templates/[templateId]/objectives` | GET, POST | `pages/admin/assessment-builder/[templateId]/index.tsx:389`, `pages/admin/assessment-builder/[templateId]/index.tsx:496` |
| `/api/admin/assessment-builder/templates/[templateId]/objectives/[objectiveId]` | DELETE, PUT | `pages/admin/assessment-builder/[templateId]/index.tsx:474`, `pages/admin/assessment-builder/[templateId]/index.tsx:530` |
| `/api/admin/assessment-builder/templates/[templateId]/publish` | POST | `pages/admin/assessment-builder/[templateId]/index.tsx:1009` |
| `/api/admin/assessment-builder/templates/[templateId]/versions` | GET | `pages/admin/assessment-builder/[templateId]/index.tsx:1065` |
| `/api/admin/users/search` | GET | `pages/admin/assessment-builder/[templateId]/index.tsx:1294` |

## /admin/assessment-builder/create

File `pages/admin/assessment-builder/create.tsx` · 459 lines · frame: MainLayout

### Who reaches it

- Menu: no entry.
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.46 `router.push → /login  (when !session?.user)`
  - l.69 `isAdmin = roles?.some((r: any) => r.role_type === 'admin') \|\| false`
  - l.231 `router.push → /login`
  - l.258 `No tienes permiso para crear templates de registro.`
- Linked from: `pages/admin/assessment-builder/index.tsx:494`, `pages/admin/assessment-builder/index.tsx:533`, `pages/api/qa/seed-codebase-index.ts:190`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/pages/admin/assessment-builder-create-via.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | sent to /dashboard |
| lider_generacion | — | sent to /dashboard |
| lider_comunidad | — | sent to /dashboard |
| supervisor_de_red | — | sent to /dashboard |
| community_manager | — | sent to /dashboard |
| docente | — | sent to /dashboard |
| encargado_licitacion | — | sent to /dashboard |

### What the page file itself draws

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Acceso Denegado» | h1 | `hasPermission === false` | CreateTemplate · l.257 |
| «Nuevo Template de Registro» | h2 |  | CreateTemplate · l.298 |

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «&#9696; Guardando... / Crear Template» (submits the form) |  |  | `{isSaving}` |  | CreateTemplate · l.433 |

**Links** (6)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ir al Panel» | `/dashboard` | `hasPermission === false` |  | CreateTemplate · l.259 |
| «Ir al Panel» |  | `hasPermission === false` |  | CreateTemplate · l.260 |
| «Volver a la lista» | `/admin/assessment-builder` |  |  | CreateTemplate · l.288 |
| «Volver a la lista» |  |  |  | CreateTemplate · l.289 |
| «Cancelar» | `/admin/assessment-builder` |  |  | CreateTemplate · l.428 |
| «Cancelar» |  |  |  | CreateTemplate · l.429 |

**Fields** (4)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Vía de Evolución *» | select |  | «(lista) {label} (Próximamente)» |  | `id=area (id used by code)` | CreateTemplate · l.310 |
| «Nivel *» | select | disabled: `{loadingGrades}` | «Selecciona un nivel», «(lista) {grade.name} (GT)» | `!(isSchoolVia)` | `id=grade_id (id used by code)` | CreateTemplate · l.344 |
| «Nombre del Template *» | text | «Ej: Registro de Personalización 2026» · also `onMouseDown={(e) => { focusedAtMouseDownRef.current = document.activeElement === e.currentTa…} · onFocus={(e) => { if (e.target.value && e.target.value === autoGeneratedNameRef.current)…}` |  |  | `testid=template-name-input id=name (id used by code)` | CreateTemplate · l.372 |
| «Descripción» | textarea | «Descripción opcional del template...» |  |  | `id=description (id used by code)` | CreateTemplate · l.413 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{handleSubmit}` |  | CreateTemplate · l.304 |

**Toasts** (3)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Los consultores solo tienen acceso de lectura al constructor de registros.» | `isConsultor && !isAdmin` | checkAuth · l.73 |
| success | «Template creado exitosamente» |  | handleSubmit · l.217 |
| error | «Error al crear el template» |  | handleSubmit · l.221 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al crear el template» | `throw (shown by whoever catches it)` | `!response.ok` | handleSubmit · l.214 |

**Moves to another page from code** (4)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.46 |
| `/admin/assessment-builder` | `router.push` | `isConsultor && !isAdmin` | checkAuth · l.74 |
| `/admin/assessment-builder/[*]` | `router.push` |  | handleSubmit · l.218 |
| `/login` | `router.push` |  | handleLogout · l.231 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `isAdmin = roles?.some((r: any) => r.role_type === 'admin') \|\| false` | checkAuth · l.69 |

**Draws nothing when** (3)

| Condition | Where |
|---|---|
| `!formData.area \|\| !viaRules` | CreateTemplate · l.119 |
| `!isSchoolVia && !formData.grade_id` | CreateTemplate · l.120 |
| `!isSchoolVia && !grade` | CreateTemplate · l.123 |

**Pieces placed here, with the texts and settings handed to them** (3)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `hasPermission === false` |  | CreateTemplate · l.246 |
| `MainLayout` |  |  |  | CreateTemplate · l.271 |
| `ResponsiveFunctionalPageHeader` | title: Constructor de Registros · subtitle: Crear nuevo template |  |  | CreateTemplate · l.280 |

**Other texts written in the code (safety net: not tied to an element by the script)** (2)

| Text | Where |
|---|---|
| «El área de transformación es requerida» | CreateTemplate · l.180 |
| «Cargando las reglas de asignación por vía…» | CreateTemplate · l.184 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| storage | `localStorage: rememberMe` | handleLogout · l.229 |
| storage | `sessionStorage: sessionOnly` | handleLogout · l.230 |
| mark | `testid=template-school-via-note` | CreateTemplate · l.335 |

**Values shown from data** (3)

- `{errors.area}` — CreateTemplate · l.327, when `errors.area`
- `{errors.grade_id}` — CreateTemplate · l.360, when `!(isSchoolVia) && errors.grade_id`
- `{errors.name}` — CreateTemplate · l.400, when `errors.name`

**Other texts on screen** (12)

- «Cargando...» — CreateTemplate · l.238, when `hasPermission === null`
- «No tienes permiso para crear templates de registro.» — CreateTemplate · l.258, when `hasPermission === false`
- «Crea un nuevo template de registro para una vía de evolución» — CreateTemplate · l.300
- «Vía de Evolución *» (label) — CreateTemplate · l.307
- «Selecciona la vía de evolución para este template» — CreateTemplate · l.329
- «Esta vía se asigna a una persona del equipo directivo de cada escuela, elegida en Contexto Transversal. El template no lleva nivel.» — CreateTemplate · l.336, when `isSchoolVia`
- «Nivel *» (label) — CreateTemplate · l.341, when `!(isSchoolVia)`
- «Selecciona el nivel educativo para este template. (GT) indica niveles de Generación Tractor.» — CreateTemplate · l.362, when `!(isSchoolVia)`
- «Nombre del Template *» (label) — CreateTemplate · l.369
- «Nombre generado automáticamente. Puedes modificarlo.» — CreateTemplate · l.403, when `formData.name && formData.name === autoGeneratedNameRef.current`
- «Descripción» (label) — CreateTemplate · l.410
- «Una breve descripción del propósito de este template» — CreateTemplate · l.422

**Reads and writes the database directly:** `table:profiles` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/layout/FunctionalPageHeader.tsx`
- `lib/services/assessment-builder/viaRules.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/assessment-builder/grades` | GET | `pages/admin/assessment-builder/create.tsx:88` |
| `/api/admin/assessment-builder/templates` | GET, POST | `pages/admin/assessment-builder/create.tsx:137`, `pages/admin/assessment-builder/create.tsx:200` |

## /admin/assessment-builder

File `pages/admin/assessment-builder/index.tsx` · 804 lines · frame: MainLayout

### Who reaches it

- Menu: Gestor de Cambio › «Constructor de Registros» → `/admin/assessment-builder` — admin or consultor; the group: everyone signed in (`Sidebar.tsx` l.277)
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.64 `router.push → /login  (when !session?.user)`
  - l.348 `router.push → /login`
  - l.375 `No tienes permiso para acceder al Constructor de Registros.`
- Linked from: `components/layout/Sidebar.tsx:279`, `middleware.ts:224`, `pages/admin/assessment-builder/[templateId]/expectations.tsx:1027`, `pages/admin/assessment-builder/[templateId]/expectations.tsx:469`, `pages/admin/assessment-builder/[templateId]/index.tsx:1093`, `pages/admin/assessment-builder/[templateId]/index.tsx:1166`, `pages/admin/assessment-builder/[templateId]/index.tsx:1195`, `pages/admin/assessment-builder/[templateId]/index.tsx:1455`, `pages/admin/assessment-builder/[templateId]/index.tsx:1490`, `pages/admin/assessment-builder/[templateId]/index.tsx:404`, `pages/admin/assessment-builder/create.tsx:288`, `pages/admin/assessment-builder/create.tsx:428` and 2 more
- Tests: no browser test that CI runs.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | yes | pass |
| equipo_directivo | no | sent to /dashboard |
| lider_generacion | no | sent to /dashboard |
| lider_comunidad | no | sent to /dashboard |
| supervisor_de_red | no | sent to /dashboard |
| community_manager | no | sent to /dashboard |
| docente | no | sent to /dashboard |
| encargado_licitacion | no | sent to /dashboard |

### What the page file itself draws

**Titles** (6)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Acceso Denegado» | h1 | `hasPermission === false` | AssessmentBuilderIndex · l.374 |
| «Quién responde cada vía» | h2 | `activeTab === 'active' && viaRules` | AssessmentBuilderIndex · l.448 |
| «No hay templates archivados» | h3 | `!(loading) && filteredTemplates.length === 0 && activeTab === 'archived'` | AssessmentBuilderIndex · l.513 |
| «No hay templates todavía / No se encontraron templates» | h3 | `!(loading) && filteredTemplates.length === 0 && !(activeTab === 'archived')` | AssessmentBuilderIndex · l.523 |
| «Confirmar Eliminación» | h3 | `deleteConfirmation` | AssessmentBuilderIndex · l.682 |
| «Duplicar Template» | h3 | `duplicateModal` | AssessmentBuilderIndex · l.727 |

**Buttons** (10)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Activos» | `{() => setActiveTab('active')}` |  |  |  | AssessmentBuilderIndex · l.421 |
| «Archivados» | `{() => setActiveTab('archived')}` |  |  |  | AssessmentBuilderIndex · l.431 |
| «[icon Copy]» · tooltip «Duplicar» | `{() => openDuplicateModal(template)}` | `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates && isAdmin && !template.is_archived` |  |  | AssessmentBuilderIndex · l.623 |
| «[icon Archive]» · tooltip «Archivar» | `{() => handleArchive(template)}` | `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates && isAdmin && template.status === 'published' && !template.is_archived` | `{isArchiving === template.id}` |  | AssessmentBuilderIndex · l.634 |
| «[icon RotateCcw]» · tooltip «Restaurar» | `{() => handleRestore(template)}` | `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates && isAdmin && template.is_archived` | `{isArchiving === template.id}` |  | AssessmentBuilderIndex · l.646 |
| «[icon Trash2]» · tooltip «Eliminar» | `{() => handleDelete(template)}` | `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates && (isAdmin && (template.status === 'draft' \|\| template.is_archived))` | `{isDeleting === template.id}` |  | AssessmentBuilderIndex · l.658 |
| «Cancelar» | `{() => setDeleteConfirmation(null)}` | `deleteConfirmation` |  |  | AssessmentBuilderIndex · l.705 |
| «Eliminando... / Eliminar Permanentemente» | `{() => executeDelete(deleteConfirmation.template.id, true)}` | `deleteConfirmation` | `{isDeleting === deleteConfirmation.template.id}` |  | AssessmentBuilderIndex · l.711 |
| «Cancelar» | `{closeDuplicateModal}` | `duplicateModal` | `{isDuplicating}` |  | AssessmentBuilderIndex · l.781 |
| «Duplicando... / Duplicar Template» | `{handleDuplicate}` | `duplicateModal` | `{isDuplicating \|\| !duplicateReady}` |  | AssessmentBuilderIndex · l.788 |

**Links** (8)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ir al Panel» | `/dashboard` | `hasPermission === false` |  | AssessmentBuilderIndex · l.376 |
| «Ir al Panel» |  | `hasPermission === false` |  | AssessmentBuilderIndex · l.377 |
| «Nuevo Template» | `/admin/assessment-builder/create` | `activeTab === 'active' && isAdmin` |  | AssessmentBuilderIndex · l.494 |
| «Nuevo Template» |  | `activeTab === 'active' && isAdmin` | `testid=create-template-btn` | AssessmentBuilderIndex · l.495 |
| «Crear Template» | `/admin/assessment-builder/create` | `!(loading) && filteredTemplates.length === 0 && !(activeTab === 'archived') && templates.length === 0 && isAdmin` |  | AssessmentBuilderIndex · l.533 |
| «Crear Template» |  | `!(loading) && filteredTemplates.length === 0 && !(activeTab === 'archived') && templates.length === 0 && isAdmin` |  | AssessmentBuilderIndex · l.534 |
| «[icon Eye]» | `/admin/assessment-builder/[*]` | `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates` |  | AssessmentBuilderIndex · l.608 |
| «[icon Eye]» · tooltip «{template.is_archived \|\| !isAdmin ? 'Ver' : 'Editar'}» |  | `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates` |  | AssessmentBuilderIndex · l.609 |

**Fields** (4)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | select |  | «Todos los estados», «Borrador», «Publicado» |  |  | AssessmentBuilderIndex · l.471 |
|  | select |  | «Todas las áreas», «(lista) {label}» |  |  | AssessmentBuilderIndex · l.481 |
| «Nombre del nuevo template *» | text | «Nombre del template» |  | `duplicateModal` | `id=duplicate-name (id used by code)` | AssessmentBuilderIndex · l.740 |
| «Nivel *» | select |  | «Selecciona un nivel», «(lista) {grade.name} (GT)» | `duplicateModal && !(duplicateIsSchoolVia)` | `id=duplicate-grade (id used by code)` | AssessmentBuilderIndex · l.760 |

**Table columns** (6)

| Text | Shown when | Where |
|---|---|---|
| «Nombre» | `!(loading) && !(filteredTemplates.length === 0)` | AssessmentBuilderIndex · l.549 |
| «Área» | `!(loading) && !(filteredTemplates.length === 0)` | AssessmentBuilderIndex · l.552 |
| «Versión» | `!(loading) && !(filteredTemplates.length === 0)` | AssessmentBuilderIndex · l.555 |
| «Estado» | `!(loading) && !(filteredTemplates.length === 0)` | AssessmentBuilderIndex · l.558 |
| «Actualizado» | `!(loading) && !(filteredTemplates.length === 0)` | AssessmentBuilderIndex · l.561 |
| «Acciones» | `!(loading) && !(filteredTemplates.length === 0)` | AssessmentBuilderIndex · l.564 |

**Pop-ups** (2)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| «Confirmar Eliminación» | written in this file | `deleteConfirmation` |  | AssessmentBuilderIndex · l.680 |
| «Duplicar Template» | written in this file | `duplicateModal` |  | AssessmentBuilderIndex · l.725 |

**Browser confirm()** (2)

| Question | When | Where |
|---|---|---|
| «¿Estás seguro de eliminar el template "{template.name}"? Esta acción no se puede deshacer.» | `template.status === 'draft'` | handleDelete · l.158 |
| «¿Estás seguro de archivar el template "{template.name}"? No podrá ser usado para nuevos registros.» |  | handleArchive · l.239 |

**Toasts** (13)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar templates» |  | AssessmentBuilderIndex · l.142 |
| error | «Los templates publicados deben ser archivados antes de eliminarse» | `!template.is_archived` | handleDelete · l.167 |
| success | «Template eliminado correctamente» |  | handleDelete · l.194 |
| error | «Error al eliminar template» |  | handleDelete · l.198 |
| success | «Template eliminado correctamente» |  | executeDelete · l.222 |
| error | «Error al eliminar template» |  | executeDelete · l.227 |
| success | «Template archivado correctamente» |  | handleArchive · l.254 |
| error | «Error al archivar template» |  | handleArchive · l.259 |
| success | «Template restaurado correctamente» |  | handleRestore · l.282 |
| error | «Error al restaurar template» |  | handleRestore · l.287 |
| error | «Por favor completa todos los campos» | `!duplicateModal \|\| !duplicateReady` | handleDuplicate · l.310 |
| success | «Template duplicado exitosamente: {data.stats.modules} módulos, {data.stats.indicators} indicadores, {data.stats.expectations} expectativas copiadas» |  | handleDuplicate · l.331 |
| error | «Error al duplicar template» |  | handleDuplicate · l.338 |

**Messages set on the page** (6)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar templates» | `throw (shown by whoever catches it)` | `!response.ok` | AssessmentBuilderIndex · l.135 |
| «Error al eliminar template» | `throw (shown by whoever catches it)` | `!response.ok` | handleDelete · l.191 |
| «Error al eliminar template» | `throw (shown by whoever catches it)` | `!response.ok` | executeDelete · l.219 |
| «Error al archivar template» | `throw (shown by whoever catches it)` | `!response.ok` | handleArchive · l.251 |
| «Error al restaurar template» | `throw (shown by whoever catches it)` | `!response.ok` | handleRestore · l.279 |
| «Error al duplicar template» | `throw (shown by whoever catches it)` | `!response.ok` | handleDuplicate · l.328 |

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.64 |
| `/admin/assessment-builder/[*]` | `router.push` |  | handleDuplicate · l.335 |
| `/login` | `router.push` |  | handleLogout · l.348 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!user \|\| hasPermission === false` | AssessmentBuilderIndex · l.121 |

**Pieces placed here, with the texts and settings handed to them** (3)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `hasPermission === false` |  | AssessmentBuilderIndex · l.363 |
| `MainLayout` |  |  |  | AssessmentBuilderIndex · l.399 |
| `ResponsiveFunctionalPageHeader` | title: Constructor de Registros · subtitle: {templates.length} template{templates.length !== 1 ? 's…} · searchPlaceholder: Buscar templates... |  |  | AssessmentBuilderIndex · l.408 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `STATUS_LABELS` | «Borrador», «Publicado», «Archivado» | l.13 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (4)

| Kind | What | Where |
|---|---|---|
| storage | `localStorage: rememberMe` | handleLogout · l.346 |
| storage | `sessionStorage: sessionOnly` | handleLogout · l.347 |
| mark | `testid=via-rules-card` | AssessmentBuilderIndex · l.447 |
| mark | `testid=template-status-badge` | AssessmentBuilderIndex · l.598 |

**Values shown from data** (8)

- `{label}` — AssessmentBuilderIndex · l.454, when `activeTab === 'active' && viaRules && each Object.entries(AREA_LABELS)`
- `{template.name}` — AssessmentBuilderIndex · l.576, when `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates`
- `{template.grade.name}` — AssessmentBuilderIndex · l.578, when `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates && template.grade`
- `{template.description}` — AssessmentBuilderIndex · l.588, when `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates && template.description`
- `{AREA_LABELS[template.area]}` — AssessmentBuilderIndex · l.592, when `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates`
- `{template.version}` — AssessmentBuilderIndex · l.595, when `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates`
- `{statusStyle.label}` — AssessmentBuilderIndex · l.598, when `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates`
- `{new Date(template.updated_at).toLoc…}` — AssessmentBuilderIndex · l.602, when `!(loading) && !(filteredTemplates.length === 0) && each filteredTemplates`

**Other texts on screen** (22)

- «Cargando...» — AssessmentBuilderIndex · l.355, when `loading && hasPermission === null`
- «No tienes permiso para acceder al Constructor de Registros.» — AssessmentBuilderIndex · l.375, when `hasPermission === false`
- «{VIA_TARGET_LABELS[target]} / Sin regla» — AssessmentBuilderIndex · l.455, when `activeTab === 'active' && viaRules && each Object.entries(AREA_LABELS)`
- «El responsable del equipo directivo se elige por escuela en Contexto Transversal. Para cambiar quién responde una vía, contacte al equipo técnico: solo es posible mientras la vía no tenga templates publicados.» — AssessmentBuilderIndex · l.461, when `activeTab === 'active' && viaRules`
- «Cargando templates...» — AssessmentBuilderIndex · l.506, when `loading`
- «Los templates archivados aparecerán aquí» — AssessmentBuilderIndex · l.517, when `!(loading) && filteredTemplates.length === 0 && activeTab === 'archived'`
- «¡Comienza creando tu primer template de registro! / Intenta con otros términos de búsqueda o filtros» — AssessmentBuilderIndex · l.526, when `!(loading) && filteredTemplates.length === 0 && !(activeTab === 'archived')`
- «¿Estás seguro de eliminar el template» — AssessmentBuilderIndex · l.686, when `deleteConfirmation`
- «&quot; {deleteConfirmation.template.name} &quot;» — AssessmentBuilderIndex · l.686, when `deleteConfirmation`
- «⚠️ Este template tiene datos asociados:» — AssessmentBuilderIndex · l.691, when `deleteConfirmation && deleteConfirmation.counts`
- «• {deleteConfirmation.counts.instances} registros» — AssessmentBuilderIndex · l.694, when `deleteConfirmation && deleteConfirmation.counts`
- «• {deleteConfirmation.counts.responses} respuestas» — AssessmentBuilderIndex · l.695, when `deleteConfirmation && deleteConfirmation.counts`
- «• {deleteConfirmation.counts.snapshots} versiones guardadas» — AssessmentBuilderIndex · l.696, when `deleteConfirmation && deleteConfirmation.counts`
- «• {deleteConfirmation.counts.modules} módulos» — AssessmentBuilderIndex · l.697, when `deleteConfirmation && deleteConfirmation.counts`
- «Esta acción es permanente y no se puede deshacer.» — AssessmentBuilderIndex · l.700, when `deleteConfirmation && deleteConfirmation.counts`
- «Se creará una copia del template» — AssessmentBuilderIndex · l.731, when `duplicateModal`
- «&quot; {duplicateModal.template.name} &quot;» — AssessmentBuilderIndex · l.731, when `duplicateModal`
- «con todos sus módulos, indicadores y expectativas.» — AssessmentBuilderIndex · l.731, when `duplicateModal`
- «Nombre del nuevo template *» (label) — AssessmentBuilderIndex · l.737, when `duplicateModal`
- «Esta vía se asigna a una persona del equipo directivo de cada escuela: la copia no lleva nivel.» — AssessmentBuilderIndex · l.753, when `duplicateModal && duplicateIsSchoolVia`
- «Nivel *» (label) — AssessmentBuilderIndex · l.757, when `duplicateModal && !(duplicateIsSchoolVia)`
- «Puede ser el mismo nivel que el original o diferente.» — AssessmentBuilderIndex · l.774, when `duplicateModal && !(duplicateIsSchoolVia)`

**Reads and writes the database directly:** `table:profiles` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/layout/FunctionalPageHeader.tsx`
- `lib/services/assessment-builder/viaRules.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/assessment-builder/grades` | GET | `pages/admin/assessment-builder/index.tsx:106` |
| `/api/admin/assessment-builder/templates` | GET | `pages/admin/assessment-builder/index.tsx:132` |
| `/api/admin/assessment-builder/templates/[templateId]` | DELETE | `pages/admin/assessment-builder/index.tsx:174`, `pages/admin/assessment-builder/index.tsx:209`, `pages/admin/assessment-builder/index.tsx:210` |
| `/api/admin/assessment-builder/templates/[templateId]/archive` | POST | `pages/admin/assessment-builder/index.tsx:245`, `pages/admin/assessment-builder/index.tsx:273` |
| `/api/admin/assessment-builder/templates/[templateId]/duplicate` | POST | `pages/admin/assessment-builder/index.tsx:316` |

## /admin/context-questions

File `pages/admin/context-questions/index.tsx` · 798 lines · frame: MainLayout

### Who reaches it

- Menu: Gestor de Cambio › «Preguntas de Contexto» → `/admin/context-questions` — admin only; the group: everyone signed in (`Sidebar.tsx` l.293)
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.112 `router.push → /login  (when !session)`
  - l.115 `if (!metadataHasRole(session.user.user_metadata, 'admin')) { router.push('/dashboard'); return; }`
  - l.116 `router.push → /dashboard  (when !metadataHasRole(session.user.user_metadata, 'admin'))`
  - l.160 `router.push → /login`
- Linked from: `components/gestor-nuevo/resumen/ResumenRespuestasNuevo.tsx:128`, `components/gestor-nuevo/resumen/ResumenRespuestasNuevo.tsx:129`, `components/layout/Sidebar.tsx:295`, `pages/admin/context-questions/overview.tsx:376`, `pages/admin/context-questions/overview.tsx:377`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/context-questions/admin-ui.spec.ts`; unit tests of the page: `__tests__/pages/admin/context-questions.clasico.test.tsx`, `__tests__/pages/admin/context-questions.look.test.tsx`, `__tests__/pages/admin/context-questions.nuevo.test.tsx`, `__tests__/pages/admin/context-questions.sameRequests.test.tsx`.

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

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Editar Pregunta / Nueva Pregunta» | h2 | `showForm` | ContextQuestionsPage · l.423 |
| «No hay preguntas todavía» | h3 | `!(fetchLoading) && questions.length === 0` | ContextQuestionsPage · l.603 |

**Buttons** (8)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Volver a configuración» | `{() => router.push('/admin/configuration')}` |  |  |  | ContextQuestionsPage · l.397 |
| «Agregar Pregunta» | `{openAddForm}` | `!showForm` |  |  | ContextQuestionsPage · l.406 |
| «[icon X]» | `{closeForm}` | `showForm` |  |  | ContextQuestionsPage · l.433 |
| «Cancelar» | `{closeForm}` | `showForm` | `{saving}` |  | ContextQuestionsPage · l.565 |
| «Guardando... / Actualizar / Crear Pregunta» | `{handleSave}` | `showForm` | `{saving}` |  | ContextQuestionsPage · l.572 |
| «Agregar Primera Pregunta» | `{openAddForm}` | `!(fetchLoading) && questions.length === 0 && !showForm` |  |  | ContextQuestionsPage · l.612 |
| «[icon Edit2]» · tooltip «Editar» | `{() => openEditForm(question)}` | `!(fetchLoading) && !(questions.length === 0) && each questions` |  |  | ContextQuestionsPage · l.748 |
| «[icon Loader2]» · tooltip «{question.is_active ? 'Desactivar' : 'Activar'}» | `{() => handleToggleActive(question)}` | `!(fetchLoading) && !(questions.length === 0) && each questions && !(isStructuralQuestion(question))` | `{togglingId === question.id}` |  | ContextQuestionsPage · l.765 |

**Fields** (7)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Texto de la pregunta *» | textarea | «Ej: ¿Cuántos estudiantes tiene el establecimiento?» |  | `showForm` |  | ContextQuestionsPage · l.447 |
| «Tipo de pregunta *» | select | disabled: `{editingIsStructural}` | «(lista) {QUESTION_TYPE_LABELS[type]}» | `showForm` |  | ContextQuestionsPage · l.461 |
| «Orden de visualización» | number | `min={0}` |  | `showForm` |  | ContextQuestionsPage · l.490 |
| «Opciones *» | text | «Opción 1, Opción 2, Opción 3» |  | `showForm && showOptionsField` |  | ContextQuestionsPage · l.507 |
| «Placeholder» | text | «Texto de ejemplo para el campo» |  | `showForm` |  | ContextQuestionsPage · l.525 |
| «Texto de ayuda» | text | «Instrucciones adicionales para el usuario» |  | `showForm` |  | ContextQuestionsPage · l.539 |
| «Respuesta obligatoria» | checkbox |  |  | `showForm` | `id=is_required (id used by code)` | ContextQuestionsPage · l.550 |

**Table columns** (6)

| Text | Shown when | Where |
|---|---|---|
| «Orden» | `!(fetchLoading) && !(questions.length === 0)` | ContextQuestionsPage · l.627 |
| «Pregunta» | `!(fetchLoading) && !(questions.length === 0)` | ContextQuestionsPage · l.633 |
| «Tipo» | `!(fetchLoading) && !(questions.length === 0)` | ContextQuestionsPage · l.639 |
| «Obligatoria» | `!(fetchLoading) && !(questions.length === 0)` | ContextQuestionsPage · l.645 |
| «Estado» | `!(fetchLoading) && !(questions.length === 0)` | ContextQuestionsPage · l.651 |
| «Acciones» | `!(fetchLoading) && !(questions.length === 0)` | ContextQuestionsPage · l.657 |

**Toasts** (8)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar preguntas» |  | ContextQuestionsPage · l.140 |
| error | «El texto de la pregunta es obligatorio» | `!formData.question_text.trim()` | handleSave · l.206 |
| error | «Ingresa al menos 2 opciones separadas por comas» | `needsOptions && optionsArray.length < 2` | handleSave · l.218 |
| success | «Pregunta actualizada correctamente / Pregunta creada correctamente» |  | handleSave · l.258 |
| error | «Error al guardar pregunta» |  | handleSave · l.265 |
| success | «Pregunta desactivada» | `question.is_active` | handleToggleActive · l.281 |
| success | «Pregunta activada» | `!(question.is_active)` | handleToggleActive · l.291 |
| error | «Error al cambiar estado» |  | handleToggleActive · l.296 |

**Messages set on the page** (4)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar preguntas» | `throw (shown by whoever catches it)` | `!res.ok` | ContextQuestionsPage · l.134 |
| «Error al guardar pregunta» | `throw (shown by whoever catches it)` | `!res.ok` | handleSave · l.255 |
| «Error al desactivar pregunta» | `throw (shown by whoever catches it)` | `question.is_active && !res.ok` | handleToggleActive · l.280 |
| «Error al activar pregunta» | `throw (shown by whoever catches it)` | `!(question.is_active) && !res.ok` | handleToggleActive · l.290 |

**Moves to another page from code** (5)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session` | check · l.112 |
| `/dashboard` | `router.push` | `!metadataHasRole(session.user.user_metadata, 'admin')` | check · l.116 |
| `/login` | `router.push` |  | handleLogout · l.160 |
| `/admin/configuration` | `router.push` | `isNuevo` | ContextQuestionsPage · l.363 |
| `/admin/configuration` | `router.push` |  | ContextQuestionsPage · l.398 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `if (!metadataHasRole(session.user.user_metadata, 'admin')) { router.push('/dashboard'); return; }` | check · l.115 |

**Pieces placed here, with the texts and settings handed to them** (6)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `loading && isNuevo` |  | ContextQuestionsPage · l.315 |
| `PreguntasCargandoNuevo` |  | `loading && isNuevo` |  | ContextQuestionsPage · l.324 |
| `MainLayout` |  | `isNuevo` |  | ContextQuestionsPage · l.342 |
| `PreguntasContextoNuevo` |  | `isNuevo` |  | ContextQuestionsPage · l.351 |
| `MainLayout` |  |  |  | ContextQuestionsPage · l.379 |
| `ResponsiveFunctionalPageHeader` | title: Preguntas de Contexto Transversal · subtitle: {questions.length} pregunta{questions.length !== 1 ? 's…} |  |  | ContextQuestionsPage · l.388 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `QUESTION_TYPE_LABELS` | «Texto», «Número», «Selección única», «Selección múltiple», «Sí / No», «Escala», «Texto largo» | l.51 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| storage | `localStorage: rememberMe` | handleLogout · l.158 |
| storage | `sessionStorage: sessionOnly` | handleLogout · l.159 |

**Values shown from data** (4)

- `{question.display_order}` — ContextQuestionsPage · l.675, when `!(fetchLoading) && !(questions.length === 0) && each questions`
- `{question.question_text}` — ContextQuestionsPage · l.684, when `!(fetchLoading) && !(questions.length === 0) && each questions`
- `{question.help_text}` — ContextQuestionsPage · l.695, when `!(fetchLoading) && !(questions.length === 0) && each questions && question.help_text`
- `{QUESTION_TYPE_LABELS[question.quest…} / {question.question_type}` — ContextQuestionsPage · l.708, when `!(fetchLoading) && !(questions.length === 0) && each questions`

**Other texts on screen** (18)

- «Pregunta Estructural» — ContextQuestionsPage · l.429, when `showForm && editingIsStructural`
- «Texto de la pregunta *» (label) — ContextQuestionsPage · l.444, when `showForm`
- «Tipo de pregunta *» (label) — ContextQuestionsPage · l.458, when `showForm`
- «El tipo no se puede cambiar en preguntas estructurales» — ContextQuestionsPage · l.480, when `showForm && editingIsStructural`
- «Orden de visualización» (label) — ContextQuestionsPage · l.487, when `showForm`
- «Opciones *» (label) — ContextQuestionsPage · l.504, when `showForm && showOptionsField`
- «Separa las opciones con comas» — ContextQuestionsPage · l.515, when `showForm && showOptionsField`
- «Placeholder» (label) — ContextQuestionsPage · l.522, when `showForm`
- «Texto de ayuda» (label) — ContextQuestionsPage · l.536, when `showForm`
- «Respuesta obligatoria» (label) — ContextQuestionsPage · l.557, when `showForm`
- «Agrega preguntas personalizadas para la sección de Contexto Transversal de las evaluaciones.» — ContextQuestionsPage · l.607, when `!(fetchLoading) && questions.length === 0`
- «Estructural» — ContextQuestionsPage · l.690, when `!(fetchLoading) && !(questions.length === 0) && each questions && isStructuralQuestion(question)`
- «Opciones: {question.options.join(', ')}» — ContextQuestionsPage · l.700, when `!(fetchLoading) && !(questions.length === 0) && each questions && question.options && question.options.length > 0`
- «Obligatoria» — ContextQuestionsPage · l.722, when `!(fetchLoading) && !(questions.length === 0) && each questions && question.is_required`
- «Opcional» — ContextQuestionsPage · l.726, when `!(fetchLoading) && !(questions.length === 0) && each questions && !(question.is_required)`
- «Activa» — ContextQuestionsPage · l.735, when `!(fetchLoading) && !(questions.length === 0) && each questions && question.is_active`
- «Inactiva» — ContextQuestionsPage · l.739, when `!(fetchLoading) && !(questions.length === 0) && each questions && !(question.is_active)`
- «Las preguntas estructurales no se pueden desactivar» (title) — ContextQuestionsPage · l.758, when `!(fetchLoading) && !(questions.length === 0) && each questions && isStructuralQuestion(question)`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/gestor-nuevo/preguntas/PreguntasContextoNuevo.tsx`
- `components/layout/FunctionalPageHeader.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `types/roles.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/context-questions` | GET, POST | `pages/admin/context-questions/index.tsx:131`, `pages/admin/context-questions/index.tsx:246` |
| `/api/admin/context-questions/[id]` | DELETE, PUT | `pages/admin/context-questions/index.tsx:239`, `pages/admin/context-questions/index.tsx:276`, `pages/admin/context-questions/index.tsx:284` |

## /admin/context-questions/overview

File `pages/admin/context-questions/overview.tsx` · 525 lines · frame: MainLayout

### Who reaches it

- Menu: Gestor de Cambio › «Resumen Respuestas» → `/admin/context-questions/overview` — admin only; the group: everyone signed in (`Sidebar.tsx` l.301)
- Middleware: the /admin rule. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.163 `router.push → /login  (when !session?.user)`
  - l.181 `adminFromMetadata = metadataHasRole( session.user.user_metadata, 'admin' )`
  - l.196 `router.push → /dashboard  (when !adminFromMetadata && !hasAdminRoleInDB)`
  - l.203 `router.push → /login`
  - l.213 `router.push → /login`
- Linked from: `components/layout/Sidebar.tsx:303`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/context-questions/admin-ui.spec.ts`; unit tests of the page: `__tests__/pages/admin/context-overview.clasico.test.tsx`, `__tests__/pages/admin/context-overview.look.test.tsx`, `__tests__/pages/admin/context-overview.nuevo.test.tsx`, `__tests__/pages/admin/context-overview.sameRequests.test.tsx`.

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

**Links** (2)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Administrar Preguntas» | `/admin/context-questions` |  |  | ContextQuestionsOverview · l.376 |
| «{school.name}» | `/school/transversal-context?school_id=[*]` | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ContextQuestionsOverview · l.450 |

**Table columns** (6)

| Text | Shown when | Where |
|---|---|---|
| «Escuela» | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` | ContextQuestionsOverview · l.401 |
| «Total Estudiantes» | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` | ContextQuestionsOverview · l.404 |
| «Niveles» | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` | ContextQuestionsOverview · l.407 |
| «Ano Impl.» | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` | ContextQuestionsOverview · l.410 |
| «Sist. Periodos» | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` | ContextQuestionsOverview · l.413 |
| «{q.question_text.slice(0, 30)} ... / {q.question_text}» | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.questions` | ContextQuestionsOverview · l.418 |

**Toasts** (2)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error de autenticacion» | `!session?.access_token` | fetchOverview · l.228 |
| error | «Error al cargar la vista general» |  | fetchOverview · l.252 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «Failed to fetch overview» | `throw (shown by whoever catches it)` | `!res.ok` | fetchOverview · l.240 |

**Moves to another page from code** (4)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | initializeAuth · l.163 |
| `/dashboard` | `router.push` | `!adminFromMetadata && !hasAdminRoleInDB` | initializeAuth · l.196 |
| `/login` | `router.push` |  | initializeAuth · l.203 |
| `/login` | `router.push` |  | handleLogout · l.213 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `adminFromMetadata = metadataHasRole( session.user.user_metadata, 'admin' )` | initializeAuth · l.181 |

**Draws nothing when** (2)

| Condition | Where |
|---|---|
| `!loading && !isAdmin` | ContextQuestionsOverview · l.284 |
| `!isAdmin` | ContextQuestionsOverview · l.319 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `isNuevo` |  | ContextQuestionsOverview · l.288 |
| `ResumenRespuestasNuevo` |  | `isNuevo` |  | ContextQuestionsOverview · l.297 |
| `MainLayout` |  |  |  | ContextQuestionsOverview · l.324 |
| `ResponsiveFunctionalPageHeader` | title: Contexto Transversal — Vista Global · subtitle: Respuestas de todas las escuelas |  |  | ContextQuestionsOverview · l.335 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Bearer {session.access_token}» | ContextQuestionsOverview · l.234 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| storage | `localStorage: rememberMe` | handleLogout · l.211 |
| storage | `sessionStorage: sessionOnly` | handleLogout · l.212 |

**Values shown from data** (10)

- `{GRADE_LEVEL_LABELS[gl]} / {gl}` — renderGradeLevels · l.63, when `levels.length <= 3 && each levels`
- `{String(value)}` — renderCustomCell · l.98, when `questionType === 'scale'`
- `{String(value)}` — renderCustomCell · l.100, when `questionType === 'select'`
- `{str.slice(0, 50)} ... / {str}` — renderCustomCell · l.110
- `{totalSchools}` — ContextQuestionsOverview · l.346
- `/ {totalSchools}` — ContextQuestionsOverview · l.356
- `/ {totalSchools}` — ContextQuestionsOverview · l.367
- `{renderGradeLevels( structural?.grad…}` — ContextQuestionsOverview · l.469, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools`
- `{structural.period_system}` — ContextQuestionsOverview · l.489, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && structural?.period_system`
- `{renderCustomCell( responseRow?.resp…}` — ContextQuestionsOverview · l.501, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && each data.questions`

**Other texts on screen** (13)

- «&mdash;» — renderGradeLevels · l.57, when `!levels \|\| levels.length === 0`
- «{levels.length} niveles» — renderGradeLevels · l.74
- «&mdash;» — renderCustomCell · l.83, when `value === undefined \|\| value === null \|\| value === ''`
- «&mdash;» — renderCustomCell · l.103, when `questionType === 'multiselect' && !(arr.join(', '))`
- «Total Escuelas» — ContextQuestionsOverview · l.345
- «Con Contexto Estructural» — ContextQuestionsOverview · l.352
- «Con Respuestas Personalizadas» — ContextQuestionsOverview · l.363
- «Cargando datos...» — ContextQuestionsOverview · l.390, when `dataLoading`
- «No hay escuelas registradas.» — ContextQuestionsOverview · l.394, when `!(dataLoading) && (!data \|\| data.schools.length === 0)`
- «&mdash;» — ContextQuestionsOverview · l.464, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && !(structural?.total_students != null)`
- «Ano {structural.implementation_y…}» — ContextQuestionsOverview · l.479, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools`
- «&mdash;» — ContextQuestionsOverview · l.482, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && !(structural?.implementation_year_2026 != null)`
- «&mdash;» — ContextQuestionsOverview · l.493, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && !(structural?.period_system)`

**Reads and writes the database directly:** `table:profiles` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/gestor-nuevo/resumen/ResumenRespuestasNuevo.tsx`
- `components/gestor-nuevo/resumen/resumenNuevo.ts`
- `components/layout/FunctionalPageHeader.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `types/assessment-builder.ts`
- `types/roles.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/admin/context-questions/overview` | GET | `pages/admin/context-questions/overview.tsx:232` |

## /demo/assessments/[templateId]

File `pages/demo/assessments/[templateId]/index.tsx` · 480 lines · frame: MainLayout

**Looks like a leftover but is in use**

### Who reaches it

- Menu: no entry.
- Middleware: not covered. Signed-out visitor: not stopped by the middleware. Forced password change holds this page: no.
- In the page:
  - l.64 `router.push → /login  (when !session?.user)`
  - l.239 `router.push → /login`
- Linked from: `components/gestor-nuevo/demo/DemosNuevo.tsx:63`, `pages/admin/assessment-builder/[templateId]/index.tsx:1751`, `pages/demo/assessments/[templateId]/results.tsx:183`, `pages/demo/assessments/[templateId]/results.tsx:194`, `pages/demo/assessments/[templateId]/results.tsx:242`, `pages/demo/assessments/[templateId]/results.tsx:250`, `pages/demo/assessments/[templateId]/results.tsx:254`, `pages/demo/assessments/index.tsx:214`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/pages/demo/demo-registro.clasico.test.tsx`, `__tests__/pages/demo/demo-registro.nuevo.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | pass |
| lider_generacion | — | pass |
| lider_comunidad | — | pass |
| supervisor_de_red | — | pass |
| community_manager | — | pass |
| docente | — | pass |
| encargado_licitacion | — | pass |

### What the page file itself draws

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{ENTITY_LABELS.objective} : {objective.name}» | h3 | `objectives.length > 0 && each objectives` | DemoAssessmentForm · l.429 |

**Buttons** (4)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «GT» | `{() => setGenerationType('GT')}` |  |  |  | DemoAssessmentForm · l.354 |
| «GI» | `{() => setGenerationType('GI')}` |  |  |  | DemoAssessmentForm · l.365 |
| «Reiniciar» | `{handleReset}` |  |  |  | DemoAssessmentForm · l.380 |
| «Ver Resultados» | `{handleViewResults}` |  | `{progress.percentage < 100}` |  | DemoAssessmentForm · l.387 |

**Links** (2)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Volver a Demos» | `/demo/assessments` |  |  | DemoAssessmentForm · l.328 |
| «Volver a Demos» |  |  |  | DemoAssessmentForm · l.329 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Año:» | select |  | «(lista) Año {y}» |  | `id=demo-year (id used by code)` | DemoAssessmentForm · l.341 |

**Toasts** (3)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar la evaluación demo» |  | DemoAssessmentForm · l.125 |
| success | «Respuestas reiniciadas» |  | handleReset · l.217 |
| error | «Error al guardar datos para resultados» |  | handleViewResults · l.233 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar la evaluación demo» | `throw (shown by whoever catches it)` | `!response.ok` | DemoAssessmentForm · l.108 |

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.64 |
| `/demo/assessments/[*]/results` | `router.push` |  | handleViewResults · l.231 |
| `/login` | `router.push` |  | handleLogout · l.239 |

**Draws nothing when** (2)

| Condition | Where |
|---|---|
| `!templateId \|\| typeof templateId !== 'string'` | DemoAssessmentForm · l.85 |
| `!user \|\| !templateId` | DemoAssessmentForm · l.99 |

**Pieces placed here, with the texts and settings handed to them** (8)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `(loading \|\| !user) && isNuevo` |  | DemoAssessmentForm · l.246 |
| `RegistroCargandoNuevo` |  | `(loading \|\| !user) && isNuevo` |  | DemoAssessmentForm · l.255 |
| `MainLayout` |  | `isNuevo` |  | DemoAssessmentForm · l.268 |
| `RegistroNuevo` |  | `isNuevo` |  | DemoAssessmentForm · l.277 |
| `MainLayout` |  |  |  | DemoAssessmentForm · l.300 |
| `ResponsiveFunctionalPageHeader` | title: Evaluación Demo · subtitle: Evaluación |  |  | DemoAssessmentForm · l.309 |
| `ModuleCard` |  | `objectives.length > 0 && each objectives && each objective.modules` |  | DemoAssessmentForm · l.440 |
| `ModuleCard` |  | `!(objectives.length > 0) && each modules` |  | DemoAssessmentForm · l.462 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| storage | `sessionStorage: demo_responses_{templateId}` | DemoAssessmentForm · l.87 |
| storage | `sessionStorage: demo_template_{templateId}` | handleViewResults · l.227 |
| address value | `[templateId] (part of the address)` | l.1 |

**Values shown from data** (1)

- `{objective.description}` — DemoAssessmentForm · l.435, when `objectives.length > 0 && each objectives && objective.description`

**Other texts on screen** (7)

- «Cargando...» — DemoAssessmentForm · l.261, when `loading \|\| !user`
- «MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica.» — DemoAssessmentForm · l.320
- «Año:» (label) — DemoAssessmentForm · l.338
- «Progreso» — DemoAssessmentForm · l.401
- «{progress.answered} de {progress.total} indicadores ( {progress.percentage} %)» — DemoAssessmentForm · l.402
- «Todos los indicadores respondidos» — DemoAssessmentForm · l.417, when `progress.percentage === 100`
- «Sin {ENTITY_LABELS.modules.toLowerCase()} en este {ENTITY_LABELS.objective.toLowerCase…}» — DemoAssessmentForm · l.451, when `objectives.length > 0 && each objectives && objective.modules.length === 0`

**Reads and writes the database directly:** `table:profiles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/assessment-form/nuevo/IndicadorNuevo.tsx`
- `components/assessment-form/nuevo/PracticaNuevo.tsx`
- `components/assessment-form/nuevo/RegistroEstadosNuevo.tsx`
- `components/assessment-form/nuevo/RegistroIndiceNuevo.tsx`
- `components/assessment-form/nuevo/RegistroNuevo.tsx`
- `components/assessment-form/nuevo/RegistroTiraNuevo.tsx`
- `components/assessment-form/nuevo/entradas/CoberturaNuevo.tsx`
- `components/assessment-form/nuevo/entradas/DetalleNuevo.tsx`
- `components/assessment-form/nuevo/entradas/FrecuenciaNuevo.tsx`
- `components/assessment-form/nuevo/entradas/ProfundidadNuevo.tsx`
- `components/assessment-form/nuevo/entradas/TraspasoNuevo.tsx`
- `components/assessment-form/nuevo/registroNuevoModelo.ts`
- `components/assessment/IndicatorInput.tsx`
- `components/assessment/ModuleCard.tsx`
- `components/assessment/inputs/CoberturaInput.tsx`
- `components/assessment/inputs/DetalleInput.tsx`
- `components/assessment/inputs/FrecuenciaInput.tsx`
- `components/assessment/inputs/ProfundidadInput.tsx`
- `components/assessment/inputs/TraspasoInput.tsx`
- `components/gestor-nuevo/NivelMarca.tsx`
- `components/layout/FunctionalPageHeader.tsx`
- `components/tutorials/HelpButton.tsx`
- `components/tutorials/HelpDrawer.tsx`
- `components/tutorials/VimeoEmbed.tsx`
- `components/ui/dialog.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/ConfirmDialog.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `lib/tutorials/content.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/demo/assessments/[templateId]` | GET | `pages/demo/assessments/[templateId]/index.tsx:104` |

## /demo/assessments/[templateId]/results

File `pages/demo/assessments/[templateId]/results.tsx` · 453 lines · frame: MainLayout

**Looks like a leftover but is in use**

### Who reaches it

- Menu: no entry.
- Middleware: not covered. Signed-out visitor: not stopped by the middleware. Forced password change holds this page: no.
- In the page:
  - l.154 `router.push → /login  (when !session?.user)`
  - l.226 `router.push → /login`
- Linked from: `pages/demo/assessments/[templateId]/index.tsx:231`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/pages/demo/demo-results.clasico.test.tsx`, `__tests__/pages/demo/demo-results.look.test.tsx`, `__tests__/pages/demo/demo-results.nuevo.test.tsx`, `__tests__/pages/demo/demo-results.sameRequests.test.tsx`, `__tests__/pages/demo/results-adapter.test.ts`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | pass |
| lider_generacion | — | pass |
| lider_comunidad | — | pass |
| supervisor_de_red | — | pass |
| community_manager | — | pass |
| docente | — | pass |
| encargado_licitacion | — | pass |

### What the page file itself draws

**Buttons** (3)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Volver al instrumento» | `{handleBackToForm}` |  |  |  | DemoAssessmentResults · l.376 |
| «Cambiar Año/Generación» | `{handleChangeYear}` |  |  |  | DemoAssessmentResults · l.386 |
| «Reiniciar Demo» | `{handleReset}` |  |  |  | DemoAssessmentResults · l.394 |

**Moves to another page from code** (7)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.154 |
| `/demo/assessments/[*]` | `router.replace` | `!templateRaw \|\| !responsesRaw` | DemoAssessmentResults · l.183 |
| `/demo/assessments/[*]` | `router.replace` |  | DemoAssessmentResults · l.194 |
| `/login` | `router.push` |  | handleLogout · l.226 |
| `/demo/assessments/[*]` | `router.push` |  | handleBackToForm · l.242 |
| `/demo/assessments/[*]` | `router.push` |  | handleReset · l.250 |
| `/demo/assessments/[*]?openYearSelector=1` | `router.push` |  | handleChangeYear · l.254 |

**Draws nothing when** (2)

| Condition | Where |
|---|---|
| `!templateId \|\| typeof templateId !== 'string'` | DemoAssessmentResults · l.175 |
| `!storedData \|\| !responses` | DemoAssessmentResults · l.200 |

**Pieces placed here, with the texts and settings handed to them** (11)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `isNuevo && (loading \|\| !user \|\| !scoringResults \|\| !storedData)` |  | DemoAssessmentResults · l.263 |
| `ResultadosEstadoNuevo` |  | `isNuevo && (loading \|\| !user \|\| !scoringResults \|\| !storedData)` |  | DemoAssessmentResults · l.272 |
| `MainLayout` |  | `isNuevo` |  | DemoAssessmentResults · l.313 |
| `ResultadosNuevo` | subtitulo: {areaLabel} - {template.name} | `isNuevo` |  | DemoAssessmentResults · l.322 |
| `MainLayout` |  |  |  | DemoAssessmentResults · l.348 |
| `ResponsiveFunctionalPageHeader` | title: Resultados · subtitle: {areaLabel} - {template.name} |  |  | DemoAssessmentResults · l.357 |
| `SummaryCards` |  |  |  | DemoAssessmentResults · l.403 |
| `StrengthsWeaknesses` |  |  |  | DemoAssessmentResults · l.415 |
| `GapAnalysisSection` |  | `scoringResults.gapAnalysis` |  | DemoAssessmentResults · l.421 |
| `ResultsCharts` |  |  |  | DemoAssessmentResults · l.428 |
| `DetailedResults` |  |  |  | DemoAssessmentResults · l.430 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `genLabel` | «GT / GI» | DemoAssessmentResults · l.296 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| storage | `sessionStorage: demo_template_{templateId}` | DemoAssessmentResults · l.178 |
| storage | `sessionStorage: demo_responses_{templateId}` | DemoAssessmentResults · l.179 |
| address value | `[templateId] (part of the address)` | l.1 |

**Other texts on screen** (4)

- «Cargando...» — DemoAssessmentResults · l.281, when `loading \|\| !user`
- «No se encontraron resultados» — DemoAssessmentResults · l.289, when `!scoringResults \|\| !storedData`
- «MODO DEMO — Estos resultados son simulados basados en sus respuestas de práctica.» — DemoAssessmentResults · l.368
- «Resultados simulados — {new Date().toLocaleDateString('es-C…} — Año {storedData.year} — {genLabel}» — DemoAssessmentResults · l.439

**Reads and writes the database directly:** `table:profiles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/assessment/results/DetailedResults.tsx`
- `components/assessment/results/GapAnalysisSection.tsx`
- `components/assessment/results/ModuleResultCard.tsx`
- `components/assessment/results/ResultsCharts.tsx`
- `components/assessment/results/StrengthsWeaknesses.tsx`
- `components/assessment/results/SummaryCards.tsx`
- `components/assessment/results/nuevo/ResultadosNuevo.tsx`
- `components/assessment/results/types.ts`
- `components/gestor-nuevo/BarrasNuevo.tsx`
- `components/gestor-nuevo/NivelMarca.tsx`
- `components/gestor-nuevo/RadarNuevo.tsx`
- `components/gestor-nuevo/TarjetaPlegable.tsx`
- `components/layout/FunctionalPageHeader.tsx`
- `components/tutorials/HelpButton.tsx`
- `components/tutorials/HelpDrawer.tsx`
- `components/tutorials/VimeoEmbed.tsx`
- `components/ui/dialog.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `lib/tutorials/content.ts`
- `types/assessment-builder.ts`

## /demo/assessments

File `pages/demo/assessments/index.tsx` · 226 lines · frame: MainLayout

**Looks like a leftover but is in use**

### Who reaches it

- Menu: no entry.
- Middleware: not covered. Signed-out visitor: not stopped by the middleware. Forced password change holds this page: no.
- In the page:
  - l.50 `router.push → /login  (when !session?.user)`
  - l.99 `router.push → /login`
- Linked from: `components/assessment-form/nuevo/RegistroNuevo.tsx:82`, `components/assessment-form/nuevo/RegistroNuevo.tsx:83`, `pages/demo/assessments/[templateId]/index.tsx:328`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/pages/demo/demo-list.clasico.test.tsx`, `__tests__/pages/demo/demo-list.look.test.tsx`, `__tests__/pages/demo/demo-list.nuevo.test.tsx`, `__tests__/pages/demo/demo-list.sameRequests.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | pass |
| lider_generacion | — | pass |
| lider_comunidad | — | pass |
| supervisor_de_red | — | pass |
| community_manager | — | pass |
| docente | — | pass |
| encargado_licitacion | — | pass |

### What the page file itself draws

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «No tienes demos asignados» | h3 | `!(loading) && demos.length === 0` | DemoAssessmentsListPage · l.164 |
| «{demo.name}» | h3 |  | DemoCard · l.194 |

**Links** (2)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Iniciar Demo» | `/demo/assessments/[*]` |  |  | DemoCard · l.214 |
| «Iniciar Demo» |  |  |  | DemoCard · l.215 |

**Toasts** (1)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar demos» |  | DemoAssessmentsListPage · l.85 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar demos» | `throw (shown by whoever catches it)` | `!response.ok` | DemoAssessmentsListPage · l.78 |

**Moves to another page from code** (2)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.50 |
| `/login` | `router.push` |  | handleLogout · l.99 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!user` | DemoAssessmentsListPage · l.71 |

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `isNuevo` |  | DemoAssessmentsListPage · l.108 |
| `DemosCargandoNuevo` |  | `isNuevo && !user` |  | DemoAssessmentsListPage · l.117 |
| `DemosNuevo` |  | `isNuevo && !(!user)` |  | DemoAssessmentsListPage · l.117 |
| `MainLayout` |  |  |  | DemoAssessmentsListPage · l.131 |
| `ResponsiveFunctionalPageHeader` | title: Demos Disponibles · subtitle: Instrumentos de evaluación en modo de práctica |  |  | DemoAssessmentsListPage · l.140 |

**Values shown from data** (2)

- `{demo.areaLabel}` — DemoCard · l.202
- `{demo.description}` — DemoCard · l.207, when `demo.description`

**Other texts on screen** (5)

- «Cargando...» — DemoAssessmentsListPage · l.125, when `!user`
- «MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica para conocer los instrumentos.» — DemoAssessmentsListPage · l.151
- «Cargando demos...» — DemoAssessmentsListPage · l.159, when `loading`
- «Contacta a un administrador para solicitar acceso a demos de instrumentos.» — DemoAssessmentsListPage · l.168, when `!(loading) && demos.length === 0`
- «v {demo.version}» — DemoCard · l.197

**Reads and writes the database directly:** `table:profiles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/gestor-nuevo/demo/DemosNuevo.tsx`
- `components/layout/FunctionalPageHeader.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/demo/assessments` | GET | `pages/demo/assessments/index.tsx:75` |

## /directivo/assessments/dashboard

File `pages/directivo/assessments/dashboard.tsx` · 92 lines · frame: MainLayout

### Who reaches it

- Menu: Reportes › «Panel de Resultados» → `/directivo/assessments/dashboard` — roles: admin, equipo_directivo; the group: everyone signed in (`Sidebar.tsx` l.658)
- Middleware: no role rule. Signed-out visitor: not stopped by the middleware. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/layout/Sidebar.tsx:660`, `hooks/useDirectivoResults.ts:184`, `hooks/useDirectivoResults.ts:188`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/proc-pilot-journey.spec.ts`; unit tests of the page: `__tests__/pages/directivo-dashboard-school-choice.test.tsx`, `__tests__/pages/directivo-dashboard-unavailable.test.tsx`, `__tests__/pages/directivo-dashboard.clasico.test.tsx`, `__tests__/pages/directivo-dashboard.look.test.tsx`, `__tests__/pages/directivo-dashboard.nuevo.test.tsx`.
- QA scenarios that name this address: admin 1.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | no | pass |
| equipo_directivo | yes | pass |
| lider_generacion | no | pass |
| lider_comunidad | no | pass |
| supervisor_de_red | no | pass |
| community_manager | no | pass |
| docente | no | pass |
| encargado_licitacion | no | pass |

### Approved changes (decided by Brent with the mock-ups; not losses)

- Without permission (as a docente) the page shows the message in place; today it is a toast and a redirect. (gestor.md Screen B table row 'B1 §0 no permission'; approved by Brent 13 Nov 2026 10:00)
- «Actualizar» moves to the header and dims the page while keeping it in place (today the page blanks); toast «Datos actualizados». «(Nivel esperado: …)» in the year line is hidden when there are no results. (gestor.md Screen B table rows 'B1 §1 loading' and 'B1 §4 year line'; approved by Brent 13 Nov 2026 10:00)
- Admin and consultor get a school picker in the header (today the page cannot work for them). New text: select label «Colegio». (gestor.md Screen B 'Changed on purpose' bullet 1 and 'New texts' bullet 4; LEDGER Choices, Phase 1 Gestor; approved by Brent 13 Nov 2026 10:00)
- «Promedio por Vía de Transformación» becomes horizontal bars on a 0–100 axis with the value at the end and hover text «58% · Puntuación (12 registros)»; «Resumen por Curso» becomes one bar per course with its percentage and sign, hover giving grade and generation. (gestor.md Screen B table rows 'b. bar chart' and 'a. «Resumen por Curso»'; approved by Brent 13 Nov 2026 10:00)
- The radar «Perfil de Transformación» prints its values at each point (today no tooltip at all); still only with three areas or more. (gestor.md Screen B table row 'b. radar'; approved by Brent 13 Nov 2026 10:00)
- The expected level is drawn as a dashed line on both bar charts (today it is only words in the year line). New chart keys: «Puntuación, de 0 a 100», «Promedio del curso, de 0 a 100», «Nivel esperado: …». (gestor.md Screen B 'Changed on purpose' bullet 2 and 'New texts' bullet 3; approved by Brent 13 Nov 2026 10:00)
- One colour for the bars: the seven area colours are gone and the area is named in words on every bar, card and column. (gestor.md Screen B 'Changed on purpose' bullet 3; LEDGER Brent's decisions, decision (2) approved by Brent 13 Nov 2026 10:00)
- The two-slice donut «Cumplimiento de Expectativas» becomes one split bar («Cumplen», «En desarrollo») with the two counts under it. (gestor.md Screen B 'Changed on purpose' bullet 4 and table row 'Por Curso a. donut'; approved by Brent 13 Nov 2026 10:00)
- The per-course cards «Detalle por Curso» become a table (course and grade, GT/GI badge, one column per area, average, level, expectation) that stacks on a phone. New table heads: «Curso», «Generación», «Promedio», «Nivel», «Expectativa». (gestor.md Screen B 'Changed on purpose' bullet 4, table row 'b. «Detalle por Curso»' and 'New texts' bullet 4; approved by Brent 13 Nov 2026 10:00)
- Whether the average meets the expectation is said in words with a sign (today only the colour of the level text). New texts: «Cumple el nivel esperado» / «Bajo el nivel esperado»; «Cumple» in the table column «Expectativa». (gestor.md Screen B 'Changed on purpose' bullet 5 and 'New texts' bullet 1; approved by Brent 13 Nov 2026 10:00)
- Courses without registros are no longer counted in «Cumplen Expectativa» or in the split bar (today they count as 0%). This changes a number; the notes say the build must confirm it. (gestor.md Screen B 'Changed on purpose' bullet 6; LEDGER Brent's decisions, decision (3) approved by Brent 13 Nov 2026 10:00 (he was told it changes a number))
- New text: «De N cursos con resultado. Nivel esperado: …» (gestor.md Screen B 'New texts' bullet 2; approved by Brent 13 Nov 2026 10:00)

### Notes

- The dark strip «Maqueta · ver como» at the foot of the Gestor mock-ups (/maqueta/registro, /maqueta/resultados) switches sample states and is not part of the design. (gestor.md 'Where it sits in the mock-up', opening paragraph)

### What the page file itself draws

**Pieces placed here, with the texts and settings handed to them** (9)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  |  |  | frame · l.30 |
| `ResultadosSinPermisoNuevo` |  | `isNuevo && deniedInPlace` |  | DirectivoDashboard · l.42 |
| `ResultadosCargandoNuevo` |  | `isNuevo && ((loading \|\| !user) && !(refreshing && user))` |  | DirectivoDashboard · l.43 |
| `DirectivoResultsChooserNuevo` |  | `isNuevo && choosesSchool && !selectedSchoolId` |  | DirectivoDashboard · l.44 |
| `DirectivoResultsNuevo` |  | `isNuevo` |  | DirectivoDashboard · l.45 |
| `MainLayout` |  | `choosesSchool && !selectedSchoolId` |  | DirectivoDashboard · l.60 |
| `DirectivoResultsChooserClasico` |  | `choosesSchool && !selectedSchoolId` |  | DirectivoDashboard · l.69 |
| `MainLayout` |  |  |  | DirectivoDashboard · l.77 |
| `DirectivoResultsClasico` |  |  |  | DirectivoDashboard · l.86 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `BREADCRUMBS_NUEVO` | «Gestor de Cambio», «Panel de Resultados» | l.15 |

**Values shown from data** (1)

- `{children}` — frame · l.30

**Other texts on screen** (1)

- «Cargando...» — DirectivoDashboard · l.52, when `loading \|\| !user`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/directivo-results/DirectivoResultsClasico.tsx`
- `components/directivo-results/nuevo/CursosTablaNuevo.tsx`
- `components/directivo-results/nuevo/DirectivoResultsChooserNuevo.tsx`
- `components/directivo-results/nuevo/DirectivoResultsNuevo.tsx`
- `components/directivo-results/nuevo/ResultadosEstadosNuevo.tsx`
- `components/gestor-nuevo/BarraDividida.tsx`
- `components/gestor-nuevo/BarrasNuevo.tsx`
- `components/gestor-nuevo/CifraNuevo.tsx`
- `components/gestor-nuevo/NivelMarca.tsx`
- `components/gestor-nuevo/RadarNuevo.tsx`
- `components/layout/FunctionalPageHeader.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `hooks/useDirectivoResults.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/directivo/assessments/course-results` | GET | `hooks/useDirectivoResults.ts:138` |
| `/api/directivo/assessments/school-results` | GET | `hooks/useDirectivoResults.ts:118` |
| `/api/school/transversal-context/schools` | GET | `hooks/useDirectivoResults.ts:72` |

## /docente/assessments/[instanceId]

File `pages/docente/assessments/[instanceId]/index.tsx` · 122 lines · frame: MainLayout

### Who reaches it

- Menu: no entry.
- Middleware: no role rule. Signed-out visitor: not stopped by the middleware. Forced password change holds this page: yes.
- In the page: no access check found by the script.
- Linked from: `components/gestor-nuevo/docente/MisRegistrosNuevo.tsx:124`, `components/gestor-nuevo/docente/MisRegistrosNuevo.tsx:129`, `pages/docente/assessments/index.tsx:422`, `pages/docente/assessments/index.tsx:429`
- Tests: browser tests that CI runs: `tests/e2e/assessment-draft.spec.ts`; browser tests CI skips: `tests/e2e/assessment-frequency-validation.spec.ts`, `tests/e2e/proc-pilot-journey.spec.ts`; unit tests of the page: `__tests__/pages/docente/assessment-archived-readonly.test.tsx`, `__tests__/pages/docente/assessment-completion.test.tsx`, `__tests__/pages/docente/assessment-form-autosave.test.tsx`, `__tests__/pages/docente/assessment-form.clasico.test.tsx`, `__tests__/pages/docente/assessment-form.nuevo.test.tsx`, `__tests__/pages/docente/assessment-frequency.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | pass |
| lider_generacion | — | pass |
| lider_comunidad | — | pass |
| supervisor_de_red | — | pass |
| community_manager | — | pass |
| docente | — | pass |
| encargado_licitacion | — | pass |

### Approved changes (decided by Brent with the mock-ups; not losses)

- The loading and load-error states («cargando», «no cargó») now sit inside the frame; texts and retry-assessment-load kept. (gestor.md 'Where it sits', Screen A table row 'A1 §1 load error, §2 loading'; approved by Brent 13 Nov 2026 10:00)
- A sticky strip under the top bar carries progress («Progreso», «N de M indicadores (X%)», bar), the save status with «Último guardado: HH:MM:SS», «Volver a registros», «Guardar» and «Enviar», so they stay in view down a long registro (today they scroll away). The save error, refusal list and 'draft in this browser' line become a red notice at the top of the body; «Registro completado» becomes a green notice there. All testids kept. (gestor.md Screen A 'Changed on purpose' bullet 1 and table rows A1 §5, §9, §11; approved by Brent 13 Nov 2026 10:00)
- New left index (desktop only) lists every práctica with how many indicators are answered and jumps to it. New texts: «X de Y respondidos», «No impl.», «Sin prácticas», aria-label «Índice del registro». (gestor.md Screen A 'Changed on purpose' bullet 2 and 'New texts' bullet 4; approved by Brent 13 Nov 2026 10:00)
- A new line under the strip says why «Enviar» is grey. New texts: «Para enviar faltan N indicadores por responder.» / «Para enviar falta 1 indicador por responder.» (gestor.md Screen A 'Changed on purpose' bullet 3 and 'New texts' bullet 1; approved by Brent 13 Nov 2026 10:00)
- Read-only and archived registros say so in a notice (today only faded fields), and an archived registro no longer shows «Sin autorización para enviar». New texts: «Solo lectura: puedes ver las respuestas, pero no modificarlas.», «Este registro está archivado: puedes ver las respuestas, pero no modificarlas.» (gestor.md Screen A 'Changed on purpose' bullet 4 and 'New texts' bullets 2-3; approved by Brent 13 Nov 2026 10:00)
- One level mark for the whole product (four small bars filled up to the level, plus the level's name) replaces today's three colour codes; on this form it replaces the coloured left border of the Profundidad choices. The results dashboard uses the same mark. (gestor.md Screen A 'Changed on purpose' bullet 5 and table row A2.5; LEDGER Brent's decisions, decision (1) approved by Brent 13 Nov 2026 10:00)
- Each práctica header also says «X de Y respondidos», counted like the progress. (gestor.md Screen A 'Changed on purpose' bullet 6; approved by Brent 13 Nov 2026 10:00)
- «Estado» in the context card is a badge. (gestor.md Screen A table row 'A1 §7 context card'; approved by Brent 13 Nov 2026 10:00)
- The browser confirm() when leaving with unsaved changes has no place in the mock-up; in the build it becomes a pop-up of the shared kind with today's text. (gestor.md Screen A table row 'A3 leaving with unsaved changes'; approved by Brent 13 Nov 2026 10:00)
- The hand-built submit dialog becomes the shared pop-up, with the same title, body, buttons and testids. (gestor.md Screen A table row 'A4 §1 submit dialog'; approved by Brent 13 Nov 2026 10:00)

### What the page file itself draws

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «No pudimos cargar el registro» | h1 | `loadError` | AssessmentResponseForm · l.54 |

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Reintentar carga» | `{() => void fetchAssessment()}` | `loadError` |  | `testid=retry-assessment-load` | AssessmentResponseForm · l.57 |

**Pieces placed here, with the texts and settings handed to them** (8)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `loadError && isNuevo` |  | AssessmentResponseForm · l.39 |
| `RegistroErrorNuevo` |  | `loadError && isNuevo` |  | AssessmentResponseForm · l.48 |
| `MainLayout` |  | `(loading \|\| !user \|\| loadedScope !== scope \|\| !draftSession) && isNuevo` |  | AssessmentResponseForm · l.68 |
| `RegistroCargandoNuevo` |  | `(loading \|\| !user \|\| loadedScope !== scope \|\| !draftSession) && isNuevo` |  | AssessmentResponseForm · l.77 |
| `MainLayout` |  | `isNuevo` |  | AssessmentResponseForm · l.92 |
| `RegistroNuevo` |  | `isNuevo` |  | AssessmentResponseForm · l.101 |
| `MainLayout` |  |  |  | AssessmentResponseForm · l.107 |
| `AssessmentResponseFormClasico` |  |  |  | AssessmentResponseForm · l.116 |

**Other texts written in the code (safety net: not tied to an element by the script)** (3)

| Text | Where |
|---|---|
| «Gestor de Cambio» | breadcrumbsNuevo · l.12 |
| «Mis Registros» | breadcrumbsNuevo · l.13 |
| «Registro» | breadcrumbsNuevo · l.14 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| role | `role=alert` | AssessmentResponseForm · l.53 |

**Values shown from data** (1)

- `{loadError}` — AssessmentResponseForm · l.55, when `loadError`

**Other texts on screen** (2)

- «Para proteger tus respuestas, el formulario estará disponible cuando podamos recuperarlas.» — AssessmentResponseForm · l.56, when `loadError`
- «Cargando...» — AssessmentResponseForm · l.83, when `loading \|\| !user \|\| loadedScope !== scope \|\| !draftSession`

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/assessment-form/AssessmentResponseFormClasico.tsx`
- `components/assessment-form/nuevo/IndicadorNuevo.tsx`
- `components/assessment-form/nuevo/PracticaNuevo.tsx`
- `components/assessment-form/nuevo/RegistroEstadosNuevo.tsx`
- `components/assessment-form/nuevo/RegistroIndiceNuevo.tsx`
- `components/assessment-form/nuevo/RegistroNuevo.tsx`
- `components/assessment-form/nuevo/RegistroTiraNuevo.tsx`
- `components/assessment-form/nuevo/entradas/CoberturaNuevo.tsx`
- `components/assessment-form/nuevo/entradas/DetalleNuevo.tsx`
- `components/assessment-form/nuevo/entradas/FrecuenciaNuevo.tsx`
- `components/assessment-form/nuevo/entradas/ProfundidadNuevo.tsx`
- `components/assessment-form/nuevo/entradas/TraspasoNuevo.tsx`
- `components/assessment-form/nuevo/registroNuevoModelo.ts`
- `components/assessment/IndicatorInput.tsx`
- `components/assessment/ModuleCard.tsx`
- `components/assessment/inputs/CoberturaInput.tsx`
- `components/assessment/inputs/DetalleInput.tsx`
- `components/assessment/inputs/FrecuenciaInput.tsx`
- `components/assessment/inputs/ProfundidadInput.tsx`
- `components/assessment/inputs/TraspasoInput.tsx`
- `components/gestor-nuevo/NivelMarca.tsx`
- `components/layout/FunctionalPageHeader.tsx`
- `components/tutorials/HelpButton.tsx`
- `components/tutorials/HelpDrawer.tsx`
- `components/tutorials/VimeoEmbed.tsx`
- `components/ui/dialog.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/ConfirmDialog.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `hooks/useAssessmentResponseForm.ts`
- `lib/services/assessment-builder/responseDraft.ts`
- `lib/tutorials/content.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/docente/assessments/[instanceId]` | GET | `hooks/useAssessmentResponseForm.ts:191` |
| `/api/docente/assessments/[instanceId]/responses` | PUT | `lib/services/assessment-builder/responseDraft.ts:180` |
| `/api/docente/assessments/[instanceId]/submit` | POST | `hooks/useAssessmentResponseForm.ts:405` |

## /docente/assessments/[instanceId]/results

File `pages/docente/assessments/[instanceId]/results.tsx` · 253 lines · frame: MainLayout

### Who reaches it

- Menu: no entry.
- Middleware: no role rule. Signed-out visitor: not stopped by the middleware. Forced password change holds this page: yes.
- In the page:
  - l.39 `router.push → /login  (when !session?.user)`
  - l.94 `router.push → /login`
- Linked from: `components/gestor-nuevo/docente/MisRegistrosNuevo.tsx:119`, `pages/docente/assessments/index.tsx:415`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/assessment-results.spec.ts`, `tests/e2e/proc-pilot-journey.spec.ts`; unit tests of the page: `__tests__/pages/docente/assessment-results.clasico.test.tsx`, `__tests__/pages/docente/assessment-results.look.test.tsx`, `__tests__/pages/docente/assessment-results.nuevo.test.tsx`, `__tests__/pages/docente/assessment-results.sameRequests.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | pass |
| lider_generacion | — | pass |
| lider_comunidad | — | pass |
| supervisor_de_red | — | pass |
| community_manager | — | pass |
| docente | — | pass |
| encargado_licitacion | — | pass |

### What the page file itself draws

**Links** (2)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Volver a registros» | `/docente/assessments` |  |  | AssessmentResults · l.192 |
| «Volver a registros» |  |  |  | AssessmentResults · l.193 |

**Toasts** (1)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar resultados» |  | AssessmentResults · l.79 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar resultados» | `throw (shown by whoever catches it)` | `!response.ok` | AssessmentResults · l.67 |

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.39 |
| `/docente/assessments` | `router.push` |  | AssessmentResults · l.80 |
| `/login` | `router.push` |  | handleLogout · l.94 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!user \|\| !instanceId` | AssessmentResults · l.60 |

**Pieces placed here, with the texts and settings handed to them** (11)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `isNuevo` |  | AssessmentResults · l.115 |
| `ResultadosEstadoNuevo` |  | `isNuevo && (loading \|\| !user \|\| !results)` |  | AssessmentResults · l.125 |
| `ResultadosNuevo` | subtitulo: {results.template.areaLabel} - {results.template.name} | `isNuevo && (!(loading \|\| !user \|\| !results))` |  | AssessmentResults · l.127 |
| `MainLayout` |  |  |  | AssessmentResults · l.173 |
| `ResponsiveFunctionalPageHeader` | title: Resultados · subtitle: {template.areaLabel} - {template.name} |  |  | AssessmentResults · l.182 |
| `HelpButton` | sectionId: proceso-de-cambio |  |  | AssessmentResults · l.187 |
| `SummaryCards` |  |  |  | AssessmentResults · l.199 |
| `StrengthsWeaknesses` |  |  |  | AssessmentResults · l.211 |
| `GapAnalysisSection` |  | `results.gapAnalysis` |  | AssessmentResults · l.217 |
| `ResultsCharts` |  |  |  | AssessmentResults · l.224 |
| `DetailedResults` |  |  |  | AssessmentResults · l.226 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| address value | `[instanceId] (part of the address)` | l.1 |

**Other texts on screen** (4)

- «Cargando...» — AssessmentResults · l.157, when `loading \|\| !user`
- «No se encontraron resultados» — AssessmentResults · l.165, when `!results`
- «Registro completado el {new Date(results.instance.completed…}» — AssessmentResults · l.235
- «Versión del instrumento: {results.instance.snapshotVersion}» — AssessmentResults · l.245

**Reads and writes the database directly:** `table:profiles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/assessment/results/DetailedResults.tsx`
- `components/assessment/results/GapAnalysisSection.tsx`
- `components/assessment/results/ModuleResultCard.tsx`
- `components/assessment/results/ResultsCharts.tsx`
- `components/assessment/results/StrengthsWeaknesses.tsx`
- `components/assessment/results/SummaryCards.tsx`
- `components/assessment/results/nuevo/ResultadosNuevo.tsx`
- `components/assessment/results/types.ts`
- `components/gestor-nuevo/BarrasNuevo.tsx`
- `components/gestor-nuevo/NivelMarca.tsx`
- `components/gestor-nuevo/RadarNuevo.tsx`
- `components/gestor-nuevo/TarjetaPlegable.tsx`
- `components/layout/FunctionalPageHeader.tsx`
- `components/tutorials/HelpButton.tsx`
- `components/tutorials/HelpDrawer.tsx`
- `components/tutorials/VimeoEmbed.tsx`
- `components/ui/dialog.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `lib/tutorials/content.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/docente/assessments/[instanceId]/results` | GET | `pages/docente/assessments/[instanceId]/results.tsx:64` |

## /docente/assessments

File `pages/docente/assessments/index.tsx` · 443 lines · frame: MainLayout

### Who reaches it

- Menu: Mi Aprendizaje › «Feedback» → `/docente/assessments` — roles: admin, consultor; the group: everyone signed in (`Sidebar.tsx` l.162)
- Menu: Gestor de Cambio › «Mis Registros» → `/docente/assessments` — only with a registro assigned; the group: everyone signed in (`Sidebar.tsx` l.317)
- Middleware: no role rule. Signed-out visitor: not stopped by the middleware. Forced password change holds this page: yes.
- In the page:
  - l.94 `router.push → /login  (when !session?.user)`
  - l.146 `router.push → /login`
- Linked from: `components/assessment/results/nuevo/ResultadosNuevo.tsx:39`, `components/layout/Sidebar.tsx:164`, `components/layout/Sidebar.tsx:319`, `hooks/useAssessmentResponseForm.ts:29`, `pages/docente/assessments/[instanceId]/index.tsx:13`, `pages/docente/assessments/[instanceId]/results.tsx:129`, `pages/docente/assessments/[instanceId]/results.tsx:192`, `pages/docente/assessments/[instanceId]/results.tsx:80`
- Tests: browser tests that CI runs: `tests/e2e/assessment-delivery.spec.ts`; browser tests CI skips: `tests/e2e/proc-pilot-journey.spec.ts`; unit tests of the page: `__tests__/pages/docente/assessments-list-cards.test.tsx`, `__tests__/pages/docente/assessments-list.clasico.test.tsx`, `__tests__/pages/docente/assessments-list.look.test.tsx`, `__tests__/pages/docente/assessments-list.nuevo.test.tsx`, `__tests__/pages/docente/assessments-list.sameRequests.test.tsx`.
- QA scenarios that name this address: admin 1, consultor 1, lider_generacion 1.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | yes | pass |
| equipo_directivo | if has a registro assigned | pass |
| lider_generacion | if has a registro assigned | pass |
| lider_comunidad | if has a registro assigned | pass |
| supervisor_de_red | if has a registro assigned | pass |
| community_manager | if has a registro assigned | pass |
| docente | if has a registro assigned | pass |
| encargado_licitacion | if has a registro assigned | pass |

### What the page file itself draws

**Titles** (5)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «No hay registros asignados» | h3 | `!(loading) && assessments.length === 0` | DocenteAssessmentsPage · l.240 |
| «Por Completar ( {pendingAssessments.length} )» | h2 | `!(loading) && !(assessments.length === 0) && pendingAssessments.length > 0` | DocenteAssessmentsPage · l.252 |
| «Completados ( {completedAssessments.length} )» | h2 | `!(loading) && !(assessments.length === 0) && completedAssessments.length > 0` | DocenteAssessmentsPage · l.270 |
| «Archivados ( {archivedAssessments.length} )» | h2 | `!(loading) && !(assessments.length === 0) && archivedAssessments.length > 0` | DocenteAssessmentsPage · l.288 |
| «{assessment.templateName}» | h3 |  | AssessmentCard · l.335 |

**Links** (6)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ver Resultados» | `/docente/assessments/[*]/results` | `isCompleted` |  | AssessmentCard · l.415 |
| «Ver Resultados» |  | `isCompleted` |  | AssessmentCard · l.416 |
| «Ver registro» | `/docente/assessments/[*]` | `!(isCompleted) && isArchived` |  | AssessmentCard · l.422 |
| «Ver registro» |  | `!(isCompleted) && isArchived` |  | AssessmentCard · l.423 |
| «Continuar» | `/docente/assessments/[*]` | `!(isCompleted) && !(isArchived)` |  | AssessmentCard · l.429 |
| «Continuar» |  | `!(isCompleted) && !(isArchived)` |  | AssessmentCard · l.430 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Filtrar por estado» | select |  | «Todos los estados», «Pendiente», «En Progreso», «Completado», «Archivado» |  | `testid=assessment-status-filter` | DocenteAssessmentsPage · l.218 |

**Toasts** (1)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar registros» |  | DocenteAssessmentsPage · l.132 |

**Messages set on the page** (1)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar registros» | `throw (shown by whoever catches it)` | `!response.ok` | DocenteAssessmentsPage · l.125 |

**Moves to another page from code** (2)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.94 |
| `/login` | `router.push` |  | handleLogout · l.146 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!user` | DocenteAssessmentsPage · l.115 |

**Pieces placed here, with the texts and settings handed to them** (6)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `isNuevo` |  | DocenteAssessmentsPage · l.160 |
| `MisRegistrosCargandoNuevo` |  | `isNuevo && !user` |  | DocenteAssessmentsPage · l.170 |
| `MisRegistrosNuevo` |  | `isNuevo && !(!user)` |  | DocenteAssessmentsPage · l.172 |
| `MainLayout` |  |  |  | DocenteAssessmentsPage · l.197 |
| `ResponsiveFunctionalPageHeader` | title: Mis Registros · subtitle: {assessments.length} registro{assessments.length !== 1 ? …} asignado{assessments.length !== 1 ? …} |  |  | DocenteAssessmentsPage · l.206 |
| `HelpButton` | sectionId: proceso-de-cambio |  |  | DocenteAssessmentsPage · l.211 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `STATUS_CONFIG` | «Pendiente», «En Progreso», «Completado», «Archivado» | l.53 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=assessment-card-course-{assessment.id}` | AssessmentCard · l.389 |

**Values shown from data** (4)

- `{statusConfig.icon} {statusConfig.label}` — AssessmentCard · l.344
- `{assessment.generationType}` — AssessmentCard · l.349, when `assessment.generationType`
- `{AREA_LABELS[assessment.templateArea]}` — AssessmentCard · l.385
- `{[ assessment.gradeLevel ? (GRADE_LE…}` — AssessmentCard · l.389, when `(assessment.gradeLevel \|\| assessment.courseName)`

**Other texts on screen** (10)

- «Cargando...» — DocenteAssessmentsPage · l.191, when `!user`
- «Cargando registros...» — DocenteAssessmentsPage · l.235, when `loading`
- «Cuando te asignen registros, aparecerán aquí.» — DocenteAssessmentsPage · l.244, when `!(loading) && assessments.length === 0`
- «v {assessment.templateVersion}» — AssessmentCard · l.341
- «Actualizado» — AssessmentCard · l.363, when `isNewerVersion`
- «Nueva versión — el instrumento fue actualizado desde tu último registro» — AssessmentCard · l.372, when `isNewerVersion`
- «Registro archivado: disponible solo para consulta, no se puede continuar ni enviar.» — AssessmentCard · l.379, when `isArchived`
- «Año {assessment.transformationYear}» — AssessmentCard · l.400
- «Asignado: {new Date(assessment.assignedAt).toL…}» — AssessmentCard · l.401
- «Completado: {new Date(assessment.completedAt).to…}» — AssessmentCard · l.405, when `assessment.completedAt`

**Reads and writes the database directly:** `table:profiles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/gestor-nuevo/docente/MisRegistrosNuevo.tsx`
- `components/gestor-nuevo/docente/docenteNuevo.ts`
- `components/layout/FunctionalPageHeader.tsx`
- `components/tutorials/HelpButton.tsx`
- `components/tutorials/HelpDrawer.tsx`
- `components/tutorials/VimeoEmbed.tsx`
- `components/ui/dialog.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/PageHeader.tsx`
- `lib/tutorials/content.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/docente/assessments` | GET | `pages/docente/assessments/index.tsx:122` |

## /school/migration-plan

File `pages/school/migration-plan/index.tsx` · 914 lines · frame: MainLayout

### Who reaches it

- Menu: Gestor de Cambio › «Plan de Migración» → `/school/migration-plan` — roles: admin, consultor, equipo_directivo; the group: everyone signed in (`Sidebar.tsx` l.309)
- Middleware: signed-in only. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.112 `router.push → /login  (when !session?.user)`
  - l.375 `router.push → /login`
  - l.505 `No tienes permiso para acceder al Plan de Migración.`
- Linked from: `components/gestor-nuevo/contexto/ContextoTransversalNuevo.tsx:337`, `components/layout/Sidebar.tsx:311`, `pages/school/transversal-context/index.tsx:1169`, `pages/school/transversal-context/index.tsx:1170`
- Tests: no browser test that CI runs; unit tests of the page: `__tests__/pages/school-migration-plan-defaults.test.tsx`, `__tests__/pages/school/migration-plan-denied-state.test.tsx`, `__tests__/pages/school/migration-plan.clasico.test.tsx`, `__tests__/pages/school/migration-plan.look.test.tsx`, `__tests__/pages/school/migration-plan.nuevo.test.tsx`, `__tests__/pages/school/migration-plan.sameRequests.test.tsx`.
- QA scenarios that name this address: admin 2, consultor 1, equipo_directivo 1.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | yes | pass |
| equipo_directivo | yes | pass |
| lider_generacion | no | pass |
| lider_comunidad | no | pass |
| supervisor_de_red | no | pass |
| community_manager | no | pass |
| docente | no | pass |
| encargado_licitacion | no | pass |

### What the page file itself draws

**Titles** (7)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Acceso Denegado» | h1 | `hasPermission === false \|\| planLoadFailed` | MigrationPlanPage · l.504 |
| «Selecciona una Escuela» | h2 | `isAdmin && !schoolId && schools.length > 0` | MigrationPlanPage · l.537 |
| «Sin Escuela Asignada» | h1 | `!schoolId` | MigrationPlanPage · l.569 |
| «Proyección de Transformación» | h3 | `grades.length > 0` | MigrationPlanPage · l.634 |
| «Planificación de Generaciones» | h3 |  | MigrationPlanPage · l.745 |
| «Advertencia» | h3 | `hasYear5GI()` | MigrationPlanPage · l.765 |
| «Matriz de Migración» | h2 |  | MigrationPlanPage · l.777 |

**Buttons** (4)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{school.name}» | `{() => handleSchoolSelect(school.id)}` | `isAdmin && !schoolId && schools.length > 0 && each schools` |  |  | MigrationPlanPage · l.540 |
| «Volver a Selección de Escuelas» | `{handleBackToSchoolSelection}` | `isAdmin` |  |  | MigrationPlanPage · l.615 |
| «{genType}» · tooltip «{isLocked ? 'Este nivel es siempre GT' : !canWritePlan ? 'Solo lectura' : `Clic …}» | `{() => toggleCell(year, grade.id, isLocked)}` | `each grades && each [1, 2, 3, 4, 5]` | `{isLocked \|\| !canWritePlan}` |  | MigrationPlanPage · l.843 |
| «Guardando... / Guardar Plan» | `{handleSave}` | `canWritePlan` | `{!saveEnabled}` | `testid=migration-plan-save` | MigrationPlanPage · l.879 |

**Links** (8)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ir al Panel» | `/dashboard` | `hasPermission === false \|\| planLoadFailed` |  | MigrationPlanPage · l.506 |
| «Ir al Panel» |  | `hasPermission === false \|\| planLoadFailed` |  | MigrationPlanPage · l.507 |
| «Ir al Panel» | `/dashboard` | `!schoolId` |  | MigrationPlanPage · l.571 |
| «Ir al Panel» |  | `!schoolId` |  | MigrationPlanPage · l.572 |
| «Volver al Contexto Transversal» | `/school/transversal-context` | `!(isAdmin)` |  | MigrationPlanPage · l.623 |
| «Volver al Contexto Transversal» |  | `!(isAdmin)` |  | MigrationPlanPage · l.624 |
| «Ver Contexto Transversal» | `/school/transversal-context[*]` |  |  | MigrationPlanPage · l.729 |
| «Ver Contexto Transversal» |  |  |  | MigrationPlanPage · l.733 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | number | `min=0 max=100` |  | `grades.length > 0 && each [1, 2, 3, 4, 5]` |  | MigrationPlanPage · l.711 |

**Table columns** (2)

| Text | Shown when | Where |
|---|---|---|
| «Nivel» |  | MigrationPlanPage · l.794 |
| «Año {year} [(Actual)]» | `each [1, 2, 3, 4, 5]` | MigrationPlanPage · l.798 |

**Toasts** (4)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar el plan de migración» |  | MigrationPlanPage · l.225 |
| plain | «{data.warning}» | `data.warning` | handleSave · l.317 |
| success | «Plan de migración guardado exitosamente» | `!(data.warning)` | handleSave · l.319 |
| error | «Error al guardar el plan de migración» |  | handleSave · l.323 |

**Messages set on the page** (2)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar el plan de migración» | `throw (shown by whoever catches it)` | `!response.ok` | MigrationPlanPage · l.213 |
| «Error al guardar el plan de migración» | `throw (shown by whoever catches it)` | `!response.ok` | handleSave · l.310 |

**Charts** (1)

| Chart | Series | Shown when | Where |
|---|---|---|---|
| PieChart | Pie `value` (slices: 2) | `grades.length > 0 && each [1, 2, 3, 4, 5]` | MigrationPlanPage · l.654 |

**Moves to another page from code** (4)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.112 |
| `/login` | `router.push` |  | handleLogout · l.375 |
| `/school/migration-plan?school_id=[*]` | `router.push` |  | handleSchoolSelect · l.380 |
| `/school/migration-plan` | `router.push` |  | handleBackToSchoolSelection · l.403 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!schoolId` | MigrationPlanPage · l.204 |

**Pieces placed here, with the texts and settings handed to them** (11)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ChangeHistorySection` | feature: migration_plan | `historyHost && schoolId && grades.length > 0` |  | MigrationPlanPage · l.410 |
| `MainLayout` |  | `isNuevo` |  | MigrationPlanPage · l.439 |
| `PlanMigracionNuevo` |  | `isNuevo` |  | MigrationPlanPage · l.449 |
| `MainLayout` |  | `hasPermission === false \|\| planLoadFailed` |  | MigrationPlanPage · l.493 |
| `MainLayout` |  | `isAdmin && !schoolId && schools.length > 0` |  | MigrationPlanPage · l.520 |
| `ResponsiveFunctionalPageHeader` | title: Plan de Migración · subtitle: Selecciona una escuela | `isAdmin && !schoolId && schools.length > 0` |  | MigrationPlanPage · l.529 |
| `MainLayout` |  | `!schoolId` |  | MigrationPlanPage · l.558 |
| `MainLayout` |  |  |  | MigrationPlanPage · l.583 |
| `ResponsiveFunctionalPageHeader` | title: Plan de Migración · subtitle: Definir generaciones por año |  |  | MigrationPlanPage · l.593 |
| `CompletionStatusBadge` |  | `completionStatus` |  | MigrationPlanPage · l.603 |
| `Pie` | cx: 50% · cy: 50% · innerRadius: 60% · outerRadius: 100% | `grades.length > 0 && each [1, 2, 3, 4, 5]` |  | MigrationPlanPage · l.655 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `estado` | «cargando / denegado / escuelas / sin-escuela / plan» | MigrationPlanPage · l.428 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Clic para cambiar a {isGT ? 'GI' : 'GT'}» | MigrationPlanPage · l.854 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| storage | `localStorage: rememberMe` | handleLogout · l.373 |
| storage | `sessionStorage: sessionOnly` | handleLogout · l.374 |
| address value | `?school_id` | l.1 |

**Values shown from data** (1)

- `{percentage} %` — MigrationPlanPage · l.677, when `grades.length > 0 && each [1, 2, 3, 4, 5]`

**Other texts on screen** (27)

- «Cargando...» — MigrationPlanPage · l.484, when `loading && hasPermission !== false`
- «No tienes permiso para acceder al Plan de Migración.» — MigrationPlanPage · l.505, when `hasPermission === false \|\| planLoadFailed`
- «No se encontró una escuela asociada a tu cuenta.» — MigrationPlanPage · l.570, when `!schoolId`
- «Porcentaje estimado de transformación al final de cada año» — MigrationPlanPage · l.639, when `grades.length > 0`
- «Año {year}» — MigrationPlanPage · l.683, when `grades.length > 0 && each [1, 2, 3, 4, 5]`
- «(Actual)» — MigrationPlanPage · l.691, when `grades.length > 0 && each [1, 2, 3, 4, 5] && isCurrentYear`
- «GT» — MigrationPlanPage · l.702, when `grades.length > 0`
- «= 100% transformado desde el inicio» — MigrationPlanPage · l.702, when `grades.length > 0`
- «GI» — MigrationPlanPage · l.706, when `grades.length > 0`
- «por año:» — MigrationPlanPage · l.706, when `grades.length > 0`
- «Año {year} :» — MigrationPlanPage · l.710, when `grades.length > 0 && each [1, 2, 3, 4, 5]`
- «Define qué niveles serán» — MigrationPlanPage · l.747
- «Generación Tractor (GT)» — MigrationPlanPage · l.747
- «y cuáles» — MigrationPlanPage · l.747
- «Generación Innova (GI)» — MigrationPlanPage · l.747
- «para cada año de transformación. Los niveles de Medio Menor a Segundo Básico son siempre GT y no pueden modificarse.» — MigrationPlanPage · l.747
- «Año actual de transformación:» — MigrationPlanPage · l.752, when `transformationYear`
- «Año» — MigrationPlanPage · l.752, when `transformationYear`
- «El Año 5 tiene niveles marcados como GI. Se recomienda que todos los niveles sean GT en el Año 5.» — MigrationPlanPage · l.767, when `hasYear5GI()`
- «GT» — MigrationPlanPage · l.780
- «Generación Tractor» — MigrationPlanPage · l.781
- «GI» — MigrationPlanPage · l.784
- «Generación Innova» — MigrationPlanPage · l.785
- «Siempre GT» (title) — MigrationPlanPage · l.824, when `each grades && grade.is_always_gt`
- «Tienes cambios sin guardar» — MigrationPlanPage · l.871, when `hasChanges`
- «Plan sin guardar: se muestra lo que el sistema aplica hoy» — MigrationPlanPage · l.873, when `!(hasChanges) && entries.length === 0`
- «Todos los cambios guardados» — MigrationPlanPage · l.875, when `!(hasChanges) && !(entries.length === 0)`

**Reads and writes the database directly:** `table:profiles` (select), `table:schools` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/gestor-nuevo/AnilloPorcentaje.tsx`
- `components/gestor-nuevo/AyudaFlotante.tsx`
- `components/gestor-nuevo/CeldaGeneracion.tsx`
- `components/gestor-nuevo/plan/PlanMigracionNuevo.tsx`
- `components/gestor-nuevo/plan/planNuevo.ts`
- `components/layout/FunctionalPageHeader.tsx`
- `components/school/ChangeHistorySection.tsx`
- `components/school/CompletionStatusBadge.tsx`
- `components/ui/kit/Badge.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `components/ui/kit/Table.tsx`
- `lib/services/assessment-builder/migrationPlanRule.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/school/change-history` | GET | `components/school/ChangeHistorySection.tsx:102` |
| `/api/school/completion-status` | GET | `pages/school/migration-plan/index.tsx:235` |
| `/api/school/migration-plan` | GET, PUT | `pages/school/migration-plan/index.tsx:209`, `pages/school/migration-plan/index.tsx:298` |
| `/api/school/transversal-context/schools` | GET | `pages/school/migration-plan/index.tsx:183`, `pages/school/migration-plan/index.tsx:393` |

## /school/transversal-context/edit

File `pages/school/transversal-context/edit.tsx` · 1087 lines · frame: MainLayout

### Who reaches it

- Menu: no entry.
- Middleware: signed-in only; with ?school_id= an equipo directivo only passes for its own school. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.86 `router.push → /login  (when !session?.user)`
  - l.115 `isAdmin = roles.some(r => r.role_type === 'admin')`
  - l.414 `router.push → /login`
- Linked from: `components/gestor-nuevo/contexto/ContextoTransversalNuevo.tsx:246`, `pages/school/transversal-context/index.tsx:1128`, `pages/school/transversal-context/index.tsx:1129`, `pages/school/transversal-context/index.tsx:1615`, `pages/school/transversal-context/index.tsx:1616`
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/proc-pilot-journey.spec.ts`; unit tests of the page: `__tests__/pages/school/transversal-context-edit.clasico.test.tsx`, `__tests__/pages/school/transversal-context-edit.look.test.tsx`, `__tests__/pages/school/transversal-context-edit.nuevo.test.tsx`, `__tests__/pages/school/transversal-context-edit.sameRequests.test.tsx`, `__tests__/pages/school/transversal-context-edit.test.tsx`.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | — | pass |
| consultor | — | pass |
| equipo_directivo | — | pass |
| lider_generacion | — | pass |
| lider_comunidad | — | pass |
| supervisor_de_red | — | pass |
| community_manager | — | pass |
| docente | — | pass |
| encargado_licitacion | — | pass |

### What the page file itself draws

**Titles** (10)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{q.question_text}» | h3 |  | renderTotalStudents · l.423 |
| «{q.question_text}» | h3 |  | renderGradeLevels · l.450 |
| «Preescolar» | h4 |  | renderGradeLevels · l.459 |
| «Educación Básica» | h4 |  | renderGradeLevels · l.480 |
| «Educación Media» | h4 |  | renderGradeLevels · l.501 |
| «{q.question_text}» | h3 |  | renderCoursesPerLevel · l.530 |
| «{q.question_text}» | h3 |  | renderImplementationYear · l.568 |
| «{q.question_text}» | h3 |  | renderProgramaInicia · l.626 |
| «{q.question_text}» | h3 |  | renderPeriodSystem · l.711 |
| «Acceso Denegado» | h1 | `hasPermission === false \|\| !schoolId` | TransversalContextEdit · l.952 |

**Buttons** (14)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{GRADE_LEVEL_LABELS[level]}» | `{() => toggleGradeLevel(level)}` | `each GRADE_LEVEL_CATEGORIES.preescolar` |  |  | renderGradeLevels · l.462 |
| «{GRADE_LEVEL_LABELS[level]}» | `{() => toggleGradeLevel(level)}` | `each GRADE_LEVEL_CATEGORIES.basica` |  |  | renderGradeLevels · l.483 |
| «{GRADE_LEVEL_LABELS[level]}» | `{() => toggleGradeLevel(level)}` | `each GRADE_LEVEL_CATEGORIES.media` |  |  | renderGradeLevels · l.504 |
| «Año {year}» | `{() => setFormData(prev => ({ ...prev, implementation_year_2026: year as 1 \| 2 \|…}` | `each [1, 2, 3, 4, 5]` |  |  | renderImplementationYear · l.577 |
| «Sí» | `{() => setFormData(prev => ({ ...prev, programa_inicia_completed: true }))}` |  |  |  | renderProgramaInicia · l.634 |
| «No» | `{() => setFormData(prev => ({ ...prev, programa_inicia_completed: false, program…}` |  |  |  | renderProgramaInicia · l.645 |
| «{hours} horas» | `{() => setFormData(prev => ({ ...prev, programa_inicia_hours: hours }))}` | `formData.programa_inicia_completed && each ([20, 40, 80] as const)` |  |  | renderProgramaInicia · l.671 |
| «Semestral 2 períodos por año» | `{() => setFormData(prev => ({ ...prev, period_system: 'semestral' }))}` |  |  |  | renderPeriodSystem · l.719 |
| «Trimestral 3 períodos por año» | `{() => setFormData(prev => ({ ...prev, period_system: 'trimestral' }))}` |  |  |  | renderPeriodSystem · l.731 |
| «{n}» | `{() => updateCustomResponse(q.id, n)}` | `q.question_type === 'scale' && each [1, 2, 3, 4, 5]` |  |  | renderGenericQuestion · l.805 |
| «Sí» | `{() => updateCustomResponse(q.id, true)}` | `q.question_type === 'boolean'` |  |  | renderGenericQuestion · l.823 |
| «No» | `{() => updateCustomResponse(q.id, false)}` | `q.question_type === 'boolean'` |  |  | renderGenericQuestion · l.834 |
| «{opt}» | `{() => { const current = Array.isArray(customResponses[q.id]) ? (customResponses…}` | `q.question_type === 'multiselect' && (each (q.options \|\| []))` |  |  | renderGenericQuestion · l.870 |
| «&#9696; Guardando... / Guardar» (submits the form) |  |  | `{saving}` | `testid=context-submit` | TransversalContextEdit · l.1045 |

**Links** (6)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ir al Panel» | `/dashboard` | `hasPermission === false \|\| !schoolId` |  | TransversalContextEdit · l.956 |
| «Ir al Panel» |  | `hasPermission === false \|\| !schoolId` |  | TransversalContextEdit · l.957 |
| «Volver al dashboard» | `/school/transversal-context?school_id=[*]` |  |  | TransversalContextEdit · l.985 |
| «Volver al dashboard» |  |  |  | TransversalContextEdit · l.989 |
| «Cancelar» | `/school/transversal-context?school_id=[*]` |  |  | TransversalContextEdit · l.1037 |
| «Cancelar» |  |  |  | TransversalContextEdit · l.1041 |

**Fields** (7)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Ej: 500» | number | «Ej: 500» · `min={1}` |  |  |  | renderTotalStudents · l.429 |
|  | number | `min={1} max={10}` |  | `each [...formData.grade_levels] .sort((a, b) => { cons…` |  | renderCoursesPerLevel · l.548 |
| «Año en que se completó» | number | «Ej: 2024» · `min={2015} max={2030}` |  | `formData.programa_inicia_completed` |  | renderProgramaInicia · l.691 |
| «{q.question_text} [*]» | text | «{q.placeholder \|\| ''}» |  | `q.question_type === 'text'` |  | renderGenericQuestion · l.767 |
| «{q.question_text} [*]» | textarea | «{q.placeholder \|\| ''}» |  | `q.question_type === 'textarea'` |  | renderGenericQuestion · l.779 |
| «{q.question_text} [*]» | number | «{q.placeholder \|\| ''}» |  | `q.question_type === 'number'` |  | renderGenericQuestion · l.791 |
| «{q.question_text} [*]» | select |  | «{q.placeholder} / -- Seleccionar --», «(lista) {opt}» | `q.question_type === 'select'` |  | renderGenericQuestion · l.849 |

**Forms** (1)

| On submit | Shown when | Where |
|---|---|---|
| `{handleSubmit}` |  | TransversalContextEdit · l.995 |

**Toasts** (9)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar las preguntas del cuestionario» |  | TransversalContextEdit · l.222 |
| error | «No se guardó el contexto: revise los cursos bloqueados» | `!response.ok && response.status === 409 && data.code === 'courses_have_dependencies'` | handleSubmit · l.345 |
| error | «{msg}» | `!response.ok && response.status === 409 && data.code === 'context_already_exists'` | handleSubmit · l.351 |
| success | «Contexto guardado exitosamente» |  | handleSubmit · l.358 |
| plain | «{data.warning}» | `data.warning` | handleSubmit · l.364 |
| success | «{parts.join(', ')}» | `data.coursesGenerated !== undefined` | handleSubmit · l.369 |
| error | «Error al guardar respuestas personalizadas. Intente de nuevo.» | `filteredResponses.length > 0 && !customRes.ok` | handleSubmit · l.391 |
| error | «Error al guardar respuestas personalizadas. Intente de nuevo.» | `filteredResponses.length > 0` | handleSubmit · l.396 |
| error | «Error al guardar el contexto» |  | handleSubmit · l.406 |

**Messages set on the page** (2)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al guardar» | `throw (shown by whoever catches it)` | `!response.ok` | handleSubmit · l.354 |
| «{data.coursesDeleted} cursos eliminados» | `parts.push` | `data.coursesGenerated !== undefined && data.coursesDeleted` | handleSubmit · l.368 |

**Moves to another page from code** (3)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.86 |
| `/school/transversal-context?school_id=[*]` | `router.push` | `customSaveOk` | handleSubmit · l.402 |
| `/login` | `router.push` |  | handleLogout · l.414 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `isAdmin = roles.some(r => r.role_type === 'admin')` | checkAuth · l.115 |

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `MainLayout` |  | `hasPermission === false \|\| !schoolId` |  | TransversalContextEdit · l.941 |
| `MainLayout` |  |  |  | TransversalContextEdit · l.968 |
| `ResponsiveFunctionalPageHeader` | title: Cuestionario Transversal · subtitle: Mi Escuela |  |  | TransversalContextEdit · l.977 |
| `ChangeHistorySection` | feature: transversal_context |  |  | TransversalContextEdit · l.1067 |
| `ChangeHistorySection` | feature: context_responses |  |  | TransversalContextEdit · l.1072 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `parts` | «{data.coursesGenerated} cursos generados» | handleSubmit · l.367 |

**Other texts written in the code (safety net: not tied to an element by the script)** (7)

| Text | Where |
|---|---|
| «Ingrese el número total de estudiantes» | TransversalContextEdit · l.285 |
| «Seleccione al menos un nivel» | TransversalContextEdit · l.290 |
| «Seleccione el año de implementación» | TransversalContextEdit · l.295 |
| «Seleccione el sistema de períodos» | TransversalContextEdit · l.300 |
| «Este campo es obligatorio» | TransversalContextEdit · l.306 |
| «La nueva configuración eliminaría cursos con docentes o registros asociados.» | TransversalContextEdit · l.342 |
| «Esta escuela ya tiene un contexto transversal guardado. Recargue la página para editarlo.» | TransversalContextEdit · l.349 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (7)

| Kind | What | Where |
|---|---|---|
| role | `role=alert` | renderImplementationYear · l.604 |
| mark | `testid=context-year-change-warning` | renderImplementationYear · l.604 |
| role | `role=alert` | TransversalContextEdit · l.1000 |
| mark | `testid=context-blocked-courses` | TransversalContextEdit · l.1000 |
| role | `role=alert` | TransversalContextEdit · l.1030 |
| mark | `testid=context-save-error` | TransversalContextEdit · l.1030 |
| address value | `?school_id` | l.1 |

**Values shown from data** (15)

- `{q.help_text}` — renderTotalStudents · l.427, when `q.help_text`
- `{errors.total_students}` — renderTotalStudents · l.443, when `errors.total_students`
- `{q.help_text}` — renderGradeLevels · l.454, when `q.help_text`
- `{errors.grade_levels}` — renderGradeLevels · l.521, when `errors.grade_levels`
- `{q.help_text}` — renderCoursesPerLevel · l.534, when `q.help_text`
- `{GRADE_LEVEL_LABELS[level]}` — renderCoursesPerLevel · l.545, when `each [...formData.grade_levels] .sort((a, b) => { cons…`
- `{q.help_text}` — renderImplementationYear · l.572, when `q.help_text`
- `{errors.implementation_year_2026}` — renderImplementationYear · l.619, when `errors.implementation_year_2026`
- `{q.help_text}` — renderProgramaInicia · l.630, when `q.help_text`
- `{q.help_text}` — renderPeriodSystem · l.715, when `q.help_text`
- `{errors.period_system}` — renderPeriodSystem · l.746, when `errors.period_system`
- `{errors[errorKey]}` — renderGenericQuestion · l.896, when `errors[errorKey]`
- `{blockedSave.message}` — TransversalContextEdit · l.1006, when `blockedSave`
- `{c.course_name}` — TransversalContextEdit · l.1011, when `blockedSave && blockedSave.courses.length > 0 && each blockedSave.courses`
- `{saveError}` — TransversalContextEdit · l.1030, when `saveError`

**Other texts on screen** (14)

- «curso / cursos» — renderCoursesPerLevel · l.556, when `each [...formData.grade_levels] .sort((a, b) => { cons…`
- «El año de implementación determina el nivel de madurez esperado para los registros. Año 1 = Incipiente, Año 5 = Consolidado.» — renderImplementationYear · l.598
- «Está cambiando el año de implementación de {savedYear} a {formData.implementation_year_2026} . Los registros ya creados conservan el año con el que fueron generados: no se reescriben ni se recalculan automáticamente. Si necesita actualizar…» — renderImplementationYear · l.610, when `savedYear !== null && formData.implementation_year_2026 !== savedYear`
- «Horas completadas» (label) — renderProgramaInicia · l.666, when `formData.programa_inicia_completed`
- «Año en que se completó» (label) — renderProgramaInicia · l.688, when `formData.programa_inicia_completed`
- «{q.question_text} [*]» (label) — renderGenericQuestion · l.755
- «Cargando...» — TransversalContextEdit · l.933, when `loading \|\| hasPermission === null`
- «No tiene permiso para editar el contexto transversal.» — TransversalContextEdit · l.954, when `hasPermission === false \|\| !schoolId`
- «No se guardó el contexto» — TransversalContextEdit · l.1005, when `blockedSave`
- «docente asignado / docentes asignados» — TransversalContextEdit · l.1013, when `blockedSave && blockedSave.courses.length > 0 && each blockedSave.courses`
- «({c.inactiveAssignments} en el historial)» — TransversalContextEdit · l.1014, when `blockedSave && blockedSave.courses.length > 0 && each blockedSave.courses`
- «registro activo / registros activos» — TransversalContextEdit · l.1016, when `blockedSave && blockedSave.courses.length > 0 && each blockedSave.courses`
- «({c.archivedInstances} archivado{c.archivedInstances === 1 ?…})» — TransversalContextEdit · l.1017, when `blockedSave && blockedSave.courses.length > 0 && each blockedSave.courses`
- «El historial de asignaciones y registros (incluido el archivado) se conserva y no puede eliminarse desde aquí. Mantenga los niveles y cantidades actuales o solicite una resolución administrativa.» — TransversalContextEdit · l.1023, when `blockedSave`

**Reads and writes the database directly:** `table:profiles` (select), `table:schools` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/gestor-nuevo/contexto-editar/contextoEditarClases.ts`
- `components/layout/FunctionalPageHeader.tsx`
- `components/school/ChangeHistorySection.tsx`
- `components/ui/kit/Badge.tsx`
- `lib/constants/transversal-context.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/school/change-history` | GET | `components/school/ChangeHistorySection.tsx:102` |
| `/api/school/transversal-context` | GET, POST | `pages/school/transversal-context/edit.tsx:168`, `pages/school/transversal-context/edit.tsx:328` |
| `/api/school/transversal-context/custom-responses` | GET, POST | `pages/school/transversal-context/edit.tsx:210`, `pages/school/transversal-context/edit.tsx:382` |
| `/api/school/transversal-context/questions` | GET | `pages/school/transversal-context/edit.tsx:202` |

## /school/transversal-context

File `pages/school/transversal-context/index.tsx` · 1884 lines · frame: MainLayout

### Who reaches it

- Menu: Gestor de Cambio › «Contexto Transversal» → `/school/transversal-context` — roles: admin, consultor, equipo_directivo; the group: everyone signed in (`Sidebar.tsx` l.285)
- Menu: Vías de Transformación › «Contexto Transversal» → `/school/transversal-context` — everyone signed in; the group: admin only (`Sidebar.tsx` l.342)
- Middleware: signed-in only; with ?school_id= an equipo directivo only passes for its own school. Signed-out visitor: sent to /login. Forced password change holds this page: yes.
- In the page:
  - l.191 `router.push → /login  (when !session?.user)`
  - l.221 `isAdmin = roles.some(r => r.role_type === 'admin')`
  - l.248 `router.push → /dashboard  (when (!(isAdmin \|\| isConsultor)) && directivoRole?.school_id && parsedQuerySchoolId !== null && parsedQuerySchoolId !== effectiveSchoolId)`
  - l.456 `router.push → /login`
- Linked from: `components/gestor-nuevo/plan/PlanMigracionNuevo.tsx:179`, `components/gestor-nuevo/plan/PlanMigracionNuevo.tsx:184`, `components/gestor-nuevo/resumen/ResumenRespuestasNuevo.tsx:175`, `components/gestor-nuevo/resumen/ResumenRespuestasNuevo.tsx:176`, `components/layout/Sidebar.tsx:287`, `components/layout/Sidebar.tsx:344`, `middleware.ts:278`, `pages/admin/context-questions/overview.tsx:450`, `pages/admin/context-questions/overview.tsx:451`, `pages/school/migration-plan/index.tsx:623`, `pages/school/migration-plan/index.tsx:729`, `pages/school/migration-plan/index.tsx:730` and 5 more
- Tests: no browser test that CI runs; browser tests CI skips: `tests/e2e/proc-pilot-journey.spec.ts`; unit tests of the page: `__tests__/pages/school/transversal-context-assign.test.tsx`, `__tests__/pages/school/transversal-context-late-answer.test.tsx`, `__tests__/pages/school/transversal-context-replace.test.tsx`, `__tests__/pages/school/transversal-context-resend.test.tsx`, `__tests__/pages/school/transversal-context.clasico.test.tsx`, `__tests__/pages/school/transversal-context.look.test.tsx`, `__tests__/pages/school/transversal-context.nuevo.test.tsx`, `__tests__/pages/school/transversal-context.sameRequests.test.tsx`.
- QA scenarios that name this address: admin 3, community_manager 1, consultor 2, equipo_directivo 2.

| Role | Sees it in the menu | Middleware |
|---|---|---|
| admin | yes | pass |
| consultor | yes | pass |
| equipo_directivo | yes | pass |
| lider_generacion | no | pass |
| lider_comunidad | no | pass |
| supervisor_de_red | no | pass |
| community_manager | no | pass |
| docente | no | pass |
| encargado_licitacion | no | pass |

### What the page file itself draws

**Titles** (14)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Acceso Denegado» | h1 | `hasPermission === false` | TransversalContextDashboard · l.943 |
| «Selecciona una escuela» | h3 | `!schoolId` | TransversalContextDashboard · l.987 |
| «{q.question_text}» | h3 | `context && each allQuestions && widgetType === 'total_students'` | TransversalContextDashboard · l.1197 |
| «{q.question_text} ( {sortedGradeLevels.length} seleccionados)» | h3 | `context && each allQuestions && widgetType === 'grade_levels'` | TransversalContextDashboard · l.1218 |
| «{q.question_text}» | h3 | `context && each allQuestions && widgetType === 'courses_per_level'` | TransversalContextDashboard · l.1252 |
| «{q.question_text}» | h3 | `context && each allQuestions && widgetType === 'implementation_year'` | TransversalContextDashboard · l.1285 |
| «{q.question_text}» | h3 | `context && each allQuestions && widgetType === 'period_system'` | TransversalContextDashboard · l.1313 |
| «{q.question_text}» | h3 | `context && each allQuestions && widgetType === 'programa_inicia'` | TransversalContextDashboard · l.1338 |
| «{q.question_text}» | h3 | `context && each allQuestions && widgetType === 'generic'` | TransversalContextDashboard · l.1368 |
| «Estructura de Cursos» | h3 | `courseStructure.length > 0` | TransversalContextDashboard · l.1452 |
| «{GRADE_LEVEL_LABELS[gradeLevel as Gr…} / {gradeLevel}» | h4 | `courseStructure.length > 0 && each Object.entries(coursesByGrade)` | TransversalContextDashboard · l.1461 |
| «Escuela sin configurar / Configure su escuela» | h3 | `!context` | TransversalContextDashboard · l.1604 |
| «Asignar Docente» | h3 | `assignModalOpen` | TransversalContextDashboard · l.1634 |
| «Cambiar Docente» | h3 | `replaceModalOpen` | TransversalContextDashboard · l.1747 |

**Buttons** (12)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Volver a Selección de Escuelas» | `{handleBackToSchoolSelection}` | `canSelectSchool` |  |  | TransversalContextDashboard · l.1071 |
| «[icon X]» · tooltip «Cerrar» | `{() => setAssignmentNotice(null)}` | `assignmentNotice` |  | `testid=assign-docente-warnings-dismiss` | TransversalContextDashboard · l.1412 |
| «[icon X]» · tooltip «Cerrar» | `{() => setReplacementNotice(null)}` | `replacementNotice` |  | `testid=replace-docente-success-dismiss` | TransversalContextDashboard · l.1436 |
| «Asignar» | `{() => openAssignModal(course)}` | `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && canOfferAssign` |  | `testid=open-assign-docente-{course.id}` | TransversalContextDashboard · l.1501 |
| «Cambiar docente» | `{() => openReplaceModal(course)}` | `each Object.entries(coursesByGrade) && each courses && isLocked && canReplaceDocente` |  | `testid=open-replace-docente-{course.id}` | TransversalContextDashboard · l.1540 |
| «Reenviar registros» | `{() => resendRegistros(course.id, activeAssignments[0].docente_id)}` | `each Object.entries(coursesByGrade) && each courses && isLocked && canReplaceDocente` | `{resendingCourses[course.id] === true}` | `testid=resend-registros-{course.id}` | TransversalContextDashboard · l.1550 |
| «[icon X]» | `{closeAssignModal}` | `assignModalOpen` |  | `testid=assign-docente-close` | TransversalContextDashboard · l.1637 |
| «Cancelar» | `{closeAssignModal}` | `assignModalOpen` |  | `testid=assign-docente-cancel` | TransversalContextDashboard · l.1712 |
| «Asignando... / Asignar» | `{handleAssignDocente}` | `assignModalOpen` | `{!selectedDocente \|\| assigning}` | `testid=assign-docente-submit` | TransversalContextDashboard · l.1719 |
| «[icon X]» | `{closeReplaceModal}` | `replaceModalOpen` |  | `testid=replace-docente-close` | TransversalContextDashboard · l.1750 |
| «Cancelar» | `{closeReplaceModal}` | `replaceModalOpen` |  | `testid=replace-docente-cancel` | TransversalContextDashboard · l.1850 |
| «Cambiando... / Cerrar registro y cambiar docente / Cambiar docente» | `{handleReplaceDocente}` | `replaceModalOpen` | `{!selectedReplacement \|\| replacing \|\| (replaceReasonAsked && replaceReason.trim(…}` | `testid=replace-docente-submit` | TransversalContextDashboard · l.1857 |

**Links** (8)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Ir al Panel» | `/dashboard` | `hasPermission === false` |  | TransversalContextDashboard · l.949 |
| «Ir al Panel» |  | `hasPermission === false` |  | TransversalContextDashboard · l.950 |
| «Editar / Completar» | `/school/transversal-context/edit[*]` | `!isReadOnlyViewer` |  | TransversalContextDashboard · l.1128 |
| «Editar / Completar» |  | `!isReadOnlyViewer` |  | TransversalContextDashboard · l.1132 |
| «Ver Plan de Migración» | `/school/migration-plan[*]` | `context` |  | TransversalContextDashboard · l.1169 |
| «Ver Plan de Migración» |  | `context` |  | TransversalContextDashboard · l.1173 |
| «Completar Cuestionario» | `/school/transversal-context/edit[*]` | `!context && !isReadOnlyViewer` |  | TransversalContextDashboard · l.1615 |
| «Completar Cuestionario» |  | `!context && !isReadOnlyViewer` |  | TransversalContextDashboard · l.1619 |

**Fields** (4)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | select |  | «-- Seleccionar escuela --», «(lista) {school.name}» | `!schoolId && !(loadingSchools) && schools.length > 0` |  | TransversalContextDashboard · l.1002 |
| «Seleccionar Docente» | select |  | «-- Seleccionar --», «(lista) {displayName} — {roleLabels} / {displayName}» | `assignModalOpen && !(loadingDocentes) && !(availableDocentes.length === 0)` | `testid=assign-docente-select` | TransversalContextDashboard · l.1670 |
| «Nuevo docente» | select |  | «-- Seleccionar --», «(lista) {displayName} — {roleLabels} / {displayName}» | `replaceModalOpen && !(loadingReplaceCandidates) && !(replaceCandidates.length === 0)` | `testid=replace-docente-select` | TransversalContextDashboard · l.1791 |
| «Motivo del cambio» | textarea | `maxLength={500}` |  | `replaceModalOpen && replaceReasonAsked` | `testid=replace-docente-reason` | TransversalContextDashboard · l.1836 |

**Pop-ups** (2)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| «Asignar Docente» | written in this file | `assignModalOpen` |  | TransversalContextDashboard · l.1631 |
| «Cambiar Docente» | written in this file | `replaceModalOpen` |  | TransversalContextDashboard · l.1744 |

**Toasts** (13)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «Error al cargar el contexto» |  | TransversalContextDashboard · l.361 |
| error | «Error al cargar docentes» |  | openAssignModal · l.497 |
| error | «{message}» | `!response.ok \|\| data.success !== true` | handleAssignDocente · l.555 |
| plain | «{message} Hay advertencias que revisar.» | `warnings.length > 0` | handleAssignDocente · l.568 |
| success | «{message}» | `!(warnings.length > 0)` | handleAssignDocente · l.571 |
| error | «{message}» |  | handleAssignDocente · l.580 |
| success | «{data.message}» | `response.ok && data.success === true` | resendRegistros · l.614 |
| error | «No se pudieron reenviar los registros» | `!(response.ok && data.success === true)` | resendRegistros · l.616 |
| error | «No se pudieron reenviar los registros» |  | resendRegistros · l.620 |
| error | «Error al cargar docentes» |  | openReplaceModal · l.655 |
| error | «{message}» | `!response.ok \|\| data.success !== true` | handleReplaceDocente · l.702 |
| success | «{message}» |  | handleReplaceDocente · l.714 |
| error | «{message}» |  | handleReplaceDocente · l.721 |

**Messages set on the page** (3)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar el contexto» | `throw (shown by whoever catches it)` | `!response.ok` | TransversalContextDashboard · l.349 |
| «Error al cargar docentes» | `throw (shown by whoever catches it)` | `!response.ok` | openAssignModal · l.479 |
| «Error al cargar docentes» | `throw (shown by whoever catches it)` | `!response.ok` | openReplaceModal · l.646 |

**Moves to another page from code** (6)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.191 |
| `/dashboard` | `router.push` | `(!(isAdmin \|\| isConsultor)) && directivoRole?.school_id && parsedQuerySchoolId !== null && parsedQuerySchoolId !== effectiveSchoolId` | checkAuth · l.248 |
| `/login` | `router.push` |  | handleLogout · l.456 |
| `/school/transversal-context` | `router.push` |  | handleBackToSchoolSelection · l.745 |
| `/school/transversal-context?school_id=[*]` | `router.push` | `selectedId` | handleSchoolSelect · l.809 |
| `/school/transversal-context?school_id=[*]` | `router.push` | `selectedId` | handleSchoolSelect · l.965 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `isAdmin = roles.some(r => r.role_type === 'admin')` | checkAuth · l.221 |

**Draws nothing when** (6)

| Condition | Where |
|---|---|
| `!isCurrent()` | TransversalContextDashboard · l.355 |
| `!isCurrent()` | TransversalContextDashboard · l.359 |
| `!schoolId \|\| !hasPermission` | TransversalContextDashboard · l.378 |
| `previousSchoolId === null \|\| previousSchoolId === schoolId` | TransversalContextDashboard · l.422 |
| `!context.courses_per_level \|\| Object.keys(context.courses_per_level).length === 0` | TransversalContextDashboard · l.1242 |
| `isReadOnlyViewer` | TransversalContextDashboard · l.1358 |

**Pieces placed here, with the texts and settings handed to them** (12)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ViaResponsiblesSection` |  | `viaHost && context && schoolId` |  | TransversalContextDashboard · l.764 |
| `ChangeHistorySection` | feature: transversal_context | `contextHistoryHost && context && schoolId && !isReadOnlyViewer` |  | TransversalContextDashboard · l.769 |
| `ChangeHistorySection` | feature: context_responses | `responsesHistoryHost && context && schoolId && !isReadOnlyViewer` |  | TransversalContextDashboard · l.781 |
| `MainLayout` |  | `isNuevo` |  | TransversalContextDashboard · l.847 |
| `ContextoTransversalNuevo` |  | `isNuevo` |  | TransversalContextDashboard · l.859 |
| `MainLayout` |  | `hasPermission === false` |  | TransversalContextDashboard · l.932 |
| `MainLayout` |  | `!schoolId` |  | TransversalContextDashboard · l.970 |
| `ResponsiveFunctionalPageHeader` | title: Contexto Transversal · subtitle: Selecciona una escuela | `!schoolId` |  | TransversalContextDashboard · l.979 |
| `MainLayout` |  |  |  | TransversalContextDashboard · l.1050 |
| `ResponsiveFunctionalPageHeader` | title: Contexto Transversal · subtitle: Mi Escuela |  |  | TransversalContextDashboard · l.1062 |
| `CompletionStatusBadge` |  | `schoolId && Object.keys(completionStatus).length > 0` |  | TransversalContextDashboard · l.1145 |
| `CompletionStatusBadge` |  | `schoolId && Object.keys(completionStatus).length > 0` |  | TransversalContextDashboard · l.1155 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `DOCENTE_ROLE_BADGE_LABELS` | «Docente», «Admin», «Consultor», «Directivo», «Líder generación», «Líder comunidad» | l.48 |
| `estado` | «cargando / denegado / selector / principal» | TransversalContextDashboard · l.797 |

**Other texts written in the code (safety net: not tied to an element by the script)** (8)

| Text | Where |
|---|---|
| «No se pudo completar la asignación del docente» | TransversalContextDashboard · l.552 |
| «Docente asignado correctamente» | TransversalContextDashboard · l.565 |
| «Error al asignar docente» | TransversalContextDashboard · l.578 |
| «Docente cambiado correctamente» | TransversalContextDashboard · l.712 |
| «Error al cambiar docente» | TransversalContextDashboard · l.719 |
| «Complete el cuestionario transversal para configurar su escuela» | TransversalContextDashboard · l.1121 |
| «El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. Como administrador puede completarlo ahora.» | TransversalContextDashboard · l.1611 |
| «Complete el cuestionario transversal para configurar los datos de su escuela y habilitar los registros de transformación.» | TransversalContextDashboard · l.1612 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (19)

| Kind | What | Where |
|---|---|---|
| mark | `testid=access-denied` | TransversalContextDashboard · l.942 |
| mark | `testid=school-picker-hint` | TransversalContextDashboard · l.990 |
| role | `role=status` | TransversalContextDashboard · l.1082 |
| mark | `testid=consultor-read-only-notice` | TransversalContextDashboard · l.1082 |
| role | `role=status` | TransversalContextDashboard · l.1395 |
| mark | `testid=assign-docente-warnings` | TransversalContextDashboard · l.1395 |
| role | `role=status` | TransversalContextDashboard · l.1426 |
| mark | `testid=replace-docente-success` | TransversalContextDashboard · l.1426 |
| mark | `testid=course-card-{course.id}` | TransversalContextDashboard · l.1482 |
| mark | `testid=course-active-assignment-{assignment.id}` | TransversalContextDashboard · l.1516 |
| mark | `testid=course-assignment-locked-{course.id}` | TransversalContextDashboard · l.1531 |
| role | `role=alert` | TransversalContextDashboard · l.1564 |
| mark | `testid=course-assignment-integrity-warning-{course.id}` | TransversalContextDashboard · l.1564 |
| role | `role=alert` | TransversalContextDashboard · l.1693 |
| mark | `testid=assign-docente-error` | TransversalContextDashboard · l.1693 |
| mark | `testid=replace-docente-current` | TransversalContextDashboard · l.1763 |
| role | `role=alert` | TransversalContextDashboard · l.1817 |
| mark | `testid=replace-docente-error` | TransversalContextDashboard · l.1817 |
| address value | `?school_id` | l.1 |

**Values shown from data** (14)

- `{GRADE_LEVEL_LABELS[level as GradeLe…} / {level}` — TransversalContextDashboard · l.1223, when `context && each allQuestions && widgetType === 'grade_levels' && each sortedGradeLevels`
- `{GRADE_LEVEL_LABELS[level as GradeLe…} / {level}` — TransversalContextDashboard · l.1260, when `context && each allQuestions && widgetType === 'courses_per_level' && each sortedGradeLevels`
- `{count}` — TransversalContextDashboard · l.1263, when `context && each allQuestions && widgetType === 'courses_per_level' && each sortedGradeLevels`
- `{assignmentNotice.message}` — TransversalContextDashboard · l.1405, when `assignmentNotice`
- `{w}` — TransversalContextDashboard · l.1408, when `assignmentNotice && each assignmentNotice.warnings`
- `{replacementNotice.message}` — TransversalContextDashboard · l.1434, when `replacementNotice`
- `{course.course_name}` — TransversalContextDashboard · l.1495, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses`
- `{assignment.profiles?.name} / {assignment.docente_id}` — TransversalContextDashboard · l.1521, when `each Object.entries(coursesByGrade) && each courses && activeCount > 0 && each activeAssignments`
- `{selectedCourse?.course_name}` — TransversalContextDashboard · l.1648, when `assignModalOpen`
- `{assignError}` — TransversalContextDashboard · l.1699, when `assignModalOpen && assignError`
- `{w}` — TransversalContextDashboard · l.1703, when `assignModalOpen && assignError && assignErrorWarnings.length > 0 && each assignErrorWarnings`
- `{replaceCourse?.course_name}` — TransversalContextDashboard · l.1761, when `replaceModalOpen`
- `{currentDocenteOf(replaceCourse)?.pr…} / {currentDocenteOf(replaceCourse)?.do…} / —` — TransversalContextDashboard · l.1765, when `replaceModalOpen`
- `{replaceError.message}` — TransversalContextDashboard · l.1827, when `replaceModalOpen && replaceError`

**Other texts on screen** (40)

- «Solo directivos, consultores y administradores pueden acceder al contexto transversal.» — TransversalContextDashboard · l.947, when `hasPermission === false`
- «Como administrador, selecciona una escuela para ver su contexto transversal. / Como consultor, selecciona una escuela para consultar su contexto transversal en modo solo lectura.» — TransversalContextDashboard · l.990, when `!schoolId`
- «No hay escuelas disponibles» — TransversalContextDashboard · l.1016, when `!schoolId && !(loadingSchools) && !(schools.length > 0)`
- «Vista de solo lectura» — TransversalContextDashboard · l.1087, when `isReadOnlyViewer`
- «Como consultor puede consultar el contexto transversal de cualquier escuela registrada, pero no puede editarlo ni asignar o cambiar docentes.» — TransversalContextDashboard · l.1089, when `isReadOnlyViewer`
- «Contexto Estructural» — TransversalContextDashboard · l.1105, when `hasCompleteContext`
- «Última actualización: {new Date(context.updated_at).toLoca…}» — TransversalContextDashboard · l.1106, when `hasCompleteContext`
- «Cuestionario pendiente» — TransversalContextDashboard · l.1115, when `!(hasCompleteContext)`
- «El equipo directivo de esta escuela aún no ha completado el cuestionario transversal / El equipo directivo debe completar el cuestionario transversal; como administrador también puede completarlo / Complete el cuestionario transversal para…» — TransversalContextDashboard · l.1116, when `!(hasCompleteContext)`
- «Contexto Estructural» — TransversalContextDashboard · l.1144, when `schoolId && Object.keys(completionStatus).length > 0`
- «Preguntas de Contexto» — TransversalContextDashboard · l.1154, when `schoolId && Object.keys(completionStatus).length > 0`
- «{context.total_students?.toLocaleStr…} / No especificado» — TransversalContextDashboard · l.1200, when `context && each allQuestions && widgetType === 'total_students'`
- «No hay niveles seleccionados» — TransversalContextDashboard · l.1231, when `context && each allQuestions && widgetType === 'grade_levels' && sortedGradeLevels.length === 0`
- «Año {context.implementation_year_2026} / No especificado» — TransversalContextDashboard · l.1288, when `context && each allQuestions && widgetType === 'implementation_year'`
- «[Incipiente - Primer año de transformación] [En Desarrollo - Segundo año de transformación] [Avanzado - Tercer año de transformación] [Consolidando - Cuarto año de transformación] [Consolidado - Quinto año de transformación]» — TransversalContextDashboard · l.1291, when `context && each allQuestions && widgetType === 'implementation_year'`
- «{context.period_system} / No especificado» — TransversalContextDashboard · l.1316, when `context && each allQuestions && widgetType === 'period_system'`
- «[2 períodos por año académico] [3 períodos por año académico]» — TransversalContextDashboard · l.1319, when `context && each allQuestions && widgetType === 'period_system'`
- «Sí / No» — TransversalContextDashboard · l.1341, when `context && each allQuestions && widgetType === 'programa_inicia'`
- «{context.programa_inicia_hours} horas/año» — TransversalContextDashboard · l.1345, when `context && each allQuestions && widgetType === 'programa_inicia' && context.programa_inicia_completed && context.programa_inicia_hours`
- «Sí / No» — TransversalContextDashboard · l.1372, when `context && each allQuestions && widgetType === 'generic'`
- «Sin respuesta» — TransversalContextDashboard · l.1373, when `context && each allQuestions && widgetType === 'generic' && (value === undefined \|\| value === null \|\| value === '')`
- «Docente asignado con advertencias: {assignmentNotice.courseName}» — TransversalContextDashboard · l.1402, when `assignmentNotice`
- «Docente cambiado: {replacementNotice.courseName}» — TransversalContextDashboard · l.1433, when `replacementNotice`
- «{courseStructure.length} cursos configurados» — TransversalContextDashboard · l.1453, when `courseStructure.length > 0`
- «Este curso ya tiene un docente asignado. El equipo directivo puede cambiarlo con «Cambiar docente»: los registros enviados se mantienen como resultado del curso y uno que ya comenzó se cierra como historial. No es posible desasignar desde esta página.» — TransversalContextDashboard · l.1535, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && isLocked`
- «Estado de asignación inválido» — TransversalContextDashboard · l.1569, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && hasIntegrityConflict`
- «Este curso registra {activeCount} docentes activos y solo debe tener uno. No es posible asignar ni desasignar desde esta página: solicite una resolución administrativa controlada para corregir la asignación de este curso.» — TransversalContextDashboard · l.1570, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && hasIntegrityConflict`
- «El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. No hay contexto que consultar por ahora. / El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. Como administrador puede…» — TransversalContextDashboard · l.1607, when `!context`
- «Asignar docente al curso» — TransversalContextDashboard · l.1648, when `assignModalOpen`
- «No hay docentes disponibles para asignar» — TransversalContextDashboard · l.1659, when `assignModalOpen && !(loadingDocentes) && availableDocentes.length === 0`
- «Todos los docentes ya están asignados o no hay docentes en esta escuela» — TransversalContextDashboard · l.1662, when `assignModalOpen && !(loadingDocentes) && availableDocentes.length === 0`
- «Seleccionar Docente» (label) — TransversalContextDashboard · l.1667, when `assignModalOpen && !(loadingDocentes) && !(availableDocentes.length === 0)`
- «No se pudo completar la asignación» — TransversalContextDashboard · l.1698, when `assignModalOpen && assignError`
- «Curso» — TransversalContextDashboard · l.1761, when `replaceModalOpen`
- «Docente actual:» — TransversalContextDashboard · l.1764, when `replaceModalOpen`
- «Los registros pendientes pasan al nuevo docente en blanco. Un registro ya enviado se mantiene como resultado del curso. Un registro que ya comenzó se cierra y queda como historial, y el nuevo docente empieza uno en blanco; en ese caso se pide el motivo. Las respuestas nunca se transfieren.» — TransversalContextDashboard · l.1770, when `replaceModalOpen`
- «No hay otros docentes disponibles en esta escuela» — TransversalContextDashboard · l.1783, when `replaceModalOpen && !(loadingReplaceCandidates) && replaceCandidates.length === 0`
- «Nuevo docente» (label) — TransversalContextDashboard · l.1788, when `replaceModalOpen && !(loadingReplaceCandidates) && !(replaceCandidates.length === 0)`
- «El registro ya comenzó / No se pudo cambiar el docente» — TransversalContextDashboard · l.1822, when `replaceModalOpen && replaceError`
- «Motivo del cambio» (label) — TransversalContextDashboard · l.1833, when `replaceModalOpen && replaceReasonAsked`

**Reads and writes the database directly:** `table:profiles` (select), `table:schools` (select), `table:user_roles` (select)

### Pieces it uses (each is listed once, under "Pieces" below)

- `components/gestor-nuevo/AvisoCerrable.tsx`
- `components/gestor-nuevo/AyudaFlotante.tsx`
- `components/gestor-nuevo/contexto/AsignarDocenteDialogoNuevo.tsx`
- `components/gestor-nuevo/contexto/CambiarDocenteDialogoNuevo.tsx`
- `components/gestor-nuevo/contexto/ContextoTransversalNuevo.tsx`
- `components/gestor-nuevo/contexto/contextoNuevo.ts`
- `components/layout/FunctionalPageHeader.tsx`
- `components/school/ChangeHistorySection.tsx`
- `components/school/CompletionStatusBadge.tsx`
- `components/school/ViaResponsiblesSection.tsx`
- `components/ui/kit/Badge.tsx`
- `components/ui/kit/Button.tsx`
- `components/ui/kit/Card.tsx`
- `components/ui/kit/Dialog.tsx`
- `components/ui/kit/EmptyState.tsx`
- `components/ui/kit/Field.tsx`
- `components/ui/kit/Loading.tsx`
- `components/ui/kit/Notice.tsx`
- `components/ui/kit/PageHeader.tsx`
- `lib/constants/transversal-context.ts`
- `types/assessment-builder.ts`

### API addresses it calls

| Address | Method | Called from |
|---|---|---|
| `/api/school/change-history` | GET | `components/school/ChangeHistorySection.tsx:102` |
| `/api/school/completion-status` | GET | `pages/school/transversal-context/index.tsx:394` |
| `/api/school/transversal-context` | GET | `pages/school/transversal-context/index.tsx:347` |
| `/api/school/transversal-context/assign-docente` | POST | `pages/school/transversal-context/index.tsx:529`, `pages/school/transversal-context/index.tsx:602` |
| `/api/school/transversal-context/custom-responses` | GET | `pages/school/transversal-context/index.tsx:393` |
| `/api/school/transversal-context/docentes` | GET | `pages/school/transversal-context/index.tsx:472`, `pages/school/transversal-context/index.tsx:640` |
| `/api/school/transversal-context/questions` | GET | `pages/school/transversal-context/index.tsx:383` |
| `/api/school/transversal-context/replace-docente` | POST | `pages/school/transversal-context/index.tsx:682` |
| `/api/school/transversal-context/schools` | GET | `pages/school/transversal-context/index.tsx:304`, `pages/school/transversal-context/index.tsx:735` |
| `/api/school/transversal-context/via-responsibles` | GET, POST | `components/school/ViaResponsiblesSection.tsx:104`, `components/school/ViaResponsiblesSection.tsx:134` |

## Pieces

Components and helpers the screens above draw from. Each is listed once.

### components/assessment-form/AssessmentResponseFormClasico.tsx

Used by: `/docente/assessments/[instanceId]`

**Titles** (3)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «¿Enviar el registro?» | h2 | `confirmSubmitOpen` | AssessmentResponseFormClasico · l.152 |
| «Encontramos un borrador pendiente en este navegador» | h2 | `showRecovery` | AssessmentResponseFormClasico · l.219 |
| «{ENTITY_LABELS.objective} : {objective.name}» | h3 | `objectives.length > 0 && each objectives` | AssessmentResponseFormClasico · l.289 |

**Buttons** (7)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Guardando y volviendo... / Volver a registros» | `{handleBack}` |  | `{leaving}` | `testid=assessment-back-button` | AssessmentResponseFormClasico · l.82 |
| «Guardar» | `{handleManualSave}` | `showSaveButton` | `{saveDisabled}` | `testid=assessment-save-button` | AssessmentResponseFormClasico · l.101 |
| «Enviando... / Enviar» | `{handleSubmit}` | `showSubmitButton` | `{submitDisabled}` | `testid=assessment-submit-button` | AssessmentResponseFormClasico · l.112 |
| «Cancelar» | `{cancelSubmitConfirm}` | `confirmSubmitOpen` |  | `testid=assessment-submit-cancel` | AssessmentResponseFormClasico · l.160 |
| «Sí, enviar» | `{confirmSubmit}` | `confirmSubmitOpen` |  | `testid=assessment-submit-confirm-button` | AssessmentResponseFormClasico · l.168 |
| «Recuperar borrador ( {new Date(draft.savedAt).toLocaleStr…} )» | `{() => recoverDraft(draft.key)}` | `showRecovery && each draftState.recovery` |  | `testid=recover-assessment-draft` | AssessmentResponseFormClasico · l.222 |
| «Descartar borradores y usar las respuestas del servidor» | `{discardRecoveryDrafts}` | `showRecovery` |  | `testid=discard-assessment-drafts` | AssessmentResponseFormClasico · l.227 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| «¿Enviar el registro?» | written in this file | `confirmSubmitOpen` |  | AssessmentResponseFormClasico · l.144 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ResponsiveFunctionalPageHeader` | title: Registro · subtitle: Registro |  |  | AssessmentResponseFormClasico · l.71 |
| `HelpButton` | sectionId: proceso-de-cambio |  |  | AssessmentResponseFormClasico · l.76 |
| `ModuleCard` |  | `objectives.length > 0 && each objectives && each objective.modules` |  | AssessmentResponseFormClasico · l.301 |
| `ModuleCard` |  | `!(objectives.length > 0) && each modules` |  | AssessmentResponseFormClasico · l.324 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (12)

| Kind | What | Where |
|---|---|---|
| mark | `testid=assessment-submit-unavailable` | AssessmentResponseFormClasico · l.132 |
| mark | `testid=assessment-context-summary` | AssessmentResponseFormClasico · l.182 |
| mark | `testid=assessment-context-course` | AssessmentResponseFormClasico · l.188 |
| mark | `testid=assessment-context-grade` | AssessmentResponseFormClasico · l.194 |
| mark | `testid=assessment-context-year` | AssessmentResponseFormClasico · l.200 |
| mark | `testid=assessment-context-generation` | AssessmentResponseFormClasico · l.206 |
| mark | `testid=assessment-context-status` | AssessmentResponseFormClasico · l.212 |
| role | `role=alert` | AssessmentResponseFormClasico · l.218 |
| mark | `testid=assessment-save-status` | AssessmentResponseFormClasico · l.233 |
| mark | `testid=assessment-save-refusal` | AssessmentResponseFormClasico · l.239 |
| role | `role=alert` | AssessmentResponseFormClasico · l.247 |
| role | `role=status` | AssessmentResponseFormClasico · l.269 |

**Values shown from data** (5)

- `{generationLabel}` — AssessmentResponseFormClasico · l.206
- `{statusLabel}` — AssessmentResponseFormClasico · l.212
- `{draftState.saveError}` — AssessmentResponseFormClasico · l.237, when `showSaveStatus && draftState.saveError`
- `{reason}` — AssessmentResponseFormClasico · l.240, when `showSaveStatus && draftState.saveError && saveRefusal && each describeRefusal(saveRefusal)`
- `{objective.description}` — AssessmentResponseFormClasico · l.295, when `objectives.length > 0 && each objectives && objective.description`

**Other texts on screen** (22)

- «Guardando...» — AssessmentResponseFormClasico · l.97, when `saving`
- «Solo el docente responsable puede enviar este registro» (title) — AssessmentResponseFormClasico · l.132, when `showSubmitUnavailable`
- «Sin autorización para enviar» — AssessmentResponseFormClasico · l.137, when `showSubmitUnavailable`
- «Al enviar, el registro queda completado y no podrás modificar tus respuestas. Tus respuestas pendientes se guardarán antes de enviar.» — AssessmentResponseFormClasico · l.156, when `confirmSubmitOpen`
- «Curso» — AssessmentResponseFormClasico · l.187
- «{instance?.courseInfo?.courseName} / Sin curso asignado» — AssessmentResponseFormClasico · l.188
- «Nivel» — AssessmentResponseFormClasico · l.193
- «{gradeLabel} / Sin nivel» — AssessmentResponseFormClasico · l.194
- «Año de transformación» — AssessmentResponseFormClasico · l.199
- «Año {instance.transformationYear} / Sin año» — AssessmentResponseFormClasico · l.200
- «Generación» — AssessmentResponseFormClasico · l.205
- «Estado» — AssessmentResponseFormClasico · l.211
- «Puedes recuperarlo para continuar. Sus respuestas reemplazarán las correspondientes del formulario; las demás se conservarán. Si otra persona o pestaña actualizó el registro, revisa antes de recuperar.» — AssessmentResponseFormClasico · l.220, when `showRecovery`
- «Guardando respuestas… / Cambios pendientes de guardar en el servidor. / Respuestas guardadas en el servidor.» — AssessmentResponseFormClasico · l.234, when `showSaveStatus`
- «Hay un borrador de tus cambios en este navegador para recuperarlos al volver.» — AssessmentResponseFormClasico · l.236, when `showSaveStatus && hasUnsavedChanges && !draftState.storageError`
- «Último guardado: {new Date(draftState.lastSavedAt).to…}» — AssessmentResponseFormClasico · l.243, when `showSaveStatus && draftState.lastSavedAt`
- «No pudimos asegurar el respaldo en este navegador. No cierres la página con cambios pendientes; espera la confirmación del guardado en el servidor.» — AssessmentResponseFormClasico · l.248, when `draftState.storageError`
- «Progreso» — AssessmentResponseFormClasico · l.255
- «{progress.answered} de {progress.total} indicadores ( {progress.percentage} %)» — AssessmentResponseFormClasico · l.256
- «Registro completado» — AssessmentResponseFormClasico · l.272, when `isCompleted`
- «Los informes individuales y del colegio se generarán una vez que todas las personas responsables hayan completado sus registros y los asesores correspondientes hayan aportado su retroalimentación al proceso.» — AssessmentResponseFormClasico · l.275, when `isCompleted`
- «Sin {ENTITY_LABELS.modules.toLowerCase()} en este {ENTITY_LABELS.objective.toLowerCase…}» — AssessmentResponseFormClasico · l.312, when `objectives.length > 0 && each objectives && objective.modules.length === 0`

### components/assessment-form/nuevo/IndicadorNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{indicator.name}» | h4 |  | IndicadorNuevo · l.51 |

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `CoberturaNuevo` |  | `indicator.category === 'cobertura'` |  | IndicadorNuevo · l.56 |
| `FrecuenciaNuevo` |  | `indicator.category === 'frecuencia'` |  | IndicadorNuevo · l.65 |
| `ProfundidadNuevo` |  | `indicator.category === 'profundidad'` |  | IndicadorNuevo · l.81 |
| `TraspasoNuevo` |  | `indicator.category === 'traspaso'` |  | IndicadorNuevo · l.96 |
| `DetalleNuevo` |  | `indicator.category === 'detalle'` |  | IndicadorNuevo · l.105 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=registro-nuevo-indicador-{indicator.id}` | IndicadorNuevo · l.34 |
| mark | `testid=registro-nuevo-respondido` | IndicadorNuevo · l.39 |

**Values shown from data** (3)

- `{indicator.code}` — IndicadorNuevo · l.45, when `indicator.code`
- `{CATEGORY_LABELS[indicator.category]}` — IndicadorNuevo · l.47
- `{indicator.description}` — IndicadorNuevo · l.52, when `indicator.description`

### components/assessment-form/nuevo/PracticaNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{module.name} [No implementada] [{module.description}] {activeIndicators.length} indicador es · {cuenta.answered} de {cuenta.total} respondidos» · aria «{`${expanded ? 'Contraer' : 'Expandir'} ${module.name}`}» | `{onToggle}` |  |  |  | PracticaNuevo · l.41 |

**Pieces placed here, with the texts and settings handed to them** (3)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Badge` |  | `hasCoberturaGate && coberturaValue === false` |  | PracticaNuevo · l.51 |
| `ChevronDown` | aria-hidden: true |  |  | PracticaNuevo · l.58 |
| `IndicadorNuevo` |  | `expanded && each visibleIndicators` |  | PracticaNuevo · l.71 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=registro-nuevo-practica-{module.id}` | PracticaNuevo · l.36 |
| mark | `testid=registro-nuevo-practica-cuenta-{module.id}` | PracticaNuevo · l.54 |

**Values shown from data** (1)

- `{module.instructions}` — PracticaNuevo · l.67, when `expanded && module.instructions`

**Other texts on screen** (1)

- «Esta práctica no se implementa en este establecimiento» — PracticaNuevo · l.81, when `expanded && showGateMessage`

### components/assessment-form/nuevo/RegistroEstadosNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «No pudimos cargar el registro» | h1 |  | RegistroErrorNuevo · l.21 |

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Reintentar carga» | `{onRetry}` |  |  | `testid=retry-assessment-load` | RegistroErrorNuevo · l.25 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `LoadingBlock` | label: Cargando... |  |  | RegistroCargandoNuevo · l.12 |
| `Card` |  |  |  | RegistroErrorNuevo · l.20 |

**Values shown from data** (1)

- `{loadError}` — RegistroErrorNuevo · l.22

**Other texts on screen** (1)

- «Para proteger tus respuestas, el formulario estará disponible cuando podamos recuperarlas.» — RegistroErrorNuevo · l.23

### components/assessment-form/nuevo/RegistroIndiceNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{module.name} No impl. / {answered}/{total}» | `{onGo}` |  |  | `testid=registro-indice-{module.id}` | Fila · l.30 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| scroll | `document.getElementById(idDePractica(moduleId)).scrollIntoView()` | go · l.51 |
| mark | `testid=registro-indice` | RegistroIndiceNuevo · l.56 |

**Values shown from data** (2)

- `{objective.name}` — RegistroIndiceNuevo · l.64, when `objectives.length > 0 && each objectives`, screen size: `hidden lg:grid`
- `{modules.map(fila)}` — RegistroIndiceNuevo · l.69, when `!(objectives.length > 0)`, screen size: `hidden lg:grid`

**Other texts on screen** (2)

- «Índice del registro» (aria-label) — RegistroIndiceNuevo · l.56, screen size: `hidden lg:grid`
- «Sin prácticas» — RegistroIndiceNuevo · l.66, when `objectives.length > 0 && each objectives && objective.modules.length === 0`, screen size: `hidden lg:grid`

### components/assessment-form/nuevo/RegistroNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{ENTITY_LABELS.objective} : {objective.name}» | h2 | `objectives.length > 0 && each objectives` | RegistroNuevo · l.211 |

**Buttons** (6)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Guardando y volviendo... / Volver a registros» | `{salida.onBack}` | `salida` | `{salida.leaving}` | `testid=assessment-back-button` | RegistroNuevo · l.74 |
| «{generation}» | `{() => demo.onGenerationChange(generation)}` | `demo && each (['GT', 'GI'] as GenerationType[])` |  |  | RegistroNuevo · l.121 |
| «Recuperar borrador ( {new Date(draft.savedAt).toLocaleStr…} )» | `{() => borrador.onRecover(draft.key)}` | `borrador?.show && each borrador.recovery` |  | `testid=recover-assessment-draft` | RegistroNuevo · l.175 |
| «Descartar borradores y usar las respuestas del servidor» | `{borrador.onDiscard}` | `borrador?.show` |  | `testid=discard-assessment-drafts` | RegistroNuevo · l.179 |
| «Cancelar» | `{envio.onCancelConfirm}` | `envio` |  | `testid=assessment-submit-cancel` | RegistroNuevo · l.240 |
| «Sí, enviar» | `{envio.onConfirm}` | `envio` |  | `testid=assessment-submit-confirm-button` | RegistroNuevo · l.243 |

**Links** (1)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Volver a Demos» | `/demo/assessments` | `demo` |  | RegistroNuevo · l.82 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Año:» | select |  | «(lista) Año {y}» | `demo` | `id=demo-year (id used by code)` | RegistroNuevo · l.108 |

**Pop-ups** (2)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{envio.confirmOpen}` |  | RegistroNuevo · l.233 |
| `ConfirmDialog` | component | `{salida.pregunta.url != null}` | confirmLabel: Aceptar · cancelLabel: Cancelar | RegistroNuevo · l.257 |

**Pieces placed here, with the texts and settings handed to them** (14)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `PracticaNuevo` |  |  |  | practica · l.32 |
| `RegistroTiraNuevo` |  |  |  | RegistroNuevo · l.45 |
| `RegistroIndiceNuevo` |  |  |  | RegistroNuevo · l.48 |
| `Notice` | tone: error | `guardado?.showSaveStatus && guardado.saveError` | `testid=registro-nuevo-guardado-fallo` | RegistroNuevo · l.58 |
| `ArrowLeft` | aria-hidden: true | `salida` |  | RegistroNuevo · l.75 |
| `ArrowLeft` | aria-hidden: true | `demo` |  | RegistroNuevo · l.86 |
| `PageHeader` |  |  |  | RegistroNuevo · l.91 |
| `HelpButton` | sectionId: proceso-de-cambio | `encabezado.conAyuda` |  | RegistroNuevo · l.94 |
| `Notice` | tone: warning | `demo` |  | RegistroNuevo · l.100 |
| `Badge` |  | `contexto` |  | RegistroNuevo · l.156 |
| `Notice` | tone: success · title: Registro completado | `envio?.isCompleted` | `testid=registro-nuevo-completado` | RegistroNuevo · l.163 |
| `Notice` | tone: warning · title: Encontramos un borrador pendiente en este navegador | `borrador?.show` | `testid=registro-nuevo-borrador` | RegistroNuevo · l.171 |
| `Notice` | tone: warning | `guardado?.storageError` | `testid=registro-nuevo-respaldo` | RegistroNuevo · l.192 |
| `Notice` | tone: neutral | `envio?.soloLectura` | `testid=registro-nuevo-solo-lectura` | RegistroNuevo · l.198 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `LEAVE_WITH_UNSAVED_MESSAGE` | «Tienes respuestas sin guardar en el servidor. Salir puede requerir recuperar el borrador de este navegador. ¿Deseas salir de todos modos?» | l.19 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «Curso» | RegistroNuevo · l.143 |
| «Nivel» | RegistroNuevo · l.144 |
| «Año de transformación» | RegistroNuevo · l.145 |
| «Generación» | RegistroNuevo · l.146 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (6)

| Kind | What | Where |
|---|---|---|
| mark | `testid=registro-nuevo` | RegistroNuevo · l.44 |
| mark | `testid=assessment-save-refusal` | RegistroNuevo · l.61 |
| mark | `testid=assessment-context-summary` | RegistroNuevo · l.138 |
| mark | `testid={testId}` | RegistroNuevo · l.150 |
| mark | `testid=assessment-context-status` | RegistroNuevo · l.155 |
| mark | `id=assessment-submit-confirm-title` | RegistroNuevo · l.236 |

**Values shown from data** (7)

- `{guardado.saveError}` — RegistroNuevo · l.59, when `guardado?.showSaveStatus && guardado.saveError`
- `{reason}` — RegistroNuevo · l.62, when `guardado?.showSaveStatus && guardado.saveError && guardado.saveRefusal && each guardado.describeRefusal(guardado.saveRefusal)`
- `{term}` — RegistroNuevo · l.149, when `contexto && each ([ ['Curso', contexto.curso, 'assessment-context-…`
- `{value}` — RegistroNuevo · l.150, when `contexto && each ([ ['Curso', contexto.curso, 'assessment-context-…`
- `{contexto.estado}` — RegistroNuevo · l.156, when `contexto`
- `{objective.description}` — RegistroNuevo · l.216, when `objectives.length > 0 && each objectives && objective.description`
- `{modules.map(practica)}` — RegistroNuevo · l.227, when `!(objectives.length > 0)`

**Other texts on screen** (11)

- «Hay un borrador de tus cambios en este navegador para recuperarlos al volver.» — RegistroNuevo · l.66, when `guardado?.showSaveStatus && guardado.saveError && guardado.hasUnsavedChanges && !guardado.storageError`
- «MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica.» — RegistroNuevo · l.101, when `demo`
- «Año:» (label) — RegistroNuevo · l.105, when `demo`
- «Estado» — RegistroNuevo · l.154, when `contexto`
- «Los informes individuales y del colegio se generarán una vez que todas las personas responsables hayan completado sus registros y los asesores correspondientes hayan aportado su retroalimentación al proceso.» — RegistroNuevo · l.165, when `envio?.isCompleted`
- «Puedes recuperarlo para continuar. Sus respuestas reemplazarán las correspondientes del formulario; las demás se conservarán. Si otra persona o pestaña actualizó el registro, revisa antes de recuperar.» — RegistroNuevo · l.172, when `borrador?.show`
- «No pudimos asegurar el respaldo en este navegador. No cierres la página con cambios pendientes; espera la confirmación del guardado en el servidor.» — RegistroNuevo · l.193, when `guardado?.storageError`
- «Este registro está archivado: puedes ver las respuestas, pero no modificarlas. / Solo lectura: puedes ver las respuestas, pero no modificarlas.» — RegistroNuevo · l.198, when `envio?.soloLectura`
- «Sin {ENTITY_LABELS.modules.toLowerCase()} en este {ENTITY_LABELS.objective.toLowerCase…}» — RegistroNuevo · l.219, when `objectives.length > 0 && each objectives && objective.modules.length === 0`
- «¿Enviar el registro?» — RegistroNuevo · l.236, when `envio`
- «Al enviar, el registro queda completado y no podrás modificar tus respuestas. Tus respuestas pendientes se guardarán antes de enviar.» — RegistroNuevo · l.250, when `envio`

### components/assessment-form/nuevo/RegistroTiraNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (4)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Guardar» | `{envio.onSave}` | `envio?.showSaveButton` | `{envio.saveDisabled}` | `testid=assessment-save-button` | RegistroTiraNuevo · l.70 |
| «Enviando... / Enviar» | `{envio.onSubmit}` | `envio?.showSubmitButton` | `{envio.submitDisabled}` | `testid=assessment-submit-button` | RegistroTiraNuevo · l.76 |
| «Reiniciar» | `{demo.onReset}` | `demo` |  |  | RegistroTiraNuevo · l.101 |
| «Ver Resultados» | `{demo.onViewResults}` | `demo` | `{progreso.percentage < 100}` |  | RegistroTiraNuevo · l.105 |

**Pieces placed here, with the texts and settings handed to them** (8)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `CheckCircle2` | aria-hidden: true | `demo && full` |  | RegistroTiraNuevo · l.40 |
| `SpinnerMark` |  | `guardado?.showSaveStatus && guardado.saving` |  | RegistroTiraNuevo · l.49 |
| `SpinnerMark` |  | `envio?.saving` |  | RegistroTiraNuevo · l.65 |
| `Save` | aria-hidden: true | `envio?.showSaveButton` |  | RegistroTiraNuevo · l.71 |
| `SpinnerMark` |  | `envio?.showSubmitButton && envio.submitting` |  | RegistroTiraNuevo · l.79 |
| `Send` | aria-hidden: true | `envio?.showSubmitButton && !(envio.submitting)` |  | RegistroTiraNuevo · l.84 |
| `RotateCcw` | aria-hidden: true | `demo` |  | RegistroTiraNuevo · l.102 |
| `BarChart3` | aria-hidden: true | `demo` |  | RegistroTiraNuevo · l.106 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (5)

| Kind | What | Where |
|---|---|---|
| mark | `testid=registro-tira` | RegistroTiraNuevo · l.20 |
| mark | `testid=registro-tira-progreso` | RegistroTiraNuevo · l.27 |
| mark | `testid=assessment-save-status` | RegistroTiraNuevo · l.47 |
| mark | `testid=assessment-submit-unavailable` | RegistroTiraNuevo · l.91 |
| mark | `testid=registro-tira-faltan` | RegistroTiraNuevo · l.114 |

**Other texts on screen** (10)

- «Progreso» — RegistroTiraNuevo · l.26
- «{progreso.answered} de {progreso.total} indicadores ( {progreso.percentage} %)» — RegistroTiraNuevo · l.27
- «Todos los indicadores respondidos» — RegistroTiraNuevo · l.41, when `demo && full`
- «Guardando respuestas… / Cambios pendientes de guardar en el servidor. / Respuestas guardadas en el servidor.» — RegistroTiraNuevo · l.52, when `guardado?.showSaveStatus`
- «Hay un borrador de tus cambios en este navegador para recuperarlos al volver.» — RegistroTiraNuevo · l.56, when `guardado?.showSaveStatus && draftLine`
- «Último guardado: {new Date(guardado.lastSavedAt).toLo…}» — RegistroTiraNuevo · l.57, when `guardado?.showSaveStatus && guardado.lastSavedAt`
- «Guardando...» — RegistroTiraNuevo · l.66, when `envio?.saving`
- «Solo el docente responsable puede enviar este registro» (title) — RegistroTiraNuevo · l.91, when `envio?.showSubmitUnavailable`
- «Sin autorización para enviar» — RegistroTiraNuevo · l.96, when `envio?.showSubmitUnavailable`
- «Para enviar falta 1 indicador por responder. / Para enviar faltan {envio.faltan} indicadores por responder.» — RegistroTiraNuevo · l.114, when `envio?.faltan != null`

### components/assessment-form/nuevo/entradas/CoberturaNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Sí» · aria «{indicatorName ? `Sí: ${indicatorName}` : 'Sí'}» | `{() => onChange(true)}` |  | `{disabled}` |  | CoberturaNuevo · l.21 |
| «No» · aria «{indicatorName ? `No: ${indicatorName}` : 'No'}» | `{() => onChange(false)}` |  | `{disabled}` |  | CoberturaNuevo · l.31 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Check` | aria-hidden: true | `value === true` |  | CoberturaNuevo · l.28 |
| `Check` | aria-hidden: true | `value === false` |  | CoberturaNuevo · l.38 |

### components/assessment-form/nuevo/entradas/DetalleNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «{opt}» | checkbox | disabled: `{disabled}` |  | `each options` | `id=detalle-{indicatorId}-{idx}` | DetalleNuevo · l.42 |

**Other texts on screen** (3)

- «Sin opciones definidas para este indicador.» — DetalleNuevo · l.28, when `options.length === 0`
- «Selecciona todas las que aplican» — DetalleNuevo · l.34
- «{opt}» (label) — DetalleNuevo · l.36, when `each options`

### components/assessment-form/nuevo/entradas/FrecuenciaNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Cantidad de frecuencia» | number | «0» · disabled: `{disabled}` · `min={config?.min ?? 0} max={config?.max} step={config?.step ?? 1}` |  |  | `testid=frecuencia-value-input` | FrecuenciaNuevo · l.58 |
| «Unidad de frecuencia» | select | disabled: `{disabled}` | «(lista) {FREQUENCY_UNIT_LABELS[u]}» |  | `testid=frecuencia-unit-select` | FrecuenciaNuevo · l.80 |

**Other texts on screen** (1)

- «veces por» — FrecuenciaNuevo · l.79

### components/assessment-form/nuevo/entradas/ProfundidadNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{level.value} . {level.label} [{descriptor}]» | `{() => onChange(level.value)}` | `each MATURITY_LEVELS` | `{disabled}` |  | ProfundidadNuevo · l.26 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `NivelMarca` |  | `each MATURITY_LEVELS` |  | ProfundidadNuevo · l.37 |
| `CheckCircle2` | aria-hidden: true | `each MATURITY_LEVELS && isSelected` |  | ProfundidadNuevo · l.45 |

### components/assessment-form/nuevo/entradas/TraspasoNuevo.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Link a carpeta con evidencia» | url | «https://...» · disabled: `{disabled}` |  |  | `id=evidence-link-{indicatorId}` | TraspasoNuevo · l.25 |
| «Mejoras sugeridas» | textarea | «¿Con la experiencia adquirida, qué mejoras sugieres para la implementación de esta práctica?» · disabled: `{disabled}` |  |  | `id=improvement-{indicatorId}` | TraspasoNuevo · l.42 |

**Other texts on screen** (3)

- «Link a carpeta con evidencia» (label) — TraspasoNuevo · l.22
- «El archivo o carpeta enlazada debe ser accesible para cualquier persona con el link» — TraspasoNuevo · l.35
- «Mejoras sugeridas» (label) — TraspasoNuevo · l.39

### components/assessment-form/nuevo/registroNuevoModelo.ts

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Other texts written in the code (safety net: not tied to an element by the script)** (7)

| Text | Where |
|---|---|
| «Registro» | modeloDesdeFormulario · l.118 |
| «Sin curso asignado» | modeloDesdeFormulario · l.158 |
| «Sin nivel» | modeloDesdeFormulario · l.159 |
| «Año {f.instance.transformationYe…}» | modeloDesdeFormulario · l.160 |
| «Sin año» | modeloDesdeFormulario · l.160 |
| «Evaluación» | modeloDemo · l.197 |
| «Evaluación Demo» | modeloDemo · l.198 |

### components/assessment/IndicatorInput.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{indicator.name}» | h4 |  | IndicatorInput · l.52 |

**Pieces placed here, with the texts and settings handed to them** (5)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `CoberturaInput` |  | `indicator.category === 'cobertura'` |  | IndicatorInput · l.61 |
| `FrecuenciaInput` |  | `indicator.category === 'frecuencia'` |  | IndicatorInput · l.70 |
| `ProfundidadInput` |  | `indicator.category === 'profundidad'` |  | IndicatorInput · l.86 |
| `TraspasoInput` |  | `indicator.category === 'traspaso'` |  | IndicatorInput · l.101 |
| `DetalleInput` |  | `indicator.category === 'detalle'` |  | IndicatorInput · l.110 |

**Values shown from data** (3)

- `{indicator.code}` — IndicatorInput · l.44, when `indicator.code`
- `{CATEGORY_LABELS[indicator.category]}` — IndicatorInput · l.48
- `{indicator.description}` — IndicatorInput · l.54, when `indicator.description`

### components/assessment/ModuleCard.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{module.name}» | h3 |  | ModuleCard · l.52 |

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{module.name} [No implementada] [{module.description}] {activeIndicators.length} indicador es» · aria «{`${expanded ? 'Contraer' : 'Expandir'} ${module.name}`}» | `{onToggle}` |  |  |  | ModuleCard · l.44 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `IndicatorInput` |  | `expanded && each visibleIndicators` |  | ModuleCard · l.84 |

**Values shown from data** (1)

- `{module.instructions}` — ModuleCard · l.75, when `expanded && module.instructions`

**Other texts on screen** (1)

- «Esta práctica no se implementa en este establecimiento» — ModuleCard · l.94, when `expanded && showGateMessage`

### components/assessment/inputs/CoberturaInput.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Sí» · aria «{indicatorName ? `Sí: ${indicatorName}` : 'Sí'}» | `{() => onChange(true)}` |  | `{disabled}` |  | CoberturaInput · l.12 |
| «No» · aria «{indicatorName ? `No: ${indicatorName}` : 'No'}» | `{() => onChange(false)}` |  | `{disabled}` |  | CoberturaInput · l.25 |

### components/assessment/inputs/DetalleInput.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «{opt}» | checkbox | disabled: `{disabled}` |  | `each options` | `id=detalle-{indicatorId}-{idx}` | DetalleInput · l.40 |

**Other texts on screen** (3)

- «Sin opciones definidas para este indicador.» — DetalleInput · l.24, when `options.length === 0`
- «Selecciona todas las que aplican» — DetalleInput · l.30
- «{opt}» (label) — DetalleInput · l.32, when `each options`

### components/assessment/inputs/FrecuenciaInput.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Cantidad de frecuencia» | number | «0» · disabled: `{disabled}` · `min={config?.min ?? 0} max={config?.max} step={config?.step ?? 1}` |  |  | `testid=frecuencia-value-input` | FrecuenciaInput · l.72 |
| «Unidad de frecuencia» | select | disabled: `{disabled}` | «(lista) {FREQUENCY_UNIT_LABELS[u]}» |  | `testid=frecuencia-unit-select` | FrecuenciaInput · l.96 |

**Other texts on screen** (1)

- «veces por» — FrecuenciaInput · l.95

### components/assessment/inputs/ProfundidadInput.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{level.value} . {level.label} [{descriptor}]» | `{() => onChange(level.value)}` | `each MATURITY_LEVELS` | `{disabled}` |  | ProfundidadInput · l.33 |

### components/assessment/inputs/TraspasoInput.tsx

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Link a carpeta con evidencia» | url | «https://...» · disabled: `{disabled}` |  |  | `id=evidence-link-{indicatorId}` | TraspasoInput · l.16 |
| «Mejoras sugeridas» | textarea | «¿Con la experiencia adquirida, qué mejoras sugieres para la implementación de esta práctica?» · disabled: `{disabled}` |  |  | `id=improvement-{indicatorId}` | TraspasoInput · l.35 |

**Other texts on screen** (3)

- «Link a carpeta con evidencia» (label) — TraspasoInput · l.13
- «El archivo o carpeta enlazada debe ser accesible para cualquier persona con el link» — TraspasoInput · l.28
- «Mejoras sugeridas» (label) — TraspasoInput · l.32

### components/assessment/results/DetailedResults.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Titles** (3)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Detalle por {ENTITY_LABELS.objective}» | h3 | `objectiveScores && objectiveScores.length > 0` | DetailedResults · l.30 |
| «{objective.objectiveName}» | h4 | `objectiveScores && objectiveScores.length > 0 && each objectiveScores` | DetailedResults · l.40 |
| «Detalle por {ENTITY_LABELS.module}» | h3 |  | DetailedResults · l.76 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ModuleResultCard` |  | `objectiveScores && objectiveScores.length > 0 && each objectiveScores && each objective.modules` |  | DetailedResults · l.59 |
| `ModuleResultCard` |  | `each moduleScores` |  | DetailedResults · l.79 |

**Values shown from data** (2)

- `{Math.round(objective.objectiveScore)} %` — DetailedResults · l.47, when `objectiveScores && objectiveScores.length > 0 && each objectiveScores`
- `{objLevelInfo.label}` — DetailedResults · l.50, when `objectiveScores && objectiveScores.length > 0 && each objectiveScores`

**Other texts on screen** (1)

- «{objective.modules.length} {ENTITY_LABELS.module.toLowerCase()} / {ENTITY_LABELS.modules.toLowerCase()} · Peso: {objective.objectiveWeight} %» — DetailedResults · l.41, when `objectiveScores && objectiveScores.length > 0 && each objectiveScores`

### components/assessment/results/GapAnalysisSection.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Titles** (3)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Análisis de Brechas - Año {transformationYear} Expectativas {generationType}» | h3 |  | GapAnalysisSection · l.19 |
| «Indicadores Críticos ( {gapAnalysis.criticalIndicators.leng…} )» | h4 | `gapAnalysis.criticalIndicators.length > 0` | GapAnalysisSection · l.55 |
| «Indicadores que Requieren Atención ( {gapAnalysis.behindIndicators.length} )» | h4 | `gapAnalysis.criticalIndicators.length === 0 && gapAnalysis.behindIndicators.length > 0` | GapAnalysisSection · l.82 |

**Values shown from data** (6)

- `{gapAnalysis.overallStats.ahead}` — GapAnalysisSection · l.35
- `{gapAnalysis.overallStats.onTrack}` — GapAnalysisSection · l.39
- `{gapAnalysis.overallStats.behind}` — GapAnalysisSection · l.43
- `{gapAnalysis.overallStats.critical}` — GapAnalysisSection · l.47
- `{ci.indicatorCode} :` — GapAnalysisSection · l.63, when `gapAnalysis.criticalIndicators.length > 0 && each gapAnalysis.criticalIndicators.slice(0, 5) && ci.indicatorCode`
- `{bi.indicatorCode} :` — GapAnalysisSection · l.89, when `gapAnalysis.criticalIndicators.length === 0 && gapAnalysis.behindIndicators.length > 0 && each gapAnalysis.behindIndicators.slice(0, 5) && bi.indicatorCode`

**Other texts on screen** (8)

- «Generación Tractor / Generación Innova» (title) — GapAnalysisSection · l.22
- «Adelante» — GapAnalysisSection · l.36
- «En camino» — GapAnalysisSection · l.40
- «Atrasado» — GapAnalysisSection · l.44
- «Crítico» — GapAnalysisSection · l.48
- «(nivel {ci.actualLevel} de {ci.expectedLevel} esperado)» — GapAnalysisSection · l.65, when `gapAnalysis.criticalIndicators.length > 0 && each gapAnalysis.criticalIndicators.slice(0, 5)`
- «...y {gapAnalysis.criticalIndicators.leng…} más» — GapAnalysisSection · l.71, when `gapAnalysis.criticalIndicators.length > 0 && gapAnalysis.criticalIndicators.length > 5`
- «...y {gapAnalysis.behindIndicators.length…} más» — GapAnalysisSection · l.94, when `gapAnalysis.criticalIndicators.length === 0 && gapAnalysis.behindIndicators.length > 0 && gapAnalysis.behindIndicators.length > 5`

### components/assessment/results/ModuleResultCard.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{module.moduleName}» | h4 |  | ModuleResultCard · l.64 |

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{Math.round(module.moduleScore)} % {moduleLevelInfo.label} {module.moduleName} {module.indicators.length} indicador es [[↑ {module.gapStats.ahead}] [→ {module.gapStats.onTrack}] [↓ {module.gapStats.behind}] [⚠ {module.gapStats.critical}]]» | `{() => onToggle(module.moduleId)}` |  |  |  | ModuleResultCard · l.48 |

**Table columns** (5)

| Text | Shown when | Where |
|---|---|---|
| «Indicador» | `isExpanded` | ModuleResultCard · l.106 |
| «Categoría» | `isExpanded` | ModuleResultCard · l.107 |
| «Respuesta» | `isExpanded` | ModuleResultCard · l.108 |
| «Puntuación» | `isExpanded` | ModuleResultCard · l.109 |
| «Estado» | `isExpanded` | ModuleResultCard · l.110 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `formatRawValue()` | «Sí / No» | formatRawValue · l.20 |

**Values shown from data** (5)

- `{indicator.indicatorName}` — ModuleResultCard · l.120, when `isExpanded && each module.indicators`
- `{CATEGORY_LABELS[indicator.category]}` — ModuleResultCard · l.122, when `isExpanded && each module.indicators`
- `{formatRawValue(indicator.rawValue, …}` — ModuleResultCard · l.126, when `isExpanded && each module.indicators`
- `{Math.round(indicator.normalizedScor…} %` — ModuleResultCard · l.130, when `isExpanded && each module.indicators`
- `{gapStyle.icon} {gapStyle.label}` — ModuleResultCard · l.146, when `isExpanded && each module.indicators && gapStyle && indicator.gap?.expectedLevel !== null`

**Other texts on screen** (1)

- «Actual: {indicator.gap?.actualLevel}, Esperado: {indicator.gap?.expectedLevel}» (title) — ModuleResultCard · l.146, when `isExpanded && each module.indicators && gapStyle && indicator.gap?.expectedLevel !== null`

### components/assessment/results/ResultsCharts.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Puntuación por {ENTITY_LABELS.module}» | h3 |  | ResultsCharts · l.41 |
| «Perfil de Competencias» | h3 | `moduleScores.length >= 3` | ResultsCharts · l.64 |

**Charts** (2)

| Chart | Series | Shown when | Where |
|---|---|---|---|
| BarChart | Bar `score` |  | ResultsCharts · l.44 |
| RadarChart | Radar `score` «Puntuación» | `moduleScores.length >= 3` | ResultsCharts · l.67 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `CartesianGrid` | strokeDasharray: 3 3 |  |  | ResultsCharts · l.45 |

### components/assessment/results/StrengthsWeaknesses.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!strongestModule && !weakestModule` | StrengthsWeaknesses · l.13 |

**Values shown from data** (2)

- `{strongestModule}` — StrengthsWeaknesses · l.22, when `strongestModule`
- `{weakestModule}` — StrengthsWeaknesses · l.31, when `weakestModule && weakestModule !== strongestModule`

**Other texts on screen** (2)

- «Fortaleza» — StrengthsWeaknesses · l.21, when `strongestModule`
- «Área de mejora» — StrengthsWeaknesses · l.30, when `weakestModule && weakestModule !== strongestModule`

### components/assessment/results/SummaryCards.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Values shown from data** (4)

- `{Math.round(totalScore)} %` — SummaryCards · l.44
- `{overallLevelLabel}` — SummaryCards · l.47
- `{generationType}` — SummaryCards · l.61
- `{indicatorsAboveExpectation} / {totalIndicators}` — SummaryCards · l.95

**Other texts on screen** (7)

- «Puntuación Total» — SummaryCards · l.41
- «Expectativa Año {transformationYear}» — SummaryCards · l.60
- «Generación Tractor / Generación Innova» (title) — SummaryCards · l.61
- «Cumple / En desarrollo» — SummaryCards · l.80
- «Nivel esperado: {expectedLevelLabel}» — SummaryCards · l.84
- «Indicadores» — SummaryCards · l.92
- «sobre la expectativa» — SummaryCards · l.99

### components/assessment/results/nuevo/ResultadosNuevo.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Titles** (7)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{module.moduleName}» | h4 |  | TarjetaModulo · l.137 |
| «Análisis de Brechas - Año {p.transformationYear} Expectativas {p.generationType}» | h3 | `gapAnalysis` | ResultadosNuevo · l.321 |
| «Puntuación por {ENTITY_LABELS.module}» | h3 |  | ResultadosNuevo · l.386 |
| «Perfil de Competencias» | h3 | `moduleScores.length >= 3` | ResultadosNuevo · l.391 |
| «Detalle por {ENTITY_LABELS.objective}» | h3 | `objectiveScores && objectiveScores.length > 0` | ResultadosNuevo · l.402 |
| «{objective.objectiveName}» | h4 | `objectiveScores && objectiveScores.length > 0 && each objectiveScores` | ResultadosNuevo · l.409 |
| «Detalle por {ENTITY_LABELS.module}» | h3 | `!(objectiveScores && objectiveScores.length > 0)` | ResultadosNuevo · l.438 |

**Buttons** (4)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Volver a registros» |  | `p.docente` |  |  | ResultadosNuevo · l.229 |
| «Volver al instrumento» | `{p.demo.onBack}` | `p.demo` |  |  | ResultadosNuevo · l.242 |
| «Cambiar Año/Generación» | `{p.demo.onChangeYear}` | `p.demo` |  |  | ResultadosNuevo · l.247 |
| «Reiniciar Demo» | `{p.demo.onReset}` | `p.demo` |  |  | ResultadosNuevo · l.251 |

**Pieces placed here, with the texts and settings handed to them** (59)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `LoadingBlock` | label: Cargando... | `cargando` |  | ResultadosEstadoNuevo · l.48 |
| `Card` |  | `!(cargando)` |  | ResultadosEstadoNuevo · l.50 |
| `NivelMarca` |  | `category === 'profundidad' && value !== undefined && value !== null && level` |  | Respuesta · l.118 |
| `TarjetaPlegable` |  |  |  | TarjetaModulo · l.127 |
| `NivelMarca` |  |  |  | TarjetaModulo · l.134 |
| `Badge` | tone: success | `module.gapStats && module.gapStats.ahead > 0` |  | TarjetaModulo · l.144 |
| `Badge` | tone: info | `module.gapStats && module.gapStats.onTrack > 0` |  | TarjetaModulo · l.145 |
| `Badge` | tone: warning | `module.gapStats && module.gapStats.behind > 0` |  | TarjetaModulo · l.146 |
| `Badge` | tone: error | `module.gapStats && module.gapStats.critical > 0` |  | TarjetaModulo · l.147 |
| `Table` |  |  |  | TarjetaModulo · l.155 |
| `TableHead` |  |  |  | TarjetaModulo · l.156 |
| `TableRow` |  |  |  | TarjetaModulo · l.157 |
| `TableHeaderCell` |  |  |  | TarjetaModulo · l.158 |
| `TableHeaderCell` |  |  |  | TarjetaModulo · l.159 |
| `TableHeaderCell` |  |  |  | TarjetaModulo · l.160 |
| `TableHeaderCell` |  |  |  | TarjetaModulo · l.161 |
| `TableHeaderCell` |  |  |  | TarjetaModulo · l.162 |
| `TableBody` |  |  |  | TarjetaModulo · l.165 |
| `TableRow` |  | `each module.indicators` |  | TarjetaModulo · l.169 |
| `TableCell` |  | `each module.indicators` |  | TarjetaModulo · l.170 |
| `TableCell` | label: Categoría | `each module.indicators` |  | TarjetaModulo · l.171 |
| `Badge` | tone: neutral | `each module.indicators` |  | TarjetaModulo · l.172 |
| `TableCell` | label: Respuesta | `each module.indicators` |  | TarjetaModulo · l.176 |
| `TableCell` | label: Puntuación | `each module.indicators` |  | TarjetaModulo · l.179 |
| `Badge` |  | `each module.indicators` |  | TarjetaModulo · l.180 |
| `TableCell` | label: Estado | `each module.indicators` |  | TarjetaModulo · l.184 |
| `Badge` | title: Actual: {indicator.gap?.actualLevel}, Esperado: {indicator.gap?.expectedLevel} | `each module.indicators && gapStyle && indicator.gap?.expectedLevel !== null` |  | TarjetaModulo · l.186 |
| `PageHeader` | title: Resultados |  |  | ResultadosNuevo · l.220 |
| `HelpButton` | sectionId: proceso-de-cambio | `p.docente` |  | ResultadosNuevo · l.224 |
| `ArrowLeft` | aria-hidden: true | `p.docente` |  | ResultadosNuevo · l.230 |
| `Notice` | tone: warning | `p.demo` |  | ResultadosNuevo · l.238 |
| `ArrowLeft` | aria-hidden: true | `p.demo` |  | ResultadosNuevo · l.243 |
| `Calendar` | aria-hidden: true | `p.demo` |  | ResultadosNuevo · l.248 |
| `RotateCcw` | aria-hidden: true | `p.demo` |  | ResultadosNuevo · l.252 |
| `Card` |  |  |  | ResultadosNuevo · l.261 |
| `Award` | aria-hidden: true |  |  | ResultadosNuevo · l.264 |
| `NivelMarca` |  |  |  | ResultadosNuevo · l.267 |
| `Card` |  |  |  | ResultadosNuevo · l.270 |
| `Badge` |  |  |  | ResultadosNuevo · l.274 |
| `Target` | aria-hidden: true |  |  | ResultadosNuevo · l.278 |
| `CheckCircle` | aria-hidden: true | `p.meetsExpectations` |  | ResultadosNuevo · l.282 |
| `AlertTriangle` | aria-hidden: true | `!(p.meetsExpectations)` |  | ResultadosNuevo · l.284 |
| `Card` |  |  |  | ResultadosNuevo · l.291 |
| `BarChart3` | aria-hidden: true |  |  | ResultadosNuevo · l.294 |
| `Notice` | tone: success · title: Fortaleza | `((p.strongestModule \|\| p.weakestModule)) && p.strongestModule` |  | ResultadosNuevo · l.307 |
| `Notice` | tone: warning · title: Área de mejora | `((p.strongestModule \|\| p.weakestModule)) && p.weakestModule && p.weakestModule !== p.strongestModule` |  | ResultadosNuevo · l.312 |
| `Card` |  | `gapAnalysis` |  | ResultadosNuevo · l.320 |
| `Target` | aria-hidden: true | `gapAnalysis` |  | ResultadosNuevo · l.322 |
| `Badge` |  | `gapAnalysis` |  | ResultadosNuevo · l.324 |
| `Badge` |  | `gapAnalysis && each ( [ ['ahead', gapAnalysis.overallStats.ahead, 'Ad…` |  | ResultadosNuevo · l.339 |
| `Notice` | tone: error · title: Indicadores Críticos ({gapAnalysis.criticalIndicat…}) | `gapAnalysis && gapAnalysis.criticalIndicators.length > 0` |  | ResultadosNuevo · l.347 |
| `Notice` | tone: warning · title: Indicadores que Requieren Atención ({gapAnalysis.behindIndicator…}) | `gapAnalysis && gapAnalysis.criticalIndicators.length === 0 && gapAnalysis.behindIndicators.length > 0` |  | ResultadosNuevo · l.366 |
| `Card` |  |  |  | ResultadosNuevo · l.385 |
| `BarrasNuevo` |  |  |  | ResultadosNuevo · l.387 |
| `Card` |  | `moduleScores.length >= 3` |  | ResultadosNuevo · l.390 |
| `RadarNuevo` |  | `moduleScores.length >= 3` |  | ResultadosNuevo · l.392 |
| `ClaveNuevo` | muestra: area | `moduleScores.length >= 3` |  | ResultadosNuevo · l.394 |
| `Card` |  | `objectiveScores && objectiveScores.length > 0 && each objectiveScores` |  | ResultadosNuevo · l.407 |
| `NivelMarca` |  | `objectiveScores && objectiveScores.length > 0 && each objectiveScores` |  | ResultadosNuevo · l.419 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `CRUMBS_RESULTADOS_DOCENTE` | «Gestor de Cambio», «Mis Registros», «Resultados» | l.37 |
| `tonoPuntaje()` | «success / info / warning / error» | tonoPuntaje · l.99 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «Generación Tractor» | tituloGeneracion · l.95 |
| «Generación Innova» | tituloGeneracion · l.95 |
| «Adelante» | ResultadosNuevo · l.331 |
| «Atrasado» | ResultadosNuevo · l.333 |

**Values shown from data** (19)

- `{Math.round(module.moduleScore)} %` — TarjetaModulo · l.133
- `↑ {module.gapStats.ahead}` — TarjetaModulo · l.144, when `module.gapStats && module.gapStats.ahead > 0`
- `→ {module.gapStats.onTrack}` — TarjetaModulo · l.145, when `module.gapStats && module.gapStats.onTrack > 0`
- `↓ {module.gapStats.behind}` — TarjetaModulo · l.146, when `module.gapStats && module.gapStats.behind > 0`
- `⚠ {module.gapStats.critical}` — TarjetaModulo · l.147, when `module.gapStats && module.gapStats.critical > 0`
- `{indicator.indicatorName}` — TarjetaModulo · l.170, when `each module.indicators`
- `{CATEGORY_LABELS[indicator.category]}` — TarjetaModulo · l.172, when `each module.indicators`
- `{Math.round(indicator.normalizedScor…} %` — TarjetaModulo · l.180, when `each module.indicators`
- `{gapStyle.icon} {gapStyle.label}` — TarjetaModulo · l.186, when `each module.indicators && gapStyle && indicator.gap?.expectedLevel !== null`
- `{Math.round(p.totalScore)} %` — ResultadosNuevo · l.266
- `{p.generationType}` — ResultadosNuevo · l.274
- `{p.indicatorsAboveExpectation} / {p.totalIndicators}` — ResultadosNuevo · l.296
- `{p.strongestModule}` — ResultadosNuevo · l.307, when `((p.strongestModule \|\| p.weakestModule)) && p.strongestModule`
- `{p.weakestModule}` — ResultadosNuevo · l.312, when `((p.strongestModule \|\| p.weakestModule)) && p.weakestModule && p.weakestModule !== p.strongestModule`
- `{value}` — ResultadosNuevo · l.338, when `gapAnalysis && each ( [ ['ahead', gapAnalysis.overallStats.ahead, 'Ad…`
- `{label}` — ResultadosNuevo · l.339, when `gapAnalysis && each ( [ ['ahead', gapAnalysis.overallStats.ahead, 'Ad…`
- `{ci.indicatorCode} :` — ResultadosNuevo · l.351, when `gapAnalysis && gapAnalysis.criticalIndicators.length > 0 && each gapAnalysis.criticalIndicators.slice(0, 5) && ci.indicatorCode`
- `{bi.indicatorCode} :` — ResultadosNuevo · l.370, when `gapAnalysis && gapAnalysis.criticalIndicators.length === 0 && gapAnalysis.behindIndicators.length > 0 && each gapAnalysis.behindIndicators.slice(0, 5) && bi.indicatorCode`
- `{Math.round(objective.objectiveScore)} %` — ResultadosNuevo · l.418, when `objectiveScores && objectiveScores.length > 0 && each objectiveScores`

**Other texts on screen** (22)

- «No se encontraron resultados» — ResultadosEstadoNuevo · l.51, when `!(cargando)`
- «{module.indicators.length} indicador es» — TarjetaModulo · l.139
- «Indicador» — TarjetaModulo · l.158
- «Categoría» — TarjetaModulo · l.159
- «Respuesta» — TarjetaModulo · l.160
- «Puntuación» — TarjetaModulo · l.161
- «Estado» — TarjetaModulo · l.162
- «MODO DEMO — Estos resultados son simulados basados en sus respuestas de práctica.» — ResultadosNuevo · l.239, when `p.demo`
- «Puntuación Total» — ResultadosNuevo · l.263
- «Expectativa Año {p.transformationYear}» — ResultadosNuevo · l.273
- «Cumple / En desarrollo» — ResultadosNuevo · l.286
- «Nivel esperado: {p.expectedLevelLabel}» — ResultadosNuevo · l.288
- «Indicadores» — ResultadosNuevo · l.293
- «sobre la expectativa» — ResultadosNuevo · l.299
- «(nivel {ci.actualLevel} de {ci.expectedLevel} esperado)» — ResultadosNuevo · l.353, when `gapAnalysis && gapAnalysis.criticalIndicators.length > 0 && each gapAnalysis.criticalIndicators.slice(0, 5)`
- «...y {gapAnalysis.criticalIndicators.leng…} más» — ResultadosNuevo · l.359, when `gapAnalysis && gapAnalysis.criticalIndicators.length > 0 && gapAnalysis.criticalIndicators.length > 5`
- «...y {gapAnalysis.behindIndicators.length…} más» — ResultadosNuevo · l.375, when `gapAnalysis && gapAnalysis.criticalIndicators.length === 0 && gapAnalysis.behindIndicators.length > 0 && gapAnalysis.behindIndicators.length > 5`
- «Puntuación» — ResultadosNuevo · l.394, when `moduleScores.length >= 3`
- «{objective.modules.length} {ENTITY_LABELS.module.toLowerCase()} / {ENTITY_LABELS.modules.toLowerCase()} · Peso: {objective.objectiveWeight} %» — ResultadosNuevo · l.410, when `objectiveScores && objectiveScores.length > 0 && each objectiveScores`
- «Registro completado el {new Date(p.pie.completedAt).toLocal…}» — ResultadosNuevo · l.455, when `p.pie.tipo === 'docente'`
- «Versión del instrumento: {p.pie.snapshotVersion}» — ResultadosNuevo · l.465, when `p.pie.tipo === 'docente'`
- «Resultados simulados — {new Date().toLocaleDateString('es-C…} — Año {p.pie.year} — {p.pie.genLabel}» — ResultadosNuevo · l.468, when `!(p.pie.tipo === 'docente')`

### components/assessment/results/types.ts

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `GAP_STYLES` | «Adelante», «En camino», «Atrasado», «Crítico» | l.109 |

### components/directivo-results/DirectivoResultsClasico.tsx

Used by: `/directivo/assessments/dashboard`

**Titles** (12)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Selecciona una Escuela» | h2 |  | DirectivoResultsChooserClasico · l.72 |
| «Resultados aún no disponibles» | h3 | `!hasResults && hasUnavailableResults` | DirectivoResultsClasico · l.184 |
| «No hay registros completados» | h3 | `!hasResults && !(hasUnavailableResults)` | DirectivoResultsClasico · l.193 |
| «Promedio por Vía de Transformación» | h3 | `!(!hasResults) && showsOverview` | DirectivoResultsClasico · l.293 |
| «Perfil de Transformación» | h3 | `!(!hasResults) && showsOverview && showsRadar` | DirectivoResultsClasico · l.324 |
| «Detalle por Área» | h3 | `!(!hasResults) && showsOverview` | DirectivoResultsClasico · l.349 |
| «{area.label}» | h4 | `!(!hasResults) && showsOverview && each Object.values(areas)` | DirectivoResultsClasico · l.363 |
| «Cumplimiento de Expectativas» | h3 | `!(!hasResults) && showsCourses && showsCourseSummary` | DirectivoResultsClasico · l.387 |
| «Resumen por Curso» | h3 | `!(!hasResults) && showsCourses && showsCourseSummary` | DirectivoResultsClasico · l.414 |
| «Detalle por Curso» | h3 | `!(!hasResults) && showsCourses` | DirectivoResultsClasico · l.457 |
| «{course.courseName}» | h4 | `!(!hasResults) && showsCourses && each courses` | DirectivoResultsClasico · l.472 |
| «No hay cursos configurados» | h3 | `!(!hasResults) && showsCourses && showsNoCourses` | DirectivoResultsClasico · l.541 |

**Buttons** (5)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{school.name}» | `{() => handleSchoolSelect(school.id)}` | `each schools` |  |  | DirectivoResultsChooserClasico · l.78 |
| «Cambiar colegio» | `{handleChangeSchool}` | `showsChangeSchool` |  | `testid=results-change-school` | DirectivoResultsClasico · l.138 |
| «Actualizar» | `{handleRefresh}` |  | `{refreshDisabled}` |  | DirectivoResultsClasico · l.161 |
| «Vista General» | `{showOverviewTab}` | `!(!hasResults)` |  |  | DirectivoResultsClasico · l.207 |
| «Por Curso» | `{showCoursesTab}` | `!(!hasResults)` |  |  | DirectivoResultsClasico · l.217 |

**Charts** (3)

| Chart | Series | Shown when | Where |
|---|---|---|---|
| BarChart | Bar `score` (slices: one colour per data row) | `!(!hasResults) && showsOverview` | DirectivoResultsClasico · l.298 |
| RadarChart | Radar `score` «Promedio» | `!(!hasResults) && showsOverview && showsRadar` | DirectivoResultsClasico · l.329 |
| PieChart | Pie `value` (slices: one colour per data row) | `!(!hasResults) && showsCourses && showsCourseSummary` | DirectivoResultsClasico · l.392 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `ResponsiveFunctionalPageHeader` | title: Panel de Resultados · subtitle: Selecciona una escuela |  |  | DirectivoResultsChooserClasico · l.64 |
| `ResponsiveFunctionalPageHeader` | title: Panel de Resultados · subtitle: Escuela |  |  | DirectivoResultsClasico · l.132 |
| `CartesianGrid` | strokeDasharray: 3 3 | `!(!hasResults) && showsOverview` |  | DirectivoResultsClasico · l.299 |
| `Pie` | cx: 50% · cy: 50% | `!(!hasResults) && showsCourses && showsCourseSummary` |  | DirectivoResultsClasico · l.393 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `AREA_COLORS` | «rgb(var(--color-serie-1, var(--color-blue-500)))», «rgb(var(--color-serie-2, var(--color-legacy-10b981)))», «rgb(var(--color-serie-3, 245 158 11))», «rgb(var(--color-serie-4, var(--color-legacy-8b5cf6)))», «rgb(var(--color-serie-5, var(--color-legacy-ec4899)))», «rgb(var(--color-serie-1, var(--color-legacy-06b6d4)))», «rgb(var(--color-serie-2, var(--color-legacy-f97316)))» | l.42 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Puntuación ({props.payload.count} registros)» | DirectivoResultsClasico · l.305 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| mark | `testid=results-choose-school` | DirectivoResultsChooserClasico · l.73 |
| mark | `testid=results-unavailable-note` | DirectivoResultsClasico · l.172 |
| mark | `testid=course-unavailable-{course.courseId}` | DirectivoResultsClasico · l.489 |

**Values shown from data** (17)

- `{schoolResults?.transformationYear}` — DirectivoResultsClasico · l.153
- `{Math.round(overall?.avgScore \|\| 0)} %` — DirectivoResultsClasico · l.240, when `!(!hasResults) && showsOverview`
- `{overall?.totalInstances}` — DirectivoResultsClasico · l.258, when `!(!hasResults) && showsOverview`
- `{Object.keys(areas).length}` — DirectivoResultsClasico · l.270, when `!(!hasResults) && showsOverview`
- `{coursesMetExpectations} / {scoredCourses.length}` — DirectivoResultsClasico · l.282, when `!(!hasResults) && showsOverview`
- `{Math.round(area.avgScore)} %` — DirectivoResultsClasico · l.366, when `!(!hasResults) && showsOverview && each Object.values(areas)`
- `{levelInfo.label}` — DirectivoResultsClasico · l.369, when `!(!hasResults) && showsOverview && each Object.values(areas)`
- `{course.courseName}` — DirectivoResultsClasico · l.424, when `!(!hasResults) && showsCourses && showsCourseSummary && each scoredCourses`
- `( {course.gradeLevelLabel} )` — DirectivoResultsClasico · l.425, when `!(!hasResults) && showsCourses && showsCourseSummary && each scoredCourses`
- `{course.generationType}` — DirectivoResultsClasico · l.428, when `!(!hasResults) && showsCourses && showsCourseSummary && each scoredCourses`
- `{Math.round(course.summary.avgScore)} %` — DirectivoResultsClasico · l.440, when `!(!hasResults) && showsCourses && showsCourseSummary && each scoredCourses`
- `{course.generationType}` — DirectivoResultsClasico · l.475, when `!(!hasResults) && showsCourses && each courses`
- `{course.gradeLevelLabel}` — DirectivoResultsClasico · l.486, when `!(!hasResults) && showsCourses && each courses`
- `{Math.round(course.summary.avgScore)} %` — DirectivoResultsClasico · l.494, when `!(!hasResults) && showsCourses && each courses && !(isUnavailableOnly(course))`
- `{levelInfo.label}` — DirectivoResultsClasico · l.497, when `!(!hasResults) && showsCourses && each courses && !(isUnavailableOnly(course))`
- `{areaResult.label}` — DirectivoResultsClasico · l.516, when `showsCourses && each courses && hasAreaBreakdown(course) && each Object.values(course.byArea)`
- `{Math.round(areaResult.totalScore)} %` — DirectivoResultsClasico · l.517, when `showsCourses && each courses && hasAreaBreakdown(course) && each Object.values(course.byArea)`

**Other texts on screen** (20)

- «Elige un colegio para ver sus resultados» — DirectivoResultsChooserClasico · l.74
- «Año de transformación:» — DirectivoResultsClasico · l.153
- «(Nivel esperado: {schoolResults.expectedLevel.label} )» — DirectivoResultsClasico · l.155, when `showsExpectedLevel`
- «Un registro completado aún no tiene resultado disponible y no se incluye en los promedios. / {schoolResults!.unavailableR…} registros completados aún no tienen resultado disponible y no se incluyen en los promedios.» — DirectivoResultsClasico · l.172, when `hasUnavailableResults`
- «Hay registros completados, pero sus resultados todavía no están disponibles.» — DirectivoResultsClasico · l.188, when `!hasResults && hasUnavailableResults`
- «Cuando los docentes completen sus registros, los resultados aparecerán aquí.» — DirectivoResultsClasico · l.197, when `!hasResults && !(hasUnavailableResults)`
- «Promedio General» — DirectivoResultsClasico · l.237, when `!(!hasResults) && showsOverview`
- «{overall?.levelLabel} / Por Comenzar» — DirectivoResultsClasico · l.243, when `!(!hasResults) && showsOverview`
- «Registros» — DirectivoResultsClasico · l.255, when `!(!hasResults) && showsOverview`
- «completados» — DirectivoResultsClasico · l.261, when `!(!hasResults) && showsOverview`
- «Áreas» — DirectivoResultsClasico · l.267, when `!(!hasResults) && showsOverview`
- «evaluadas» — DirectivoResultsClasico · l.273, when `!(!hasResults) && showsOverview`
- «Cumplen Expectativa» — DirectivoResultsClasico · l.279, when `!(!hasResults) && showsOverview`
- «cursos» — DirectivoResultsClasico · l.285, when `!(!hasResults) && showsOverview`
- «{area.count} eval.» — DirectivoResultsClasico · l.364, when `!(!hasResults) && showsOverview && each Object.values(areas)`
- «Generación Tractor / Generación Innova» (title) — DirectivoResultsClasico · l.428, when `!(!hasResults) && showsCourses && showsCourseSummary && each scoredCourses`
- «Generación Tractor / Generación Innova» (title) — DirectivoResultsClasico · l.475, when `!(!hasResults) && showsCourses && each courses`
- «Resultado no disponible» — DirectivoResultsClasico · l.490, when `!(!hasResults) && showsCourses && each courses && isUnavailableOnly(course)`
- «{course.summary.unavailableR…} registro{course.summary.unavailableR…} completado{course.summary.unavailableR…} sin resultado disponible / Sin registros completados» — DirectivoResultsClasico · l.527, when `!(!hasResults) && showsCourses && each courses && hasNoAreaBreakdown(course)`
- «Configure los cursos en el cuestionario transversal para ver resultados por curso.» — DirectivoResultsClasico · l.545, when `!(!hasResults) && showsCourses && showsNoCourses`

### components/directivo-results/nuevo/CursosTablaNuevo.tsx

Used by: `/directivo/assessments/dashboard`

**Pieces placed here, with the texts and settings handed to them** (23)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Table` |  |  | `testid=results-courses-table` | CursosTablaNuevo · l.44 |
| `TableHead` |  |  |  | CursosTablaNuevo · l.45 |
| `TableRow` |  |  |  | CursosTablaNuevo · l.46 |
| `TableHeaderCell` |  |  |  | CursosTablaNuevo · l.47 |
| `TableHeaderCell` |  |  |  | CursosTablaNuevo · l.48 |
| `TableHeaderCell` |  | `each columnas` |  | CursosTablaNuevo · l.50 |
| `TableHeaderCell` |  |  |  | CursosTablaNuevo · l.54 |
| `TableHeaderCell` |  |  |  | CursosTablaNuevo · l.55 |
| `TableHeaderCell` |  |  |  | CursosTablaNuevo · l.56 |
| `TableBody` |  |  |  | CursosTablaNuevo · l.59 |
| `TableRow` |  | `each k.courses` | `testid=results-course-row-{course.courseId}` | CursosTablaNuevo · l.63 |
| `TableCell` |  | `each k.courses` |  | CursosTablaNuevo · l.64 |
| `TableCell` | label: Generación | `each k.courses` |  | CursosTablaNuevo · l.75 |
| `Badge` | tone: neutral · title: Generación Tractor / Generación Innova | `each k.courses` |  | CursosTablaNuevo · l.76 |
| `TableCell` |  | `each k.courses && k.isUnavailableOnly(course)` |  | CursosTablaNuevo · l.81 |
| `TableCell` |  | `each k.courses && !(k.isUnavailableOnly(course)) && sinRegistros(k, course)` |  | CursosTablaNuevo · l.90 |
| `TableCell` |  | `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course)) && each columnas` |  | CursosTablaNuevo · l.98 |
| `TableCell` | label: Promedio | `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course))` |  | CursosTablaNuevo · l.103 |
| `TableCell` | label: Nivel | `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course))` |  | CursosTablaNuevo · l.106 |
| `NivelMarca` |  | `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course))` |  | CursosTablaNuevo · l.107 |
| `TableCell` | label: Expectativa | `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course))` |  | CursosTablaNuevo · l.109 |
| `CheckCircle2` | aria-hidden: true | `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course)) && course.summary.meetsExpectations` |  | CursosTablaNuevo · l.112 |
| `AlertTriangle` | aria-hidden: true | `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course)) && !(course.summary.meetsExpectations)` |  | CursosTablaNuevo · l.117 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=course-unavailable-{course.courseId}` | CursosTablaNuevo · l.83 |

**Values shown from data** (7)

- `{col.label}` — CursosTablaNuevo · l.50, when `each columnas`
- `{course.courseName}` — CursosTablaNuevo · l.65, when `each k.courses`
- `{course.gradeLevelLabel}` — CursosTablaNuevo · l.67, when `each k.courses`
- `{sinResultadoTexto(unavailable)}` — CursosTablaNuevo · l.71, when `each k.courses && !k.isUnavailableOnly(course) && !sinRegistros(k, course) && k.hasNoAreaBreakdown(course)`
- `{course.generationType}` — CursosTablaNuevo · l.76, when `each k.courses`
- `{sinResultadoTexto(unavailable)}` — CursosTablaNuevo · l.86, when `each k.courses && k.isUnavailableOnly(course)`
- `{Math.round(course.summary.a…}%` — CursosTablaNuevo · l.103, when `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course))`

**Other texts on screen** (10)

- «Curso» — CursosTablaNuevo · l.47
- «Generación» — CursosTablaNuevo · l.48
- «Promedio» — CursosTablaNuevo · l.54
- «Nivel» — CursosTablaNuevo · l.55
- «Expectativa» — CursosTablaNuevo · l.56
- «Resultado no disponible» — CursosTablaNuevo · l.84, when `each k.courses && k.isUnavailableOnly(course)`
- «Sin registros completados» — CursosTablaNuevo · l.91, when `each k.courses && !(k.isUnavailableOnly(course)) && sinRegistros(k, course)`
- «{Math.round(r.totalScore)}%» — CursosTablaNuevo · l.99, when `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course)) && each columnas`
- «Cumple» — CursosTablaNuevo · l.113, when `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course)) && course.summary.meetsExpectations`
- «En desarrollo» — CursosTablaNuevo · l.118, when `each k.courses && !(k.isUnavailableOnly(course)) && !(sinRegistros(k, course)) && !(course.summary.meetsExpectations)`

### components/directivo-results/nuevo/DirectivoResultsChooserNuevo.tsx

Used by: `/directivo/assessments/dashboard`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Selecciona una Escuela» | h2 |  | DirectivoResultsChooserNuevo · l.17 |

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{school.name}» | `{() => handleSchoolSelect(school.id)}` | `each schools` |  |  | DirectivoResultsChooserNuevo · l.25 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `PageHeader` | eyebrow: Gestor de Cambio · title: Panel de Resultados · description: Selecciona una escuela |  |  | DirectivoResultsChooserNuevo · l.15 |
| `Card` |  |  |  | DirectivoResultsChooserNuevo · l.16 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=results-choose-school` | DirectivoResultsChooserNuevo · l.20 |

**Other texts on screen** (1)

- «Elige un colegio para ver sus resultados» — DirectivoResultsChooserNuevo · l.21

### components/directivo-results/nuevo/DirectivoResultsNuevo.tsx

Used by: `/directivo/assessments/dashboard`

**Titles** (6)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Promedio por Vía de Transformación» | h3 | `!(!hasResults) && showsOverview` | DirectivoResultsNuevo · l.189 |
| «Perfil de Transformación» | h3 | `!(!hasResults) && showsOverview && showsRadar` | DirectivoResultsNuevo · l.203 |
| «Detalle por Área» | h3 | `!(!hasResults) && showsOverview` | DirectivoResultsNuevo · l.213 |
| «Cumplimiento de Expectativas» | h3 | `!(!hasResults) && showsCourses && showsCourseSummary` | DirectivoResultsNuevo · l.238 |
| «Resumen por Curso» | h3 | `!(!hasResults) && showsCourses && showsCourseSummary` | DirectivoResultsNuevo · l.245 |
| «Detalle por Curso» | h3 | `!(!hasResults) && showsCourses` | DirectivoResultsNuevo · l.271 |

**Buttons** (3)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Actualizar» | `{handleRefresh}` |  | `{refreshDisabled}` |  | DirectivoResultsNuevo · l.91 |
| «Vista General» | `{showOverviewTab}` | `!(!hasResults)` |  |  | DirectivoResultsNuevo · l.138 |
| «Por Curso» | `{showCoursesTab}` | `!(!hasResults)` |  |  | DirectivoResultsNuevo · l.141 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | select |  |  |  | `testid=results-school-select` | ColegioSelect · l.33 |

**Pieces placed here, with the texts and settings handed to them** (32)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Field` | label: Colegio |  |  | ColegioSelect · l.32 |
| `PageHeader` | eyebrow: Gestor de Cambio · title: Panel de Resultados · description: Escuela |  |  | DirectivoResultsNuevo · l.84 |
| `RefreshCw` | aria-hidden: true |  |  | DirectivoResultsNuevo · l.92 |
| `Notice` | tone: warning | `hasUnavailableResults` | `testid=results-unavailable-note` | DirectivoResultsNuevo · l.112 |
| `Card` |  | `!hasResults` |  | DirectivoResultsNuevo · l.120 |
| `EmptyState` | description: Hay registros completados, pero sus resultados todavía no están disponibles. | `!hasResults && hasUnavailableResults` |  | DirectivoResultsNuevo · l.122 |
| `EmptyState` | title: No hay registros completados · description: Cuando los docentes completen sus registros, los resultados aparecerán aquí. | `!hasResults && !(hasUnavailableResults)` |  | DirectivoResultsNuevo · l.128 |
| `CifraNuevo` | etiqueta: Promedio General | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.149 |
| `NivelMarca` | nombre: Por Comenzar | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.156 |
| `CheckCircle2` | aria-hidden: true | `!(!hasResults) && showsOverview && overall?.meetsExpectations` |  | DirectivoResultsNuevo · l.160 |
| `AlertTriangle` | aria-hidden: true | `!(!hasResults) && showsOverview && !(overall?.meetsExpectations)` |  | DirectivoResultsNuevo · l.165 |
| `CifraNuevo` | etiqueta: Registros | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.171 |
| `CifraNuevo` | etiqueta: Áreas | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.174 |
| `CifraNuevo` | etiqueta: Cumplen Expectativa | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.177 |
| `Card` |  | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.188 |
| `BarrasNuevo` |  | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.190 |
| `ClaveNuevo` |  | `!(!hasResults) && showsOverview` |  | DirectivoResultsNuevo · l.199 |
| `Card` |  | `!(!hasResults) && showsOverview && showsRadar` |  | DirectivoResultsNuevo · l.202 |
| `RadarNuevo` |  | `!(!hasResults) && showsOverview && showsRadar` |  | DirectivoResultsNuevo · l.204 |
| `ClaveNuevo` | muestra: area | `!(!hasResults) && showsOverview && showsRadar` |  | DirectivoResultsNuevo · l.206 |
| `Card` |  | `!(!hasResults) && showsOverview && each Object.values(areas)` | `testid=results-area-{area.area}` | DirectivoResultsNuevo · l.218 |
| `NivelMarca` |  | `!(!hasResults) && showsOverview && each Object.values(areas)` |  | DirectivoResultsNuevo · l.224 |
| `Card` |  | `!(!hasResults) && showsCourses && showsCourseSummary` | `testid=results-expectations-summary` | DirectivoResultsNuevo · l.237 |
| `BarraDividida` |  | `!(!hasResults) && showsCourses && showsCourseSummary` |  | DirectivoResultsNuevo · l.239 |
| `Card` |  | `!(!hasResults) && showsCourses && showsCourseSummary` |  | DirectivoResultsNuevo · l.244 |
| `BarrasNuevo` |  | `!(!hasResults) && showsCourses && showsCourseSummary` |  | DirectivoResultsNuevo · l.246 |
| `CheckCircle2` | aria-hidden: true | `showsCourses && showsCourseSummary && each cuentas.conResultado && c.summary.meetsExpectations` |  | DirectivoResultsNuevo · l.258 |
| `AlertTriangle` | aria-hidden: true | `showsCourses && showsCourseSummary && each cuentas.conResultado && !(c.summary.meetsExpectations)` |  | DirectivoResultsNuevo · l.260 |
| `ClaveNuevo` |  | `!(!hasResults) && showsCourses && showsCourseSummary` |  | DirectivoResultsNuevo · l.265 |
| `Card` |  | `!(!hasResults) && showsCourses && showsNoCourses` |  | DirectivoResultsNuevo · l.273 |
| `EmptyState` | title: No hay cursos configurados · description: Configure los cursos en el cuestionario transversal para ver resultados por curso. | `!(!hasResults) && showsCourses && showsNoCourses` |  | DirectivoResultsNuevo · l.274 |
| `CursosTablaNuevo` |  | `!(!hasResults) && showsCourses && !(showsNoCourses)` |  | DirectivoResultsNuevo · l.281 |

**Other texts written in the code (safety net: not tied to an element by the script)** (3)

| Text | Where |
|---|---|
| «{row.score}% · Puntuación ({row.count} registros)» | DirectivoResultsNuevo · l.196 |
| «Generación Tractor» | DirectivoResultsNuevo · l.255 |
| «Generación Innova» | DirectivoResultsNuevo · l.255 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=results-nuevo-body` | DirectivoResultsNuevo · l.99 |
| mark | `testid=results-all-unavailable` | DirectivoResultsNuevo · l.124 |

**Values shown from data** (3)

- `{schoolResults?.transformationYear}` — DirectivoResultsNuevo · l.106
- `{area.label}` — DirectivoResultsNuevo · l.220, when `!(!hasResults) && showsOverview && each Object.values(areas)`
- `{Math.round(area.avgScore)} %` — DirectivoResultsNuevo · l.223, when `!(!hasResults) && showsOverview && each Object.values(areas)`

**Other texts on screen** (14)

- «Año de transformación:» — DirectivoResultsNuevo · l.106
- «(Nivel esperado: {schoolResults.expectedLevel.label} )» — DirectivoResultsNuevo · l.108, when `showsExpectedLevel`
- «Un registro completado aún no tiene resultado disponible y no se incluye en los promedios. / {schoolResults!.unavailableR…} registros completados aún no tienen resultado disponible y no se incluyen en los promedios.» — DirectivoResultsNuevo · l.112, when `hasUnavailableResults`
- «Resultados aún no disponibles» — DirectivoResultsNuevo · l.124, when `!hasResults && hasUnavailableResults`
- «Cumple el nivel esperado» — DirectivoResultsNuevo · l.161, when `!(!hasResults) && showsOverview && overall?.meetsExpectations`
- «Bajo el nivel esperado» — DirectivoResultsNuevo · l.166, when `!(!hasResults) && showsOverview && !(overall?.meetsExpectations)`
- «completados» — DirectivoResultsNuevo · l.172, when `!(!hasResults) && showsOverview`
- «evaluadas» — DirectivoResultsNuevo · l.175, when `!(!hasResults) && showsOverview`
- «cursos» — DirectivoResultsNuevo · l.183, when `!(!hasResults) && showsOverview`
- «Puntuación, de 0 a 100» — DirectivoResultsNuevo · l.199, when `!(!hasResults) && showsOverview`
- «Promedio» — DirectivoResultsNuevo · l.206, when `!(!hasResults) && showsOverview && showsRadar`
- «{area.count} eval.» — DirectivoResultsNuevo · l.221, when `!(!hasResults) && showsOverview && each Object.values(areas)`
- «De {cuentas.conResultado.length} cursos con resultado. Nivel esperado: {schoolResults?.expectedLevel?.label} .» — DirectivoResultsNuevo · l.240, when `!(!hasResults) && showsCourses && showsCourseSummary`
- «Promedio del curso, de 0 a 100» — DirectivoResultsNuevo · l.265, when `!(!hasResults) && showsCourses && showsCourseSummary`

### components/directivo-results/nuevo/ResultadosEstadosNuevo.tsx

Used by: `/directivo/assessments/dashboard`

**Pieces placed here, with the texts and settings handed to them** (3)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `LoadingBlock` | label: Cargando... |  |  | ResultadosCargandoNuevo · l.15 |
| `Card` |  |  |  | ResultadosSinPermisoNuevo · l.27 |
| `EmptyState` | title: No tienes permiso para acceder a esta página |  |  | ResultadosSinPermisoNuevo · l.28 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=results-nuevo-loading` | ResultadosCargandoNuevo · l.14 |
| mark | `testid=results-nuevo-denied` | ResultadosSinPermisoNuevo · l.26 |

### components/gestor-nuevo/AnilloPorcentaje.tsx

Used by: `/school/migration-plan`

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=anillo-porcentaje` | AnilloPorcentaje · l.22 |

**Values shown from data** (1)

- `{porcentaje} %` — AnilloPorcentaje · l.42

### components/gestor-nuevo/AvisoCerrable.tsx

Used by: `/school/transversal-context`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «[icon X]» · tooltip «Cerrar» | `{onCerrar}` |  |  | `testid={cerrarTestId}` | AvisoCerrable · l.35 |

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Notice` |  |  | `testid={testId}` | AvisoCerrable · l.32 |

**Values shown from data** (1)

- `{children}` — AvisoCerrable · l.34

### components/gestor-nuevo/AyudaFlotante.tsx

Used by: `/school/migration-plan`, `/school/transversal-context`

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `!abierta` | AyudaFlotante · l.15 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=ayuda-flotante` | AyudaFlotante · l.17 |

### components/gestor-nuevo/BarraDividida.tsx

Used by: `/directivo/assessments/dashboard`

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `CheckCircle2` | aria-hidden: true |  |  | BarraDividida · l.35 |
| `AlertTriangle` | aria-hidden: true |  |  | BarraDividida · l.41 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=barra-dividida` | BarraDividida · l.12 |

**Values shown from data** (4)

- `{cumplen}` — BarraDividida · l.15, when `cumplen > 0`
- `{enDesarrollo}` — BarraDividida · l.24, when `enDesarrollo > 0`
- `{cumplen}` — BarraDividida · l.37
- `{enDesarrollo}` — BarraDividida · l.43

**Other texts on screen** (2)

- «Cumplen:» — BarraDividida · l.37
- «En desarrollo:» — BarraDividida · l.43

### components/gestor-nuevo/BarrasNuevo.tsx

Used by: `/demo/assessments/[templateId]/results`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]/results`

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| mark | `testid={testId}` | BarrasNuevo · l.25 |
| mark | `testid=barra-fila` | BarrasNuevo · l.32 |
| mark | `testid=barra-largo` | BarrasNuevo · l.40 |

**Values shown from data** (3)

- `{f.nombre}` — BarrasNuevo · l.38, when `each filas`
- `{f.valor}% {f.extra}` — BarrasNuevo · l.47, when `each filas`
- `{x}` — BarrasNuevo · l.57, when `each MARCAS`

### components/gestor-nuevo/CeldaGeneracion.tsx

Used by: `/school/migration-plan`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{genType}» · tooltip «{isLocked ? 'Este nivel es siempre GT' : !canWritePlan ? 'Solo lectura' : `Clic …}» | `{onClick}` |  | `{isLocked \|\| !canWritePlan}` |  | CeldaGeneracion · l.30 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Clic para cambiar a {isGT ? 'GI' : 'GT'}» | CeldaGeneracion · l.36 |

### components/gestor-nuevo/CifraNuevo.tsx

Used by: `/directivo/assessments/dashboard`

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Card` |  |  | `testid={testId}` | CifraNuevo · l.25 |

**Values shown from data** (3)

- `{etiqueta}` — CifraNuevo · l.27
- `{icono}` — CifraNuevo · l.28
- `{valor}` — CifraNuevo · l.32

### components/gestor-nuevo/NivelMarca.tsx

Used by: `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=nivel-marca` | NivelMarca · l.11 |

**Values shown from data** (1)

- `{nombre}` — NivelMarca · l.24, when `nombre !== undefined`

### components/gestor-nuevo/RadarNuevo.tsx

Used by: `/demo/assessments/[templateId]/results`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]/results`

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=radar-nuevo` | RadarNuevo · l.27 |

**Values shown from data** (2)

- `{p.nombre}` — RadarNuevo · l.47, when `each puntos`
- `{Math.round(p.valor)}%` — RadarNuevo · l.50, when `each puntos`

### components/gestor-nuevo/TarjetaPlegable.tsx

Used by: `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]/results`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{cabecera}» | `{onAlternar}` |  |  |  | TarjetaPlegable · l.25 |

**Pieces placed here, with the texts and settings handed to them** (2)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Card` |  |  |  | TarjetaPlegable · l.24 |
| `Flecha` | aria-hidden: true |  |  | TarjetaPlegable · l.31 |

**Values shown from data** (1)

- `{children}` — TarjetaPlegable · l.33, when `abierta`

### components/gestor-nuevo/contexto-editar/contextoEditarClases.ts

Used by: `/school/transversal-context/edit`

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `CRUMBS_CONTEXTO_EDITAR` | «Gestor de Cambio», «Contexto Transversal», «Cuestionario Transversal» | l.13 |
| `E` | «mb-6 {TEXTO}», «grid gap-4», «mb-4 {TEXTO}», «flex gap-3» | l.39 |

### components/gestor-nuevo/contexto/AsignarDocenteDialogoNuevo.tsx

Used by: `/school/transversal-context`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Cancelar» | `{onClose}` |  |  | `testid=assign-docente-cancel` | AsignarDocenteDialogoNuevo · l.48 |
| «Asignando... / Asignar» | `{onSubmit}` |  | `{!selectedDocente \|\| assigning}` | `testid=assign-docente-submit` | AsignarDocenteDialogoNuevo · l.51 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | select |  |  | `!(loadingDocentes) && !(availableDocentes.length === 0)` | `testid=assign-docente-select` | AsignarDocenteDialogoNuevo · l.87 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{open}` | title: Asignar Docente | AsignarDocenteDialogoNuevo · l.41 |

**Pieces placed here, with the texts and settings handed to them** (3)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Spinner` |  | `loadingDocentes` |  | AsignarDocenteDialogoNuevo · l.73 |
| `Field` | label: Seleccionar Docente | `!(loadingDocentes) && !(availableDocentes.length === 0)` |  | AsignarDocenteDialogoNuevo · l.86 |
| `Notice` | tone: error | `assignError` | `testid=assign-docente-error` | AsignarDocenteDialogoNuevo · l.105 |

**Values shown from data** (3)

- `{courseName}` — AsignarDocenteDialogoNuevo · l.68
- `{assignError}` — AsignarDocenteDialogoNuevo · l.107, when `assignError`
- `{w}` — AsignarDocenteDialogoNuevo · l.111, when `assignError && assignErrorWarnings.length > 0 && each assignErrorWarnings`

**Other texts on screen** (4)

- «Asignar docente al curso» — AsignarDocenteDialogoNuevo · l.68
- «No hay docentes disponibles para asignar» — AsignarDocenteDialogoNuevo · l.79, when `!(loadingDocentes) && availableDocentes.length === 0`
- «Todos los docentes ya están asignados o no hay docentes en esta escuela» — AsignarDocenteDialogoNuevo · l.82, when `!(loadingDocentes) && availableDocentes.length === 0`
- «No se pudo completar la asignación» — AsignarDocenteDialogoNuevo · l.106, when `assignError`

### components/gestor-nuevo/contexto/CambiarDocenteDialogoNuevo.tsx

Used by: `/school/transversal-context`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Cancelar» | `{onClose}` |  |  | `testid=replace-docente-cancel` | CambiarDocenteDialogoNuevo · l.54 |
| «Cambiando... / Cerrar registro y cambiar docente / Cambiar docente» | `{onSubmit}` |  | `{!selectedReplacement \|\| replacing \|\| (replaceReasonAsked && replaceReason.trim(…}` | `testid=replace-docente-submit` | CambiarDocenteDialogoNuevo · l.57 |

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | select |  |  | `!(loadingCandidates) && !(candidates.length === 0)` | `testid=replace-docente-select` | CambiarDocenteDialogoNuevo · l.106 |
| «Motivo del cambio» | textarea | `maxLength={500}` |  | `replaceReasonAsked` | `testid=replace-docente-reason` | CambiarDocenteDialogoNuevo · l.143 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{open}` | title: Cambiar Docente | CambiarDocenteDialogoNuevo · l.47 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Spinner` |  | `loadingCandidates` |  | CambiarDocenteDialogoNuevo · l.95 |
| `Field` | label: Nuevo docente | `!(loadingCandidates) && !(candidates.length === 0)` |  | CambiarDocenteDialogoNuevo · l.105 |
| `Notice` | tone: error | `replaceError` | `testid=replace-docente-error` | CambiarDocenteDialogoNuevo · l.131 |
| `Field` | label: Motivo del cambio | `replaceReasonAsked` |  | CambiarDocenteDialogoNuevo · l.142 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=replace-docente-current` | CambiarDocenteDialogoNuevo · l.82 |

**Values shown from data** (3)

- `{courseName}` — CambiarDocenteDialogoNuevo · l.80
- `{currentDocenteName}` — CambiarDocenteDialogoNuevo · l.84
- `{replaceError.message}` — CambiarDocenteDialogoNuevo · l.137, when `replaceError`

**Other texts on screen** (5)

- «Curso» — CambiarDocenteDialogoNuevo · l.80
- «Docente actual:» — CambiarDocenteDialogoNuevo · l.83
- «Los registros pendientes pasan al nuevo docente en blanco. Un registro ya enviado se mantiene como resultado del curso. Un registro que ya comenzó se cierra y queda como historial, y el nuevo docente empieza uno en blanco; en ese caso se pide el motivo. Las respuestas nunca se transfieren.» — CambiarDocenteDialogoNuevo · l.88
- «No hay otros docentes disponibles en esta escuela» — CambiarDocenteDialogoNuevo · l.101, when `!(loadingCandidates) && candidates.length === 0`
- «El registro ya comenzó / No se pudo cambiar el docente» — CambiarDocenteDialogoNuevo · l.132, when `replaceError`

### components/gestor-nuevo/contexto/ContextoTransversalNuevo.tsx

Used by: `/school/transversal-context`

**Titles** (4)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{question}» | h3 |  | Respuesta · l.128 |
| «Acceso Denegado» | h1 | `estado === 'denegado'` | ContextoTransversalNuevo · l.186 |
| «Selecciona una escuela» | h3 | `estado === 'selector'` | ContextoTransversalNuevo · l.208 |
| «{GRADE_LEVEL_LABELS[gradeLevel as Gr…} / {gradeLevel}» | h4 | `courseStructure.length > 0 && each Object.entries(coursesByGrade)` | ContextoTransversalNuevo · l.522 |

**Buttons** (8)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Ir al Panel» |  | `estado === 'denegado'` |  |  | ContextoTransversalNuevo · l.192 |
| «Volver a Selección de Escuelas» | `{onBackToSchoolSelection}` | `canSelectSchool` |  |  | ContextoTransversalNuevo · l.254 |
| «Editar / Completar» |  | `!isReadOnlyViewer` |  |  | ContextoTransversalNuevo · l.301 |
| «Ver Plan de Migración» |  | `context` |  |  | ContextoTransversalNuevo · l.337 |
| «Asignar» | `{() => openAssignModal(course)}` | `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && canOfferAssign` |  | `testid=open-assign-docente-{course.id}` | ContextoTransversalNuevo · l.556 |
| «Cambiar docente» | `{() => openReplaceModal(course)}` | `each Object.entries(coursesByGrade) && each courses && isLocked && canReplaceDocente` |  | `testid=open-replace-docente-{course.id}` | ContextoTransversalNuevo · l.596 |
| «Reenviar registros» | `{() => resendRegistros(course.id, activeAssignments[0].docente_id)}` | `each Object.entries(coursesByGrade) && each courses && isLocked && canReplaceDocente` | `{resendingCourses[course.id] === true}` | `testid=resend-registros-{course.id}` | ContextoTransversalNuevo · l.607 |
| «Completar Cuestionario» |  | `!context && !isReadOnlyViewer` |  |  | ContextoTransversalNuevo · l.668 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | select |  |  | `estado === 'selector' && !(loadingSchools) && schools.length > 0` |  | ContextoTransversalNuevo · l.223 |

**Pop-ups** (2)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `AsignarDocenteDialogoNuevo` | component | `{props.assignModalOpen}` |  | ContextoTransversalNuevo · l.679 |
| `CambiarDocenteDialogoNuevo` | component | `{props.replaceModalOpen}` |  | ContextoTransversalNuevo · l.693 |

**Draws nothing when** (2)

| Condition | Where |
|---|---|
| `!context.courses_per_level \|\| Object.keys(context.courses_per_level).length === 0` | ContextoTransversalNuevo · l.379 |
| `isReadOnlyViewer` | ContextoTransversalNuevo · l.451 |

**Pieces placed here, with the texts and settings handed to them** (22)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Card` |  |  |  | Respuesta · l.122 |
| `CardBody` |  |  |  | Respuesta · l.123 |
| `Spinner` |  | `estado === 'cargando'` |  | ContextoTransversalNuevo · l.176 |
| `PageHeader` | title: Contexto Transversal · description: Selecciona una escuela | `estado === 'selector'` |  | ContextoTransversalNuevo · l.204 |
| `Card` |  | `estado === 'selector'` |  | ContextoTransversalNuevo · l.205 |
| `CardBody` |  | `estado === 'selector'` |  | ContextoTransversalNuevo · l.206 |
| `Spinner` |  | `estado === 'selector' && loadingSchools` |  | ContextoTransversalNuevo · l.219 |
| `PageHeader` | title: Contexto Transversal · description: Mi Escuela |  |  | ContextoTransversalNuevo · l.250 |
| `Notice` | tone: neutral | `isReadOnlyViewer` | `testid=consultor-read-only-notice` | ContextoTransversalNuevo · l.263 |
| `Card` |  |  |  | ContextoTransversalNuevo · l.273 |
| `CardBody` |  |  |  | ContextoTransversalNuevo · l.274 |
| `CompletionStatusBadge` |  | `schoolId && Object.keys(completionStatus).length > 0` |  | ContextoTransversalNuevo · l.314 |
| `CompletionStatusBadge` |  | `schoolId && Object.keys(completionStatus).length > 0` |  | ContextoTransversalNuevo · l.324 |
| `AvisoCerrable` | tone: warning · cerrarTestId: assign-docente-warnings-dismiss | `assignmentNotice` | `testid=assign-docente-warnings` | ContextoTransversalNuevo · l.477 |
| `AvisoCerrable` | tone: success · cerrarTestId: replace-docente-success-dismiss | `replacementNotice` | `testid=replace-docente-success` | ContextoTransversalNuevo · l.496 |
| `Card` |  | `courseStructure.length > 0` |  | ContextoTransversalNuevo · l.509 |
| `CardHeader` |  | `courseStructure.length > 0` |  | ContextoTransversalNuevo · l.510 |
| `CardTitle` |  | `courseStructure.length > 0` |  | ContextoTransversalNuevo · l.512 |
| `Card` |  | `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses` | `testid=course-card-{course.id}` | ContextoTransversalNuevo · l.536 |
| `Notice` | tone: error | `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && hasIntegrityConflict` | `testid=course-assignment-integrity-warning-{course.id}` | ContextoTransversalNuevo · l.623 |
| `Card` |  | `!context` |  | ContextoTransversalNuevo · l.655 |
| `EmptyState` | title: Escuela sin configurar / Configure su escuela · description: El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. No hay contexto que consultar por ahora. / El equipo directivo de esta escuela aún no ha completado el cuestionario transversal. Como administrador puede completarlo ahora. / Complete el cuestionario transversal para configurar los datos de su escuela y habilitar los registros de transformación. | `!context` |  | ContextoTransversalNuevo · l.656 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Complete el cuestionario transversal para configurar su escuela» | ContextoTransversalNuevo · l.295 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (4)

| Kind | What | Where |
|---|---|---|
| mark | `testid=access-denied` | ContextoTransversalNuevo · l.185 |
| mark | `testid=school-picker-hint` | ContextoTransversalNuevo · l.211 |
| mark | `testid=course-active-assignment-{assignment.id}` | ContextoTransversalNuevo · l.571 |
| mark | `testid=course-assignment-locked-{course.id}` | ContextoTransversalNuevo · l.586 |

**Values shown from data** (8)

- `{GRADE_LEVEL_LABELS[level as GradeLe…} / {level}` — ContextoTransversalNuevo · l.366, when `context && each allQuestions && widgetType === 'grade_levels' && each sortedGradeLevels`
- `{GRADE_LEVEL_LABELS[level as GradeLe…} / {level}` — ContextoTransversalNuevo · l.389, when `context && each allQuestions && widgetType === 'courses_per_level' && each sortedGradeLevels`
- `{count}` — ContextoTransversalNuevo · l.392, when `context && each allQuestions && widgetType === 'courses_per_level' && each sortedGradeLevels`
- `{assignmentNotice.message}` — ContextoTransversalNuevo · l.486, when `assignmentNotice`
- `{w}` — ContextoTransversalNuevo · l.489, when `assignmentNotice && each assignmentNotice.warnings`
- `{replacementNotice.message}` — ContextoTransversalNuevo · l.503, when `replacementNotice`
- `{course.course_name}` — ContextoTransversalNuevo · l.551, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses`
- `{assignment.profiles?.name} / {assignment.docente_id}` — ContextoTransversalNuevo · l.576, when `each Object.entries(coursesByGrade) && each courses && activeCount > 0 && each activeAssignments`

**Other texts on screen** (29)

- «Solo directivos, consultores y administradores pueden acceder al contexto transversal.» — ContextoTransversalNuevo · l.190, when `estado === 'denegado'`
- «Como administrador, selecciona una escuela para ver su contexto transversal. / Como consultor, selecciona una escuela para consultar su contexto transversal en modo solo lectura.» — ContextoTransversalNuevo · l.211, when `estado === 'selector'`
- «No hay escuelas disponibles» — ContextoTransversalNuevo · l.233, when `estado === 'selector' && !(loadingSchools) && !(schools.length > 0)`
- «Vista de solo lectura» — ContextoTransversalNuevo · l.264, when `isReadOnlyViewer`
- «Como consultor puede consultar el contexto transversal de cualquier escuela registrada, pero no puede editarlo ni asignar o cambiar docentes.» — ContextoTransversalNuevo · l.266, when `isReadOnlyViewer`
- «Contexto Estructural» — ContextoTransversalNuevo · l.279, when `hasCompleteContext`
- «Última actualización: {new Date(context.updated_at).toLoca…}» — ContextoTransversalNuevo · l.280, when `hasCompleteContext`
- «Cuestionario pendiente» — ContextoTransversalNuevo · l.289, when `!(hasCompleteContext)`
- «El equipo directivo de esta escuela aún no ha completado el cuestionario transversal / El equipo directivo debe completar el cuestionario transversal; como administrador también puede completarlo / Complete el cuestionario transversal para…» — ContextoTransversalNuevo · l.290, when `!(hasCompleteContext)`
- «Contexto Estructural» — ContextoTransversalNuevo · l.313, when `schoolId && Object.keys(completionStatus).length > 0`
- «Preguntas de Contexto» — ContextoTransversalNuevo · l.323, when `schoolId && Object.keys(completionStatus).length > 0`
- «{context.total_students?.toLocaleStr…} / No especificado» — ContextoTransversalNuevo · l.354, when `context && each allQuestions && widgetType === 'total_students'`
- «seleccionados)» — ContextoTransversalNuevo · l.363, when `context && each allQuestions && widgetType === 'grade_levels'`
- «No hay niveles seleccionados» — ContextoTransversalNuevo · l.371, when `context && each allQuestions && widgetType === 'grade_levels' && sortedGradeLevels.length === 0`
- «Año {context.implementation_year_2026} / No especificado» — ContextoTransversalNuevo · l.406, when `context && each allQuestions && widgetType === 'implementation_year'`
- «[Incipiente - Primer año de transformación] [En Desarrollo - Segundo año de transformación] [Avanzado - Tercer año de transformación] [Consolidando - Cuarto año de transformación] [Consolidado - Quinto año de transformación]» — ContextoTransversalNuevo · l.409, when `context && each allQuestions && widgetType === 'implementation_year'`
- «{context.period_system} / No especificado» — ContextoTransversalNuevo · l.423, when `context && each allQuestions && widgetType === 'period_system'`
- «[2 períodos por año académico] [3 períodos por año académico]» — ContextoTransversalNuevo · l.426, when `context && each allQuestions && widgetType === 'period_system'`
- «Sí / No» — ContextoTransversalNuevo · l.437, when `context && each allQuestions && widgetType === 'programa_inicia'`
- «{context.programa_inicia_hours} horas/año» — ContextoTransversalNuevo · l.441, when `context && each allQuestions && widgetType === 'programa_inicia' && context.programa_inicia_completed && context.programa_inicia_hours`
- «Sí / No» — ContextoTransversalNuevo · l.457, when `context && each allQuestions && widgetType === 'generic'`
- «Sin respuesta» — ContextoTransversalNuevo · l.458, when `context && each allQuestions && widgetType === 'generic' && (value === undefined \|\| value === null \|\| value === '')`
- «Docente asignado con advertencias: {assignmentNotice.courseName}» — ContextoTransversalNuevo · l.483, when `assignmentNotice`
- «Docente cambiado: {replacementNotice.courseName}» — ContextoTransversalNuevo · l.502, when `replacementNotice`
- «Estructura de Cursos» — ContextoTransversalNuevo · l.512, when `courseStructure.length > 0`
- «{courseStructure.length} cursos configurados» — ContextoTransversalNuevo · l.513, when `courseStructure.length > 0`
- «Este curso ya tiene un docente asignado. El equipo directivo puede cambiarlo con «Cambiar docente»: los registros enviados se mantienen como resultado del curso y uno que ya comenzó se cierra como historial. No es posible desasignar desde esta página.» — ContextoTransversalNuevo · l.590, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && isLocked`
- «Estado de asignación inválido» — ContextoTransversalNuevo · l.624, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && hasIntegrityConflict`
- «Este curso registra {activeCount} docentes activos y solo debe tener uno. No es posible asignar ni desasignar desde esta página: solicite una resolución administrativa controlada para corregir la asignación de este curso.» — ContextoTransversalNuevo · l.625, when `courseStructure.length > 0 && each Object.entries(coursesByGrade) && each courses && hasIntegrityConflict`

### components/gestor-nuevo/contexto/contextoNuevo.ts

Used by: `/school/transversal-context`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `CRUMBS_CONTEXTO` | «Gestor de Cambio», «Contexto Transversal» | l.8 |

### components/gestor-nuevo/demo/DemosNuevo.tsx

Used by: `/demo/assessments`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{demo.name}» | h3 | `!(loading) && !(demos.length === 0) && each demos` | DemosNuevo · l.54 |

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Iniciar Demo» |  | `!(loading) && !(demos.length === 0) && each demos` |  |  | DemosNuevo · l.63 |

**Pieces placed here, with the texts and settings handed to them** (9)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `LoadingBlock` | label: Cargando... |  |  | DemosCargandoNuevo · l.24 |
| `PageHeader` | title: Demos Disponibles · description: Instrumentos de evaluación en modo de práctica |  |  | DemosNuevo · l.32 |
| `Notice` | tone: warning |  |  | DemosNuevo · l.34 |
| `LoadingBlock` | label: Cargando demos... | `loading` |  | DemosNuevo · l.39 |
| `Card` |  | `!(loading) && demos.length === 0` |  | DemosNuevo · l.41 |
| `EmptyState` | title: No tienes demos asignados · description: Contacta a un administrador para solicitar acceso a demos de instrumentos. | `!(loading) && demos.length === 0` |  | DemosNuevo · l.42 |
| `Card` |  | `!(loading) && !(demos.length === 0) && each demos` |  | DemosNuevo · l.51 |
| `Badge` | tone: neutral | `!(loading) && !(demos.length === 0) && each demos` |  | DemosNuevo · l.58 |
| `Play` | aria-hidden: true | `!(loading) && !(demos.length === 0) && each demos` |  | DemosNuevo · l.64 |

**Values shown from data** (2)

- `{demo.areaLabel}` — DemosNuevo · l.58, when `!(loading) && !(demos.length === 0) && each demos`
- `{demo.description}` — DemosNuevo · l.60, when `!(loading) && !(demos.length === 0) && each demos && demo.description`

**Other texts on screen** (2)

- «MODO DEMO — Las respuestas no se guardan. Este es un entorno de práctica para conocer los instrumentos.» — DemosNuevo · l.35
- «v {demo.version}» — DemosNuevo · l.55, when `!(loading) && !(demos.length === 0) && each demos`

### components/gestor-nuevo/docente/MisRegistrosNuevo.tsx

Used by: `/docente/assessments`

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{title}» | h2 |  | Seccion · l.37 |
| «{assessment.templateName}» | h3 |  | TarjetaRegistro · l.65 |

**Buttons** (3)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Ver Resultados» |  | `isCompleted` |  |  | TarjetaRegistro · l.119 |
| «Ver registro» |  | `!(isCompleted) && isArchived` |  |  | TarjetaRegistro · l.124 |
| «Continuar» |  | `!(isCompleted) && !(isArchived)` |  |  | TarjetaRegistro · l.129 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Filtrar por estado» | select |  |  |  | `testid=assessment-status-filter` | MisRegistrosNuevo · l.153 |

**Pieces placed here, with the texts and settings handed to them** (19)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `LoadingBlock` | label: Cargando... |  |  | MisRegistrosCargandoNuevo · l.29 |
| `Card` |  |  |  | TarjetaRegistro · l.62 |
| `Badge` |  |  |  | TarjetaRegistro · l.69 |
| `Badge` |  | `assessment.generationType` |  | TarjetaRegistro · l.74 |
| `Badge` | tone: warning | `isNewerVersion` |  | TarjetaRegistro · l.79 |
| `RefreshCw` | aria-hidden: true | `isNewerVersion` |  | TarjetaRegistro · l.80 |
| `RefreshCw` | aria-hidden: true | `isNewerVersion` |  | TarjetaRegistro · l.88 |
| `BarChart3` | aria-hidden: true | `isCompleted` |  | TarjetaRegistro · l.120 |
| `Eye` | aria-hidden: true | `!(isCompleted) && isArchived` |  | TarjetaRegistro · l.125 |
| `ChevronRight` | aria-hidden: true | `!(isCompleted) && !(isArchived)` |  | TarjetaRegistro · l.131 |
| `PageHeader` | title: Mis Registros · description: {assessments.length} registro{assessments.length !== 1 ? …} asignado{assessments.length !== 1 ? …} |  |  | MisRegistrosNuevo · l.144 |
| `HelpButton` | sectionId: proceso-de-cambio |  |  | MisRegistrosNuevo · l.148 |
| `Filter` | aria-hidden: true |  |  | MisRegistrosNuevo · l.152 |
| `LoadingBlock` | label: Cargando registros... | `p.loading` |  | MisRegistrosNuevo · l.169 |
| `Card` |  | `!(p.loading) && assessments.length === 0` |  | MisRegistrosNuevo · l.171 |
| `EmptyState` | title: No hay registros asignados · description: Cuando te asignen registros, aparecerán aquí. | `!(p.loading) && assessments.length === 0` |  | MisRegistrosNuevo · l.172 |
| `Seccion` | title: Por Completar ({p.pendingAssessments.length}) | `!(p.loading) && !(assessments.length === 0) && p.pendingAssessments.length > 0` |  | MisRegistrosNuevo · l.181 |
| `Seccion` | title: Completados ({p.completedAssessments.leng…}) | `!(p.loading) && !(assessments.length === 0) && p.completedAssessments.length > 0` |  | MisRegistrosNuevo · l.184 |
| `Seccion` | title: Archivados ({p.archivedAssessments.length}) | `!(p.loading) && !(assessments.length === 0) && p.archivedAssessments.length > 0` |  | MisRegistrosNuevo · l.187 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| mark | `testid=assessment-card-course-{assessment.id}` | TarjetaRegistro · l.100 |

**Values shown from data** (4)

- `{statusConfig.icon} {statusConfig.label}` — TarjetaRegistro · l.69
- `{assessment.generationType}` — TarjetaRegistro · l.74, when `assessment.generationType`
- `{AREA_LABELS[assessment.templateArea]}` — TarjetaRegistro · l.98
- `{[ assessment.gradeLevel ? (GRADE_LE…}` — TarjetaRegistro · l.100, when `(assessment.gradeLevel \|\| assessment.courseName)`

**Other texts on screen** (7)

- «v {assessment.templateVersion}» — TarjetaRegistro · l.68
- «Actualizado» — TarjetaRegistro · l.81, when `isNewerVersion`
- «Nueva versión — el instrumento fue actualizado desde tu último registro» — TarjetaRegistro · l.89, when `isNewerVersion`
- «Registro archivado: disponible solo para consulta, no se puede continuar ni enviar.» — TarjetaRegistro · l.94, when `isArchived`
- «Año {assessment.transformationYear}» — TarjetaRegistro · l.111
- «Asignado: {new Date(assessment.assignedAt).toL…}» — TarjetaRegistro · l.112
- «Completado: {new Date(assessment.completedAt).to…}» — TarjetaRegistro · l.113, when `assessment.completedAt`

### components/gestor-nuevo/docente/docenteNuevo.ts

Used by: `/docente/assessments`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `CRUMBS_MIS_REGISTROS` | «Gestor de Cambio», «Mis Registros» | l.10 |

### components/gestor-nuevo/plan/PlanMigracionNuevo.tsx

Used by: `/school/migration-plan`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Planificación de Generaciones» | h3 |  | PlanMigracionNuevo · l.245 |

**Buttons** (5)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Ir al Panel» |  |  |  |  | Negado · l.83 |
| «Volver a Selección de Escuelas» | `{handleBackToSchoolSelection}` | `isAdmin` |  |  | PlanMigracionNuevo · l.174 |
| «Volver al Contexto Transversal» |  | `!(isAdmin)` |  |  | PlanMigracionNuevo · l.179 |
| «Ver Contexto Transversal» |  |  |  |  | PlanMigracionNuevo · l.184 |
| «Guardando... / Guardar Plan» | `{handleSave}` | `canWritePlan` | `{!saveEnabled}` | `testid=migration-plan-save` | PlanMigracionNuevo · l.341 |

**Other things that react to a click** (2)

| Element | Text | Does | Shown when | Where |
|---|---|---|---|---|
| `Card` | «{school.name}» | `{() => handleSchoolSelect(school.id)}` | `estado === 'escuelas' && each schools` | PlanMigracionNuevo · l.142 |
| `CeldaGeneracion` |  | `{() => toggleCell(year, grade.id, isLocked)}` | `each grades && each YEARS` | PlanMigracionNuevo · l.316 |

**Fields** (1)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | number | `min=0 max=100` |  | `grades.length > 0 && each YEARS` |  | PlanMigracionNuevo · l.227 |

**Pieces placed here, with the texts and settings handed to them** (36)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Card` |  |  |  | Negado · l.77 |
| `EmptyState` |  |  |  | Negado · l.78 |
| `LoadingBlock` | label: Cargando... | `estado === 'cargando'` |  | PlanMigracionNuevo · l.123 |
| `Negado` | titulo: Acceso Denegado · texto: No tienes permiso para acceder al Plan de Migración. | `estado === 'denegado'` |  | PlanMigracionNuevo · l.129 |
| `PageHeader` | title: Plan de Migración · description: Selecciona una escuela | `estado === 'escuelas'` |  | PlanMigracionNuevo · l.135 |
| `Card` |  | `estado === 'escuelas'` |  | PlanMigracionNuevo · l.136 |
| `CardHeader` |  | `estado === 'escuelas'` |  | PlanMigracionNuevo · l.137 |
| `CardTitle` |  | `estado === 'escuelas'` |  | PlanMigracionNuevo · l.138 |
| `CardBody` |  | `estado === 'escuelas'` |  | PlanMigracionNuevo · l.140 |
| `Card` |  | `estado === 'escuelas' && each schools` |  | PlanMigracionNuevo · l.142 |
| `Negado` | titulo: Sin Escuela Asignada · texto: No se encontró una escuela asociada a tu cuenta. | `estado === 'sin-escuela'` |  | PlanMigracionNuevo · l.153 |
| `PageHeader` | title: Plan de Migración · description: Definir generaciones por año |  |  | PlanMigracionNuevo · l.158 |
| `CompletionStatusBadge` |  | `completionStatus` |  | PlanMigracionNuevo · l.162 |
| `Card` |  | `grades.length > 0` | `testid=plan-nuevo-proyeccion` | PlanMigracionNuevo · l.191 |
| `CardHeader` |  | `grades.length > 0` |  | PlanMigracionNuevo · l.192 |
| `CardTitle` |  | `grades.length > 0` |  | PlanMigracionNuevo · l.193 |
| `TrendingUp` | aria-hidden: true | `grades.length > 0` |  | PlanMigracionNuevo · l.194 |
| `CardBody` |  | `grades.length > 0` |  | PlanMigracionNuevo · l.199 |
| `AnilloPorcentaje` |  | `grades.length > 0 && each YEARS` |  | PlanMigracionNuevo · l.206 |
| `Badge` | tone: accent | `grades.length > 0 && each YEARS && isCurrentYear` |  | PlanMigracionNuevo · l.210 |
| `Notice` | tone: neutral |  |  | PlanMigracionNuevo · l.244 |
| `Notice` | tone: warning · title: Advertencia | `hasYear5GI()` | `testid=plan-nuevo-advertencia` | PlanMigracionNuevo · l.258 |
| `Card` |  |  |  | PlanMigracionNuevo · l.263 |
| `CardHeader` |  |  |  | PlanMigracionNuevo · l.264 |
| `CardTitle` |  |  |  | PlanMigracionNuevo · l.265 |
| `Table` |  |  |  | PlanMigracionNuevo · l.282 |
| `TableHead` |  |  |  | PlanMigracionNuevo · l.283 |
| `TableRow` |  |  |  | PlanMigracionNuevo · l.284 |
| `TableHeaderCell` |  |  |  | PlanMigracionNuevo · l.285 |
| `TableHeaderCell` |  | `each YEARS` |  | PlanMigracionNuevo · l.287 |
| `TableBody` |  |  |  | PlanMigracionNuevo · l.297 |
| `TableRow` |  | `each grades` |  | PlanMigracionNuevo · l.299 |
| `TableCell` |  | `each grades` |  | PlanMigracionNuevo · l.300 |
| `TableCell` |  | `each grades && each YEARS` |  | PlanMigracionNuevo · l.315 |
| `CeldaGeneracion` |  | `each grades && each YEARS` |  | PlanMigracionNuevo · l.316 |
| `Badge` | tone: warning | `hasChanges` |  | PlanMigracionNuevo · l.333 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| mark | `testid=plan-nuevo-loading` | PlanMigracionNuevo · l.122 |
| mark | `testid=plan-nuevo-escuelas` | PlanMigracionNuevo · l.134 |
| mark | `testid=plan-nuevo-body` | PlanMigracionNuevo · l.157 |

**Values shown from data** (1)

- `{school.name}` — PlanMigracionNuevo · l.143, when `estado === 'escuelas' && each schools`

**Other texts on screen** (30)

- «Selecciona una Escuela» — PlanMigracionNuevo · l.138, when `estado === 'escuelas'`
- «Proyección de Transformación» — PlanMigracionNuevo · l.195, when `grades.length > 0`
- «Porcentaje estimado de transformación al final de cada año» — PlanMigracionNuevo · l.197, when `grades.length > 0`
- «Año {year}» — PlanMigracionNuevo · l.207, when `grades.length > 0 && each YEARS`
- «(Actual)» — PlanMigracionNuevo · l.210, when `grades.length > 0 && each YEARS && isCurrentYear`
- «GT» — PlanMigracionNuevo · l.218, when `grades.length > 0`
- «= 100% transformado desde el inicio» — PlanMigracionNuevo · l.218, when `grades.length > 0`
- «GI» — PlanMigracionNuevo · l.222, when `grades.length > 0`
- «por año:» — PlanMigracionNuevo · l.222, when `grades.length > 0`
- «Año {year} :» — PlanMigracionNuevo · l.226, when `grades.length > 0 && each YEARS`
- «Define qué niveles serán» — PlanMigracionNuevo · l.247
- «Generación Tractor (GT)» — PlanMigracionNuevo · l.247
- «y cuáles» — PlanMigracionNuevo · l.247
- «Generación Innova (GI)» — PlanMigracionNuevo · l.247
- «para cada año de transformación. Los niveles de Medio Menor a Segundo Básico son siempre GT y no pueden modificarse.» — PlanMigracionNuevo · l.247
- «Año actual de transformación:» — PlanMigracionNuevo · l.252, when `transformationYear`
- «Año» — PlanMigracionNuevo · l.252, when `transformationYear`
- «El Año 5 tiene niveles marcados como GI. Se recomienda que todos los niveles sean GT en el Año 5.» — PlanMigracionNuevo · l.259, when `hasYear5GI()`
- «Matriz de Migración» — PlanMigracionNuevo · l.265
- «GT» — PlanMigracionNuevo · l.269
- «Generación Tractor» — PlanMigracionNuevo · l.271
- «GI» — PlanMigracionNuevo · l.275
- «Generación Innova» — PlanMigracionNuevo · l.277
- «Nivel» — PlanMigracionNuevo · l.285
- «Año» — PlanMigracionNuevo · l.291, when `each YEARS`
- «(Actual)» — PlanMigracionNuevo · l.292, when `each YEARS && year === transformationYear`
- «Siempre GT» (title) — PlanMigracionNuevo · l.304, when `each grades && grade.is_always_gt`
- «Tienes cambios sin guardar» — PlanMigracionNuevo · l.333, when `hasChanges`
- «Plan sin guardar: se muestra lo que el sistema aplica hoy» — PlanMigracionNuevo · l.335, when `!(hasChanges) && entries.length === 0`
- «Todos los cambios guardados» — PlanMigracionNuevo · l.337, when `!(hasChanges) && !(entries.length === 0)`

### components/gestor-nuevo/plan/planNuevo.ts

Used by: `/school/migration-plan`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `CRUMBS_PLAN` | «Gestor de Cambio», «Plan de Migración» | l.8 |

### components/gestor-nuevo/preguntas/PreguntasContextoNuevo.tsx

Used by: `/admin/context-questions`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Editar Pregunta / Nueva Pregunta» | h2 | `p.showForm` | PreguntasContextoNuevo · l.102 |

**Buttons** (8)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Volver a configuración» | `{p.onBack}` |  |  |  | PreguntasContextoNuevo · l.86 |
| «Agregar Pregunta» | `{p.openAddForm}` | `!p.showForm` |  |  | PreguntasContextoNuevo · l.91 |
| «[icon X]» | `{p.closeForm}` | `p.showForm` |  |  | PreguntasContextoNuevo · l.112 |
| «Cancelar» | `{p.closeForm}` | `p.showForm` | `{p.saving}` |  | PreguntasContextoNuevo · l.200 |
| «Guardando... / Actualizar / Crear Pregunta» | `{p.handleSave}` | `p.showForm` | `{p.saving}` |  | PreguntasContextoNuevo · l.203 |
| «Agregar Primera Pregunta» | `{p.openAddForm}` | `!(p.fetchLoading) && questions.length === 0 && !p.showForm` |  |  | PreguntasContextoNuevo · l.230 |
| «[icon Edit2]» · tooltip «Editar» | `{() => p.openEditForm(question)}` | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  |  | PreguntasContextoNuevo · l.282 |
| «[icon Loader2]» · tooltip «{question.is_active ? 'Desactivar' : 'Activar'}» | `{() => p.handleToggleActive(question)}` | `!(p.fetchLoading) && !(questions.length === 0) && each questions && !(structural)` | `{p.togglingId === question.id}` |  | PreguntasContextoNuevo · l.290 |

**Fields** (7)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Ej: ¿Cuántos estudiantes tiene el establecimiento?» | textarea | «Ej: ¿Cuántos estudiantes tiene el establecimiento?» |  | `p.showForm` |  | PreguntasContextoNuevo · l.119 |
|  | select | disabled: `{p.editingIsStructural}` |  | `p.showForm` |  | PreguntasContextoNuevo · l.129 |
|  | number | `min={0}` |  | `p.showForm` |  | PreguntasContextoNuevo · l.150 |
| «Opción 1, Opción 2, Opción 3» | text | «Opción 1, Opción 2, Opción 3» |  | `p.showForm && p.showOptionsField` |  | PreguntasContextoNuevo · l.161 |
| «Texto de ejemplo para el campo» | text | «Texto de ejemplo para el campo» |  | `p.showForm` |  | PreguntasContextoNuevo · l.173 |
| «Instrucciones adicionales para el usuario» | text | «Instrucciones adicionales para el usuario» |  | `p.showForm` |  | PreguntasContextoNuevo · l.182 |
|  | checkbox |  |  | `p.showForm` | `id=is_required` | PreguntasContextoNuevo · l.190 |

**Pieces placed here, with the texts and settings handed to them** (49)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Spinner` |  |  |  | PreguntasCargandoNuevo · l.70 |
| `PageHeader` | title: Preguntas de Contexto Transversal · description: {questions.length} pregunta{questions.length !== 1 ? 's…} |  |  | PreguntasContextoNuevo · l.79 |
| `ArrowLeft` | aria-hidden: true |  |  | PreguntasContextoNuevo · l.87 |
| `Plus` | aria-hidden: true | `!p.showForm` |  | PreguntasContextoNuevo · l.92 |
| `Card` |  | `p.showForm` |  | PreguntasContextoNuevo · l.99 |
| `Badge` | tone: neutral | `p.showForm && p.editingIsStructural` |  | PreguntasContextoNuevo · l.106 |
| `Shield` | aria-hidden: true | `p.showForm && p.editingIsStructural` |  | PreguntasContextoNuevo · l.107 |
| `X` | aria-hidden: true | `p.showForm` |  | PreguntasContextoNuevo · l.113 |
| `Field` |  | `p.showForm` |  | PreguntasContextoNuevo · l.118 |
| `Field` |  | `p.showForm` |  | PreguntasContextoNuevo · l.128 |
| `Lock` | aria-hidden: true | `p.showForm && p.editingIsStructural` |  | PreguntasContextoNuevo · l.143 |
| `Field` | label: Orden de visualización | `p.showForm` |  | PreguntasContextoNuevo · l.149 |
| `Field` |  | `p.showForm && p.showOptionsField` |  | PreguntasContextoNuevo · l.160 |
| `Field` | label: Placeholder | `p.showForm` |  | PreguntasContextoNuevo · l.172 |
| `Field` | label: Texto de ayuda | `p.showForm` |  | PreguntasContextoNuevo · l.181 |
| `Loader2` | aria-hidden: true | `p.showForm && p.saving` |  | PreguntasContextoNuevo · l.206 |
| `Save` | aria-hidden: true | `p.showForm && !(p.saving)` |  | PreguntasContextoNuevo · l.211 |
| `Card` |  | `!(p.fetchLoading) && questions.length === 0` |  | PreguntasContextoNuevo · l.223 |
| `EmptyState` | title: No hay preguntas todavía · description: Agrega preguntas personalizadas para la sección de Contexto Transversal de las evaluaciones. | `!(p.fetchLoading) && questions.length === 0` |  | PreguntasContextoNuevo · l.224 |
| `Plus` | aria-hidden: true | `!(p.fetchLoading) && questions.length === 0 && !p.showForm` |  | PreguntasContextoNuevo · l.231 |
| `Table` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.239 |
| `TableHead` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.240 |
| `TableRow` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.241 |
| `TableHeaderCell` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.242 |
| `TableHeaderCell` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.243 |
| `TableHeaderCell` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.244 |
| `TableHeaderCell` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.245 |
| `TableHeaderCell` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.246 |
| `TableHeaderCell` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.247 |
| `TableBody` |  | `!(p.fetchLoading) && !(questions.length === 0)` |  | PreguntasContextoNuevo · l.250 |
| `TableRow` |  | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.254 |
| `TableCell` | label: Orden | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.255 |
| `TableCell` |  | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.256 |
| `Badge` | tone: neutral | `!(p.fetchLoading) && !(questions.length === 0) && each questions && structural` |  | PreguntasContextoNuevo · l.260 |
| `Shield` | aria-hidden: true | `!(p.fetchLoading) && !(questions.length === 0) && each questions && structural` |  | PreguntasContextoNuevo · l.261 |
| `TableCell` | label: Tipo | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.271 |
| `Badge` | tone: neutral | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.272 |
| `TableCell` | label: Obligatoria | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.274 |
| `Badge` | tone: neutral | `!(p.fetchLoading) && !(questions.length === 0) && each questions && question.is_required` |  | PreguntasContextoNuevo · l.275 |
| `Badge` | tone: neutral | `!(p.fetchLoading) && !(questions.length === 0) && each questions && !(question.is_required)` |  | PreguntasContextoNuevo · l.275 |
| `TableCell` | label: Estado | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.277 |
| `Badge` | tone: success | `!(p.fetchLoading) && !(questions.length === 0) && each questions && question.is_active` |  | PreguntasContextoNuevo · l.278 |
| `Badge` | tone: neutral | `!(p.fetchLoading) && !(questions.length === 0) && each questions && !(question.is_active)` |  | PreguntasContextoNuevo · l.278 |
| `TableCell` | label: Acciones | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.280 |
| `Edit2` | aria-hidden: true | `!(p.fetchLoading) && !(questions.length === 0) && each questions` |  | PreguntasContextoNuevo · l.283 |
| `Lock` | aria-hidden: true | `!(p.fetchLoading) && !(questions.length === 0) && each questions && structural` |  | PreguntasContextoNuevo · l.287 |
| `Loader2` | aria-hidden: true | `!(questions.length === 0) && each questions && !(structural) && p.togglingId === question.id` |  | PreguntasContextoNuevo · l.298 |
| `ToggleRight` | aria-hidden: true | `each questions && !(structural) && !(p.togglingId === question.id) && question.is_active` |  | PreguntasContextoNuevo · l.300 |
| `ToggleLeft` | aria-hidden: true | `each questions && !(structural) && !(p.togglingId === question.id) && !(question.is_active)` |  | PreguntasContextoNuevo · l.302 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `CRUMBS_PREGUNTAS` | «Gestor de Cambio», «Preguntas de Contexto» | l.30 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Respuesta obligatoria» | PreguntasContextoNuevo · l.195 |

**Values shown from data** (4)

- `{question.display_order}` — PreguntasContextoNuevo · l.255, when `!(p.fetchLoading) && !(questions.length === 0) && each questions`
- `{question.question_text}` — PreguntasContextoNuevo · l.258, when `!(p.fetchLoading) && !(questions.length === 0) && each questions`
- `{question.help_text}` — PreguntasContextoNuevo · l.266, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && question.help_text`
- `{p.typeLabels[question.question_type]} / {question.question_type}` — PreguntasContextoNuevo · l.272, when `!(p.fetchLoading) && !(questions.length === 0) && each questions`

**Other texts on screen** (19)

- «Pregunta Estructural» — PreguntasContextoNuevo · l.108, when `p.showForm && p.editingIsStructural`
- «Texto de la pregunta» — PreguntasContextoNuevo · l.118, when `p.showForm`
- «Tipo de pregunta» — PreguntasContextoNuevo · l.128, when `p.showForm`
- «El tipo no se puede cambiar en preguntas estructurales» — PreguntasContextoNuevo · l.144, when `p.showForm && p.editingIsStructural`
- «Opciones» — PreguntasContextoNuevo · l.160, when `p.showForm && p.showOptionsField`
- «Separa las opciones con comas» — PreguntasContextoNuevo · l.168, when `p.showForm && p.showOptionsField`
- «Orden» — PreguntasContextoNuevo · l.242, when `!(p.fetchLoading) && !(questions.length === 0)`
- «Pregunta» — PreguntasContextoNuevo · l.243, when `!(p.fetchLoading) && !(questions.length === 0)`
- «Tipo» — PreguntasContextoNuevo · l.244, when `!(p.fetchLoading) && !(questions.length === 0)`
- «Obligatoria» — PreguntasContextoNuevo · l.245, when `!(p.fetchLoading) && !(questions.length === 0)`
- «Estado» — PreguntasContextoNuevo · l.246, when `!(p.fetchLoading) && !(questions.length === 0)`
- «Acciones» — PreguntasContextoNuevo · l.247, when `!(p.fetchLoading) && !(questions.length === 0)`
- «Estructural» — PreguntasContextoNuevo · l.262, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && structural`
- «Opciones: {question.options.join(', ')}» — PreguntasContextoNuevo · l.268, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && question.options && question.options.length > 0`
- «Obligatoria» — PreguntasContextoNuevo · l.275, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && question.is_required`
- «Opcional» — PreguntasContextoNuevo · l.275, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && !(question.is_required)`
- «Activa» — PreguntasContextoNuevo · l.278, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && question.is_active`
- «Inactiva» — PreguntasContextoNuevo · l.278, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && !(question.is_active)`
- «Las preguntas estructurales no se pueden desactivar» (title) — PreguntasContextoNuevo · l.286, when `!(p.fetchLoading) && !(questions.length === 0) && each questions && structural`

### components/gestor-nuevo/resumen/ResumenRespuestasNuevo.tsx

Used by: `/admin/context-questions/overview`

**Links** (2)

| Text | Goes to | Shown when | Hook | Where |
|---|---|---|---|---|
| «Administrar Preguntas» | `/admin/context-questions` |  |  | ResumenRespuestasNuevo · l.128 |
| «{school.name}» | `/school/transversal-context?school_id=[*]` | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ResumenRespuestasNuevo · l.175 |

**Pieces placed here, with the texts and settings handed to them** (26)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Card` |  |  |  | Cifra · l.80 |
| `Spinner` |  | `loading` |  | ResumenRespuestasNuevo · l.101 |
| `PageHeader` | title: Contexto Transversal — Vista Global · description: Respuestas de todas las escuelas |  |  | ResumenRespuestasNuevo · l.109 |
| `Cifra` | etiqueta: Total Escuelas |  |  | ResumenRespuestasNuevo · l.116 |
| `Cifra` | etiqueta: Con Contexto Estructural |  |  | ResumenRespuestasNuevo · l.117 |
| `Cifra` | etiqueta: Con Respuestas Personalizadas |  |  | ResumenRespuestasNuevo · l.121 |
| `Card` |  | `dataLoading` |  | ResumenRespuestasNuevo · l.138 |
| `LoadingBlock` | label: Cargando datos... | `dataLoading` |  | ResumenRespuestasNuevo · l.139 |
| `Card` |  | `!(dataLoading) && (!data \|\| data.schools.length === 0)` |  | ResumenRespuestasNuevo · l.142 |
| `Table` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.146 |
| `TableHead` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.147 |
| `TableRow` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.148 |
| `TableHeaderCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.149 |
| `TableHeaderCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.150 |
| `TableHeaderCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.151 |
| `TableHeaderCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.152 |
| `TableHeaderCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.153 |
| `TableHeaderCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.questions` |  | ResumenRespuestasNuevo · l.155 |
| `TableBody` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0))` |  | ResumenRespuestasNuevo · l.161 |
| `TableRow` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ResumenRespuestasNuevo · l.173 |
| `TableCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ResumenRespuestasNuevo · l.174 |
| `TableCell` | label: Total Estudiantes | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ResumenRespuestasNuevo · l.183 |
| `TableCell` | label: Niveles | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ResumenRespuestasNuevo · l.190 |
| `TableCell` | label: Ano Impl. | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ResumenRespuestasNuevo · l.193 |
| `TableCell` | label: Sist. Periodos | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools` |  | ResumenRespuestasNuevo · l.200 |
| `TableCell` |  | `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && each data.questions` |  | ResumenRespuestasNuevo · l.210 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| mark | `testid=resumen-nuevo-loading` | ResumenRespuestasNuevo · l.99 |
| mark | `testid=resumen-nuevo-body` | ResumenRespuestasNuevo · l.108 |

**Values shown from data** (9)

- `{etiqueta}` — Cifra · l.81
- `{children}` — Cifra · l.82
- `{totalSchools}` — ResumenRespuestasNuevo · l.116
- `/ {totalSchools}` — ResumenRespuestasNuevo · l.119
- `/ {totalSchools}` — ResumenRespuestasNuevo · l.123
- `{cabecera(q.question_text)}` — ResumenRespuestasNuevo · l.155, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.questions`
- `{renderGradeLevels(structural?.grade…}` — ResumenRespuestasNuevo · l.190, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools`
- `{structural.period_system}` — ResumenRespuestasNuevo · l.202, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && structural?.period_system`
- `{renderCustomCell(responseRow?.respo…}` — ResumenRespuestasNuevo · l.210, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && each data.questions`

**Other texts on screen** (10)

- «No hay escuelas registradas.» — ResumenRespuestasNuevo · l.143, when `!(dataLoading) && (!data \|\| data.schools.length === 0)`
- «Escuela» — ResumenRespuestasNuevo · l.149, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0))`
- «Total Estudiantes» — ResumenRespuestasNuevo · l.150, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0))`
- «Niveles» — ResumenRespuestasNuevo · l.151, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0))`
- «Ano Impl.» — ResumenRespuestasNuevo · l.152, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0))`
- «Sist. Periodos» — ResumenRespuestasNuevo · l.153, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0))`
- «&mdash;» — ResumenRespuestasNuevo · l.187, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && !(structural?.total_students != null)`
- «Ano {structural.implementation_y…}» — ResumenRespuestasNuevo · l.194, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools`
- «&mdash;» — ResumenRespuestasNuevo · l.197, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && !(structural?.implementation_year_2026 != null)`
- «&mdash;» — ResumenRespuestasNuevo · l.204, when `!(dataLoading) && (!(!data \|\| data.schools.length === 0)) && each data.schools && !(structural?.period_system)`

### components/gestor-nuevo/resumen/resumenNuevo.ts

Used by: `/admin/context-questions/overview`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `CRUMBS_RESUMEN` | «Gestor de Cambio», «Resumen Respuestas» | l.7 |

### components/layout/FunctionalPageHeader.tsx

Used by: `/admin/assessment-builder/[templateId]/expectations`, `/admin/assessment-builder/[templateId]`, `/admin/assessment-builder/create`, `/admin/assessment-builder`, `/admin/context-questions`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`, `/school/migration-plan`, `/school/transversal-context/edit`, `/school/transversal-context`

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{title}» | h1 |  | FunctionalPageHeader · l.47 |
| «{title}» | h1 |  | MobileFunctionalPageHeader · l.122 |

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «[{primaryAction.icon}] {primaryAction.label}» | `{primaryAction.onClick}` | `primaryAction` |  |  | FunctionalPageHeader · l.75 |
| «[{primaryAction.icon}] {primaryAction.label} +» | `{primaryAction.onClick}` | `primaryAction` |  |  | MobileFunctionalPageHeader · l.128 |

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «{searchPlaceholder}» | text | «{searchPlaceholder}» |  | `onSearchChange` |  | FunctionalPageHeader · l.60 |
| «{searchPlaceholder}» | text | «{searchPlaceholder}» |  | `onSearchChange` |  | MobileFunctionalPageHeader · l.147 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Buscar...» | FunctionalPageHeader · l.32 |

**Values shown from data** (5)

- `{icon}` — FunctionalPageHeader · l.44
- `{subtitle}` — FunctionalPageHeader · l.92, when `subtitle`
- `{icon}` — MobileFunctionalPageHeader · l.119
- `{children}` — MobileFunctionalPageHeader · l.159, when `children`
- `{subtitle}` — MobileFunctionalPageHeader · l.168, when `subtitle`

### components/school/ChangeHistorySection.tsx

Used by: `/school/migration-plan`, `/school/transversal-context/edit`, `/school/transversal-context`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{title} / {DEFAULT_TITLES[feature]} / Historial de cambios / {title} / {DEFAULT_TITLES[feature]} / Historial de cambios [{total}]» | `{handleToggle}` |  |  |  | ChangeHistorySection · l.143 |
| «Cargando... / Ver más» | `{handleLoadMore}` | `!(loading && entries.length === 0) && !(error) && !(entries.length === 0) && entries.length < total` | `{loading}` |  | ChangeHistorySection · l.277 |

**Pieces placed here, with the texts and settings handed to them** (4)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Count` |  | `isNuevo && expanded && total > 0` |  | ChangeHistorySection · l.159 |
| `Skeleton` |  | `expanded && loading && entries.length === 0 && each [1, 2, 3] && isNuevo` |  | ChangeHistorySection · l.190 |
| `Skeleton` |  | `expanded && loading && entries.length === 0 && each [1, 2, 3] && isNuevo` |  | ChangeHistorySection · l.195 |
| `Skeleton` |  | `expanded && loading && entries.length === 0 && each [1, 2, 3] && isNuevo` |  | ChangeHistorySection · l.196 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (4)

| Name | Texts | Where |
|---|---|---|
| `DEFAULT_TITLES` | «Historial — Contexto Estructural», «Historial — Plan de Migración», «Historial — Preguntas de Contexto» | l.79 |
| `formatRelativeTime()` | «hace un momento», «hace {diffMin} {diffMin === 1 ? 'minuto' : …}», «hace {diffHours} {diffHours === 1 ? 'hora' : …}», «hace {diffDays} {diffDays === 1 ? 'día' : 'd…}» | formatRelativeTime · l.49 |
| `formatValue()` | «Sí / No» | formatValue · l.65 |
| `actionLabel()` | «Registro inicial», «Actualización», «Eliminación» | actionLabel · l.72 |

**Other texts written in the code (safety net: not tied to an element by the script)** (4)

| Text | Where |
|---|---|
| «hace {diffDays} {diffDays === 1 ? 'día' : 'd…}» | formatRelativeTime · l.53 |
| «Registro inicial» | actionLabel · l.72 |
| «Actualización» | actionLabel · l.73 |
| «Eliminación» | actionLabel · l.74 |

**Values shown from data** (7)

- `{entry.user_name}` — ChangeHistorySection · l.222, when `!(loading && entries.length === 0) && !(error) && !(entries.length === 0) && each entries`
- `{formatRelativeTime(entry.created_at)}` — ChangeHistorySection · l.225, when `!(loading && entries.length === 0) && !(error) && !(entries.length === 0) && each entries`
- `{actionLabel(entry.action)}` — ChangeHistorySection · l.231, when `!(loading && entries.length === 0) && !(error) && !(entries.length === 0) && each entries`
- `{label}` — ChangeHistorySection · l.245, when `!(entries.length === 0) && each entries && entry.changed_fields && entry.changed_fields.length > 0 && each entry.changed_fields`
- `{formatValue(prevVal)}` — ChangeHistorySection · l.249, when `each entries && entry.changed_fields && entry.changed_fields.length > 0 && each entry.changed_fields && prevVal !== undefined && newVal !== undefined`
- `{formatValue(newVal)}` — ChangeHistorySection · l.253, when `each entries && entry.changed_fields && entry.changed_fields.length > 0 && each entry.changed_fields && prevVal !== undefined && newVal !== undefined`
- `{formatValue(newVal)}` — ChangeHistorySection · l.260, when `entry.changed_fields && entry.changed_fields.length > 0 && each entry.changed_fields && !(prevVal !== undefined && newVal !== undefined) && newVal !== undefined`

**Other texts on screen** (2)

- «Error al cargar el historial. Intente de nuevo.» — ChangeHistorySection · l.203, when `expanded && !(loading && entries.length === 0) && error`
- «No hay cambios registrados aún» — ChangeHistorySection · l.207, when `expanded && !(loading && entries.length === 0) && !(error) && entries.length === 0`

### components/school/CompletionStatusBadge.tsx

Used by: `/school/migration-plan`, `/school/transversal-context`

**Pieces placed here, with the texts and settings handed to them** (1)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `AyudaFlotante` |  | `isNuevo` |  | CompletionStatusBadge · l.74 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| role | `role=status` | CompletionStatusBadge · l.59 |

**Other texts on screen** (6)

- «Pendiente» — CompletionStatusBadge · l.53, when `!isCompleted`
- «Completado» — CompletionStatusBadge · l.71
- «Completado por {completedByName} el {formatDate(completedAt)} .» — CompletionStatusBadge · l.76, when `isNuevo && completedByName && completedAt`
- «Última modificación por {lastUpdatedByName} el {formatDate(lastUpdatedAt)} .» — CompletionStatusBadge · l.81, when `isNuevo && lastUpdatedByName && lastUpdatedAt`
- «Completado por {completedByName} el {formatDate(completedAt)} .» — CompletionStatusBadge · l.89, when `!(isNuevo) && (showTooltip && (completedByName \|\| lastUpdatedByName)) && completedByName && completedAt`
- «Última modificación por {lastUpdatedByName} el {formatDate(lastUpdatedAt)} .» — CompletionStatusBadge · l.94, when `!(isNuevo) && (showTooltip && (completedByName \|\| lastUpdatedByName)) && lastUpdatedByName && lastUpdatedAt`

### components/school/ViaResponsiblesSection.tsx

Used by: `/school/transversal-context`

**Titles** (1)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «Registros del equipo directivo» | h3 | `!(isNuevo)` | ViaResponsiblesSection · l.211 |

**Buttons** (7)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «Cerrar» | `{() => setNotice(null)}` | `notice` |  |  | ViaResponsiblesSection · l.221 |
| «Asignar» | `{(e) => openModal(via, 'assign', e.currentTarget)}` | `each vias && canWrite && !via.responsible` | `{saving !== null}` | `testid=via-assign-{via.area}` | ViaResponsiblesSection · l.262 |
| «Enviando… / Reenviar» | `{() => submit(via, 'assign', via.responsible!.id)}` | `each vias && canWrite && !(!via.responsible)` | `{saving !== null}` | `testid=via-resend-{via.area}` | ViaResponsiblesSection · l.273 |
| «Reemplazar» | `{(e) => openModal(via, 'replace', e.currentTarget)}` | `each vias && canWrite && !(!via.responsible)` | `{saving !== null}` | `testid=via-replace-{via.area}` | ViaResponsiblesSection · l.282 |
| «Cancelar» | `{closeModal}` | `isNuevo && modal` |  |  | ViaResponsiblesSection · l.319 |
| «Guardando… / Asignar / Reemplazar» | `{confirmModal}` | `isNuevo && modal` | `{!selected \|\| saving !== null}` | `testid=via-modal-confirm` | ViaResponsiblesSection · l.322 |
| «Guardando… / Asignar / Reemplazar» | `{confirmModal}` | `!(isNuevo) && modal` | `{!selected \|\| saving !== null}` | `testid=via-modal-confirm` | ViaResponsiblesSection · l.427 |

**Fields** (2)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
| «Persona del equipo directivo» | select |  |  | `isNuevo && modal && !(modalCandidates.length === 0)` | `testid=via-modal-select id=via-modal-select (id used by code)` | ViaResponsiblesSection · l.340 |
| «Persona del equipo directivo» | select |  | «-- Seleccionar --», «(lista) {c.name} ({c.email})» | `!(isNuevo) && modal && !(modalCandidates.length === 0)` | `testid=via-modal-select id=via-modal-select (id used by code)` | ViaResponsiblesSection · l.400 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{modal !== null}` | description: Elija a la persona del equipo directivo que responderá los registros de esta vía. / Solo es posible mientras la persona actual no haya comenzado ningún registro de esta vía. | ViaResponsiblesSection · l.304 |

**Messages set on the page** (4)

| Text | Set by | When | Where |
|---|---|---|---|
| «No se pudieron cargar los registros del equipo directivo.» | `setLoadError` | `!response.ok` | ViaResponsiblesSection · l.107 |
| «No se pudieron cargar los registros del equipo directivo.» | `setLoadError` |  | ViaResponsiblesSection · l.114 |
| «No se pudo completar la asignación.» | `setActionError` | `!response.ok` | submit · l.141 |
| «No se pudo completar la asignación.» | `setActionError` |  | submit · l.149 |

**Draws nothing when** (1)

| Condition | Where |
|---|---|
| `vias.length === 0` | ViaResponsiblesSection · l.189 |

**Pieces placed here, with the texts and settings handed to them** (6)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `Spinner` |  | `loading && isNuevo` |  | ViaResponsiblesSection · l.176 |
| `CardHeader` |  | `isNuevo` |  | ViaResponsiblesSection · l.201 |
| `CardTitle` |  | `isNuevo` |  | ViaResponsiblesSection · l.203 |
| `Field` | label: Persona del equipo directivo | `isNuevo && modal && !(modalCandidates.length === 0)` |  | ViaResponsiblesSection · l.339 |
| `DialogPrimitive.Close` | aria-label: Cerrar | `!(isNuevo) && modal` | `testid=via-modal-close` | ViaResponsiblesSection · l.379 |
| `X` | aria-hidden: true | `!(isNuevo) && modal` |  | ViaResponsiblesSection · l.384 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (3)

| Name | Texts | Where |
|---|---|---|
| `OUTCOME_LABELS` | «ya estaba asignado», «cancelado (no se vuelve a crear)» | l.45 |
| `verb` | «Responsable reemplazado / Registros reenviados / Responsable asignado» | submit · l.144 |
| `summarize()` | «No hay templates publicados en esta vía todavía.» | summarize · l.72 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «No hay templates publicados en esta vía todavía.» | summarize · l.72 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (12)

| Kind | What | Where |
|---|---|---|
| focus | `target.focus()` | ViaResponsiblesSection · l.97 |
| mark | `testid=via-responsibles-error` | ViaResponsiblesSection · l.183 |
| mark | `testid=via-responsibles-section` | ViaResponsiblesSection · l.199 |
| mark | `testid=via-responsibles-notice` | ViaResponsiblesSection · l.219 |
| mark | `testid=via-responsibles-action-error` | ViaResponsiblesSection · l.225 |
| mark | `testid=via-row-{via.area}` | ViaResponsiblesSection · l.233 |
| mark | `testid=via-pending-{via.area}` | ViaResponsiblesSection · l.252 |
| role | `role=alert` | ViaResponsiblesSection · l.356 |
| mark | `testid=via-modal-error` | ViaResponsiblesSection · l.356 |
| mark | `testid=via-modal` | ViaResponsiblesSection · l.370 |
| role | `role=alert` | ViaResponsiblesSection · l.417 |
| mark | `testid=via-modal-error` | ViaResponsiblesSection · l.417 |

**Values shown from data** (4)

- `{loadError}` — ViaResponsiblesSection · l.183, when `loadError`
- `{notice.label} :` — ViaResponsiblesSection · l.220, when `notice`
- `{via.label}` — ViaResponsiblesSection · l.235, when `each vias`
- `· {via.responsible.email}` — ViaResponsiblesSection · l.241, when `each vias && via.responsible && via.responsible.email`

**Other texts on screen** (12)

- «Registros del equipo directivo» — ViaResponsiblesSection · l.203, when `isNuevo`
- «Estas vías las responde una persona del equipo directivo de la escuela, no el docente de cada curso.» — ViaResponsiblesSection · l.205, when `isNuevo`
- «Estas vías las responde una persona del equipo directivo de la escuela, no el docente de cada curso.» — ViaResponsiblesSection · l.213, when `!(isNuevo)`
- «Sin responsable asignado» — ViaResponsiblesSection · l.237, when `each vias`
- «Aún no hay templates publicados en esta vía. / {via.templates.length} template{via.templates.length === 1 …} publicado{via.templates.length === 1 …}» — ViaResponsiblesSection · l.248, when `each vias`
- «· {via.pendingTemplates.length} pendiente s de entregar» — ViaResponsiblesSection · l.252, when `each vias && via.responsible && via.pendingTemplates.length > 0`
- «No hay otras personas activas en el equipo directivo de esta escuela.» — ViaResponsiblesSection · l.337, when `isNuevo && modal && modalCandidates.length === 0`
- «Asignar responsable / Reemplazar responsable · {modal.via.label}» — ViaResponsiblesSection · l.376, when `!(isNuevo) && modal`
- «Elija a la persona del equipo directivo que responderá los registros de esta vía. / Solo es posible mientras la persona actual no haya comenzado ningún registro de esta vía.» — ViaResponsiblesSection · l.388, when `!(isNuevo) && modal`
- «No hay otras personas activas en el equipo directivo de esta escuela.» — ViaResponsiblesSection · l.394, when `!(isNuevo) && modal && modalCandidates.length === 0`
- «Persona del equipo directivo» (label) — ViaResponsiblesSection · l.397, when `!(isNuevo) && modal && !(modalCandidates.length === 0)`
- «Cancelar» — ViaResponsiblesSection · l.425, when `!(isNuevo) && modal`

### components/tutorials/HelpButton.tsx

Used by: `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`

**Buttons** (1)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «[icon HelpCircle]» · aria «Ayuda y tutoriales» | `{() => setOpen(true)}` |  |  |  | HelpButton · l.15 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `HelpDrawer` | component | `{open}` |  | HelpButton · l.23 |

### components/tutorials/HelpDrawer.tsx

Used by: `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`

**Titles** (2)

| Text | Level | Shown when | Where |
|---|---|---|---|
| «{section.overview.title} ( {section.overview.durationMin} min)» | h3 |  | HelpDrawer · l.32 |
| «Otros videos cortos» | h3 | `section.deepDives.length > 0` | HelpDrawer · l.43 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{open}` |  | HelpDrawer · l.23 |

**Pieces placed here, with the texts and settings handed to them** (6)

| Piece | Texts and settings | Shown when | Hook | Where |
|---|---|---|---|---|
| `DialogContent` |  |  |  | HelpDrawer · l.24 |
| `DialogHeader` |  |  |  | HelpDrawer · l.25 |
| `DialogTitle` |  |  |  | HelpDrawer · l.26 |
| `DialogDescription` |  |  |  | HelpDrawer · l.27 |
| `VimeoEmbed` |  |  |  | HelpDrawer · l.38 |
| `VimeoEmbed` |  | `section.deepDives.length > 0 && each section.deepDives` |  | HelpDrawer · l.55 |

**Values shown from data** (1)

- `{step}` — HelpDrawer · l.59, when `section.deepDives.length > 0 && each section.deepDives && dive.textSteps && dive.textSteps.length > 0 && each dive.textSteps`

**Other texts on screen** (3)

- «Ayuda — {section.title}» — HelpDrawer · l.26
- «Videos y guías para {section.title.toLowerCase()}» — HelpDrawer · l.27
- «{dive.title} {dive.durationMin} min» (label) — HelpDrawer · l.47, when `section.deepDives.length > 0 && each section.deepDives`

### components/tutorials/VimeoEmbed.tsx

Used by: `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`

**Embedded media** (1)

| What | Shown when | Hook | Where |
|---|---|---|---|
| iframe · {title} · {`https://player.vimeo.com/video/${vimeoId}?dnt=1`} |  |  | VimeoEmbed · l.21 |

**Other texts on screen** (1)

- «Video próximamente» — VimeoEmbed · l.13, when `!vimeoId`

### components/ui/dialog.tsx

Used by: `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`

**Other texts on screen** (1)

- «Close» — l.47, hidden by its class (`sr-only`); another control opens it or it is for screen readers

### components/ui/kit/Badge.tsx

Used by: `/school/migration-plan`, `/school/transversal-context/edit`, `/school/transversal-context`

**Values shown from data** (2)

- `{value}` — l.68, when `label`
- `{label}` — l.69, when `label`, hidden by its class (`sr-only`); another control opens it or it is for screen readers

### components/ui/kit/Button.tsx

Used by: `/admin/context-questions`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`, `/school/migration-plan`, `/school/transversal-context`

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

Used by: `/admin/context-questions`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`, `/school/migration-plan`, `/school/transversal-context`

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

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`

**Buttons** (2)

| Text | Does | Shown when | Disabled when | Hook | Where |
|---|---|---|---|---|---|
| «{cancelLabel}» | `{onCancel}` |  | `{loading}` | `testid={testId ? '${testId}-cancel' : undefined}` | ConfirmDialog · l.80 |
| «{confirmLabel}» | `{onConfirm}` |  |  | `testid={testId ? '${testId}-confirm' : undefined}` | ConfirmDialog · l.89 |

**Pop-ups** (1)

| Name or title | How | Opens when | Texts passed to it | Where |
|---|---|---|---|---|
| `Dialog` | component | `{open}` |  | ConfirmDialog · l.68 |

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

Used by: `/demo/assessments/[templateId]`, `/docente/assessments/[instanceId]`, `/school/transversal-context`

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

Used by: `/admin/context-questions`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments`, `/school/migration-plan`, `/school/transversal-context`

**Values shown from data** (3)

- `{title}` — l.43
- `{description}` — l.52, when `description`
- `{action}` — l.54, when `action`

### components/ui/kit/Field.tsx

Used by: `/admin/context-questions`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`, `/school/migration-plan`, `/school/transversal-context`

**Fields** (5)

| Label | Kind | Name / placeholder | Choices | Shown when | Hook | Where |
|---|---|---|---|---|---|---|
|  | {type} |  |  |  |  | l.229 |
|  | textarea |  |  |  |  | l.237 |
|  | select |  |  |  |  | l.248 |
|  | {type} |  |  |  |  | l.268 |
| «{label}» | {kind} | required |  |  |  | Choice · l.304 |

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

**Values shown from data** (4)

- `{help}` — Field · l.127, when `help`
- `{children}` — Field · l.157, when `group`
- `{children}` — Field · l.170
- `{help}` — Choice · l.330, when `help`

**Other texts on screen** (3)

- «{label} {mark}» (label) — Field · l.152, when `group`
- «{label} {mark}» (label) — Field · l.166
- «{label}» (label) — Choice · l.302

### components/ui/kit/Loading.tsx

Used by: `/admin/context-questions`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`, `/school/migration-plan`, `/school/transversal-context`

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| role | `role=status` | l.46 |
| role | `role=status` | l.94 |

**Values shown from data** (2)

- `{label}` — l.53, when `label`
- `{label}` — l.105

**Other texts on screen** (1)

- «Cargando…» — l.53, when `!(label)`, hidden by its class (`sr-only`); another control opens it or it is for screen readers

### components/ui/kit/Notice.tsx

Used by: `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/school/migration-plan`, `/school/transversal-context`

**Values shown from data** (1)

- `{title}` — l.68, when `title`

### components/ui/kit/PageHeader.tsx

Used by: `/admin/context-questions`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`, `/school/migration-plan`, `/school/transversal-context`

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

Used by: `/admin/context-questions`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]/results`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]/results`, `/school/migration-plan`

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

### hooks/useAssessmentResponseForm.ts

Used by: `/docente/assessments/[instanceId]`

**Browser confirm()** (1)

| Question | When | Where |
|---|---|---|
| «{LEAVE_WITH_UNSAVED_MESSAGE}» |  | onRouteChangeStart · l.147 |

**Toasts** (6)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «{saveFailureMessage(SAVE_FAILED_MESSAGE)}» | `!(await saveResponses())` | handleManualSave · l.338 |
| error | «{saveFailureMessage(BACK_SAVE_FAILED_MESSAGE)}» | `draftSession?.state.pendingCount && !(await saveResponses())` | handleBack · l.346 |
| error | «Hay respuestas pendientes de guardar. Intenta nuevamente antes de enviar.» | `!saved` | confirmSubmit · l.402 |
| error | «Faltan {data.missingCount} respuestas por completar» | `!response.ok && data.missingCount` | confirmSubmit · l.413 |
| success | «Registro completado» |  | confirmSubmit · l.421 |
| error | «Error al enviar el registro» |  | confirmSubmit · l.424 |

**Messages set on the page** (5)

| Text | Set by | When | Where |
|---|---|---|---|
| «Navegación cancelada: hay respuestas sin guardar» | `throw (shown by whoever catches it)` | `lookRef.current === 'nuevo'` | onRouteChangeStart · l.145 |
| «Navegación cancelada: hay respuestas sin guardar» | `throw (shown by whoever catches it)` |  | onRouteChangeStart · l.149 |
| «Error al cargar el registro» | `throw (shown by whoever catches it)` | `!response.ok` | useAssessmentResponseForm · l.194 |
| «No se pudieron recuperar las respuestas guardadas.» | `setLoadError` | `sequence === loadSequence.current` | useAssessmentResponseForm · l.220 |
| «Error al enviar» | `throw (shown by whoever catches it)` | `!response.ok && !(data.missingCount)` | confirmSubmit · l.415 |

**Moves to another page from code** (4)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.165 |
| `{ASSESSMENTS_LIST_PATH}` | `router.push` |  | handleBack · l.350 |
| `{url}` | `router.push` |  | leaveAfterLeaveQuestion · l.366 |
| `/login` | `router.push` |  | handleLogout · l.433 |

**Access checks in the code** (1)

| Line of code | Where |
|---|---|
| `canEdit = assignee?.canEdit && !isCompleted && instance?.status !== 'archived' && !submitting && !leaving && draftState.ready && !draftState.recovery…` | decide · l.452 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (4)

| Name | Texts | Where |
|---|---|---|
| `INSTANCE_STATUS_LABELS` | «Pendiente», «En progreso», «Completado», «Archivado» | l.17 |
| `SAVE_FAILED_MESSAGE` | «No se pudieron guardar tus respuestas. Revisa tu conexión e intenta nuevamente.» | l.24 |
| `LEAVE_WITH_UNSAVED_MESSAGE` | «Tienes respuestas sin guardar en el servidor. Salir puede requerir recuperar el borrador de este navegador. ¿Deseas salir de todos modos?» | l.25 |
| `BACK_SAVE_FAILED_MESSAGE` | «No se pudieron guardar tus respuestas antes de salir. Revisa tu conexión e intenta nuevamente.» | l.27 |

**Other texts written in the code (safety net: not tied to an element by the script)** (3)

| Text | Where |
|---|---|
| «El servidor rechazó el guardado.» | saveRefusalReasons · l.37 |
| «Sin generación» | useAssessmentResponseForm · l.450 |
| «Sin estado» | useAssessmentResponseForm · l.451 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (3)

| Kind | What | Where |
|---|---|---|
| listener | `window.addEventListener('beforeunload')` | useAssessmentResponseForm · l.118 |
| listener | `window.addEventListener('online')` | useAssessmentResponseForm · l.119 |
| address value | `?instanceId` | l.1 |

**Reads and writes the database directly:** `table:profiles` (select)

### hooks/useDirectivoResults.ts

Used by: `/directivo/assessments/dashboard`

**Toasts** (4)

| Kind | Text | When | Where |
|---|---|---|---|
| error | «No tienes permiso para acceder a esta página» | `!hasPermission` | checkAuth · l.63 |
| error | «Error al cargar resultados de la escuela» |  | useDirectivoResults · l.129 |
| success | «Datos actualizados» |  | handleRefresh · l.174 |
| error | «No tienes permiso para acceder a esta página» |  | useDirectivoResults · l.199 |

**Messages set on the page** (2)

| Text | Set by | When | Where |
|---|---|---|---|
| «Error al cargar resultados» | `throw (shown by whoever catches it)` | `!response.ok` | useDirectivoResults · l.121 |
| «Error al cargar resultados por curso» | `throw (shown by whoever catches it)` | `!response.ok` | useDirectivoResults · l.141 |

**Moves to another page from code** (6)

| Goes to | How | When | Where |
|---|---|---|---|
| `/login` | `router.push` | `!session?.user` | checkAuth · l.42 |
| `/` | `router.push` | `!hasPermission` | checkAuth · l.64 |
| `/login` | `router.push` |  | handleLogout · l.179 |
| `/directivo/assessments/dashboard?school_id=[*]` | `router.push` |  | handleSchoolSelect · l.184 |
| `/directivo/assessments/dashboard` | `router.push` |  | handleChangeSchool · l.188 |
| `/` | `router.push` |  | useDirectivoResults · l.200 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `pieData` | «Cumplen», «En desarrollo» | decide · l.232 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (1)

| Kind | What | Where |
|---|---|---|
| address value | `?school_id` | l.1 |

**Reads and writes the database directly:** `table:profiles` (select), `table:user_roles` (select)

### lib/constants/transversal-context.ts

Used by: `/school/transversal-context/edit`, `/school/transversal-context`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `TRANSVERSAL_CONTEXT_FIELD_LABELS` | «Total de estudiantes», «Niveles educativos», «Cursos por nivel», «Año de implementación», «Sistema de períodos», «Programa Inicia completado», «Horas Programa Inicia», «Año Programa Inicia» | l.5 |

### lib/services/assessment-builder/frequencyConfig.ts

Used by: `/admin/assessment-builder/[templateId]/expectations`, `/admin/assessment-builder/[templateId]`

**Messages set on the page** (7)

| Text | Set by | When | Where |
|---|---|---|---|
| «la configuración contiene un campo desconocido ({unknownKey})» | `errors.push` | `unknownKey !== undefined` | validateFrequencyConfig · l.184 |
| «el campo type debe ser texto» | `errors.push` | `isPresent(c.type) && typeof c.type !== 'string'` | validateFrequencyConfig · l.185 |
| «falta la unidad por defecto» | `errors.push` | `!unitPresent` | validateFrequencyConfig · l.199 |
| «la unidad por defecto debe ser un período válido (día, semana, mes, trimestre, semestre o año)» | `errors.push` | `!(!unitPresent) && !unitOk` | validateFrequencyConfig · l.200 |
| «debe definir al menos un período permitido» | `errors.push` | `!allowedPresent` | validateFrequencyConfig · l.206 |
| «los períodos permitidos deben ser períodos válidos (día, semana, mes, trimestre, semestre o año)» | `errors.push` | `!(!allowedPresent) && !allowedOk` | validateFrequencyConfig · l.208 |
| «la unidad por defecto debe estar entre los períodos permitidos» | `errors.push` | `!(!allowedPresent) && !(!allowedOk) && unitOk && !(allowed as string[]).includes(c.unit as string)` | validateFrequencyConfig · l.210 |

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `RANGE_MESSAGES` | «el valor mínimo debe ser un número», «el valor máximo debe ser un número», «el valor mínimo debe ser menor que el máximo», «el paso debe ser un número mayor que 0», «el paso no puede ser mayor que el rango (máximo − mínimo)» | validateFrequencyConfig · l.187 |
| `RANGE_REASONS` | «frequency_config.min no es un número finito», «frequency_config.max no es un número finito», «frequency_config.step no es un número finito», «frequency_config.step debe ser mayor que 0», «frequency_config.min debe ser menor que max», «frequency_config.step no cabe en el rango min..max» | parseSnapshotFrequencyConfig · l.296 |

**Other texts written in the code (safety net: not tied to an element by the script)** (6)

| Text | Where |
|---|---|
| «falta la configuración de frecuencia (mínimo, máximo, paso, unidad y períodos permitidos)» | validateFrequencyConfig · l.177 |
| «frequency_config está incompleto (falta {missing.join(', ')})» | parseSnapshotFrequencyConfig · l.294 |
| «frequency_config.unit no es un período válido» | parseSnapshotFrequencyConfig · l.311 |
| «frequency_config.allowed_units debe ser una lista no vacía de períodos válidos» | parseSnapshotFrequencyConfig · l.314 |
| «{value} es menor que el mínimo ({min})» | frequencyExpectationViolation · l.453 |
| «{value} es mayor que el máximo ({max})» | frequencyExpectationViolation · l.454 |

### lib/services/assessment-builder/migrationPlanRule.ts

Used by: `/school/migration-plan`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `effectiveGenerationType()` | «GT» | effectiveGenerationType · l.17 |

### lib/services/assessment-builder/responseDraft.ts

Used by: `/docente/assessments/[instanceId]`

**Messages set on the page** (4)

| Text | Set by | When | Where |
|---|---|---|---|
| «Invalid draft» | `throw (shown by whoever catches it)` | `parsed.version !== 1 \|\| typeof parsed.savedAt !== 'string' \|\| !parsed.answers \|\| typeof parsed.answers !== 'object' \|\| Array.isArray(parsed.answers)` | initialize · l.91 |
| «Invalid draft answers» | `throw (shown by whoever catches it)` | `!entries.every(([id, value]) => this.allowed.has(id) && isAnswer(value))` | initialize · l.95 |
| «No se pudieron guardar las respuestas.» | `throw (shown by whoever catches it)` | `!response.ok` | send · l.190 |
| «No se guardaron todas las respuestas. Revisa e intenta nuevamente.» | `throw (shown by whoever catches it)` | `data.errors?.length \|\| data.saved !== Object.keys(sent).length` | send · l.193 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «No se pudo confirmar el guardado. Reintentaremos automáticamente.» | ResponseDraftSession · l.214 |

**Fragile hooks (ids, test marks, tour marks, focus, scroll, listeners, timers, saved state, values read from the address)** (2)

| Kind | What | Where |
|---|---|---|
| timer | `setTimeout(…, delay)` | schedule · l.159 |
| timer | `setTimeout(…, 15000)` | send · l.177 |

### lib/services/assessment-builder/viaRules.ts

Used by: `/admin/assessment-builder/create`, `/admin/assessment-builder`

**Texts kept in lists and helpers in the code (labels, options, status names)** (2)

| Name | Texts | Where |
|---|---|---|
| `VIA_TARGET_LABELS` | «Docente del curso», «Responsable del equipo directivo» | l.19 |
| `RULES_UNAVAILABLE` | «No se pudieron leer las reglas de asignación por vía. Intente nuevamente.» | l.31 |

**Other texts written in the code (safety net: not tied to an element by the script)** (2)

| Text | Where |
|---|---|
| «Las reglas de asignación por vía tienen un valor no reconocido.» | loadViaRules · l.51 |
| «No hay reglas de asignación por vía configuradas.» | loadViaRules · l.56 |

**Reads and writes the database directly:** `table:ab_via_assignment_rules` (select)

### lib/tutorials/content.ts

Used by: `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`

**Texts kept in lists and helpers in the code (labels, options, status names)** (1)

| Name | Texts | Where |
|---|---|---|
| `TUTORIALS` | «Mi Aprendizaje», «Cómo encontrar y retomar tus cursos», «Qué significa cada estado: Comenzar / Continuar / Completado», «Mis Sesiones», «Tu día a día en Mis Sesiones», «Las 6 pestañas de una sesión», «Exportar sesiones a tu calendario (iCal)», «Mis Reportes», «Leer tus reportes de sesiones», «Mis Horas», «Revisar tus horas y exportarlas», «Por qué mis horas ejecutadas vs. penalizadas difieren», «Proceso de Cambio», «Cómo completar un Proceso de Cambio de principio a fin», «Entender la jerarquía: Objetivos, Acciones e Indicadores», «Los 5 tipos de indicador», «Cobertura como gate», «Guardado automático, progreso y envío», «Ver tus resultados», «Espacio Colaborativo», «Tu comunidad de crecimiento», «Documentos: subir, carpetas, permisos», «Mensajería: hilos, menciones, adjuntos», «Reuniones: crear acta» | l.23 |

### lib/validation/profundidadValidator.ts

Used by: `/admin/assessment-builder/[templateId]`

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Los indicadores de profundidad requieren al menos un descriptor de nivel» | validateProfundidadDescriptors · l.23 |

### types/assessment-builder.ts

Used by: `/admin/assessment-builder/[templateId]/expectations`, `/admin/assessment-builder/[templateId]`, `/admin/assessment-builder/create`, `/admin/assessment-builder`, `/admin/context-questions/overview`, `/demo/assessments/[templateId]`, `/demo/assessments/[templateId]/results`, `/demo/assessments`, `/directivo/assessments/dashboard`, `/docente/assessments/[instanceId]`, `/docente/assessments/[instanceId]/results`, `/docente/assessments`, `/school/transversal-context/edit`, `/school/transversal-context`

**Texts kept in lists and helpers in the code (labels, options, status names)** (8)

| Name | Texts | Where |
|---|---|---|
| `GENERATION_TYPE_LABELS` | «Generación Tractor», «Generación Innova» | l.39 |
| `MATURITY_LEVELS` | «Por Comenzar», «Incipiente», «En Desarrollo», «Avanzado», «Consolidado» | l.66 |
| `AREA_LABELS` | «Crecimiento», «Aprendizaje», «Evaluación», «Propósito», «Familias», «Trabajo Docente», «Liderazgo» | l.74 |
| `AREA_CODES` | «CRE», «APR», «EVA», «PRO», «FAM», «TDO», «LID» | l.84 |
| `CATEGORY_LABELS` | «Cobertura», «Frecuencia», «Profundidad», «Traspaso», «Detalle» | l.104 |
| `CATEGORY_DESCRIPTIONS` | «Respuesta binaria (Sí/No)», «Valor cuantitativo (número, porcentaje)», «Nivel de rúbrica (0-4)», «Evidencia y sugerencias de mejora», «Selección múltiple — elige todas las que aplican» | l.112 |
| `ENTITY_LABELS` | «Proceso Generativo», «Procesos Generativos», «Práctica Generativa», «Prácticas Generativas», «Indicador», «Indicadores» | l.122 |
| `GRADE_LEVEL_LABELS` | «Medio Menor», «Medio Mayor», «Kinder», «1° Básico», «2° Básico», «3° Básico», «4° Básico», «5° Básico», «6° Básico», «7° Básico», «8° Básico», «1° Medio», «2° Medio», «3° Medio», «4° Medio» | l.154 |

**Other texts written in the code (safety net: not tied to an element by the script)** (1)

| Text | Where |
|---|---|
| «Desconocido» | getMaturityLevelLabel · l.939 |

### types/roles.ts

Used by: `/admin/context-questions`, `/admin/context-questions/overview`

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

## API files of this area

| Address | File | Methods | Screens that call it | Also named in |
|---|---|---|---|---|
| `/api/admin/assessment-builder/grades` | `pages/api/admin/assessment-builder/grades/index.ts` | GET | `/admin/assessment-builder`, `/admin/assessment-builder/create` | `pages/admin/assessment-builder/create.tsx`, `pages/admin/assessment-builder/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]` | `pages/api/admin/assessment-builder/templates/[templateId].ts` | DELETE, GET, PUT | `/admin/assessment-builder`, `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/consultor-reads-by-rule.test.ts`, `__tests__/api/assessment-builder/create-duplicate-row-back.test.ts`, `__tests__/api/assessment-builder/templates.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx`, `pages/admin/assessment-builder/index.tsx` +1 |
| `/api/admin/assessment-builder/templates/[templateId]/archive` | `pages/api/admin/assessment-builder/templates/[templateId]/archive.ts` | POST | `/admin/assessment-builder`, `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/archive-action.test.ts`, `__tests__/api/assessment-builder/lifecycle.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx`, `pages/admin/assessment-builder/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/delivery-preview` | `pages/api/admin/assessment-builder/templates/[templateId]/delivery-preview.ts` | GET | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/delivery-preview.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/demo-access` | `pages/api/admin/assessment-builder/templates/[templateId]/demo-access.ts` | DELETE, GET, POST | `/admin/assessment-builder/[templateId]` | `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/duplicate` | `pages/api/admin/assessment-builder/templates/[templateId]/duplicate.ts` | POST | `/admin/assessment-builder`, `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/create-duplicate-row-back.test.ts`, `__tests__/api/assessment-builder/duplicate-content-columns.test.ts`, `__tests__/api/assessment-builder/duplicate-from-editor.test.ts`, `__tests__/api/assessment-builder/lifecycle.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` +1 |
| `/api/admin/assessment-builder/templates/[templateId]/expectations/[indicatorId]` | `pages/api/admin/assessment-builder/templates/[templateId]/expectations/[indicatorId].ts` | DELETE, GET, PUT | **no screen** | `__tests__/api/assessment-builder/consultor-reads-by-rule.test.ts`, `__tests__/api/assessment-builder/expectations-concurrent-rules.test.ts`, `__tests__/api/assessment-builder/expectations-level-descriptors.test.ts`, `__tests__/api/assessment-builder/expectations-put-validation.test.ts`, `__tests__/api/assessment-builder/expectations.test.ts` +2 |
| `/api/admin/assessment-builder/templates/[templateId]/expectations` | `pages/api/admin/assessment-builder/templates/[templateId]/expectations/index.ts` | GET, PUT | `/admin/assessment-builder/[templateId]/expectations` | `__tests__/api/assessment-builder/per-year-weights.test.ts`, `pages/admin/assessment-builder/[templateId]/expectations.tsx`, `tests/e2e/assessment-builder-expectations-editor.spec.ts` |
| `/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]` | `pages/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId].ts` | DELETE, GET, PUT | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/modules.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]/indicators/[indicatorId]` | `pages/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]/indicators/[indicatorId].ts` | DELETE, GET, PUT | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/cobertura-gate.test.ts`, `__tests__/api/assessment-builder/detalle.test.ts`, `__tests__/api/assessment-builder/indicator-by-id-read-rule.test.ts`, `__tests__/api/assessment-builder/indicator-put-expectation-check.test.ts`, `__tests__/api/assessment-builder/indicator-put-mapping.test.ts` +3 |
| `/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]/indicators` | `pages/api/admin/assessment-builder/templates/[templateId]/modules/[moduleId]/indicators/index.ts` | GET, POST | `/admin/assessment-builder/[templateId]` | `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/modules` | `pages/api/admin/assessment-builder/templates/[templateId]/modules/index.ts` | GET, POST | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/modules.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/objectives/[objectiveId]` | `pages/api/admin/assessment-builder/templates/[templateId]/objectives/[objectiveId].ts` | DELETE, GET, PUT | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/objectives.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/objectives` | `pages/api/admin/assessment-builder/templates/[templateId]/objectives/index.ts` | GET, POST | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/objectives.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/publish` | `pages/api/admin/assessment-builder/templates/[templateId]/publish.ts` | POST | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/publish-indicator-count.test.ts`, `__tests__/api/assessment-builder/publish-snapshot-retry.localdb.test.ts`, `__tests__/api/assessment-builder/publish.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates/[templateId]/snapshots/[snapshotId]` | `pages/api/admin/assessment-builder/templates/[templateId]/snapshots/[snapshotId].ts` | GET | **no screen** | `__tests__/api/assessment-builder/consultor-reads-by-rule.test.ts` |
| `/api/admin/assessment-builder/templates/[templateId]/versions` | `pages/api/admin/assessment-builder/templates/[templateId]/versions.ts` | GET | `/admin/assessment-builder/[templateId]` | `__tests__/api/assessment-builder/consultor-reads-by-rule.test.ts`, `pages/admin/assessment-builder/[templateId]/index.tsx` |
| `/api/admin/assessment-builder/templates` | `pages/api/admin/assessment-builder/templates/index.ts` | GET, POST | `/admin/assessment-builder`, `/admin/assessment-builder/create` | `__tests__/api/assessment-builder/templates.test.ts`, `pages/admin/assessment-builder/create.tsx`, `pages/admin/assessment-builder/index.tsx` |
| `/api/admin/context-questions/[id]` | `pages/api/admin/context-questions/[id].ts` | DELETE, PUT | `/admin/context-questions` | `__tests__/pages/admin/context-questions.clasico.test.tsx`, `__tests__/pages/admin/context-questions.nuevo.test.tsx`, `__tests__/pages/admin/context-questions.sameRequests.test.tsx`, `pages/admin/context-questions/index.tsx`, `tests/e2e/context-questions/admin-crud.spec.ts` +1 |
| `/api/admin/context-questions` | `pages/api/admin/context-questions/index.ts` | GET, POST | `/admin/context-questions` | `__tests__/helpers/gc3cPreguntas.ts`, `__tests__/pages/admin/context-questions.clasico.test.tsx`, `__tests__/pages/admin/context-questions.nuevo.test.tsx`, `__tests__/pages/admin/context-questions.sameRequests.test.tsx`, `pages/admin/context-questions/index.tsx` +2 |
| `/api/admin/context-questions/overview` | `pages/api/admin/context-questions/overview.ts` | GET | `/admin/context-questions/overview` | `__tests__/helpers/gc3bOverviewFixtures.ts`, `pages/admin/context-questions/overview.tsx`, `tests/e2e/context-questions/api-security.spec.ts` |
| `/api/demo/assessments/[templateId]` | `pages/api/demo/assessments/[templateId].ts` | GET | `/demo/assessments/[templateId]` | `__tests__/api/demo/demo-assessments-read-access.test.ts`, `__tests__/pages/demo/demo-registro.clasico.test.tsx`, `__tests__/pages/demo/demo-registro.nuevo.test.tsx`, `pages/demo/assessments/[templateId]/index.tsx` |
| `/api/demo/assessments` | `pages/api/demo/assessments/index.ts` | GET | `/demo/assessments` | `__tests__/api/demo/demo-assessments-read-access.test.ts`, `__tests__/helpers/gc3cDemos.ts`, `pages/demo/assessments/index.tsx` |
| `/api/directivo/assessments/course-results` | `pages/api/directivo/assessments/course-results.ts` | GET | `/directivo/assessments/dashboard` | `__tests__/api/assessment-builder/dashboard.test.ts`, `__tests__/api/assessment-builder/results-school-choice.test.ts`, `__tests__/helpers/directivoResultsFakes.tsx`, `__tests__/pages/directivo-dashboard-school-choice.test.tsx`, `__tests__/pages/directivo-dashboard.clasico.test.tsx` +2 |
| `/api/directivo/assessments/school-results` | `pages/api/directivo/assessments/school-results.ts` | GET | `/directivo/assessments/dashboard` | `__tests__/api/assessment-builder/dashboard.test.ts`, `__tests__/api/assessment-builder/results-school-choice.test.ts`, `__tests__/api/assessment-builder/school-results-same-summary.test.ts`, `__tests__/helpers/directivoResultsFakes.tsx`, `__tests__/pages/directivo-dashboard-school-choice.test.tsx` +3 |
| `/api/docente/assessments/[instanceId]` | `pages/api/docente/assessments/[instanceId]/index.ts` | GET | `/docente/assessments/[instanceId]` | `__tests__/api/assessment-builder/docente-assessments.test.ts`, `__tests__/api/assessment-builder/response-load-failure.test.ts`, `__tests__/api/docente/assessments/get-progress.test.ts`, `__tests__/api/docente/assessments/instrument-read-access.test.ts`, `__tests__/pages/docente/assessment-form-autosave.test.tsx` +6 |
| `/api/docente/assessments/[instanceId]/responses` | `pages/api/docente/assessments/[instanceId]/responses.ts` | PUT | `/docente/assessments/[instanceId]` | `__tests__/api/assessment-builder/traspaso.test.ts`, `__tests__/api/docente/assessments/responses.test.ts`, `__tests__/api/docente/assessments/save-send-read-access.test.ts`, `__tests__/pages/docente/assessment-form-autosave.test.tsx`, `__tests__/pages/docente/assessment-form.clasico.test.tsx` +4 |
| `/api/docente/assessments/[instanceId]/results` | `pages/api/docente/assessments/[instanceId]/results.ts` | GET | `/docente/assessments/[instanceId]/results` | `__tests__/api/docente/assessments/results-read-access.test.ts`, `__tests__/pages/docente/assessment-results.clasico.test.tsx`, `__tests__/pages/docente/assessment-results.look.test.tsx`, `__tests__/pages/docente/assessment-results.nuevo.test.tsx`, `__tests__/pages/docente/assessment-results.sameRequests.test.tsx` +2 |
| `/api/docente/assessments/[instanceId]/submit` | `pages/api/docente/assessments/[instanceId]/submit.ts` | POST | `/docente/assessments/[instanceId]` | `__tests__/api/docente/assessments/save-send-read-access.test.ts`, `__tests__/api/docente/assessments/submit.test.ts`, `__tests__/pages/docente/assessment-form-autosave.test.tsx`, `__tests__/pages/docente/assessment-form.clasico.test.tsx`, `hooks/useAssessmentResponseForm.ts` +1 |
| `/api/docente/assessments` | `pages/api/docente/assessments/index.ts` | GET | `/docente/assessments` | `__tests__/api/assessment-builder/docente-assessments.test.ts`, `__tests__/api/docente/assessments/instrument-read-access.test.ts`, `__tests__/helpers/gc3cDocente.ts`, `__tests__/pages/docente/assessments-list-cards.test.tsx`, `__tests__/pages/docente/assessments-list.nuevo.test.tsx` +2 |
| `/api/school/change-history` | `pages/api/school/change-history/index.ts` | GET | `/school/migration-plan`, `/school/transversal-context`, `/school/transversal-context/edit` | `__tests__/api/school/change-history.test.ts`, `__tests__/components/school/schoolPieces.lookChange.test.tsx`, `__tests__/components/school/schoolPieces.nuevo.test.tsx`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx` +6 |
| `/api/school/completion-status` | `pages/api/school/completion-status/index.ts` | GET | `/school/migration-plan`, `/school/transversal-context` | `__tests__/api/school/completion-status.test.ts`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx`, `__tests__/helpers/gc3bPlanFixtures.ts`, `__tests__/pages/school/migration-plan-denied-state.test.tsx` +7 |
| `/api/school/migration-plan` | `pages/api/school/migration-plan/index.ts` | GET, PUT | `/school/migration-plan` | `__tests__/api/school/migration-plan-assignment-auth.test.ts`, `__tests__/helpers/gc3bPlanFixtures.ts`, `__tests__/pages/school/migration-plan-denied-state.test.tsx`, `__tests__/pages/school/migration-plan.nuevo.test.tsx`, `pages/school/migration-plan/index.tsx` |
| `/api/school/transversal-context/assign-docente` | `pages/api/school/transversal-context/assign-docente.ts` | POST | `/school/transversal-context` | `__tests__/api/school/assign-docente.test.ts`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx`, `__tests__/pages/school/transversal-context-assign.test.tsx`, `__tests__/pages/school/transversal-context-resend.test.tsx` +2 |
| `/api/school/transversal-context/custom-responses` | `pages/api/school/transversal-context/custom-responses.ts` | GET, POST | `/school/transversal-context`, `/school/transversal-context/edit` | `__tests__/api/school/audit-logging.test.ts`, `__tests__/api/school/custom-responses.test.ts`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3bEditFixtures.ts`, `__tests__/pages/school/transversal-context-assign.test.tsx` +7 |
| `/api/school/transversal-context/docentes` | `pages/api/school/transversal-context/docentes.ts` | GET | `/school/transversal-context` | `__tests__/api/school/transversal-context-docentes.test.ts`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx`, `__tests__/pages/school/transversal-context-assign.test.tsx`, `__tests__/pages/school/transversal-context-replace.test.tsx` +2 |
| `/api/school/transversal-context` | `pages/api/school/transversal-context/index.ts` | GET, POST | `/school/transversal-context`, `/school/transversal-context/edit` | `__tests__/api/school/custom-responses.test.ts`, `__tests__/api/school/transversal-context-index.test.ts`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx`, `__tests__/helpers/gc3bEditFixtures.ts` +8 |
| `/api/school/transversal-context/questions` | `pages/api/school/transversal-context/questions.ts` | GET | `/school/transversal-context`, `/school/transversal-context/edit` | `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx`, `__tests__/helpers/gc3bEditFixtures.ts`, `__tests__/pages/school/transversal-context-assign.test.tsx`, `__tests__/pages/school/transversal-context-edit.test.tsx` +6 |
| `/api/school/transversal-context/replace-docente` | `pages/api/school/transversal-context/replace-docente.ts` | POST | `/school/transversal-context` | `__tests__/api/school/replace-docente.test.ts`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx`, `__tests__/pages/school/transversal-context-assign.test.tsx`, `__tests__/pages/school/transversal-context-replace.test.tsx` +2 |
| `/api/school/transversal-context/schools` | `pages/api/school/transversal-context/schools.ts` | GET | `/directivo/assessments/dashboard`, `/school/migration-plan`, `/school/transversal-context` | `__tests__/api/school/transversal-context-schools.test.ts`, `__tests__/helpers/directivoResultsFakes.tsx`, `__tests__/helpers/gc3aFakes.tsx`, `__tests__/helpers/gc3aScripts.tsx`, `__tests__/helpers/gc3bPlanFixtures.ts` +10 |
| `/api/school/transversal-context/via-responsibles` | `pages/api/school/transversal-context/via-responsibles.ts` | GET, POST | `/school/transversal-context` | `__tests__/api/school/via-responsibles-consultor-reads-by-rule.test.ts`, `__tests__/api/school/via-responsibles-sanitize.test.ts`, `__tests__/api/school/via-responsibles.test.ts`, `__tests__/components/school/schoolPieces.nuevo.test.tsx`, `__tests__/helpers/gc3aFakes.tsx` +2 |

