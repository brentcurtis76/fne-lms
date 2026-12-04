import React, { useEffect, useRef } from 'react';
import { Checkbox } from '../ui/kit';

/**
 * The box at the top of the tick column: ticked when everyone on the page in view is ticked, "partly" (the
 * browser's indeterminate state, read out as "mixed") when only some are. Pressing it while partly ticks the rest.
 */
export function PageTickBox({
  checked,
  partly,
  disabled = false,
  onChange,
  'data-testid': testId,
}: {
  checked: boolean;
  partly: boolean;
  disabled?: boolean;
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
      label={<span className="sr-only">Marcar a todas las personas de esta página</span>}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.currentTarget.checked)}
      data-testid={testId}
    />
  );
}
