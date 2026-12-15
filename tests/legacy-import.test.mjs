import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasLegacyProfileData,
  remoteProfileHasUserChanges,
  toProfilePayload,
  normalizeLegacyTicket,
  isImportableLegacyTicket,
  isValidLegacyIsoDate,
  normalizeFinancialTransaction,
} from '../src/services/financial/legacyImport.mjs';

const TODAY = '2026-12-13';

test('legacy profile fixture maps the prior Argentinian profile fields', () => {
  const legacy = {
    name: 'Hugo Rechimont',
    email: 'legacy@example.test',
    provincia: 'Buenos Aires',
    ciudad: 'Lanús',
    barrio: 'Monte Chingolo',
    integrantesHogar: 3,
    hijos: 1,
    sueldoNeto: 1250000,
    ingresosExtra: 90000,
    alquiler: 260000,
    expensasServicios: 87000,
    tarjetaCreditoPromedio: 140000,
    gastoSupermercadoMensual: 310000,
  };

  assert.equal(hasLegacyProfileData(legacy), true);
  const payload = toProfilePayload(legacy, '10000000-0000-4000-8000-000000000001');
  assert.equal(payload.user_id, '10000000-0000-4000-8000-000000000001');
  assert.equal(payload.full_name, 'Hugo Rechimont');
  assert.equal(payload.province, 'Buenos Aires');
  assert.equal(payload.city, 'Lanús');
  assert.equal(payload.neighborhood, 'Monte Chingolo');
  assert.equal(payload.household_members, 3);
  assert.equal(payload.children, 1);
  assert.equal(payload.profile_data.sueldoNeto, 1250000);
  assert.equal(payload.profile_data.alquiler, 260000);
  assert.equal(Object.hasOwn(payload.profile_data, 'email'), false);
  assert.equal(Object.hasOwn(payload, 'email'), false);
});

test('empty or malformed legacy profiles are rejected', () => {
  assert.equal(hasLegacyProfileData(null), false);
  assert.equal(hasLegacyProfileData([]), false);
  assert.equal(hasLegacyProfileData({ name: '', sueldoNeto: 0, hijos: 0 }), false);
  assert.throws(() => toProfilePayload(null, 'user-a'), /formato válido/);
  assert.throws(() => toProfilePayload({ name: 'Ana' }, ''), /cuenta autenticada/);
});

test('profile import guard allows only generated default cloud profiles', () => {
  const user = { email: 'ana@example.test' };
  const defaultRemote = {
    full_name: 'ana',
    province: '',
    city: '',
    neighborhood: '',
    household_members: 1,
    children: 0,
    profile_data: {},
  };

  assert.equal(remoteProfileHasUserChanges(null, user), false);
  assert.equal(remoteProfileHasUserChanges(defaultRemote, user), false);
  assert.equal(remoteProfileHasUserChanges({ ...defaultRemote, city: 'Lanús' }, user), true);
  assert.equal(remoteProfileHasUserChanges({ ...defaultRemote, profile_data: { sueldoNeto: 1 } }, user), true);
  assert.equal(remoteProfileHasUserChanges({ ...defaultRemote, household_members: 2 }, user), true);
});

test('legacy ticket fixture normalizes Spanish and current field names', () => {
  const legacy = {
    id: 'ticket-old-001',
    comercio: 'Supermercado de prueba',
    tipoComercio: 'Supermercado',
    fecha: '2026-12-10',
    total: '12500.50',
    confianzaOCR: '91',
    items: [
      { descripcion: 'Leche entera', cantidad: '2', precioUnitario: '1500.25', total: '3000.50' },
      { description: 'Yerba', quantity: 1, unit_price: 9500, line_total: 9500 },
    ],
  };

  const normalized = normalizeLegacyTicket(legacy, 0);
  assert.equal(normalized.legacyId, 'ticket-old-001');
  assert.equal(normalized.merchant, 'Supermercado de prueba');
  assert.equal(normalized.date, '2026-12-10');
  assert.equal(normalized.total, 12500.5);
  assert.equal(normalized.confidence, 91);
  assert.equal(normalized.items[0].quantity, 2);
  assert.equal(normalized.items[0].unitPrice, 1500.25);
  assert.equal(normalized.items[1].description, 'Yerba');
  assert.equal(isImportableLegacyTicket(normalized, TODAY), true);
});

