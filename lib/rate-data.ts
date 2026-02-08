import { getApiBaseUrl } from "@/constants/oauth";
import { useEffect, useState, useSyncExternalStore } from "react";

export type Direction = "up" | "hold" | "down";

export interface RateRecord {
  date: string; // YYYY-MM-DD
  rate: number; // 기준금리 (%)
  change: number; // 변동폭 (%p)
  direction: Direction;
}

export interface MeetingSchedule {
  date: string; // YYYY-MM-DD
  label: string; // 표시용 라벨
  decided: boolean; // 결정 완료 여부
  resultRate?: number; // 결정된 금리
}

export interface ProbabilitySet {
  down: number;
  hold: number;
  up: number;
}

export interface ScenarioPrediction {
  scenario: string;
  excludedIndicator: string | null;
  indicatorCount: number;
  probabilities: ProbabilitySet;
  predictedRate: number;
  currentRate: number;
  predicted25bpRate: number;
}

export interface IndicatorCombination {
  key: string;
  indicators: string[];
  indicatorCount: number;
  probabilities: ProbabilitySet;
  predictedRate: number;
  predicted25bpRate: number;
  currentRate: number;
}

export interface IndicatorTimeseriesRow {
  date: string;
  krRate: number;
  values: Record<string, number>;
}

export interface IndicatorRatePoint {
  date: string;
  rate: number;
  indicatorValue: number;
}

export interface CrowdPrediction {
  id: string;
  submittedAt: string;
  participant: string;
  indicators: string[];
  predictedRate: number;
  predicted25bpRate: number;
  resultLabel: string | null;
}

export interface CrowdRateBucket {
  rate: number;
  count: number;
  share: number;
}

export interface CrowdPredictionSummary {
  totalPredictions: number;
  averagePredictedRate: number | null;
  averagePredicted25bpRate: number | null;
  topPredicted25bpRate: number | null;
  topPredicted25bpCount: number;
  latestSubmittedAt: string | null;
  resultLabeledCount: number;
}

interface RateDataStore {
  rateHistory: RateRecord[];
  indicatorTimeseries: IndicatorTimeseriesRow[];
  scenarioPredictions: ScenarioPrediction[];
  indicatorCombinations: IndicatorCombination[];
  crowdPredictions: CrowdPrediction[];
  combinationIndex: Map<string, IndicatorCombination>;
  version: number;
  listeners: Set<() => void>;
  syncPromise: Promise<void> | null;
  lastSyncedAtIso: string | null;
  lastSyncEpoch: number;
}

const STORE_KEY = "__RATE_GAME_DATA_STORE__";

const DEFAULT_INDICATORS = [
  "us_10y",
  "us_2y",
  "jpy_rate",
  "eur_rate",
  "kr_cpi",
  "kr_gdp",
  "usd_krw",
  "kospi",
] as const;

const INDICATOR_LABELS: Record<string, string> = {
  us_10y: "미국 10년물 금리",
  us_2y: "미국 2년물 금리",
  jpy_rate: "엔화 환율",
  eur_rate: "유로 환율",
  kr_cpi: "한국 CPI",
  kr_gdp: "한국 GDP",
  usd_krw: "원달러 환율",
  kospi: "코스피",
};

const INDICATOR_TOKEN_LABELS: Record<string, string> = {
  us: "US",
  kr: "KR",
  jp: "JP",
  jpy: "JPY",
  eu: "EU",
  eur: "EUR",
  cn: "CN",
  cny: "CNY",
  uk: "UK",
  gbp: "GBP",
  usd: "USD",
  krw: "KRW",
  cpi: "CPI",
  ppi: "PPI",
  pce: "PCE",
  gdp: "GDP",
  pmi: "PMI",
  ffr: "FFR",
  csi: "CSI",
  m2: "M2",
  dxy: "DXY",
  vix: "VIX",
  kospi: "KOSPI",
  kosdaq: "KOSDAQ",
  nikkei: "NIKKEI",
  spx: "S&P 500",
  nasdaq: "NASDAQ",
  rate: "Rate",
  yield: "Yield",
  unemployment: "Unemployment",
  inflation: "Inflation",
};

