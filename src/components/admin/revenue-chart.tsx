"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type RevenueChartProps = {
  data: { month: string; revenue: number }[];
};

export function RevenueChart({ data }: RevenueChartProps) {
  return (
    <div className="mt-3 h-64 w-full" dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: 12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="month" />
          <YAxis />
          <Tooltip formatter={(value) => [new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value)), "الإيراد"]} />
          <Line type="monotone" dataKey="revenue" stroke="#8f3945" strokeWidth={3} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
