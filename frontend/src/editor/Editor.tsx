import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { getConfig } from "../config";
import { CatalogClient, CatalogError, KINDS, readAdminKey, saveAdminKey } from "./client";
import type { Item, Kind } from "./client";
import { KIND_LABELS, itemKey, itemLabel, parseItem, pretty, template } from "./fields";
import "../styles/editor.css";

/** What the form is editing: an item's key, a new item, or nothing. */
type Selection = { mode: "edit"; key: string } | { mode: "new" } | null;

const WRONG_KEY = "Wrong admin key. Enter it again to save changes.";

/** /editor: CRUD on the v3 game definitions in catalog, one JSON item at a time. */
export default function Editor({ client }: { client?: CatalogClient }) {
  const api = useMemo(() => client ?? new CatalogClient(getConfig().catalogUrl), [client]);
  const [kind, setKind] = useState<Kind>("role");
  const [items, setItems] = useState<Item[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [draft, setDraft] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [adminKey, setAdminKey] = useState(readAdminKey);
  const [keyDraft, setKeyDraft] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);

  // A slow answer for a kind the user already left must not replace the current list.
  const shownKind = useRef(kind);

  const load = useCallback(
    async (which: Kind) => {
      setLoadError(null);
      try {
        const list = await api.list(which);
        if (shownKind.current === which) setItems(list);
      } catch (e) {
        if (shownKind.current !== which) return;
        setItems(null);
        setLoadError(e instanceof CatalogError ? e.message : "Couldn't load the definitions.");
      }
    },
    [api],
  );

  useEffect(() => {
    shownKind.current = kind;
    void load(kind);
  }, [load, kind]);

  const parsed = useMemo(() => parseItem(kind, draft), [kind, draft]);
  const [plural, singular] = KIND_LABELS[kind];
  const isBalance = kind === "balance";

  function reset() {
    setServerError(null);
    setNotice(null);
  }

  // While a write is in flight the selection stays put, so its result lands on the item
  // it was for.
  function switchKind(next: Kind) {
    if (busy) return;
    setKind(next);
    setItems(null);
    setSelection(null);
    reset();
  }

  function select(item: Item) {
    if (busy) return;
    setSelection({ mode: "edit", key: itemKey(kind, item) });
    setDraft(pretty(item));
    reset();
  }

  function startNew() {
    if (busy) return;
    setSelection({ mode: "new" });
    setDraft(pretty(template(items ?? [])));
    reset();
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

  /** Run a write; on success reload the list so it shows what the server stored. */
  async function write(action: () => Promise<unknown>, done: string, after: Selection) {
    setBusy(true);
    reset();
    try {
      await action();
      await load(kind);
      setSelection(after);
      setNotice(done);
    } catch (e) {
      if (!(e instanceof CatalogError)) {
        // A bug on our side: say so under the form instead of an unhandled rejection.
        console.error(e);
        setServerError("Something went wrong in the editor. Reload and try again.");
        return;
      }
      if (e.status === 401) forgetKey(WRONG_KEY);
      else setServerError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function save(e: FormEvent) {
    e.preventDefault();
    if (!selection || !parsed.ok) return;
    const item = parsed.item;
    if (selection.mode === "new") {
      const id = String(item.id);
      void write(() => api.create(kind, item, adminKey), `Created ${id}.`, {
        mode: "edit",
        key: id,
      });
    } else {
      const key = selection.key;
      void write(() => api.update(kind, key, item, adminKey), `Saved ${key}.`, selection);
    }
  }

  function remove() {
    if (selection?.mode !== "edit") return;
    const key = selection.key;
    if (!window.confirm(`Delete ${singular} ${key}? Saved games that use it may break.`)) return;
    void write(() => api.remove(kind, key, adminKey), `Deleted ${key}.`, null);
  }

  const canWrite = adminKey !== "" && !busy && parsed.ok;
  const jsonError = selection && !parsed.ok ? parsed.error : null;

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

      <div className="editor__kind">
        <label htmlFor="kind">Definitions</label>
        <select id="kind" value={kind} onChange={(e) => switchKind(e.target.value as Kind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k][0]}
            </option>
          ))}
        </select>
      </div>

      {loadError && (
        <div role="alert" className="editor__banner">
          <span className="bad">{loadError}</span>
          <button type="button" className="btn" onClick={() => void load(kind)}>
            Retry
          </button>
        </div>
      )}

      <div className="editor__body">
        <div className="editor__list" aria-label={plural}>
          {!isBalance && (
            <button type="button" className="btn" onClick={startNew} disabled={!items || busy}>
              + New {singular}
            </button>
          )}
          {items === null && !loadError && <p className="muted">Loading…</p>}
          <ul>
            {(items ?? []).map((item) => {
              const key = itemKey(kind, item);
              const active = selection?.mode === "edit" && selection.key === key;
              return (
                <li key={key}>
                  <button
                    type="button"
                    className={active ? "is-active" : ""}
                    onClick={() => select(item)}
                    disabled={busy}
                  >
                    <span>{itemLabel(kind, item)}</span>
                    {!isBalance && <span className="muted">{key}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {selection ? (
          <form className="editor__form" onSubmit={save} noValidate>
            <h2>
              {selection.mode === "new" ? `New ${singular}` : `Edit ${singular} ${selection.key}`}
            </h2>
            <div className={`editor__field${jsonError || serverError ? " has-error" : ""}`}>
              <label htmlFor="definition-json">
                JSON <span className="muted">(the shape in game/model.ts)</span>
              </label>
              <textarea
                id="definition-json"
                className="editor__json"
                rows={24}
                spellCheck={false}
                value={draft}
                aria-invalid={jsonError || serverError ? true : undefined}
                aria-describedby={jsonError ? "definition-json-error" : undefined}
                onChange={(e) => setDraft(e.target.value)}
              />
              {jsonError && (
                <p id="definition-json-error" className="bad">
                  {jsonError}
                </p>
              )}
            </div>
            {serverError && (
              <p role="alert" className="bad">
                {serverError}
              </p>
            )}
            <div className="editor__actions">
              <button type="submit" className="btn" disabled={!canWrite}>
                {selection.mode === "new" ? "Create" : "Save"}
              </button>
              {selection.mode === "edit" && !isBalance && (
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={remove}
                  disabled={!adminKey || busy}
                >
                  Delete
                </button>
              )}
              {!adminKey && <span className="muted">Enter the admin key above to save.</span>}
            </div>
          </form>
        ) : (
          <p className="editor__empty muted">
            {isBalance ? "Pick the balance to edit it." : "Pick one to edit, or add a new one."}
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
