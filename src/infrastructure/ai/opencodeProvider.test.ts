import { describe, expect, it } from 'vitest';
import { readableTitle } from './opencodeProvider';

describe('títulos de leitura', () => {
  it('mantém um título normal', () => {
    expect(readableTitle('Direito Penal: Como estudar na prática?')).toBe('Direito Penal: Como estudar na prática?');
  });
  it('troca uma URL crua pelo fim do endereço', () => {
    const title = 'semanaacademica.org.br/system/files/artigos/artigo_-_crime_tentado_.pdf';
    expect(readableTitle(title, 'https://semanaacademica.org.br/system/files/artigos/artigo_-_crime_tentado_.pdf'))
      .toBe('Artigo crime tentado — semanaacademica.org.br');
  });
  it('encurta títulos longos sem espaços', () => {
    const title = 'a'.repeat(80);
    expect(readableTitle(title).length).toBeLessThanOrEqual(90);
  });
});
