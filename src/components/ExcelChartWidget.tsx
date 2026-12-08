import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIsDarkTheme } from '../utils/curriculumProgress';
import {
  M3_EASE_EXPRESSIVE,
  M3_SPRING_DEFAULT_SPATIAL,
  M3_SPRING_FAST_SPATIAL,
  M3_TAP_PRESS,
} from '../utils/m3Motion';

type ChartType = 'bar' | 'pie';
type AggregationMode = 'sum' | 'avg' | 'max' | 'count';
type PanelMode = 'collapsed' | 'split' | 'expanded';

interface SheetColumnMeta {
  index: number;
  letter: string;
  name: string;
  isNumeric: boolean;
  isCurrency: boolean;
  nonEmptyCount: number;
}

interface AggregatedDatum {
  name: string;
  value: number;
  count: number;
  share: number;
  color: string;
}

interface LiveSheetSnapshot {
  sheetName: string;
  sheetLabel: string;
  headers: string[];
  allRows: string[][];
  visibleRows: string[][];
  activeFilterCount: number;
}

declare global {
  interface Window {
    applyExcelChartFilter?: (colIdx: number, value: string | null) => void;
    BIKE_SALES_MASTER?: string[][];
  }
}

const CHART_PALETTE = [
  '#059669', // emerald-600
  '#0284c7', // sky-600
  '#d97706', // amber-600
  '#4f46e5', // indigo-600
  '#0d9488', // teal-600
  '#e11d48', // rose-600
  '#7c3aed', // violet-600
  '#2563eb', // blue-600
  '#ea580c', // orange-600
  '#16a34a', // green-600
];

const CURRENCY_HINT_RE = /(revenue|profit|cost|price|salary|sales|usd|\$)/i;

