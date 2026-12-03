import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as v from '../src/validate.ts'

test('IBAN: accepts a real Costa Rican check digit, with spaces and lowercase', () => {
  assert.equal(v.parseIban('cr05 0152 0200 1026 2840 66'), 'CR05015202001026284066')
})

test('IBAN: rejects a single mistyped digit, wrong length and other countries', () => {
  assert.equal(v.parseIban('CR05015202001026284067'), null)
  assert.equal(v.parseIban('CR0501520200102628406'), null)
  assert.equal(v.parseIban('GB82WEST12345698765432'), null)
})

test('phone: 8 digits, with or without +506 and separators', () => {
  for (const s of ['8888-0000', '8888 0000', '+506 8888-0000', '50688880000'])
    assert.equal(v.parsePhone(s), '88880000', s)
  for (const s of ['888-0000', '888800001', 'abcdefgh', '']) assert.equal(v.parsePhone(s), null, s)
})

test('price: whole colones with thousands separators only', () => {
  assert.equal(v.parsePrice('65 000'), 65000)
  assert.equal(v.parsePrice('₡1.500.000'), 1500000)
  assert.equal(v.parsePrice('65000'), 65000)
  assert.equal(v.parsePrice('0'), 0)
  for (const s of ['65,50', '12.5', '-5', 'gratis', '', '2000000000']) assert.equal(v.parsePrice(s), null, s)
})

test('price formatting uses the colón sign', () => {
  assert.equal(v.formatPrice(65000).replace(/\s/g, ' '), '₡65 000')
})

test('item slot: first free id under the limit', () => {
  assert.equal(v.firstFreeSlot([], 20), '0')
  assert.equal(v.firstFreeSlot(['0', '1', '3'], 20), '2')
  assert.equal(v.firstFreeSlot(Array.from({ length: 20 }, (_, i) => String(i)), 20), null)
})

test('photo numbers: reuse freed ones, never collide with kept ones, max 4', () => {
  assert.deepEqual(v.freePhotoNumbers([0, 2], 2), [1, 3])
  assert.throws(() => v.freePhotoNumbers([0, 1, 2], 2))
})

test('WhatsApp link adds the country code and encodes the message', () => {
  assert.equal(v.whatsappUrl('88880000', 'Hola & adiós'), 'https://wa.me/50688880000?text=Hola%20%26%20adi%C3%B3s')
})

test('access code is always 6 digits', () => {
  for (let i = 0; i < 200; i++) assert.match(v.newCode(), /^\d{6}$/)
})
