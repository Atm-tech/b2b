import { useState } from "react";
import { api } from "../app/shared";
import { WorkPage } from "./WorkPage";

type DocumentKind = "sic" | "grc" | "invoice";
type Comparison = {
  reference: string;
  matchedProducts: number;
  changes: { barcode: string; ordered: number; sicQuantity: number }[];
};
type DocumentPreview = {
  sicNumber?: string;
  grcNumber?: string;
  invoiceNumber?: string;
};
type Preview = {
  sic?: DocumentPreview;
  grc?: DocumentPreview;
  document?: DocumentPreview;
  suggested: Comparison | null;
  selectedComparison: Comparison | null;
  candidates: Comparison[];
};
type Result = { name: string; preview?: Preview; error?: string };

export function OrderDocumentUpload({ side, orderId, token, onBack, inline = false }: {
  side: "PO" | "SO";
  orderId?: string;
  token: string;
  onBack: () => void;
  inline?: boolean;
}) {
  const [kind, setKind] = useState<DocumentKind>("sic");
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const bulk = !orderId;

  async function previewFiles() {
    setBusy(true);
    setResults([]);
    try {
      for (const file of files) {
        try {
          const headers = { authorization: `Bearer ${token}` };
          const endpoint = side === "SO" ? `/sales-orders/document-preview/${kind}`
            : kind === "grc" ? "/purchase-orders/grc-preview" : "/purchase-orders/sic-preview";
          let body;
          if (kind === "grc") {
            body = { ...JSON.parse(await file.text()), purchaseOrderId: orderId };
          } else {
            body = new FormData();
            body.append("sic", file);
            if (orderId) body.append(side === "PO" ? "purchaseOrderId" : "salesOrderId", orderId);
          }
          const { data } = await api.post<Preview>(endpoint, body, { headers });
          setResults(current => [...current, { name: file.name, preview: data }]);
        } catch (error) {
          const problem = error as { response?: { data?: { message?: string } }; message?: string };
          setResults(current => [...current, { name: file.name, error: problem.response?.data?.message || problem.message || "Could not read this document." }]);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <section className="list-card">
      <form className="form-grid" onSubmit={event => { event.preventDefault(); void previewFiles(); }}>
        <label>Document type
          <select disabled={busy} value={kind} onChange={event => {
            setKind(event.target.value as DocumentKind);
            setFiles([]);
            setResults([]);
            setFileError("");
          }}>
            <option value="sic">SIC</option>
            {side === "PO" ? <option value="grc">GRC</option> : <option value="invoice">Sales Invoice</option>}
          </select>
        </label>
        <label>{bulk ? "Choose files" : "Choose file"}
          <input key={kind} type="file" multiple={bulk} disabled={busy}
            accept={kind === "grc" ? ".json,application/json" : ".pdf,application/pdf"}
            onChange={event => {
              const selected = Array.from(event.target.files ?? []);
              setFiles(selected.length <= 20 ? selected : []);
              setResults([]);
              setFileError(selected.length > 20 ? "Choose up to 20 files per batch." : "");
            }} />
        </label>
        {kind === "grc" && <p className="wide-field">GRC preview currently accepts structured JSON.</p>}
        {fileError && <p role="alert" className="wide-field">{fileError}</p>}
        <div className="wide-field payment-card-actions">
          <button className="primary-button" type="submit" disabled={busy || !files.length}>{busy ? "Checking documents…" : "Upload for review"}</button>
        </div>
      </form>
      {results.length > 0 && <section className="stack-list top-gap" aria-live="polite">
        {results.map(({ name, preview, error }, index) => {
          if (!preview) return <article className="list-card" key={index}><strong>{name}</strong><p role="alert">{error}</p></article>;
          const document = preview.sic ?? preview.grc ?? preview.document;
          const comparison = preview.selectedComparison ?? preview.suggested;
          return <article className="list-card" key={index}>
            <strong>{document?.sicNumber ?? document?.grcNumber ?? document?.invoiceNumber ?? name}</strong>
            <p>{comparison ? `${orderId ? "Selected" : "Suggested"} ${side} ${comparison.reference} · ${comparison.matchedProducts} products matched`
              : preview.candidates.length ? "Needs review · " + preview.candidates.map(candidate => candidate.reference).join(", ")
              : `No matching ${side} found`}</p>
            {comparison && comparison.changes.length > 0 && <div className="table-wrap"><table>
              <thead><tr><th>Product / barcode</th><th>Order qty</th><th>Document qty</th></tr></thead>
              <tbody>{comparison.changes.map(change => <tr key={change.barcode}>
                <td>{change.barcode.replace(/^name:/, "")}</td><td>{change.ordered}</td><td>{change.sicQuantity}</td>
              </tr>)}</tbody>
            </table></div>}
          </article>;
        })}
      </section>}
    </section>
  );
  return inline ? form : <WorkPage open title={bulk ? `Bulk ${side} uploads` : `Upload to ${side}`} reference={orderId ?? `${side} uploads`} onBack={onBack}>{form}</WorkPage>;
}
