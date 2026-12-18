"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import { EmptyState, ErrorNote, Loading, PageHeader, Pager, fmtDate, fmtNumber } from "@/components/ui";
import { api, type Page } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useVendors } from "@/lib/queries";

type Offer = {
  id: string;
  vendor_name: string;
  vendor_code: string;
  item_code: string | null;
  description: string | null;
  upc: string | null;
  catalog_item_number: string | null;
  unit_cost: string | null;
  currency: string | null;
  price_basis: string;
  quantity: string | null;
  reported_quantity: string | null;
  quantity_unit: string;
  availability: string | null;
  needs_review: boolean;
  received_at: string;
  source: string;
  filename: string;
  row_number: number;
  job_id: string;
};

function price(offer: Offer) {
  if (offer.unit_cost === null) return "Not provided";
  return offer.currency
    ? new Intl.NumberFormat(undefined, {
        style: "currency", currency: offer.currency, currencyDisplay: "code", maximumFractionDigits: 4,
      }).format(Number(offer.unit_cost))
    : fmtNumber(offer.unit_cost);
}

function stock(offer: Offer) {
  if (offer.needs_review) return "Needs review";
  const unit = offer.quantity_unit === "case" ? "case" : "unit";
  if (offer.quantity !== null) {
    return `${fmtNumber(offer.quantity)} ${unit}${Number(offer.quantity) === 1 ? "" : "s"}`;
  }
  if (offer.reported_quantity && /^\d+\+$/.test(offer.reported_quantity)) {
    return `${offer.reported_quantity} ${unit}s`;
  }
  return "Count unknown";
}

const availability: Record<string, string> = {
  AVAILABLE: "In stock", OUT_OF_STOCK: "Out of stock", DISCONTINUED: "Discontinued",
};

function SourceDetails({ offer }: { offer: Offer }) {
  const { hasRole } = useAuth();
  const fields = useQuery({
    queryKey: ["vendor-inventory", offer.id, "source"],
    queryFn: () => api.get<{ columns: { name: string; value: string }[] }>(`/vendor-inventory/${offer.id}/source`),
    staleTime: Infinity,
  });
  return (
    <section className="inventory-source" aria-label="Original vendor details">
      <h2>Original vendor details</h2>
      <p>{offer.source} · {offer.filename} · Row {offer.row_number}</p>
      {fields.isPending && <Loading what="Loading source fields" />}
      <ErrorNote error={fields.error} />
      {fields.isError && <button className="button" onClick={() => void fields.refetch()}>Try again</button>}
      {fields.data && <dl>{fields.data.columns.map((column, i) => (
        <div key={i}><dt>{column.name}</dt><dd>{column.value || "—"}</dd></div>
      ))}</dl>}
      {hasRole("DATA_OPERATOR", "PURCHASING_MANAGER") && (
        <Link href={`/imports?job=${offer.job_id}`}>View import report</Link>
      )}
    </section>
  );
}

