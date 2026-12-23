/** El servidor que viene cargado. */
export const DEFAULT_SERVER_URL = 'https://survtools.ddns.net';
/** Su nombre anterior (hasta el 2026-12-22): sigue andando, pero lo guardado con él pasa al nuevo. */
export const OLD_SERVER_URL = 'https://valhallarust2.ddns.net';

/** El mismo servidor con su nombre nuevo; cualquier otro queda igual. */
export const renamedServer = (url: string): string => (url.replace(/\/+$/, '') === OLD_SERVER_URL ? DEFAULT_SERVER_URL : url);
