export const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || 'support@example.com';
export const EXPIRY_WARNING_MS = 60 * 1000;

// NOTE: the original app capped rooms at 8. Make sure your `create_room` /
// `update_member_limit` SQL functions accept the larger values below, or trim this list.
export const MEMBER_LIMITS = [2, 3, 4, 5, 6, 8, 10, 20, 50];

export const DURATIONS = [
  { label: '5 Minutes', value: '5' },
  { label: '10 Minutes', value: '10' },
  { label: '15 Minutes', value: '15' },
  { label: '20 Minutes', value: '20' },
  { label: '25 Minutes', value: '25' },
  { label: '30 Minutes', value: '30' },
  { label: '1 Hour', value: '60' },
  { label: '2 Hours', value: '120' },
  { label: 'Custom', value: 'custom' }
];

export const EXTEND_OPTIONS = [5, 10, 15, 30, 60];
