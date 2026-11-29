import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  M3_EASE_EXPRESSIVE,
  M3_SPRING_DEFAULT_SPATIAL,
  M3_SPRING_EXPRESSIVE_BOUNCE,
  M3_SPRING_FAST_SPATIAL,
  M3_TAP_PRESS,
} from '../utils/m3Motion';

export type ExcelRibbonTabId = 'home' | 'insert' | 'data' | 'formulas' | 'view';

interface ExcelCellStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: 'left' | 'center' | 'right';
  numFmt?: 'currency' | 'percent' | 'comma' | null;
}

declare global {
  interface Window {
    switchExcelRibbonTab?: (tabName: ExcelRibbonTabId) => void;
    toggleExcelCellStyle?: (
      prop: 'bold' | 'italic' | 'underline' | 'align' | 'numFmt',
      value?: string,
    ) => void;
    openConditionalFormattingMenu?: (event: MouseEvent) => void;
    applyExcelTableFormat?: () => void;
    openExcelHyperlinkModal?: (defaultLabel?: string, defaultTarget?: string) => void;
    insertExcelChart?: () => void;
    insertExcelSlicer?: () => void;
    openExcelPivotModal?: () => void;
    applyExcelSort?: (colIdx: number, dir: 'asc' | 'desc') => void;
    clearAllExcelFilters?: () => void;
    applyExcelDataValidation?: () => void;
    triggerExcelFlashFill?: () => void;
    applyExcelAutoSum?: () => void;
    openExcelCheatSheetModal?: () => void;
    showExcelToast?: (message: string, type?: string) => void;
  }
}

const RIBBON_TABS: Array<{ id: ExcelRibbonTabId; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'insert', label: 'Insert' },
  { id: 'data', label: 'Data' },
  { id: 'formulas', label: 'Formulas' },
  { id: 'view', label: 'View' },
];

const TAB_INDEX_MAP: Record<ExcelRibbonTabId, number> = {
  home: 0,
  insert: 1,
  data: 2,
  formulas: 3,
  view: 4,
};

function getColLetter(colIdx: number): string {
  let letter = '';
  let n = colIdx;
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}

function readSelectedCellStyle(): ExcelCellStyle {
  const state = window.excelState;
  if (!state?.selectedCell || !state.cellStyles) return {};
  const { r, c } = state.selectedCell;
  const ref = `${getColLetter(c)}${r + 1}`;
  return (state.cellStyles[ref] as ExcelCellStyle | undefined) ?? {};
}

const TOOLBAR_VARIANTS = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir === 0 ? 0 : dir > 0 ? 18 : -18,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: M3_SPRING_FAST_SPATIAL,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir === 0 ? 0 : dir > 0 ? -14 : 14,
    transition: {
      duration: 0.12,
      ease: M3_EASE_EXPRESSIVE,
    },
  }),
};

