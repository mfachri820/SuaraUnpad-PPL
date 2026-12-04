// Nomor HP Indonesia. Disimpan dalam bentuk 62xxxxxxxxxx (tanpa "+", tanpa pemisah) supaya
// bisa langsung dipakai untuk tautan tel: dan wa.me, dan ditampilkan kembali sebagai 08xx.

// 62 + 8 + 7..11 digit -> 10..14 digit nomor lokal (08xx-xxxx-xxxx).
const NORMALIZED_PHONE = /^628\d{7,11}$/;

/**
 * Ubah input bebas ("0812-3456-7890", "+62 812 3456 7890", "812...") ke 62xxxxxxxxxx.
 * Mengembalikan null bila bukan nomor HP Indonesia yang valid.
 */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(trimmed)) return null;

  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;

  return NORMALIZED_PHONE.test(digits) ? digits : null;
}

/** 6281234567890 -> "0812-3456-7890" untuk ditampilkan. */
export function formatPhone(normalized: string): string {
  const local = `0${normalized.slice(2)}`;
  return [local.slice(0, 4), local.slice(4, 8), local.slice(8)].filter(Boolean).join('-');
}

export function whatsappUrl(normalized: string): string {
  return `https://wa.me/${normalized}`;
}
