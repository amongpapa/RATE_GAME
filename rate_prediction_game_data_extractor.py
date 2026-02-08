#!/usr/bin/env python
"""
Rate Prediction Game Data Extractor

- Google Drive에서 입력 데이터를 직접 로드
- Bloomberg 데이터는 현재 샘플로 생성
- 결측치 보간 후 분류 + 회귀 모델 학습
- 게임용 CSV(scenario_predictions, indicator_combinations) 생성
"""

from __future__ import annotations

import argparse
import itertools
from dataclasses import dataclass
from io import BytesIO, StringIO
from pathlib import Path
from typing import Iterable

import numpy as np
import pandas as pd
import requests


GOOGLE_DRIVE_FILE_IDS = {
    "indicator_combinations": "1noUQNA5YnUWuM15vZ7HBk0eS3o1BGR3S",
    "indicators_timeseries": "1nw87W3WUw9FVxum_epTLVN4GO9HZZqZt",
    "scenario_predictions": "1Y6pZKgRLK_RBbVUqUZj29Y5RrUf7hp8W",
    "us_rate_xlsx": "1JY_bGP_z9DPMEDmWgHNuq3bA1b3J7CM7",
}

MIN_GAME_INDICATORS = 2
MAX_GAME_INDICATORS = 8


def drive_download_url(file_id: str) -> str:
    return f"https://drive.google.com/uc?export=download&id={file_id}"


def download_drive_bytes(file_id: str, timeout: int = 60) -> bytes:
    url = drive_download_url(file_id)
    response = requests.get(url, timeout=timeout)
    response.raise_for_status()
    return response.content


def load_csv_from_drive(file_id: str) -> pd.DataFrame:
    raw = download_drive_bytes(file_id)
    text = raw.decode("utf-8-sig", errors="replace")
    return pd.read_csv(StringIO(text))


def load_excel_from_drive(file_id: str) -> pd.DataFrame:
    raw = download_drive_bytes(file_id)
    return pd.read_excel(BytesIO(raw))


def discover_indicators(indicators_df: pd.DataFrame) -> list[str]:
    excluded = {"dt", "date", "kr_rate", "rate"}
    discovered: list[str] = []

    for col in indicators_df.columns:
        key = str(col).strip().lower()
        if key in excluded:
            continue

        numeric_series = pd.to_numeric(indicators_df[col], errors="coerce")
        if numeric_series.notna().sum() == 0:
            continue
        discovered.append(key)

    return discovered


def load_bloomberg_sample(indicators_df: pd.DataFrame) -> pd.DataFrame:
    """
    Bloomberg 실데이터 연동 자리에 사용하는 샘플 데이터 생성.
    """
    df = indicators_df.copy()
    if "dt" not in df.columns:
        raise ValueError("indicators_timeseries.csv에 dt 컬럼이 필요합니다.")

    base = pd.DataFrame({"dt": pd.to_datetime(df["dt"])})
    seed = 42
    rng = np.random.default_rng(seed)
    base["bbg_risk_sentiment"] = rng.normal(loc=0.0, scale=1.0, size=len(base))
    base["bbg_macro_surprise"] = rng.normal(loc=0.0, scale=1.0, size=len(base))
    return base


def prepare_feature_frame(
    indicators_df: pd.DataFrame,
    us_rate_df: pd.DataFrame,
    bloomberg_df: pd.DataFrame,
) -> pd.DataFrame:
    df = indicators_df.copy()
    if "dt" not in df.columns:
        raise ValueError("indicators_timeseries.csv에 dt 컬럼이 필요합니다.")
    if "kr_rate" not in df.columns:
        raise ValueError("indicators_timeseries.csv에 kr_rate 컬럼이 필요합니다.")

    df["dt"] = pd.to_datetime(df["dt"])

    us_df = us_rate_df.copy()
    if "Date" in us_df.columns:
        us_df = us_df.rename(columns={"Date": "dt"})
    if "dt" not in us_df.columns:
        raise ValueError("US_RATE.xlsx에 Date 또는 dt 컬럼이 필요합니다.")
    us_df["dt"] = pd.to_datetime(us_df["dt"])

    bbg_df = bloomberg_df.copy()
    bbg_df["dt"] = pd.to_datetime(bbg_df["dt"])

    merged = df.merge(us_df, on="dt", how="left")
    merged = merged.merge(bbg_df, on="dt", how="left")
    merged = merged.sort_values("dt").reset_index(drop=True)

    numeric_cols = merged.select_dtypes(include=[np.number]).columns.tolist()
    if "dt" in numeric_cols:
        numeric_cols.remove("dt")

    merged[numeric_cols] = merged[numeric_cols].interpolate(limit_direction="both")
    merged[numeric_cols] = merged[numeric_cols].ffill().bfill()
    return merged


