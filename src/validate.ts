// Pure helpers, no imports: runs in the app and under `node --test`.

export function parseIban(input: string): string | null {
  const iban = input.replace(/\s/g, '').toUpperCase()
  if (!/^CR\d{20}$/.test(iban)) return null
  // ISO 13616 mod-97: move the first 4 chars to the end, letters become numbers
  const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))
  return BigInt(digits) % 97n === 1n ? iban : null
}

export function parsePhone(input: string): string | null {
  let phone = input.replace(/[\s\-+()]/g, '')
  if (phone.length === 11 && phone.startsWith('506')) phone = phone.slice(3)
  return /^\d{8}$/.test(phone) ? phone : null
}

export function parsePrice(input: string): number | null {
  const text = input.trim().replace(/^₡\s*/, '')
  if (!/^(\d+|\d{1,3}([\s.,]\d{3})+)$/.test(text)) return null
  const price = Number(text.replace(/\D/g, ''))
  return price <= 1_000_000_000 ? price : null
}

export const formatPrice = (price: number) => '₡' + price.toLocaleString('es-CR')

export function firstFreeSlot(used: string[], limit: number): string | null {
  for (let i = 0; i < limit; i++) if (!used.includes(String(i))) return String(i)
  return null
}

export function freePhotoNumbers(kept: number[], count: number): number[] {
  const free = [0, 1, 2, 3].filter((n) => !kept.includes(n))
  if (count > free.length) throw new Error('Máximo 4 fotos')
  return free.slice(0, count)
}

export const whatsappUrl = (phone: string, text: string) =>
  `https://wa.me/506${phone}?text=${encodeURIComponent(text)}`

export const newCode = () =>
  String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
