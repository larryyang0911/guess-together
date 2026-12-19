import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Icon, type IconName } from '../components/Icon';
import { Button, Sheet } from '../components/ui';
import { useStore } from '../store';
import { SCORING } from '@shared/constants';

export default function MainMenu() {
  const navigate = useNavigate();
  const profile = useStore((s) => s.profile);
  const session = useStore((s) => s.session);
  const room = useStore((s) => s.room);
  const [rules, setRules] = useState(false);

  return (
    <div className="flex h-full flex-col">
      <header className="pt-safe px-safe shrink-0">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between">
          <button
            onClick={() => navigate('/profile')}
            className="-ml-1 flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 transition hover:bg-white/[0.05]"
            aria-label="個人檔案"
          >
            <Avatar avatar={profile.avatar} size={34} />
            <span className="max-w-[140px] truncate text-[14px] font-medium text-soft">{profile.name || '設定暱稱'}</span>
          </button>
          <button onClick={() => navigate('/settings')} aria-label="設定" className="flex h-11 w-11 items-center justify-center rounded-xl text-soft-muted hover:bg-white/[0.06] hover:text-soft">
            <Icon name="settings" size={21} />
          </button>
        </div>
      </header>

      <main className="scroll-area px-safe min-h-0 flex-1">
        <div className="mx-auto grid min-h-full max-w-5xl items-center gap-10 py-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <section className="animate-fade-up text-center lg:text-left">
            <Logo />
            <h1 className="mt-7 font-display text-[40px] font-bold leading-[1.02] tracking-[-0.02em] text-soft sm:text-[56px] lg:text-[64px]">
              GUESS
              <br />
              <span className="bg-gradient-to-r from-accent-300 via-accent-400 to-[#7dd3fc] bg-clip-text text-transparent">TOGETHER</span>
            </h1>
            <p className="mx-auto mt-4 max-w-sm text-[16px] leading-relaxed text-soft-muted lg:mx-0">
              輪流出題、互相提問、一起推理。
              <br className="hidden sm:block" />
              和朋友在同一個房間裡猜出彼此心中的答案。
            </p>
          </section>

          <section className="mx-auto w-full max-w-md animate-fade-up [animation-delay:80ms]">
            {session && room && (
              <button
                onClick={() => navigate(`/room/${room.code}`)}
                className="surface mb-4 flex w-full items-center gap-3 p-4 text-left transition hover:bg-white/[0.06]"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-500/15 text-accent-300">
                  <Icon name="door" />
                </span>
                <span className="flex-1">
                  <span className="block text-[15px] font-semibold text-soft">回到房間 {room.code}</span>
                  <span className="block text-[13px] text-soft-dim">{room.status === 'playing' ? '遊戲進行中' : room.status === 'finished' ? '查看結果' : '等待大廳'}</span>
                </span>
                <Icon name="chevron" className="text-soft-dim" />
              </button>
            )}
            <div className="surface space-y-3 p-5">
              <Button size="lg" block icon="plus" onClick={() => navigate('/create')}>
                建立房間
              </Button>
              <Button size="lg" block variant="secondary" icon="users" onClick={() => navigate('/join')}>
                加入房間
              </Button>
            </div>
            <nav className="mt-4 grid grid-cols-3 gap-3">
              <MenuTile icon="question" label="玩法說明" onClick={() => setRules(true)} />
              <MenuTile icon="user" label="個人檔案" onClick={() => navigate('/profile')} />
              <MenuTile icon="settings" label="設定" onClick={() => navigate('/settings')} />
            </nav>
          </section>
        </div>
      </main>

      <footer className="pb-safe-2 px-safe shrink-0 pt-2 text-center text-[12px] text-soft-dim">支援 iPhone・iPad・電腦瀏覽器，免安裝</footer>

      <Sheet open={rules} onClose={() => setRules(false)} title="玩法說明">
        <ol className="space-y-4 pb-4 text-[15px] leading-relaxed text-soft-muted">
          <Rule n={1} title="建立或加入房間">房主建立房間並分享 4 碼房間代碼，2–8 位玩家加入並按下「準備」。</Rule>
          <Rule n={2} title="輪流出題">每回合由一位玩家擔任出題者，秘密輸入任何答案：人物、動物、電影、品牌……都可以，也能加上可接受的其他說法。</Rule>
          <Rule n={3} title="提問">其他玩家可以問「是非題」（是／否／不確定）或「開放式問題」，出題者負責回答。</Rule>
          <Rule n={4} title="猜答案">隨時可以送出猜測。提問和猜答案是分開的按鈕，不用擔心按錯。</Rule>
          <Rule n={5} title="計分">
            第一位猜對 +{SCORING.firstCorrect}，之後猜對 +{SCORING.laterCorrect}，出題者完成回合 +{SCORING.setterComplete}。每位玩家都出完題後，分數最高者獲勝！
          </Rule>
        </ol>
      </Sheet>
    </div>
  );
}

function Rule({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-500/15 text-[13px] font-bold text-accent-300">{n}</span>
      <span>
        <span className="block font-semibold text-soft">{title}</span>
        {children}
      </span>
    </li>
  );
}

function MenuTile({ icon, label, onClick }: { icon: IconName; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="surface flex flex-col items-center gap-2 py-4 text-[13px] text-soft-muted transition hover:bg-white/[0.06] hover:text-soft active:scale-[0.98]">
      <Icon name={icon} size={22} />
      {label}
    </button>
  );
}

export function Logo({ size = 64 }: { size?: number }) {
  return (
    <div className="inline-flex" style={{ width: size, height: size }}>
      <svg viewBox="0 0 512 512" width={size} height={size} aria-hidden="true">
        <defs>
          <linearGradient id="lg-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1c2340" />
            <stop offset="1" stopColor="#0f1528" />
          </linearGradient>
          <linearGradient id="lg-ac" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c4b5fd" />
            <stop offset="1" stopColor="#7c3aed" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="120" fill="url(#lg-bg)" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
        <circle cx="206" cy="232" r="96" fill="none" stroke="url(#lg-ac)" strokeWidth="34" />
        <circle cx="306" cy="280" r="96" fill="none" stroke="#e9eaf3" strokeOpacity=".9" strokeWidth="34" />
        <circle cx="256" cy="256" r="18" fill="#c4b5fd" />
      </svg>
    </div>
  );
}
