export type SicLine = { barcode: string; quantity: number; name?: string; aliases?: string[] };
type SicOrder = { reference: string; aliases: string[]; lines: SicLine[] };
type PositionedText = { text: string; x: number; y: number };

function textRows(items: PositionedText[]) {
  const rows: PositionedText[][] = [];
  for (const item of items.sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - item.y) <= 2) row.push(item);
    else rows.push([item]);
  }
  return rows.map(row => row.sort((a, b) => a.x - b.x));
}

export async function readGenesisSalesInvoice(bytes: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: bytes, useSystemFonts: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 50) throw new Error("An invoice can contain up to 50 pages.");
    let invoiceNumber = "", customer = "";
    let total: number | undefined;
    const references = new Set<string>();
    const lines: SicLine[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const { items } = await page.getTextContent();
      const rows = textRows(items.flatMap(item => "str" in item && item.str.trim()
        ? [{ text: item.str.trim(), x: item.transform[4], y: item.transform[5] }] : []));
      let inItems = false;
      for (const row of rows) {
        const text = row.map(item => item.text).join(" ");
        const invoice = text.match(/Invoice No\.?\s*:\s*(SAL\/\d+\/\d{2}-\d{2})/i)?.[1];
        if (invoice && invoiceNumber && invoice !== invoiceNumber) throw new Error("Upload one sales invoice per PDF.");
        invoiceNumber ||= invoice ?? "";
        if (/^Bill To\b/i.test(text)) customer ||= row.find(item => item.x > 100 && item.x < 300)?.text.replace(/^:\s*/, "") ?? "";
        const reference = text.match(/(?:Doc|SO) No\.?\s*:?\s*([A-Z]*-?\d{8,}-\d+)/i)?.[1];
        if (reference) references.add(reference);
        if (/^Barcode\b/.test(text) && /\bQty\b/.test(text)) {
          inItems = true;
          continue;
        }
        if (!inItems) continue;
        const quantity = Number(row.find(item => item.x >= 420 && item.x < 462)?.text.replaceAll(",", ""));
        if (/^Total\b/.test(text)) {
          total = quantity;
          inItems = false;
          continue;
        }
        if (row[0].x >= 90 || !/^\d{8,14}$/.test(row[0].text)) continue;
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("A sales invoice item has an unreadable quantity.");
        lines.push({ barcode: row[0].text, name: row.filter(item => item.x >= 90 && item.x < 275).map(item => item.text).join(" "), quantity });
      }
    }
    if (!invoiceNumber || !customer || !lines.length || total === undefined || !Number.isFinite(total)
      || Math.abs(lines.reduce((sum, line) => sum + line.quantity, 0) - total) > 0.000001) {
      throw new Error("Could not verify the Genesis Sales Invoice and its item total.");
    }
    return { invoiceNumber, customer, references: [...references], total, lines };
  } finally {
    await task.destroy();
  }
}

export async function readGenesisTransferOut(bytes: Uint8Array) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = getDocument({ data: bytes, useSystemFonts: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 50) throw new Error("A SIC file can contain up to 50 pages.");
    const lines: SicLine[] = [];
    const references: string[] = [];
    const challans = new Set<string>();
    let sicNumber = "";
    let documentDate = "";
    let site = "";
    let total: number | undefined;
    let transferOut = false;

    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const contents = await page.getTextContent();
      const rows = textRows(contents.items.flatMap(item => "str" in item && item.str.trim()
        ? [{ text: item.str.trim(), x: item.transform[4], y: item.transform[5] }]
        : []));
      let inItems = false;
      for (const [index, row] of rows.entries()) {
        const text = row.map(item => item.text).join(" ");
        transferOut ||= /^Transfer Out$/i.test(row.at(-1)?.text ?? "");
        const invoice = text.match(/Invoice No\.?\s*:\s*(SIC\/\d+\/\d{2}-\d{2})\s+Date\s*:\s*(\d{2})-(\d{2})-(\d{4})/i);
        if (invoice) {
          if (sicNumber && sicNumber !== invoice[1]) throw new Error("Upload one SIC per PDF.");
          sicNumber = invoice[1];
          documentDate = `${invoice[4]}-${invoice[3]}-${invoice[2]}`;
        }
        site ||= text.match(/Ship To\s*:\s*(.+)$/i)?.[1] ?? "";
        const reference = text.match(/(?:PO No\.?|SO No\.?|Doc No\.?)\s*:\s*([A-Z]*-?\d{8,}-\d+)/i)?.[1];
        if (reference) references.push(reference);
        if (/^Challan No/i.test(text)) {
          for (const reference of text.match(/DCO\/\d+\/\d{2}-\d{2}/gi) ?? []) challans.add(reference);
        }
        if (/^Group\s*\/\s*Item\b/i.test(text) && /\bQty\b/.test(text)) {
          inItems = true;
          continue;
        }
        if (!inItems) continue;
        if (/^Total\b/i.test(text)) {
          total = Number(row.find(item => item.x >= 410 && item.x < 460)?.text.replaceAll(",", ""));
          inItems = false;
          continue;
        }
        const first = row[0];
        if (first.x >= 85 || !/^\d{8,14}$/.test(first.text)) continue;
        const quantity = Number(row.find(item => item.x >= 410 && item.x < 460)?.text.replaceAll(",", ""));
        const continuation = rows[index + 1]?.find(item => Math.abs(item.x - first.x) < 2 && /^\d{1,4}$/.test(item.text));
        if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("A SIC product row has an unreadable quantity.");
        const nameParts = row.filter(item => item.x >= 85 && item.x < 240);
        const nextRow = rows[index + 1];
        if (nextRow && first.y - nextRow[0].y <= 14 && !nextRow.some(item => item.x >= 410 && item.x < 460)) {
          nameParts.push(...nextRow.filter(item => item.x >= 85 && item.x < 240));
        }
        lines.push({ barcode: first.text + (continuation?.text ?? ""), quantity, name: nameParts.map(item => item.text).join(" ") });
      }
    }
    const parsedTotal = lines.reduce((sum, line) => sum + line.quantity, 0);
    if (!transferOut || !sicNumber || !lines.length || total === undefined || Math.abs(parsedTotal - total) > 0.000001 || !Number.isFinite(total)) {
      throw new Error("Could not verify the Transfer Out SIC and its item total.");
    }
    return { sicNumber, documentDate, site, references: [...new Set(references)], challans: [...challans], total, lines };
  } finally {
    await task.destroy();
  }
}

