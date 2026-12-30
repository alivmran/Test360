import React from 'react';
import { Gauge } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';

export const AutocannonLatencyCharts = ({ metrics = [] }) => {
  const avgRps =
    metrics.length > 0
      ? Math.round(metrics.reduce((sum, m) => sum + (Number(m.requestsPerSec) || 0), 0) / metrics.length)
      : 0;
  const totalRequests = metrics.reduce((sum, m) => sum + (Number(m.totalRequests) || 0), 0);
  const workers = metrics[0]?.connections || 25;

  return (
    <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-zinc-800">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100 flex items-center space-x-2">
            <Gauge size={15} className="text-indigo-400" />
            <span>API Response Speed Under Load</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            {metrics.length > 0
              ? `Simulated ${workers} users hitting your API at once (${totalRequests.toLocaleString()} live requests). Lower milliseconds is faster.`
              : 'No speed test run yet for this repository.'}
          </p>
        </div>
        <span className="text-xs font-medium text-zinc-200 bg-zinc-950 border border-zinc-800 px-3 py-1.5 rounded-lg">
          {metrics.length > 0 ? `${avgRps.toLocaleString()} requests / sec` : 'Not run yet'}
        </span>
      </div>

      {metrics.length === 0 ? (
        <div className="h-44 flex items-center justify-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-lg">
          Click <strong className="text-zinc-300 mx-1">Run Checks</strong> to measure live API response speed.
        </div>
      ) : (
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={metrics} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
              <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="endpoint"
                stroke="#71717A"
                tick={{ fill: '#A1A1AA', fontSize: 11 }}
              />
              <YAxis
                stroke="#71717A"
                tick={{ fill: '#A1A1AA', fontSize: 11 }}
                unit=" ms"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090B',
                  borderColor: '#27272A',
                  borderRadius: 8,
                  fontSize: 12,
                  color: '#FAFAFA',
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12, color: '#A1A1AA' }} />
              <Bar dataKey="p90" name="Typical (90%)" fill="#818CF8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="p95" name="Slow (95%)" fill="#A1A1AA" radius={[4, 4, 0, 0]} />
              <Bar dataKey="p99" name="Slowest (99%)" fill="#F59E0B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
