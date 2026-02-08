import React, { useState, useCallback, useMemo } from "react";
import { Text, View, FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import Svg, {
  Polyline,
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { ScreenContainer } from "@/components/screen-container";
import {
  CrowdPrediction,
  RateRecord,
  getCrowdPredictionSummary,
  getCrowdPredictions,
  getCrowdRateBuckets,
  getIndicatorLabel,
  getIndicatorRateSeries,
  getRecentHistory,
  getDirectionLabel,
  getDirectionEmoji,
  useRateGameDataSync,
} from "@/lib/rate-data";
import { useColors } from "@/hooks/use-colors";
import { useGame } from "@/lib/game-context";

type ViewMode = "chart" | "list";
type ComparisonPoint = {
  date: string;
  policyRate: number;
  indicatorValue: number;
};

const COMPARISON_INDICATOR = "kr_cpi";
const COMPARISON_INDICATOR_LABEL = "소비자물가(YoY%)";
const COMPARISON_WINDOW_DAYS = 720;

export default function HistoryScreen() {
  const colors = useColors();
  const { isLoading } = useGame();
  const syncVersion = useRateGameDataSync();
  const { width: screenWidth } = useWindowDimensions();
  const [viewMode, setViewMode] = useState<ViewMode>("chart");
  const historyData = getRecentHistory(200 + syncVersion * 0);
  const currentHistoryRate =
    historyData.length > 0
      ? `${historyData[historyData.length - 1].rate.toFixed(2)}%`
      : "-";
  const crowdSummary = useMemo(
    () => getCrowdPredictionSummary(300 + syncVersion * 0),
    [syncVersion]
  );
  const crowdBuckets = useMemo(
    () => getCrowdRateBuckets(300 + syncVersion * 0).slice(0, 5),
    [syncVersion]
  );
  const recentCrowdPredictions = useMemo(
    () => getCrowdPredictions(6 + syncVersion * 0),
    [syncVersion]
  );
  const maxHikeBp = useMemo(() => {
    const maxHike = historyData.reduce((maxValue, row) => {
      if (row.change > maxValue) return row.change;
      return maxValue;
    }, 0);
    return Math.round(maxHike * 100);
  }, [historyData]);
  const maxCutBp = useMemo(() => {
    const maxCut = historyData.reduce((minValue, row) => {
      if (row.change < minValue) return row.change;
      return minValue;
    }, 0);
    return Math.round(Math.abs(maxCut) * 100);
  }, [historyData]);
  const policyVsIndicatorData = useMemo(() => {
    const indicatorSeries = getIndicatorRateSeries(
      COMPARISON_INDICATOR,
      0 + syncVersion * 0
    );
    return buildPolicyIndicatorSeries(
      historyData,
      indicatorSeries.map((row) => ({
        date: row.date,
        indicatorValue: row.indicatorValue,
      })),
      COMPARISON_WINDOW_DAYS
    );
  }, [historyData, syncVersion]);

  const chartWidth = Math.min(screenWidth - 40, 360);
  const chartHeight = 220;

  const renderChart = useCallback(() => {
    const data = historyData;
    if (data.length < 2) return null;

    const rates = data.map((d) => d.rate);
    const minRate = Math.min(...rates) - 0.25;
    const maxRate = Math.max(...rates) + 0.25;
    const range = maxRate - minRate || 1;

    const padding = { top: 18, bottom: 30, left: 42, right: 14 };
    const cw = chartWidth - padding.left - padding.right;
    const ch = chartHeight - padding.top - padding.bottom;

    const points = data.map((d, i) => {
      const x = padding.left + (i / (data.length - 1)) * cw;
      const y = padding.top + (1 - (d.rate - minRate) / range) * ch;
      return { x, y, rate: d.rate, date: d.date };
    });

    const steppedPoints = points.flatMap((point, index) => {
      if (index === 0) return [point];
      const prev = points[index - 1];
      return [
        { x: point.x, y: prev.y, rate: prev.rate, date: point.date },
        point,
      ];
    });

    const polylinePoints = steppedPoints.map((p) => `${p.x},${p.y}`).join(" ");
    const baselineY = chartHeight - padding.bottom;
    const areaPath = [
      `M ${points[0].x} ${baselineY}`,
      `L ${points[0].x} ${points[0].y}`,
      ...steppedPoints.slice(1).map((point) => `L ${point.x} ${point.y}`),
      `L ${points[points.length - 1].x} ${baselineY}`,
      "Z",
    ].join(" ");

    const yLabels = 5;
    const yLabelValues = Array.from({ length: yLabels }, (_, i) => {
      return minRate + (i / (yLabels - 1)) * range;
    });

    const xLabelIndices = Array.from(
      new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])
    );
    const areaGradientId = `historyArea-${Math.round(chartWidth)}-${Math.round(chartHeight)}`;
    const lineGradientId = `historyLine-${Math.round(chartWidth)}-${Math.round(chartHeight)}`;
    const latestPoint = points[points.length - 1];

    return (
      <View className="items-center">
        <Svg width={chartWidth} height={chartHeight}>
          <Defs>
            <LinearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={colors.primary} stopOpacity={0.24} />
              <Stop offset="100%" stopColor={colors.primary} stopOpacity={0.03} />
            </LinearGradient>
            <LinearGradient id={lineGradientId} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={colors.primary} stopOpacity={0.84} />
              <Stop offset="100%" stopColor={colors.primary} stopOpacity={1} />
            </LinearGradient>
          </Defs>

          {yLabelValues.map((val, i) => {
            const y =
              padding.top + (1 - (val - minRate) / range) * ch;
            return (
              <React.Fragment key={`y-${i}`}>
                <Line
                  x1={padding.left}
                  y1={y}
                  x2={chartWidth - padding.right}
                  y2={y}
                  stroke={colors.border}
                  strokeWidth={0.6}
                  strokeDasharray="4,4"
                />
                <SvgText
                  x={padding.left - 5}
                  y={y + 4}
                  textAnchor="end"
                  fontSize={10}
                  fill={colors.muted}
                >
                  {val.toFixed(1)}%
                </SvgText>
              </React.Fragment>
            );
          })}

          <Path d={areaPath} fill={`url(#${areaGradientId})`} />
          <Polyline
            points={polylinePoints}
            fill="none"
            stroke={colors.primary + "35"}
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Polyline
            points={polylinePoints}
            fill="none"
            stroke={`url(#${lineGradientId})`}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {xLabelIndices.map((idx) => {
            const p = points[idx];
            if (!p) return null;
            return (
              <SvgText
                key={`x-${idx}`}
                x={p.x}
                y={chartHeight - 5}
                textAnchor="middle"
                fontSize={9}
                fill={colors.muted}
              >
                {data[idx].date.slice(0, 7)}
              </SvgText>
            );
          })}

          <Circle
            cx={latestPoint.x}
            cy={latestPoint.y}
            r={7}
            fill={colors.primary + "30"}
          />
          <Circle
            cx={latestPoint.x}
            cy={latestPoint.y}
            r={3.8}
            fill={colors.primary}
          />
          <SvgText
            x={latestPoint.x - 8}
            y={Math.max(padding.top + 10, latestPoint.y - 10)}
            textAnchor="end"
            fontSize={10}
            fontWeight="700"
            fill={colors.primary}
          >
            {latestPoint.rate.toFixed(2)}%
          </SvgText>
        </Svg>
      </View>
    );
  }, [chartHeight, chartWidth, colors, historyData]);

  const renderListItem = useCallback(
    ({ item }: { item: RateRecord }) => {
      const dirColor =
        item.direction === "up"
          ? colors.error
          : item.direction === "down"
          ? colors.success
          : colors.warning;

      return (
        <View
          className="flex-row items-center py-4 border-b"
          style={{ borderBottomColor: colors.border }}
        >
          <View
            className="w-10 h-10 rounded-full items-center justify-center mr-3"
            style={{ backgroundColor: dirColor + "15" }}
          >
            <Text style={{ color: dirColor, fontSize: 16, fontWeight: "700" }}>
              {getDirectionEmoji(item.direction)}
            </Text>
          </View>
          <View className="flex-1">
            <Text className="text-base font-semibold text-foreground">
              {item.rate.toFixed(2)}%
            </Text>
            <Text className="text-xs text-muted">{item.date}</Text>
          </View>
          <View className="items-end">
            <Text
              className="text-sm font-bold"
              style={{ color: dirColor }}
            >
              {item.change > 0 ? "+" : ""}
              {item.change.toFixed(2)}%p
            </Text>
            <Text className="text-xs" style={{ color: dirColor }}>
              {getDirectionLabel(item.direction)}
            </Text>
          </View>
        </View>
      );
    },
    [colors]
  );

  const reversedHistory = [...historyData].reverse();

  return (
    <ScreenContainer className="px-5 pt-2">
      {/* 헤더 */}
      <View className="mb-4">
        <Text className="text-2xl font-bold text-foreground">금리 히스토리</Text>
        <Text className="text-sm text-muted mt-1">
          Google Drive + Google Sheets 데이터 기반 (금통위 기준)
        </Text>
      </View>

      {/* 뷰 모드 토글 */}
      <View
        className="flex-row rounded-xl p-1 mb-4"
        style={{ backgroundColor: colors.surface }}
      >
        {(["chart", "list"] as ViewMode[]).map((mode) => (
          <Pressable
            key={mode}
            onPress={() => setViewMode(mode)}
            style={({ pressed }) => [
              styles.toggleButton,
              {
                backgroundColor:
                  viewMode === mode ? colors.primary : "transparent",
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <Text
              className="text-sm font-semibold"
              style={{
                color: viewMode === mode ? "#FFFFFF" : colors.muted,
              }}
            >
              {mode === "chart" ? "차트" : "목록"}
            </Text>
          </Pressable>
        ))}
      </View>

      <View
        className="rounded-2xl p-5 border mb-4"
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.border,
        }}
      >
        <Text className="text-sm text-muted mb-1">사람들 금리 예상</Text>
        {crowdSummary.totalPredictions > 0 ? (
          <>
            <View className="flex-row justify-between mb-4">
              <View>
                <Text className="text-2xl font-bold text-foreground">
                  {crowdSummary.totalPredictions}건
                </Text>
                <Text className="text-xs text-muted mt-1">누적 예측 수</Text>
              </View>
              <View className="items-end">
                <Text className="text-xl font-bold" style={{ color: colors.primary }}>
                  {crowdSummary.averagePredicted25bpRate?.toFixed(2)}%
                </Text>
                <Text className="text-xs text-muted mt-1">평균 25bp 예상금리</Text>
              </View>
            </View>
            <Text className="text-xs text-muted mb-4">
              최근 입력:{" "}
              {crowdSummary.latestSubmittedAt
                ? crowdSummary.latestSubmittedAt.replace("T", " ").slice(0, 16)
                : "-"}
              {" · "}결과 입력 {crowdSummary.resultLabeledCount}건
            </Text>

            <View className="mb-4">
              <Text className="text-xs text-muted mb-2">상위 예상 금리 분포</Text>
              {crowdBuckets.map((bucket) => (
                <View key={`bucket-${bucket.rate}`} className="mb-2">
                  <View className="flex-row justify-between mb-1">
                    <Text className="text-xs font-semibold text-foreground">
                      {bucket.rate.toFixed(2)}%
                    </Text>
                    <Text className="text-xs text-muted">
                      {bucket.count}명 ({Math.round(bucket.share * 100)}%)
                    </Text>
                  </View>
                  <View
                    className="h-2 rounded-full"
                    style={{ backgroundColor: colors.primary + "18" }}
                  >
                    <View
                      className="h-2 rounded-full"
                      style={{
                        width: `${Math.max(8, Math.round(bucket.share * 100))}%`,
                        backgroundColor: colors.primary,
                      }}
                    />
                  </View>
                </View>
              ))}
            </View>

            {recentCrowdPredictions.length > 0 && (
              <View>
                <Text className="text-xs text-muted mb-2">최근 제출</Text>
                {recentCrowdPredictions.map((prediction) => (
                  <CrowdPredictionRow
                    key={prediction.id}
                    prediction={prediction}
                    primaryColor={colors.primary}
                    mutedColor={colors.muted}
                    borderColor={colors.border}
                  />
                ))}
              </View>
            )}
          </>
        ) : (
          <View
            className="rounded-xl px-3 py-3"
            style={{ backgroundColor: colors.primary + "10" }}
          >
            <Text className="text-sm" style={{ color: colors.primary }}>
              아직 시트에 사람들 예측 데이터가 없습니다. Google Sheets에 값을 입력하면 자동 반영됩니다.
            </Text>
          </View>
        )}
      </View>

      {viewMode === "chart" ? (
        <ScrollView
          className="flex-1"
          contentContainerStyle={{ paddingBottom: 20 }}
          showsVerticalScrollIndicator={false}
        >
          {/* 차트 */}
          <View
            className="rounded-2xl p-4 border mb-4"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-3">금통위 기준금리 변동 이력 (회의 기준)</Text>
            {renderChart()}
            <View className="flex-row justify-between mt-2 px-1">
              <Text className="text-xs font-semibold" style={{ color: colors.primary }}>
                ● 기준금리
              </Text>
              <Text className="text-xs text-muted">최신 {currentHistoryRate}</Text>
            </View>
          </View>

          {/* 요약 통계 */}
          <View
            className="rounded-2xl p-4 border mb-4"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-2">
              KR 한국 기준금리 vs {COMPARISON_INDICATOR_LABEL}
            </Text>
            <View className="flex-row justify-center gap-4 mb-2">
              <View className="flex-row items-center">
                <View
                  style={{
                    width: 18,
                    height: 2.4,
                    marginRight: 6,
                    backgroundColor: colors.primary,
                  }}
                />
                <Text className="text-xs text-foreground">KR 한국 기준금리</Text>
              </View>
              <View className="flex-row items-center">
                <View
                  style={{
                    width: 18,
                    height: 0,
                    marginRight: 6,
                    borderTopWidth: 2.2,
                    borderColor: colors.error,
                    borderStyle: "dashed",
                  }}
                />
                <Text className="text-xs text-foreground">{COMPARISON_INDICATOR_LABEL}</Text>
              </View>
            </View>

            {policyVsIndicatorData.length > 1 ? (
              <PolicyIndicatorCompareChart
                data={policyVsIndicatorData}
                width={chartWidth}
                height={230}
                policyColor={colors.primary}
                indicatorColor={colors.error}
                gridColor={colors.border}
                mutedColor={colors.muted}
                leftAxisLabel="KR 한국 기준금리"
                rightAxisLabel={COMPARISON_INDICATOR_LABEL}
              />
            ) : (
              <Text className="text-xs text-muted">
                비교할 데이터가 아직 부족합니다. 지표 시계열 동기화를 확인해 주세요.
              </Text>
            )}
          </View>

          <View
            className="rounded-2xl p-5 border"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-3">변동 통계</Text>
            <View className="flex-row justify-between">
              <View className="items-center flex-1">
                <Text className="text-lg font-bold" style={{ color: colors.error }}>
                  {historyData.filter((r) => r.direction === "up").length}회
                </Text>
                <Text className="text-xs text-muted mt-1">인상</Text>
              </View>
              <View className="items-center flex-1">
                <Text className="text-lg font-bold" style={{ color: colors.success }}>
                  {historyData.filter((r) => r.direction === "down").length}회
                </Text>
                <Text className="text-xs text-muted mt-1">인하</Text>
              </View>
              <View className="items-center flex-1">
                <Text className="text-lg font-bold text-foreground">{currentHistoryRate}</Text>
                <Text className="text-xs text-muted mt-1">{isLoading ? "동기화 중" : "현재"}</Text>
              </View>
            </View>
            <Text className="text-xs text-muted mt-3">
              최대 인상 {maxHikeBp}bp · 최대 인하 {maxCutBp}bp
            </Text>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          style={{ flex: 1 }}
          data={reversedHistory}
          keyExtractor={(item) => item.date}
          renderItem={renderListItem}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 20 }}
        />
      )}
    </ScreenContainer>
  );
}

