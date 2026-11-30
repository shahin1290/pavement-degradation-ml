// Layer names shown on the website (the code and data files keep the keys E1–E4).
// Asphalt: elastic modulus E1. Granular layers and subgrade: resilient modulus Mr2, Mr3, Mr4.
export const LAYER_LABEL = { E1: 'E1', E2: 'Mr2', E3: 'Mr3', E4: 'Mr4' };
export const LAYER_NAME = { E1: 'E1 asphalt', E2: 'Mr2 base', E3: 'Mr3 subbase', E4: 'Mr4 subgrade' };

/** "E3_min;E1_max" -> "Mr3_min, E1_max" (for at-limit flags and similar text) */
export const layerText = (s) => String(s ?? '').replace(/\bE([2-4])(?=\b|_)/g, 'Mr$1').replaceAll(';', ', ');
