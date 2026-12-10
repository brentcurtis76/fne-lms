import React from 'react';
import { Tab, TabList, Tabs } from '@/components/ui/kit';

/**
 * «Diseño 2027», release 1: the year switch of «Contexto Transversal» for a switched-on school, «2026» and
 * «2027 · en preparación» («2027» once confirmed). Only the row: the page keeps both years' content mounted
 * and hides the one that is not chosen, so switching asks for nothing again.
 */
export type AnoContexto = '2026' | '2027';

export interface Contexto2027PestanasProps {
  value: AnoContexto;
  onChange: (value: AnoContexto) => void;
  confirmado: boolean;
}

export default function Contexto2027Pestanas({ value, onChange, confirmado }: Contexto2027PestanasProps) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next === '2027' ? '2027' : '2026')} data-testid="contexto-anos">
      <TabList label="Año del contexto transversal">
        <Tab value="2026">2026</Tab>
        <Tab value="2027">{confirmado ? '2027' : '2027 · en preparación'}</Tab>
      </TabList>
    </Tabs>
  );
}
