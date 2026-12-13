// The colours written every frame (the static ones are in tokens.css), as RGB channels.

export type RGB = readonly [number, number, number];

/** A tab's label from dim to lit, and its icon from dim to the light's hot tint while it lights up. */
export const TAB_DIM: RGB = [141, 140, 139];
export const TAB_LIT: RGB = [251, 250, 248];
export const ICON_LIT: RGB = [190, 214, 255];
/** Label and icon where the white pill is under them. */
export const TAB_INK: RGB = [10, 10, 10];
/** The icon's glow. */
export const ICON_GLOW = "96,128,255";
/** The pool of light on the floor, and the light in the active pill. */
export const FLOOR = "96,128,255";
export const CAUSTIC = "255,255,255";