function productNameKey(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "")
    .replace(/(?:na)?fmcg$/, "").replace(/na(?=\d)/g, "");
}

function lineKey(line: SicLine) {
  return line.barcode.replace(/\s/g, "") || `name:${productNameKey(line.name ?? "")}`;
}

function productQuantities(lines: SicLine[]) {
  const quantities = new Map<string, number>();
  for (const line of lines) {
    const key = lineKey(line);
    quantities.set(key, (quantities.get(key) ?? 0) + line.quantity);
  }
  return quantities;
}

export function matchSicOrders(sic: { lines: SicLine[]; references: string[] }, orders: SicOrder[]) {
  const refs = new Set(sic.references.map(ref => ref.toUpperCase()));
  const candidates = orders.map(order => {
    const expected = productQuantities(order.lines);
    let nameMatches = 0;
    const actual = productQuantities(sic.lines.map(line => {
      if (line.barcode && expected.has(lineKey(line))) return line;
      const name = productNameKey(line.name ?? "");
      const possible = new Map(order.lines.filter(item => name && (!line.barcode || !item.barcode)
        && [item.name ?? "", ...(item.aliases ?? [])].some(alias => productNameKey(alias) === name))
        .map(item => [lineKey(item), item]));
      if (possible.size !== 1) return line;
      nameMatches++;
      return { ...line, ...possible.values().next().value!, quantity: line.quantity };
    }));
    const explicitReference = [order.reference, ...order.aliases].some(ref => refs.has(ref.toUpperCase()));
    const matchedProducts = [...actual.keys()].filter(key => key !== "name:" && expected.has(key)).length;
    const matchedBarcodes = new Set(sic.lines.filter(line => line.barcode && expected.has(lineKey(line))).map(lineKey)).size;
    const changes = [...new Set([...actual.keys(), ...expected.keys()])].flatMap(barcode => {
      const ordered = expected.get(barcode) ?? 0;
      const sicQuantity = actual.get(barcode) ?? 0;
      return Math.abs(ordered - sicQuantity) <= 0.000001 ? [] : [{ barcode, ordered, sicQuantity }];
    });
    return { reference: order.reference, explicitReference, matchedProducts, matchedBarcodes, nameMatches, changes,
      exact: matchedProducts > 0 && changes.length === 0,
      sameProducts: matchedProducts === actual.size && matchedProducts === expected.size };
  }).filter(candidate => candidate.explicitReference || candidate.matchedProducts > 0);
  const linked = candidates.filter(candidate => candidate.explicitReference);
  const exact = candidates.filter(candidate => candidate.exact);
  const sameProducts = candidates.filter(candidate => candidate.sameProducts);
  const suggested = linked.length === 1 ? linked[0] : linked.length > 1 ? undefined
    : exact.length === 1 ? exact[0] : exact.length ? undefined
    : sameProducts.length === 1 ? sameProducts[0] : undefined;
  candidates.sort((a, b) => Number(b.explicitReference) - Number(a.explicitReference)
    || Number(b.exact) - Number(a.exact) || Number(b.sameProducts) - Number(a.sameProducts)
    || b.matchedProducts - a.matchedProducts || a.changes.length - b.changes.length);
  return { suggested: suggested ?? null, candidates: candidates.slice(0, 20) };
}
