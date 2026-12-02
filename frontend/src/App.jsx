// App.jsx  (save as frontend/src/App.jsx)
import { Fragment, useEffect, useState, useCallback } from 'react';
import api from './api';
import { Plus, Trash2, Play, Activity, X, CreditCard, Loader2, ScrollText, Workflow, GitBranch } from 'lucide-react';
import toast, { Toaster } from 'react-hot-toast';

/* ---------- shared styles ---------- */
const btn =
  'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50';
const btnGhost = `${btn} border border-white/10 bg-white/[0.04] text-fg hover:bg-white/10`;
const btnPrimary = `${btn} bg-accent text-white hover:brightness-110`;
const input =
  'w-full rounded-lg border border-white/10 bg-ink-950 px-4 py-3 text-sm text-fg placeholder:text-dim transition focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15';

// status -> colour + label. "running" is handled even though it was missing before.
const ST = {
  completed: { c: 'text-ok', rail: '#6fdcb4', label: 'Completed' },
  failed: { c: 'text-bad', rail: '#ff7b8a', label: 'Failed' },
  running: { c: 'text-accent', rail: '#4d8dff', label: 'Running' },
  pending: { c: 'text-warn', rail: '#f2c46d', label: 'Pending' },
};
const meta = (s) => ST[s] || ST.pending;

/* ---------- helpers (read only what the API actually returns) ---------- */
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
const wfTag = (id) => `WF-${String(id).padStart(3, '0')}`;

/* ---------- signal path: webhook -> steps, lit by the latest real event ---------- */
function Path({ steps, ev }) {
  const s = ev?.status;
  const res = s === 'completed' ? resultsOf(ev) : [];
  return (
    <div className="flex items-center overflow-x-auto py-1 font-mono">
      <span className="node" data-s={s} data-trigger>webhook</span>
      {steps.map((st, i) => (
        <Fragment key={i}>
          <span className="wire" data-s={s} />
          <span className="flex flex-col items-center gap-1">
            <span className="node" data-s={s}>{st?.type || 'step'}</span>
            {res[i]?.status_code != null && <span className="text-[10px] text-dim">{res[i].status_code}</span>}
          </span>
        </Fragment>
      ))}
      {steps.length === 0 && <span className="ml-3 text-xs text-dim">no steps</span>}
    </div>
  );
}

