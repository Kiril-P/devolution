import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { getConfig } from "../config";
import { ApiError } from "../game/api";
import type { Catalog } from "../game/types";
import { CatalogClient, readAdminKey, saveAdminKey, type Resource } from "./client";
import {
  FIELDS,
  blankForm,
  fieldForMessage,
  rowKey,
  toBody,
  toForm,
  type FormValues,
} from "./fields";
import "../styles/editor.css";

const TABS: { id: Resource; label: string }[] = [
  { id: "tiers", label: "Tiers" },
  { id: "upgrades", label: "Upgrades" },
  { id: "stages", label: "Stages" },
];

type Row = Record<string, unknown>;
/** What the form is editing: a row's key, a new row, or nothing. */
type Selection = { mode: "edit"; key: string } | { mode: "new" } | null;
interface Errors {
  field?: string;
  message?: string;
}

const WRONG_KEY = "Wrong admin key. Enter it again to save changes.";

/** /editor: catalog CRUD for game designers (spec §5, §8). */
export default function Editor({ client }: { client?: CatalogClient }) {
  const api = useMemo(() => client ?? new CatalogClient(getConfig().catalogUrl), [client]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Resource>("tiers");
  const [selection, setSelection] = useState<Selection>(null);
  const [form, setForm] = useState<FormValues>({});
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [adminKey, setAdminKey] = useState(readAdminKey);
  const [keyDraft, setKeyDraft] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setCatalog(await api.getCatalog());
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.message : "Couldn't load the catalog.");
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows: Row[] = (catalog?.[tab] ?? []) as unknown as Row[];

  function switchTab(next: Resource) {
    setTab(next);
    setSelection(null);
    setErrors({});
    setNotice(null);
  }

  function select(row: Row) {
    setSelection({ mode: "edit", key: rowKey(tab, row) });
    setForm(toForm(tab, row));
    setErrors({});
    setNotice(null);
  }

  function startNew() {
    setSelection({ mode: "new" });
    setForm(blankForm(tab));
    setErrors({});
    setNotice(null);
  }

  function rememberKey(e: FormEvent) {
    e.preventDefault();
    const key = keyDraft.trim();
    if (!key) return;
    saveAdminKey(key);
    setAdminKey(key);
    setKeyDraft("");
    setKeyError(null);
  }

  function forgetKey(message: string | null) {
    saveAdminKey("");
    setAdminKey("");
    setKeyError(message);
  }

  /** Run a write; on success reload the catalog so the list shows what the server stored. */
  async function write(action: () => Promise<unknown>, done: string, after: Selection) {
    setBusy(true);
    setErrors({});
    setNotice(null);
    try {
      await action();
      await load();
      setSelection(after);
      setNotice(done);
    } catch (e) {
      if (!(e instanceof ApiError)) {
        // A bug on our side: say so under the form instead of an unhandled rejection.
        console.error(e);
        setErrors({ message: "Something went wrong in the editor. Reload and try again." });
        return;
      }
      if (e.status === 401) forgetKey(WRONG_KEY);
      else if (e.status === 422)
        setErrors({ field: fieldForMessage(tab, e.message) ?? undefined, message: e.message });
      else setErrors({ message: e.message });
    } finally {
      setBusy(false);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (!selection) return;
    if (selection.mode === "new") {
      const body = toBody(tab, form, true);
      void write(() => api.create(tab, body, adminKey), `Created ${String(body.id)}.`, {
        mode: "edit",
        key: String(body.id),
      });
    } else {
      const body = toBody(tab, form, false);
      void write(
        () => api.update(tab, selection.key, body, adminKey),
        `Saved ${selection.key}.`,
        selection,
      );
    }
  }

  function remove() {
    if (selection?.mode !== "edit") return;
    const key = selection.key;
    if (!window.confirm(`Delete ${key}? Games that already own it keep it.`)) return;
    void write(() => api.remove(tab, key, adminKey), `Deleted ${key}.`, null);
  }

  const canWrite = adminKey !== "" && !busy;
  const isStages = tab === "stages";

  return (
    <div className="editor">
      <header className="editor__top">
        <h1>
          DEVOLUTION <span className="muted">/ editor</span>
        </h1>
        <a className="editor__back" href="/">
          Back to the game
        </a>
      </header>

      <section className="editor__key" aria-label="Admin key">
        {adminKey ? (
          <p>
            <span className="good">Admin key set for this tab.</span>{" "}
            <button type="button" className="editor__link" onClick={() => forgetKey(null)}>
              Forget key
            </button>
          </p>
        ) : (
          <form onSubmit={rememberKey}>
            <label htmlFor="admin-key">
              Admin key (needed to save; kept until you close the tab)
            </label>
            <input
              id="admin-key"
              type="password"
              autoComplete="off"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
            />
            <button type="submit" className="btn">
              Use key
            </button>
            {keyError && (
              <p role="alert" className="bad">
                {keyError}
              </p>
            )}
          </form>
        )}
      </section>

      {loadError && (
        <div role="alert" className="editor__banner">
          <span className="bad">{loadError}</span>
          <button type="button" className="btn" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}

      <nav className="editor__tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "is-active" : ""}
            onClick={() => switchTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="editor__body">
        <div className="editor__list">
          {!isStages && (
            <button type="button" className="btn" onClick={startNew} disabled={!catalog}>
              + New {tab === "tiers" ? "tier" : "upgrade"}
            </button>
          )}
          {catalog === null && !loadError && <p className="muted">Loading…</p>}
          <ul>
            {rows.map((row) => {
              const key = rowKey(tab, row);
              const active = selection?.mode === "edit" && selection.key === key;
              return (
                <li key={key}>
                  <button
                    type="button"
                    className={active ? "is-active" : ""}
                    onClick={() => select(row)}
                  >
                    <span>{String(row.name)}</span>
                    <span className="muted">{isStages ? `#${key}` : key}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {selection ? (
          <form className="editor__form" onSubmit={save} noValidate>
            <h2>
              {selection.mode === "new"
                ? `New ${tab === "tiers" ? "tier" : "upgrade"}`
                : `${isStages ? "Stage" : "Edit"} ${selection.key}`}
            </h2>
            {FIELDS[tab].map((f) => {
              if (f.name === "id" && selection.mode === "edit") return null;
              const id = `field-${f.name}`;
              const error = errors.field === f.name ? errors.message : undefined;
              const props = {
                id,
                name: f.name,
                value: form[f.name] ?? "",
                "aria-invalid": error ? true : undefined,
                "aria-describedby": error ? `${id}-error` : undefined,
                onChange: (e: { target: { value: string } }) =>
                  setForm((v) => ({ ...v, [f.name]: e.target.value })),
              };
              return (
                <div key={f.name} className={`editor__field${error ? " has-error" : ""}`}>
                  <label htmlFor={id}>
                    {f.label} {f.hint && <span className="muted">({f.hint})</span>}
                  </label>
                  {f.kind === "longtext" ? (
                    <textarea rows={2} {...props} />
                  ) : f.kind === "select" ? (
                    <select {...props}>
                      {f.options!.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      inputMode={f.kind === "number" ? "decimal" : undefined}
                      {...props}
                    />
                  )}
                  {error && (
                    <p id={`${id}-error`} className="bad">
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
            {errors.message && !errors.field && (
              <p role="alert" className="bad">
                {errors.message}
              </p>
            )}
            <div className="editor__actions">
              <button type="submit" className="btn" disabled={!canWrite}>
                {selection.mode === "new" ? "Create" : "Save"}
              </button>
              {selection.mode === "edit" && !isStages && (
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={remove}
                  disabled={!canWrite}
                >
                  Delete
                </button>
              )}
              {!adminKey && <span className="muted">Enter the admin key above to save.</span>}
            </div>
          </form>
        ) : (
          <p className="editor__empty muted">
            {isStages
              ? "Pick a stage to change its name or cost."
              : "Pick one to edit, or add a new one."}
          </p>
        )}
      </div>
      {notice && (
        <p role="status" className="editor__notice good">
          {notice}
        </p>
      )}
    </div>
  );
}
