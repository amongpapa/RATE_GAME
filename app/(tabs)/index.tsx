import { ScrollView, Text, View, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { ScreenContainer } from "@/components/screen-container";
import { MiniChart } from "@/components/mini-chart";
import { useGame } from "@/lib/game-context";
import {
  getBaselineScenario,
  getCurrentRate,
  getDataLastSyncedAt,
  getRecentHistory,
  getNextMeeting,
  getDaysUntilNextMeeting,
  getDirectionLabel,
  getDirectionEmoji,
  getIndicatorLabel,
  useRateGameDataSync,
} from "@/lib/rate-data";
import { useColors } from "@/hooks/use-colors";

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const { gameData, currentPrediction } = useGame();
  const syncVersion = useRateGameDataSync();
  const { width: screenWidth } = useWindowDimensions();

  const currentRate = getCurrentRate() + syncVersion * 0;
  const recentHistory = getRecentHistory(60);
  const nextMeeting = getNextMeeting();
  const daysUntil = getDaysUntilNextMeeting();
  const baselineScenario = getBaselineScenario();
  const lastSyncedAt = getDataLastSyncedAt();
  const miniChartWidth = Math.max(220, Math.min(screenWidth - 56, 360));

  const lastChange = recentHistory[recentHistory.length - 1];

  return (
    <ScreenContainer className="px-5 pt-2">
      <ScrollView
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 헤더 */}
        <View className="mb-6">
          <Text className="text-sm text-muted mb-1">금리 예측 게임 데이터</Text>
          <View className="flex-row items-end gap-3">
            <Text className="text-5xl font-bold text-foreground">
              {currentRate.toFixed(2)}
              <Text className="text-2xl text-muted">%</Text>
            </Text>
            {lastChange && (
              <View
                className="px-2 py-1 rounded-md mb-2"
                style={{
                  backgroundColor:
                    lastChange.direction === "down"
                      ? colors.success + "20"
                      : lastChange.direction === "up"
                      ? colors.error + "20"
                      : colors.warning + "20",
                }}
              >
                <Text
                  className="text-sm font-semibold"
                  style={{
                    color:
                      lastChange.direction === "down"
                        ? colors.success
                        : lastChange.direction === "up"
                        ? colors.error
                        : colors.warning,
                  }}
                >
                  {getDirectionEmoji(lastChange.direction)}{" "}
                  {lastChange.change > 0 ? "+" : ""}
                  {lastChange.change.toFixed(3)}%p
                </Text>
              </View>
            )}
          </View>
          {lastSyncedAt && (
            <Text className="text-xs text-muted mt-2">
              Google Drive 동기화: {lastSyncedAt.slice(0, 16).replace("T", " ")}
            </Text>
          )}
        </View>

        {/* 다음 금통위 카운트다운 카드 */}
        {nextMeeting && (
          <Pressable
            onPress={() => router.push("/(tabs)/predict")}
            style={({ pressed }) => [
              styles.card,
              {
                backgroundColor: colors.primary,
                opacity: pressed ? 0.9 : 1,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              },
            ]}
          >
            <View className="flex-row justify-between items-center">
              <View>
                <Text className="text-white/80 text-sm mb-1">
                  다음 금통위 회의
                </Text>
                <Text className="text-white text-lg font-bold">
                  {nextMeeting.label}
                </Text>
                <Text className="text-white/70 text-sm mt-1">
                  {nextMeeting.date}
                </Text>
              </View>
              <View className="items-center">
                <Text className="text-white text-4xl font-bold">
                  D-{daysUntil}
                </Text>
                <Text className="text-white/80 text-xs mt-1">
                  {currentPrediction ? "예측 완료" : "예측하기 →"}
                </Text>
              </View>
            </View>
          </Pressable>
        )}

        {/* 전체 지표 시나리오 컨센서스 */}
        {baselineScenario && (
          <View
            className="rounded-2xl p-5 mt-4 border"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-3">전체 지표 컨센서스</Text>
            <Text className="text-lg font-bold text-foreground mb-2">
              25bp 예상금리 {baselineScenario.predicted25bpRate.toFixed(2)}%
            </Text>
            <View className="flex-row justify-between">
              <Text className="text-xs" style={{ color: colors.success }}>
                인하 {(baselineScenario.probabilities.down * 100).toFixed(1)}%
              </Text>
              <Text className="text-xs" style={{ color: colors.warning }}>
                동결 {(baselineScenario.probabilities.hold * 100).toFixed(1)}%
              </Text>
              <Text className="text-xs" style={{ color: colors.error }}>
                인상 {(baselineScenario.probabilities.up * 100).toFixed(1)}%
              </Text>
            </View>
          </View>
        )}

        {/* 나의 예측 현황 카드 */}
        {currentPrediction && nextMeeting && (
          <View
            className="rounded-2xl p-5 mt-4 border"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-3">나의 예측</Text>
            <View className="flex-row items-center gap-3">
              <View
                className="w-12 h-12 rounded-full items-center justify-center"
                style={{
                  backgroundColor:
                    currentPrediction.direction === "up"
                      ? colors.error + "20"
                      : currentPrediction.direction === "down"
                      ? colors.success + "20"
                      : colors.warning + "20",
                }}
              >
                <Text
                  className="text-xl font-bold"
                  style={{
                    color:
                      currentPrediction.direction === "up"
                        ? colors.error
                        : currentPrediction.direction === "down"
                        ? colors.success
                        : colors.warning,
                  }}
                >
                  {getDirectionEmoji(currentPrediction.direction)}
                </Text>
              </View>
              <View>
                <Text className="text-lg font-bold text-foreground">
                  {currentPrediction.predicted25bpRate.toFixed(2)}% ({getDirectionLabel(currentPrediction.direction)})
                </Text>
                <Text className="text-sm text-muted">
                  {nextMeeting.label} · {currentPrediction.selectedIndicators.length}개 지표 조합
                </Text>
                <Text className="text-xs text-muted mt-1">
                  {currentPrediction.selectedIndicators
                    .map((indicator) => getIndicatorLabel(indicator))
                    .join(", ")}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* 금리 추이 미니 차트 */}
        <View
          className="rounded-2xl p-5 mt-4 border"
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
          }}
        >
          <Text className="text-sm text-muted mb-3">최근 금리 추이 (시계열)</Text>
          <MiniChart data={recentHistory} width={miniChartWidth} height={140} />
          <View className="flex-row justify-between mt-3">
            <Text className="text-xs text-muted">
              {recentHistory[0]?.date.slice(0, 7)}
            </Text>
            <Text className="text-xs text-muted">
              {recentHistory[recentHistory.length - 1]?.date.slice(0, 7)}
            </Text>
          </View>
        </View>

        {/* 게임 점수 요약 */}
        <View
          className="rounded-2xl p-5 mt-4 border"
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
          }}
        >
          <Text className="text-sm text-muted mb-4">나의 게임 현황</Text>
          <View className="flex-row justify-between">
            <View className="items-center flex-1">
              <Text className="text-2xl font-bold text-foreground">
                {gameData.totalScore}
              </Text>
              <Text className="text-xs text-muted mt-1">총 점수</Text>
            </View>
            <View
              className="w-px"
              style={{ backgroundColor: colors.border }}
            />
            <View className="items-center flex-1">
              <Text className="text-2xl font-bold text-foreground">
                {gameData.streak}
              </Text>
              <Text className="text-xs text-muted mt-1">연속 정답</Text>
            </View>
            <View
              className="w-px"
              style={{ backgroundColor: colors.border }}
            />
            <View className="items-center flex-1">
              <Text className="text-2xl font-bold text-foreground">
                {gameData.totalPredictions > 0
                  ? Math.round(
                      (gameData.correctPredictions / gameData.totalPredictions) *
                        100
                    )
                  : 0}
                %
              </Text>
              <Text className="text-xs text-muted mt-1">정확도</Text>
            </View>
          </View>
        </View>

        {/* 업적 뱃지 미리보기 */}
        {gameData.badges.length > 0 && (
          <View
            className="rounded-2xl p-5 mt-4 border"
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
            }}
          >
            <Text className="text-sm text-muted mb-3">획득한 업적</Text>
            <View className="flex-row flex-wrap gap-2">
              {gameData.badges.slice(0, 4).map((badge) => (
                <View
                  key={badge.id}
                  className="px-3 py-2 rounded-full"
                  style={{ backgroundColor: colors.primary + "15" }}
                >
                  <Text
                    className="text-sm font-medium"
                    style={{ color: colors.primary }}
                  >
                    {badge.name}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    padding: 20,
  },
});