function CrowdPredictionRow({
  prediction,
  primaryColor,
  mutedColor,
  borderColor,
}: {
  prediction: CrowdPrediction;
  primaryColor: string;
  mutedColor: string;
  borderColor: string;
}) {
  const preview = prediction.indicators.slice(0, 4).map(getIndicatorLabel);
  const extraCount = Math.max(0, prediction.indicators.length - preview.length);
  const indicatorText =
    preview.length > 0
      ? `${preview.join(", ")}${extraCount > 0 ? ` 외 ${extraCount}개` : ""}`
      : "지표 미입력";
  const submittedAtText = prediction.submittedAt
    ? prediction.submittedAt.replace("T", " ").slice(0, 16)
    : "시간 미입력";

  return (
    <View className="py-3 border-b" style={{ borderBottomColor: borderColor }}>
      <View className="flex-row justify-between items-center mb-1">
        <Text className="text-sm font-semibold text-foreground">{prediction.participant}</Text>
        <Text className="text-sm font-bold" style={{ color: primaryColor }}>
          {prediction.predicted25bpRate.toFixed(2)}%
        </Text>
      </View>
      <Text className="text-xs mb-1" style={{ color: mutedColor }}>
        {indicatorText}
      </Text>
      <View className="flex-row justify-between items-center">
        <Text className="text-xs" style={{ color: mutedColor }}>
          {submittedAtText}
        </Text>
        <Text className="text-xs" style={{ color: mutedColor }}>
          결과: {prediction.resultLabel ?? "미입력"}
        </Text>
      </View>
    </View>
  );
}

