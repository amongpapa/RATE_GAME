import React from "react";
import { ScrollView, Text, View, StyleSheet } from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useGame } from "@/lib/game-context";
import { useColors } from "@/hooks/use-colors";

const BADGE_ICONS: Record<string, string> = {
  star: "\u2B50",
  fire: "\uD83D\uDD25",
  trophy: "\uD83C\uDFC6",
  medal: "\uD83C\uDFC5",
  chart: "\uD83D\uDCC8",
  target: "\uD83C\uDFAF",
};

const ALL_BADGES = [
  {
    id: "first_prediction",
    name: "\uCCAB \uC608\uCE21",
    description: "\uCCAB \uBC88\uC9F8 \uAE08\uB9AC \uC608\uCE21\uC744 \uC644\uB8CC\uD588\uC2B5\uB2C8\uB2E4",
    icon: "star",
  },
  {
    id: "streak_3",
    name: "3\uC5F0\uC18D \uC815\uB2F5",
    description: "3\uD68C \uC5F0\uC18D \uC815\uB2F5\uC744 \uB2EC\uC131\uD588\uC2B5\uB2C8\uB2E4",
    icon: "fire",
  },
  {
    id: "streak_5",
    name: "5\uC5F0\uC18D \uC815\uB2F5",
    description: "5\uD68C \uC5F0\uC18D \uC815\uB2F5\uC744 \uB2EC\uC131\uD588\uC2B5\uB2C8\uB2E4",
    icon: "trophy",
  },
  {
    id: "score_100",
    name: "100\uC810 \uB2EC\uC131",
    description: "\uCD1D 100\uC810\uC744 \uB2EC\uC131\uD588\uC2B5\uB2C8\uB2E4",
    icon: "medal",
  },
  {
    id: "predictions_10",
    name: "\uC608\uCE21 \uB9C8\uC2A4\uD130",
    description: "10\uD68C \uC774\uC0C1 \uC608\uCE21\uC5D0 \uCC38\uC5EC\uD588\uC2B5\uB2C8\uB2E4",
    icon: "chart",
  },
  {
    id: "accuracy_80",
    name: "\uC815\uD655\uB3C4 80%",
    description: "\uC608\uCE21 \uC815\uD655\uB3C4 80% \uC774\uC0C1\uC744 \uB2EC\uC131\uD588\uC2B5\uB2C8\uB2E4",
    icon: "target",
  },
];

