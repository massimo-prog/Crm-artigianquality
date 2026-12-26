import { describe, expect, it } from 'vitest';
import { linkGoogle, paroleGoogle } from './google';

const bologna = { nome: 'Bologna', prov: 'BO', zone: ['40100'], parole: [] };

describe('ricerca su Google Maps', () => {
  it('cerca la categoria, o le parole scritte a mano', () => {
    expect(paroleGoogle('macelleria', '')).toBe('macelleria');
    expect(paroleGoogle('bottega', ' ')).toBe('negozio di alimentari');
    expect(paroleGoogle('macelleria', ' gastronomia ')).toBe('gastronomia');
    expect(paroleGoogle('altro', '')).toBe('');
    expect(paroleGoogle('', '')).toBe('');
  });
  it('mette il comune nella ricerca, senza comune cerca vicino', () => {
    expect(new URL(linkGoogle('caffè & vini', bologna)).searchParams.get('query')).toBe('caffè & vini Bologna BO');
    expect(new URL(linkGoogle('enoteca', null)).searchParams.get('query')).toBe('enoteca');
  });
});
