import { useState } from "react";
import { ChevronLeft, ChevronRight, Coins, Lock, Trophy } from "lucide-react";
import type { Standing } from "../sim/competition";
import { HAIR_COLORS, KITS, MAX_UPGRADE_LEVEL, OVER_OPTIONS, SKIN_TONES, TIERS, UPGRADES, buyUpgrade, canBuy, levelInfo, upgradeCost, type LeagueOvers, type Profile } from "../sim/league";
import { LEAGUE_GROUNDS } from "../sim/data";
import { TEAMS } from "../sim/teams";

export interface SeasonSummary {
  tierIndex: number;
  label: string;
  opponent: string;
  player: string;
  overs: number;
  table: Standing[];
}
interface Props {
  profile: Profile;
  /** the season in progress, if any */
  season: SeasonSummary | null;
  onProfile: (p: Profile) => void;
  onStart: (tierIndex: number, team: string, overs: LeagueOvers) => void;
  onContinue: () => void;
  onBack: () => void;
}
type Tab = "PLAY" | "UPGRADES" | "PROFILE";

const btn = "flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-primary font-display text-2xl font-bold tracking-wider text-primary-foreground active:scale-[0.99]";

/** Cricket League home: pick a tier and season, spend coins, see your profile. */
export function LeagueHub({ profile, season, onProfile, onStart, onContinue, onBack }: Props) {
  const [tab, setTab] = useState<Tab>("PLAY");
  const [tierIndex, setTierIndex] = useState(() => season?.tierIndex ?? profile.unlockedTier);
  const [team, setTeam] = useState(profile.team);
  const [overs, setOvers] = useState<LeagueOvers>(profile.overs);
  const lv = levelInfo(profile.xp);
  const tier = TIERS[tierIndex]!;
  const active = season && season.tierIndex === tierIndex ? season : null;
  return (
    <div className="absolute inset-0 z-30 overflow-y-auto bg-background/95 px-4 py-[max(1rem,env(safe-area-inset-top))] backdrop-blur-xl" role="dialog" aria-modal="true" aria-label="Cricket League">
      <div className="mx-auto w-full max-w-md pb-8">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onBack} aria-label="Back to menu" className="grid size-11 place-items-center rounded-xl border border-border bg-card active:scale-95"><ChevronLeft className="size-5" /></button>
          <h1 className="font-display text-3xl leading-none font-bold tracking-wide">CRICKET LEAGUE</h1>
          <div className="ml-auto flex items-center gap-1 font-display text-xl font-bold text-primary" data-testid="coins"><Coins className="size-5" />{profile.coins}</div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-border bg-card p-1" role="tablist">
          {(["PLAY", "UPGRADES", "PROFILE"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`h-11 rounded-lg font-display text-base font-bold tracking-wider ${tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{t}</button>
          ))}
        </div>

        {tab === "PLAY" && (
          <div className="mt-4 grid gap-4">
            <div className="grid gap-2" role="radiogroup" aria-label="League tier">
              {TIERS.map((t, i) => {
                const locked = i > profile.unlockedTier;
                return (
                  <button key={t.id} type="button" role="radio" aria-checked={i === tierIndex} disabled={locked} onClick={() => setTierIndex(i)} className={`flex items-center justify-between rounded-xl border p-3 text-left disabled:opacity-50 ${i === tierIndex ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}>
                    <div>
                      <div className="font-display text-xl leading-none font-bold tracking-wide">{t.name.toUpperCase()}</div>
                      <div className={`mt-1 text-xs ${i === tierIndex ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{t.difficulty} opponents · {profile.titles[i]} title{profile.titles[i] === 1 ? "" : "s"}</div>
                      <div className={`text-xs ${i === tierIndex ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{t.grounds.map((g) => LEAGUE_GROUNDS.find((x) => x.id === g)?.name ?? g.toUpperCase()).join(" · ")}</div>
                    </div>
                    {locked ? <Lock className="size-5" /> : i === tierIndex ? <Trophy className="size-5" /> : null}
                  </button>
                );
              })}
              {profile.unlockedTier < TIERS.length - 1 && <p className="text-xs text-muted-foreground">Win a season to unlock the next league.</p>}
            </div>

            {active ? (
              <div className="rounded-xl border border-border bg-card p-3" data-testid="season-progress">
                <div className="flex items-center justify-between font-display text-lg font-bold"><span>{active.label}</span><span className="text-muted-foreground">{active.overs} overs</span></div>
                <div className="text-sm text-muted-foreground">Next: {active.player} vs {active.opponent}</div>
                <div className="mt-2 grid gap-1">
                  {active.table.map((s, i) => <div key={s.team} className={`flex justify-between text-sm ${s.team === active.player ? "font-semibold text-primary" : ""}`}><span>{i + 1}. {s.team}</span><span>{s.points} pts · {s.played} played</span></div>)}
                </div>
              </div>
            ) : (
              <>
                <label className="text-xs font-semibold tracking-widest text-muted-foreground">
                  YOUR TEAM
                  <select value={team} onChange={(e) => setTeam(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-border bg-card px-3 font-sans text-base font-semibold text-card-foreground">
                    {TEAMS.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                  </select>
                </label>
                <div>
                  <div className="text-xs font-semibold tracking-widest text-muted-foreground">MATCH LENGTH</div>
                  <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl border border-border bg-card p-1" role="radiogroup" aria-label="Overs">
                    {OVER_OPTIONS.map((o) => <button key={o} type="button" role="radio" aria-checked={overs === o} onClick={() => setOvers(o)} className={`h-11 rounded-lg font-display text-base font-bold ${overs === o ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{o} OVERS</button>)}
                  </div>
                </div>
              </>
            )}

            {active && <button type="button" onClick={onContinue} className={btn} data-testid="continue-season">CONTINUE SEASON<ChevronRight className="size-6" /></button>}
            <button type="button" disabled={tierIndex > profile.unlockedTier} onClick={() => onStart(tierIndex, active ? active.player : team, active ? (active.overs as LeagueOvers) : overs)} className={active ? "h-12 w-full rounded-xl border border-border font-display text-lg font-bold tracking-wider active:scale-[0.99]" : btn} data-testid="start-season">
              {active ? "RESTART SEASON" : `START ${tier.name.toUpperCase()}`}{!active && <ChevronRight className="size-6" />}
            </button>
            <p className="text-center text-xs text-muted-foreground">Seven league matches, then semi-final and final. Win the title to rise a league.</p>
          </div>
        )}

        {tab === "UPGRADES" && (
          <div className="mt-4 grid gap-2">
            {UPGRADES.map((u) => {
              const level = profile.upgrades[u.id];
              const maxed = level >= MAX_UPGRADE_LEVEL;
              return (
                <div key={u.id} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3" data-testid={`upgrade-${u.id}`}>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xl leading-none font-bold tracking-wide">{u.name.toUpperCase()}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{u.blurb}</div>
                    <div className="mt-2 flex gap-1" aria-label={`Level ${level} of ${MAX_UPGRADE_LEVEL}`}>
                      {Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < level ? "bg-primary" : "bg-border"}`} />)}
                    </div>
                  </div>
                  <button type="button" disabled={maxed || !canBuy(profile, u.id)} onClick={() => onProfile(buyUpgrade(profile, u.id))} className="flex h-11 min-w-20 items-center justify-center gap-1 rounded-lg bg-primary px-3 font-display text-base font-bold text-primary-foreground active:scale-95 disabled:opacity-40">
                    {maxed ? "MAX" : <><Coins className="size-4" />{upgradeCost(u.id, level)}</>}
                  </button>
                </div>
              );
            })}
            <p className="text-xs text-muted-foreground">Upgrades are saved on this device. Bat: bigger sweet spot. Power: harder hits. Timing: wider PERFECT and GOOD windows. Pace and Spin: faster, more accurate, more movement when you bowl. Kit: new designs.</p>
          </div>
        )}

        {tab === "PROFILE" && (
          <div className="mt-4 grid gap-4">
            <label className="text-xs font-semibold tracking-widest text-muted-foreground">
              PLAYER NAME
              <input value={profile.name} maxLength={16} onChange={(e) => onProfile({ ...profile, name: e.target.value })} className="mt-2 h-12 w-full rounded-xl border border-border bg-card px-3 font-sans text-base font-semibold text-card-foreground" />
            </label>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="flex items-baseline justify-between"><span className="font-display text-2xl font-bold">LEVEL {lv.level}</span><span className="text-sm text-muted-foreground">{lv.into}/{lv.needed} XP</span></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-border"><div className="h-full bg-primary" style={{ width: `${(lv.into / lv.needed) * 100}%` }} /></div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3" data-testid="kit-picker">
              <div className="text-xs font-semibold tracking-widest text-muted-foreground">KIT</div>
              <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Kit design">
                {KITS.map((k, i) => {
                  const locked = k.unlock > profile.upgrades.kit;
                  const color = k.primary ?? "#2f6df0";
                  return (
                    <button key={k.id} type="button" role="radio" aria-checked={profile.kit === i} disabled={locked} onClick={() => onProfile({ ...profile, kit: i })} className={`relative overflow-hidden rounded-lg border p-2 text-center disabled:opacity-40 ${profile.kit === i ? "border-primary" : "border-border"}`}>
                      <div className="mx-auto h-8 w-12 rounded-md" style={{ background: k.pattern === "hoops" ? `repeating-linear-gradient(0deg, ${color} 0 6px, ${k.trim} 6px 9px)` : k.pattern === "sash" ? `linear-gradient(135deg, ${color} 40%, ${k.trim} 40% 55%, ${color} 55%)` : k.pattern === "stripe" ? `linear-gradient(90deg, ${color} 42%, ${k.trim} 42% 58%, ${color} 58%)` : color }} />
                      <div className="mt-1 font-display text-xs font-bold tracking-wider">{k.name.toUpperCase()}</div>
                      {locked && <Lock className="absolute top-1 right-1 size-3" />}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">Raise the Kit upgrade to unlock more designs.</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-3" data-testid="look-picker">
              <div className="text-xs font-semibold tracking-widest text-muted-foreground">LOOK</div>
              <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Skin tone">
                {SKIN_TONES.map((c, i) => <button key={c} type="button" role="radio" aria-checked={profile.look.skin === i} aria-label={`Skin tone ${i + 1}`} onClick={() => onProfile({ ...profile, look: { ...profile.look, skin: i } })} className={`size-9 rounded-full border-2 ${profile.look.skin === i ? "border-primary" : "border-border"}`} style={{ background: "#" + c.toString(16).padStart(6, "0") }} />)}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Hair colour">
                {HAIR_COLORS.map((c, i) => <button key={c} type="button" role="radio" aria-checked={profile.look.hair === i} aria-label={`Hair colour ${i + 1}`} onClick={() => onProfile({ ...profile, look: { ...profile.look, hair: i } })} className={`size-9 rounded-full border-2 ${profile.look.hair === i ? "border-primary" : "border-border"}`} style={{ background: "#" + c.toString(16).padStart(6, "0") }} />)}
                <button type="button" role="switch" aria-checked={profile.look.beard} onClick={() => onProfile({ ...profile, look: { ...profile.look, beard: !profile.look.beard } })} className={`ml-auto h-9 rounded-lg px-3 font-display text-sm font-bold tracking-wider ${profile.look.beard ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"}`}>BEARD</button>
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="text-xs font-semibold tracking-widest text-muted-foreground">TROPHIES</div>
              <div className="mt-2 grid gap-1">
                {TIERS.map((t, i) => <div key={t.id} className="flex justify-between text-sm"><span>{t.name}</span><span className="font-semibold">{profile.titles[i]}</span></div>)}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
