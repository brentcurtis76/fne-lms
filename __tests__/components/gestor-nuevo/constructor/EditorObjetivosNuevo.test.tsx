// @vitest-environment jsdom
/**
 * Release GC4, part C1: the editor's tree in the new look (not wired into the page yet), gc4.md Part 2 E-11
 * (empty, objective closed/open, module expanded, indicator rows) and the tree's E-10 inline questions, with
 * today's words, test ids, `aria-label`s, `aria-expanded`, `title`s and conditions. Every row is invented.
 */
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EditorObjetivosNuevo from '@/components/gestor-nuevo/constructor/EditorObjetivosNuevo';
import { arbolAbierto, modulo, objetivo, objetivosProps, runUpdater } from '../../../helpers/gc4CFakes';

const fetchSpy = vi.fn();
const confirmSpy = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchSpy);
  vi.stubGlobal('confirm', confirmSpy);
});

afterEach(() => {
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

describe('EditorObjetivosNuevo', () => {
  describe('E-11 empty', () => {
    it('heading, count, today\'s sentence, «Agregar Proceso Generativo» twice when canEdit', () => {
      const props = objetivosProps();
      render(<EditorObjetivosNuevo {...props} />);
      expect(screen.getByRole('heading', { level: 3, name: 'Procesos Generativos' })).toBeInTheDocument();
      expect(screen.getByText('0 objetivos')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 4, name: 'Sin procesos generativos' })).toBeInTheDocument();
      expect(
        screen.getByText(
          'Agrega procesos generativos para organizar las prácticas generativas e indicadores que componen el registro'
        )
      ).toBeInTheDocument();
      const adds = screen.getAllByRole('button', { name: 'Agregar Proceso Generativo' });
      expect(adds).toHaveLength(2);
      expect(adds[0]).toHaveAttribute('data-testid', 'add-objective-btn');
      expect(adds[1]).not.toHaveAttribute('data-testid');
      fireEvent.click(adds[0]);
      fireEvent.click(adds[1]);
      expect(props.openObjectiveModal).toHaveBeenCalledTimes(2);
      expect(props.openObjectiveModal).toHaveBeenNthCalledWith(1);
      expect(props.openObjectiveModal).toHaveBeenNthCalledWith(2);
    });

    it('without canEdit: no add button', () => {
      render(<EditorObjetivosNuevo {...objetivosProps({ canEdit: false })} />);
      expect(screen.getByText('Sin procesos generativos')).toBeInTheDocument();
      noButton('Agregar Proceso Generativo');
      expect(screen.queryByTestId('add-objective-btn')).toBeNull();
    });
  });

  describe('E-11 objective closed', () => {
    it('card, number, name, module count, description; the toggle keeps today\'s aria and runs today\'s updater', () => {
      const props = objetivosProps({
        objectives: [objetivo(), objetivo({ id: 'obj-2', name: 'Segundo inventado', description: undefined })],
        modules: [modulo(), modulo({ id: 'mod-2', name: 'Otra práctica' })],
      });
      render(<EditorObjetivosNuevo {...props} />);
      expect(screen.getByText('2 objetivos')).toBeInTheDocument();
      const cards = screen.getAllByTestId('objective-card');
      expect(cards).toHaveLength(2);
      expect(within(cards[0]).getByText('#1')).toBeInTheDocument();
      expect(within(cards[0]).getByText('2 prácticas generativas')).toBeInTheDocument();
      expect(within(cards[0]).getByText('Un proceso inventado')).toBeInTheDocument();
      expect(within(cards[1]).getByText('#2')).toBeInTheDocument();
      expect(within(cards[1]).getByText('0 prácticas generativas')).toBeInTheDocument();
      expect(screen.queryByTestId('module-card')).toBeNull();

      const toggle = button('Expandir proceso generativo: Proceso inventado');
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(toggle);
      const before = props.objectives;
      const after = runUpdater(props.setObjectives, before);
      expect(after[0].isExpanded).toBe(true);
      expect(after[1]).toBe(before[1]);
    });

    it('one module: singular word', () => {
      render(<EditorObjetivosNuevo {...objetivosProps({ objectives: [objetivo()], modules: [modulo()] })} />);
      expect(screen.getByText('1 objetivo')).toBeInTheDocument();
      expect(screen.getByText('1 práctica generativa')).toBeInTheDocument();
    });

    it('edit and delete with today\'s aria-label and title; only when canEdit', () => {
      const props = objetivosProps({ objectives: [objetivo()] });
      const { rerender } = render(<EditorObjetivosNuevo {...props} />);
      const edit = button('Editar proceso generativo: Proceso inventado');
      expect(edit).toHaveAttribute('title', 'Editar proceso generativo');
      fireEvent.click(edit);
      expect(props.openObjectiveModal).toHaveBeenCalledWith(props.objectives[0]);
      const del = button('Eliminar proceso generativo: Proceso inventado');
      expect(del).toHaveAttribute('title', 'Eliminar proceso generativo');
      fireEvent.click(del);
      expect(props.confirmDeleteObjective).toHaveBeenCalledWith(props.objectives[0]);

      rerender(<EditorObjetivosNuevo {...objetivosProps({ objectives: [objetivo()], canEdit: false })} />);
      noButton('Editar proceso generativo: Proceso inventado');
      noButton('Eliminar proceso generativo: Proceso inventado');
      expect(button('Expandir proceso generativo: Proceso inventado')).toBeInTheDocument();
    });
  });

  describe('E-11 objective open', () => {
    it('open toggle reads «Contraer», aria-expanded true; modules heading and «Agregar Práctica Generativa»', () => {
      const props = objetivosProps({ objectives: [objetivo({ isExpanded: true })], modules: [modulo()] });
      render(<EditorObjetivosNuevo {...props} />);
      expect(button('Contraer proceso generativo: Proceso inventado')).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByRole('heading', { level: 4, name: 'Prácticas Generativas (1)' })).toBeInTheDocument();
      const add = screen.getByTestId('add-module-btn');
      expect(add).toHaveTextContent('Agregar Práctica Generativa');
      fireEvent.click(add);
      expect(props.openModuleModal).toHaveBeenCalledWith('obj-1');
    });

    it('no modules: today\'s line, its second sentence only when canEdit', () => {
      const { rerender } = render(
        <EditorObjetivosNuevo {...objetivosProps({ objectives: [objetivo({ isExpanded: true })] })} />
      );
      expect(
        screen.getByText('Sin prácticas generativas. Agrega prácticas generativas usando el botón de arriba.')
      ).toBeInTheDocument();
      rerender(
        <EditorObjetivosNuevo {...objetivosProps({ objectives: [objetivo({ isExpanded: true })], canEdit: false })} />
      );
      expect(screen.getByText(/^Sin prácticas generativas\.\s*$/)).toBeInTheDocument();
      expect(screen.queryByTestId('add-module-btn')).toBeNull();
    });

    it('module row closed: number, name, description; toggle, preview, edit, delete', () => {
      const props = objetivosProps({ objectives: [objetivo({ isExpanded: true })], modules: [modulo()] });
      render(<EditorObjetivosNuevo {...props} />);
      const card = screen.getByTestId('module-card');
      expect(within(card).getByText('#1')).toBeInTheDocument();
      expect(within(card).getByText('Una práctica inventada')).toBeInTheDocument();
      fireEvent.click(within(card).getByRole('button', { name: /^#1 Práctica inventada/ }));
      expect(props.toggleModuleExpand).toHaveBeenCalledWith('mod-1');
      const preview = button('Vista previa del evaluador: Práctica inventada');
      expect(preview).toHaveAttribute('title', 'Vista previa del evaluador');
      fireEvent.click(preview);
      expect(props.openModulePreview).toHaveBeenCalledWith(props.modules[0]);
      const edit = button('Editar práctica generativa: Práctica inventada');
      expect(edit).toHaveAttribute('title', 'Editar práctica generativa');
      fireEvent.click(edit);
      expect(props.openModuleModal).toHaveBeenCalledWith('obj-1', props.modules[0]);
      const del = button('Eliminar práctica generativa: Práctica inventada');
      expect(del).toHaveAttribute('title', 'Eliminar práctica generativa');
      fireEvent.click(del);
      expect(props.confirmDeleteModule).toHaveBeenCalledWith(props.modules[0]);
      expect(screen.queryByTestId('add-indicator-btn')).toBeNull();
    });

    it('read-only: preview stays, edit and delete go', () => {
      render(
        <EditorObjetivosNuevo
          {...objetivosProps({ objectives: [objetivo({ isExpanded: true })], modules: [modulo()], canEdit: false })}
        />
      );
      expect(button('Vista previa del evaluador: Práctica inventada')).toBeInTheDocument();
      noButton('Editar práctica generativa: Práctica inventada');
      noButton('Eliminar práctica generativa: Práctica inventada');
    });
  });

  describe('E-11 module expanded and indicator rows', () => {
    it('indicators not loaded yet: «Cargando indicadores...»', () => {
      render(
        <EditorObjetivosNuevo
          {...objetivosProps({ objectives: [objetivo({ isExpanded: true })], modules: [modulo({ isExpanded: true })] })}
        />
      );
      expect(screen.getByText('Cargando indicadores...')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 5, name: 'Indicadores (0)' })).toBeInTheDocument();
    });

    it('loaded, none: today\'s line with or without its second sentence', () => {
      const tree = { objectives: [objetivo({ isExpanded: true })], modules: [modulo({ isExpanded: true, indicatorsLoaded: true, indicators: [] })] };
      const { rerender } = render(<EditorObjetivosNuevo {...objetivosProps(tree)} />);
      expect(screen.getByText('Sin indicadores. Agrega indicadores usando el botón de arriba.')).toBeInTheDocument();
      rerender(<EditorObjetivosNuevo {...objetivosProps({ ...tree, canEdit: false })} />);
      expect(screen.getByText(/^Sin indicadores\.\s*$/)).toBeInTheDocument();
    });

    it('rows: instructions, number, lock title, code, name, category word; add, edit, delete', () => {
      const props = objetivosProps(arbolAbierto());
      render(<EditorObjetivosNuevo {...props} />);
      expect(screen.getByText('Instrucciones:')).toBeInTheDocument();
      expect(screen.getByText('Instrucciones inventadas')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 5, name: 'Indicadores (2)' })).toBeInTheDocument();

      const add = screen.getByTestId('add-indicator-btn');
      expect(add).toHaveTextContent('Agregar');
      fireEvent.click(add);
      expect(props.openIndicatorModal).toHaveBeenCalledWith('mod-1');

      const rows = screen.getAllByTestId('indicator-row');
      expect(rows).toHaveLength(2);
      expect(within(rows[0]).getByText('#1')).toBeInTheDocument();
      expect(within(rows[0]).getByTitle('Indicador de cobertura bloqueado (primer indicador)')).toBeInTheDocument();
      expect(within(rows[0]).getByText('C-01')).toBeInTheDocument();
      expect(within(rows[0]).getByText('Cobertura')).toHaveAttribute('data-tone', 'neutral');
      expect(within(rows[1]).getByText('Profundidad')).toHaveAttribute('data-tone', 'neutral');
      expect(within(rows[1]).queryByTitle(/bloqueado/)).toBeNull();

      const indicators = props.modules[0].indicators!;
      const edit = button('Editar indicador: Profundidad inventada');
      expect(edit).toHaveAttribute('title', 'Editar indicador');
      fireEvent.click(edit);
      expect(props.openIndicatorModal).toHaveBeenLastCalledWith('mod-1', indicators[1]);
      expect(button('Editar indicador: Cobertura inventada')).toBeInTheDocument();

      // The locked first cobertura cannot be deleted.
      noButton('Eliminar indicador: Cobertura inventada');
      const del = button('Eliminar indicador: Profundidad inventada');
      expect(del).toHaveAttribute('title', 'Eliminar indicador');
      fireEvent.click(del);
      expect(props.confirmDeleteIndicator).toHaveBeenCalledWith('mod-1', indicators[1]);
    });

    it('read-only rows: no add, edit or delete', () => {
      render(<EditorObjetivosNuevo {...objetivosProps({ ...arbolAbierto(), canEdit: false })} />);
      expect(screen.getAllByTestId('indicator-row')).toHaveLength(2);
      expect(screen.queryByTestId('add-indicator-btn')).toBeNull();
      noButton(/Editar indicador/);
      noButton(/Eliminar indicador/);
    });
  });

  describe('E-10 the tree\'s inline questions', () => {
    const pending = (key: string) => ({ key, onConfirm: vi.fn() });

    it.each([
      ['delete-objective-obj-1', 'Eliminar proceso generativo: Proceso inventado'],
      ['delete-module-mod-1', 'Eliminar práctica generativa: Práctica inventada'],
      ['delete-indicator-ind-prof', 'Eliminar indicador: Profundidad inventada'],
    ])('%s: «¿Eliminar?» / «Cancelar» in place of its delete button only', (key, asker) => {
      const props = objetivosProps({ ...arbolAbierto(), pendingConfirm: pending(key) });
      render(<EditorObjetivosNuevo {...props} />);
      noButton(asker);
      const yes = screen.getAllByRole('button', { name: '¿Eliminar?' });
      expect(yes).toHaveLength(1);
      fireEvent.click(yes[0]);
      expect(props.executeConfirm).toHaveBeenCalledTimes(1);
      fireEvent.click(button('Cancelar'));
      expect(props.cancelConfirm).toHaveBeenCalledTimes(1);
      // The other delete buttons stay.
      const deletes = screen.getAllByRole('button', { name: /^Eliminar / });
      expect(deletes).toHaveLength(2);
    });

    it('a key of the head changes nothing in the tree', () => {
      render(<EditorObjetivosNuevo {...objetivosProps({ ...arbolAbierto(), pendingConfirm: pending('duplicate-template') })} />);
      noButton('¿Eliminar?');
      expect(screen.getAllByRole('button', { name: /^Eliminar / })).toHaveLength(3);
    });
  });

  describe('narrow phones (send-back 2)', () => {
    it('every «Agregar …» button may wrap its label and stays within its card in the new look', () => {
      const { rerender } = render(<EditorObjetivosNuevo {...objetivosProps()} />);
      const empties = screen.getAllByRole('button', { name: 'Agregar Proceso Generativo' });
      expect(empties).toHaveLength(2);
      rerender(<EditorObjetivosNuevo {...objetivosProps(arbolAbierto())} />);
      const adds = [
        screen.getByTestId('add-objective-btn'),
        screen.getByTestId('add-module-btn'),
        screen.getByTestId('add-indicator-btn'),
        empties[1],
      ];
      for (const add of adds) {
        expect(add).toHaveClass('nuevo:whitespace-normal', 'nuevo:max-w-full');
        expect(add).not.toHaveClass('shrink-0');
        expect(add).not.toHaveClass('flex-none');
      }
      // The header rows that hold them wrap, so a button can go under its heading.
      expect(screen.getByTestId('add-module-btn').parentElement).toHaveClass('flex-wrap');
      expect(screen.getByTestId('add-indicator-btn').parentElement).toHaveClass('flex-wrap');
      expect(screen.getByTestId('add-objective-btn').parentElement).toHaveClass('flex-wrap');
    });

    it('objective and module rows: the title shrinks and the icon buttons wrap to their own line, kept together', () => {
      const props = objetivosProps(arbolAbierto());
      render(<EditorObjetivosNuevo {...props} />);

      // Objective row.
      const objToggle = button('Contraer proceso generativo: Proceso inventado');
      const objTitle = objToggle.parentElement as HTMLElement;
      expect(objTitle).toHaveClass('min-w-0', 'flex-1', 'basis-44');
      const objRow = objTitle.parentElement as HTMLElement;
      expect(objRow).toHaveClass('flex', 'flex-wrap');
      const objEdit = button('Editar proceso generativo: Proceso inventado');
      const objActions = objEdit.parentElement as HTMLElement;
      expect(objActions).toHaveClass('ml-auto', 'flex');
      expect(objActions.parentElement).toBe(objRow);
      expect(within(objActions).getByRole('button', { name: 'Eliminar proceso generativo: Proceso inventado' })).toBeInTheDocument();
      expect(within(objToggle).getByText('Proceso inventado')).toHaveClass('min-w-0', 'break-words');

      // Module row: the eye, pencil and trash stay together, in today's order, after the title.
      const card = screen.getByTestId('module-card');
      const modToggle = within(card).getAllByRole('button')[0];
      const modTitle = modToggle.parentElement as HTMLElement;
      expect(modTitle).toHaveClass('min-w-0', 'flex-1', 'basis-44');
      const modRow = modTitle.parentElement as HTMLElement;
      expect(modRow).toHaveClass('flex', 'flex-wrap');
      const eye = within(modRow).getByRole('button', { name: /^Vista previa del evaluador: / });
      const modActions = eye.parentElement as HTMLElement;
      expect(modActions).toHaveClass('ml-auto', 'flex');
      expect(modActions.parentElement).toBe(modRow);
      expect(modTitle.nextElementSibling).toBe(modActions);
      const names = within(modActions).getAllByRole('button').map(b => b.getAttribute('aria-label')?.split(':')[0]);
      expect(names).toEqual(['Vista previa del evaluador', 'Editar práctica generativa', 'Eliminar práctica generativa']);

      // The row's own handlers are today's: the title toggles, the icons keep theirs.
      fireEvent.click(modToggle);
      expect(props.toggleModuleExpand).toHaveBeenCalledTimes(1);
      expect(props.openModuleModal).not.toHaveBeenCalled();
      expect(props.openModulePreview).not.toHaveBeenCalled();
    });
  });
});
