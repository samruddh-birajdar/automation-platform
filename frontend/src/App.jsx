// App.jsx  (save as frontend/src/App.jsx)
import { Fragment, useEffect, useState, useCallback } from 'react';
import api from './api';
import { Plus, Trash2, Play, Activity, X, CreditCard, Loader2, ScrollText, Workflow, LayoutGrid, History, Zap, Globe, Sparkles, Flag, ChevronDown, Clock, Check } from 'lucide-react';
import toast, { Toaster } from 'react-hot-toast';

const btn =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50';
const btnGhost = `${btn} border border-white/10 bg-white/[0.04] text-fg hover:bg-white/10`;
const btnPrimary = `${btn} bg-accent text-white hover:brightness-110`;
const input =
  'w-full rounded-lg border border-white/10 bg-ink-950 px-4 py-3 text-sm text-fg placeholder:text-dim transition focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15';

const ST = {
  completed: { c: 'text-ok', p: 'border-ok/30 bg-ok/10 text-ok', rail: '#6fdcb4', label: 'Completed' },
  failed: { c: 'text-bad', p: 'border-bad/30 bg-bad/10 text-bad', rail: '#ff7b8a', label: 'Failed' },
  running: { c: 'text-accent', p: 'border-accent/40 bg-accent/10 text-accent', rail: '#8b83f0', label: 'Running' },
  pending: { c: 'text-warn', p: 'border-warn/30 bg-warn/10 text-warn', rail: '#f2c46d', label: 'Pending' },
};
const meta = (s) => ST[s] || ST.pending;
const NAV = [
  { id: 'overview', label: 'Overview', Icon: LayoutGrid },
  { id: 'workflows', label: 'Workflows', Icon: Workflow },
  { id: 'history', label: 'Execution History', Icon: History },
  { id: 'logs', label: 'Live Logs', Icon: ScrollText },
];
const STEP_ICON = { http: Globe, ai: Sparkles };

/* ---------- helpers: only what the API returns ---------- */
const stepsOf = (wf) => {
  const s = wf.steps ?? wf.definition?.steps;
  return Array.isArray(s) ? s : [];
};
const resultsOf = (ev) =>
  Array.isArray(ev?.result_data?.results) ? ev.result_data.results : Array.isArray(ev?.result_data) ? ev.result_data : [];
const when = (ev) => {
  if (!ev?.created_at) return null;
  const d = new Date(ev.created_at);
  return isNaN(d) ? null : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
};
const ago = (ev) => {
  const t = ev?.created_at ? new Date(ev.created_at).getTime() : NaN;
  if (isNaN(t)) return null;
  const s = Math.max(0, (Date.now() - t) / 1000);
  return s < 60 ? `${Math.floor(s)}s ago` : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
};
const wfTag = (id) => `WF-${String(id).padStart(3, '0')}`;
const Dot = ({ s }) => <span className={`inline-block size-1.5 rounded-full bg-current ${s === 'running' ? 'animate-pulse' : ''}`} />;
const SIcon = { completed: Check, failed: X, running: Loader2, pending: Clock };
const Pill = ({ s }) => {
  const m = meta(s);
  const I = SIcon[s] || Clock;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${m.p}`}>
      <I size={11} className={s === 'running' ? 'animate-spin' : ''} />
      {m.label}
    </span>
  );
};

/* ---------- canvas ---------- */
function Node({ kind, label, title, sub, Icon, s, on, onClick, extra }) {
  return (
    <button onClick={onClick} data-s={s} data-kind={kind} data-on={on} className="ncard text-left">
      <span className="flex items-center gap-2.5">
        <span className="chip" data-kind={kind}><Icon size={15} /></span>
        <span className="font-mono text-[10px] uppercase tracking-widest text-dim">{label}</span>
      </span>
      <span className="mt-3 block font-display text-base font-semibold">{title}</span>
      <span className="mt-1 block truncate font-mono text-[11px] text-muted">{sub}</span>
      {extra}
    </button>
  );
}

function Canvas({ wf, steps, ev, node, setNode }) {
  const s = ev?.status;
  const m = ev ? meta(s) : null;
  const res = s === 'completed' ? resultsOf(ev) : [];
  return (
    <div className="canvas flex min-h-[280px] items-center overflow-x-auto rounded-xl border border-white/[0.06] px-8 py-12">
      <Node kind="trigger" label="Trigger" title="webhook" sub={`POST /webhook/${wf.id}`} Icon={Zap} s={s} on={node === 'trigger'} onClick={() => setNode('trigger')} />
      {steps.map((st, i) => (
        <Fragment key={`${i}-${s}`}>
          <span className="wire" data-s={s}><i /></span>
          <Node
            kind="action"
            label={`Step ${String(i + 1).padStart(2, '0')}`}
            title={st?.type || 'step'}
            sub={st?.url || st?.prompt || '—'}
            Icon={STEP_ICON[st?.type] || Workflow}
            s={s}
            on={node === `s${i}`}
            onClick={() => setNode(`s${i}`)}
            extra={res[i] && <span className="mt-2 block font-mono text-[11px] text-ice">{res[i].status}{res[i].status_code != null ? ` · ${res[i].status_code}` : ''}</span>}
          />
        </Fragment>
      ))}
      <span className="wire" data-s={s}><i /></span>
      <Node
        key={`out-${s}`}
        kind="outcome"
        label="Outcome"
        title={m ? m.label : 'Awaiting first run'}
        sub={ev ? `event #${ev.id}${ago(ev) ? ` · ${ago(ev)}` : ''}` : 'No events yet'}
        Icon={Flag}
        s={s}
        on={node === 'outcome'}
        onClick={() => setNode('outcome')}
      />
    </div>
  );
}

