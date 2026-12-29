import { Button } from '@mimik/ui';
import { Check, MousePointerClick, TriangleAlert } from 'lucide-react';
import { i18n } from '@/core/env';
import type { GuideMeRepair } from '@/core/guideme/session';
import { setRepair } from '@/core/guideme/session';
import { sendMessage } from '@/lib/messaging';

const OUTCOME_KEYS = {
  retaken: 'guideme.repairRetaken',
  kept: 'guideme.repairKept',
  failed: 'guideme.repairFailed',
  'no-page': 'guideme.repairNoPage',
} as const;

interface GuideMeRepairPanelProps {
  repair: GuideMeRepair | null;
  blocked: boolean;
  typing: boolean;
}

export function GuideMeRepairPanel({ repair, blocked, typing }: GuideMeRepairPanelProps) {
  if (!blocked && !repair) return null;
  const picking = repair === 'picking';
  const saved = repair === 'retaken' || repair === 'kept';
  const repaired = saved && !blocked;
  const outcome = picking || (saved && blocked) ? null : repair;

  const Icon = picking ? MousePointerClick : repaired ? Check : TriangleAlert;
  const text = picking
    ? i18n.t(typing ? 'guideme.pickingField' : 'guideme.picking')
    : i18n.t(outcome ? OUTCOME_KEYS[outcome] : 'guideme.roadblock');

  return (
    <div className="mx-4 mb-3 flex flex-col gap-2.5 rounded-lg bg-secondary p-3 text-[12px] leading-relaxed text-foreground">
      <p role="status" className="flex items-start gap-2">
        <Icon size={14} className="shrink-0 mt-0.5 text-accent" />
        {text}
      </p>
      {picking && (
        <Button variant="outline" size="sm" onClick={() => void setRepair(null)}>
          {i18n.t('common.cancel')}
        </Button>
      )}
      {!picking && !repaired && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void sendMessage('guideMePickElement', undefined).catch(() => setRepair('no-page'))}
        >
          {i18n.t('guideme.pickElement')}
        </Button>
      )}
    </div>
  );
}
