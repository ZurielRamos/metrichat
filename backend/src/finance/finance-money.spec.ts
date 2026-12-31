import { addMonthsClamped, baseMinorOf, csvCell, isIsoDate, nextRunDate, periodOf, toMajor, toMinor, todayBogota } from './finance-money';

describe('finance-money', () => {
  it('convierte a unidad menor sin errores de coma flotante', () => {
    expect(toMinor(12.34, 'USD')).toBe(1234);
    expect(toMinor(0.1 + 0.2, 'USD')).toBe(30);
    expect(toMinor('1999.99', 'COP')).toBe(199999);
    expect(toMinor(5000, 'JPY')).toBe(5000);
    expect(toMajor(1234, 'USD')).toBe(12.34);
  });

  it('rechaza montos inválidos', () => {
    for (const bad of [0, -1, NaN, Infinity, 'abc', null, undefined, 1e13]) expect(() => toMinor(bad, 'USD')).toThrow(RangeError);
    expect(toMinor(0, 'USD', { allowZero: true })).toBe(0);
  });

  it('calcula el equivalente en COP en centavos', () => {
    expect(baseMinorOf(1234, 'USD', 4000)).toBe(4936000); // 12.34 USD * 4000 = 49 360 COP = 4 936 000 centavos
    expect(baseMinorOf(100000, 'COP', 1)).toBe(100000);
    expect(() => baseMinorOf(100, 'USD', 0)).toThrow();
  });

  it('valida fechas del calendario', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('26-01-01')).toBe(false);
    expect(periodOf('2026-05-17')).toBe('2026-05');
  });

  it('usa la fecha de Colombia', () => {
    expect(todayBogota(new Date('2026-03-01T03:00:00Z'))).toBe('2026-02-28');
    expect(todayBogota(new Date('2026-03-01T05:00:00Z'))).toBe('2026-03-01');
  });

  it('avanza recurrencias manteniendo el día ancla', () => {
    expect(addMonthsClamped('2026-01-31', 1, 31)).toBe('2026-02-28');
    expect(nextRunDate('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(nextRunDate('2026-11-15', 'quarterly', 15)).toBe('2027-02-15');
    expect(nextRunDate('2026-02-28', 'yearly', 29)).toBe('2027-02-28');
  });

  it('protege el CSV contra inyección de fórmulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('hola, mundo')).toBe('"hola, mundo"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(12)).toBe('12');
  });
});