export function ExcelRibbon() {
  const [activeTab, setActiveTab] = useState<ExcelRibbonTabId>(() => {
    const initial = window.excelState?.activeRibbonTab;
    return initial && initial in TAB_INDEX_MAP
      ? (initial as ExcelRibbonTabId)
      : 'home';
  });
  const [direction, setDirection] = useState(0);
  const [activeStyle, setActiveStyle] = useState<ExcelCellStyle>(() =>
    readSelectedCellStyle(),
  );
  const [chartWidgetOpen, setChartWidgetOpen] = useState(true);
  const prevTabRef = useRef<ExcelRibbonTabId>(activeTab);

  const selectTab = useCallback((nextTab: ExcelRibbonTabId, notifyEngine = true) => {
    if (!(nextTab in TAB_INDEX_MAP)) return;
    const prevIdx = TAB_INDEX_MAP[prevTabRef.current];
    const nextIdx = TAB_INDEX_MAP[nextTab];
    if (prevIdx !== nextIdx) {
      setDirection(nextIdx > prevIdx ? 1 : -1);
      prevTabRef.current = nextTab;
    }
    setActiveTab(nextTab);
    if (notifyEngine && window.excelState) {
      window.excelState.activeRibbonTab = nextTab;
    }
  }, []);

  useEffect(() => {
    const onRibbonTabEvent = (e: Event) => {
      const custom = e as CustomEvent<{ tab?: ExcelRibbonTabId }>;
      const tab = custom.detail?.tab;
      if (tab && tab in TAB_INDEX_MAP) {
        selectTab(tab, false);
      }
    };

    const onExcelDataChange = () => {
      setActiveStyle(readSelectedCellStyle());
    };

    const onChartPanelChange = (e: Event) => {
      const custom = e as CustomEvent<{ mode?: 'collapsed' | 'split' | 'expanded' }>;
      if (custom.detail?.mode) {
        setChartWidgetOpen(custom.detail.mode !== 'collapsed');
      }
    };

    window.addEventListener('excelribbontabchange', onRibbonTabEvent);
    window.addEventListener('exceldatachange', onExcelDataChange);
    window.addEventListener('excelselectionchange', onExcelDataChange);
    window.addEventListener('excelchartpanelchange', onChartPanelChange);
    return () => {
      window.removeEventListener('excelribbontabchange', onRibbonTabEvent);
      window.removeEventListener('exceldatachange', onExcelDataChange);
      window.removeEventListener('excelselectionchange', onExcelDataChange);
      window.removeEventListener('excelchartpanelchange', onChartPanelChange);
    };
  }, [selectTab]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_INDEX_MAP[activeTab];
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = RIBBON_TABS[(idx + 1) % RIBBON_TABS.length].id;
      selectTab(next, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev =
        RIBBON_TABS[(idx - 1 + RIBBON_TABS.length) % RIBBON_TABS.length].id;
      selectTab(prev, true);
    }
  };

  const applyStyle = (
    prop: 'bold' | 'italic' | 'underline' | 'align' | 'numFmt',
    value?: string,
  ) => {
    window.toggleExcelCellStyle?.(prop, value);
    setActiveStyle(readSelectedCellStyle());
  };

  const toggleChartPanel = () => {
    window.dispatchEvent(new CustomEvent('excelchartwidgettoggle'));
  };

  const iconBtnClass = (isActive?: boolean) =>
    `w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
      isActive
        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300 font-bold'
        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
    }`;

  const groupClass =
    'flex items-center gap-0.5 bg-white dark:bg-[#162032] p-0.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 shadow-2xs';

  return (
    <div
      id="excelRibbonRoot"
      className="bg-slate-100/95 dark:bg-[#0f141f] border-b border-slate-300/90 dark:border-slate-800 shrink-0 select-none"
    >
      {/* Material 3 Expressive Ribbon Tab Bar */}
      <LayoutGroup id="excel-ribbon-tabs">
        <div
          role="tablist"
          aria-label="Excel ribbon tabs"
          onKeyDown={handleTabKeyDown}
          className="flex items-center px-2.5 pt-1.5 pb-1 gap-1 border-b border-slate-200/90 dark:border-slate-800/90 text-xs overflow-x-auto"
        >
          {RIBBON_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                id={`excelRibbonTab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`excelRibbonPanel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => selectTab(tab.id, true)}
                whileTap={M3_TAP_PRESS}
                transition={M3_SPRING_FAST_SPATIAL}
                className={`excel-ribbon-tab relative px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isActive
                    ? 'font-bold text-emerald-800 dark:text-emerald-300'
                    : 'font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="excelRibbonActiveSurface"
                    transition={M3_SPRING_DEFAULT_SPATIAL}
                    className="absolute inset-0 rounded-xl bg-white dark:bg-[#182235] border border-slate-200/80 dark:border-slate-700/80 shadow-2xs pointer-events-none"
                    aria-hidden="true"
                  />
                )}
                {isActive && (
                  <motion.span
                    layoutId="excelRibbonActiveRail"
                    transition={M3_SPRING_EXPRESSIVE_BOUNCE}
                    className="absolute bottom-0.5 left-3 right-3 h-[2.5px] rounded-full bg-emerald-600 dark:bg-emerald-400 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </motion.button>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Directional Animated Ribbon Toolbar Viewport */}
      <div className="relative min-h-[44px] px-2.5 py-1.5 overflow-hidden flex items-center">
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          {activeTab === 'home' && (
            <motion.div
              key="home"
              id="excelRibbonPanel-home"
              role="tabpanel"
              aria-labelledby="excelRibbonTab-home"
              custom={direction}
              variants={TOOLBAR_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-200 w-full"
            >
              {/* Font & Styling Group */}
              <div className={groupClass}>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('bold')}
                  aria-pressed={Boolean(activeStyle.bold)}
                  className={`${iconBtnClass(activeStyle.bold)} font-bold`}
                  title="Bold"
                >
                  B
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('italic')}
                  aria-pressed={Boolean(activeStyle.italic)}
                  className={`${iconBtnClass(activeStyle.italic)} italic font-serif`}
                  title="Italic"
                >
                  I
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('underline')}
                  aria-pressed={Boolean(activeStyle.underline)}
                  className={`${iconBtnClass(activeStyle.underline)} underline`}
                  title="Underline"
                >
                  U
                </motion.button>
              </div>

              {/* Alignment Group */}
              <div className={groupClass}>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('align', 'left')}
                  aria-pressed={activeStyle.align === 'left'}
                  className={iconBtnClass(activeStyle.align === 'left')}
                  title="Align Left"
                >
                  <i className="ph ph-text-align-left" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('align', 'center')}
                  aria-pressed={activeStyle.align === 'center'}
                  className={iconBtnClass(activeStyle.align === 'center')}
                  title="Align Center"
                >
                  <i className="ph ph-text-align-center" />
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('align', 'right')}
                  aria-pressed={activeStyle.align === 'right'}
                  className={iconBtnClass(activeStyle.align === 'right')}
                  title="Align Right"
                >
                  <i className="ph ph-text-align-right" />
                </motion.button>
              </div>

              {/* Number Formatting Group */}
              <div className={groupClass}>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('numFmt', 'currency')}
                  aria-pressed={activeStyle.numFmt === 'currency'}
                  className={`${iconBtnClass(activeStyle.numFmt === 'currency')} font-mono font-bold`}
                  title="Currency Format ($)"
                >
                  $
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('numFmt', 'percent')}
                  aria-pressed={activeStyle.numFmt === 'percent'}
                  className={`${iconBtnClass(activeStyle.numFmt === 'percent')} font-mono font-bold`}
                  title="Percent Format (%)"
                >
                  %
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => applyStyle('numFmt', 'comma')}
                  aria-pressed={activeStyle.numFmt === 'comma'}
                  className={`${iconBtnClass(activeStyle.numFmt === 'comma')} font-mono font-bold`}
                  title="Comma Separator (,)"
                >
                  ,
                </motion.button>
              </div>

              {/* Conditional Formatting Group */}
              <motion.button
                id="btnExcelCfTrigger"
                type="button"
                whileTap={M3_TAP_PRESS}
                onClick={(e) =>
                  window.openConditionalFormattingMenu?.(e.nativeEvent)
                }
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#162032] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 shadow-2xs font-semibold flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <i className="ph ph-paint-brush-broad text-emerald-600 dark:text-emerald-400 font-bold" />
                <span>Conditional Formatting</span>
                <i className="ph ph-caret-down text-[10px] opacity-70" />
              </motion.button>
            </motion.div>
          )}

          {activeTab === 'insert' && (
            <motion.div
              key="insert"
              id="excelRibbonPanel-insert"
              role="tabpanel"
              aria-labelledby="excelRibbonTab-insert"
              custom={direction}
              variants={TOOLBAR_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-200 w-full"
            >
              {/* Tables & Links Group */}
              <div className={groupClass}>
                <motion.button
                  id="ribbonBtnFormatTable"
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => window.applyExcelTableFormat?.()}
                  className="px-2.5 py-1 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/60 text-xs font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Format Table"
                >
                  <i className="ph ph-table text-sm" />
                  <span>Format Table</span>
                </motion.button>
                <motion.button
                  id="ribbonBtnInsertLink"
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => window.openExcelHyperlinkModal?.()}
                  className="px-2.5 py-1 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Insert Link"
                >
                  <i className="ph ph-link text-sm" />
                  <span>Insert Link</span>
                </motion.button>
              </div>

              {/* Charts & Visualizations Group */}
              <div className={groupClass}>
                <motion.button
                  id="ribbonBtnChart"
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => window.insertExcelChart?.()}
                  className="px-2.5 py-1 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/60 text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Generate Interactive Chart"
                >
                  <i className="ph ph-chart-bar text-sm" />
                  <span>Chart</span>
                </motion.button>
                <motion.button
                  id="ribbonBtnSlicer"
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => window.insertExcelSlicer?.()}
                  className="px-2.5 py-1 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/60 text-xs font-bold text-teal-700 dark:text-teal-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Insert Country Slicer"
                >
                  <i className="ph ph-funnel-simple text-sm" />
                  <span>Slicer</span>
                </motion.button>
              </div>

              {/* PivotTable Studio */}
              <motion.button
                id="ribbonBtnPivotTable"
                type="button"
                whileTap={M3_TAP_PRESS}
                onClick={() => window.openExcelPivotModal?.()}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-300/90 dark:border-emerald-700/70 font-bold text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                title="PivotTable Studio"
              >
                <i className="ph ph-chart-polar text-sm" />
                <span>PivotTable Studio</span>
              </motion.button>
            </motion.div>
          )}

          {activeTab === 'data' && (
            <motion.div
              key="data"
              id="excelRibbonPanel-data"
              role="tabpanel"
              aria-labelledby="excelRibbonTab-data"
              custom={direction}
              variants={TOOLBAR_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-200 w-full"
            >
              <div className={groupClass}>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() =>
                    window.applyExcelSort?.(
                      window.excelState?.selectedCell
                        ? window.excelState.selectedCell.c
                        : 7,
                      'asc',
                    )
                  }
                  className="px-2.5 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Sort A-Z"
                >
                  <i className="ph ph-sort-ascending text-emerald-600 dark:text-emerald-400" />
                  <span>Sort A-Z</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() =>
                    window.applyExcelSort?.(
                      window.excelState?.selectedCell
                        ? window.excelState.selectedCell.c
                        : 18,
                      'desc',
                    )
                  }
                  className="px-2.5 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Sort Z-A"
                >
                  <i className="ph ph-sort-descending text-emerald-600 dark:text-emerald-400" />
                  <span>Sort Z-A</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => window.clearAllExcelFilters?.()}
                  className="px-2.5 py-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Clear Filters"
                >
                  <i className="ph ph-x-circle" />
                  <span>Clear Filters</span>
                </motion.button>
              </div>

              <div className={groupClass}>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => window.applyExcelDataValidation?.()}
                  className="px-2.5 py-1 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Validation"
                >
                  <i className="ph ph-check-square" />
                  <span>Validation</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={M3_TAP_PRESS}
                  onClick={() => window.triggerExcelFlashFill?.()}
                  className="px-2.5 py-1 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  title="Flash Fill"
                >
                  <i className="ph ph-lightning" />
                  <span>Flash Fill</span>
                </motion.button>
              </div>
            </motion.div>
          )}

          {activeTab === 'formulas' && (
            <motion.div
              key="formulas"
              id="excelRibbonPanel-formulas"
              role="tabpanel"
              aria-labelledby="excelRibbonTab-formulas"
              custom={direction}
              variants={TOOLBAR_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-200 w-full"
            >
              <motion.button
                type="button"
                whileTap={M3_TAP_PRESS}
                onClick={() => window.applyExcelAutoSum?.()}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#162032] hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200/90 dark:border-slate-700/80 font-bold text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <span className="text-emerald-700 dark:text-emerald-400 text-sm font-mono">
                  Σ
                </span>
                <span>AutoSum</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={M3_TAP_PRESS}
                onClick={() => window.openExcelCheatSheetModal?.()}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#162032] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 font-bold text-slate-700 dark:text-slate-200 text-xs flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <i className="ph ph-function text-blue-600 dark:text-blue-400 text-sm" />
                <span>Formulas Catalog</span>
              </motion.button>
            </motion.div>
          )}

          {activeTab === 'view' && (
            <motion.div
              key="view"
              id="excelRibbonPanel-view"
              role="tabpanel"
              aria-labelledby="excelRibbonTab-view"
              custom={direction}
              variants={TOOLBAR_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-200 w-full"
            >
              <motion.button
                type="button"
                whileTap={M3_TAP_PRESS}
                onClick={() =>
                  window.showExcelToast?.('Normal Grid View Active', 'info')
                }
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#162032] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 font-semibold text-xs flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <i className="ph ph-grid-four text-slate-600 dark:text-slate-300" />
                <span>Normal Grid</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={M3_TAP_PRESS}
                onClick={toggleChartPanel}
                aria-pressed={chartWidgetOpen}
                className={`px-3 py-1.5 rounded-xl border font-semibold text-xs flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  chartWidgetOpen
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                    : 'bg-white dark:bg-[#162032] hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200/90 dark:border-slate-700/80 text-slate-700 dark:text-slate-200'
                }`}
              >
                <i className="ph ph-chart-pie-slice text-sm" />
                <span>
                  {chartWidgetOpen ? 'Hide Chart Panel' : 'Show Chart Panel'}
                </span>
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
