const readingLineGap = 32;

const readingBandHeight = 53;

export const docsReadingLine = (headerHeight: number): number =>
  headerHeight + readingLineGap + readingBandHeight;
