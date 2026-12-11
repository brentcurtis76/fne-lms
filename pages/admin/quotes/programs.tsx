import { useEffect, useRef, useState, type FormEvent } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import MainLayout from '../../../components/layout/MainLayout';
import { ArrowLeft, DollarSign, Plus } from 'lucide-react';
import { parseEsCl } from '../../../lib/money/parse-es-cl';

/**
 * GES-2.14 — «Precios de programas»: the admins maintain the programmes and their
 * prices. Admins only: the middleware sends everyone else away from /admin, and
 * the route's writes refuse non-admins. Sent quotes keep the prices they were sent
 * with (build F23b), so a change here moves drafts and new quotes only.
 */

interface Program {
  id: string;
  name: string;
  description: string | null;
  price: number;
  pdf_url: string | null;
  display_order: number | null;
}

interface ProgramDraft {
  name: string;
  description: string;
  price: string;
  pdf_url: string;
  display_order: string;
}

const PRICE_PROBLEM = 'Escriba el precio en pesos, sin decimales.';
const PRICE_LIMIT_PROBLEM = 'El precio no puede superar $99.999.999.';
const ORDER_PROBLEM = 'Escriba el orden como un número entero.';
/** The storage limits of pasantias_programs: price numeric(10,2), display_order integer. */
const MAX_PRICE = 99999999;
const MIN_ORDER = -2147483648;
const MAX_ORDER = 2147483647;

/** Only an http or https address is shown as a link. */
const isWebLink = (link: string | null) => typeof link === 'string' && /^https?:\/\//i.test(link.trim());
const EMPTY_DRAFT: ProgramDraft = { name: '', description: '', price: '', pdf_url: '', display_order: '' };

const formatPrice = (price: number) => `$${Number(price).toLocaleString('es-CL')}`;

const draftOf = (p: Program): ProgramDraft => ({
  name: p.name ?? '',
  description: p.description ?? '',
  price: Number(p.price).toLocaleString('es-CL'),
  pdf_url: p.pdf_url ?? '',
  display_order: p.display_order === null || p.display_order === undefined ? '' : String(p.display_order),
});

/** The body to send, or the sentence that keeps it from being sent. */
function bodyOf(draft: ProgramDraft): { body: Record<string, unknown> } | { priceProblem?: string; orderProblem?: string } {
  const price = parseEsCl(draft.price, { decimals: 0 });
  const orderText = draft.display_order.trim();
  const order = orderText === '' ? undefined : Number(orderText);
  const priceProblem = price === null ? PRICE_PROBLEM : price > MAX_PRICE ? PRICE_LIMIT_PROBLEM : undefined;
  const orderProblem =
    order !== undefined && (!Number.isInteger(order) || order < MIN_ORDER || order > MAX_ORDER) ? ORDER_PROBLEM : undefined;
  if (priceProblem || orderProblem) return { priceProblem, orderProblem };
  const body: Record<string, unknown> = {
    name: draft.name.trim(),
    description: draft.description.trim() === '' ? null : draft.description,
    price,
    pdf_url: draft.pdf_url.trim() === '' ? null : draft.pdf_url.trim(),
  };
  if (order !== undefined) body.display_order = order;
  return { body };
}

/**
 * The fields of an edit the admin changed: a field counts as changed only when its
 * text differs from the text the edit opened with (the name after trimming both).
 * Untouched fields are neither read, checked nor sent, whatever is stored (an old
 * relative document link, a price with decimals). A cleared order is left out: an
 * edit cannot store "no order".
 */
