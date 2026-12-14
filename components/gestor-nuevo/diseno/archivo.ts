/**
 * Diseño 2027: the platform's own addresses of an informe's PDF (the signed-in file route, release 2). The page
 * only ever names these; the route checks the person on every request.
 */
const VERSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The address the viewer reads the PDF from. */
export function informeFileUrl(versionId: string): string {
  if (!VERSION_ID.test(versionId)) throw new Error('version id');
  return `/api/diseno/informes/${versionId.toLowerCase()}/archivo`;
}

/** The address of «Descargar». */
export function informeDownloadUrl(versionId: string): string {
  return `${informeFileUrl(versionId)}?descargar=1`;
}

const DATE = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santiago' });
const DAY = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** A `YYYY-MM-DD` date as «2 de diciembre de 2026»; null when it is not one. */
export function dayText(day: string | null): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const at = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? null : DAY.format(at);
}

/** A moment as its date in Chile, «11 de diciembre de 2026»; null when it is not one. */
export function momentText(moment: string | null): string | null {
  if (!moment) return null;
  const at = new Date(moment);
  return Number.isNaN(at.getTime()) ? null : DATE.format(at);
}

const TIME = new Intl.DateTimeFormat('es-CL', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Santiago' });

export function deliveryText(moment: string | null): string | null {
  const day = momentText(moment);
  return day && moment ? `${day}, ${TIME.format(new Date(moment))}` : null;
}

/** «Ana», «Ana y Luis», «Ana, Luis y Rosa». */
export function joinNames(list: string[]): string {
  if (list.length <= 1) return list[0] ?? '';
  return `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}`;
}