function SkeletonLane() {
  return (
    <div className="grid animate-pulse gap-5 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]">
      <div><div className="h-3 w-14 rounded bg-white/10" /><div className="mt-3 h-5 w-2/3 rounded bg-white/10" /><div className="mt-2 h-3 w-1/2 rounded bg-white/5" /></div>
      <div className="h-8 w-3/4 self-center rounded bg-white/5" />
      <div className="h-10 w-56 rounded bg-white/5" />
    </div>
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
  const [openFlow, setOpenFlow] = useState(null);

  // latest real event per workflow (highest id wins, so API ordering doesn't matter)
  const latest = {};
  events.forEach((e) => {
    if (!latest[e.workflow_id] || e.id > latest[e.workflow_id].id) latest[e.workflow_id] = e;
  });
  const active = events.some((e) => e.status === 'pending' || e.status === 'running');
  const activeCount = Object.values(latest).filter((e) => e.status === 'pending' || e.status === 'running').length;

  const fetchWorkflows = useCallback(async () => {
    try {
      const res = await api.get('/api/workflows/');
      setWorkflows(res.data);
    } catch (error) {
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

  // events: fetched on load and after a run; kept polling only while logs are open
  // (every 2s, as before) or while a run is pending/running (every 3s).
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

  // Esc closes the modal / dialog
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
      const res = await api.post('/api/checkout/create-checkout-session', {
        workflow_id: workflow.id,
      });
      window.location.href = res.data.url;
    } catch (error) {
      toast.error('Failed to start payment');
      setPayingId(null);
    }
  };

  return (
    <div className="mx-auto min-h-screen max-w-[1280px] px-5 py-8 sm:px-10 sm:py-12">
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#12151b',
            color: '#eef1f6',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '10px',
            fontSize: '14px',
          },
        }}
      />

      {/* header */}
      <header className="mb-10 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-violet">
            <Activity size={13} /> TraceFlow
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Automation Engine</h1>
          <p className="mt-2 font-mono text-xs text-muted">
            {isLoadingList
              ? 'Loading workflows'
              : `${workflows.length} ${workflows.length === 1 ? 'workflow' : 'workflows'}${
                  activeCount ? ` · ${activeCount} in flight` : ''
                }`}
          </p>
        </div>

        <div className="flex gap-3">
          <button onClick={() => setShowLogs(true)} className={btnGhost}>
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-ok" />
            </span>
            View live logs
          </button>
          <button onClick={() => setIsCreating(!isCreating)} className={btnPrimary}>
            {isCreating ? <X size={16} /> : <Plus size={16} />}
            {isCreating ? 'Close form' : 'New workflow'}
          </button>
        </div>
      </header>

      {/* create form */}
      {isCreating && (
        <form onSubmit={handleCreate} className="surface mb-8 animate-pop rounded-2xl p-7">
          <h2 className="font-display text-xl font-semibold tracking-tight">Create a workflow</h2>
          <p className="mt-1 text-sm text-muted">New workflows start with one HTTP step that calls a sample API.</p>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            <label className="block">
              <span className="mb-2 block font-mono text-[11px] uppercase tracking-wider text-muted">Name</span>
              <input type="text" placeholder="Send welcome email" value={name} onChange={(e) => setName(e.target.value)} className={input} required />
            </label>
            <label className="block">
              <span className="mb-2 block font-mono text-[11px] uppercase tracking-wider text-muted">Description</span>
              <input type="text" placeholder="What does this workflow do?" value={description} onChange={(e) => setDescription(e.target.value)} className={input} />
            </label>
          </div>

          <div className="mt-6 flex gap-3">
            <button type="submit" disabled={isSaving} className={btnPrimary}>
              {isSaving && <Loader2 size={16} className="animate-spin" />}
              Save workflow
            </button>
            <button type="button" onClick={() => setIsCreating(false)} className={btnGhost}>Cancel</button>
          </div>
        </form>
      )}

      {/* empty state */}
      {!isLoadingList && workflows.length === 0 && !isCreating && (
        <div className="mx-auto mt-20 flex max-w-sm flex-col items-center text-center">
          <div className="grid size-14 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-ice">
            <Workflow size={24} />
          </div>
          <h2 className="mt-6 font-display text-xl font-semibold tracking-tight">No workflows yet</h2>
          <p className="mt-2 text-sm text-muted">A workflow runs a set of steps whenever its webhook fires. Create your first one to get going.</p>
          <button onClick={() => setIsCreating(true)} className={`${btnPrimary} mt-7`}>
            <Plus size={16} /> New workflow
          </button>
        </div>
      )}

      {/* workflow lanes */}
      {(isLoadingList || workflows.length > 0) && (
        <div className="surface divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
          {isLoadingList && [0, 1, 2].map((i) => <SkeletonLane key={i} />)}

          {workflows.map((wf) => {
            const steps = stepsOf(wf);
            const ev = latest[wf.id];
            const m = ev ? meta(ev.status) : null;
            const res = ev?.status === 'completed' ? resultsOf(ev) : [];
            const open = openFlow === wf.id;
            return (
              <div key={wf.id} className="lane" style={{ '--rail': m?.rail }}>
                <div className="grid gap-5 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] lg:items-center">
                  {/* identity */}
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] tracking-wider text-dim">{wfTag(wf.id)}</p>
                    <h3 className="mt-1 truncate font-display text-lg font-semibold tracking-tight">{wf.name}</h3>
                    <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{wf.description || 'No description'}</p>
                  </div>

                  {/* signal path + real status */}
                  <div className="min-w-0">
                    <Path steps={steps} ev={ev} />
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-wider">
                      {ev ? (
                        <>
                          <span className={`inline-flex items-center gap-1.5 ${m.c}`}>
                            <span className={`size-1.5 rounded-full bg-current ${ev.status === 'running' ? 'animate-pulse' : ''}`} />
                            {m.label}
                          </span>
                          {when(ev) && <span className="normal-case text-dim">{when(ev)}</span>}
                        </>
                      ) : (
                        <span className="text-dim">{eventsReady ? 'No runs yet' : 'Syncing'}</span>
                      )}
                    </div>
                  </div>

                  {/* controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => handleRun(wf.id)} disabled={runningId === wf.id} className={btnGhost} title="Run now without payment">
                      {runningId === wf.id ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
                      Run
                    </button>
                    <button onClick={() => handlePay(wf)} disabled={payingId === wf.id} className={btnPrimary} title="Pay, then run">
                      {payingId === wf.id ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}
                      Pay &amp; run
                    </button>
                    <button
                      onClick={() => setOpenFlow(open ? null : wf.id)}
                      className={`${btnGhost} ${open ? 'border-accent/50 text-ice' : ''}`}
                      aria-expanded={open}
                      title="Show workflow flow"
                    >
                      <GitBranch size={15} /> Flow
                    </button>
                    <button
                      onClick={() => setDeleteTarget(wf)}
                      className="rounded-lg p-2.5 text-dim transition hover:bg-bad/10 hover:text-bad"
                      title="Delete workflow"
                      aria-label={`Delete ${wf.name}`}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                </div>

                {/* flow detail: real steps + real last-run data only */}
                {open && (
                  <div className="animate-pop border-t border-white/[0.06] bg-black/20 px-6 py-5">
                    {steps.length === 0 ? (
                      <p className="font-mono text-xs text-dim">This workflow has no steps. Its webhook will fire, but nothing will run.</p>
                    ) : (
                      <ol className="grid gap-2">
                        {steps.map((st, i) => (
                          <li key={i} className="grid grid-cols-[28px_70px_minmax(0,1fr)_auto] items-center gap-3 font-mono text-xs">
                            <span className="text-dim">{String(i + 1).padStart(2, '0')}</span>
                            <span className="text-fg">{st?.type || 'step'}</span>
                            <span className="truncate text-muted">{st?.url || st?.prompt || ''}</span>
                            {res[i] && (
                              <span className="text-ice">
                                {res[i].status}
                                {res[i].status_code != null ? ` · ${res[i].status_code}` : ''}
                              </span>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                    {ev?.error_log && (
                      <p className="mt-4 rounded-lg bg-bad/10 p-3 font-mono text-xs leading-relaxed text-bad">Error: {ev.error_log}</p>
                    )}
                    {ev && <p className="mt-4 font-mono text-[11px] text-dim">Last run · event #{ev.id}</p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* delete confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <div className="absolute inset-0 animate-fade bg-black/70 backdrop-blur-sm" onClick={() => setDeleteTarget(null)} />
          <div role="alertdialog" aria-label="Confirm delete" className="panel relative w-full max-w-sm animate-pop rounded-2xl p-7">
            <h2 className="font-display text-lg font-semibold tracking-tight">Delete “{deleteTarget.name}”?</h2>
            <p className="mt-2 text-sm text-muted">This removes the workflow for good. You can’t undo it.</p>
            <div className="mt-7 flex justify-end gap-3">
              <button onClick={() => setDeleteTarget(null)} className={btnGhost}>Keep it</button>
              <button onClick={() => handleDelete(deleteTarget.id)} className={`${btn} bg-bad text-ink-950 hover:brightness-110`}>
                Delete workflow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* live logs */}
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
              <button onClick={() => setShowLogs(false)} className="rounded-lg p-2 text-muted transition hover:bg-white/10 hover:text-fg" aria-label="Close logs">
                <X size={20} />
              </button>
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
                            <span className={`inline-flex items-center gap-1.5 uppercase tracking-wider ${m.c}`}>
                              <span className={`size-1.5 rounded-full bg-current ${ev.status === 'running' ? 'animate-pulse' : ''}`} />
                              {ev.status || 'unknown'}
                            </span>
                          </div>
                        </div>

                        {ev.error_log && (
                          <p className="mt-3 rounded-lg bg-bad/10 p-3 font-mono text-xs leading-relaxed text-bad">Error: {ev.error_log}</p>
                        )}

                        {ev.result_data && (
                          <details className="mt-3">
                            <summary className="cursor-pointer font-mono text-xs text-muted transition hover:text-fg">View result</summary>
                            <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-black/50 p-3.5 font-mono text-xs leading-relaxed text-fg/90">
                              {JSON.stringify(ev.result_data, null, 2)}
                            </pre>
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