function editOf(opened: ProgramDraft, draft: ProgramDraft): { body: Record<string, unknown> } | { priceProblem?: string; orderProblem?: string } {
  const body: Record<string, unknown> = {};
  let priceProblem: string | undefined;
  let orderProblem: string | undefined;
  if (draft.name.trim() !== opened.name.trim()) body.name = draft.name.trim();
  if (draft.description !== opened.description) {
    body.description = draft.description.trim() === '' ? null : draft.description;
  }
  if (draft.pdf_url !== opened.pdf_url) body.pdf_url = draft.pdf_url.trim() === '' ? null : draft.pdf_url.trim();
  if (draft.price !== opened.price) {
    const price = parseEsCl(draft.price, { decimals: 0 });
    priceProblem = price === null ? PRICE_PROBLEM : price > MAX_PRICE ? PRICE_LIMIT_PROBLEM : undefined;
    if (!priceProblem) body.price = price;
  }
  if (draft.display_order !== opened.display_order) {
    const orderText = draft.display_order.trim();
    if (orderText !== '') {
      const order = Number(orderText);
      if (!Number.isInteger(order) || order < MIN_ORDER || order > MAX_ORDER) orderProblem = ORDER_PROBLEM;
      else body.display_order = order;
    }
  }
  if (priceProblem || orderProblem) return { priceProblem, orderProblem };
  return { body };
}

async function routeError(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (data?.error && data?.details) return `${data.error}: ${data.details}`;
    if (data?.error) return String(data.error);
  } catch {
    // fall through
  }
  return 'Error al guardar el programa';
}

