import dynamic from 'next/dynamic';
import { LoadingBlock } from '../../ui/kit';

/** The PDF viewer, loaded on demand in the browser only (react-pdf never reaches the server's render). */
const VisorPdfDinamico = dynamic(() => import('./VisorPdf'), {
  ssr: false,
  loading: () => <LoadingBlock label="Cargando el visor" />,
});

export default VisorPdfDinamico;
