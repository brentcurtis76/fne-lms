// @vitest-environment jsdom
/**
 * Release GC4, part C1: the editor's «Acceso Demo» section in the new look (not wired into the page yet),
 * gc4.md Part 2 E-12: today's condition, closed/open, the link, the user search (its wait stays in the page's
 * effect: the view only sets the query), the chosen users, the users with access. Every person is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EditorDemoNuevo from '@/components/gestor-nuevo/constructor/EditorDemoNuevo';
import { demoProps, plantilla, RESULTADO_DEMO, runUpdater, TEMPLATE_ID, USUARIO_DEMO } from '../../../helpers/gc4CFakes';

const fetchSpy = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('fetch', fetchSpy);
});

afterEach(() => {
  // No search of its own: even after the page's wait, nothing is asked of the server.
  vi.advanceTimersByTime(1000);
  expect(fetchSpy).not.toHaveBeenCalled();
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchSpy.mockReset();
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('EditorDemoNuevo', () => {
  describe('E-12 today\'s condition', () => {
    it.each([
      ['a draft', { template: plantilla({ status: 'draft' }) }],
      ['an archived template', { isArchived: true }],
      ['a consultor', { isAdmin: false }],
    ])('not drawn for %s', (_label, over) => {
      const { container } = render(<EditorDemoNuevo {...demoProps(over)} />);
      expect(container).toBeEmptyDOMElement();
    });

    it('drawn for an admin on a published template that is not archived', () => {
      render(<EditorDemoNuevo {...demoProps()} />);
      expect(screen.getByTestId('editor-demo-nuevo')).toBeInTheDocument();
    });
  });

  describe('E-12 closed', () => {
    it('heading and count; the head asks the page to toggle; nothing else drawn', () => {
      const props = demoProps();
      render(<EditorDemoNuevo {...props} />);
      expect(screen.getByRole('heading', { level: 3, name: 'Acceso Demo' })).toBeInTheDocument();
      expect(screen.getByText('0 usuarios con acceso')).toBeInTheDocument();
      fireEvent.click(button(/Acceso Demo/));
      expect(props.handleDemoSectionToggle).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Copiar enlace demo')).toBeNull();
      expect(screen.queryByPlaceholderText('Buscar por nombre o email...')).toBeNull();
    });

    it('one user: singular', () => {
      render(<EditorDemoNuevo {...demoProps({ demoUsers: [USUARIO_DEMO] })} />);
      expect(screen.getByText('1 usuario con acceso')).toBeInTheDocument();
    });
  });

  describe('E-12 open', () => {
    it('copy link and the address', () => {
      const props = demoProps({ isDemoSectionOpen: true });
      render(<EditorDemoNuevo {...props} />);
      fireEvent.click(button('Copiar enlace demo'));
      expect(props.copyDemoLink).toHaveBeenCalledTimes(1);
      expect(screen.getByText(`/demo/assessments/${TEMPLATE_ID}`)).toBeInTheDocument();
    });

    it('search: label, placeholder, the page\'s query; typing sets it; «Buscando...» while the page searches', () => {
      const props = demoProps({ isDemoSectionOpen: true, demoSearchQuery: 'in' });
      const { rerender } = render(<EditorDemoNuevo {...props} />);
      expect(screen.getByText('Agregar usuarios')).toBeInTheDocument();
      const input = screen.getByPlaceholderText('Buscar por nombre o email...');
      expect(input).toHaveValue('in');
      expect(input).toHaveAttribute('type', 'text');
      expect(input).not.toHaveAttribute('aria-label');
      fireEvent.change(input, { target: { value: 'inv' } });
      expect(props.setDemoSearchQuery).toHaveBeenCalledWith('inv');
      expect(screen.queryByText('Buscando...')).toBeNull();
      rerender(<EditorDemoNuevo {...demoProps({ isDemoSectionOpen: true, demoSearching: true })} />);
      expect(screen.getByText('Buscando...')).toBeInTheDocument();
    });

    it('results: name and email; a click runs today\'s add/remove updater; «Seleccionado»', () => {
      const other = { id: 'user-busca-2', email: 'sin.nombre@example.test', full_name: '' };
      const props = demoProps({ isDemoSectionOpen: true, demoSearchResults: [RESULTADO_DEMO, other] });
      const { rerender } = render(<EditorDemoNuevo {...props} />);
      const first = button(/Buscada Inventada/);
      expect(first).toHaveTextContent('busca.inventada@example.test');
      expect(button('sin.nombre@example.test')).toBeInTheDocument();
      fireEvent.click(first);
      expect(runUpdater(props.setSelectedDemoUsers, [] as string[])).toEqual(['user-busca-1']);
      expect(screen.queryByText('Seleccionado')).toBeNull();

      const chosen = demoProps({
        isDemoSectionOpen: true,
        demoSearchResults: [RESULTADO_DEMO, other],
        selectedDemoUsers: ['user-busca-1'],
      });
      rerender(<EditorDemoNuevo {...chosen} />);
      const again = screen.getAllByRole('button', { name: /Buscada Inventada/ })[0];
      expect(within(again).getByText('Seleccionado')).toBeInTheDocument();
      fireEvent.click(again);
      expect(runUpdater(chosen.setSelectedDemoUsers, ['user-busca-1', 'x'])).toEqual(['x']);
    });

    it('chosen pills: the name, or the email, or the id; the pill\'s X removes it; «Otorgar Acceso»', () => {
      const props = demoProps({
        isDemoSectionOpen: true,
        demoSearchResults: [RESULTADO_DEMO],
        selectedDemoUsers: ['user-busca-1', 'id-sin-resultado'],
      });
      render(<EditorDemoNuevo {...props} />);
      const pill = screen.getAllByText('Buscada Inventada').find((el) => el.tagName === 'SPAN' && el.querySelector('button'))!;
      expect(pill).toBeTruthy();
      expect(screen.getByText('id-sin-resultado')).toBeInTheDocument();
      fireEvent.click(within(pill).getByRole('button'));
      expect(runUpdater(props.setSelectedDemoUsers, ['user-busca-1', 'id-sin-resultado'])).toEqual(['id-sin-resultado']);
      fireEvent.click(button('Otorgar Acceso'));
      expect(props.handleGrantDemoAccess).toHaveBeenCalledTimes(1);
    });

    it('granting: «Otorgando...», disabled', () => {
      render(
        <EditorDemoNuevo {...demoProps({ isDemoSectionOpen: true, selectedDemoUsers: ['u'], grantingAccess: true })} />
      );
      expect(button('Otorgando...')).toBeDisabled();
    });

    it('users loading, then none', () => {
      const { rerender } = render(<EditorDemoNuevo {...demoProps({ isDemoSectionOpen: true, loadingDemoUsers: true })} />);
      expect(screen.getByText('Cargando usuarios...')).toBeInTheDocument();
      rerender(<EditorDemoNuevo {...demoProps({ isDemoSectionOpen: true })} />);
      expect(screen.getByText('Ningún usuario tiene acceso demo a este template.')).toBeInTheDocument();
      expect(screen.queryByRole('table')).toBeNull();
    });

    it('users with access: four headers, name, email, date es-CL, «Revocar» / «Revocando...»', () => {
      const nameless = { ...USUARIO_DEMO, id: 'grant-2', user_id: 'user-demo-2', full_name: '', email: 'otra@example.test' };
      const props = demoProps({ isDemoSectionOpen: true, demoUsers: [USUARIO_DEMO, nameless] });
      const { rerender } = render(<EditorDemoNuevo {...props} />);
      const table = screen.getByRole('table');
      for (const h of ['Nombre', 'Email', 'Acceso otorgado', 'Acción']) {
        expect(within(table).getByRole('columnheader', { name: h })).toBeInTheDocument();
      }
      expect(within(table).getByText('Persona Inventada')).toBeInTheDocument();
      expect(within(table).getByText('demo.inventada@example.test')).toBeInTheDocument();
      expect(within(table).getByText('—')).toBeInTheDocument();
      expect(
        within(table).getAllByText(new Date(USUARIO_DEMO.granted_at).toLocaleDateString('es-CL'))
      ).toHaveLength(2);
      const revokes = within(table).getAllByRole('button', { name: 'Revocar' });
      fireEvent.click(revokes[0]);
      expect(props.handleRevokeDemoAccess).toHaveBeenCalledWith('user-demo-1');

      rerender(<EditorDemoNuevo {...demoProps({ isDemoSectionOpen: true, demoUsers: [USUARIO_DEMO, nameless], revokingUserId: 'user-demo-2' })} />);
      expect(button('Revocando...')).toBeDisabled();
      expect(button('Revocar')).toBeEnabled();
    });
  });
});
