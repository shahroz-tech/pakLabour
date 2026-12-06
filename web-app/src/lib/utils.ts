import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPkr(amount: string | number | null | undefined): string {
  const num = Number(amount ?? 0);
  return `PKR ${Number.isFinite(num) ? num.toLocaleString('en-PK', { maximumFractionDigits: 0 }) : '0'}`;
}

export function isValidPakistaniPhone(value: string): boolean {
  const cleaned = value.replace(/[\s-]/g, '');
  return /^(\+92|0)3\d{9}$/.test(cleaned);
}

export const PAKISTANI_CITIES = [
  'Lahore',
  'Karachi',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Sialkot',
  'Gujranwala',
  'Hyderabad',
  'Bahawalpur'
];
