// The colours written every frame (the static ones are in tokens.css), as RGB channels.

export type RGB = readonly [number, number, number];

/** A tab's label from dim to lit, and its icon from dim to the light's hot tint while it lights up. */
export const TAB_DIM: RGB = [145, 174, 190];
export const TAB_LIT: RGB = [240, 250, 255];
export const ICON_LIT: RGB = [163, 233, 253];
/** Label and icon where the white pill is under them. */
export const TAB_INK: RGB = [8, 14, 24];
/** The icon's glow. */
export const ICON_GLOW = "55,207,240";
/** The pool of light on the floor, and the light in the active pill. */
export const FLOOR = "55,207,240";
export const CAUSTIC = "163,233,253";
