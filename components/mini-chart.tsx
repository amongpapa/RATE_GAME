import React from "react";
import { View, StyleSheet } from "react-native";
import Svg, { Polyline, Circle, Defs, LinearGradient, Line, Path, Stop } from "react-native-svg";
import { RateRecord } from "@/lib/rate-data";
import { useColors } from "@/hooks/use-colors";

interface MiniChartProps {
  data: RateRecord[];
  width?: number;
  height?: number;
}

export function MiniChart({ data, width = 300, height = 120 }: MiniChartProps) {
  const colors = useColors();

  if (data.length < 2) return null;

  const rates = data.map((d) => d.rate);
  const minRate = Math.min(...rates) - 0.25;
  const maxRate = Math.max(...rates) + 0.25;
  const range = maxRate - minRate || 1;

  const padding = { top: 10, bottom: 14, left: 10, right: 10 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  const points = data.map((d, i) => {
    const x = padding.left + (i / (data.length - 1)) * chartWidth;
    const y = padding.top + (1 - (d.rate - minRate) / range) * chartHeight;
    return { x, y, rate: d.rate };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(" ");
  const baselineY = height - padding.bottom;

  const areaPath = [
    `M ${points[0].x} ${baselineY}`,
    `L ${points[0].x} ${points[0].y}`,
    ...points.slice(1).map((point) => `L ${point.x} ${point.y}`),
    `L ${points[points.length - 1].x} ${baselineY}`,
    "Z",
  ].join(" ");

  const gridLines = 4;
  const gridYs = Array.from({ length: gridLines }, (_, i) => {
    return padding.top + (i / (gridLines - 1)) * chartHeight;
  });

  const areaGradientId = `miniChartArea-${Math.round(width)}-${Math.round(height)}`;

  return (
    <View style={styles.container}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={colors.primary} stopOpacity={0.28} />
            <Stop offset="100%" stopColor={colors.primary} stopOpacity={0.03} />
          </LinearGradient>
        </Defs>

        {gridYs.map((y, i) => (
          <Line
            key={`grid-${i}`}
            x1={padding.left}
            y1={y}
            x2={width - padding.right}
            y2={y}
            stroke={colors.border}
            strokeWidth={0.6}
            strokeDasharray="4,4"
          />
        ))}

        <Path d={areaPath} fill={`url(#${areaGradientId})`} />

        <Polyline
          points={polylinePoints}
          fill="none"
          stroke={colors.primary + "42"}
          strokeWidth={6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Polyline
          points={polylinePoints}
          fill="none"
          stroke={colors.primary}
          strokeWidth={2.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.length > 0 && (
          <>
            <Circle
              cx={points[points.length - 1].x}
              cy={points[points.length - 1].y}
              r={6}
              fill={colors.primary + "2F"}
            />
            <Circle
              cx={points[points.length - 1].x}
              cy={points[points.length - 1].y}
              r={3.2}
              fill={colors.primary}
            />
          </>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
});
