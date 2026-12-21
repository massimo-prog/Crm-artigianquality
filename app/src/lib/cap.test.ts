import { describe, expect, test } from 'vitest';
import { espandiCap } from './cap';

describe('espandiCap', () => {
  test('CAP singoli e intervalli', () => {
    expect(espandiCap('20121-20123, 20131').caps).toEqual(['20121', '20122', '20123', '20131']);
  });
  test('spazi intorno al trattino e duplicati', () => {
    expect(espandiCap('20121 - 20122 20122').caps).toEqual(['20121', '20122']);
  });
  test('zeri iniziali', () => {
    expect(espandiCap('00118-00119').caps).toEqual(['00118', '00119']);
  });
  test('formati errati', () => {
    expect(espandiCap('2012, abc, 20130-20120').errati).toEqual(['2012', 'abc', '20130-20120']);
  });
});
