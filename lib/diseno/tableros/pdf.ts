/**
 * «Diseño 2027», the combined informe as a PDF (release 3, PRD 7.2: «Downloadable as PDF»; S18).
 *
 * Two steps, both from the typed answer of the JSON routes (`CombinedInforme`, `./shapes`) and nothing else:
 * - `combinedInformePdfModel`: every text the document prints, in its order (pure; the tests read it before
 *   anything is drawn);
 * - `makeCombinedInformePdf`: draws that model with jsPDF and `jspdf-autotable` (the libraries and the dynamic
 *   import of the school hours report's PDF) and gives the bytes.
 *
 * What the document holds: the title, the year, the informe's notice, then per vía and proceso each práctica with
 * its five counts (levels 0 to 4, each column headed by its mark and name), or, for a protected row, the PRD's
 * sentence and no number. The answer carries no school or community name, so the document prints none; it holds
 * no name of a person, no course, no registro and no score, because the answer holds none.
 *
 * Spanish letters: the document uses jsPDF's standard Helvetica, as the model does; jsPDF writes its texts in the
 * WinAnsi encoding, which holds á, é, í, ó, ú, ñ, ü, « and ».
 *
 * Plain black on white: every colour drawn is black or white.
 *
 * Server only (the route imports it).
 */
import type { CellDef, RowInput } from 'jspdf-autotable';
import { AREA_LABELS, type TransformationArea } from '@/types/assessment-builder';
import { LEVELS, levelMark } from '@/lib/diseno/shared';
import { COMBINED_PROTECTED_SENTENCE, type CombinedInforme } from './shapes';

/** Which informe: the whole school («Informe del colegio») or one community («Informe de mi comunidad»). */
export type CombinedScope = 'colegio' | 'comunidad';

/** A práctica as printed: its five counts, or the protection sentence and no number. */
export type CombinedPdfPractica =
  | { practica: string; protected: false; counts: [string, string, string, string, string] }
  | { practica: string; protected: true; sentence: string };

export interface CombinedPdfProceso {
  proceso: string;
  practicas: CombinedPdfPractica[];
}

export interface CombinedPdfVia {
  via: string;
  procesos: CombinedPdfProceso[];
}

/** Every text of the document, in its order. */
export interface CombinedPdfModel {
  /** The attachment's name: no person's, school's or community's name. */
  fileName: string;
  title: string;
  yearLine: string;
  notice: string;
  /** The column heads: «Práctica», then «N0 Por Comenzar» to «N4 Consolidado». */
  heads: string[];
  vias: CombinedPdfVia[];
  /** The line printed when the informe has no práctica (else null). */
  emptyLine: string | null;
}

export const COMBINED_PDF_TITLES: Readonly<Record<CombinedScope, string>> = {
  colegio: 'Informe del colegio',
  comunidad: 'Informe de mi comunidad',
};

const NOTICE_SUBJECT: Readonly<Record<CombinedScope, string>> = {
  colegio: 'del colegio',
  comunidad: 'de la comunidad',
};

const FILE_STEMS: Readonly<Record<CombinedScope, string>> = {
  colegio: 'informe-del-colegio',
  comunidad: 'informe-de-mi-comunidad',
};

export const COMBINED_PDF_EMPTY_LINE = 'Todavía no hay prácticas con registros para mostrar en este informe.';
export const COMBINED_PDF_PRACTICA_HEAD = 'Práctica';

/** The attachment's name, for example `informe-del-colegio-2026.pdf`. */
export function combinedInformeFileName(scope: CombinedScope, year: number): string {
  return `${FILE_STEMS[scope]}-${year}.pdf`;
}

/** A vía's name (`AREA_LABELS`, as the informes of release 2 word it); an unknown key is printed as it comes. */
function viaLabel(area: string): string {
  return AREA_LABELS[area as TransformationArea] ?? area;
}

