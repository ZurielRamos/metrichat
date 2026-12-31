import { TransformProcessor } from './transform.processor';
import { ValidateProcessor } from './validate.processor';

describe('Importación: teléfono con indicativo', () => {
  const transform = new TransformProcessor();
  const validate = new ValidateProcessor();
  const mapping = { phone: ['tel'], countryCode: ['ind'] };

  const run = (rows: Record<string, string>[], defaultCountryCode?: string, map: Record<string, string[]> = { phone: ['tel'] }) => {
    const records = transform.transformBatch(rows, map, undefined, undefined, { defaultCountryCode });
    return { records, result: validate.validateBatch(records, []) };
  };

  it('usa el indicativo por defecto para números locales', () => {
    const { records, result } = run([{ tel: '304 571 8630' }], '+57');
    expect(records[0]).toMatchObject({ phone: '3045718630', countryCode: '+57' });
    expect(result.invalidRecords).toHaveLength(0);
  });

  it('respeta el + del propio número sobre el indicativo por defecto', () => {
    const { records } = run([{ tel: '+1 (914) 643-5666' }], '+57');
    expect(records[0]).toMatchObject({ phone: '9146435666', countryCode: '+1' });
  });

  it('separa un número completo sin indicativo por defecto', () => {
    const { records, result } = run([{ tel: '573045718630' }]);
    expect(records[0]).toMatchObject({ phone: '3045718630', countryCode: '+57' });
    expect(result.invalidRecords).toHaveLength(0);
  });

  it('quita el indicativo repetido cuando coincide con el por defecto', () => {
    const { records } = run([{ tel: '573045718630' }], '+57');
    expect(records[0]).toMatchObject({ phone: '3045718630', countryCode: '+57' });
  });

  it('usa la columna de indicativo del archivo', () => {
    const { records } = run([{ tel: '2221160471', ind: '52' }], undefined, mapping);
    expect(records[0]).toMatchObject({ phone: '2221160471', countryCode: '+52' });
  });

  it('rechaza un teléfono local sin indicativo', () => {
    const { result } = run([{ tel: '3045718630' }]);
    expect(result.invalidRecords).toHaveLength(1);
    expect(result.errors[0].message).toMatch(/indicativo/i);
  });

  it('rechaza un indicativo inválido en la columna', () => {
    const { result } = run([{ tel: '3045718630', ind: 'CO' }], undefined, mapping);
    expect(result.invalidRecords).toHaveLength(1);
  });

  it('acepta filas sin teléfono', () => {
    const { result } = run([{ tel: '' }]);
    expect(result.invalidRecords).toHaveLength(0);
  });
});