def to_direction_class(rate_change: pd.Series, hold_threshold: float = 0.01) -> pd.Series:
    return pd.Series(
        np.select(
            [rate_change < -hold_threshold, rate_change > hold_threshold],
            [0, 2],  # 0: 인하, 2: 인상
            default=1,  # 1: 동결
        ),
        index=rate_change.index,
    )


@dataclass
class LinearModels:
    mean: np.ndarray
    std: np.ndarray
    reg_coef: np.ndarray
    cls_coef: np.ndarray


def _ridge_fit(X: np.ndarray, y: np.ndarray, alpha: float = 1.0) -> np.ndarray:
    """
    편향항 포함 릿지 회귀 닫힌형 해.
    """
    Xb = np.column_stack([np.ones(len(X)), X])
    n_features = Xb.shape[1]
    reg = np.eye(n_features)
    reg[0, 0] = 0.0  # bias는 regularization 제외
    return np.linalg.solve(Xb.T @ Xb + alpha * reg, Xb.T @ y)


def fit_models(X: np.ndarray, y_rate: np.ndarray, y_class: np.ndarray) -> LinearModels:
    mean = X.mean(axis=0)
    std = X.std(axis=0)
    std[std == 0] = 1.0
    Xs = (X - mean) / std

    reg_coef = _ridge_fit(Xs, y_rate, alpha=1.0)

    class_labels = [0, 1, 2]
    cls_coefs = []
    for cls in class_labels:
        y_bin = (y_class == cls).astype(float)
        cls_coefs.append(_ridge_fit(Xs, y_bin, alpha=2.0))
    cls_coef = np.column_stack(cls_coefs)

    return LinearModels(mean=mean, std=std, reg_coef=reg_coef, cls_coef=cls_coef)


def softmax(scores: np.ndarray) -> np.ndarray:
    shifted = scores - np.max(scores, axis=1, keepdims=True)
    exp = np.exp(shifted)
    return exp / np.sum(exp, axis=1, keepdims=True)