/** The document's texts, in order. Rows keep the database's order; consecutive rows of one vía and proceso group. */
export function combinedInformePdfModel(informe: CombinedInforme, scope: CombinedScope): CombinedPdfModel {
  const vias: CombinedPdfVia[] = [];
  let lastArea: string | null = null;
  for (const row of informe.practicas) {
    if (row.area !== lastArea || vias.length === 0) {
      vias.push({ via: viaLabel(row.area), procesos: [] });
      lastArea = row.area;
    }
    const via = vias[vias.length - 1];
    let proceso = via.procesos[via.procesos.length - 1];
    if (!proceso || proceso.proceso !== row.proceso_name) {
      proceso = { proceso: row.proceso_name, practicas: [] };
      via.procesos.push(proceso);
    }
    proceso.practicas.push(
      row.protected !== false
        ? { practica: row.practica_name, protected: true, sentence: COMBINED_PROTECTED_SENTENCE }
        : {
            practica: row.practica_name,
            protected: false,
            counts: row.por_nivel.map((n) => String(n)) as [string, string, string, string, string],
          }
    );
  }
  return {
    fileName: combinedInformeFileName(scope, informe.year),
    title: COMBINED_PDF_TITLES[scope],
    yearLine: `Registros completados en ${informe.year}`,
    notice:
      `Este informe reúne los registros ${NOTICE_SUBJECT[scope]} sin nombres ni cursos. Una práctica muestra sus ` +
      'números solo cuando la registraron al menos tres personas. No es parte del legado de ningún curso.',
    heads: [
      COMBINED_PDF_PRACTICA_HEAD,
      ...LEVELS.map((level) => {
        const mark = levelMark(level)!;
        return `${mark.mark} ${mark.name}`;
      }),
    ],
    vias,
    emptyLine: vias.length === 0 ? COMBINED_PDF_EMPTY_LINE : null,
  };
}

const BLACK: [number, number, number] = [0, 0, 0];
const WHITE: [number, number, number] = [255, 255, 255];

/** The body rows of one vía: a row per proceso, then its prácticas. */
function viaBody(via: CombinedPdfVia, columns: number): RowInput[] {
  const body: RowInput[] = [];
  for (const proceso of via.procesos) {
    const procesoCell: CellDef = { content: proceso.proceso, colSpan: columns, styles: { fontStyle: 'bold' } };
    body.push([procesoCell]);
    for (const p of proceso.practicas) {
      if (p.protected !== false) {
        const sentenceCell: CellDef = { content: p.sentence, colSpan: columns - 1, styles: { halign: 'left' } };
        body.push([p.practica, sentenceCell]);
      } else {
        body.push([p.practica, ...p.counts]);
      }
    }
  }
  return body;
}

/** The PDF of a combined informe: its bytes. Draws only what `combinedInformePdfModel` gives. */
export async function makeCombinedInformePdf(informe: CombinedInforme, scope: CombinedScope): Promise<Buffer> {
  const model = combinedInformePdfModel(informe, scope);

  // Dynamic import, as the school hours report does.
  const { default: jsPDF } = await import('jspdf');
  // jspdf-autotable v5 no longer patches jsPDF on import: call its exported function.
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setProperties({ title: model.title });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const columns = model.heads.length;
  const countWidth = 22;

  doc.setTextColor(...BLACK);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(model.title, margin, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(model.yearLine, margin, 27);

  doc.setFontSize(9);
  const noticeLines = doc.splitTextToSize(model.notice, pageWidth - 2 * margin) as string[];
  doc.text(noticeLines, margin, 34);
  let cursorY = 34 + noticeLines.length * 4 + 4;

  if (model.emptyLine) {
    doc.setFontSize(10);
    doc.text(model.emptyLine, margin, cursorY + 4);
  }

  for (const via of model.vias) {
    // The vía is the first head row: it repeats on every page its rows spill onto.
    const viaHead: CellDef = {
      content: via.via,
      colSpan: columns,
      styles: { fontSize: 11, fontStyle: 'bold', halign: 'left' },
    };
    autoTable(doc, {
      startY: cursorY,
      theme: 'plain',
      head: [[viaHead], model.heads],
      body: viaBody(via, columns),
      margin: { left: margin, right: margin, bottom: 14 },
      styles: { font: 'helvetica', fontSize: 8, textColor: BLACK, fillColor: WHITE, lineColor: BLACK, lineWidth: 0.1 },
      headStyles: { fontStyle: 'bold', textColor: BLACK, fillColor: WHITE, halign: 'center' },
      columnStyles: {
        0: { halign: 'left' },
        ...Object.fromEntries(LEVELS.map((level) => [level + 1, { cellWidth: countWidth, halign: 'center' as const }])),
      },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...BLACK);
    doc.text(`Página ${i} de ${pageCount}`, pageWidth / 2, pageHeight - 6, { align: 'center' });
  }

  return Buffer.from(doc.output('arraybuffer'));
}