const SHEET_LABELS: Record<string, string> = {
  BIKE_SALES: 'Bike_Sales_Workbook',
  EMPLOYEE_MASTER: 'Employee_Master',
  FLASH_FILL_DATA: 'Flash_Fill_Data',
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

function parseNumericCell(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).replace(/[$,%\s,]/g, '').trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function readLiveSheetSnapshot(): LiveSheetSnapshot {
  const state = window.excelState;
  const sheetName = state?.activeSheet || 'BIKE_SALES';
  const sheetData =
    state?.sheets?.[sheetName] ||
    (sheetName === 'BIKE_SALES' ? window.BIKE_SALES_MASTER : undefined) ||
    [];

  const headers = Array.isArray(sheetData[0])
    ? sheetData[0].map((h) => String(h ?? '').trim())
    : [];
  const allRows = sheetData.slice(1);
  const filters = state?.filters || {};
  const filterEntries = Object.entries(filters).filter(
    ([, allowed]) => Array.isArray(allowed) && allowed.length > 0,
  );

  const visibleRows = allRows.filter((row) => {
    for (const [colIdxStr, allowedVals] of filterEntries) {
      const cIdx = Number.parseInt(colIdxStr, 10);
      if (!allowedVals.includes(String(row?.[cIdx] ?? ''))) {
        return false;
      }
    }
    return true;
  });

  return {
    sheetName,
    sheetLabel: SHEET_LABELS[sheetName] || sheetName,
    headers,
    allRows,
    visibleRows,
    activeFilterCount: filterEntries.length,
  };
}

function analyzeColumns(
  headers: string[],
  rows: string[][],
): SheetColumnMeta[] {
  return headers
    .map((header, index) => {
      let nonEmptyCount = 0;
      let numericCount = 0;
      for (const row of rows) {
        const raw = row?.[index];
        const trimmed = String(raw ?? '').trim();
        if (!trimmed) continue;
        nonEmptyCount += 1;
        if (parseNumericCell(trimmed) !== null) {
          numericCount += 1;
        }
      }
      const isNumeric =
        nonEmptyCount > 0 && numericCount / nonEmptyCount >= 0.75;
      return {
        index,
        letter: getColLetter(index),
        name: header || `Column ${getColLetter(index)}`,
        isNumeric,
        isCurrency: isNumeric && CURRENCY_HINT_RE.test(header),
        nonEmptyCount,
      };
    })
    .filter((col) => col.name.length > 0 && col.nonEmptyCount > 0);
}

function getDefaultColumnsForSheet(
  sheetName: string,
  columns: SheetColumnMeta[],
): { categoryIdx: number; valueKey: string } {
  const numericCols = columns.filter((c) => c.isNumeric);
  const categoricalCols = columns.filter((c) => !c.isNumeric);

  const findByName = (list: SheetColumnMeta[], target: string) =>
    list.find((c) => c.name.toLowerCase() === target.toLowerCase());

  if (sheetName === 'BIKE_SALES') {
    const country = findByName(columns, 'Country');
    const revenue = findByName(numericCols, 'Revenue');
    return {
      categoryIdx: country?.index ?? categoricalCols[0]?.index ?? columns[0]?.index ?? 0,
      valueKey: revenue ? String(revenue.index) : numericCols[0] ? String(numericCols[0].index) : '__COUNT__',
    };
  }

  if (sheetName === 'EMPLOYEE_MASTER') {
    const dept = findByName(columns, 'Department');
    const salary = findByName(numericCols, 'Salary (USD)');
    return {
      categoryIdx: dept?.index ?? categoricalCols[0]?.index ?? columns[0]?.index ?? 0,
      valueKey: salary ? String(salary.index) : numericCols[0] ? String(numericCols[0].index) : '__COUNT__',
    };
  }

  const country = findByName(columns, 'Country');
  return {
    categoryIdx: country?.index ?? categoricalCols[0]?.index ?? columns[0]?.index ?? 0,
    valueKey: numericCols[0] ? String(numericCols[0].index) : '__COUNT__',
  };
}

function formatMetricValue(
  value: number,
  isCurrency: boolean,
  compact = false,
): string {
  if (!Number.isFinite(value)) return '0';
  if (compact) {
    const abs = Math.abs(value);
    const prefix = isCurrency ? '$' : '';
    if (abs >= 1_000_000) return `${prefix}${(value / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${prefix}${(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
    return `${prefix}${Math.round(value).toLocaleString()}`;
  }
  const hasFraction = Math.abs(value - Math.round(value)) > 0.005;
  const formatted = value.toLocaleString(undefined, {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });
  return isCurrency ? `$${formatted}` : formatted;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: AggregatedDatum }>;
  isDark: boolean;
  isCurrency: boolean;
  metricLabel: string;
}

function ChartTooltipContent({
  active,
  payload,
  isDark,
  isCurrency,
  metricLabel,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div
      className="rounded-xl border px-3 py-2 shadow-lg text-xs"
      style={{
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        borderColor: isDark ? '#334155' : '#cbd5e1',
        color: isDark ? '#f8fafc' : '#0f172a',
        minWidth: '164px',
      }}
    >
      <div className="flex items-center gap-2 font-bold mb-1">
        <span
          className="w-2.5 h-2.5 rounded-sm shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span className="truncate">{item.name}</span>
      </div>
      <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
        <div className="flex items-center justify-between gap-4">
          <span>{metricLabel}</span>
          <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatMetricValue(item.value, isCurrency)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>Share</span>
          <span className="font-mono font-semibold tabular-nums">
            {item.share.toFixed(1)}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>Records</span>
          <span className="font-mono tabular-nums">{item.count}</span>
        </div>
      </div>
    </div>
  );
}

export function ExcelChartWidget() {
  const isDark = useIsDarkTheme();
  const [snapshot, setSnapshot] = useState<LiveSheetSnapshot>(() =>
    readLiveSheetSnapshot(),
  );
  const [panelMode, setPanelMode] = useState<PanelMode>('split');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [aggregation, setAggregation] = useState<AggregationMode>('sum');
  const [selectedCategoryIdx, setSelectedCategoryIdx] = useState<number>(7);
  const [selectedValueKey, setSelectedValueKey] = useState<string>('17');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);
  const [pulseHighlight, setPulseHighlight] = useState(false);

  const lastSheetRef = useRef<string>(snapshot.sheetName);
  const chartBoxRef = useRef<HTMLDivElement | null>(null);
  const [chartSize, setChartSize] = useState({ width: 0, height: 0 });

  const columns = useMemo(
    () => analyzeColumns(snapshot.headers, snapshot.allRows),
    [snapshot.headers, snapshot.allRows],
  );

  const numericColumns = useMemo(
    () => columns.filter((col) => col.isNumeric),
    [columns],
  );

  // Keep selected columns valid whenever active sheet changes
  useEffect(() => {
    const sheetChanged = lastSheetRef.current !== snapshot.sheetName;
    const catValid = columns.some((c) => c.index === selectedCategoryIdx);
    const valValid =
      selectedValueKey === '__COUNT__' ||
      numericColumns.some((c) => String(c.index) === selectedValueKey);

    if (sheetChanged || !catValid || !valValid) {
      const defaults = getDefaultColumnsForSheet(snapshot.sheetName, columns);
      if (sheetChanged || !catValid) {
        setSelectedCategoryIdx(defaults.categoryIdx);
        setActiveCategory(null);
      }
      if (sheetChanged || !valValid) {
        setSelectedValueKey(defaults.valueKey);
      }
      lastSheetRef.current = snapshot.sheetName;
    }
  }, [
    snapshot.sheetName,
    columns,
    numericColumns,
    selectedCategoryIdx,
    selectedValueKey,
  ]);

  // Listen for live spreadsheet mutations, ribbon triggers, and panel toggles
  useEffect(() => {
    const refreshData = () => {
      setSnapshot(readLiveSheetSnapshot());
    };

    const handleOpenFromRibbon = (e: Event) => {
      const custom = e as CustomEvent<{ preset?: string }>;
      refreshData();
      setPanelMode((prev) => (prev === 'collapsed' ? 'split' : prev));
      if (custom.detail?.preset === 'revenue-by-country') {
        const current = readLiveSheetSnapshot();
        if (current.sheetName === 'BIKE_SALES') {
          setSelectedCategoryIdx(7);
          setSelectedValueKey('17');
          setAggregation('sum');
          setChartType('bar');
        }
      }
      setPulseHighlight(true);
      window.setTimeout(() => setPulseHighlight(false), 1100);
    };

    const handleTogglePanel = () => {
      setPanelMode((prev) => (prev === 'collapsed' ? 'split' : 'collapsed'));
    };

    const handleResetWidget = () => {
      setActiveCategory(null);
      setChartType('bar');
      setAggregation('sum');
      setSnapshot(readLiveSheetSnapshot());
    };

    window.addEventListener('exceldatachange', refreshData);
    window.addEventListener('excelchartwidgetopen', handleOpenFromRibbon);
    window.addEventListener('excelchartwidgettoggle', handleTogglePanel);
    window.addEventListener('excelchartwidgetreset', handleResetWidget);
    return () => {
      window.removeEventListener('exceldatachange', refreshData);
      window.removeEventListener('excelchartwidgetopen', handleOpenFromRibbon);
      window.removeEventListener('excelchartwidgettoggle', handleTogglePanel);
      window.removeEventListener('excelchartwidgetreset', handleResetWidget);
    };
  }, []);

  // Broadcast panel mode so View > Chart Panel button stays in sync
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('excelchartpanelchange', { detail: { mode: panelMode } }),
    );
  }, [panelMode]);

  // Observe chart viewport dimensions so Recharts never renders with 0x0 size
  useEffect(() => {
    if (panelMode === 'collapsed') return;
    const el = chartBoxRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setChartSize((prev) =>
        Math.abs(prev.width - rect.width) < 1 &&
        Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height },
      );
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [panelMode, chartType]);

  const categoryCol = columns.find((c) => c.index === selectedCategoryIdx);
  const valueCol =
    selectedValueKey === '__COUNT__'
      ? null
      : numericColumns.find((c) => String(c.index) === selectedValueKey) ?? null;

  const effectiveAgg: AggregationMode = valueCol ? aggregation : 'count';
  const isCurrency = Boolean(valueCol?.isCurrency && effectiveAgg !== 'count');

  const aggregated = useMemo<{
    items: AggregatedDatum[];
    total: number;
  }>(() => {
    const groups = new Map<
      string,
      { sum: number; count: number; max: number }
    >();

    for (const row of snapshot.visibleRows) {
      const rawLabel = String(row?.[selectedCategoryIdx] ?? '').trim();
      const label = rawLabel || '(Blank)';

      let numericVal = 1;
      if (valueCol && effectiveAgg !== 'count') {
        const parsed = parseNumericCell(row?.[valueCol.index]);
        if (parsed === null) continue;
        numericVal = parsed;
      }

      const prev = groups.get(label);
      if (!prev) {
        groups.set(label, { sum: numericVal, count: 1, max: numericVal });
      } else {
        prev.sum += numericVal;
        prev.count += 1;
        if (numericVal > prev.max) prev.max = numericVal;
      }
    }

    const rawEntries = Array.from(groups.entries()).map(([name, stats]) => {
      let val = stats.sum;
      if (effectiveAgg === 'avg') val = stats.sum / Math.max(stats.count, 1);
      else if (effectiveAgg === 'max') val = stats.max;
      else if (effectiveAgg === 'count') val = stats.count;
      return {
        name,
        value: Math.round(val * 100) / 100,
        count: stats.count,
      };
    });

    rawEntries.sort((a, b) => b.value - a.value);

    // Group long tails beyond top 9 into "Other" for clean Pie/Bar legibility
    let finalEntries = rawEntries;
    if (rawEntries.length > 9) {
      const head = rawEntries.slice(0, 8);
      const tail = rawEntries.slice(8);
      const tailCount = tail.reduce((acc, item) => acc + item.count, 0);
      const tailValue =
        effectiveAgg === 'avg'
          ? tail.reduce((acc, item) => acc + item.value, 0) / tail.length
          : effectiveAgg === 'max'
            ? Math.max(...tail.map((i) => i.value))
            : tail.reduce((acc, item) => acc + item.value, 0);
      finalEntries = [
        ...head,
        {
          name: `Other (${tail.length})`,
          value: Math.round(tailValue * 100) / 100,
          count: tailCount,
        },
      ];
    }

    const total = finalEntries.reduce((acc, item) => acc + Math.max(item.value, 0), 0);
    const items: AggregatedDatum[] = finalEntries.map((item, idx) => ({
      ...item,
      share: total > 0 ? (Math.max(item.value, 0) / total) * 100 : 0,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
    }));

    return { items, total };
  }, [snapshot.visibleRows, selectedCategoryIdx, valueCol, effectiveAgg]);

  const metricLabel = useMemo(() => {
    if (!valueCol || effectiveAgg === 'count') return 'Row Count';
    const prefix =
      effectiveAgg === 'sum'
        ? 'Sum of'
        : effectiveAgg === 'avg'
          ? 'Avg'
          : 'Max';
    return `${prefix} ${valueCol.name}`;
  }, [valueCol, effectiveAgg]);

  const selectedItem = activeCategory
    ? aggregated.items.find((i) => i.name === activeCategory) ?? null
    : null;

  const handleToggleCategorySelection = (name: string) => {
    if (name.startsWith('Other (')) return;
    setActiveCategory((prev) => (prev === name ? null : name));
  };

  const handleFilterSheetByCategory = (name: string) => {
    if (!categoryCol || name.startsWith('Other (')) return;
    window.applyExcelChartFilter?.(categoryCol.index, name);
    setActiveCategory(null);
  };

  const handleClearFilters = () => {
    window.clearAllExcelFilters?.();
    setActiveCategory(null);
  };

  const gridStroke = isDark
    ? 'rgba(148, 163, 184, 0.14)'
    : 'rgba(15, 23, 42, 0.08)';
  const axisTickColor = isDark ? '#94a3b8' : '#475569';
  const labelTextColor = isDark ? '#e2e8f0' : '#0f172a';
  const cursorFill = isDark
    ? 'rgba(16, 185, 129, 0.08)'
    : 'rgba(16, 185, 129, 0.06)';

  const bodyHeight = panelMode === 'expanded' ? 352 : 212;

  return (
    <section
      id="excelChartWidgetPanel"
      aria-label="Excel Chart Visualization Widget"
      className={`border-t bg-white dark:bg-[#0d1320] text-slate-800 dark:text-slate-100 shrink-0 transition-colors ${
        pulseHighlight
          ? 'border-emerald-500 ring-2 ring-inset ring-emerald-500/40'
          : 'border-slate-300 dark:border-slate-800'
      }`}
    >
      {/* Compact Header & Real-Time Column Controls Bar */}
      <div className="px-3 py-1.5 bg-slate-50/95 dark:bg-[#11192a] border-b border-slate-200/90 dark:border-slate-800 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs">
        {/* Left: Title + Quiet Unboxed Metadata */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() =>
              setPanelMode((prev) =>
                prev === 'collapsed' ? 'split' : 'collapsed',
              )
            }
            className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded"
            title={
              panelMode === 'collapsed'
                ? 'Expand chart visualization'
                : 'Collapse chart visualization'
            }
          >
            <i
              className={`ph ${
                chartType === 'bar' ? 'ph-chart-bar' : 'ph-chart-pie-slice'
              } text-emerald-600 dark:text-emerald-400 text-sm`}
              aria-hidden="true"
            />
            <span>Chart Visualizer</span>
            <i
              className={`ph ${
                panelMode === 'collapsed' ? 'ph-caret-up' : 'ph-caret-down'
              } text-[11px] text-slate-400`}
              aria-hidden="true"
            />
          </button>

          <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
            <span aria-hidden="true">·</span>
            <span className="truncate">{snapshot.sheetLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {snapshot.activeFilterCount > 0
                ? `${snapshot.visibleRows.length}/${snapshot.allRows.length} filtered rows`
                : `${snapshot.visibleRows.length} rows`}
            </span>
          </div>
        </div>

        {/* Center/Right: Interactive Selectors & Panel Resize */}
        <div className="flex flex-wrap items-center gap-2">
          {panelMode !== 'collapsed' && (
            <>
              {/* Bar / Pie Segmented Control */}
              <LayoutGroup id="excel-chart-type-toggle">
                <div
                  role="group"
                  aria-label="Chart type"
                  className="flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#0a101c] border border-slate-300/70 dark:border-slate-700/80"
                >
                  {(['bar', 'pie'] as const).map((type) => {
                    const active = chartType === type;
                    return (
                      <motion.button
                        key={type}
                        type="button"
                        whileTap={M3_TAP_PRESS}
                        onClick={() => setChartType(type)}
                        aria-pressed={active}
                        className={`relative px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'text-emerald-800 dark:text-emerald-300'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="excelChartTypeSurface"
                            transition={M3_SPRING_FAST_SPATIAL}
                            className="absolute inset-0 rounded-md bg-white dark:bg-[#192438] shadow-2xs pointer-events-none"
                            aria-hidden="true"
                          />
                        )}
                        <i
                          className={`ph ${
                            type === 'bar'
                              ? 'ph-chart-bar'
                              : 'ph-chart-pie-slice'
                          } relative z-10 text-xs`}
                          aria-hidden="true"
                        />
                        <span className="relative z-10">
                          {type === 'bar' ? 'Bar' : 'Pie'}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </LayoutGroup>

              {/* Category Column Selector */}
              <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                <span className="font-medium">Category</span>
                <select
                  aria-label="Category column"
                  value={selectedCategoryIdx}
                  onChange={(e) => {
                    setSelectedCategoryIdx(Number(e.target.value));
                    setActiveCategory(null);
                  }}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-[#162032] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[150px] truncate cursor-pointer"
                >
                  {columns.map((col) => (
                    <option key={col.index} value={col.index}>
                      {col.letter} · {col.name}
                    </option>
                  ))}
                </select>
              </label>

              {/* Value Column Selector */}
              <label className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                <span className="font-medium">Value</span>
                <select
                  aria-label="Value column"
                  value={selectedValueKey}
                  onChange={(e) => setSelectedValueKey(e.target.value)}
                  className="px-2 py-1 rounded-lg bg-white dark:bg-[#162032] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 max-w-[146px] truncate cursor-pointer"
                >
                  {numericColumns.map((col) => (
                    <option key={col.index} value={String(col.index)}>
                      {col.letter} · {col.name}
                    </option>
                  ))}
                  <option value="__COUNT__">Row Count</option>
                </select>
              </label>

              {/* Aggregation Mode Selector */}
              {valueCol && (
                <select
                  aria-label="Aggregation function"
                  value={aggregation}
                  onChange={(e) =>
                    setAggregation(e.target.value as AggregationMode)
                  }
                  className="px-2 py-1 rounded-lg bg-white dark:bg-[#162032] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[11px] font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="sum">Sum</option>
                  <option value="avg">Average</option>
                  <option value="max">Max</option>
                  <option value="count">Count</option>
                </select>
              )}

              {snapshot.activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  Clear Filter
                </button>
              )}
            </>
          )}

          {/* Panel Size Controls */}
          <div className="flex items-center gap-0.5 pl-1 border-l border-slate-200 dark:border-slate-800">
            {panelMode !== 'collapsed' && (
              <motion.button
                type="button"
                whileTap={M3_TAP_PRESS}
                onClick={() =>
                  setPanelMode((prev) =>
                    prev === 'expanded' ? 'split' : 'expanded',
                  )
                }
                aria-label={
                  panelMode === 'expanded'
                    ? 'Restore split chart height'
                    : 'Expand chart height'
                }
                title={
                  panelMode === 'expanded'
                    ? 'Restore split height'
                    : 'Expand chart'
                }
                className="w-7 h-7 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
              >
                <i
                  className={`ph ${
                    panelMode === 'expanded'
                      ? 'ph-arrows-in-simple'
                      : 'ph-arrows-out-simple'
                  } text-xs`}
                />
              </motion.button>
            )}
            <motion.button
              type="button"
              whileTap={M3_TAP_PRESS}
              onClick={() =>
                setPanelMode((prev) =>
                  prev === 'collapsed' ? 'split' : 'collapsed',
                )
              }
              aria-label={
                panelMode === 'collapsed'
                  ? 'Show chart panel'
                  : 'Hide chart panel'
              }
              title={panelMode === 'collapsed' ? 'Show chart' : 'Minimize chart'}
              className="px-2 h-7 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <span>{panelMode === 'collapsed' ? 'Open' : 'Hide'}</span>
            </motion.button>
          </div>
        </div>
      </div>

      {/* Collapsible Chart Body */}
      <AnimatePresence initial={false}>
        {panelMode !== 'collapsed' && (
          <motion.div
            key="chart-body"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={M3_SPRING_DEFAULT_SPATIAL}
            className="flex flex-col"
          >
            {/* Interactive Selection & Summary Strip */}
            <div className="px-3.5 pt-2 pb-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-w-0">
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {metricLabel} by {categoryCol?.name || 'Category'}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Total:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {formatMetricValue(aggregated.total, isCurrency)}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {aggregated.items.length} groups
                </span>
              </div>

              {selectedItem && (
                <motion.div
                  initial={{ opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={M3_SPRING_FAST_SPATIAL}
                  className="flex items-center gap-2 text-[11px]"
                >
                  <span
                    className="w-2 h-2 rounded-sm shrink-0"
                    style={{ backgroundColor: selectedItem.color }}
                  />
                  <span className="font-bold text-slate-900 dark:text-white">
                    {selectedItem.name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    {formatMetricValue(selectedItem.value, isCurrency)} (
                    {selectedItem.share.toFixed(1)}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleFilterSheetByCategory(selectedItem.name)}
                    className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer whitespace-nowrap transition-colors"
                  >
                    Filter Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveCategory(null)}
                    className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                </motion.div>
              )}
            </div>

            {/* Chart Viewport */}
            <div
              ref={chartBoxRef}
              className="w-full px-3 pb-2.5"
              style={{ height: bodyHeight, minWidth: 0 }}
            >
              {aggregated.items.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center gap-2 text-center text-xs text-slate-500 dark:text-slate-400">
                  <i className="ph ph-chart-bar text-2xl opacity-50" />
                  <p>
                    No chartable values for the current column selection or
                    filter.
                  </p>
                  {snapshot.activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Clear Active Filters
                    </button>
                  )}
                </div>
              ) : (
                chartSize.width > 0 &&
                chartSize.height > 0 && (
                  <AnimatePresence mode="wait">
                    {chartType === 'bar' ? (
                      <motion.div
                        key={`bar-${snapshot.sheetName}-${selectedCategoryIdx}-${selectedValueKey}-${effectiveAgg}`}
                        initial={{ opacity: 0, scale: 0.985 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.985 }}
                        transition={{
                          duration: 0.18,
                          ease: M3_EASE_EXPRESSIVE,
                        }}
                        className="w-full h-full"
                      >
                        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                          <BarChart
                            data={aggregated.items}
                            margin={{ top: 20, right: 14, left: 2, bottom: 4 }}
                            barCategoryGap="22%"
                          >
                            <CartesianGrid
                              strokeDasharray="3 4"
                              vertical={false}
                              stroke={gridStroke}
                            />
                            <XAxis
                              dataKey="name"
                              axisLine={false}
                              tickLine={false}
                              interval={0}
                              tickFormatter={(v: string) =>
                                v.length > 14 ? `${v.slice(0, 13)}…` : v
                              }
                              tick={{
                                fill: axisTickColor,
                                fontSize: 11,
                                fontWeight: 600,
                              }}
                              dy={4}
                            />
                            <YAxis
                              axisLine={false}
                              tickLine={false}
                              width={56}
                              tickFormatter={(v: number) =>
                                formatMetricValue(v, isCurrency, true)
                              }
                              tick={{
                                fill: axisTickColor,
                                fontSize: 10.5,
                                fontFamily: "'JetBrains Mono', monospace",
                              }}
                            />
                            <Tooltip
                              cursor={{ fill: cursorFill, radius: 6 }}
                              content={
                                <ChartTooltipContent
                                  isDark={isDark}
                                  isCurrency={isCurrency}
                                  metricLabel={metricLabel}
                                />
                              }
                            />
                            <Bar
                              dataKey="value"
                              radius={[7, 7, 2, 2]}
                              maxBarSize={54}
                              animationDuration={360}
                              animationEasing="ease-out"
                              onClick={(barData) => {
                                const name = (
                                  barData as unknown as { name?: string }
                                )?.name;
                                if (name) handleToggleCategorySelection(name);
                              }}
                              style={{ cursor: 'pointer' }}
                            >
                              {aggregated.items.map((entry) => {
                                const isDimmed =
                                  (activeCategory &&
                                    activeCategory !== entry.name) ||
                                  (hoveredCategory &&
                                    hoveredCategory !== entry.name);
                                return (
                                  <Cell
                                    key={entry.name}
                                    fill={entry.color}
                                    fillOpacity={isDimmed ? 0.35 : 0.92}
                                    stroke={
                                      activeCategory === entry.name
                                        ? isDark
                                          ? '#ffffff'
                                          : '#0f172a'
                                        : 'none'
                                    }
                                    strokeWidth={
                                      activeCategory === entry.name ? 1.5 : 0
                                    }
                                  />
                                );
                              })}
                              <LabelList
                                dataKey="value"
                                position="top"
                                offset={6}
                                formatter={(val: unknown) =>
                                  formatMetricValue(
                                    Number(val ?? 0),
                                    isCurrency,
                                    true,
                                  )
                                }
                                style={{
                                  fill: labelTextColor,
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                  fontFamily: "'JetBrains Mono', monospace",
                                }}
                              />
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={`pie-${snapshot.sheetName}-${selectedCategoryIdx}-${selectedValueKey}-${effectiveAgg}`}
                        initial={{ opacity: 0, scale: 0.985 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.985 }}
                        transition={{
                          duration: 0.18,
                          ease: M3_EASE_EXPRESSIVE,
                        }}
                        className="w-full h-full grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                      >
                        {/* Pie / Donut Canvas */}
                        <div className="md:col-span-6 h-full relative min-w-0">
                          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                            <PieChart>
                              <Pie
                                data={aggregated.items}
                                dataKey="value"
                                nameKey="name"
                                cx="50%"
                                cy="50%"
                                innerRadius="46%"
                                outerRadius="82%"
                                paddingAngle={2}
                                stroke={isDark ? '#0d1320' : '#ffffff'}
                                strokeWidth={2}
                                animationDuration={380}
                                animationEasing="ease-out"
                                onMouseEnter={(_, idx) => {
                                  const item = aggregated.items[idx];
                                  if (item) setHoveredCategory(item.name);
                                }}
                                onMouseLeave={() => setHoveredCategory(null)}
                                onClick={(sliceData) => {
                                  const name = (
                                    sliceData as unknown as { name?: string }
                                  )?.name;
                                  if (name) handleToggleCategorySelection(name);
                                }}
                                style={{ cursor: 'pointer' }}
                              >
                                {aggregated.items.map((entry) => {
                                  const isDimmed =
                                    (activeCategory &&
                                      activeCategory !== entry.name) ||
                                    (hoveredCategory &&
                                      hoveredCategory !== entry.name);
                                  return (
                                    <Cell
                                      key={entry.name}
                                      fill={entry.color}
                                      fillOpacity={isDimmed ? 0.35 : 0.95}
                                    />
                                  );
                                })}
                              </Pie>
                              <Tooltip
                                content={
                                  <ChartTooltipContent
                                    isDark={isDark}
                                    isCurrency={isCurrency}
                                    metricLabel={metricLabel}
                                  />
                                }
                              />
                            </PieChart>
                          </ResponsiveContainer>

                          {/* Center Total Readout */}
                          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[96px]">
                              {hoveredCategory || activeCategory || 'Total'}
                            </span>
                            <span className="text-xs sm:text-sm font-mono font-extrabold tabular-nums text-slate-900 dark:text-white">
                              {(() => {
                                const focusName =
                                  hoveredCategory || activeCategory;
                                const focusItem = focusName
                                  ? aggregated.items.find(
                                      (i) => i.name === focusName,
                                    )
                                  : null;
                                return formatMetricValue(
                                  focusItem
                                    ? focusItem.value
                                    : aggregated.total,
                                  isCurrency,
                                  true,
                                );
                              })()}
                            </span>
                          </div>
                        </div>

                        {/* Interactive Legend List */}
                        <div className="md:col-span-6 h-full overflow-y-auto pr-1 flex flex-col justify-center gap-1">
                          {aggregated.items.map((item) => {
                            const isSelected = activeCategory === item.name;
                            const isHovered = hoveredCategory === item.name;
                            return (
                              <button
                                key={item.name}
                                type="button"
                                onMouseEnter={() =>
                                  setHoveredCategory(item.name)
                                }
                                onMouseLeave={() => setHoveredCategory(null)}
                                onClick={() =>
                                  handleToggleCategorySelection(item.name)
                                }
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg text-left text-[11px] transition-colors cursor-pointer ${
                                  isSelected || isHovered
                                    ? 'bg-slate-100 dark:bg-slate-800/80'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                                    style={{ backgroundColor: item.color }}
                                  />
                                  <span
                                    className={`truncate ${
                                      isSelected
                                        ? 'font-bold text-slate-900 dark:text-white'
                                        : 'font-medium text-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    {item.name}
                                  </span>
                                </span>
                                <span className="flex items-center gap-2.5 font-mono tabular-nums shrink-0">
                                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                                    {formatMetricValue(item.value, isCurrency)}
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400 w-10 text-right">
                                    {item.share.toFixed(1)}%
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                )
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
