import React from 'react';
import { Lock, Server } from 'lucide-react';

export const HardenedTelemetry = ({ telemetry }) => {
  const profile = telemetry?.securityProfile || {};
  const isDocker = Boolean(profile.dockerOnline || profile.executionMode === 'docker-sandbox');
  const hasRun = Boolean(telemetry?.containerId);

  return (
    <div className="p-4 border-b border-zinc-800">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xs font-mono font-bold text-zinc-100 uppercase tracking-wide flex items-center space-x-1.5">
          {isDocker ? (
            <Lock size={13} strokeWidth={1.5} className="text-semantic-emerald" />
          ) : (
            <Server size={13} strokeWidth={1.5} className="text-indigo-400" />
          )}
          <span>Sandbox Execution Telemetry</span>
        </h2>
        <span
          className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold border ${
            !hasRun
              ? 'text-zinc-400 bg-zinc-900 border-zinc-700'
              : isDocker
              ? 'text-semantic-emerald bg-semantic-emerald/10 border-semantic-emerald/20'
              : 'text-indigo-300 bg-indigo-500/10 border-indigo-500/30'
          }`}
        >
          {!hasRun ? 'NOT RUN YET' : isDocker ? `DOCKER v${profile.dockerVersion || ''}` : 'LOCAL RUNNER FALLBACK'}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
        <div className="p-2 bg-zinc-950 border border-zinc-800 rounded">
          <span className="text-zinc-500 block text-[10px] uppercase">Execution Mode</span>
          <span className="text-zinc-200 font-bold">
            {isDocker ? 'Docker Container' : 'Isolated Child Process'}
          </span>
          <span className="text-[10px] text-zinc-500 block">
            {profile.user || 'USER node (1000:1000)'}
          </span>
        </div>

        <div className="p-2 bg-zinc-950 border border-zinc-800 rounded">
          <span className="text-zinc-500 block text-[10px] uppercase">Security Policy</span>
          <span className="text-semantic-emerald font-bold">--cap-drop=ALL</span>
          <span className="text-[10px] text-zinc-500 block">
            {isDocker ? 'Enforced by Docker' : 'Active when Docker runs'}
          </span>
        </div>

        <div className="p-2 bg-zinc-950 border border-zinc-800 rounded">
          <span className="text-zinc-500 block text-[10px] uppercase">Resource Limits</span>
          <span className="text-zinc-200 font-bold">
            {profile.memoryLimit || '1.5g'} RAM / {profile.cpuLimit || '1.0'} CPU
          </span>
          <span className="text-[10px] text-zinc-500 block">--disable-dev-shm-usage</span>
        </div>

        <div className="p-2 bg-zinc-950 border border-zinc-800 rounded">
          <span className="text-zinc-500 block text-[10px] uppercase">Exit Status</span>
          <span className={`font-bold ${telemetry?.exitCode === 0 ? 'text-semantic-emerald' : telemetry?.exitCode === 1 ? 'text-semantic-rose' : 'text-zinc-400'}`}>
            {telemetry?.exitCode === 0 ? 'Exit 0 (Passed)' : telemetry?.exitCode === 1 ? 'Exit 1 (Issues Found)' : 'Pending'}
          </span>
          <span className="text-[10px] text-zinc-500 block truncate">
            {telemetry?.containerId || 'No run executed yet'}
          </span>
        </div>
      </div>

      {/* Live Ephemeral State */}
      <div className="mt-2.5 p-2 bg-zinc-950 border border-zinc-800 rounded text-[10px] font-mono space-y-1 text-zinc-400">
        <div className="flex items-center justify-between text-zinc-300 font-semibold">
          <span>Ephemeral Test Database</span>
          <span className="text-semantic-emerald">
            {profile.port ? `127.0.0.1:${profile.port}` : 'Standby'}
          </span>
        </div>
        <div className="text-zinc-500 truncate">
          {profile.ephemeralDb
            ? `Isolated DB: ${profile.ephemeralDb} (dropped automatically after run)`
            : 'Click Run Checks to provision isolated .env.test and ephemeral database'}
        </div>
      </div>
    </div>
  );
};
