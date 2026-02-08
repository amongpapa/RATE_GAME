import AsyncStorage from "@react-native-async-storage/async-storage";

type Direction = "up" | "hold" | "down";

export interface Prediction {
  id: string;
  meetingDate: string; // YYYY-MM-DD
  selectedIndicators: string[];
  combinationKey: string;
  probabilities: {
    down: number;
    hold: number;
    up: number;
  };
  predictedRate: number;
  predicted25bpRate: number;
  direction: Direction;
  changeAmount: number; // 변동폭 (0.25, 0.50 등)
  createdAt: string; // ISO date string
  result?: "correct" | "incorrect" | "partial";
  pointsEarned?: number;
}

export interface PredictionInput {
  selectedIndicators: string[];
  combinationKey: string;
  probabilities: {
    down: number;
    hold: number;
    up: number;
  };
  predictedRate: number;
  predicted25bpRate: number;
  direction: Direction;
  changeAmount: number;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlockedAt?: string;
}

export interface GameData {
  predictions: Prediction[];
  totalScore: number;
  streak: number; // 연속 정답
  bestStreak: number; // 최고 연속 정답
  badges: Badge[];
  totalPredictions: number;
  correctPredictions: number;
}

const STORAGE_KEY = "@rate_prediction_game";

const DEFAULT_GAME_DATA: GameData = {
  predictions: [],
  totalScore: 0,
  streak: 0,
  bestStreak: 0,
  badges: [],
  totalPredictions: 0,
  correctPredictions: 0,
};

function toDirection(value: unknown): Direction {
  return value === "up" || value === "down" || value === "hold" ? value : "hold";
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizePrediction(raw: unknown): Prediction | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;

  if (typeof source.id !== "string" || typeof source.meetingDate !== "string") {
    return null;
  }

  const selectedIndicators = Array.isArray(source.selectedIndicators)
    ? source.selectedIndicators.filter(
        (value: unknown): value is string => typeof value === "string"
      )
    : [];

  const probabilities =
    source.probabilities && typeof source.probabilities === "object"
      ? (source.probabilities as Record<string, unknown>)
      : {};

  return {
    id: source.id,
    meetingDate: source.meetingDate,
    selectedIndicators,
    combinationKey:
      typeof source.combinationKey === "string"
        ? source.combinationKey
        : selectedIndicators.join(","),
    probabilities: {
      down: toNumber(probabilities.down),
      hold: toNumber(probabilities.hold),
      up: toNumber(probabilities.up),
    },
    predictedRate: toNumber(source.predictedRate),
    predicted25bpRate: toNumber(source.predicted25bpRate),
    direction: toDirection(source.direction),
    changeAmount: toNumber(source.changeAmount),
    createdAt:
      typeof source.createdAt === "string"
        ? source.createdAt
        : new Date().toISOString(),
    result:
      source.result === "correct" ||
      source.result === "incorrect" ||
      source.result === "partial"
        ? source.result
        : undefined,
    pointsEarned:
      source.pointsEarned !== undefined ? toNumber(source.pointsEarned) : undefined,
  };
}

function normalizeGameData(raw: unknown): GameData {
  const source = (raw ?? {}) as Record<string, unknown>;

  const parsedPredictions = Array.isArray(source.predictions)
    ? source.predictions
        .map((prediction: unknown) => normalizePrediction(prediction))
        .filter((prediction: Prediction | null): prediction is Prediction => prediction !== null)
    : [];

  return {
    predictions: parsedPredictions,
    totalScore: toNumber(source.totalScore),
    streak: toNumber(source.streak),
    bestStreak: toNumber(source.bestStreak),
    badges: Array.isArray(source.badges) ? (source.badges as Badge[]) : [],
    totalPredictions: toNumber(source.totalPredictions),
    correctPredictions: toNumber(source.correctPredictions),
  };
}

export async function loadGameData(): Promise<GameData> {
  try {
    const data = await AsyncStorage.getItem(STORAGE_KEY);
    if (data) {
      return { ...DEFAULT_GAME_DATA, ...normalizeGameData(JSON.parse(data)) };
    }
    return { ...DEFAULT_GAME_DATA };
  } catch {
    return { ...DEFAULT_GAME_DATA };
  }
}

