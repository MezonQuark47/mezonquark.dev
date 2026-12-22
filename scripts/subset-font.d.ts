declare module 'subset-font' {
  type Range = number | { min: number; max: number };
  export default function subset(font: Uint8Array, text: string, options?: { targetFormat?: 'truetype' | 'woff' | 'woff2'; variationAxes?: Record<string, Range> }): Promise<Uint8Array>;
}
