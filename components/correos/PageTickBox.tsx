import React, { useEffect, useRef } from 'react';
import { Checkbox } from '../ui/kit';

/**
 * The box at the top of the tick column: ticked when everyone on the page in view is ticked, "partly" (the
 * browser's indeterminate state, read out as "mixed") when only some are. Pressing it while partly ticks the rest.
 * `showLabel`: the words are shown beside the box (the copy above the list at phone width, where the kit's table
 * hides its header row); otherwise they are for screen readers only (the box in the header row).
 */
export const PAGE_TICK_LABEL = 'Marcar a todas las personas de esta página';

export function PageTickBox({
  checked,
  partly,
  disabled = false,
  showLabel = false,
  onChange,
  'data-testid': testId,
}: {
  checked: boolean;
  partly: boolean;
  disabled?: boolean;
  showLabel?: boolean;
  onChange: (checked: boolean) => void;
  'data-testid'?: string;
}) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current) box.current.indeterminate = partly && !checked;
  }, [partly, checked]);
  return (
    <Checkbox
      ref={box}
      label={showLabel ? PAGE_TICK_LABEL : <span className="sr-only">{PAGE_TICK_LABEL}</span>}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.checked)}
      data-testid={testId}
    />
  );
}