const GOOGLE_DRIVE_FILE_IDS = {
  indicatorCombinations: "1noUQNA5YnUWuM15vZ7HBk0eS3o1BGR3S",
  indicatorsTimeseries: "1nw87W3WUw9FVxum_epTLVN4GO9HZZqZt",
  scenarioPredictions: "1Y6pZKgRLK_RBbVUqUZj29Y5RrUf7hp8W",
  usRateWorkbook: "1JY_bGP_z9DPMEDmWgHNuq3bA1b3J7CM7",
} as const;

const GOOGLE_SHEETS_CONFIG = {
  crowdPredictions: {
    spreadsheetId: "1HJfsLNM32fHs4cHfc3-sfigcW7jkyFLOuAUb5urSsWU",
    gid: undefined as string | undefined,
  },
} as const;

const SYNC_INTERVAL_MS = 1000 * 60 * 5;

const FALLBACK_RATE_HISTORY: RateRecord[] = [
  { date: "2015-03-13", rate: 1.75, change: 0, direction: "hold" },
  { date: "2015-06-11", rate: 1.5, change: -0.25, direction: "down" },
  { date: "2016-06-09", rate: 1.25, change: -0.25, direction: "down" },
  { date: "2017-11-30", rate: 1.5, change: 0.25, direction: "up" },
  { date: "2018-11-30", rate: 1.75, change: 0.25, direction: "up" },
  { date: "2019-07-18", rate: 1.5, change: -0.25, direction: "down" },
  { date: "2019-10-16", rate: 1.25, change: -0.25, direction: "down" },
  { date: "2020-03-17", rate: 0.75, change: -0.5, direction: "down" },
  { date: "2020-05-28", rate: 0.5, change: -0.25, direction: "down" },
  { date: "2021-08-26", rate: 0.75, change: 0.25, direction: "up" },
  { date: "2021-11-25", rate: 1.0, change: 0.25, direction: "up" },
  { date: "2022-01-14", rate: 1.25, change: 0.25, direction: "up" },
  { date: "2022-04-14", rate: 1.5, change: 0.25, direction: "up" },
  { date: "2022-05-26", rate: 1.75, change: 0.25, direction: "up" },
  { date: "2022-07-13", rate: 2.25, change: 0.5, direction: "up" },
  { date: "2022-08-25", rate: 2.5, change: 0.25, direction: "up" },
  { date: "2022-10-12", rate: 3.0, change: 0.5, direction: "up" },
  { date: "2022-11-24", rate: 3.25, change: 0.25, direction: "up" },
  { date: "2023-01-13", rate: 3.5, change: 0.25, direction: "up" },
  { date: "2024-10-11", rate: 3.25, change: -0.25, direction: "down" },
  { date: "2024-11-28", rate: 3.0, change: -0.25, direction: "down" },
  { date: "2025-02-25", rate: 2.75, change: -0.25, direction: "down" },
  { date: "2025-05-29", rate: 2.5, change: -0.25, direction: "down" },
];

function createInitialStore(): RateDataStore {
  return {
    rateHistory: [...FALLBACK_RATE_HISTORY],
    indicatorTimeseries: [],
    scenarioPredictions: [],
    indicatorCombinations: [],
    crowdPredictions: [],
    combinationIndex: new Map<string, IndicatorCombination>(),
    version: 0,
    listeners: new Set(),
    syncPromise: null,
    lastSyncedAtIso: null,
    lastSyncEpoch: 0,
  };
}

function getStore(): RateDataStore {
  const globalObject = globalThis as unknown as Record<string, unknown>;
  const existing = globalObject[STORE_KEY];
  if (existing && typeof existing === "object") {
    return existing as RateDataStore;
  }

  const created = createInitialStore();
  globalObject[STORE_KEY] = created;
  return created;
}

// 2026년 금통위 회의 일정 (예정)
export const MEETING_SCHEDULE_2026: MeetingSchedule[] = [
  { date: "2026-01-14", label: "1월 금통위", decided: true, resultRate: 2.5 },
  { date: "2026-02-27", label: "2월 금통위", decided: false },
  { date: "2026-04-09", label: "4월 금통위", decided: false },
  { date: "2026-05-28", label: "5월 금통위", decided: false },
  { date: "2026-07-09", label: "7월 금통위", decided: false },
  { date: "2026-08-27", label: "8월 금통위", decided: false },
  { date: "2026-10-08", label: "10월 금통위", decided: false },
  { date: "2026-11-26", label: "11월 금통위", decided: false },
];

function toDriveDownloadUrl(fileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${fileId}`;
}

function toSheetCsvDownloadUrl(spreadsheetId: string, gid?: string): string {
  const params = new URLSearchParams({ format: "csv" });
  if (gid) params.set("gid", gid);
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?${params.toString()}`;
}