function buildPolicyIndicatorSeries(
  policyHistory: RateRecord[],
  indicatorSeries: Array<{ date: string; indicatorValue: number }>,
  windowDays: number
): ComparisonPoint[] {
  if (policyHistory.length === 0 || indicatorSeries.length === 0) return [];

  const sortedPolicy = [...policyHistory].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const sortedIndicator = [...indicatorSeries].sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  let filteredIndicator = sortedIndicator;
  if (windowDays > 0 && sortedIndicator.length > 0) {
    const latest = new Date(sortedIndicator[sortedIndicator.length - 1].date);
    if (!Number.isNaN(latest.getTime())) {
      latest.setDate(latest.getDate() - windowDays);
      const cutoff = latest.toISOString().slice(0, 10);
      filteredIndicator = sortedIndicator.filter((row) => row.date >= cutoff);
    }
  }

  // Use monthly snapshots so the comparison chart stays readable.
  const monthlyMap = new Map<string, { date: string; indicatorValue: number }>();
  filteredIndicator.forEach((row) => {
    const monthKey = row.date.slice(0, 7);
    monthlyMap.set(monthKey, row);
  });
  const monthlyIndicator = [...monthlyMap.values()].sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  let policyIndex = 0;
  const result: ComparisonPoint[] = [];

  monthlyIndicator.forEach((row) => {
    while (
      policyIndex + 1 < sortedPolicy.length &&
      sortedPolicy[policyIndex + 1].date <= row.date
    ) {
      policyIndex += 1;
    }

    if (sortedPolicy[0].date > row.date) return;

    result.push({
      date: row.date,
      policyRate: sortedPolicy[policyIndex].rate,
      indicatorValue: row.indicatorValue,
    });
  });

  return result;
}

