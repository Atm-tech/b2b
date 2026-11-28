import { useEffect, useId, useRef, useState, type RefObject } from "react";
import type { GenesisProduct } from "@aapoorti-b2b/domain";
import { searchGenesisProducts } from "./genesisSearch";

export function GenesisProductSearch({ products, query, onQuery, onSelect, disabled, inputRef, autoScan = false }: {
  products: GenesisProduct[]; query: string; onQuery: (query: string) => void;
  onSelect: (product: GenesisProduct) => void; disabled: boolean; inputRef: RefObject<HTMLInputElement | null>; autoScan?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const lastSubmitted = useRef("");
  const selectRef = useRef((product: GenesisProduct) => {});
  const matches = searchGenesisProducts(products, query);
  const show = open && query.trim().length > 0 && !disabled;
  useEffect(() => { if (show && active >= 0 && matches[active]) document.getElementById(`${id}-${matches[active].barcode}`)?.scrollIntoView({ block: "nearest" }); }, [show, active, query]);
  function select(product: GenesisProduct) { lastSubmitted.current = product.barcode; setOpen(false); setActive(-1); onSelect(product); }
  selectRef.current = select;
  useEffect(() => {
    if (!autoScan || disabled || !query.trim() || query.includes(".") || query.includes(",") || lastSubmitted.current === query.trim()) return;
    // Some keyboard-wedge scanners have no Enter/Tab suffix. Wait for the full code,
    // then resolve exact identifiers only; never guess a predictive suggestion.
    const exact = products.find(product => product.barcode === query.trim());
    if (!exact) return;
    const timer = setTimeout(() => { selectRef.current(exact); }, 200);
    return () => clearTimeout(timer);
  }, [autoScan, disabled, query, products]);
  return <div className="genesis-product-search">
    <label htmlFor={`${id}-input`}>Scan / enter barcode or product name</label>
    <input id={`${id}-input`} ref={inputRef} role="combobox" aria-autocomplete="list" aria-expanded={show} aria-controls={`${id}-suggestions`} aria-activedescendant={show && active >= 0 && matches[active] ? `${id}-${matches[active].barcode}` : undefined}
      autoComplete="off" value={query} disabled={disabled} placeholder="Type a product name or scan a barcode"
      onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setActive(-1); }}
      onChange={event => { lastSubmitted.current = ""; onQuery(event.target.value); setActive(-1); setOpen(true); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if((event.key==="Enter"||event.key==="Tab") && /^[A-Za-z]*[0-9]+[.,][0-9]*$/.test(query.trim())){event.preventDefault();onQuery(query);return;}
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); setOpen(true);
          setActive(current => event.key === "ArrowDown" ? Math.min(current + 1, matches.length - 1) : Math.max(current - 1, 0));
        } else if (event.key === "Escape") { event.preventDefault(); setOpen(false); setActive(-1); }
        else if (event.key === "Tab") {
          const exact = products.find(product => product.barcode === query.trim());
          if (exact && lastSubmitted.current !== exact.barcode) { event.preventDefault(); select(exact); }
        }
        else if (event.key === "Enter") {
          const exact = products.find(product => product.barcode === query.trim());
          if (exact) { event.preventDefault(); select(exact); }
          else if (show && active >= 0 && matches[active]) { event.preventDefault(); select(matches[active]); }
          else if (matches.length === 1 && !/^[A-Za-z]?\d+$/.test(query.trim())) { event.preventDefault(); select(matches[0]); }
          else if (matches.length) { event.preventDefault(); setOpen(true); setActive(0); }
          // Unknown barcode submits the parent form to show its normal not-found error.
        }
      }} />
    {show ? <div className="genesis-search-results"><ul id={`${id}-suggestions`} role="listbox" aria-label="Matching GP products">{matches.map((product,index) => <li key={product.barcode} id={`${id}-${product.barcode}`} role="option" aria-selected={active === index}
      onMouseDown={event => event.preventDefault()} onClick={() => select(product)} onMouseEnter={() => setActive(index)}>
      <strong>{product.article}</strong><span>{product.barcode}</span><small>MRP ₹{product.mrp.toFixed(2)} · RSP ₹{product.rsp.toFixed(2)} · Available {product.availableQuantity ?? 0}</small>
    </li>)}</ul><p role="status">{matches.length ? `${matches.length} suggestions. Choose a product; ↑ ↓ and Enter also work.` : "No matching products in this GP dataset."}</p></div> : null}
  </div>;
}
