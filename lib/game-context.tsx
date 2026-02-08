import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  GameData,
  Prediction,
  PredictionInput,
  loadGameData,
  addPrediction,
  getCurrentPrediction,
} from "@/lib/storage";
import { getNextMeeting, refreshRateGameData } from "@/lib/rate-data";

interface GameContextType {
  gameData: GameData;
  currentPrediction: Prediction | null;
  isLoading: boolean;
  submitPrediction: (input: PredictionInput) => Promise<void>;
  refreshData: () => Promise<void>;
}

const GameContext = createContext<GameContextType | undefined>(undefined);

export function GameProvider({ children }: { children: React.ReactNode }) {
  const [gameData, setGameData] = useState<GameData>({
    predictions: [],
    totalScore: 0,
    streak: 0,
    bestStreak: 0,
    badges: [],
    totalPredictions: 0,
    correctPredictions: 0,
  });
  const [currentPrediction, setCurrentPrediction] = useState<Prediction | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshData = useCallback(async () => {
    try {
      await refreshRateGameData();
      const data = await loadGameData();
      setGameData(data);
      
      const nextMeeting = getNextMeeting();
      if (nextMeeting) {
        const pred = await getCurrentPrediction(nextMeeting.date);
        setCurrentPrediction(pred);
      }
    } catch (error) {
      console.error("Failed to refresh game data:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshData();
    const intervalId = setInterval(() => {
      refreshData();
    }, 1000 * 60 * 5);

    return () => clearInterval(intervalId);
  }, [refreshData]);

  const submitPrediction = useCallback(
    async (input: PredictionInput) => {
      const nextMeeting = getNextMeeting();
      if (!nextMeeting) return;

      const updatedData = await addPrediction(nextMeeting.date, input);
      setGameData(updatedData);
      
      const pred = await getCurrentPrediction(nextMeeting.date);
      setCurrentPrediction(pred);
    },
    []
  );

  return (
    <GameContext.Provider
      value={{
        gameData,
        currentPrediction,
        isLoading,
        submitPrediction,
        refreshData,
      }}
    >
      {children}
    </GameContext.Provider>
  );
}

export function useGame(): GameContextType {
  const context = useContext(GameContext);
  if (!context) {
    throw new Error("useGame must be used within a GameProvider");
  }
  return context;
}
