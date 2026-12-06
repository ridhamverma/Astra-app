"use client";

import { useState } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, PolarAngleAxis, PolarGrid,
  PolarRadiusAxis, Radar, RadarChart, XAxis, YAxis,
} from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { SimulationSummary } from "@/types/simulation-result";

type BarShapeProps = { x?: number; y?: number; width?: number; height?: number; fill?: string };

// Compact depth treatment adapted from ReUI c-chart-6. The front face uses the measured value.
function ComparisonBar({ x = 0, y = 0, width = 0, height = 0, fill }: BarShapeProps) {
  if (height <= 0 || width <= 0) return null;
  const depth = Math.min(4, width / 6, height / 2);
  return (
    <g>
      <path d={`M${x} ${y} l${depth} ${-depth} h${width} l${-depth} ${depth}Z`} fill={fill} opacity={.55} />
      <path d={`M${x + width} ${y} l${depth} ${-depth} v${height} l${-depth} ${depth}Z`} fill={fill} opacity={.65} />
      <rect x={x} y={y} width={width} height={height} fill={fill} />
    </g>
  );
}

export function ThroughputComparison({ baseline, candidate }: { baseline: number; candidate: number }) {
  return (
    <ChartContainer className="astra-measured-chart astra-comparison-chart" aria-label="Measured throughput comparison"
      config={{ value: { label: "Completions/hour", color: "var(--accent)" } }}>
      <BarChart accessibilityLayer data={[{ name: "Baseline", value: baseline }, { name: "Scenario", value: candidate }]}
        margin={{ top: 10, left: 0, right: 10, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border-hairline)" />
        <XAxis dataKey="name" tickLine={false} axisLine={false} />
        <YAxis width={42} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="value" shape={<ComparisonBar />} maxBarSize={48} isAnimationActive={false}>
          <Cell fill="var(--text-secondary)" />
          <Cell fill="var(--accent)" />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

// ReUI c-chart-21 uses labeled segments. Every outcome here comes from the saved run.
export function RunOutcomes({ summary }: { summary: SimulationSummary }) {
  const items = [
    { name: "Completed", value: summary.total_completed, fill: "var(--success)" },
    { name: "Still in progress", value: summary.in_system_at_end, fill: "var(--accent)" },
    { name: "Rejected", value: summary.total_rejected, fill: "var(--error)" },
  ];
  return (
    <div className="astra-outcomes">
      {items.some(item => item.value > 0) && (
        <ChartContainer className="astra-outcome-chart" aria-label="Simulation outcome proportions" config={{ value: { label: "Entities" } }}>
          <PieChart accessibilityLayer>
            <Pie data={items.filter(item => item.value > 0)} dataKey="value" nameKey="name"
              innerRadius="61%" outerRadius="91%" stroke="none" isAnimationActive={false} />
            <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
          </PieChart>
        </ChartContainer>
      )}
      <dl>{items.map(item => (
        <div key={item.name}>
          <dt><i aria-hidden="true" style={{ background: item.fill }} />{item.name}</dt>
          <dd className="numeric">{item.value.toLocaleString()}</dd>
        </div>
      ))}</dl>
    </div>
  );
}

type Utilization = { id: string; name: string; value: number };

// c-chart-1 bars are the default. c-chart-24 offers another view of the same common 0–100% scale.
export function UtilizationChart({ data, bottleneck }: { data: Utilization[]; bottleneck: string | null }) {
  const [format, setFormat] = useState<"bar" | "radar">("bar");
  const compactName = (name: string) => name.length > 17 ? name.slice(0, 16) + "…" : name;
  const canRadar = data.length >= 3 && data.length <= 8;
  const bars = data.length > 8 ? [...data].sort((a, b) => b.value - a.value).slice(0, 8) : data;
  return (
    <>
      {canRadar && <div className="astra-chart-format" role="group" aria-label="Utilization chart view">
        <button type="button" aria-pressed={format === "bar"} onClick={() => setFormat("bar")}>Bars</button>
        <button type="button" aria-pressed={format === "radar"} onClick={() => setFormat("radar")}>Radar</button>
      </div>}
      {data.length > 8 && <p className="astra-sidebar-help">Eight most utilized processes. See the process table for all results.</p>}
      <ChartContainer className="astra-measured-chart" aria-label="Resource utilization by process"
        config={{ value: { label: "Utilization (%)", color: "var(--accent)" } }}>
        {canRadar && format === "radar" ? (
          <RadarChart accessibilityLayer data={data} outerRadius="63%">
            <PolarGrid stroke="var(--border-hairline)" />
            <PolarAngleAxis dataKey="name" tickFormatter={compactName} tick={{ fontSize: 11 }} />
            <PolarRadiusAxis domain={[0, 100]} tickCount={5} tick={{ fontSize: 10 }} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Radar dataKey="value" stroke="var(--color-value)" fill="var(--color-value)" fillOpacity={.22} isAnimationActive={false} />
          </RadarChart>
        ) : (
          <BarChart accessibilityLayer data={bars} layout="vertical" margin={{ top: 6, right: 18, bottom: 2, left: 3 }}>
            <CartesianGrid horizontal={false} stroke="var(--border-hairline)" />
            <XAxis type="number" domain={[0, 100]} unit="%" tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" tickFormatter={compactName} width={112} interval={0} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false}>
              {bars.map(item => <Cell key={item.id} fill={item.id === bottleneck ? "var(--accent)" : "var(--text-secondary)"} />)}
            </Bar>
          </BarChart>
        )}
      </ChartContainer>
    </>
  );
}