export default function StatsScreen() {
  const colors = useColors();
  const { gameData } = useGame();

  const accuracy =
    gameData.totalPredictions > 0
      ? Math.round(
          (gameData.correctPredictions / gameData.totalPredictions) * 100
        )
      : 0;

  // 예측 방향별 통계 계산
  const directionStats = {
    up: gameData.predictions.filter((p) => p.direction === "up"),
    hold: gameData.predictions.filter((p) => p.direction === "hold"),
    down: gameData.predictions.filter((p) => p.direction === "down"),
  };

  const directionCorrect = {
    up: directionStats.up.filter((p) => p.result === "correct" || p.result === "partial").length,
    hold: directionStats.hold.filter((p) => p.result === "correct" || p.result === "partial").length,
    down: directionStats.down.filter((p) => p.result === "correct" || p.result === "partial").length,
  };

  return (
    <ScreenContainer className="px-5 pt-2">
      <ScrollView
        contentContainerStyle={{ paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 헤더 */}
        <View className="mb-6">
          <Text className="text-2xl font-bold text-foreground">나의 통계</Text>
          <Text className="text-sm text-muted mt-1">
            예측 성적 및 업적 현황
          </Text>
        </View>

        {/* 주요 통계 카드 */}
        <View
          className="rounded-2xl p-6 mb-4"
          style={{ backgroundColor: colors.primary }}
        >
          <Text className="text-white/80 text-sm mb-4">종합 성적</Text>
          <View className="flex-row justify-between">
            <View className="items-center flex-1">
              <Text className="text-3xl font-bold text-white">
                {gameData.totalScore}
              </Text>
              <Text className="text-white/70 text-xs mt-1">총 점수</Text>
            </View>
            <View className="items-center flex-1">
              <Text className="text-3xl font-bold text-white">
                {accuracy}%
              </Text>
              <Text className="text-white/70 text-xs mt-1">정확도</Text>
            </View>
            <View className="items-center flex-1">
              <Text className="text-3xl font-bold text-white">
                {gameData.bestStreak}
              </Text>
              <Text className="text-white/70 text-xs mt-1">최고 연속</Text>
            </View>
          </View>
        </View>

        {/* 상세 통계 */}
        <View
          className="rounded-2xl p-5 mb-4 border"
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
          }}
        >
          <Text className="text-sm text-muted mb-4">상세 통계</Text>
          <View className="gap-4">
            <StatRow
              label="총 예측 횟수"
              value={`${gameData.totalPredictions}회`}
              colors={colors}
            />
            <StatRow
              label="정답 횟수"
              value={`${gameData.correctPredictions}회`}
              colors={colors}
            />
            <StatRow
              label="현재 연속 정답"
              value={`${gameData.streak}회`}
              colors={colors}
            />
            <StatRow
              label="최고 연속 정답"
              value={`${gameData.bestStreak}회`}
              colors={colors}
            />
          </View>
        </View>

        {/* 방향별 통계 */}
        <View
          className="rounded-2xl p-5 mb-4 border"
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
          }}
        >
          <Text className="text-sm text-muted mb-4">방향별 예측 통계</Text>
          <View className="gap-3">
            <DirectionStatRow
              label="인상 ▲"
              total={directionStats.up.length}
              correct={directionCorrect.up}
              color={colors.error}
              bgColor={colors.error + "15"}
            />
            <DirectionStatRow
              label="동결 ━"
              total={directionStats.hold.length}
              correct={directionCorrect.hold}
              color={colors.warning}
              bgColor={colors.warning + "15"}
            />
            <DirectionStatRow
              label="인하 ▼"
              total={directionStats.down.length}
              correct={directionCorrect.down}
              color={colors.success}
              bgColor={colors.success + "15"}
            />
          </View>
        </View>

        {/* 업적 섹션 */}
        <View
          className="rounded-2xl p-5 border"
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.border,
          }}
        >
          <Text className="text-sm text-muted mb-4">업적</Text>
          <View className="gap-3">
            {ALL_BADGES.map((badge) => {
              const isUnlocked = gameData.badges.some(
                (b) => b.id === badge.id
              );
              return (
                <View
                  key={badge.id}
                  className="flex-row items-center p-3 rounded-xl"
                  style={{
                    backgroundColor: isUnlocked
                      ? colors.primary + "10"
                      : colors.background,
                    opacity: isUnlocked ? 1 : 0.5,
                  }}
                >
                  <View
                    className="w-10 h-10 rounded-full items-center justify-center mr-3"
                    style={{
                      backgroundColor: isUnlocked
                        ? colors.primary + "20"
                        : colors.muted + "20",
                    }}
                  >
                    <Text className="text-lg">
                      {isUnlocked
                        ? BADGE_ICONS[badge.icon] || "\u2B50"
                        : "\uD83D\uDD12"}
                    </Text>
                  </View>
                  <View className="flex-1">
                    <Text
                      className="text-sm font-semibold"
                      style={{
                        color: isUnlocked
                          ? colors.foreground
                          : colors.muted,
                      }}
                    >
                      {badge.name}
                    </Text>
                    <Text className="text-xs text-muted">
                      {badge.description}
                    </Text>
                  </View>
                  {isUnlocked && (
                    <Text className="text-xs" style={{ color: colors.success }}>
                      달성
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

function StatRow({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: ReturnType<typeof useColors>;
}) {
  return (
    <View className="flex-row justify-between items-center">
      <Text className="text-sm text-muted">{label}</Text>
      <Text className="text-sm font-semibold text-foreground">{value}</Text>
    </View>
  );
}

function DirectionStatRow({
  label,
  total,
  correct,
  color,
  bgColor,
}: {
  label: string;
  total: number;
  correct: number;
  color: string;
  bgColor: string;
}) {
  const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;

  return (
    <View className="flex-row items-center">
      <View
        className="px-3 py-2 rounded-lg mr-3"
        style={{ backgroundColor: bgColor, minWidth: 70 }}
      >
        <Text className="text-sm font-bold text-center" style={{ color }}>
          {label}
        </Text>
      </View>
      <View className="flex-1">
        <View className="flex-row justify-between">
          <Text className="text-xs text-muted">
            {correct}/{total}회 적중
          </Text>
          <Text className="text-xs font-semibold" style={{ color }}>
            {accuracy}%
          </Text>
        </View>
        {/* Progress bar */}
        <View
          className="h-2 rounded-full mt-1"
          style={{ backgroundColor: bgColor }}
        >
          <View
            className="h-2 rounded-full"
            style={{
              backgroundColor: color,
              width: `${accuracy}%`,
            }}
          />
        </View>
      </View>
    </View>
  );
}
