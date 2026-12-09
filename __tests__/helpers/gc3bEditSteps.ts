/**
 * Release GC3, part B: the steps that answer every question of «Cuestionario Transversal» with the fixtures of
 * `gc3bEditFixtures.ts`, by today's words (the same in both looks). Every answer is invented.
 */
import { fireEvent, screen } from '@testing-library/react';

const press = (name: string, index = 0) => fireEvent.click(screen.getAllByRole('button', { name })[index]);
const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });

export function fillEverything(): Array<() => void> {
  return [
    () => type(screen.getByPlaceholderText('Ej: 500'), '250'),
    () => press('1° Básico'),
    () => press('Kinder'),
    () => press('Medio Mayor'),
    () => {
      const counts = screen.getAllByRole('spinbutton').filter((el) => el.getAttribute('max') === '10');
      type(counts[0], '4');
      type(counts[counts.length - 1], '12');
    },
    () => press('Año 4'),
    () => press('Sí', 0),
    () => press('80 horas'),
    () => type(screen.getByPlaceholderText('Ej: 2024'), '2023'),
    () => press('Trimestral 3 períodos por año'),
    () => type(screen.getByPlaceholderText('Escriba aquí'), 'Proyecto inventado'),
    () => type(document.querySelector('textarea')!, 'Texto inventado'),
    () => type(screen.getAllByRole('spinbutton').find((el) => !el.hasAttribute('min'))!, '7'),
    () => press('4'),
    () => press('Sí', 1),
    () => type(screen.getByRole('combobox'), 'Parcial'),
    () => press('Música'),
    () => press('Huerto'),
    () => press('Música'),
  ];
}
