type Article = {barcode?: string; additionalBarcodes?: string[]};

export function articleCodes(article?: Article): string[] {
  return article ? [article.barcode || '', ...(article.additionalBarcodes || [])].filter(Boolean) : [];
}

export function commonBarcode(left: Article, right: Article) {
  const codes = articleCodes(left);
  return articleCodes(right).some(code => codes.includes(code));
}

export function validateAdditionalBarcodes(primary: string, raw: unknown): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.some(x => typeof x !== 'string')) throw Error('Enter each barcode as text.');
  const extra = raw.map(x => x.trim()).filter(Boolean);
  if (extra.length && !primary) throw Error('Enter the primary barcode first.');
  if (extra.some(code => code.length > 100 || /[\s,;]/.test(code))) throw Error('Enter one barcode per field without spaces.');
  if (new Set([primary,...extra]).size !== extra.length + 1) throw Error('Each barcode must be different.');
  return extra;
}