function OfferTable({ offers }: { offers: Offer[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  return (
    <table className="inventory-table" aria-label="Vendor inventory results">
      <thead><tr>
        <th scope="col">Item</th><th scope="col">Vendor</th><th scope="col">Price</th>
        <th scope="col">Stock</th><th scope="col">File received</th>
      </tr></thead>
      <tbody>{offers.map(offer => {
        const open = expanded === offer.id;
        const name = offer.description || offer.item_code || offer.upc || "Vendor item";
        const status = !offer.needs_review && availability[offer.availability ?? ""];
        return <Fragment key={offer.id}>
          <tr className="inventory-offer">
            <td className="inventory-item">
              <button className="inventory-item-toggle" aria-expanded={open}
                aria-controls={open ? `source-${offer.id}` : undefined}
                onClick={() => setExpanded(open ? null : offer.id)}>
                <span aria-hidden="true" className="inventory-chevron">{open ? "▾" : "▸"}</span>{name}
              </button>
              {offer.item_code && <small>Item code {offer.item_code}</small>}
              {offer.upc && <small>UPC {offer.upc}</small>}
              {offer.catalog_item_number && <small>Nineyard {offer.catalog_item_number}</small>}
            </td>
            <td data-field="Vendor">{offer.vendor_name}
              {offer.vendor_code.toLowerCase() !== offer.vendor_name.toLowerCase() && <small>{offer.vendor_code}</small>}
            </td>
            <td data-field="Price"><strong>{price(offer)}</strong>
              {offer.unit_cost !== null && <small>{offer.price_basis === "case" ? "per case" : "each"}</small>}
            </td>
            <td data-field="Stock">{stock(offer)}{status && <small>{status}</small>}</td>
            <td data-field="File received"><time dateTime={offer.received_at} title={fmtDate(offer.received_at)}>
              {new Date(offer.received_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
            </time></td>
          </tr>
          {open && <tr className="inventory-detail-row" id={`source-${offer.id}`}>
            <td colSpan={5}><SourceDetails offer={offer} /></td>
          </tr>}
        </Fragment>;
      })}</tbody>
    </table>
  );
}

function Inventory() {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const q = params.get("q")?.trim().slice(0, 200) || "";
  const vendor = params.get("vendor") || "";
  const pageValue = Number(params.get("page"));
  const page = Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const vendors = useVendors({ page_size: 200 });
  const results = useQuery({
    queryKey: ["vendor-inventory", { q, vendor, page }],
    queryFn: () => api.get<Page<Offer>>("/vendor-inventory", { q, vendor_id: vendor, page, page_size: 25 }),
  });

  const searchInput = useRef<HTMLInputElement>(null);
  const vendorSelect = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (searchInput.current) searchInput.current.value = q;
    if (vendorSelect.current) vendorSelect.current.value = vendor;
  }, [q, vendor]);

  function navigate(query: string, vendorId: string, nextPage = 1) {
    const next = new URLSearchParams();
    if (query.trim()) next.set("q", query.trim());
    if (vendorId) next.set("vendor", vendorId);
    if (nextPage > 1) next.set("page", String(nextPage));
    router.push(next.size ? `${path}?${next}` : path, { scroll: false });
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    navigate(String(form.get("q") ?? ""), String(form.get("vendor") ?? ""));
  }

  return (
    <div className="inventory-page">
      <PageHeader title="Vendor inventory" lede="Find prices and stock across your vendors’ latest imported lists." />
      <form role="search" aria-label="Vendor inventory" className="inventory-search card" onSubmit={search}>
        <div className="inventory-control"><label htmlFor="inventory-query">Find an item</label>
          <input ref={searchInput} id="inventory-query" type="search" name="q" defaultValue={q} maxLength={200} placeholder="Description, UPC, or item code" />
        </div>
        <div className="inventory-control"><label htmlFor="inventory-vendor">Vendor</label>
          <select ref={vendorSelect} id="inventory-vendor" name="vendor" defaultValue={vendor}>
            <option value="">All vendors</option>
            {vendor && !vendors.data?.items.some(v => v.id === vendor) && <option value={vendor}>Selected vendor</option>}
            {vendors.data?.items.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </div>
        <button className="button button--primary" type="submit">Search inventory</button>
      </form>
      <ErrorNote error={vendors.error} />
      {results.isPending && <Loading what="Loading vendor inventory" />}
      <ErrorNote error={results.error} />
      {results.isError && <button className="button" onClick={() => void results.refetch()}>Retry search</button>}
      {results.data && <>
        <div className="inventory-summary">
          <p role="status">{fmtNumber(results.data.total)} {results.data.total === 1 ? "item" : "items"}
            {q && <> matching <strong>“{q}”</strong></>}</p>
          {(q || vendor || page > 1) && <button className="button" onClick={() => navigate("", "")}>Clear filters</button>}
        </div>
        {results.data.items.length ? <OfferTable key={params.toString()} offers={results.data.items} /> :
          <EmptyState title={q || vendor ? "No matching items" : "No vendor items on this page"}
            text={q || vendor ? "Try a shorter description, check the item code, or search all vendors." : "Vendor items appear here after a completed inventory import."} />}
        <Pager page={page} pageSize={results.data.page_size} total={results.data.total} onPage={next => navigate(q, vendor, next)} />
      </>}
    </div>
  );
}

export default function VendorInventoryPage() {
  return <Suspense fallback={<Loading what="Opening vendor inventory" />}><Inventory /></Suspense>;
}
