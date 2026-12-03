/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare const __APP_VERSION__: string;

// hls.js no trae tipos propios para su versión liviana (la que usa la radio por internet de Brasil): son los mismos de la completa.
declare module 'hls.js/light' {
  export { default } from 'hls.js';
}
