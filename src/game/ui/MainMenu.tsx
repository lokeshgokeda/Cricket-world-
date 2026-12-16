import { ChevronRight, Coins, Trophy, Zap } from "lucide-react";
import { levelInfo, type Profile } from "../sim/league";

interface Props {
  profile: Profile;
  onLeague: () => void;
  onQuickPlay: () => void;
}

/** First screen. Cricket League is the main mode; every older mode lives under Quick Play. */
export function MainMenu({ profile, onLeague, onQuickPlay }: Props) {
  const lv = levelInfo(profile.xp);
  return (
    <div className="absolute inset-0 z-30 overflow-y-auto bg-background/95 px-4 py-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl" role="dialog" aria-modal="true" aria-label="Main menu">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-4 pb-8">
        <div className="text-center">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-primary text-primary-foreground"><Trophy className="size-9" /></div>
          <h1 className="mt-3 font-display text-5xl leading-none font-bold tracking-wide">CRICKET LEAGUE</h1>
          <p className="mt-2 text-sm text-muted-foreground">Bat, bowl and climb from Bronze to Legend.</p>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3" data-testid="profile-chip">
          <div>
            <div className="font-display text-xl leading-none font-bold">{profile.name}</div>
            <div className="mt-1 text-xs text-muted-foreground">Level {lv.level} · {lv.into}/{lv.needed} XP</div>
          </div>
          <div className="flex items-center gap-1 font-display text-xl font-bold text-primary"><Coins className="size-5" />{profile.coins}</div>
        </div>
        <button type="button" onClick={onLeague} className="flex h-16 items-center justify-center gap-2 rounded-xl bg-primary font-display text-2xl font-bold tracking-wider text-primary-foreground active:scale-[0.99]" data-testid="open-league">
          <Trophy className="size-6" />CRICKET LEAGUE<ChevronRight className="size-6" />
        </button>
        <button type="button" onClick={onQuickPlay} className="flex h-14 items-center justify-center gap-2 rounded-xl border border-border bg-card font-display text-xl font-bold tracking-wider active:scale-[0.99]">
          <Zap className="size-5" />QUICK PLAY &amp; OTHER MODES
        </button>
      </div>
    </div>
  );
}