/* ---------- inspector ---------- */
const Field = ({ k, children }) => (
  <div className="border-b border-white/[0.05] py-3">
    <p className="font-mono text-[10px] uppercase tracking-widest text-dim">{k}</p>
    <div className="mt-1 break-all font-mono text-xs text-fg/90">{children}</div>
  </div>
);
const Json = ({ v }) => (
  <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 p-3 text-[11px] leading-relaxed">{JSON.stringify(v, null, 2)}</pre>
);

function Inspector({ wf, steps, ev, node }) {
  if (!wf) return <p className="text-sm text-muted">Select a workflow to inspect it.</p>;
  const res = ev?.status === 'completed' ? resultsOf(ev) : [];
  const i = node.startsWith('s') && node !== 'outcome' ? Number(node.slice(1)) : -1;
  const m = ev ? meta(ev.status) : null;
  let title = 'Outcome';
  let body;
  if (node === 'trigger') {
    title = 'Trigger · webhook';
    body = (
      <>
        <Field k="Type">Trigger · webhook</Field>
        <Field k="Endpoint">POST /webhook/{wf.id}</Field>
        <Field k="Workflow">{wfTag(wf.id)}{wf.is_active != null ? ` · ${wf.is_active ? 'active' : 'inactive'}` : ''}</Field>
        {ev && <Field k="Run status"><Pill s={ev.status} /></Field>}
        {when(ev) && <Field k="Fired">{when(ev)}</Field>}
        <Field k="Input (payload)">{ev?.payload ? <Json v={ev.payload} /> : <span className="text-dim">{ev ? 'No payload recorded.' : 'No runs yet.'}</span>}</Field>
      </>
    );
  } else if (i >= 0 && steps[i]) {
    title = `Step ${i + 1} · ${steps[i].type || 'step'}`;
    body = (
      <>
        <Field k="Type">Action · {steps[i].type || 'step'}</Field>
        <Field k="Configuration"><Json v={steps[i]} /></Field>
        {ev && <Field k="Run status"><Pill s={ev.status} /></Field>}
        {when(ev) && <Field k="Run started">{when(ev)}</Field>}
        <Field k="Output">
          {res[i] ? <Json v={res[i]} /> : <span className="text-dim">{ev ? (ev.status === 'completed' ? 'No output recorded for this step.' : 'Step output is recorded when the run completes.') : 'No runs yet.'}</span>}
        </Field>
        {ev?.error_log && <Field k="Run error"><span className="text-bad">{ev.error_log}</span></Field>}
      </>
    );
  } else {
    body = ev ? (
      <>
        <Field k="Status"><Pill s={ev.status} /></Field>
        <Field k="Event">#{ev.id}{ev.event_type ? ` · ${ev.event_type}` : ''}</Field>
        {when(ev) && <Field k="Started">{when(ev)}</Field>}
        {ev.error_log && <Field k="Error"><span className="text-bad">{ev.error_log}</span></Field>}
        {ev.result_data && <Field k="Result data"><Json v={ev.result_data} /></Field>}
      </>
    ) : (
      <p className="py-3 text-sm text-muted">This workflow hasn’t run yet. Press Run to produce its first event.</p>
    );
  }
  return (
    <>
      <p className="font-mono text-[10px] uppercase tracking-widest text-violet">Inspector</p>
      <h3 className="mt-1 font-display text-lg font-semibold tracking-tight">{title}</h3>
      <p className="mt-0.5 truncate text-xs text-muted">{wf.name}</p>
      <div className="mt-3">{body}</div>
    </>
  );
}

