export const MIN_TEXT_PT = 25;
export const CM = 72 / 2.54;

export const ASCENT = 0.66;
export const DESCENT = 0.2;
export const CAP_HEIGHT = 0.57;
export const LINE_RATIO = 1;

export const NOTE_SCALE = 14 / 18;
export const LABEL_SCALE = 22 / 18;
export const STACK_SCALE = 0.55;

export const SHADE_DARKEST = "#8c8c8c";
export const SHADE_LIGHTEST = "#ffffff";
export const LANG_DARKEN = 0.3;

export const THEMES = {
  dark: { background: "#000000", ink: "#ffffff", reportInk: "#000000" },
};

export const DEFAULTS = {
  fromYear: 2020,
  toYear: 2027,
  widthCm: 700,
  heightCm: 450,
  textPt: MIN_TEXT_PT,
  langMode: "both",
  dateMode: "inline",
  bandPerLang: false,
  stackMode: "small",
  newestLeft: false,
  dark: false,
  showBerlin: true,
  showBrandenburg: true,
  autoFit: true,
  minSnip: 40,
  fillGaps: true,
  waveCm: 10,
  waveLengthCm: 40,
  slackCm: 10,
  smoothCm: 15,
  maxSlope: 0.25,
  roomPct: 105,
  gapLines: 1,
  showLabels: true,
  namePt: 100,
  labelEveryCm: 250,
};