function cleanCell(value: string): string {
  return value.replace(/^\uFEFF/, "").trim();
}

function normalizeIndicator(indicator: string): string {
  return indicator.trim().toLowerCase();
}

function normalizeColumnName(name: string): string {
  return name.trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function toNumber(value: string | undefined, fallback = 0): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toFlexibleNumber(value: string | undefined): number | null {
  if (!value) return null;
  const normalized = value.replace(/,/g, "").replace(/%/g, "").trim();
  if (normalized.length === 0) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function round(value: number, digits = 6): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function looksLikeHtml(text: string): boolean {
  const sample = text.trimStart().slice(0, 120).toLowerCase();
  return sample.startsWith("<!doctype html") || sample.startsWith("<html");
}

function parseCsv(text: string): string[][] {
  const normalized = text.replace(/\r\n?/g, "\n");
  const rows: string[][] = [];

  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i += 1) {
    const char = normalized[i];
    const nextChar = normalized[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentCell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      currentRow.push(cleanCell(currentCell));
      currentCell = "";
      continue;
    }

    if (char === "\n" && !inQuotes) {
      currentRow.push(cleanCell(currentCell));
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
      continue;
    }

    currentCell += char;
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(cleanCell(currentCell));
    if (currentRow.some((cell) => cell.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function csvRowsToObjects(rows: string[][]): Record<string, string>[] {
  if (rows.length < 2) return [];
  const headers = rows[0].map((header) => cleanCell(header));

  return rows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((header, index) => {
      obj[header] = cleanCell(row[index] ?? "");
    });
    return obj;
  });
}

function splitIndicatorList(raw: string): string[] {
  return raw
    .split(",")
    .map((indicator) => normalizeIndicator(indicator))
    .filter(Boolean);
}

function splitCrowdIndicatorList(raw: string): string[] {
  return raw
    .split(/[,\n|/;]+/g)
    .map((indicator) => normalizeIndicator(indicator))
    .filter(Boolean);
}

function buildCombinationKey(indicators: string[]): string {
  return indicators
    .map((indicator) => normalizeIndicator(indicator))
    .filter(Boolean)
    .sort()
    .join(",");
}

function getCellByAliases(row: Record<string, string>, aliases: string[]): string {
  const normalizedMap = new Map<string, string>();
  Object.entries(row).forEach(([key, value]) => {
    normalizedMap.set(normalizeColumnName(key), cleanCell(value));
  });

  for (const alias of aliases) {
    const value = normalizedMap.get(normalizeColumnName(alias));
    if (value && value.length > 0) return value;
  }
  return "";
}

function toSortableTimestamp(value: string): number | null {
  if (!value) return null;
  const ts = Date.parse(value);
  return Number.isFinite(ts) ? ts : null;
}

function inferDirectionFromDelta(delta: number): Direction {
  if (delta > 0.0001) return "up";
  if (delta < -0.0001) return "down";
  return "hold";
}

function parseTimeseriesBundle(rows: Record<string, string>[]): {
  rateHistory: RateRecord[];
  indicatorRows: IndicatorTimeseriesRow[];
} {
  const parsed = rows
    .map((row) => {
      const date = row.dt || row.date || row["날짜"] || "";
      const krRate = toNumber(row.kr_rate ?? row.rate ?? row["kr_rate"], NaN);
      const values: Record<string, number> = {};

      for (const [rawKey, rawValue] of Object.entries(row)) {
        const key = rawKey.trim().toLowerCase();
        if (
          key.length === 0 ||
          key === "dt" ||
          key === "date" ||
          key === "날짜" ||
          key === "kr_rate" ||
          key === "rate"
        ) {
          continue;
        }

        const numericValue = toNumber(rawValue, NaN);
        if (Number.isFinite(numericValue)) {
          values[key] = numericValue;
        }
      }

      return { date, krRate, values };
    })
    .filter((row) => row.date.length > 0 && Number.isFinite(row.krRate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const rateHistory: RateRecord[] = [];
  parsed.forEach((row, index) => {
    const previousRate = index === 0 ? row.krRate : parsed[index - 1].krRate;
    const change = index === 0 ? 0 : round(row.krRate - previousRate, 4);
    rateHistory.push({
      date: row.date,
      rate: round(row.krRate, 4),
      change,
      direction: inferDirectionFromDelta(change),
    });
  });

  const indicatorRows: IndicatorTimeseriesRow[] = parsed.map((row) => ({
    date: row.date,
    krRate: round(row.krRate, 6),
    values: row.values,
  }));

  return { rateHistory, indicatorRows };
}

function parseScenarios(rows: Record<string, string>[]): ScenarioPrediction[] {
  return rows
    .map((row) => {
      const excluded = row["제외된 지표"] || row.excluded_indicator || "";
      const excludedIndicator =
        excluded && excluded.toLowerCase() !== "none" ? excluded : null;

      return {
        scenario: row["시나리오"] || row.scenario || "시나리오",
        excludedIndicator,
        indicatorCount: toNumber(row["사용 지표 수"] || row.indicator_count, 0),
        probabilities: {
          down: toNumber(row["인하 확률"] || row.prob_down),
          hold: toNumber(row["동결 확률"] || row.prob_hold),
          up: toNumber(row["인상 확률"] || row.prob_up),
        },
        predictedRate: toNumber(row["예측 금리"] || row.predicted_rate),
        currentRate: toNumber(row["현재 금리"] || row.current_rate),
        predicted25bpRate: toNumber(
          row["25bp 예상금리"] || row.predicted_rate_25bp
        ),
      } satisfies ScenarioPrediction;
    })
    .filter((row) => row.indicatorCount > 0);
}

function parseCombinations(rows: Record<string, string>[]): IndicatorCombination[] {
  return rows
    .map((row) => {
      const indicators = splitIndicatorList(
        row["지표 조합"] || row.indicator_combination || ""
      );
      const key = buildCombinationKey(indicators);

      return {
        key,
        indicators,
        indicatorCount: toNumber(row["지표 개수"] || row.indicator_count, 0),
        probabilities: {
          down: toNumber(row["인하 확률"] || row.prob_down),
          hold: toNumber(row["동결 확률"] || row.prob_hold),
          up: toNumber(row["인상 확률"] || row.prob_up),
        },
        predictedRate: toNumber(row["예측 금리"] || row.predicted_rate),
        predicted25bpRate: toNumber(
          row["25bp 예상금리"] || row.predicted_rate_25bp
        ),
        currentRate: toNumber(row["현재 금리"] || row.current_rate),
      } satisfies IndicatorCombination;
    })
    .filter((row) => row.indicators.length >= 2 && row.key.length > 0);
}

function parseCrowdPredictions(rows: Record<string, string>[]): CrowdPrediction[] {
  const parsed = rows
    .map((row, index) => {
      const submittedAt = getCellByAliases(row, [
        "submitted_at",
        "submittedAt",
        "created_at",
        "createdAt",
        "timestamp",
        "타임스탬프",
        "응답시간",
        "date",
        "datetime",
        "예측일",
        "예측일시",
        "제출일",
        "제출시간",
        "등록일",
        "등록시간",
        "날짜",
        "시간",
      ]);

      const participant =
        getCellByAliases(row, [
          "name",
        "nickname",
        "user",
        "participant",
        "respondent",
        "작성자",
        "닉네임",
        "이름",
        "참여자",
        "사용자",
        "응답자",
        "email",
      ]) || `참여자 ${index + 1}`;

      const indicatorsRaw = getCellByAliases(row, [
        "indicators",
        "indicator",
        "indicator_combination",
        "indicatorCombination",
        "selected_indicators",
        "selectedIndicators",
        "지표",
        "지표조합",
        "지표 조합",
        "선택지표",
        "선택 지표",
        "경제지표",
        "예상지표",
      ]);
      const indicators = splitCrowdIndicatorList(indicatorsRaw);

      const predictedRateValue = toFlexibleNumber(
        getCellByAliases(row, [
          "predicted_rate",
          "predictedRate",
          "expected_rate",
          "expectedRate",
          "prediction",
          "rate",
          "예상금리",
          "예상 기준금리",
          "예측금리",
          "금리예상",
          "예측값",
        ])
      );

      const predicted25bpValue = toFlexibleNumber(
        getCellByAliases(row, [
          "predicted_rate_25bp",
          "predictedRate25bp",
          "predicted25bp",
          "25bp예상금리",
          "25bp 예상금리",
          "예상금리25bp",
          "금리예상25bp",
        ])
      );

      const predictedRate = predictedRateValue ?? predicted25bpValue;
      if (predictedRate === null) return null;

      const predicted25bpRate =
        predicted25bpValue !== null
          ? predicted25bpValue
          : round(predictedRate * 4, 0) / 4;

      const resultLabelRaw = getCellByAliases(row, [
        "result",
        "result_label",
        "resultLabel",
        "actual_result",
        "actualResult",
        "actual_rate",
        "actualRate",
        "결과",
        "결과치",
        "정답",
        "정답여부",
        "실제결과",
        "실제금리",
        "결과값",
        "실제결과치",
        "채점결과",
      ]);

      const resultLabel = resultLabelRaw.length > 0 ? resultLabelRaw : null;

      return {
        prediction: {
          id: `${submittedAt || "unknown"}-${participant}-${index}`,
          submittedAt,
          participant,
          indicators,
          predictedRate: round(predictedRate, 4),
          predicted25bpRate: round(predicted25bpRate, 2),
          resultLabel,
        } satisfies CrowdPrediction,
        sortIndex: index,
      };
    })
    .filter(
      (
        row
      ): row is {
        prediction: CrowdPrediction;
        sortIndex: number;
      } => row !== null
    );

  return parsed.sort((a, b) => {
    const bTs = toSortableTimestamp(b.prediction.submittedAt);
    const aTs = toSortableTimestamp(a.prediction.submittedAt);
    if (bTs !== null && aTs !== null) return bTs - aTs;
    if (bTs !== null) return 1;
    if (aTs !== null) return -1;
    return b.sortIndex - a.sortIndex;
  })
    .map((item) => item.prediction);
}

function isReasonablePolicyHistory(history: RateRecord[]): boolean {
  if (history.length < 8) return false;
  if (history.length > 300) return false;

  const changedCount = history.filter((row) => Math.abs(row.change) >= 0.0001).length;
  if (changedCount / history.length > 0.35) return false;

  const uniqueRates = new Set(history.map((row) => row.rate.toFixed(2))).size;
  if (uniqueRates > 40) return false;

  const maxAbsChange = Math.max(...history.map((row) => Math.abs(row.change)));
  if (!Number.isFinite(maxAbsChange) || maxAbsChange > 2) return false;

  return true;
}

async function fetchDriveCsv(fileId: string): Promise<string> {
  const isWeb = typeof window !== "undefined";
  const apiBaseUrl = getApiBaseUrl();

  if (isWeb && apiBaseUrl) {
    try {
      const proxyResponse = await fetch(
        `${apiBaseUrl}/api/drive-csv?id=${encodeURIComponent(fileId)}`,
        {
          headers: {
            Accept: "text/csv,text/plain,*/*",
          },
        }
      );

      if (proxyResponse.ok) {
        const text = await proxyResponse.text();
        if (looksLikeHtml(text)) {
          throw new Error("Drive proxy returned HTML instead of CSV");
        }
        return text;
      }
    } catch {
      // fallback to direct Google Drive request below
    }
  }

  const response = await fetch(toDriveDownloadUrl(fileId), {
    headers: {
      Accept: "text/csv,text/plain,*/*",
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch file ${fileId}: ${response.status}`);
  }

  const text = await response.text();
  if (looksLikeHtml(text)) {
    throw new Error(`Google Drive file ${fileId} is not publicly accessible CSV`);
  }
  return text;
}

async function fetchSheetsCsv(spreadsheetId: string, gid?: string): Promise<string> {
  const isWeb = typeof window !== "undefined";
  const apiBaseUrl = getApiBaseUrl();

  if (isWeb && apiBaseUrl) {
    try {
      const query = new URLSearchParams({
        spreadsheetId,
      });
      if (gid) query.set("gid", gid);

      const proxyResponse = await fetch(
        `${apiBaseUrl}/api/sheets-csv?${query.toString()}`,
        {
          headers: {
            Accept: "text/csv,text/plain,*/*",
          },
        }
      );

      if (proxyResponse.ok) {
        const text = await proxyResponse.text();
        if (looksLikeHtml(text)) {
          throw new Error("Sheets proxy returned HTML instead of CSV");
        }
        return text;
      }
    } catch {
      // fallback to direct Google Sheets request below
    }
  }

  const response = await fetch(toSheetCsvDownloadUrl(spreadsheetId, gid), {
    headers: {
      Accept: "text/csv,text/plain,*/*",
    },
  });

  if (!response.ok) {
    throw new Error(
      `Failed to fetch spreadsheet ${spreadsheetId}: ${response.status}`
    );
  }

  const text = await response.text();
  if (looksLikeHtml(text)) {
    throw new Error(
      `Google Sheets ${spreadsheetId} is not publicly accessible CSV`
    );
  }
  return text;
}

function rebuildCombinationIndex(store: RateDataStore): void {
  store.combinationIndex.clear();
  store.indicatorCombinations.forEach((combination) => {
    store.combinationIndex.set(combination.key, combination);
  });
}

function emitRateDataChanged(): void {
  const store = getStore();
  store.version += 1;
  store.listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // no-op
    }
  });
}

function subscribeRateData(listener: () => void): () => void {
  const store = getStore();
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
}

function getRateDataVersionSnapshot(): number {
  return getStore().version;
}

export function useRateDataVersion(): number {
  const version = useSyncExternalStore(
    subscribeRateData,
    getRateDataVersionSnapshot,
    getRateDataVersionSnapshot
  );

  useEffect(() => {
    refreshRateGameData(true).catch(() => {});
    const intervalId = setInterval(() => {
      refreshRateGameData().catch(() => {});
    }, SYNC_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, []);

  return version;
}

export function useRateGameDataSync(intervalMs = SYNC_INTERVAL_MS): number {
  const [syncVersion, setSyncVersion] = useState(0);

  useEffect(() => {
    let mounted = true;
    let firstSync = true;

    const sync = async () => {
      await refreshRateGameData(firstSync);
      firstSync = false;
      if (mounted) {
        setSyncVersion((value) => value + 1);
      }
    };

    sync().catch(() => {});
    const intervalId = setInterval(() => {
      sync().catch(() => {});
    }, intervalMs);

    return () => {
      mounted = false;
      clearInterval(intervalId);
    };
  }, [intervalMs]);

  return syncVersion;
}

export async function refreshRateGameData(force = false): Promise<void> {
  const store = getStore();
  const now = Date.now();

  if (store.syncPromise) return store.syncPromise;
  if (
    !force &&
    store.lastSyncEpoch &&
    now - store.lastSyncEpoch < SYNC_INTERVAL_MS
  ) {
    return;
  }

  store.syncPromise = (async () => {
    const [timeseriesResult, scenarioResult, combinationResult, crowdResult] =
      await Promise.allSettled([
        fetchDriveCsv(GOOGLE_DRIVE_FILE_IDS.indicatorsTimeseries),
        fetchDriveCsv(GOOGLE_DRIVE_FILE_IDS.scenarioPredictions),
        fetchDriveCsv(GOOGLE_DRIVE_FILE_IDS.indicatorCombinations),
        fetchSheetsCsv(
          GOOGLE_SHEETS_CONFIG.crowdPredictions.spreadsheetId,
          GOOGLE_SHEETS_CONFIG.crowdPredictions.gid
        ),
      ]);

    let updated = false;

    if (timeseriesResult.status === "fulfilled") {
      const parsed = parseTimeseriesBundle(
        csvRowsToObjects(parseCsv(timeseriesResult.value))
      );
      if (parsed.indicatorRows.length > 0) {
        store.indicatorTimeseries = parsed.indicatorRows;
        updated = true;
      }
      if (isReasonablePolicyHistory(parsed.rateHistory)) {
        store.rateHistory = parsed.rateHistory;
        updated = true;
      }
    } else {
      console.warn(
        "[rate-data] indicators_timeseries 동기화 실패:",
        timeseriesResult.reason
      );
    }

    if (scenarioResult.status === "fulfilled") {
      const scenarios = parseScenarios(
        csvRowsToObjects(parseCsv(scenarioResult.value))
      );
      if (scenarios.length > 0) {
        store.scenarioPredictions = scenarios;
        updated = true;
      }
    } else {
      console.warn(
        "[rate-data] scenario_predictions 동기화 실패:",
        scenarioResult.reason
      );
    }

    if (combinationResult.status === "fulfilled") {
      const combinations = parseCombinations(
        csvRowsToObjects(parseCsv(combinationResult.value))
      );
      if (combinations.length > 0) {
        store.indicatorCombinations = combinations;
        rebuildCombinationIndex(store);
        updated = true;
      }
    } else {
      console.warn(
        "[rate-data] indicator_combinations 동기화 실패:",
        combinationResult.reason
      );
    }

    if (crowdResult.status === "fulfilled") {
      const crowdPredictions = parseCrowdPredictions(
        csvRowsToObjects(parseCsv(crowdResult.value))
      );
      store.crowdPredictions = crowdPredictions;
      updated = true;
    } else {
      console.warn(
        "[rate-data] crowd_predictions 동기화 실패:",
        crowdResult.reason
      );
    }

    if (updated) {
      store.lastSyncedAtIso = new Date().toISOString();
      store.lastSyncEpoch = Date.now();
      emitRateDataChanged();
    }
  })()
    .catch((error) => {
      console.warn("[rate-data] 구글드라이브 데이터 동기화 실패:", error);
    })
    .finally(() => {
      store.syncPromise = null;
    });

  return store.syncPromise;
}

export function getDataLastSyncedAt(): string | null {
  return getStore().lastSyncedAtIso;
}

export function getDriveFileIds() {
  return { ...GOOGLE_DRIVE_FILE_IDS };
}

export function getCrowdSpreadsheetConfig() {
  return { ...GOOGLE_SHEETS_CONFIG.crowdPredictions };
}

export function getIndicatorCombinations(): IndicatorCombination[] {
  return getStore().indicatorCombinations;
}

export function getScenarioPredictions(): ScenarioPrediction[] {
  return getStore().scenarioPredictions;
}

export function getCrowdPredictions(limit = 100): CrowdPrediction[] {
  const rows = getStore().crowdPredictions;
  if (limit <= 0) return [];
  return rows.slice(0, limit);
}

export function getCrowdRateBuckets(limit = 200): CrowdRateBucket[] {
  const rows = getCrowdPredictions(limit);
  if (rows.length === 0) return [];

  const counter = new Map<number, number>();
  rows.forEach((row) => {
    const key = round(row.predicted25bpRate, 2);
    counter.set(key, (counter.get(key) ?? 0) + 1);
  });

  const total = rows.length;
  return [...counter.entries()]
    .map(([rate, count]) => ({
      rate,
      count,
      share: count / total,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.rate - b.rate;
    });
}

export function getCrowdPredictionSummary(limit = 200): CrowdPredictionSummary {
  const rows = getCrowdPredictions(limit);
  if (rows.length === 0) {
    return {
      totalPredictions: 0,
      averagePredictedRate: null,
      averagePredicted25bpRate: null,
      topPredicted25bpRate: null,
      topPredicted25bpCount: 0,
      latestSubmittedAt: null,
      resultLabeledCount: 0,
    };
  }

  const totalPredicted = rows.reduce((sum, row) => sum + row.predictedRate, 0);
  const totalPredicted25 = rows.reduce(
    (sum, row) => sum + row.predicted25bpRate,
    0
  );

  const buckets = getCrowdRateBuckets(limit);
  const topBucket = buckets[0] ?? null;
  const latestSubmittedAt = rows.find((row) => row.submittedAt.length > 0)
    ?.submittedAt;
  const resultLabeledCount = rows.filter((row) => row.resultLabel).length;

  return {
    totalPredictions: rows.length,
    averagePredictedRate: round(totalPredicted / rows.length, 4),
    averagePredicted25bpRate: round(totalPredicted25 / rows.length, 2),
    topPredicted25bpRate: topBucket?.rate ?? null,
    topPredicted25bpCount: topBucket?.count ?? 0,
    latestSubmittedAt: latestSubmittedAt ?? null,
    resultLabeledCount,
  };
}

export function getBaselineScenario(): ScenarioPrediction | null {
  const scenarios = getStore().scenarioPredictions;
  if (scenarios.length === 0) return null;
  const allIndicatorsScenario = scenarios.find(
    (scenario) =>
      scenario.excludedIndicator === null ||
      scenario.scenario.includes("전체 지표")
  );
  return allIndicatorsScenario ?? scenarios[0];
}

export function getIndicatorUniverse(): string[] {
  const store = getStore();
  const discovered = new Set<string>();

  store.indicatorCombinations.forEach((combination) => {
    combination.indicators.forEach((indicator) => discovered.add(indicator));
  });

  store.indicatorTimeseries.forEach((row) => {
    Object.keys(row.values).forEach((indicator) => {
      const normalized = normalizeIndicator(indicator);
      if (normalized) discovered.add(normalized);
    });
  });

  if (discovered.size === 0) return [...DEFAULT_INDICATORS];

  const ordered = DEFAULT_INDICATORS.filter((indicator) =>
    discovered.has(indicator)
  ) as string[];
  const orderedSet = new Set<string>(ordered);
  const extras = [...discovered]
    .filter((indicator) => !orderedSet.has(indicator))
    .sort();

  return [...ordered, ...extras];
}

function formatIndicatorToken(token: string): string {
  if (/^\d+y$/i.test(token)) return `${token.slice(0, -1)}Y`;
  if (/^\d+m$/i.test(token)) return `${token.slice(0, -1)}M`;
  if (/^\d+$/.test(token)) return token;
  return INDICATOR_TOKEN_LABELS[token] ?? token.toUpperCase();
}

function formatIndicatorLabel(indicator: string): string {
  const tokens = indicator
    .split(/[_\s-]+/)
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) return indicator;
  return tokens.map(formatIndicatorToken).join(" ");
}

export function getIndicatorLabel(indicator: string): string {
  const key = normalizeIndicator(indicator);
  if (!key) return indicator;
  return INDICATOR_LABELS[key] ?? formatIndicatorLabel(key);
}

export function findCombinationByIndicators(
  indicators: string[]
): IndicatorCombination | null {
  if (indicators.length < 2) return null;
  const key = buildCombinationKey(indicators);
  return getStore().combinationIndex.get(key) ?? null;
}

export function getCurrentRate(): number {
  const history = getStore().rateHistory;
  return history[history.length - 1]?.rate ?? 0;
}

export function getRecentHistory(count: number): RateRecord[] {
  if (count <= 0) return [];
  return getStore().rateHistory.slice(-count);
}

function getIndicatorKey(indicator: string): string {
  return normalizeIndicator(indicator);
}

export function getIndicatorRateSeries(
  indicator: string,
  count = 365
): IndicatorRatePoint[] {
  const key = getIndicatorKey(indicator);
  if (!key) return [];

  const rows = getStore().indicatorTimeseries;
  const series = rows
    .map((row) => ({
      date: row.date,
      rate: row.krRate,
      indicatorValue: row.values[key],
    }))
    .filter((row) => Number.isFinite(row.indicatorValue) && Number.isFinite(row.rate));

  if (count > 0) {
    return series.slice(-count);
  }
  return series;
}

function calculatePearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;

  const xMean = xs.reduce((sum, value) => sum + value, 0) / xs.length;
  const yMean = ys.reduce((sum, value) => sum + value, 0) / ys.length;

  let numerator = 0;
  let xVariance = 0;
  let yVariance = 0;

  for (let index = 0; index < xs.length; index += 1) {
    const xDelta = xs[index] - xMean;
    const yDelta = ys[index] - yMean;
    numerator += xDelta * yDelta;
    xVariance += xDelta * xDelta;
    yVariance += yDelta * yDelta;
  }

  const denominator = Math.sqrt(xVariance * yVariance);
  if (denominator <= 0) return null;
  return numerator / denominator;
}

export function getIndicatorRateCorrelation(
  indicator: string,
  count = 240
): number | null {
  const series = getIndicatorRateSeries(indicator, count);
  if (series.length < 3) return null;

  const indicatorValues = series.map((row) => row.indicatorValue);
  const rateValues = series.map((row) => row.rate);
  return calculatePearsonCorrelation(indicatorValues, rateValues);
}

export function inferDirectionByRates(
  currentRate: number,
  predictedRate: number
): Direction {
  return inferDirectionFromDelta(predictedRate - currentRate);
}

export function getNextMeeting(): MeetingSchedule | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (const meeting of MEETING_SCHEDULE_2026) {
    const meetingDate = new Date(meeting.date);
    if (meetingDate >= today && !meeting.decided) {
      return meeting;
    }
  }
  return null;
}

export function getDaysUntilNextMeeting(): number | null {
  const nextMeeting = getNextMeeting();
  if (!nextMeeting) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const meetingDate = new Date(nextMeeting.date);
  meetingDate.setHours(0, 0, 0, 0);

  const diffTime = meetingDate.getTime() - today.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

export function getDirectionLabel(direction: Direction): string {
  switch (direction) {
    case "up":
      return "인상";
    case "hold":
      return "동결";
    case "down":
      return "인하";
  }
}

export function getDirectionEmoji(direction: Direction): string {
  switch (direction) {
    case "up":
      return "▲";
    case "hold":
      return "━";
    case "down":
      return "▼";
  }
}
