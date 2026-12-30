import React, { useState, useEffect } from 'react';
import { RotateCw, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';

const friendlyStepTitle = (step) => {
  if (step.iteration === 0) return '1. Initial Test Run';
  if (step.iteration === 1) return '2. Auto-Fix Test Setup';
  if (step.iteration === 2) return '3. Final Result & Real Bugs';
  return step.title;
};

const friendlyBadge = (status) => {
  if (status === 'passed') return { label: 'Done', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' };
  if (status === 'repaired') return { label: 'Auto-Fixed', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' };
  return { label: 'Needs Check', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30' };
};

export const SelfHealingStepper = ({ steps = [], onNavigateToStage }) => {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    if (steps.length > 0) {
      setActiveStep(steps[steps.length - 1].iteration ?? steps.length - 1);
    }
  }, [steps.length]);

  return (
    <div className="p-5 flex-1 space-y-3">
      <div>
        <h3 className="text-xs font-semibold text-zinc-200 flex items-center space-x-1.5">
          <RotateCw size={13} className="text-amber-400" />
          <span>Auto-Retry &amp; Bug Detection Steps</span>
        </h3>
        <p className="text-[11px] text-zinc-500 mt-0.5">
          We automatically fix broken test setup (up to 2 tries) so only real code bugs remain.
        </p>
      </div>

      {steps.length === 0 ? (
        <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-lg">
          No run steps recorded yet. Click <strong className="text-zinc-300">Run Checks</strong> above to start.
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          {steps.map((step) => {
            const isSelected = activeStep === step.iteration;
            const badge = friendlyBadge(step.status);
            return (
              <div
                key={step.iteration}
                onClick={() => setActiveStep(step.iteration)}
                className={`p-3.5 rounded-lg border cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-zinc-900 border-zinc-700'
                    : 'bg-zinc-900/40 border-zinc-800 hover:bg-zinc-900/70'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5 gap-2">
                  <div className="flex items-center space-x-2">
                    {step.status === 'passed' ? (
                      <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                    ) : step.status === 'repaired' ? (
                      <RotateCw size={15} className="text-amber-400 shrink-0" />
                    ) : (
                      <AlertCircle size={15} className="text-rose-400 shrink-0" />
                    )}
                    <span className="font-semibold text-zinc-100">{friendlyStepTitle(step)}</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${badge.cls}`}>
                    {badge.label}
                  </span>
                </div>

                <p className="text-xs text-zinc-400 leading-relaxed">{step.summary}</p>

                {step.isolatedDefect && (
                  <div className="mt-3 p-3 bg-rose-950/20 rounded-lg border border-rose-900/40 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-rose-300">
                      <span>Real Bug Found</span>
                      <span className="font-mono text-[11px] text-zinc-300">
                        {step.isolatedDefect.file}:{step.isolatedDefect.line}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {step.isolatedDefect.description}
                    </p>
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateToStage?.('diagnostics-fix');
                        }}
                        className="px-3 py-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-medium text-rose-200 inline-flex items-center space-x-1 transition-colors"
                      >
                        <span>View Suggested Fix</span>
                        <ArrowRight size={12} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
