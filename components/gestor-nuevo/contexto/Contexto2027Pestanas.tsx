import React from 'react';
import { Tab, TabList, Tabs } from '@/components/ui/kit';

/**
 * «Diseño 2027», release 1: the year switch of «Contexto Transversal» for a switched-on school, «2026» and
 * «2027 · en preparación» («2027» once confirmed). Only the row: the page keeps both years' content mounted
 * and hides the one that is not chosen, so switching asks for nothing again.
 *
 * The kit's `Tabs` makes each tab's id and the id of the panel it controls (`aria-controls`). The page's two
 * panels live outside the row, so the row reads those ids from its two tabs once they are drawn and hands
 * them to the page (`onIds`), which puts them on the panels: each panel gets the id its tab points to and is
 * named by that tab (`aria-labelledby`).
 */
export type AnoContexto = '2026' | '2027';

/** One year's pair: the tab's id and the id of the panel that tab controls. */
export interface IdsAno {
  tab: string;
  panel: string;
}
export type IdsAnos = Record<AnoContexto, IdsAno>;

export interface Contexto2027PestanasProps {
  value: AnoContexto;
  onChange: (value: AnoContexto) => void;
  confirmado: boolean;
  /** Receives the kit's ids of both tabs and of the panels they control, once the row is drawn. */
  onIds?: (ids: IdsAnos) => void;
}

const useLayoutEffectOnClient = typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

const idsOf = (tab: HTMLButtonElement | null): IdsAno | null => {
  const panel = tab?.getAttribute('aria-controls');
  return tab && tab.id && panel ? { tab: tab.id, panel } : null;
};

export default function Contexto2027Pestanas({ value, onChange, confirmado, onIds }: Contexto2027PestanasProps) {
  const tab2026 = React.useRef<HTMLButtonElement>(null);
  const tab2027 = React.useRef<HTMLButtonElement>(null);
  useLayoutEffectOnClient(() => {
    const ids2026 = idsOf(tab2026.current);
    const ids2027 = idsOf(tab2027.current);
    if (onIds && ids2026 && ids2027) onIds({ '2026': ids2026, '2027': ids2027 });
  }, [onIds]);
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next === '2027' ? '2027' : '2026')} data-testid="contexto-anos">
      <TabList label="Año del contexto transversal">
        <Tab ref={tab2026} value="2026">
          2026
        </Tab>
        <Tab ref={tab2027} value="2027">
          {confirmado ? '2027' : '2027 · en preparación'}
        </Tab>
      </TabList>
    </Tabs>
  );
}