export default function ProgramPricesPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProgramDraft>(EMPTY_DRAFT);
  /** The edit row's texts as it opened: what «Guardar» compares each field with. */
  const [openedDraft, setOpenedDraft] = useState<ProgramDraft>(EMPTY_DRAFT);
  const [draftProblems, setDraftProblems] = useState<{ priceProblem?: string; orderProblem?: string }>({});
  const [newDraft, setNewDraft] = useState<ProgramDraft>(EMPTY_DRAFT);
  const [newProblems, setNewProblems] = useState<{ priceProblem?: string; orderProblem?: string }>({});
  const [toDeactivate, setToDeactivate] = useState<Program | null>(null);
  // Every write control stays disabled from the write until the list has been read again
  // (and, after a create, the form cleared); the ref also stops a second submit in between.
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);

  const loadPrograms = async () => {
    try {
      const response = await fetch('/api/quotes/programs');
      if (!response.ok) {
        toast.error(await routeError(response));
        return;
      }
      const data = await response.json();
      setPrograms(data.programs || []);
    } catch (error) {
      console.error('Error fetching programs:', error);
      toast.error('Error al obtener los programas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrograms();
  }, []);

  const send = async (
    method: 'POST' | 'PUT' | 'DELETE',
    body: Record<string, unknown>,
    onSuccess: () => void
  ): Promise<void> => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      const response = await fetch('/api/quotes/programs', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        onSuccess();
      } else {
        toast.error(await routeError(response));
      }
    } catch (error) {
      console.error('Error saving program:', error);
      toast.error('Error al guardar el programa');
    } finally {
      await loadPrograms();
      writing.current = false;
      setBusy(false);
    }
  };

  const startEdit = (program: Program) => {
    setEditingId(program.id);
    setDraft(draftOf(program));
    setOpenedDraft(draftOf(program));
    setDraftProblems({});
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setOpenedDraft(EMPTY_DRAFT);
    setDraftProblems({});
  };

  const saveEdit = async () => {
    if (!editingId) return;
    const result = editOf(openedDraft, draft);
    if (!('body' in result)) {
      setDraftProblems(result);
      return;
    }
    setDraftProblems({});
    const changed = result.body;
    if (Object.keys(changed).length === 0) {
      cancelEdit();
      return;
    }
    await send('PUT', { id: editingId, ...changed }, () => {
      toast.success('Programa actualizado');
      cancelEdit();
    });
  };

  const createProgram = async (event: FormEvent) => {
    event.preventDefault();
    if (writing.current) return;
    const result = bodyOf(newDraft);
    if (!('body' in result)) {
      setNewProblems(result);
      return;
    }
    setNewProblems({});
    await send('POST', result.body, () => {
      toast.success('Programa creado');
      setNewDraft(EMPTY_DRAFT);
    });
  };

  const confirmDeactivate = async () => {
    if (!toDeactivate || writing.current) return;
    const program = toDeactivate;
    setToDeactivate(null);
    await send('DELETE', { id: program.id }, () => {
      toast.success('Programa desactivado');
      if (editingId === program.id) cancelEdit();
    });
  };

  const inputClass = 'w-full px-3 py-2 border rounded-lg focus:outline-none focus:border-black';

  return (
    <MainLayout>
      <Head>
        <title>Precios de programas - Pasantías Barcelona | Genera</title>
      </Head>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/admin/quotes"
            className="inline-flex items-center text-gray-600 hover:text-gray-900 mb-4"
          >
            <ArrowLeft className="mr-2" size={20} />
            Volver a cotizaciones
          </Link>

          <h1 className="text-3xl font-bold flex items-center">
            <DollarSign className="mr-3" size={32} />
            Precios de programas
          </h1>
          <p className="text-gray-600 mt-2">
            Las cotizaciones ya enviadas conservan los precios con que se enviaron. Los borradores y las nuevas cotizaciones usan los precios de esta lista.
          </p>
        </div>

        {/* Programs Table */}
        <div className="bg-white rounded-xl border overflow-hidden mb-8">
          <div className="overflow-x-auto">
            <table className="w-full" data-testid="programs-table">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Programa</th>
                  <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Descripción</th>
                  <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Precio (CLP)</th>
                  <th className="px-6 py-4 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Orden</th>
                  <th className="px-6 py-4 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {programs.map((program) =>
                  editingId === program.id ? (
                    <tr key={program.id} data-testid={`program-row-${program.id}`} className="bg-gray-50 align-top">
                      <td className="px-6 py-4">
                        <label className="sr-only" htmlFor={`program-name-${program.id}`}>Programa</label>
                        <input
                          id={`program-name-${program.id}`}
                          type="text"
                          value={draft.name}
                          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                          className={inputClass}
                        />
                        <label className="block text-xs text-gray-500 mt-2" htmlFor={`program-pdf-${program.id}`}>Enlace al documento</label>
                        <input
                          id={`program-pdf-${program.id}`}
                          type="text"
                          value={draft.pdf_url}
                          onChange={(e) => setDraft({ ...draft, pdf_url: e.target.value })}
                          className={inputClass}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <label className="sr-only" htmlFor={`program-description-${program.id}`}>Descripción</label>
                        <textarea
                          id={`program-description-${program.id}`}
                          value={draft.description}
                          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                          className={inputClass}
                          rows={3}
                        />
                      </td>
                      <td className="px-6 py-4">
                        <label className="sr-only" htmlFor={`program-price-${program.id}`}>Precio (CLP)</label>
                        <input
                          id={`program-price-${program.id}`}
                          data-testid="program-price-input"
                          type="text"
                          inputMode="numeric"
                          value={draft.price}
                          onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                          className={inputClass}
                        />
                        {draftProblems.priceProblem && (
                          <p className="text-sm text-red-600 mt-1" role="alert">{draftProblems.priceProblem}</p>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <label className="sr-only" htmlFor={`program-order-${program.id}`}>Orden</label>
                        <input
                          id={`program-order-${program.id}`}
                          type="text"
                          inputMode="numeric"
                          value={draft.display_order}
                          onChange={(e) => setDraft({ ...draft, display_order: e.target.value })}
                          className={inputClass}
                        />
                        {draftProblems.orderProblem && (
                          <p className="text-sm text-red-600 mt-1" role="alert">{draftProblems.orderProblem}</p>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            type="button"
                            data-testid="program-save"
                            onClick={saveEdit}
                            disabled={busy}
                            className="px-4 py-2 bg-black text-white rounded-lg hover:bg-gray-800 disabled:opacity-50"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            data-testid="program-cancel"
                            onClick={cancelEdit}
                            className="px-4 py-2 border rounded-lg hover:bg-gray-100"
                          >
                            Cancelar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={program.id} data-testid={`program-row-${program.id}`} className="hover:bg-gray-50">
                      <td className="px-6 py-4">
                        <p className="font-medium">{program.name}</p>
                        {isWebLink(program.pdf_url) && (
                          <a href={program.pdf_url!.trim()} target="_blank" rel="noopener noreferrer" className="text-sm text-gray-500 underline">
                            Documento
                          </a>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{program.description}</td>
                      <td className="px-6 py-4 font-bold">{formatPrice(program.price)}</td>
                      <td className="px-6 py-4 text-sm">{program.display_order}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-end space-x-2">
                          <button
                            type="button"
                            data-testid="program-edit"
                            onClick={() => startEdit(program)}
                            disabled={busy}
                            className="px-4 py-2 border rounded-lg hover:bg-gray-100 disabled:opacity-50"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            data-testid="program-deactivate"
                            onClick={() => setToDeactivate(program)}
                            disabled={busy}
                            className="px-4 py-2 text-red-600 border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50"
                          >
                            Desactivar
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                )}

                {!loading && programs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                      No hay programas activos.
                    </td>
                  </tr>
                )}
                {loading && (
                  <tr>
                    <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                      Cargando programas...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* New program */}
        <form data-testid="program-new" onSubmit={createProgram} className="bg-white rounded-xl border p-6">
          <h2 className="text-xl font-bold mb-4">Nuevo programa</h2>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-gray-600 mb-1" htmlFor="new-program-name">Nombre</label>
              <input
                id="new-program-name"
                type="text"
                value={newDraft.name}
                onChange={(e) => setNewDraft({ ...newDraft, name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1" htmlFor="new-program-price">Precio (CLP)</label>
              <input
                id="new-program-price"
                data-testid="program-new-price-input"
                type="text"
                inputMode="numeric"
                value={newDraft.price}
                onChange={(e) => setNewDraft({ ...newDraft, price: e.target.value })}
                className={inputClass}
              />
              {newProblems.priceProblem && (
                <p className="text-sm text-red-600 mt-1" role="alert">{newProblems.priceProblem}</p>
              )}
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm text-gray-600 mb-1" htmlFor="new-program-description">Descripción</label>
              <textarea
                id="new-program-description"
                value={newDraft.description}
                onChange={(e) => setNewDraft({ ...newDraft, description: e.target.value })}
                className={inputClass}
                rows={2}
              />
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1" htmlFor="new-program-order">Orden</label>
              <input
                id="new-program-order"
                type="text"
                inputMode="numeric"
                value={newDraft.display_order}
                onChange={(e) => setNewDraft({ ...newDraft, display_order: e.target.value })}
                className={inputClass}
              />
              {newProblems.orderProblem && (
                <p className="text-sm text-red-600 mt-1" role="alert">{newProblems.orderProblem}</p>
              )}
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1" htmlFor="new-program-pdf">Enlace al documento</label>
              <input
                id="new-program-pdf"
                type="text"
                value={newDraft.pdf_url}
                onChange={(e) => setNewDraft({ ...newDraft, pdf_url: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end mt-6">
            <button
              type="submit"
              data-testid="program-create"
              disabled={busy}
              className="flex items-center px-6 py-3 bg-black text-white rounded-full font-medium hover:bg-gray-800 transition-colors disabled:opacity-50"
            >
              <Plus className="mr-2" size={20} />
              Crear programa
            </button>
          </div>
        </form>
      </div>

      {/* Deactivate Confirmation */}
      {toDeactivate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="program-deactivate-title" className="bg-white rounded-xl max-w-md w-full p-6">
            <h3 id="program-deactivate-title" className="text-lg font-bold mb-4">Desactivar programa</h3>
            <p className="text-gray-600 mb-6">
              ¿Desactivar «{toDeactivate.name}»? Las cotizaciones ya enviadas que lo incluyen no cambian.
            </p>
            <div className="flex justify-end space-x-4">
              <button
                type="button"
                data-testid="program-deactivate-cancel"
                onClick={() => setToDeactivate(null)}
                className="px-6 py-2 border rounded-lg hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-testid="program-deactivate-confirm"
                onClick={confirmDeactivate}
                disabled={busy}
                className="px-6 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50"
              >
                Desactivar
              </button>
            </div>
          </div>
        </div>
      )}
    </MainLayout>
  );
}
