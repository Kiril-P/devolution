// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CatalogNote } from "./CatalogNote";

afterEach(cleanup);

describe("CatalogNote", () => {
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
