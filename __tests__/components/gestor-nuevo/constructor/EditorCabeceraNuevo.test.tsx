// @vitest-environment jsdom
/**
 * Release GC4, part C1: the head of the template editor in the new look (not wired into the page yet), one
 * case per state of gc4.md Part 2 it draws (E-4 banner, E-5 card and edit form, E-6 draft bar, E-7 publish
 * step, E-8 archived bar, E-9 published bar, E-10 inline questions), with today's words, test ids, `aria-*`,
 * `title`s and conditions. The questions stay inline (D5): no pop-up, no browser box. Every template is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EditorCabeceraNuevo from '@/components/gestor-nuevo/constructor/EditorCabeceraNuevo';
import {
  cabeceraArchivada,
  cabeceraProps,
  cabeceraPublicada,
  plantilla,
  TEMPLATE_ID,
} from '../../../helpers/gc4CFakes';

const fetchSpy = vi.fn();
const confirmSpy = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('confirm', confirmSpy);
});

afterEach(() => {
  // The view asks nothing of the server and never opens the browser's box.
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(confirmSpy).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  cleanup();
  vi.unstubAllGlobals();
  fetchSpy.mockReset();
  confirmSpy.mockReset();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const noButton = (name: string | RegExp) => expect(screen.queryByRole('button', { name })).toBeNull();

describe('EditorCabeceraNuevo', () => {
  it('back link to the list', () => {
    render(<EditorCabeceraNuevo {...cabeceraProps()} />);
    expect(screen.getByRole('link', { name: 'Volver a la lista' })).toHaveAttribute('href', '/admin/assessment-builder');
  });

  describe('E-4 the «registros en uso» notice', () => {
    it('shown on a published template with answers, today\'s words and plurals', () => {
      render(
        <EditorCabeceraNuevo
          {...cabeceraPublicada({ usageStats: { instanceCount: 2, responseCount: 1, hasResponses: true } })}
        />
      );
      const notice = screen.getByText('Este template tiene registros en uso').closest('[data-tone]') as HTMLElement;
      expect(notice).toHaveAttribute('data-tone', 'warning');
      expect(notice.textContent?.replace(/\s+/g, ' ')).toContain(
        'Hay 2 registros asignados con 1 respuesta registrada. Los cambios que realices afectarán a los nuevos registros. Las respuestas existentes mantendrán su snapshot actual.'
      );
    });

    it('singular words for one of each', () => {
      render(
        <EditorCabeceraNuevo
          {...cabeceraPublicada({ usageStats: { instanceCount: 1, responseCount: 3, hasResponses: true } })}
        />
      );
      expect(screen.getByText(/Hay 1 registro asignado con 3 respuestas registradas\./)).toBeInTheDocument();
    });

    it('not shown on a draft, nor without answers', () => {
      const { rerender } = render(
        <EditorCabeceraNuevo {...cabeceraProps({ usageStats: { instanceCount: 2, responseCount: 1, hasResponses: true } })} />
      );
      expect(screen.queryByText('Este template tiene registros en uso')).toBeNull();
      rerender(
        <EditorCabeceraNuevo {...cabeceraPublicada({ usageStats: { instanceCount: 2, responseCount: 0, hasResponses: false } })} />
      );
      expect(screen.queryByText('Este template tiene registros en uso')).toBeNull();
    });
  });

  describe('E-5 the template card', () => {
    it('name, status badge with today\'s word and tone, vía words, version, description', () => {
      render(<EditorCabeceraNuevo {...cabeceraProps()} />);
      expect(screen.getByRole('heading', { level: 2, name: 'Registro inventado' })).toBeInTheDocument();
      const badge = screen.getByTestId('template-status-badge');
      expect(badge).toHaveTextContent('Borrador');
      expect(badge).toHaveAttribute('data-tone', 'warning');
      expect(screen.getByText('Descripción inventada')).toBeInTheDocument();
      expect(screen.getByText('Vía de Evolución: Evaluación')).toBeInTheDocument();
      expect(screen.getByText('Versión: 3')).toBeInTheDocument();
    });

    it('published badge success, archived template reads its status word', () => {
      const { rerender } = render(<EditorCabeceraNuevo {...cabeceraPublicada()} />);
      expect(screen.getByTestId('template-status-badge')).toHaveTextContent('Publicado');
      expect(screen.getByTestId('template-status-badge')).toHaveAttribute('data-tone', 'success');
      rerender(<EditorCabeceraNuevo {...cabeceraProps({ template: plantilla({ status: 'archived' }) })} />);
      expect(screen.getByTestId('template-status-badge')).toHaveTextContent('Archivado');
      expect(screen.getByTestId('template-status-badge')).toHaveAttribute('data-tone', 'neutral');
    });

    it('edit icon only when canEdit; history always; both with today\'s aria-label and title', () => {
      const props = cabeceraProps();
      const { rerender } = render(<EditorCabeceraNuevo {...props} />);
      const edit = button('Editar información del template');
      expect(edit).toHaveAttribute('title', 'Editar información');
      fireEvent.click(edit);
      expect(props.setIsEditingTemplate).toHaveBeenCalledWith(true);
      const history = button('Ver historial de versiones');
      expect(history).toHaveAttribute('title', 'Historial de versiones');
      fireEvent.click(history);
      expect(props.openVersionHistory).toHaveBeenCalledTimes(1);

      rerender(<EditorCabeceraNuevo {...cabeceraProps({ canEdit: false })} />);
      noButton('Editar información del template');
      expect(button('Ver historial de versiones')).toBeInTheDocument();
    });

    it('the inline edit form: fields set the page\'s form, Guardar saves, Cancelar restores', () => {
      const props = cabeceraProps({ isEditingTemplate: true, templateForm: { name: 'Nombre a medias', description: 'Texto' } });
      render(<EditorCabeceraNuevo {...props} />);
      expect(screen.getByText('Nombre')).toBeInTheDocument();
      expect(screen.getByText('Descripción')).toBeInTheDocument();
      noButton('Ver historial de versiones');
      expect(screen.queryByTestId('template-status-badge')).toBeNull();

      const name = screen.getByDisplayValue('Nombre a medias');
      fireEvent.change(name, { target: { value: 'Nombre nuevo' } });
      expect(props.setTemplateForm).toHaveBeenLastCalledWith({ name: 'Nombre nuevo', description: 'Texto' });
      const description = screen.getByDisplayValue('Texto');
      expect(description.tagName).toBe('TEXTAREA');
      fireEvent.change(description, { target: { value: 'Otro' } });
      expect(props.setTemplateForm).toHaveBeenLastCalledWith({ name: 'Nombre a medias', description: 'Otro' });

      fireEvent.click(button('Guardar'));
      expect(props.handleUpdateTemplate).toHaveBeenCalledTimes(1);
      fireEvent.click(button('Cancelar'));
      expect(props.setIsEditingTemplate).toHaveBeenCalledWith(false);
      expect(props.setTemplateForm).toHaveBeenLastCalledWith({ name: 'Registro inventado', description: 'Descripción inventada' });
    });

    it('saving: «Guardando...», disabled', () => {
      render(<EditorCabeceraNuevo {...cabeceraProps({ isEditingTemplate: true, isSaving: true })} />);
      expect(button('Guardando...')).toBeDisabled();
    });
  });

  describe('E-6 the draft bar', () => {
    it('admin: edit-mode line, Eliminar, Calibración link, Publicar', () => {
      const props = cabeceraProps();
      render(<EditorCabeceraNuevo {...props} />);
      expect(screen.getByText('Modo edición - Puedes modificar el template')).toBeInTheDocument();
      const del = button('Eliminar');
      expect(del).toHaveAttribute('title', 'Eliminar template');
      fireEvent.click(del);
      expect(props.handleDelete).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('link', { name: 'Calibración' })).toHaveAttribute(
        'href',
        `/admin/assessment-builder/${TEMPLATE_ID}/expectations`
      );
      const publish = screen.getByTestId('publish-btn');
      expect(publish).toHaveTextContent('Publicar');
      expect(publish).toHaveAttribute('title', 'Publicar template');
      expect(publish).toBeEnabled();
      fireEvent.click(publish);
      expect(props.handlePublish).toHaveBeenCalledTimes(1);
    });

    it('no modules: Publicar off with today\'s title; publishing: «Publicando...»; deleting: «Eliminando...»', () => {
      const { rerender } = render(<EditorCabeceraNuevo {...cabeceraProps({ modules: [] })} />);
      expect(screen.getByTestId('publish-btn')).toBeDisabled();
      expect(screen.getByTestId('publish-btn')).toHaveAttribute(
        'title',
        'Agrega prácticas generativas e indicadores antes de publicar'
      );
      rerender(<EditorCabeceraNuevo {...cabeceraProps({ isPublishing: true, isDeleting: true })} />);
      expect(screen.getByTestId('publish-btn')).toHaveTextContent('Publicando...');
      expect(screen.getByTestId('publish-btn')).toBeDisabled();
      expect(button('Eliminando...')).toBeDisabled();
    });

    it('consultor: read-only line, only Calibración', () => {
      render(<EditorCabeceraNuevo {...cabeceraProps({ isAdmin: false, canEdit: false })} />);
      expect(screen.getByText('Modo lectura - Solo visualización')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Calibración' })).toBeInTheDocument();
      noButton('Eliminar');
      expect(screen.queryByTestId('publish-btn')).toBeNull();
    });
  });

  describe('E-7 the publish step (inline)', () => {
    it('asking: question, the page\'s preview line, «Sí, publicar» and «Cancelar»', () => {
      const props = cabeceraProps({
        publishStep: 'confirm',
        deliveryPreviewText: 'Al publicar, 4 curso(s) con docente asignado recibirán este registro.',
      });
      render(<EditorCabeceraNuevo {...props} />);
      expect(screen.queryByTestId('publish-btn')).toBeNull();
      expect(screen.getByText('¿Publicar este template?')).toBeInTheDocument();
      expect(screen.getByTestId('publish-delivery-preview')).toHaveTextContent(
        'Al publicar, 4 curso(s) con docente asignado recibirán este registro.'
      );
      const yes = screen.getByTestId('publish-confirm-btn');
      expect(yes).toHaveTextContent('Sí, publicar');
      fireEvent.click(yes);
      expect(props.executePublish).toHaveBeenCalledTimes(1);
      const no = screen.getByTestId('publish-cancel-btn');
      expect(no).toHaveTextContent('Cancelar');
      fireEvent.click(no);
      expect(props.setPublishStep).toHaveBeenCalledWith(null);
    });

    it('loading and error lines are drawn as the page gives them', () => {
      const { rerender } = render(<EditorCabeceraNuevo {...cabeceraProps({ publishStep: 'confirm' })} />);
      expect(screen.getByTestId('publish-delivery-preview')).toHaveTextContent('Calculando cuántos cursos lo recibirán…');
      rerender(
        <EditorCabeceraNuevo
          {...cabeceraProps({
            publishStep: 'confirm',
            deliveryPreviewText: 'No se pudo calcular cuántos cursos lo recibirán. Puede publicar igualmente.',
          })}
        />
      );
      expect(screen.getByTestId('publish-delivery-preview')).toHaveTextContent(
        'No se pudo calcular cuántos cursos lo recibirán. Puede publicar igualmente.'
      );
    });

    it('a consultor never sees it', () => {
      render(<EditorCabeceraNuevo {...cabeceraProps({ isAdmin: false, publishStep: 'confirm' })} />);
      expect(screen.queryByText('¿Publicar este template?')).toBeNull();
      expect(screen.queryByTestId('publish-confirm-btn')).toBeNull();
    });
  });

  describe('E-8 the archived bar', () => {
    it('admin: line, Eliminar, Restaurar, «Editar (Nueva Versión)»', () => {
      const props = cabeceraArchivada();
      render(<EditorCabeceraNuevo {...props} />);
      expect(screen.getByText('Template archivado v3 - No disponible para nuevos registros')).toBeInTheDocument();
      fireEvent.click(button('Eliminar'));
      expect(props.handleDelete).toHaveBeenCalledTimes(1);
      fireEvent.click(button('Restaurar'));
      expect(props.handleRestore).toHaveBeenCalledTimes(1);
      fireEvent.click(button('Editar (Nueva Versión)'));
      expect(props.confirmDuplicate).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('link', { name: 'Calibración' })).toBeNull();
      expect(screen.queryByTestId('publish-btn')).toBeNull();
    });

    it('busy words, disabled', () => {
      render(<EditorCabeceraNuevo {...cabeceraArchivada({ isArchiving: true, isDuplicating: true, isDeleting: true })} />);
      expect(button('Restaurando...')).toBeDisabled();
      expect(button('Creando borrador...')).toBeDisabled();
      expect(button('Eliminando...')).toBeDisabled();
    });

    it('consultor: the line only', () => {
      render(<EditorCabeceraNuevo {...cabeceraArchivada({ isAdmin: false })} />);
      expect(screen.getByText('Template archivado v3 - No disponible para nuevos registros')).toBeInTheDocument();
      noButton('Restaurar');
      noButton('Eliminar');
      noButton('Editar (Nueva Versión)');
    });
  });

  describe('E-9 the published bar', () => {
    it('admin: line with answers, Probar Demo, Archivar, Calibración, Duplicar', () => {
      const props = cabeceraPublicada({ usageStats: { instanceCount: 1, responseCount: 5, hasResponses: true } });
      render(<EditorCabeceraNuevo {...props} />);
      expect(screen.getByText('Template publicado v3 - Puedes editar')).toBeInTheDocument();
      expect(screen.getByText('(con 5 respuestas)')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Probar Demo' })).toHaveAttribute('href', `/demo/assessments/${TEMPLATE_ID}`);
      expect(screen.getByRole('link', { name: 'Calibración' })).toHaveAttribute(
        'href',
        `/admin/assessment-builder/${TEMPLATE_ID}/expectations`
      );
      const archive = button('Archivar');
      expect(archive).toHaveAttribute('title', 'Archivar template');
      fireEvent.click(archive);
      expect(props.confirmArchive).toHaveBeenCalledTimes(1);
      const dup = button('Duplicar');
      expect(dup).toHaveAttribute('title', 'Crear copia borrador');
      fireEvent.click(dup);
      expect(props.confirmDuplicate).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('publish-btn')).toBeNull();
    });

    it('busy words, disabled; no answers: no count', () => {
      render(<EditorCabeceraNuevo {...cabeceraPublicada({ isArchiving: true, isDuplicating: true })} />);
      expect(button('Archivando...')).toBeDisabled();
      expect(button('Duplicando...')).toBeDisabled();
      expect(screen.queryByText(/\(con \d+ respuestas\)/)).toBeNull();
    });

    it('consultor: read-only line, the two links, no admin button', () => {
      render(<EditorCabeceraNuevo {...cabeceraPublicada({ isAdmin: false, canEdit: false })} />);
      expect(screen.getByText('Template publicado v3 - Solo lectura')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Probar Demo' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Calibración' })).toBeInTheDocument();
      noButton('Archivar');
      noButton('Duplicar');
    });
  });

  describe('E-10 inline questions, one key at a time', () => {
    const pending = (key: string) => ({ key, onConfirm: vi.fn() });

    it('delete-draft-template: «¿Eliminar?» / «Cancelar» in place of Eliminar', () => {
      const props = cabeceraProps({ pendingConfirm: pending('delete-draft-template') });
      render(<EditorCabeceraNuevo {...props} />);
      noButton('Eliminar');
      fireEvent.click(button('¿Eliminar?'));
      expect(props.executeConfirm).toHaveBeenCalledTimes(1);
      fireEvent.click(button('Cancelar'));
      expect(props.cancelConfirm).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('publish-btn')).toBeInTheDocument();
    });

    it('archive-template: «¿Archivar?» in place of Archivar; Duplicar stays', () => {
      const props = cabeceraPublicada({ pendingConfirm: pending('archive-template') });
      render(<EditorCabeceraNuevo {...props} />);
      noButton('Archivar');
      fireEvent.click(button('¿Archivar?'));
      expect(props.executeConfirm).toHaveBeenCalledTimes(1);
      expect(button('Duplicar')).toBeInTheDocument();
    });

    it('duplicate-template on a published template: «¿Confirmar?» in place of Duplicar; Archivar stays', () => {
      const props = cabeceraPublicada({ pendingConfirm: pending('duplicate-template') });
      render(<EditorCabeceraNuevo {...props} />);
      noButton('Duplicar');
      fireEvent.click(button('¿Confirmar?'));
      expect(props.executeConfirm).toHaveBeenCalledTimes(1);
      fireEvent.click(button('Cancelar'));
      expect(props.cancelConfirm).toHaveBeenCalledTimes(1);
      expect(button('Archivar')).toBeInTheDocument();
    });

    it('duplicate-template on an archived template: «¿Confirmar?» in place of «Editar (Nueva Versión)»', () => {
      const props = cabeceraArchivada({ pendingConfirm: pending('duplicate-template') });
      render(<EditorCabeceraNuevo {...props} />);
      noButton('Editar (Nueva Versión)');
      fireEvent.click(button('¿Confirmar?'));
      expect(props.executeConfirm).toHaveBeenCalledTimes(1);
      expect(button('Restaurar')).toBeInTheDocument();
    });

    it('a key of the tree changes nothing here', () => {
      render(<EditorCabeceraNuevo {...cabeceraProps({ pendingConfirm: pending('delete-objective-obj-1') })} />);
      expect(button('Eliminar')).toBeInTheDocument();
      noButton('¿Eliminar?');
    });

    it('a consultor never sees a question, whatever the key', () => {
      render(
        <EditorCabeceraNuevo {...cabeceraPublicada({ isAdmin: false, pendingConfirm: pending('archive-template') })} />
      );
      noButton('¿Archivar?');
      const bar = screen.getByText('Template publicado v3 - Solo lectura').closest('div')?.parentElement as HTMLElement;
      expect(within(bar).queryAllByRole('button')).toHaveLength(0);
    });
  });
});