export async function saveGameData(data: GameData): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error("Failed to save game data:", error);
  }
}

export async function addPrediction(
  meetingDate: string,
  input: PredictionInput
): Promise<GameData> {
  const data = await loadGameData();

  const existingIndex = data.predictions.findIndex((prediction) => {
    return prediction.meetingDate === meetingDate;
  });

  const prediction: Prediction = {
    id: `pred_${Date.now()}`,
    meetingDate,
    selectedIndicators: input.selectedIndicators,
    combinationKey: input.combinationKey,
    probabilities: input.probabilities,
    predictedRate: input.predictedRate,
    predicted25bpRate: input.predicted25bpRate,
    direction: input.direction,
    changeAmount: input.changeAmount,
    createdAt: new Date().toISOString(),
  };

  if (existingIndex >= 0) {
    data.predictions[existingIndex] = prediction;
  } else {
    data.predictions.push(prediction);
  }

  await saveGameData(data);
  return data;
}

export async function resolvePrediction(
  meetingDate: string,
  actualDirection: Direction,
  actualChange: number
): Promise<GameData> {
  const data = await loadGameData();
  const prediction = data.predictions.find((item) => item.meetingDate === meetingDate);

  if (!prediction || prediction.result) return data;

  let points = 0;

  if (prediction.direction === actualDirection) {
    if (actualDirection === "hold") {
      prediction.result = "correct";
      points = 10;
    } else if (Math.abs(prediction.changeAmount - actualChange) < 0.01) {
      prediction.result = "correct";
      points = 20;
    } else {
      prediction.result = "partial";
      points = 10;
    }

    data.streak += 1;
    data.correctPredictions += 1;
    if (data.streak > data.bestStreak) {
      data.bestStreak = data.streak;
    }

    if (data.streak >= 3) {
      points += data.streak * 2;
    }
  } else {
    prediction.result = "incorrect";
    data.streak = 0;
  }

  prediction.pointsEarned = points;
  data.totalScore += points;
  data.totalPredictions += 1;

  checkBadges(data);

  await saveGameData(data);
  return data;
}

export async function getCurrentPrediction(meetingDate: string): Promise<Prediction | null> {
  const data = await loadGameData();
  return data.predictions.find((prediction) => prediction.meetingDate === meetingDate) ?? null;
}

function checkBadges(data: GameData): void {
  const badgeDefinitions: Badge[] = [
    {
      id: "first_prediction",
      name: "첫 예측",
      description: "첫 번째 금리 예측을 완료했습니다",
      icon: "star",
    },
    {
      id: "streak_3",
      name: "3연속 정답",
      description: "3회 연속 정답을 달성했습니다",
      icon: "fire",
    },
    {
      id: "streak_5",
      name: "5연속 정답",
      description: "5회 연속 정답을 달성했습니다",
      icon: "trophy",
    },
    {
      id: "score_100",
      name: "100점 달성",
      description: "총 100점을 달성했습니다",
      icon: "medal",
    },
    {
      id: "predictions_10",
      name: "예측 마스터",
      description: "10회 이상 예측에 참여했습니다",
      icon: "chart",
    },
    {
      id: "accuracy_80",
      name: "정확도 80%",
      description: "예측 정확도 80% 이상을 달성했습니다",
      icon: "target",
    },
  ];

  const conditions: Record<string, boolean> = {
    first_prediction: data.totalPredictions >= 1,
    streak_3: data.bestStreak >= 3,
    streak_5: data.bestStreak >= 5,
    score_100: data.totalScore >= 100,
    predictions_10: data.totalPredictions >= 10,
    accuracy_80:
      data.totalPredictions >= 5 &&
      data.correctPredictions / data.totalPredictions >= 0.8,
  };

  for (const badge of badgeDefinitions) {
    const alreadyHas = data.badges.some((item) => item.id === badge.id);
    if (!alreadyHas && conditions[badge.id]) {
      data.badges.push({
        ...badge,
        unlockedAt: new Date().toISOString(),
      });
    }
  }
}

export async function resetGameData(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
