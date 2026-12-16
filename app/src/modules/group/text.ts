import type { TFunction } from 'i18next';
import { MsgType, QuickCode, type Body } from './wire';

export const GROUP_PATH = '/first-aid/group';

export const QUICK_KEY: Record<number, string> = {
  [QuickCode.ok]: 'ok',
  [QuickCode.stopHere]: 'stopHere',
  [QuickCode.needHelp]: 'needHelp',
  [QuickCode.comingBack]: 'comingBack',
};

/** El texto de un mensaje para la lista y la notificación. */
export function messageText(t: TFunction, b: Body): string {
  if (b.type === MsgType.text || b.type === MsgType.alert) return b.text;
  if (b.type === MsgType.quick) return t(`group.quick.${QUICK_KEY[b.code]}`);
  if (b.type === MsgType.position) return t('group.position', { accuracy: Math.round(b.accuracy) });
  return '';
}
