// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CatalogNote } from "./CatalogNote";

afterEach(cleanup);

describe("CatalogNote", () => {
  it("explains that purchases stay enabled while the catalog wakes", () => {
    render(<CatalogNote offline waking />);
    expect(screen.getByRole("status").textContent).toMatch(/Catalog waking up/);
    expect(screen.getByRole("status").textContent).toMatch(/Purchases stay enabled/);
  });

  it("says the catalog is offline, as a status line rather than an alert", () => {
    render(<CatalogNote offline />);
    expect(screen.getByRole("status").textContent).toMatch(/Catalog offline/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("goes away when catalog answers again", () => {
    const { rerender } = render(<CatalogNote offline />);
    rerender(<CatalogNote offline={false} />);
    expect(screen.queryByText(/Catalog offline/)).toBeNull();
  });
});
