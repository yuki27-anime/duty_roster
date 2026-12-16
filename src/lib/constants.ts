import type { AssignmentCode } from './types.ts';

export interface AssignmentMeta {
  code: AssignmentCode;
  label: string;
  category: 'shift' | 'off' | 'leave';
  colorName: string;
  bgHex: string;
  textHex: string;
  borderHex: string;
  rgbBg: [number, number, number];
  rgbText: [number, number, number];
}

export const ASSIGNMENT_CODES: readonly AssignmentCode[] = [
  'M',
  'E',
  'N',
  'O',
  'CL',
  'CCL',
  'EL',
  'ML',
] as const;

export const ASSIGNMENT_META: Record<AssignmentCode, AssignmentMeta> = {
  M: {
    code: 'M',
    label: 'Morning Shift',
    category: 'shift',
    colorName: 'Light Blue',
    bgHex: '#E0F2FE',
    textHex: '#075985',
    borderHex: '#BAE6FD',
    rgbBg: [224, 242, 254],
    rgbText: [7, 89, 133],
  },
  E: {
    code: 'E',
    label: 'Evening Shift',
    category: 'shift',
    colorName: 'Orange',
    bgHex: '#FFEDD5',
    textHex: '#9A3412',
    borderHex: '#FED7AA',
    rgbBg: [255, 237, 213],
    rgbText: [154, 52, 18],
  },
  N: {
    code: 'N',
    label: 'Night Shift',
    category: 'shift',
    colorName: 'Purple',
    bgHex: '#F3E8FF',
    textHex: '#6B21A8',
    borderHex: '#E9D5FF',
    rgbBg: [243, 232, 255],
    rgbText: [107, 33, 168],
  },
  O: {
    code: 'O',
    label: 'Normal Off',
    category: 'off',
    colorName: 'Grey',
    bgHex: '#F3F4F6',
    textHex: '#374151',
    borderHex: '#D1D5DB',
    rgbBg: [243, 244, 246],
    rgbText: [55, 65, 81],
  },
  CL: {
    code: 'CL',
    label: 'Casual Leave',
    category: 'leave',
    colorName: 'Green',
    bgHex: '#DCFCE7',
    textHex: '#166534',
    borderHex: '#BBF7D0',
    rgbBg: [220, 252, 231],
    rgbText: [22, 101, 52],
  },
  CCL: {
    code: 'CCL',
    label: 'Compensatory Casual Leave',
    category: 'leave',
    colorName: 'Teal',
    bgHex: '#CCFBF1',
    textHex: '#115E59',
    borderHex: '#99F6E4',
    rgbBg: [204, 251, 241],
    rgbText: [17, 94, 89],
  },
  EL: {
    code: 'EL',
    label: 'Earned Leave',
    category: 'leave',
    colorName: 'Amber',
    bgHex: '#FEF3C7',
    textHex: '#92400E',
    borderHex: '#FDE68A',
    rgbBg: [254, 243, 199],
    rgbText: [146, 64, 14],
  },
  ML: {
    code: 'ML',
    label: 'Medical Leave',
    category: 'leave',
    colorName: 'Red / Pink',
    bgHex: '#FFE4E6',
    textHex: '#9F1239',
    borderHex: '#FECDD3',
    rgbBg: [255, 228, 230],
    rgbText: [159, 18, 57],
  },
};

export const MONTH_NAMES: readonly string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const WEEKDAY_SHORT: readonly string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEKDAY_LONG: readonly string[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export function isValidAssignmentCode(value: unknown): value is AssignmentCode {
  return typeof value === 'string' && (ASSIGNMENT_CODES as readonly string[]).includes(value);
}
