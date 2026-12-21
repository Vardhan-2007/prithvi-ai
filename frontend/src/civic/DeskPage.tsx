import { useCallback, useEffect, useState } from "react";
import { useStore } from "../store";
import { useT } from "../components/i18n/i18n";
import { AreaMap } from "../components/AreaMap";
import { civic, CivicApiError, serviceConfigured } from "./api";
import { getToken, setToken } from "./session";
import { ago, DemoTag, LabelChip, StatusChip } from "./bits";
import { MOVES, OPEN_STATUSES, type DeskDetail, type DeskReport, type DeskUser, type Officer, type Status } from "./types";

export function DeskPage() {
  const t = useT();
  const [user, setUser] = useState<DeskUser | null>(null);
  const [checking, setChecking] = useState(() => getToken() !== null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const tok = getToken(); if (!tok) return;
    civic.me(tok).then(setUser).catch(() => setToken(null)).finally(() => setChecking(false));
  }, []);
  const out = (msg = false) => { const tok = getToken(); setToken(null); setUser(null); setExpired(msg); if (tok) void civic.logout(tok).catch(() => undefined); };

  return (
    <main className="civic desk" id="results" tabIndex={-1}>
      <div className="civic-inner wide">
        <h1>{t("dk.title")}</h1>
        {user && user.organisation.is_demo ? <p className="notice demo strong">{t("dk.demoBanner")}</p> : null}
        {!serviceConfigured() ? <p className="notice warn" role="status">{t("cz.notConnected")}</p> : null}
        {checking ? <p className="muted">{t("dk.loading")}</p> : user ? <DeskView user={user} onOut={out} /> : <Login expired={expired} onIn={(u) => { setUser(u); setExpired(false); }} />}
      </div>
    </main>
  );
}

function Login({ expired, onIn }: { expired: boolean; onIn: (u: DeskUser) => void }) {
  const t = useT();
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    try { const r = await civic.login(email, pw); setToken(r.token); setPw(""); onIn(r.user); }
    catch (e) { setErr(e instanceof CivicApiError ? e.message : t("tk.offline")); }
    finally { setBusy(false); }
  };
  return (
    <form className="civic-card narrow" onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <h2>{t("dk.signin")}</h2>
      <p className="notice demo">{t("dk.demoBanner")}</p>
      {expired ? <p className="alert" role="alert">{t("dk.expired")}</p> : null}
      <label className="field">{t("dk.email")}<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required /></label>
      <label className="field">{t("dk.password")}<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required /></label>
      <p className="hint">{t("dk.signin.help")}</p>
      {err ? <p className="alert" role="alert">{err}</p> : null}
      <button className="btn primary big" type="submit" disabled={busy || !email || !pw}>{busy ? t("dk.signingIn") : t("dk.signin")}</button>
    </form>
  );
}

