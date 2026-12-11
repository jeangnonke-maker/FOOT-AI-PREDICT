import { useState } from 'react';
import { Bookmark, Check, ChevronRight, ShieldCheck } from 'lucide-react';
import type { FootballMatch } from '../types/football.ts';

interface TeamCrestProps {
  crest: string;
  name: string;
  tla: string;
}

function TeamCrest({ crest, name, tla }: TeamCrestProps) {
  const [failed, setFailed] = useState(false);

  if (!crest || failed) {
    return (
      <div className="w-10 h-10 rounded-xl bg-[#1d1d1d] border border-[#2f2f2f] flex items-center justify-center text-xs font-bold text-[#b7f36b] mx-auto shrink-0">
        {tla.slice(0, 3)}
      </div>
    );
  }

  return (
    <img
      src={crest}
      alt={`Écusson ${name}`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-10 h-10 object-contain mx-auto shrink-0"
    />
  );
}

export function formatMatchStatus(status: FootballMatch['status']): {
  label: string;
  tone: 'live' | 'finished' | 'upcoming' | 'muted';
} {
  switch (status) {
    case 'IN_PLAY':
    case 'PAUSED':
      return { label: status === 'PAUSED' ? 'Mi-temps' : 'En direct', tone: 'live' };
    case 'FINISHED':
      return { label: 'Terminé', tone: 'finished' };
    case 'POSTPONED':
      return { label: 'Reporté', tone: 'muted' };
    case 'CANCELLED':
      return { label: 'Annulé', tone: 'muted' };
    default:
      return { label: 'À venir', tone: 'upcoming' };
  }
}

export function formatFrenchDateTime(utcDate: string): string {
  const date = new Date(utcDate);
  if (Number.isNaN(date.getTime())) return utcDate;
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

interface MatchCardProps {
  match: FootballMatch;
  isSaved?: boolean;
  isAdmin?: boolean;
  saving?: boolean;
  onSavePrediction?: (match: FootballMatch, asOfficial: boolean) => void;
  onOpenDetail?: (match: FootballMatch) => void;
}

export function MatchCard({
  match,
  isSaved = false,
  isAdmin = false,
  saving = false,
  onSavePrediction,
  onOpenDetail,
}: MatchCardProps) {
  const statusInfo = formatMatchStatus(match.status);
  const { prediction } = match;
  const hasRealScore =
    (match.status === 'FINISHED' || match.status === 'IN_PLAY' || match.status === 'PAUSED') &&
    match.score.fullTime.home !== null &&
    match.score.fullTime.away !== null;

  return (
    <article className="bg-[#121212] border border-[#292929] rounded-[15px] p-[18px] flex flex-col justify-between gap-4 transition-colors hover:border-[#3c3c3c]">
      <div>
        <div className="flex items-center justify-between gap-2 text-xs text-[#9b9b9b] mb-3.5">
          <span className="truncate">
            {match.competition.name} · {formatFrenchDateTime(match.utcDate)}
          </span>
          <span
            className={`shrink-0 text-[11px] font-semibold px-2.5 py-1 rounded-full ${
              statusInfo.tone === 'live'
                ? 'bg-[#26351b] text-[#b7f36b]'
                : statusInfo.tone === 'finished'
                  ? 'bg-[#1f2937] text-[#cbd5e1]'
                  : 'bg-[#202020] text-[#cccccc]'
            }`}
          >
            {statusInfo.label}
          </span>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center text-center gap-3">
          <div className="min-w-0">
            <TeamCrest
              crest={match.homeTeam.crest}
              name={match.homeTeam.shortName}
              tla={match.homeTeam.tla}
            />
            <div className="font-bold text-[15px] text-[#f5f5f5] mt-2 truncate">
              {match.homeTeam.shortName}
            </div>
            <div className="text-[11px] text-[#9b9b9b] mt-0.5">
              Domicile
              {prediction.homeStats ? ` · ${prediction.homeStats.position}e` : ''}
            </div>
          </div>

          <div className="px-2">
            {hasRealScore ? (
              <div className="font-mono-num text-2xl font-extrabold text-[#f5f5f5]">
                {match.score.fullTime.home} - {match.score.fullTime.away}
              </div>
            ) : (
              <div className="text-xs font-semibold text-[#777777] tracking-wider">VS</div>
            )}
          </div>

          <div className="min-w-0">
            <TeamCrest
              crest={match.awayTeam.crest}
              name={match.awayTeam.shortName}
              tla={match.awayTeam.tla}
            />
            <div className="font-bold text-[15px] text-[#f5f5f5] mt-2 truncate">
              {match.awayTeam.shortName}
            </div>
            <div className="text-[11px] text-[#9b9b9b] mt-0.5">
              Extérieur
              {prediction.awayStats ? ` · ${prediction.awayStats.position}e` : ''}
            </div>
          </div>
        </div>

        {/* Probabilities bar */}
        <div className="mt-4 pt-3 border-t border-[#222222]">
          <div className="flex items-center justify-between text-[11px] text-[#9b9b9b] mb-1.5 font-mono-num">
            <span>1: {prediction.probHome}%</span>
            <span>X: {prediction.probDraw}%</span>
            <span>2: {prediction.probAway}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-[#1e1e1e]">
            <div
              style={{ width: `${prediction.probHome}%` }}
              className="bg-[#b7f36b] h-full"
            />
            <div
              style={{ width: `${prediction.probDraw}%` }}
              className="bg-[#666666] h-full"
            />
            <div
              style={{ width: `${prediction.probAway}%` }}
              className="bg-[#4b5563] h-full"
            />
          </div>
        </div>
      </div>

      <div className="border-t border-[#292929] pt-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] text-[#9b9b9b]">Score estimé</div>
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono-num text-[22px] font-black text-[#f5f5f5]">
              {prediction.predictedHome} - {prediction.predictedAway}
            </span>
            <span className="text-xs font-semibold text-[#b7f36b] font-mono-num">
              {prediction.confidence}% conf.
            </span>
          </div>
          <div className="text-[11px] text-[#9b9b9b] mt-0.5">
            {prediction.recommendedPick} · +2.5 buts: {prediction.over25}%
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onSavePrediction && (
            <button
              type="button"
              disabled={saving}
              onClick={() => onSavePrediction(match, isAdmin)}
              className={`min-h-[44px] px-3.5 py-2 rounded-[10px] text-xs font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                isSaved
                  ? 'bg-[#26351b] text-[#b7f36b] border border-[#3f592c]'
                  : 'bg-[#242424] text-[#eeeeee] border border-[#373737] hover:bg-[#2d2d2d]'
              }`}
              title={
                isAdmin
                  ? 'Publier comme pronostic officiel dans Firestore'
                  : 'Enregistrer ce pronostic dans mon historique Firestore'
              }
            >
              {isSaved ? <Check className="w-3.5 h-3.5" /> : isAdmin ? <ShieldCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
              <span>{saving ? 'Enregistrement…' : isSaved ? 'Enregistré' : isAdmin ? 'Publier' : 'Sauvegarder'}</span>
            </button>
          )}
          {onOpenDetail && (
            <button
              type="button"
              onClick={() => onOpenDetail(match)}
              className="min-h-[44px] px-3.5 py-2 rounded-[10px] text-xs font-bold bg-[#191919] text-[#f5f5f5] border border-[#333333] hover:border-[#b7f36b] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Analyse</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