function formatMonthLabel(date: string): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date.slice(0, 7);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${months[parsed.getMonth()]} ${parsed.getFullYear()}`;
}

function makeStepPoints(points: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  return points.flatMap((point, index) => {
    if (index === 0) return [point];
    const prev = points[index - 1];
    return [{ x: point.x, y: prev.y }, point];
  });
}

function PolicyIndicatorCompareChart({
  data,
  width,
  height,
  policyColor,
  indicatorColor,
  gridColor,
  mutedColor,
  leftAxisLabel,
  rightAxisLabel,
}: {
  data: ComparisonPoint[];
  width: number;
  height: number;
  policyColor: string;
  indicatorColor: string;
  gridColor: string;
  mutedColor: string;
  leftAxisLabel: string;
  rightAxisLabel: string;
}) {
  if (data.length < 2) return null;

  const padding = { top: 24, bottom: 28, left: 42, right: 42 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const policyValues = data.map((row) => row.policyRate);
  const indicatorValues = data.map((row) => row.indicatorValue);
  const policyMinRaw = Math.min(...policyValues);
  const policyMaxRaw = Math.max(...policyValues);
  const indicatorMinRaw = Math.min(...indicatorValues);
  const indicatorMaxRaw = Math.max(...indicatorValues);

  const policyRangeRaw = policyMaxRaw - policyMinRaw;
  const indicatorRangeRaw = indicatorMaxRaw - indicatorMinRaw;
  const policyPad = Math.max(0.08, policyRangeRaw * 0.12 || 0.18);
  const indicatorPad = Math.max(0.08, indicatorRangeRaw * 0.12 || 0.18);

  const policyMin = policyMinRaw - policyPad;
  const policyMax = policyMaxRaw + policyPad;
  const indicatorMin = indicatorMinRaw - indicatorPad;
  const indicatorMax = indicatorMaxRaw + indicatorPad;
  const policyRange = policyMax - policyMin || 1;
  const indicatorRange = indicatorMax - indicatorMin || 1;

  const toX = (index: number) =>
    padding.left + (index / (data.length - 1)) * chartWidth;
  const toPolicyY = (value: number) =>
    padding.top + (1 - (value - policyMin) / policyRange) * chartHeight;
  const toIndicatorY = (value: number) =>
    padding.top + (1 - (value - indicatorMin) / indicatorRange) * chartHeight;

  const policyPoints = data.map((row, index) => ({
    x: toX(index),
    y: toPolicyY(row.policyRate),
  }));
  const indicatorPoints = data.map((row, index) => ({
    x: toX(index),
    y: toIndicatorY(row.indicatorValue),
  }));
  const policyStepPoints = makeStepPoints(policyPoints);

  const policyPolyline = policyStepPoints.map((point) => `${point.x},${point.y}`).join(" ");
  const indicatorPolyline = indicatorPoints.map((point) => `${point.x},${point.y}`).join(" ");

  const yTickCount = 5;
  const yTicks = Array.from({ length: yTickCount }, (_, index) => {
    return index / (yTickCount - 1);
  });

  const xLabelIndices = Array.from(
    new Set([
      0,
      Math.floor((data.length - 1) * 0.25),
      Math.floor((data.length - 1) * 0.5),
      Math.floor((data.length - 1) * 0.75),
      data.length - 1,
    ])
  );

  const policyLatest = policyPoints[policyPoints.length - 1];
  const indicatorLatest = indicatorPoints[indicatorPoints.length - 1];
  const midY = padding.top + chartHeight / 2;

  return (
    <Svg width={width} height={height}>
      {yTicks.map((ratio, index) => {
        const y = padding.top + ratio * chartHeight;
        const policyTick = policyMax - ratio * policyRange;
        const indicatorTick = indicatorMax - ratio * indicatorRange;
        return (
          <React.Fragment key={`grid-${index}`}>
            <Line
              x1={padding.left}
              y1={y}
              x2={width - padding.right}
              y2={y}
              stroke={gridColor}
              strokeWidth={0.6}
              strokeDasharray="4,4"
            />
            <SvgText
              x={padding.left - 6}
              y={y + 3}
              textAnchor="end"
              fontSize={9}
              fill={policyColor}
            >
              {policyTick.toFixed(1)}
            </SvgText>
            <SvgText
              x={width - padding.right + 6}
              y={y + 3}
              textAnchor="start"
              fontSize={9}
              fill={indicatorColor}
            >
              {indicatorTick.toFixed(1)}
            </SvgText>
          </React.Fragment>
        );
      })}

      <Polyline
        points={policyPolyline}
        fill="none"
        stroke={policyColor}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Polyline
        points={indicatorPolyline}
        fill="none"
        stroke={indicatorColor}
        strokeWidth={2.2}
        strokeDasharray="6,6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <Circle cx={policyLatest.x} cy={policyLatest.y} r={3.8} fill={policyColor} />
      <Circle cx={indicatorLatest.x} cy={indicatorLatest.y} r={3.8} fill={indicatorColor} />

      <SvgText
        x={12}
        y={midY}
        textAnchor="middle"
        fontSize={10}
        fill={policyColor}
        transform={`rotate(-90 12 ${midY})`}
      >
        {leftAxisLabel}
      </SvgText>
      <SvgText
        x={width - 12}
        y={midY}
        textAnchor="middle"
        fontSize={10}
        fill={indicatorColor}
        transform={`rotate(90 ${width - 12} ${midY})`}
      >
        {rightAxisLabel}
      </SvgText>

      {xLabelIndices.map((index) => {
        const x = toX(index);
        return (
          <SvgText
            key={`x-${index}`}
            x={x}
            y={height - 8}
            textAnchor="middle"
            fontSize={9}
            fill={mutedColor}
          >
            {formatMonthLabel(data[index].date)}
          </SvgText>
        );
      })}
    </Svg>
  );
}

const styles = StyleSheet.create({
  toggleButton: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 8,
  },
});