function DeskView({ user, onOut }: { user: DeskUser; onOut: (expired?: boolean) => void }) {
  const t = useT();
  const ds = useStore((s) => s.ds)!; const res = useStore((s) => s.result)!; const goHome = useStore((s) => s.enterApp);
  const [show, setShow] = useState<"open" | "all">("open");
  const [rows, setRows] = useState<DeskReport[] | null>(null);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);

  const load = useCallback(async () => {
    const tok = getToken(); if (!tok) { onOut(true); return; }
    setErr("");
    try { const r = await civic.list(tok); setRows(r.reports); setOfficers(r.officers); }
    catch (e) { if (e instanceof CivicApiError && e.status === 401) onOut(true); else setErr(e instanceof Error ? e.message : String(e)); }
  }, [onOut]);
  useEffect(() => { void load(); const id = window.setInterval(() => void load(), 30000); return () => clearInterval(id); }, [load]);

  const shown = (rows ?? []).filter((r) => show === "all" || OPEN_STATUSES.includes(r.status));
  return (
    <>
      <div className="desk-bar">
        <span>{t("dk.as", { name: user.name, role: t(`role.${user.role}`) })}</span>
        <span className="grow" />
        <button className="btn small" onClick={goHome}>{t("dk.sim")}</button>
        <button className="btn small" onClick={() => onOut()}>{t("dk.signout")}</button>
      </div>
      <p className="hint">{t("dk.explain")}</p>
      <div className="desk-grid">
        <section className="civic-card">
          <div className="civic-row">
            <label className="field grow">{t("dk.filter")}
              <select value={show} onChange={(e) => setShow(e.target.value as "open" | "all")}><option value="open">{t("dk.filter.open")}</option><option value="all">{t("dk.filter.all")}</option></select>
            </label>
            <button className="btn" onClick={() => void load()}>{t("dk.refresh")}</button>
          </div>
          {err ? <p className="alert" role="alert">{t("dk.failed", { why: err })}</p> : null}
          {rows === null && !err ? <p className="muted">{t("dk.loading")}</p> : null}
          {rows && shown.length === 0 ? <p className="muted">{t("dk.none")}</p> : null}
          {shown.length > 0 ? <AreaMap ds={ds} result={res} plain title={t("dk.mapLabel")} marks={shown.filter((r) => OPEN_STATUSES.includes(r.status)).slice(0, 30).map((r) => ({ zoneId: r.zone_id, label: `${shown.indexOf(r) + 1}. ${t(`kind.${r.kind}`)}` }))} /> : null}
          <ol className="report-list">
            {shown.map((r, i) => (
              <li key={r.ref} className={sel === r.ref ? "sel" : ""}>
                <button className="row-btn" onClick={() => setSel(r.ref)} aria-current={sel === r.ref}>
                  <span className="rank">{i + 1}</span>
                  <span className="grow"><b>{t(`kind.${r.kind}`)}</b> · {t(`depth.${r.depth_class}`)} <span className="muted">· {ago(r.created_at, t)}</span><br />
                    <StatusChip status={r.status} /> <LabelChip label={r.data_status} /> {r.is_synthetic ? <DemoTag /> : null}<br />
                    <span className="mono muted">{r.ref}</span></span>
                  <span className="score" title={t("dk.priority")}>{r.priority.score}<small>{t("dk.points")}</small></span>
                </button>
              </li>
            ))}
          </ol>
        </section>
        <section className="civic-card">
          {sel ? <Detail key={sel} refNo={sel} user={user} officers={officers} onChanged={() => void load()} onOut={onOut} /> : <p className="muted">{t("dk.pick")}</p>}
        </section>
      </div>
    </>
  );
}

