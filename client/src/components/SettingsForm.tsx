import { SETTING_BOUNDS } from '@shared/constants';
import type { RoomSettings } from '@shared/types';
import { Segmented, Stepper } from './ui';
import { formatSeconds } from '../hooks';

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-b border-white/[0.05] py-4 last:border-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="text-[15px] font-medium text-soft">{label}</div>
        {hint && <div className="mt-0.5 text-[13px] leading-snug text-soft-dim">{hint}</div>}
      </div>
      <div className="shrink-0 sm:min-w-[220px] sm:max-w-[320px] sm:flex-1 sm:[&>div]:justify-end">{children}</div>
    </div>
  );
}

export function SettingsForm({
  value,
  onChange,
  disabled,
  minPlayers = SETTING_BOUNDS.maxPlayers.min,
}: {
  value: RoomSettings;
  onChange: (v: RoomSettings) => void;
  disabled?: boolean;
  minPlayers?: number;
}) {
  const set = <K extends keyof RoomSettings>(k: K, v: RoomSettings[K]) => onChange({ ...value, [k]: v });
  const B = SETTING_BOUNDS;
  return (
    <div className="px-4 sm:px-5">
      <Row label="人數上限" hint="2 – 8 位玩家">
        <Stepper label="人數上限" value={value.maxPlayers} min={Math.max(B.maxPlayers.min, minPlayers)} max={B.maxPlayers.max} onChange={(v) => set('maxPlayers', v)} format={(v) => `${v} 人`} disabled={disabled} />
      </Row>
      <Row label="每人出題次數" hint="總回合數 = 玩家人數 × 出題次數">
        <Stepper label="每人出題次數" value={value.roundsPerPlayer} min={B.roundsPerPlayer.min} max={B.roundsPerPlayer.max} onChange={(v) => set('roundsPerPlayer', v)} format={(v) => `${v} 次`} disabled={disabled} />
      </Row>
      <Row label="每回合時間" hint="提問與猜答案的時間">
        <Stepper label="每回合時間" value={value.roundSeconds} min={B.roundSeconds.min} max={B.roundSeconds.max} step={15} onChange={(v) => set('roundSeconds', v)} format={(v) => (v >= 60 ? `${formatSeconds(v)} 分` : `${v} 秒`)} disabled={disabled} />
      </Row>
      <Row label="出題時間" hint="出題者輸入秘密答案的時間">
        <Stepper label="出題時間" value={value.setterSeconds} min={B.setterSeconds.min} max={B.setterSeconds.max} step={10} onChange={(v) => set('setterSeconds', v)} format={(v) => `${v} 秒`} disabled={disabled} />
      </Row>
      <Row label="提問模式">
        <Segmented
          value={value.questionMode}
          disabled={disabled}
          onChange={(v) => set('questionMode', v)}
          options={[
            { value: 'both', label: '兩種都可' },
            { value: 'yesno', label: '是非題' },
            { value: 'open', label: '開放式' },
          ]}
        />
      </Row>
      <Row label="回合結束規則" hint={value.endRule === 'all_correct' ? '所有人猜中或時間到才結束' : '第一位玩家猜中就結束'}>
        <Segmented
          value={value.endRule}
          disabled={disabled}
          onChange={(v) => set('endRule', v)}
          options={[
            { value: 'all_correct', label: '全員猜中' },
            { value: 'first_correct', label: '搶答制' },
          ]}
        />
      </Row>
      <Row label="每回合猜測次數" hint="每位玩家每回合可猜幾次">
        <Stepper label="猜測次數" value={value.maxGuesses} min={B.maxGuesses.min} max={B.maxGuesses.max} onChange={(v) => set('maxGuesses', v)} format={(v) => (v === 0 ? '無限制' : `${v} 次`)} disabled={disabled} />
      </Row>
    </div>
  );
}

export function settingsSummary(s: RoomSettings) {
  const mode = { both: '是非題＋開放式', yesno: '是非題', open: '開放式' }[s.questionMode];
  return [
    `每人出題 ${s.roundsPerPlayer} 次`,
    s.roundSeconds >= 60 ? `每回合 ${formatSeconds(s.roundSeconds)} 分` : `每回合 ${s.roundSeconds} 秒`,
    mode,
    s.endRule === 'all_correct' ? '全員猜中' : '搶答制',
    s.maxGuesses ? `每回合 ${s.maxGuesses} 次猜測` : '猜測不限次',
  ];
}