/* ---------- app ---------- */
function App() {
  const [workflows, setWorkflows] = useState([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [showLogs, setShowLogs] = useState(false);
  const [events, setEvents] = useState([]);
  const [eventsReady, setEventsReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [payingId, setPayingId] = useState(null);
  const [runningId, setRunningId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [view, setView] = useState('workflows');
  const [sel, setSel] = useState(null);
  const [runSel, setRunSel] = useState(null);
  const [node, setNode] = useState('outcome');
  const [expanded, setExpanded] = useState(null);
  const [loadError, setLoadError] = useState(false);

  const latest = {};
  events.forEach((e) => {
    if (!latest[e.workflow_id] || e.id > latest[e.workflow_id].id) latest[e.workflow_id] = e;
  });
  const active = events.some((e) => e.status === 'pending' || e.status === 'running');
  const lastList = Object.values(latest);
  const count = (s) => lastList.filter((e) => e.status === s).length;
  const activeCount = count('pending') + count('running');

  const cur = workflows.find((w) => w.id === sel) || workflows[0];
  const curEv = cur ? latest[cur.id] : undefined;
  const history = cur ? events.filter((e) => e.workflow_id === cur.id).sort((a, b) => b.id - a.id).slice(0, 8) : [];
  const shownEv = (runSel && cur && events.find((e) => e.id === runSel && e.workflow_id === cur.id)) || curEv;
  const allSorted = [...events].sort((a, b) => b.id - a.id);

  const open = (wid, evId = null) => {
    setSel(wid);
    setRunSel(evId);
    setNode('outcome');
    setView('workflows');
  };

  const fetchWorkflows = useCallback(async () => {
    try {
      const res = await api.get('/api/workflows/');
      setWorkflows(res.data);
      setLoadError(false);
    } catch (error) {
      setLoadError(true);
      toast.error('Failed to fetch workflows');
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkflows();
    const handlePageShow = (event) => {
      if (event.persisted) setPayingId(null);
    };
    window.addEventListener('pageshow', handlePageShow);
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('payment');
    if (paymentStatus === 'success') {
      toast.success('Payment received! Your workflow will run shortly.');
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (paymentStatus === 'canceled') {
      toast.error('Payment canceled.');
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [fetchWorkflows]);

  // events: on load and after a run; every 2s while logs are open, every 3s only while a run is in flight
  useEffect(() => {
    let cancelled = false;
    let timeoutId;
    const poll = async () => {
      try {
        const res = await api.get('/api/events/');
        if (!cancelled) setEvents(res.data);
      } catch (error) {
        console.error(error);
      } finally {
        if (!cancelled) {
          setEventsReady(true);
          if (showLogs || active) timeoutId = setTimeout(poll, showLogs ? 2000 : 3000);
        }
      }
    };
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [showLogs, active, tick]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setShowLogs(false);
        setDeleteTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      await api.post('/api/workflows/', {
        name,
        description,
        steps: [{ type: 'http', url: 'https://jsonplaceholder.typicode.com/posts' }],
      });
      toast.success('Workflow created!');
      setName('');
      setDescription('');
      setIsCreating(false);
      fetchWorkflows();
    } catch (error) {
      toast.error('Failed to create workflow');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRun = async (id) => {
    if (runningId) return;
    setRunningId(id);
    try {
      await api.post(`/webhook/${id}`, { data: { message: 'Manual trigger' } });
      toast.success('Event queued for processing.');
      setRunSel(null);
      setTick((t) => t + 1);
    } catch (error) {
      toast.error('Failed to trigger workflow');
    } finally {
      setRunningId(null);
    }
  };

  const handleDelete = async (id) => {
    setDeleteTarget(null);
    try {
      await api.delete(`/api/workflows/${id}`);
      toast.success('Workflow deleted');
      fetchWorkflows();
    } catch (error) {
      toast.error('Failed to delete workflow');
    }
  };

  const handlePay = async (workflow) => {
    if (payingId) return;
    setPayingId(workflow.id);
    try {
      const res = await api.post('/api/checkout/create-checkout-session', { workflow_id: workflow.id });
      window.location.href = res.data.url;
    } catch (error) {
      toast.error('Failed to start payment');
      setPayingId(null);
    }
  };

  const wfName = (id) => workflows.find((w) => w.id === id)?.name;
  const grid = view === 'workflows' ? 'lg:grid-cols-[224px_minmax(0,1fr)_330px]' : 'lg:grid-cols-[224px_minmax(0,1fr)]';

  return (
    <div className={`min-h-screen lg:grid ${grid}`}>
      <Toaster
        position="top-right"
        toastOptions={{ style: { background: '#12151b', color: '#eef1f6', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', fontSize: '14px' } }}
      />

      {/* LEFT SIDEBAR */}
      <aside className="flex flex-col border-b border-white/[0.06] bg-ink-900/70 p-4 lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r lg:p-5">
        <div className="flex items-center gap-2.5 px-2">
          <span className="grid size-8 place-items-center rounded-lg border border-accent/40 bg-accent/10 text-accent"><Activity size={16} /></span>
          <span className="font-display text-base font-semibold tracking-tight">TraceFlow</span>
        </div>
        <nav className="mt-4 flex gap-1 overflow-x-auto lg:mt-8 lg:flex-col">
          {NAV.map(({ id, label, Icon }) => {
            const on = id === view;
            return (
              <button
                key={id}
                onClick={() => (id === 'logs' ? setShowLogs(true) : setView(id))}
                aria-current={on ? 'page' : undefined}
                className={`relative flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition ${on ? 'bg-accent/10 text-fg' : 'text-muted hover:bg-white/[0.04] hover:text-fg'}`}
              >
                {on && <span className="absolute inset-y-2 left-0 w-0.5 rounded bg-accent" />}
                <Icon size={16} className={on ? 'text-accent' : ''} />
                {label}
                {id === 'logs' && <span className="ml-auto size-1.5 rounded-full bg-ok" />}
              </button>
            );
          })}
        </nav>
        <p className="mt-auto hidden px-2 font-mono text-[11px] leading-relaxed text-dim lg:block">
          {isLoadingList ? 'Loading…' : `${workflows.length} workflows`}
          <br />
          {activeCount} in flight
        </p>
      </aside>

      {/* CENTRAL WORKSPACE */}
      <main className="min-w-0 px-5 py-8 sm:px-8 lg:py-10">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-violet">{NAV.find((n) => n.id === view)?.label}</p>
            <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-tight sm:text-3xl">Automation Engine</h1>
          </div>
          <button onClick={() => setIsCreating(!isCreating)} className={btnPrimary}>
            {isCreating ? <X size={16} /> : <Plus size={16} />}
            {isCreating ? 'Close form' : 'New workflow'}
          </button>
        </header>

        {isCreating && (
          <form onSubmit={handleCreate} className="surface mb-7 animate-pop rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold tracking-tight">Create a workflow</h2>
            <p className="mt-1 text-sm text-muted">New workflows start with one HTTP step that calls a sample API.</p>
            <div className="mt-5 grid gap-5 md:grid-cols-2">
              <label className="block">
                <span className="mb-2 block font-mono text-[11px] uppercase tracking-wider text-muted">Name</span>
                <input type="text" placeholder="Send welcome email" value={name} onChange={(e) => setName(e.target.value)} className={input} required />
              </label>
              <label className="block">
                <span className="mb-2 block font-mono text-[11px] uppercase tracking-wider text-muted">Description</span>
                <input type="text" placeholder="What does this workflow do?" value={description} onChange={(e) => setDescription(e.target.value)} className={input} />
              </label>
            </div>
            <div className="mt-5 flex gap-3">
              <button type="submit" disabled={isSaving} className={btnPrimary}>
                {isSaving && <Loader2 size={16} className="animate-spin" />}
                Save workflow
              </button>
              <button type="button" onClick={() => setIsCreating(false)} className={btnGhost}>Cancel</button>
            </div>
          </form>
        )}

        {isLoadingList && (
          <div className="surface animate-pulse rounded-2xl p-8">
            <div className="h-6 w-1/3 rounded bg-white/10" />
            <div className="mt-8 h-32 w-full rounded-xl bg-white/5" />
          </div>
        )}

        {!isLoadingList && loadError && workflows.length === 0 && (
          <div className="surface mx-auto mt-10 max-w-md rounded-2xl p-7 text-center">
            <p className="font-display text-lg font-semibold tracking-tight">Can’t reach the engine</p>
            <p className="mt-2 text-sm text-muted">The workflow list didn’t load. Check that the backend is running, then retry.</p>
            <button onClick={() => { setIsLoadingList(true); fetchWorkflows(); }} className={`${btnGhost} mt-5`}>Retry</button>
          </div>
        )}

        {!isLoadingList && !loadError && workflows.length === 0 && !isCreating && (
          <div className="mx-auto mt-16 flex max-w-sm flex-col items-center text-center">
            <div className="grid size-14 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-accent"><Workflow size={24} /></div>
            <h2 className="mt-6 font-display text-xl font-semibold tracking-tight">No workflows yet</h2>
            <p className="mt-2 text-sm text-muted">A workflow runs a set of steps whenever its webhook fires. Create your first one to get going.</p>
            <button onClick={() => setIsCreating(true)} className={`${btnPrimary} mt-7`}><Plus size={16} /> New workflow</button>
          </div>
        )}

        {/* OVERVIEW — counts derived from real latest events */}
        {view === 'overview' && workflows.length > 0 && (
          <>
            <div className="surface grid grid-cols-2 divide-white/[0.06] rounded-2xl sm:grid-cols-4 sm:divide-x">
              {[['Workflows', workflows.length, ''], ['In flight', activeCount, 'text-accent'], ['Last run completed', count('completed'), 'text-ok'], ['Last run failed', count('failed'), 'text-bad']].map(([k, v, c]) => (
                <div key={k} className="px-6 py-5">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-dim">{k}</p>
                  <p className={`mt-2 font-display text-3xl font-semibold ${c}`}>{v}</p>
                </div>
              ))}
            </div>
            <ul className="surface mt-5 divide-y divide-white/[0.06] rounded-2xl">
              {workflows.map((w) => {
                const e = latest[w.id];
                const m = e ? meta(e.status) : null;
                return (
                  <li key={w.id}>
                    <button onClick={() => open(w.id)} className="flex w-full items-center gap-4 px-6 py-4 text-left transition hover:bg-white/[0.03]">
                      <span className="font-mono text-[11px] text-dim">{wfTag(w.id)}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{w.name}</span>
                      <span className={`font-mono text-xs uppercase tracking-wider ${m ? m.c : 'text-dim'}`}>{m ? m.label : eventsReady ? 'No runs' : '…'}</span>
                      <span className="w-16 text-right font-mono text-xs text-dim">{e ? ago(e) : ''}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {/* EXECUTION HISTORY — every event, newest first */}
        {view === 'history' && workflows.length > 0 && (
          <ul className="surface divide-y divide-white/[0.06] rounded-2xl">
            {allSorted.length === 0 && <li className="px-6 py-8 text-sm text-muted">{eventsReady ? 'No executions yet.' : 'Syncing events…'}</li>}
            {allSorted.map((h) => {
              const m = meta(h.status);
              return (
                <li key={h.id}>
                  <button onClick={() => open(h.workflow_id, h.id)} className="grid w-full grid-cols-[48px_118px_minmax(0,1fr)_auto] items-center gap-x-4 px-6 py-3 text-left font-mono text-xs transition hover:bg-white/[0.03]">
                    <span className="text-dim">#{h.id}</span>
                    <Pill s={h.status} />
                    <span className="truncate text-muted">{wfTag(h.workflow_id)} {wfName(h.workflow_id) || ''}{h.error_log ? <span className="text-bad"> · {h.error_log}</span> : null}</span>
                    <span className="text-dim">{when(h) || ''}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* WORKFLOWS — selector, canvas, ledger */}
        {view === 'workflows' && cur && (
          <>
            <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
              {workflows.map((w) => {
                const e = latest[w.id];
                const mm = e ? meta(e.status) : null;
                const on = w.id === cur.id;
                return (
                  <button
                    key={w.id}
                    onClick={() => open(w.id)}
                    className={`flex shrink-0 items-center gap-2.5 rounded-lg border px-3.5 py-2 text-left transition ${on ? 'border-accent/50 bg-accent/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'}`}
                  >
                    <span className={`size-2 rounded-full ${mm ? `bg-current ${mm.c}` : 'bg-white/20'} ${e?.status === 'running' ? 'animate-pulse' : ''}`} />
                    <span>
                      <span className="block font-mono text-[10px] text-dim">{wfTag(w.id)}</span>
                      <span className="block text-sm font-medium">{w.name}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <section className="surface lane overflow-hidden rounded-2xl" style={{ '--rail': shownEv ? meta(shownEv.status).rail : undefined }}>
              <div className="flex flex-wrap items-start justify-between gap-4 px-7 pt-6">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] tracking-wider text-dim">{wfTag(cur.id)}{runSel ? ` · viewing run #${runSel}` : ''}</p>
                  <h2 className="mt-1 font-display text-xl font-semibold tracking-tight">{cur.name}</h2>
                  <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">{cur.description || 'No description'}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => handleRun(cur.id)} disabled={runningId === cur.id} className={btnGhost} title="Run now without payment">
                    {runningId === cur.id ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Run
                  </button>
                  <button onClick={() => handlePay(cur)} disabled={payingId === cur.id} className={btnPrimary} title="Pay, then run">
                    {payingId === cur.id ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />} Pay &amp; run
                  </button>
                  <button onClick={() => setDeleteTarget(cur)} className="rounded-lg p-2.5 text-dim transition hover:bg-bad/10 hover:text-bad" title="Delete workflow" aria-label={`Delete ${cur.name}`}>
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>

              <div className="px-7 py-6">
                <Canvas wf={cur} steps={stepsOf(cur)} ev={shownEv} node={node} setNode={setNode} />
                {stepsOf(cur).length === 0 && <p className="mt-3 font-mono text-xs text-dim">No workflow steps. The webhook will fire, but nothing will run.</p>}
                {shownEv?.error_log && <p className="mt-4 rounded-lg bg-bad/10 p-3 font-mono text-xs leading-relaxed text-bad">Error: {shownEv.error_log}</p>}
              </div>

              <div className="border-t border-white/[0.06] bg-black/20 px-3 py-4 sm:px-5">
                <p className="px-2 font-mono text-[11px] uppercase tracking-widest text-dim">Run ledger</p>
                {history.length === 0 ? (
                  <p className="mt-3 px-2 text-sm text-muted">{eventsReady ? 'No runs yet. Press Run to produce the first event.' : 'Syncing events…'}</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {history.map((h) => {
                      const isShown = shownEv?.id === h.id;
                      const isOpen = expanded === h.id;
                      const hres = resultsOf(h);
                      const summary = h.error_log || hres.map((r) => `${r.step || 'step'} ${r.status_code ?? r.status ?? ''}`).join(' · ');
                      return (
                        <li key={h.id} className={`rounded-lg transition ${isShown ? 'bg-white/[0.06] shadow-[inset_2px_0_0_var(--color-accent)]' : 'hover:bg-white/[0.03]'}`}>
                          <button
                            onClick={() => { setRunSel(h.id === curEv?.id ? null : h.id); setNode('outcome'); setExpanded(isOpen ? null : h.id); }}
                            aria-expanded={isOpen}
                            className="grid w-full grid-cols-[40px_118px_minmax(0,1fr)_auto_16px] items-center gap-x-3 px-3 py-2.5 text-left font-mono text-xs"
                          >
                            <span className="text-dim">#{h.id}</span>
                            <Pill s={h.status} />
                            <span className={`truncate ${h.error_log ? 'text-bad' : 'text-muted'}`}>{summary || h.event_type}</span>
                            <span className="text-dim">{ago(h) || ''}</span>
                            <ChevronDown size={14} className={`text-dim transition ${isOpen ? 'rotate-180' : ''}`} />
                          </button>
                          {isOpen && (
                            <div className="grid animate-pop gap-x-6 border-t border-white/[0.06] px-4 pb-3 pt-1 sm:grid-cols-2">
                              <Field k="Event">#{h.id}{h.event_type ? ` · ${h.event_type}` : ''}</Field>
                              <Field k="Started">{when(h) || <span className="text-dim">No timestamp in API</span>}</Field>
                              {h.payload && <Field k="Input (payload)"><Json v={h.payload} /></Field>}
                              {hres.length > 0 && (
                                <Field k="Step outputs">
                                  {hres.map((r, k) => (
                                    <div key={k}>{String(k + 1).padStart(2, '0')} · {r.step || 'step'} · {r.status}{r.status_code != null ? ` · ${r.status_code}` : ''}</div>
                                  ))}
                                </Field>
                              )}
                              {h.error_log && <Field k="Error"><span className="text-bad">{h.error_log}</span></Field>}
                              {h.result_data && <Field k="Result data"><Json v={h.result_data} /></Field>}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </>
        )}
      </main>

      {/* RIGHT INSPECTOR */}
      {view === 'workflows' && (
        <aside className="border-t border-white/[0.06] bg-ink-900/70 p-5 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-l lg:border-t-0 lg:p-6">
          <Inspector wf={cur} steps={cur ? stepsOf(cur) : []} ev={shownEv} node={node} />
        </aside>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <div className="absolute inset-0 animate-fade bg-black/70 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div role="alertdialog" aria-label="Confirm delete" className="panel relative w-full max-w-sm animate-pop rounded-2xl p-7">
            <h2 className="font-display text-lg font-semibold tracking-tight">Delete “{deleteTarget.name}”?</h2>
            <p className="mt-2 text-sm text-muted">This removes the workflow for good. You can’t undo it.</p>
            <div className="mt-7 flex justify-end gap-3">
              <button onClick={() => setDeleteTarget(null)} className={btnGhost}>Keep it</button>
              <button onClick={() => handleDelete(deleteTarget.id)} className={`${btn} bg-bad text-ink-950 hover:brightness-110`}>Delete workflow</button>
            </div>
          </div>
        </div>
      )}

      {showLogs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 animate-fade bg-black/70 backdrop-blur-sm" onClick={() => setShowLogs(false)} />
          <div role="dialog" aria-label="Live logs" className="panel relative flex max-h-[82vh] w-full max-w-4xl animate-pop flex-col overflow-hidden rounded-2xl">
            <div className="h-px w-full bg-linear-to-r from-transparent via-accent/70 to-transparent" />
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h2 className="flex items-center gap-3 font-display text-lg font-semibold tracking-tight">
                  <span className="relative flex size-2.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-ok" />
                  </span>
                  Live system logs
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-muted">Polling every 2 seconds</p>
              </div>
              <button onClick={() => setShowLogs(false)} className="rounded-lg p-2 text-muted transition hover:bg-white/10 hover:text-fg" aria-label="Close logs"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {!eventsReady ? (
                <div className="flex justify-center py-16"><Loader2 size={28} className="animate-spin text-dim" /></div>
              ) : events.length === 0 ? (
                <div className="flex flex-col items-center py-16 text-center">
                  <ScrollText size={26} className="text-dim" />
                  <p className="mt-3 text-sm font-semibold">No events yet</p>
                  <p className="mt-1 text-sm text-muted">Run a workflow and its events will show up here.</p>
                </div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {events.map((ev) => {
                    const m = meta(ev.status);
                    return (
                      <li key={ev.id} className="rounded-xl border border-white/[0.08] bg-ink-950 p-4" style={{ borderLeft: `2px solid ${m.rail}` }}>
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="text-dim">#{ev.id}</span>
                            <span className="truncate text-fg">{ev.event_type}</span>
                            <span className="text-dim">{wfTag(ev.workflow_id)}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            {when(ev) && <span className="text-dim">{when(ev)}</span>}
                            <span className={`inline-flex items-center gap-1.5 uppercase tracking-wider ${m.c}`}><Dot s={ev.status} />{ev.status || 'unknown'}</span>
                          </div>
                        </div>
                        {ev.error_log && <p className="mt-3 rounded-lg bg-bad/10 p-3 font-mono text-xs leading-relaxed text-bad">Error: {ev.error_log}</p>}
                        {ev.result_data && (
                          <details className="mt-3">
                            <summary className="cursor-pointer font-mono text-xs text-muted transition hover:text-fg">View result</summary>
                            <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-black/50 p-3.5 font-mono text-xs leading-relaxed text-fg/90">{JSON.stringify(ev.result_data, null, 2)}</pre>
                          </details>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;