function Detail({ refNo, user, officers, onChanged, onOut }: { refNo: string; user: DeskUser; officers: Officer[]; onChanged: () => void; onOut: (expired?: boolean) => void }) {
  const t = useT(); const lang = useStore((s) => s.lang);
  const [d, setD] = useState<DeskDetail | null>(null);
  const [err, setErr] = useState(""); const [ok, setOk] = useState(false);
  const [to, setTo] = useState<Status | null>(null);
  const [note, setNote] = useState(""); const [pub, setPub] = useState(false);
  const [assignTo, setAssignTo] = useState<number | "">(""); const [dup, setDup] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const tok = getToken(); if (!tok) { onOut(true); return; }
    try { setD(await civic.detail(tok, refNo)); }
    catch (e) { if (e instanceof CivicApiError && e.status === 401) onOut(true); else setErr(e instanceof Error ? e.message : String(e)); }
  }, [refNo, onOut]);
  useEffect(() => { void load(); }, [load]);

  if (!d) return err ? <p className="alert" role="alert">{t("dk.failed", { why: err })}</p> : <p className="muted">{t("dk.loading")}</p>;
  const moves = MOVES[d.status].filter((m) => m.role === "officer" || user.role === "supervisor");
  const when = (iso: string) => new Date(iso).toLocaleString(lang === "te" ? "te-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short" });

  const apply = async () => {
    const tok = getToken(); if (!tok || !to) return;
    setBusy(true); setErr(""); setOk(false);
    try {
      await civic.move(tok, d.ref, { to, note, public_note: pub, assign_to: to === "assigned" && assignTo !== "" ? Number(assignTo) : null, duplicate_of: to === "duplicate" ? dup : null });
      setTo(null); setNote(""); setPub(false); setDup(""); setAssignTo(""); setOk(true);
      await load(); onChanged();
    } catch (e) {
      if (e instanceof CivicApiError && e.status === 401) onOut(true);
      else setErr(t("dk.moveFailed", { why: e instanceof Error ? e.message : String(e) }));
    } finally { setBusy(false); }
  };

  return (
    <div className="detail">
      <p className="mono big">{d.ref}</p>
      <p><StatusChip status={d.status} /> <LabelChip label={d.data_status} /> {d.is_synthetic ? <DemoTag /> : null}</p>
      <p><b>{t(`kind.${d.kind}`)}</b> · {t(`depth.${d.depth_class}`)}</p>
      <dl className="facts">
        <dt>{t("dk.seen")}</dt><dd>{when(d.observed_at)}</dd>
        <dt>{t("dk.received")}</dt><dd>{when(d.created_at)}</dd>
        <dt>{t("dk.zone")}</dt><dd>{d.zone_id}</dd>
        {d.assigned_to ? <><dt>{t("dk.assignee")}</dt><dd>{d.assigned_to}</dd></> : null}
        {d.duplicate_of ? <><dt>{t("mv.duplicate")}</dt><dd className="mono">{d.duplicate_of}</dd></> : null}
      </dl>
      <h3>{t("dk.text")}</h3>
      <p className="usertext">{d.description || t("dk.noText")}</p>

      <h3>{t("dk.priority")}</h3>
      <table className="points">
        <tbody>
          {d.priority.factors.map((f, i) => <tr key={i}><td>{f.label}<br /><span className="muted small">{t(`dk.basis.${f.basis}`)}</span></td><td className="num">+{f.points}</td></tr>)}
          <tr className="total"><td>{t("dk.total")}</td><td className="num">{d.priority.score}</td></tr>
        </tbody>
      </table>

      <h3>{t("dk.act")}</h3>
      {moves.length === 0 ? <p className="muted">{t("dk.noMoves")}</p> : (
        <>
          <div className="civic-actions">{moves.map((m) => <button key={m.to} className={`btn${to === m.to ? " primary" : ""}`} aria-pressed={to === m.to} onClick={() => { setTo(m.to); setErr(""); setOk(false); }}>{t(`mv.${m.to}`)}</button>)}</div>
          {to ? (
            <div className="move-form">
              <label className="field">{t("dk.note")}{to === "rejected" ? <span className="hint"> {t("dk.note.required")}</span> : null}
                <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <label className="check"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} />{t("dk.public")}</label>
              {to === "assigned" ? (
                <label className="field">{t("dk.assignTo")}
                  <select value={assignTo} onChange={(e) => setAssignTo(e.target.value === "" ? "" : Number(e.target.value))}>
                    <option value={user.id}>{user.name}</option>
                    {user.role === "supervisor" ? officers.filter((o) => o.id !== user.id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>) : null}
                  </select>
                  {user.role !== "supervisor" ? <span className="hint">{t("dk.supOnly")}</span> : null}
                </label>
              ) : null}
              {to === "duplicate" ? <label className="field">{t("dk.dupOf")}<input type="text" value={dup} onChange={(e) => setDup(e.target.value)} autoCapitalize="characters" spellCheck={false} /></label> : null}
              <button className="btn primary" onClick={() => void apply()} disabled={busy || (to === "rejected" && !note.trim())}>{t(`mv.${to}`)}</button>
            </div>
          ) : null}
        </>
      )}
      {err ? <p className="alert" role="alert">{err}</p> : null}
      {ok ? <p className="notice" role="status">{t("dk.done")}</p> : null}

      <h3>{t("dk.history")}</h3>
      <ol className="timeline">
        {d.events.map((e, i) => (
          <li key={i}><b>{t(`st.${e.to}`)}</b> <span className="muted">{when(e.at)} · {e.actor}</span>
            {e.note ? <p className="usertext">{e.note} <span className="chip">{e.public ? t("dk.shared") : t("dk.private")}</span></p> : null}</li>
        ))}
      </ol>
    </div>
  );
}
