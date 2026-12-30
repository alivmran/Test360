import React from 'react';
import { ShieldCheck, Server } from 'lucide-react';

export const HardenedTelemetry = ({ telemetry }) => {
  const profile = telemetry?.securityProfile || {};
  const isDocker = Boolean(profile.dockerOnline || profile.executionMode === 'docker-sandbox');
  const hasRun = Boolean(telemetry?.containerId);

  return (
    <div className="p-5 border-b border-zinc-800 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold text-zinc-200 flex items-center space-x-1.5">
          {isDocker ? (
            <ShieldCheck size={14} className="text-emerald-400" />
          ) : (
            <Server size={14} className="text-indigo-400" />
          )}
          <span>Run Environment</span>
        </h2>
        <span
          className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
            !hasRun
              ? 'text-zinc-400 bg-zinc-900 border-zinc-700'
              : isDocker
              ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
              : 'text-indigo-300 bg-indigo-500/10 border-indigo-500/30'
          }`}
        >
          {!hasRun ? 'Not run yet' : isDocker ? 'Docker Sandbox' : 'Local Runner'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="p-3 bg-zinc-900/60 border border-zinc-800 rounded-lg">
          <span className="text-zinc-500 block text-[11px]">How it ran</span>
          <span className="text-zinc-100 font-medium mt-0.5 block">
            {isDocker ? 'Docker Container' : 'Isolated Process'}
          </span>
        </div>

        <div className="p-3 bg-zinc-900/60 border border-zinc-800 rounded-lg">
          <span className="text-zinc-500 block text-[11px]">Outcome</span>
          <span
            className={`font-medium mt-0.5 block ${
              telemetry?.exitCode === 0
                ? 'text-emerald-400'
                : telemetry?.exitCode === 1
                ? 'text-rose-400'
                : 'text-zinc-400'
            }`}
          >
            {telemetry?.exitCode === 0
              ? 'All checks passed'
              : telemetry?.exitCode === 1
              ? 'Issues found'
              : 'Waiting to run'}
          </span>
        </div>

        <div className="p-3 bg-zinc-900/60 border border-zinc-800 rounded-lg">
          <span className="text-zinc-500 block text-[11px]">Resource Cap</span>
          <span className="text-zinc-200 font-medium mt-0.5 block">
            {profile.memoryLimit || '1.5 GB'} RAM · {profile.cpuLimit || '1'} CPU
          </span>
        </div>

        <div className="p-3 bg-zinc-900/60 border border-zinc-800 rounded-lg">
          <span className="text-zinc-500 block text-[11px]">Test Database</span>
          <span className="text-emerald-400 font-medium mt-0.5 block">
            {profile.ephemeralDb ? 'Temporary (auto-cleaned)' : 'Ready'}
          </span>
        </div>
      </div>
    </div>
  );
};
