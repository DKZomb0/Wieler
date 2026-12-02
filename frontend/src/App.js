import React, { useCallback, useEffect, useMemo, useState } from "react";
import LoginPage from "./components/LoginPage";
import Combobox from "./components/Combobox";
import { CATEGORY_GROUPS, KNOWN_CATEGORIES } from "./categories";
import supabase from "./supabase";
import config from "./config";
import "./App.css";

const formatDate = (dateString) => {
  if (!dateString) return "Onbekende datum";
  const date = new Date(dateString);
  return date.toLocaleDateString("nl-NL", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

const App = () => {
  const [session, setSession] = useState(undefined); // undefined = still loading
  const playerName = session?.user?.email || null;
  const [memberships, setMemberships] = useState(null); // null = still loading
  const canWrite = !!memberships?.some((m) => m.can_write);
  const [searchTerm, setSearchTerm] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [filter, setFilter] = useState({ racer: "", categorie: "" });
  const [raceHistory, setRaceHistory] = useState([]);
  const [total, setTotal] = useState(0);
  const [options, setOptions] = useState({ raceNames: [], teams: [], categories: [] });
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formData, setFormData] = useState({
    racerName: "",
    raceName: "",
    score: "",
    raceDate: "",
    categorie: "",
    team: "",
  });
  const [statusMessage, setStatusMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return setMemberships(null);
    supabase.from("group_members").select("can_write").then(({ data }) => setMemberships(data || []));
  }, [session?.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-dismiss toasts
  useEffect(() => {
    if (!statusMessage) return;
    const t = setTimeout(() => setStatusMessage(""), 4000);
    return () => clearTimeout(t);
  }, [statusMessage]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(""), 5000);
    return () => clearTimeout(t);
  }, [error]);

  const headers = useMemo(() => {
    if (!session) return {};
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    };
  }, [session]);

  const prefillState = React.useRef({ lastRacer: "", applied: false });

  useEffect(() => {
    const { racerName, categorie, team } = formData;
    if (!racerName) {
      prefillState.current = { lastRacer: "", applied: false };
      return;
    }
    if (prefillState.current.lastRacer !== racerName) {
      prefillState.current = { lastRacer: racerName, applied: false };
    }
    if (prefillState.current.applied) return;

    const lastEntry = raceHistory.find((race) => race.racerName === racerName);
    if (!lastEntry) return;

    const updates = {};
    if (!categorie && lastEntry.categorie) updates.categorie = lastEntry.categorie;
    if (!team && lastEntry.team) updates.team = lastEntry.team;

    if (Object.keys(updates).length) {
      prefillState.current.applied = true;
      setFormData((prev) => ({ ...prev, ...updates }));
    }
  }, [formData, raceHistory]);

  const handleLogout = () => {
    supabase.auth.signOut();
    setFilter({ racer: "", categorie: "" });
    setRaceHistory([]);
    setSuggestions([]);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setFormOpen(false);
    setFormData({ racerName: "", raceName: "", score: "", raceDate: "", categorie: "", team: "" });
  };

  const fetchSuggestions = useCallback(async (query) => {
    if (!playerName) return;
    if (!query || query.length < 2) {
      setSuggestions([]);
      return;
    }
    try {
      const response = await fetch(
        `${config.apiBaseUrl}/api/races?search=${encodeURIComponent(query)}`,
        { headers }
      );
      if (!response.ok) throw new Error("Kon suggesties niet laden");
      const data = await response.json();
      setSuggestions(data);
    } catch (err) {
      setError(err.message);
    }
  }, [headers, playerName]);

  const loadResults = useCallback(async (next, offset = 0) => {
    setIsLoading(offset === 0);
    setError("");
    try {
      const params = new URLSearchParams();
      if (next.racer) params.set("racer", next.racer);
      if (next.categorie) params.set("categorie", next.categorie);
      if (offset) params.set("offset", offset);
      const response = await fetch(`${config.apiBaseUrl}/api/races?${params}`, { headers });
      if (!response.ok) throw new Error("Kon resultaten niet laden");
      const data = await response.json();
      setRaceHistory((prev) => (offset ? [...prev, ...data] : data));
      setTotal(Number(response.headers.get("X-Total-Count")) || 0);
      setFilter(next);
    } catch (err) {
      setError(err.message);
      if (!offset) setRaceHistory([]);
    } finally {
      setIsLoading(false);
    }
  }, [headers]);

  // Every race name, team and category already entered, for the form's suggestions and the filter.
  const loadOptions = useCallback(async () => {
    try {
      const response = await fetch(`${config.apiBaseUrl}/api/races?options=1`, { headers });
      if (response.ok) setOptions(await response.json());
    } catch {
      /* suggestions are optional */
    }
  }, [headers]);

  const handleSearch = (e) => {
    e.preventDefault();
    loadResults({ ...filter, racer: searchTerm.trim() });
  };

  const handleAddRace = async (e) => {
    e.preventDefault();
    setStatusMessage("");
    setError("");

    if (!formData.racerName || !formData.raceName || !formData.score || !formData.raceDate) {
      setError("Vul alle velden in om een race op te slaan.");
      return;
    }

    const parsedScore = parseInt(formData.score, 10);
    if (Number.isNaN(parsedScore)) {
      setError("Resultaat moet een geheel getal zijn.");
      return;
    }

    try {
      const url = `${config.apiBaseUrl}/api/races${editingId ? `?id=${editingId}` : ""}`;
      const method = editingId ? "PUT" : "POST";
      const response = await fetch(url, {
        method,
        headers,
        body: JSON.stringify({ ...formData, score: parsedScore }),
      });

      if (!response.ok) {
        throw new Error(editingId ? "Bijwerken van race mislukt" : "Opslaan van race mislukt");
      }

      const newEntry = await response.json();
      setStatusMessage(
        editingId
          ? `Race voor ${newEntry.racerName} bijgewerkt.`
          : `Race voor ${newEntry.racerName} opgeslagen.`
      );

      loadResults(filter);
      loadOptions();

      setSuggestions([]);
      setFormData({ racerName: "", raceName: "", score: "", raceDate: "", categorie: "", team: "" });
      setEditingId(null);
      setFormOpen(false);
    } catch (err) {
      setError(err.message);
    }
  };

  const startEdit = (race) => {
    setEditingId(race.id);
    setFormOpen(true);
    setFormData({
      racerName: race.racerName,
      raceName: race.raceName,
      score: race.score,
      raceDate: race.raceDate,
      categorie: race.categorie || "",
      team: race.team || "",
    });
  };

  const deleteRace = async (race) => {
    if (!window.confirm(`Resultaat van ${race.racerName} in ${race.raceName} verwijderen?`)) return;
    try {
      const response = await fetch(`${config.apiBaseUrl}/api/races?id=${race.id}`, {
        method: "DELETE",
        headers,
      });
      if (!response.ok && response.status !== 204) throw new Error("Verwijderen mislukt");
      setRaceHistory((prev) => prev.filter((item) => item.id !== race.id));
      setTotal((t) => t - 1);
      setStatusMessage("Resultaat verwijderd.");
      if (editingId === race.id) cancelEdit();
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    if (!playerName) return;
    fetchSuggestions(searchTerm.trim());
  }, [searchTerm, playerName, fetchSuggestions]);

  useEffect(() => {
    if (!playerName) return;
    loadResults({ racer: "", categorie: "" });
    loadOptions();
  }, [playerName]); // eslint-disable-line react-hooks/exhaustive-deps

  if (session === undefined) return null;
  if (!playerName) return <LoginPage />;

  const field = (key) => ({
    value: formData[key],
    onChange: (e) => setFormData({ ...formData, [key]: e.target.value }),
  });

  return (
    <div className="page">
      <header className="topbar">
        <h1 className="brand">Wieler Uitslagenlog</h1>
        <div className="account">
          <span className="account-email">{playerName}</span>
          <button type="button" className="btn btn-ghost" onClick={handleLogout}>
            Uitloggen
          </button>
        </div>
      </header>

      <main className={`layout${canWrite ? "" : " layout-readonly"}`}>
        <section className="results" aria-labelledby="results-title">
          <form onSubmit={handleSearch} className="search" role="search">
            <label htmlFor="search" className="sr-only">Zoek een renner</label>
            <input
              id="search"
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Zoek een renner"
              autoComplete="off"
            />
            <button type="submit" className="btn btn-primary">Zoeken</button>
          </form>

          <label className="filter">
            <span className="sr-only">Categorie</span>
            <select
              value={filter.categorie}
              onChange={(e) => loadResults({ ...filter, categorie: e.target.value })}
            >
              <option value="">Alle categorieën</option>
              {options.categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.value} ({c.count})
                </option>
              ))}
            </select>
          </label>

          {suggestions.length > 0 && (
            <ul className="chips" aria-label="Suggesties">
              {suggestions.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    className="chip"
                    onClick={() => {
                      setSearchTerm(name);
                      loadResults({ ...filter, racer: name });
                    }}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="results-head">
            <h2 id="results-title">
              {[filter.racer, filter.categorie].filter(Boolean).join(" – ") || "Recente resultaten"}
            </h2>
            {(filter.racer || filter.categorie) && (
              <button
                type="button"
                className="btn btn-link"
                onClick={() => {
                  setSearchTerm("");
                  loadResults({ racer: "", categorie: "" });
                }}
              >
                Filters wissen
              </button>
            )}
          </div>
          {!isLoading && <p className="count">{total} resultaten</p>}

          {memberships?.length === 0 && (
            <p className="note">Je bent nog niet toegevoegd aan een groep. Vraag een beheerder om toegang.</p>
          )}

          {isLoading && <p className="note" role="status">Laden…</p>}

          {!isLoading && raceHistory.length === 0 && (
            <p className="note">
              {filter.racer || filter.categorie
                ? "Geen resultaten voor deze selectie."
                : "Nog geen resultaten. Voeg je eerste race toe."}
            </p>
          )}

          {!isLoading && raceHistory.length > 0 && (
            <ul className="rows">
              {raceHistory.map((race) => (
                <li key={race.id} className={`row${editingId === race.id ? " is-editing" : ""}`}>
                  <div className="plate" aria-label={`Resultaat ${race.score}`}>{race.score}</div>
                  <div className="row-main">
                    <button
                      type="button"
                      className="row-rider"
                      onClick={() => {
                        setSearchTerm(race.racerName);
                        loadResults({ ...filter, racer: race.racerName });
                      }}
                    >
                      {race.racerName}
                    </button>
                    <p className="row-race">{race.raceName}</p>
                    <p className="row-meta">
                      <span>{formatDate(race.raceDate)}</span>
                      {race.categorie && <span>{race.categorie}</span>}
                      {race.team && <span>{race.team}</span>}
                    </p>
                  </div>
                  <div className="row-actions">
                    {canWrite && (
                      <button type="button" className="btn btn-small" onClick={() => startEdit(race)}>
                        Wijzig
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {!isLoading && raceHistory.length < total && (
            <button
              type="button"
              className="btn btn-wide more"
              onClick={() => loadResults(filter, raceHistory.length)}
            >
              Toon meer ({raceHistory.length} van {total})
            </button>
          )}
        </section>

        {canWrite && <section
          className={`sheet${formOpen ? " is-open" : ""}`}
          aria-labelledby="form-title"
        >
          <div className="sheet-head">
            <h2 id="form-title">{editingId ? "Race wijzigen" : "Race toevoegen"}</h2>
            <button type="button" className="btn btn-ghost sheet-close" onClick={cancelEdit}>
              Sluiten
            </button>
          </div>
          <form className="form" onSubmit={handleAddRace}>
            <label className="field">
              <span>Renner</span>
              <Combobox
                value={formData.racerName}
                options={suggestions}
                onChange={(v) => {
                  setFormData((prev) => ({ ...prev, racerName: v }));
                  fetchSuggestions(v);
                }}
              />
            </label>

            <label className="field">
              <span>Wedstrijd</span>
              <Combobox
                value={formData.raceName}
                options={options.raceNames}
                onChange={(v) => setFormData((prev) => ({ ...prev, raceName: v }))}
              />
            </label>

            <div className="field-pair">
              <label className="field">
                <span>Resultaat</span>
                <input type="number" inputMode="numeric" step="1" {...field("score")} />
              </label>
              <label className="field">
                <span>Datum</span>
                <input type="date" {...field("raceDate")} />
              </label>
            </div>

            <div className="field-pair">
              <label className="field">
                <span>Categorie</span>
                <select {...field("categorie")}>
                  <option value="">Geen categorie</option>
                  {CATEGORY_GROUPS.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.items.map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </optgroup>
                  ))}
                  {formData.categorie && !KNOWN_CATEGORIES.has(formData.categorie) && (
                    <option value={formData.categorie}>{formData.categorie} (oud)</option>
                  )}
                </select>
              </label>
            </div>

            <label className="field">
              <span>Team</span>
              <Combobox
                value={formData.team}
                options={options.teams}
                onChange={(v) => setFormData((prev) => ({ ...prev, team: v }))}
              />
            </label>

            <div className="form-actions">
              <button type="submit" className="btn btn-primary btn-wide">
                {editingId ? "Wijzigingen opslaan" : "Race opslaan"}
              </button>
              {editingId && (
                <button type="button" className="btn" onClick={cancelEdit}>
                  Annuleren
                </button>
              )}
              {editingId && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => deleteRace(raceHistory.find((r) => r.id === editingId))}
                >
                  Verwijderen
                </button>
              )}
            </div>
          </form>
        </section>}
      </main>

      {canWrite && !formOpen && (
        <button type="button" className="fab btn btn-primary" onClick={() => setFormOpen(true)}>
          Race toevoegen
        </button>
      )}
      {canWrite && formOpen && <div className="scrim" onClick={cancelEdit} aria-hidden="true" />}

      {statusMessage && <div className="toast" role="status">{statusMessage}</div>}
      {error && <div className="toast toast-error" role="alert">{error}</div>}
    </div>
  );
};

export default App;
