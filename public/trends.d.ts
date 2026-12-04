type TrendRow = {
  date: string;
  service: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
};

type TrendSummary = {
  errorRate: number;
  latency: number | null;
  days: number;
};

type ServiceTrend = {
  service: string;
  baseline: TrendSummary;
  recent: TrendSummary;
  score: number;
};

export function getServiceTrends(
  rows: TrendRow[],
  recentDays?: number,
): ServiceTrend[];
