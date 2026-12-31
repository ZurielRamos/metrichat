import { planFor } from './017-split-phone-country-code.migration';

const row = (phone: string) => ({ id: 'x', tenant_id: 't', tenant_name: 'T', phone });

describe('migración 017: planFor', () => {
  it('separa Colombia', () => {
    expect(planFor(row('573045718630'), null)).toMatchObject({ status: 'split', countryCode: '+57', phone: '3045718630' });
  });
  it('separa EE. UU., México y Ecuador', () => {
    expect(planFor(row('19146435666'), null)).toMatchObject({ countryCode: '+1', phone: '9146435666' });
    expect(planFor(row('522221160471'), null)).toMatchObject({ countryCode: '+52', phone: '2221160471' });
    expect(planFor(row('593992905084'), null)).toMatchObject({ countryCode: '+593', phone: '992905084' });
  });
  it('deja a revisión los de 10 dígitos sin prefijo', () => {
    expect(planFor(row('3058167716'), null)).toMatchObject({ status: 'review', countryCode: null });
  });
  it('asigna el indicativo elegido a los de 10 dígitos', () => {
    expect(planFor(row('9782424445'), '+1')).toMatchObject({ status: 'ten_digit_assigned', countryCode: '+1', phone: '9782424445' });
  });
  it('revisa lo que no se reconoce', () => {
    expect(planFor(row('abc'), null).status).toBe('review');
    expect(planFor(row('123'), null).status).toBe('review');
  });
});
