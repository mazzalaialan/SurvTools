import { useTranslation } from 'react-i18next';
import { Download, ExternalLink, Share2 } from 'lucide-react';
import { deliverFile, openFile, saveFile } from './files';

export interface PdfFile {
  pdf: Uint8Array<ArrayBuffer>;
  name: string;
  pages: number;
}

/**
 * Con un PDF ya armado: abrirlo en el visor (en el navegador, una pestaña), compartirlo o bajarlo, como en el mapa topográfico.
 * `onMessage` recibe el aviso para mostrar (pestaña bloqueada, dónde quedó guardado, error); `testId` es el prefijo de los botones.
 */
export function PdfActions({ file, onMessage, testId }: { file: PdfFile; onMessage: (text: string) => void; testId: string }) {
  const { t } = useTranslation();
  async function act(how: 'open' | 'share' | 'download') {
    const { pdf, name } = file;
    try {
      if (how === 'open') {
        if ((await openFile(pdf, name, 'application/pdf')) === 'blocked') onMessage(t('topoPrint.openBlocked'));
      } else if (how === 'share') await deliverFile(pdf, name, 'application/pdf');
      else {
        const { where } = await saveFile(pdf, name, 'application/pdf');
        if (where) onMessage(t('topoPrint.savedTo', { where }));
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onMessage(t(how === 'open' ? 'topoPrint.noViewer' : 'topoPrint.failed'));
    }
  }
  return (
    <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
      <button className="btn btn-primary" type="button" onClick={() => void act('open')} data-testid={`${testId}-open`}><ExternalLink size={18} aria-hidden /> {t('topoPrint.open')}</button>
      <button className="btn" type="button" onClick={() => void act('share')} data-testid={`${testId}-share`}><Share2 size={18} aria-hidden /> {t('topoPrint.share')}</button>
      <button className="btn" type="button" onClick={() => void act('download')} data-testid={`${testId}-download`}><Download size={18} aria-hidden /> {t('topoPrint.download')}</button>
    </div>
  );
}
