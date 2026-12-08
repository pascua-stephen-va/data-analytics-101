import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  M3_BACKDROP_MOTION,
  M3_MODAL_MOTION,
  M3_SPRING_FAST_SPATIAL,
  M3_TAP_PRESS,
} from '../utils/m3Motion';
import {
  MODULE_DEFINITIONS,
  readCurriculumProgress,
  type CurriculumModuleId,
} from '../utils/curriculumProgress';
import {
  ACCOUNT_PROGRESS_KEYS,
  getAccountScopedItem,
} from '../utils/accountProgress';

export interface ModuleResetOptions {
  openExercises?: boolean;
}

declare global {
  interface Window {
    requestModuleReset?: (
      moduleId: CurriculumModuleId,
      options?: ModuleResetOptions,
    ) => void;
    resetLab?: (fullReset?: boolean, options?: ModuleResetOptions) => void;
    resetExcelLab?: (fullReset?: boolean, options?: ModuleResetOptions) => void;
    resetOrderingLab?: (
      fullReset?: boolean,
      options?: ModuleResetOptions,
    ) => void;
    resetMoviesLab?: (fullReset?: boolean, options?: ModuleResetOptions) => void;
  }
}

interface ResetRequestState {
  moduleId: CurriculumModuleId;
  options?: ModuleResetOptions;
}

function getModuleResetSummary(moduleId: CurriculumModuleId): {
  passed: number;
  wrong: number;
  total: number;
  typedCount: number;
  hasNotes: boolean;
} {
  const summary = readCurriculumProgress();
  const mod = summary.modules.find((m) => m.id === moduleId);
  let typedCount = 0;
  let hasNotes = false;

  try {
    if (moduleId === 'excel') {
      const raw = getAccountScopedItem(ACCOUNT_PROGRESS_KEYS.excel);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          cellFormulas?: Record<string, unknown>;
          cellHyperlinks?: Record<string, unknown>;
        };
        typedCount =
          Object.keys(parsed.cellFormulas || {}).length +
          Object.keys(parsed.cellHyperlinks || {}).length;
      }
    } else if (moduleId === 'sql_world') {
      const raw = getAccountScopedItem(ACCOUNT_PROGRESS_KEYS.sqlWorldQueries);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        typedCount = Object.keys(parsed || {}).length;
      }
    } else if (moduleId === 'sql_ordering') {
      const raw = getAccountScopedItem(ACCOUNT_PROGRESS_KEYS.sqlOrdering);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          submittedQueries?: Record<string, unknown>;
        };
        typedCount = Object.keys(parsed.submittedQueries || {}).length;
      }
    } else if (moduleId === 'sql_movies') {
      const raw = getAccountScopedItem(ACCOUNT_PROGRESS_KEYS.sqlMovies);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          submittedQueries?: Record<string, unknown>;
        };
        typedCount = Object.keys(parsed.submittedQueries || {}).length;
      }
      const notes = getAccountScopedItem(ACCOUNT_PROGRESS_KEYS.sqlMoviesNotes);
      hasNotes = Boolean(notes && notes.trim().length > 0);
    }
  } catch {
    // Ignore parse errors
  }

  return {
    passed: mod?.passed ?? 0,
    wrong: mod?.wrong ?? 0,
    total: mod?.total ?? 0,
    typedCount,
    hasNotes,
  };
}

export function performFullModuleReset(
  moduleId: CurriculumModuleId,
  options?: ModuleResetOptions,
): void {
  if (moduleId === 'excel') {
    window.resetExcelLab?.(true, options);
  } else if (moduleId === 'sql_world') {
    window.resetLab?.(true, options);
  } else if (moduleId === 'sql_ordering') {
    window.resetOrderingLab?.(true, options);
  } else if (moduleId === 'sql_movies') {
    window.resetMoviesLab?.(true, options);
  }
  window.dispatchEvent(new CustomEvent('curriculumprogresschange'));
}

export function ModuleResetModal() {
  const [pending, setPending] = useState<ResetRequestState | null>(null);

  useEffect(() => {
    window.requestModuleReset = (
      moduleId: CurriculumModuleId,
      options?: ModuleResetOptions,
    ) => {
      setPending({ moduleId, options });
    };

    const handleEvent = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          moduleId?: CurriculumModuleId;
          options?: ModuleResetOptions;
        }>
      ).detail;
      if (detail?.moduleId) {
        setPending({ moduleId: detail.moduleId, options: detail.options });
      }
    };

    window.addEventListener('da101requestmodulereset', handleEvent);
    return () => {
      window.removeEventListener('da101requestmodulereset', handleEvent);
      if (window.requestModuleReset) {
        delete window.requestModuleReset;
      }
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPending(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [pending]);

  const moduleDef = pending
    ? MODULE_DEFINITIONS.find((m) => m.id === pending.moduleId)
    : null;
  const stats = pending ? getModuleResetSummary(pending.moduleId) : null;

  const handleConfirm = () => {
    if (!pending) return;
    const { moduleId, options } = pending;
    setPending(null);
    performFullModuleReset(moduleId, options);
  };

  return (
    <AnimatePresence>
      {pending && moduleDef && stats && (
        <motion.div
          {...M3_BACKDROP_MOTION}
          role="dialog"
          aria-modal="true"
          aria-labelledby="moduleResetModalTitle"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPending(null);
          }}
          className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
        >
          <motion.div
            {...M3_MODAL_MOTION}
            className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#151c2a] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
          >
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-rose-100 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <i className="ph ph-arrows-counter-clockwise text-xl font-bold" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    Reset Entire Module
                  </div>
                  <h2
                    id="moduleResetModalTitle"
                    className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white"
                  >
                    {moduleDef.title}
                  </h2>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                This will reset <strong>everything</strong> in {moduleDef.moduleNumber}, including all completed or incorrect statuses and any answers you already typed out:
              </p>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                  <span>Exercise progress</span>
                  <span className="font-mono font-bold tabular-nums">
                    {stats.passed} / {stats.total} passed
                    {stats.wrong > 0 ? ` · ${stats.wrong} retry` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                  <span>
                    {pending.moduleId === 'excel'
                      ? 'Typed formulas, links & sheet edits'
                      : 'Typed SQL queries'}
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {stats.typedCount > 0 ? `${stats.typedCount} saved` : 'Cleared'}
                  </span>
                </div>
                {pending.moduleId === 'sql_movies' && (
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span>Lab reflection notes</span>
                    <span className="font-mono font-bold">
                      {stats.hasNotes ? 'Reset to default' : 'Clean'}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  transition={M3_SPRING_FAST_SPATIAL}
                  onClick={() => setPending(null)}
                  className="no-ripple px-4 py-2.5 rounded-2xl text-xs font-bold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Cancel
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={M3_TAP_PRESS}
                  transition={M3_SPRING_FAST_SPATIAL}
                  onClick={handleConfirm}
                  className="no-ripple inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl text-xs font-extrabold bg-rose-600 hover:bg-rose-500 text-white shadow-sm transition-colors cursor-pointer"
                >
                  <i className="ph ph-trash text-sm" aria-hidden="true" />
                  <span>Reset Everything</span>
                </motion.button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
