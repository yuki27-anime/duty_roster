import React from 'react';
import { ASSIGNMENT_CODES, ASSIGNMENT_META } from '../lib/constants';
import type { AssignmentCode } from '../lib/types';

export const AssignmentBadge: React.FC<{
  code: AssignmentCode | null | undefined;
  size?: 'sm' | 'md';
  showLabel?: boolean;
}> = ({ code, size = 'sm', showLabel = false }) => {
  if (!code) {
    return (
      <span className="inline-flex items-center justify-center font-mono text-xs text-neutral-400">
        —
      </span>
    );
  }

  const meta = ASSIGNMENT_META[code];
  const padClass = size === 'sm' ? 'px-1.5 py-0.5 text-[11px] min-w-[28px]' : 'px-2.5 py-1 text-xs min-w-[36px]';

  return (
    <span
      title={`${meta.code} — ${meta.label}`}
      style={{
        backgroundColor: meta.bgHex,
        color: meta.textHex,
        borderColor: meta.borderHex,
      }}
      className={`inline-flex items-center justify-center gap-1.5 rounded border font-mono font-semibold leading-none whitespace-nowrap ${padClass}`}
    >
      <span>{meta.code}</span>
      {showLabel && <span className="font-sans font-medium">{meta.label}</span>}
    </span>
  );
};

export const AssignmentLegend: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-neutral-200 bg-[#F7F7F7] px-4 py-2.5 rounded-md">
      <span className="text-xs font-semibold text-black whitespace-nowrap">Assignment Legend</span>
      <div className={`flex flex-wrap items-center ${compact ? 'gap-x-3 gap-y-1.5' : 'gap-x-4 gap-y-2'}`}>
        {ASSIGNMENT_CODES.map((code) => {
          const meta = ASSIGNMENT_META[code];
          return (
            <div key={code} className="flex items-center gap-1.5 text-xs text-neutral-700 whitespace-nowrap">
              <AssignmentBadge code={code} size="sm" />
              <span>{meta.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
