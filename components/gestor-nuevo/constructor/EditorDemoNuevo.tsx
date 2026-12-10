import React from 'react';
import { ChevronDown, ChevronUp, Eye, Link2, Search, Trash2, UserPlus, X } from 'lucide-react';
import {
  Button,
  Card,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../ui/kit';
import type { AssessmentTemplate } from '../../../types/assessment-builder';
import { ETIQUETA, TEXTO_SUAVE, TITULO_TARJETA } from './constructorNuevo';
import { PILDORA, SECCION, type DemoSearchResult, type DemoUser, type Setter } from './editorNuevo';

/**
 * The editor's «Acceso Demo» section in the new look (redesign, Gestor de Cambio, release GC4, part C1), under
 * today's condition (an admin, a published template that is not archived). It draws the page's own state with
 * the page's own setters and handlers (passed in, not rewritten) and fetches nothing: the user search waits in
 * the page's own effect, which reads the query this view sets. The same words and conditions as today.
 */
export interface EditorDemoNuevoProps {
  template: AssessmentTemplate;
  isArchived: boolean;
  isAdmin: boolean;
  isDemoSectionOpen: boolean;
  handleDemoSectionToggle: () => void;
  copyDemoLink: () => void;
  demoSearchQuery: string;
  setDemoSearchQuery: Setter<string>;
  demoSearching: boolean;
  demoSearchResults: DemoSearchResult[];
  selectedDemoUsers: string[];
  setSelectedDemoUsers: Setter<string[]>;
  grantingAccess: boolean;
  handleGrantDemoAccess: () => void;
  demoUsers: DemoUser[];
  loadingDemoUsers: boolean;
  revokingUserId: string | null;
  handleRevokeDemoAccess: (userId: string) => void;
}

export default function EditorDemoNuevo(props: EditorDemoNuevoProps) {
  const {
    template,
    isArchived,
    isAdmin,
    isDemoSectionOpen,
    handleDemoSectionToggle,
    copyDemoLink,
    demoSearchQuery,
    setDemoSearchQuery,
    demoSearching,
    demoSearchResults,
    selectedDemoUsers,
    setSelectedDemoUsers,
    grantingAccess,
    handleGrantDemoAccess,
    demoUsers,
    loadingDemoUsers,
    revokingUserId,
    handleRevokeDemoAccess,
  } = props;

  // Demo Access Section — only for published templates
  if (!(template.status === 'published' && !isArchived && isAdmin)) return null;

  return (
    <Card className={SECCION} data-testid="editor-demo-nuevo">
      <button
        onClick={handleDemoSectionToggle}
        className="flex w-full items-center justify-between gap-3 border-b border-brand_primary/[0.12] px-[18px] py-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand_accent"
      >
        <div className="flex items-center gap-3">
          <Eye className="h-5 w-5 flex-none text-brand_primary" />
          <div>
            <h3 className={TITULO_TARJETA}>Acceso Demo</h3>
            <p className={TEXTO_SUAVE}>
              {demoUsers.length} usuario{demoUsers.length !== 1 ? 's' : ''} con acceso
            </p>
          </div>
        </div>
        {isDemoSectionOpen ? (
          <ChevronUp className="h-4 w-4 flex-none text-gray-600" />
        ) : (
          <ChevronDown className="h-4 w-4 flex-none text-gray-600" />
        )}
      </button>

      {isDemoSectionOpen && (
        <div className="grid gap-6 px-[18px] py-5">
          {/* Copy demo link */}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={copyDemoLink}>
              <Link2 className="h-4 w-4" />
              Copiar enlace demo
            </Button>
            <span className="break-all text-xs text-gray-600">
              /demo/assessments/{template.id}
            </span>
          </div>

          {/* Add users search */}
          <div>
            <label className={`mb-2 block ${ETIQUETA}`}>
              Agregar usuarios
            </label>
            <div className="relative">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 h-4 w-4 text-gray-600" />
                <Input
                  type="text"
                  value={demoSearchQuery}
                  onChange={(e) => setDemoSearchQuery(e.target.value)}
                  placeholder="Buscar por nombre o email..."
                  className="pl-9 pr-24"
                />
                {demoSearching && (
                  <span className="absolute right-3 text-xs text-gray-600">Buscando...</span>
                )}
              </div>

              {/* Search results dropdown */}
              {demoSearchResults.length > 0 && (
                <div className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-md border border-brand_primary/[0.12] bg-white shadow-lg">
                  {demoSearchResults.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => {
                        if (selectedDemoUsers.includes(u.id)) {
                          setSelectedDemoUsers(prev => prev.filter(id => id !== u.id));
                        } else {
                          setSelectedDemoUsers(prev => [...prev, u.id]);
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left text-sm hover:bg-brand_primary/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand_accent ${
                        selectedDemoUsers.includes(u.id) ? 'bg-gray-100' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-brand_primary">
                          {u.full_name || u.email}
                        </span>
                        {u.full_name && (
                          <span className="ml-2 text-gray-600">{u.email}</span>
                        )}
                      </div>
                      {selectedDemoUsers.includes(u.id) && (
                        <span className="text-xs font-semibold text-gray-800">Seleccionado</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Selected users pills */}
            {selectedDemoUsers.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {selectedDemoUsers.map((uid) => {
                  const u = demoSearchResults.find(r => r.id === uid);
                  return (
                    <span key={uid} className={PILDORA}>
                      {u?.full_name || u?.email || uid}
                      <button
                        onClick={() => setSelectedDemoUsers(prev => prev.filter(id => id !== uid))}
                        className="ml-1 rounded-full text-gray-600 hover:text-brand_primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand_accent"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
                <Button variant="default" size="sm" onClick={handleGrantDemoAccess} disabled={grantingAccess}>
                  <UserPlus className="h-3.5 w-3.5" />
                  {grantingAccess ? 'Otorgando...' : 'Otorgar Acceso'}
                </Button>
              </div>
            )}
          </div>

          {/* Current demo users table */}
          {loadingDemoUsers ? (
            <p className={TEXTO_SUAVE}>Cargando usuarios...</p>
          ) : demoUsers.length === 0 ? (
            <p className={`italic ${TEXTO_SUAVE}`}>
              Ningún usuario tiene acceso demo a este template.
            </p>
          ) : (
            <Table stackOnPhone>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Nombre</TableHeaderCell>
                  <TableHeaderCell>Email</TableHeaderCell>
                  <TableHeaderCell>Acceso otorgado</TableHeaderCell>
                  <TableHeaderCell align="right">Acción</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {demoUsers.map((du) => (
                  <TableRow key={du.id}>
                    <TableCell primary>{du.full_name || '—'}</TableCell>
                    <TableCell label="Email">
                      <span className="break-all text-gray-600">{du.email}</span>
                    </TableCell>
                    <TableCell label="Acceso otorgado">
                      <span className="text-gray-600">{new Date(du.granted_at).toLocaleDateString('es-CL')}</span>
                    </TableCell>
                    <TableCell label="Acción" align="right">
                      <Button
                        variant="danger-outline"
                        size="sm"
                        onClick={() => handleRevokeDemoAccess(du.user_id)}
                        disabled={revokingUserId === du.user_id}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {revokingUserId === du.user_id ? 'Revocando...' : 'Revocar'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}
    </Card>
  );
}
