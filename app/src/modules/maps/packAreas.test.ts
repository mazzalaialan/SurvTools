import { describe, expect, it } from 'vitest';
import { areasOf, PACK_AREAS } from './packAreas';

describe('zonas de los paquetes de senderos y de cerros', () => {
  it('Argentina y Chile bajan las dos; Brasil, sus sectores elegidos; los demás, la suya', () => {
    expect(areasOf('AR')).toEqual(['AR', 'CL']);
    expect(areasOf('CL')).toEqual(['AR', 'CL']);
    expect(areasOf('UY')).toEqual(['UY']);
    expect(areasOf('BR', ['sul', 'norte'])).toEqual(['BR-sul', 'BR-norte']);
    expect(areasOf('BR')).toEqual([]);
  });
  it('hay una zona por país y por sector de Brasil', () => {
    expect(PACK_AREAS).toHaveLength(11);
    expect(PACK_AREAS).toContain('BR-centro-oeste');
  });
});
