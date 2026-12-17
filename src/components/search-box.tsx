"use client";

import { Search } from "lucide-react";
import Form from "next/form";
import { usePathname, useSearchParams } from "next/navigation";

export function SearchForm({ query = "" }: { query?: string }) {
  return (
    <Form action="/kesfet" className="campus-search" role="search" aria-label="İlan arama">
      <button type="submit" className="campus-search__submit" aria-label="Ara">
        <Search size={20} aria-hidden="true" />
      </button>
      <input
        key={query}
        type="search"
        name="q"
        aria-label="Kitap, ders notu, araç gereç ara"
        placeholder="Kitap, ders notu, araç gereç ara..."
        defaultValue={query}
        autoComplete="off"
        maxLength={120}
      />
    </Form>
  );
}

export function SearchBox() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = pathname === "/kesfet" ? searchParams.get("q") : null;

  return <SearchForm query={query ?? ""} />;
}