test('ticket preview rejects impossible, future and incomplete records', () => {
  const valid = normalizeLegacyTicket({
    id: 'good-ticket',
    merchant: 'Almacén de prueba',
    date: '2026-12-12',
    total: 2500,
    items: [],
  });
  const impossibleDate = normalizeLegacyTicket({ id: 'bad-date', merchant: 'Comercio', date: '2026-02-30', total: 100 });
  const futureDate = normalizeLegacyTicket({ id: 'future', merchant: 'Comercio', date: '2026-12-14', total: 100 });
  const noTotal = normalizeLegacyTicket({ id: 'no-total', merchant: 'Comercio', date: '2026-12-12', total: 0 });
  const badQuantity = normalizeLegacyTicket({
    id: 'bad-quantity',
    merchant: 'Comercio',
    date: '2026-12-12',
    total: 100,
    items: [{ description: 'Pan', quantity: 0, unitPrice: 100, lineTotal: 100 }],
  });

  assert.equal(isImportableLegacyTicket(valid, TODAY), true);
  assert.equal(isImportableLegacyTicket(impossibleDate, TODAY), false);
  assert.equal(isImportableLegacyTicket(futureDate, TODAY), false);
  assert.equal(isImportableLegacyTicket(noTotal, TODAY), false);
  assert.equal(isImportableLegacyTicket(badQuantity, TODAY), false);
  assert.equal(isValidLegacyIsoDate('2026-02-30', TODAY), false);
});

test('ticket normalization never mutates the old browser record', () => {
  const legacy = {
    id: 'stable',
    comercio: 'Kiosco',
    fecha: '2026-12-12',
    total: 800,
    items: [{ descripcion: 'Agua', cantidad: 1, precioUnitario: 800, total: 800 }],
  };
  const before = structuredClone(legacy);
  normalizeLegacyTicket(legacy);
  assert.deepEqual(legacy, before);
});


test('legacy transaction fixture maps valid income and expenses', () => {
  const expense = normalizeFinancialTransaction({
    type: 'expense',
    description: 'Alquiler',
    amount: '260000',
    category: 'Vivienda',
    date: '2026-12-11',
  }, TODAY);
  assert.deepEqual(expense, {
    type: 'expense',
    description: 'Alquiler',
    amount: 260000,
    currency: 'ARS',
    category: 'Vivienda',
    transaction_date: '2026-12-11',
  });

  const income = normalizeFinancialTransaction({
    type: 'income',
    description: 'Sueldo',
    amount: '1250000',
    date: '2026-12-01',
  }, TODAY);
  assert.equal(income.type, 'income');
  assert.equal(income.amount, 1250000);
  assert.equal(income.category, 'General');
});

test('legacy transaction fixture rejects unsafe values and impossible dates', () => {
  const valid = {
    type: 'expense',
    description: 'Supermercado',
    amount: 1000,
    date: '2026-12-12',
  };
  assert.throws(() => normalizeFinancialTransaction({ ...valid, amount: 0 }, TODAY), /monto/);
  assert.throws(() => normalizeFinancialTransaction({ ...valid, amount: -10 }, TODAY), /monto/);
  assert.throws(() => normalizeFinancialTransaction({ ...valid, type: 'transfer' }, TODAY), /tipo/);
  assert.throws(() => normalizeFinancialTransaction({ ...valid, date: '2026-02-30' }, TODAY), /fecha/);
  assert.throws(() => normalizeFinancialTransaction({ ...valid, date: '2026-12-14' }, TODAY), /fecha/);
});
