import type { DeliveryId, Field } from './types';

// Standard field settings for each delivery (5 outside the circle, so legal after
// the powerplay; repairField() pulls fielders in for the powerplay).
export const FIELD_FOR: Record<DeliveryId, Field> = {
  yorker: ['long-off', 'long-on', 'deep-midwicket', 'deep-square', 'third-man', 'cover', 'point', 'mid-off', 'short-fine'],
  'wide-yorker': ['third-man', 'deep-point', 'deep-cover', 'long-off', 'deep-midwicket', 'short-third', 'point', 'cover', 'mid-on'],
  'good-length': ['long-off', 'long-on', 'deep-midwicket', 'deep-cover', 'third-man', 'point', 'mid-off', 'square-leg', 'short-fine'],
  short: ['deep-square', 'fine-leg', 'deep-midwicket', 'long-on', 'third-man', 'point', 'cover', 'mid-off', 'short-fine'],
  bouncer: ['deep-square', 'fine-leg', 'deep-midwicket', 'long-on', 'third-man', 'point', 'cover', 'mid-off', 'short-fine'],
  'slower-ball': ['long-off', 'long-on', 'deep-midwicket', 'deep-cover', 'deep-square', 'point', 'mid-off', 'mid-on', 'short-fine'],
  flighted: ['long-on', 'long-off', 'deep-midwicket', 'deep-square', 'deep-cover', 'point', 'cover', 'mid-off', 'short-fine'],
  googly: ['deep-midwicket', 'deep-square', 'long-on', 'long-off', 'deep-cover', 'midwicket', 'cover', 'point', 'short-fine'],
  outswinger: ['slip', 'short-third', 'point', 'cover', 'mid-off', 'long-on', 'deep-midwicket', 'deep-square', 'third-man'],
  'quicker-ball': ['deep-square', 'deep-midwicket', 'long-on', 'fine-leg', 'deep-cover', 'midwicket', 'cover', 'mid-off', 'point'],
};
