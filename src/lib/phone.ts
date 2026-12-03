export function phoneDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 11);
}

export function formatRussianPhone(value: string): string {
  let digits = phoneDigits(value);
  if (!digits) return '';
  if (digits.length === 1 && digits !== '7' && digits !== '8') digits = `7${digits}`;
  if (digits.startsWith('8')) digits = `7${digits.slice(1)}`;
  digits = digits.slice(0, 11);

  const national = digits.startsWith('7') ? digits.slice(1) : digits;
  if (digits.length <= 1) return '+7';
  if (!national) return '+7';

  let formatted = '+7';
  if (national.length > 0) formatted += ` (${national.slice(0, 3)}`;
  if (national.length >= 3) formatted += ')';
  if (national.length > 3) formatted += ` ${national.slice(3, 6)}`;
  if (national.length > 6) formatted += `-${national.slice(6, 8)}`;
  if (national.length > 8) formatted += `-${national.slice(8, 10)}`;
  return formatted;
}