def predict_with_models(model: LinearModels, X: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    Xs = (X - model.mean) / model.std
    Xb = np.column_stack([np.ones(len(Xs)), Xs])
    reg_pred = Xb @ model.reg_coef
    cls_scores = Xb @ model.cls_coef
    cls_probs = softmax(cls_scores)
    return reg_pred, cls_probs


def make_training_frame(df: pd.DataFrame, feature_cols: list[str]) -> pd.DataFrame:
    temp = df.copy()
    temp["target_rate"] = temp["kr_rate"].shift(-1)
    temp["rate_change"] = temp["target_rate"] - temp["kr_rate"]
    temp["target_class"] = to_direction_class(temp["rate_change"])

    required = feature_cols + ["kr_rate", "target_rate", "target_class"]
    train = temp.dropna(subset=required).copy()
    return train


def run_prediction(df: pd.DataFrame, feature_cols: list[str]) -> dict | None:
    if len(feature_cols) < MIN_GAME_INDICATORS:
        return None

    train = make_training_frame(df, feature_cols)
    if len(train) < 50:
        return None

    X_train = train[feature_cols].to_numpy(dtype=float)
    y_rate = train["target_rate"].to_numpy(dtype=float)
    y_class = train["target_class"].to_numpy(dtype=int)

    model = fit_models(X_train, y_rate, y_class)

    latest = df.iloc[-1]
    X_latest = latest[feature_cols].to_numpy(dtype=float).reshape(1, -1)
    reg_pred, cls_probs = predict_with_models(model, X_latest)

    predicted_rate = float(reg_pred[0])
    probs = cls_probs[0]
    current_rate = float(latest["kr_rate"])
    predicted_25bp = round(predicted_rate * 4) / 4

    return {
        "인하 확률": float(probs[0]),
        "동결 확률": float(probs[1]),
        "인상 확률": float(probs[2]),
        "예측 금리": predicted_rate,
        "현재 금리": current_rate,
        "25bp 예상금리": predicted_25bp,
    }


def generate_scenario_predictions(df: pd.DataFrame, indicators: list[str]) -> pd.DataFrame:
    rows: list[dict] = []

    full_pred = run_prediction(df, indicators)
    if full_pred is not None:
        rows.append(
            {
                "시나리오": "전체 지표",
                "제외된 지표": "None",
                "사용 지표 수": len(indicators),
                **full_pred,
            }
        )

    for excluded in indicators:
        feature_cols = [col for col in indicators if col != excluded]
        pred = run_prediction(df, feature_cols)
        if pred is None:
            continue
        rows.append(
            {
                "시나리오": f"{excluded} 제외",
                "제외된 지표": excluded,
                "사용 지표 수": len(feature_cols),
                **pred,
            }
        )

    return pd.DataFrame(rows)


def iter_feature_combinations(indicators: list[str]) -> Iterable[tuple[str, ...]]:
    upper = min(len(indicators), MAX_GAME_INDICATORS)
    for size in range(MIN_GAME_INDICATORS, upper + 1):
        yield from itertools.combinations(indicators, size)


def generate_indicator_combinations(df: pd.DataFrame, indicators: list[str]) -> pd.DataFrame:
    rows: list[dict] = []
    for combo in iter_feature_combinations(indicators):
        feature_cols = list(combo)
        pred = run_prediction(df, feature_cols)
        if pred is None:
            continue
        rows.append(
            {
                "지표 조합": ", ".join(feature_cols),
                "지표 개수": len(feature_cols),
                **pred,
            }
        )
    return pd.DataFrame(rows)


def save_outputs(
    output_dir: Path,
    indicators_timeseries: pd.DataFrame,
    scenario_predictions: pd.DataFrame,
    indicator_combinations: pd.DataFrame,
) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)

    indicators_timeseries.to_csv(
        output_dir / "indicators_timeseries.csv",
        index=False,
        encoding="utf-8-sig",
    )
    scenario_predictions.to_csv(
        output_dir / "scenario_predictions.csv",
        index=False,
        encoding="utf-8-sig",
    )
    indicator_combinations.to_csv(
        output_dir / "indicator_combinations.csv",
        index=False,
        encoding="utf-8-sig",
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Rate prediction game data extractor")
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=Path("data"),
        help="CSV 출력 폴더 (기본값: data)",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()

    print("[1/5] Google Drive 입력 데이터 로드")
    indicators_df = load_csv_from_drive(GOOGLE_DRIVE_FILE_IDS["indicators_timeseries"])
    indicators_df.columns = [str(col).strip().lower() for col in indicators_df.columns]
    us_rate_df = load_excel_from_drive(GOOGLE_DRIVE_FILE_IDS["us_rate_xlsx"])

    print("[2/5] Bloomberg 샘플 데이터 생성")
    bloomberg_df = load_bloomberg_sample(indicators_df)

    print("[3/5] 피처 정리 및 결측치 보간")
    feature_df = prepare_feature_frame(indicators_df, us_rate_df, bloomberg_df)

    indicators = discover_indicators(indicators_df)
    indicators = [col for col in indicators if col in feature_df.columns]
    if len(indicators) < MIN_GAME_INDICATORS:
        raise RuntimeError("사용 가능한 지표가 2개 미만입니다.")

    print("[4/5] 시나리오/조합 예측 생성 (분류 + 회귀)")
    scenario_df = generate_scenario_predictions(feature_df, indicators)
    combos_df = generate_indicator_combinations(feature_df, indicators)

    print("[5/5] CSV 저장")
    save_outputs(
        output_dir=args.output_dir,
        indicators_timeseries=indicators_df,
        scenario_predictions=scenario_df,
        indicator_combinations=combos_df,
    )

    print("\n완료")
    print(f"- indicators_timeseries.csv: {len(indicators_df):,}행")
    print(f"- scenario_predictions.csv: {len(scenario_df):,}행")
    print(f"- indicator_combinations.csv: {len(combos_df):,}행")
    print(f"- output_dir: {args.output_dir.resolve()}")


if __name__ == "__main__":
    main()
