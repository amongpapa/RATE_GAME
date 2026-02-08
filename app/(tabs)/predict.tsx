import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Polyline,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import * as Haptics from "expo-haptics";
import { ScreenContainer } from "@/components/screen-container";
import { useGame } from "@/lib/game-context";
import {
  type IndicatorRatePoint,
  getDataLastSyncedAt,
  getIndicatorRateCorrelation,
  getIndicatorRateSeries,
  findCombinationByIndicators,
  getCurrentRate,
  getDaysUntilNextMeeting,
  getDirectionEmoji,
  getDirectionLabel,
  getIndicatorLabel,
  getIndicatorUniverse,
  getNextMeeting,
  inferDirectionByRates,
  useRateGameDataSync,
} from "@/lib/rate-data";
import { useColors } from "@/hooks/use-colors";

const MAX_SELECTED = 8;
const MIN_SELECTED = 2;
const CHART_WINDOW = 365;
const CORRELATION_WINDOW = 240;

export default function PredictScreen() {
  const colors = useColors();
  const { currentPrediction, submitPrediction } = useGame();
  const syncVersion = useRateGameDataSync();
  const { width: screenWidth } = useWindowDimensions();

  const nextMeeting = getNextMeeting();
  const daysUntil = getDaysUntilNextMeeting();
  const currentRate = getCurrentRate() + syncVersion * 0;

  const dataVersion = getDataLastSyncedAt();
  const indicatorUniverse = useMemo(() => {
    return getIndicatorUniverse();
  }, [dataVersion]);
  const defaultSelection = useMemo(() => {
    return indicatorUniverse.slice(0, MIN_SELECTED);
  }, [indicatorUniverse]);

  const [selectedIndicators, setSelectedIndicators] = useState<string[]>([]);
  const [lastClickedIndicator, setLastClickedIndicator] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    if (currentPrediction?.selectedIndicators?.length) {
      const validSelection = currentPrediction.selectedIndicators.filter((indicator) =>
        indicatorUniverse.includes(indicator)
      );

      if (validSelection.length >= MIN_SELECTED) {
        setSelectedIndicators(validSelection);
        setLastClickedIndicator(validSelection[validSelection.length - 1] ?? null);
        return;
      }

      setLastClickedIndicator(
        validSelection[validSelection.length - 1] ?? null
      );
    }

    if (defaultSelection.length >= MIN_SELECTED) {
      setSelectedIndicators(defaultSelection);
      setLastClickedIndicator(defaultSelection[defaultSelection.length - 1] ?? null);
    }
  }, [currentPrediction, defaultSelection, indicatorUniverse]);

  const selectedCount = selectedIndicators.length;
  const selectedCombination = useMemo(() => {
    return findCombinationByIndicators(selectedIndicators);
  }, [selectedIndicators, dataVersion]);

  const inferredDirection = useMemo(() => {
    if (!selectedCombination) return "hold";
    return inferDirectionByRates(currentRate, selectedCombination.predicted25bpRate);
  }, [currentRate, selectedCombination]);

  const focusIndicator = useMemo(() => {
    if (lastClickedIndicator) return lastClickedIndicator;
    if (selectedIndicators.length > 0) {
      return selectedIndicators[selectedIndicators.length - 1];
    }
    return indicatorUniverse[0] ?? null;
  }, [indicatorUniverse, lastClickedIndicator, selectedIndicators]);

  const indicatorRateSeries = useMemo(() => {
    if (!focusIndicator) return [];
    return getIndicatorRateSeries(focusIndicator, CHART_WINDOW + syncVersion * 0);
  }, [focusIndicator, syncVersion]);

  const indicatorCorrelation = useMemo(() => {
    if (!focusIndicator) return null;
    return getIndicatorRateCorrelation(
      focusIndicator,
      CORRELATION_WINDOW + syncVersion * 0
    );
  }, [focusIndicator, syncVersion]);

  const indicatorChartWidth = Math.min(screenWidth - 56, 360);

  const toggleIndicator = useCallback((indicator: string) => {
    setLastClickedIndicator(indicator);
    setSelectedIndicators((current) => {
      const exists = current.includes(indicator);
      if (exists) {
        return current.filter((value) => value !== indicator);
      }
      if (current.length >= MAX_SELECTED) return current;
      return [...current, indicator];
    });

    if (Platform.OS !== "web") {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!nextMeeting || !selectedCombination) return;

    const changeAmount = Math.abs(
      Number((selectedCombination.predicted25bpRate - currentRate).toFixed(2))
    );

    setIsSubmitting(true);
    try {
      await submitPrediction({
        selectedIndicators,
        combinationKey: selectedCombination.key,
        probabilities: selectedCombination.probabilities,
        predictedRate: selectedCombination.predictedRate,
        predicted25bpRate: selectedCombination.predicted25bpRate,
        direction: inferredDirection,
        changeAmount,
      });

      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 2200);
    } catch (error) {
      console.error("Failed to submit prediction:", error);
    } finally {
      setIsSubmitting(false);
    }
  }, [currentRate, inferredDirection, nextMeeting, selectedCombination, selectedIndicators, submitPrediction]);

  if (!nextMeeting) {
    return (
      <ScreenContainer className="px-5 pt-2">
        <View className="flex-1 items-center justify-center">
          <Text className="text-xl font-bold text-foreground mb-2">예정된 회의가 없습니다</Text>
          <Text className="text-muted text-center">
            다음 금통위 회의 일정이 등록되면{"\n"}예측할 수 있습니다.
          </Text>
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer className="px-5 pt-2">
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <View className="mb-5">
          <Text className="text-2xl font-bold text-foreground">지표 조합 예측</Text>
          <Text className="text-sm text-muted mt-1">
            {nextMeeting.label} ({nextMeeting.date}) · D-{daysUntil}
          </Text>
        </View>

        <View
          className="rounded-2xl p-5 mb-6 border items-center"
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
          }}
        >
          <Text className="text-sm text-muted mb-2">현재 금리</Text>
          <Text className="text-4xl font-bold text-foreground">{currentRate.toFixed(2)}%</Text>
        </View>

        <Text className="text-sm font-semibold text-foreground mb-3">경제지표 선택</Text>
        <View className="flex-row flex-wrap gap-2 mb-3">
          {indicatorUniverse.map((indicator) => {
            const selected = selectedIndicators.includes(indicator);
            return (
              <Pressable
                key={indicator}
                onPress={() => toggleIndicator(indicator)}
                style={({ pressed }) => [
                  styles.indicatorChip,
                  {
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.primary + "18" : colors.surface,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <Text
                  className="text-sm font-medium"
                  style={{
                    color: selected ? colors.primary : colors.foreground,
                  }}
                >
                  {getIndicatorLabel(indicator)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text className="text-xs text-muted mb-6">
          선택 개수: {selectedCount}개 (최소 {MIN_SELECTED}개, 최대 {MAX_SELECTED}개)
        </Text>

        {selectedCombination ? (
          <View
            className="rounded-2xl p-5 mb-6 border"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-2">조합 기반 예측 결과</Text>
            <Text className="text-lg font-bold text-foreground mb-3">
              {getDirectionEmoji(inferredDirection)} {getDirectionLabel(inferredDirection)} ·{" "}
              {selectedCombination.predicted25bpRate.toFixed(2)}%
            </Text>

            <View className="gap-2 mb-4">
              <ProbRow
                label="인하"
                value={selectedCombination.probabilities.down}
                color={colors.success}
                backgroundColor={colors.success + "1F"}
              />
              <ProbRow
                label="동결"
                value={selectedCombination.probabilities.hold}
                color={colors.warning}
                backgroundColor={colors.warning + "1F"}
              />
              <ProbRow
                label="인상"
                value={selectedCombination.probabilities.up}
                color={colors.error}
                backgroundColor={colors.error + "1F"}
              />
            </View>

            <View className="flex-row justify-between">
              <View>
                <Text className="text-xs text-muted">연속 예측 금리</Text>
                <Text className="text-base font-semibold text-foreground">
                  {selectedCombination.predictedRate.toFixed(3)}%
                </Text>
              </View>
              <View className="items-end">
                <Text className="text-xs text-muted">25bp 예상금리</Text>
                <Text className="text-base font-semibold text-foreground">
                  {selectedCombination.predicted25bpRate.toFixed(2)}%
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View
            className="rounded-2xl p-4 mb-6"
            style={{ backgroundColor: colors.warning + "14" }}
          >
            <Text className="text-sm" style={{ color: colors.warning }}>
              {selectedCount < MIN_SELECTED
                ? `지표를 ${MIN_SELECTED}개 이상 선택하세요.`
                : "해당 조합의 예측 결과를 찾지 못했습니다."}
            </Text>
          </View>
        )}

        {showSuccess && (
          <View
            className="rounded-2xl p-4 mb-4 items-center"
            style={{ backgroundColor: colors.success + "20" }}
          >
            <Text className="text-base font-bold" style={{ color: colors.success }}>
              조합 예측이 등록되었습니다!
            </Text>
          </View>
        )}

        {currentPrediction && !showSuccess && (
          <View
            className="rounded-2xl p-4 mb-4 items-center"
            style={{ backgroundColor: colors.primary + "10" }}
          >
            <Text className="text-sm" style={{ color: colors.primary }}>
              기존 예측이 있습니다. 새 조합으로 다시 확정하면 덮어씁니다.
            </Text>
          </View>
        )}

        <Pressable
          onPress={handleSubmit}
          disabled={!selectedCombination || selectedCount < MIN_SELECTED || isSubmitting}
          style={({ pressed }) => [
            styles.submitButton,
            {
              backgroundColor:
                !selectedCombination || selectedCount < MIN_SELECTED || isSubmitting
                  ? colors.muted + "40"
                  : colors.primary,
              opacity: pressed && selectedCombination ? 0.9 : 1,
              transform: [{ scale: pressed && selectedCombination ? 0.97 : 1 }],
            },
          ]}
        >
          <Text
            className="text-lg font-bold"
            style={{
              color:
                !selectedCombination || selectedCount < MIN_SELECTED || isSubmitting
                  ? colors.muted
                  : "#FFFFFF",
            }}
          >
            {isSubmitting ? "등록 중..." : currentPrediction ? "조합 예측 변경하기" : "조합 예측 확정하기"}
          </Text>
        </Pressable>

        {focusIndicator && indicatorRateSeries.length > 1 && (
          <View
            className="rounded-2xl p-5 mt-6 border"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-2">최근 클릭 지표 vs 기준금리 (과거 추이)</Text>
            <Text className="text-base font-semibold text-foreground mb-3">
              {getIndicatorLabel(focusIndicator)}
            </Text>

            <IndicatorVsRateChart
              data={indicatorRateSeries}
              width={indicatorChartWidth}
              height={170}
              indicatorColor={colors.primary}
              rateColor={colors.error}
              gridColor={colors.border}
              mutedColor={colors.muted}
            />

            <View className="flex-row justify-between mt-3">
              <Text className="text-xs" style={{ color: colors.primary }}>
                ● {getIndicatorLabel(focusIndicator)}
              </Text>
              <Text className="text-xs" style={{ color: colors.error }}>
                ● 기준금리
              </Text>
            </View>

            <Text className="text-sm font-semibold text-foreground mt-4">
              상관계수 (최근 {CORRELATION_WINDOW}개 관측치):{" "}
              {indicatorCorrelation === null ? "-" : indicatorCorrelation.toFixed(3)}
            </Text>
            <Text className="text-xs text-muted mt-1">
              {getCorrelationDescription(indicatorCorrelation)}
            </Text>
          </View>
        )}

        <View className="mt-6 px-1">
          <Text className="text-sm font-semibold text-foreground mb-2">게임 규칙</Text>
          <Text className="text-xs text-muted">· 2~8개 지표 조합을 선택해 예측을 제출합니다.</Text>
          <Text className="text-xs text-muted">· 예측값은 `indicator_combinations.csv`의 25bp 예상금리를 사용합니다.</Text>
          <Text className="text-xs text-muted">· 실제 발표 금리와 비교해 정답 여부를 판정합니다.</Text>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

function ProbRow({
  label,
  value,
  color,
  backgroundColor,
}: {
  label: string;
  value: number;
  color: string;
  backgroundColor: string;
}) {
  const percent = Math.max(0, Math.min(100, Math.round(value * 100)));

  return (
    <View className="flex-row items-center">
      <Text className="w-10 text-xs" style={{ color }}>
        {label}
      </Text>
      <View className="flex-1 h-2 rounded-full mx-2" style={{ backgroundColor }}>
        <View className="h-2 rounded-full" style={{ width: `${percent}%`, backgroundColor: color }} />
      </View>
      <Text className="w-12 text-right text-xs font-semibold" style={{ color }}>
        {percent}%
      </Text>
    </View>
  );
}

function getCorrelationDescription(correlation: number | null): string {
  if (correlation === null) {
    return "상관계수를 계산할 데이터가 아직 부족합니다.";
  }

  const absCorr = Math.abs(correlation);
  const direction =
    correlation > 0
      ? "같이 움직이는 경향"
      : correlation < 0
      ? "반대로 움직이는 경향"
      : "선형 관계가 거의 없는 상태";

  let strength = "매우 약한";
  if (absCorr >= 0.7) strength = "강한";
  else if (absCorr >= 0.4) strength = "중간 수준의";
  else if (absCorr >= 0.2) strength = "약한";

  if (correlation === 0) {
    return "두 시계열의 선형 상관은 거의 없습니다. (상관관계는 인과관계를 의미하지 않습니다)";
  }

  return `${strength} ${direction}을 보입니다. (상관관계는 인과관계를 의미하지 않습니다)`;
}

function normalizeSeries(values: number[]): number[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  if (range <= 1e-12) {
    return values.map(() => 0.5);
  }
  return values.map((value) => (value - min) / range);
}

function IndicatorVsRateChart({
  data,
  width,
  height,
  indicatorColor,
  rateColor,
  gridColor,
  mutedColor,
}: {
  data: IndicatorRatePoint[];
  width: number;
  height: number;
  indicatorColor: string;
  rateColor: string;
  gridColor: string;
  mutedColor: string;
}) {
  if (data.length < 2) return null;

  const padding = { top: 10, bottom: 26, left: 8, right: 8 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const baselineY = height - padding.bottom;

  const indicatorNorm = normalizeSeries(data.map((row) => row.indicatorValue));
  const rateNorm = normalizeSeries(data.map((row) => row.rate));

  const toPoints = (normalizedValues: number[]) =>
    normalizedValues.map((value, index) => {
      const x = padding.left + (index / (normalizedValues.length - 1)) * chartWidth;
      const y = padding.top + (1 - value) * chartHeight;
      return { x, y };
    });

  const toPolyline = (points: Array<{ x: number; y: number }>) =>
    points.map((point) => `${point.x},${point.y}`).join(" ");

  const toAreaPath = (points: Array<{ x: number; y: number }>) =>
    [
      `M ${points[0].x} ${baselineY}`,
      `L ${points[0].x} ${points[0].y}`,
      ...points.slice(1).map((point) => `L ${point.x} ${point.y}`),
      `L ${points[points.length - 1].x} ${baselineY}`,
      "Z",
    ].join(" ");

  const indicatorPoints = toPoints(indicatorNorm);
  const ratePoints = toPoints(rateNorm);
  const indicatorPolyline = toPolyline(indicatorPoints);
  const ratePolyline = toPolyline(ratePoints);

  const xLabelIndices = Array.from(
    new Set([0, Math.floor((data.length - 1) / 2), data.length - 1])
  );
  const gridYCount = 3;
  const gridYs = Array.from({ length: gridYCount }, (_, index) => {
    return padding.top + (index / (gridYCount - 1)) * chartHeight;
  });
  const indicatorGradientId = `predictIndicator-${Math.round(width)}-${Math.round(height)}`;
  const rateGradientId = `predictRate-${Math.round(width)}-${Math.round(height)}`;
  const indicatorLatest = indicatorPoints[indicatorPoints.length - 1];
  const rateLatest = ratePoints[ratePoints.length - 1];

  return (
    <View>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={indicatorGradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={indicatorColor} stopOpacity={0.2} />
            <Stop offset="100%" stopColor={indicatorColor} stopOpacity={0.02} />
          </LinearGradient>
          <LinearGradient id={rateGradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={rateColor} stopOpacity={0.14} />
            <Stop offset="100%" stopColor={rateColor} stopOpacity={0.02} />
          </LinearGradient>
        </Defs>

        {gridYs.map((y, index) => (
          <Line
            key={`grid-${index}`}
            x1={padding.left}
            y1={y}
            x2={width - padding.right}
            y2={y}
            stroke={gridColor}
            strokeWidth={0.5}
            strokeDasharray="4,4"
          />
        ))}

        <Path d={toAreaPath(ratePoints)} fill={`url(#${rateGradientId})`} />
        <Path d={toAreaPath(indicatorPoints)} fill={`url(#${indicatorGradientId})`} />

        <Polyline
          points={indicatorPolyline}
          fill="none"
          stroke={indicatorColor + "35"}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Polyline
          points={ratePolyline}
          fill="none"
          stroke={rateColor + "35"}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <Polyline
          points={indicatorPolyline}
          fill="none"
          stroke={indicatorColor}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Polyline
          points={ratePolyline}
          fill="none"
          stroke={rateColor}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <Circle cx={indicatorLatest.x} cy={indicatorLatest.y} r={6} fill={indicatorColor + "2F"} />
        <Circle cx={indicatorLatest.x} cy={indicatorLatest.y} r={3.2} fill={indicatorColor} />
        <Circle cx={rateLatest.x} cy={rateLatest.y} r={6} fill={rateColor + "2F"} />
        <Circle cx={rateLatest.x} cy={rateLatest.y} r={3.2} fill={rateColor} />

        {xLabelIndices.map((idx) => {
          const x = padding.left + (idx / (data.length - 1)) * chartWidth;
          return (
            <SvgText
              key={`x-${idx}`}
              x={x}
              y={height - 6}
              textAnchor="middle"
              fontSize={9}
              fill={mutedColor}
            >
              {data[idx].date.slice(0, 7)}
            </SvgText>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  indicatorChip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.2,
  },
  submitButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
    borderRadius: 16,
  },
});
