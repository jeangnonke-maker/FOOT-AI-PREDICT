import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { fetchMatchDetail } from '../services/footballApi.ts';
import type { FootballMatch, MatchDetailResponse } from '../types/football.ts';
import { formatFrenchDateTime, formatMatchStatus } from './MatchCard.tsx';

interface MatchDetailModalProps {
  match: FootballMatch | null;
  onClose: () => void;
}

export function MatchDetailModal({ match, onClose }: MatchDetailModalProps) {
  const [detail, setDetail] = useState<MatchDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!match) {
      setDetail(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchMatchDetail(match.id)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Impossible de charger les détails.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [match]);

  if (!match) return null;

  const activeMatch = detail?.match || match;
  const { prediction } = activeMatch;
  const status = formatMatchStatus(activeMatch.status);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Analyse ${activeMatch.homeTeam.shortName} contre ${activeMatch.awayTeam.shortName}`}
      onClick={onClose}
    >
      <div
        className="bg-[#121212] border border-[#292929] rounded-[20px] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 text-[#f5f5f5]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#292929]">
          <div>
            <div className="text-[11px] font-bold tracking-[1.5px] text-[#b7f36b] uppercase">
              {activeMatch.competition.name} · {status.label}
            </div>
            <h2 className="text-xl font-extrabold mt-1">
              {activeMatch.homeTeam.name} vs {activeMatch.awayTeam.name}
            </h2>
            <p className="text-xs text-[#9b9b9b] mt-1">
              {formatFrenchDateTime(activeMatch.utcDate)}
              {activeMatch.venue ? ` · ${activeMatch.venue}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l'analyse"
            className="min-h-[44px] min-w-[44px] rounded-[10px] bg-[#1f1f1f] border border-[#333333] flex items-center justify-center text-[#f5f5f5] hover:bg-[#2a2a2a]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-5">
          <div className="bg-[#191919] border border-[#292929] rounded-[12px] p-3.5">
            <div className="text-[11px] text-[#9b9b9b]">Score estimé</div>
            <div className="font-mono-num text-2xl font-black text-[#b7f36b] mt-1">
              {prediction.predictedHome} - {prediction.predictedAway}
            </div>
          </div>
          <div className="bg-[#191919] border border-[#292929] rounded-[12px] p-3.5">
            <div className="text-[11px] text-[#9b9b9b]">Buts attendus (xG)</div>
            <div className="font-mono-num text-lg font-bold mt-1">
              {prediction.expectedGoalsHome} / {prediction.expectedGoalsAway}
            </div>
          </div>
          <div className="bg-[#191919] border border-[#292929] rounded-[12px] p-3.5">
            <div className="text-[11px] text-[#9b9b9b]">Plus de 2,5 buts</div>
            <div className="font-mono-num text-lg font-bold mt-1">{prediction.over25}%</div>
          </div>
          <div className="bg-[#191919] border border-[#292929] rounded-[12px] p-3.5">
            <div className="text-[11px] text-[#9b9b9b]">Les 2 marquent</div>
            <div className="font-mono-num text-lg font-bold mt-1">{prediction.btts}%</div>
          </div>
        </div>

        <div className="bg-[#191919] border border-[#292929] rounded-[14px] p-4 mb-5">
          <div className="text-xs font-bold text-[#f5f5f5] mb-1">Base statistique du modèle</div>
          <p className="text-xs text-[#9b9b9b] m-0">{prediction.basis}</p>
          <div className="mt-3 text-xs text-[#b7f36b] font-semibold">
            Option conseillée : {prediction.recommendedPick} ({prediction.confidence}% de confiance)
          </div>
        </div>

        {(prediction.homeStats || prediction.awayStats) && (
          <div className="mb-5">
            <h3 className="text-sm font-bold mb-2.5">Comparaison au classement officiel</h3>
            <div className="overflow-x-auto border border-[#292929] rounded-[12px] bg-[#141414]">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-[#9b9b9b] border-b border-[#292929]">
                    <th className="text-left p-3">Équipe</th>
                    <th className="text-right p-3">Pos</th>
                    <th className="text-right p-3">J</th>
                    <th className="text-right p-3">Pts</th>
                    <th className="text-right p-3">BP / BC</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {prediction.homeStats && (
                    <tr className="border-b border-[#222222]">
                      <td className="p-3 font-sans font-semibold">{activeMatch.homeTeam.shortName}</td>
                      <td className="p-3 text-right">{prediction.homeStats.position}e</td>
                      <td className="p-3 text-right">{prediction.homeStats.playedGames}</td>
                      <td className="p-3 text-right font-bold text-[#b7f36b]">
                        {prediction.homeStats.points}
                      </td>
                      <td className="p-3 text-right">
                        {prediction.homeStats.goalsFor} / {prediction.homeStats.goalsAgainst}
                      </td>
                    </tr>
                  )}
                  {prediction.awayStats && (
                    <tr>
                      <td className="p-3 font-sans font-semibold">{activeMatch.awayTeam.shortName}</td>
                      <td className="p-3 text-right">{prediction.awayStats.position}e</td>
                      <td className="p-3 text-right">{prediction.awayStats.playedGames}</td>
                      <td className="p-3 text-right font-bold text-[#b7f36b]">
                        {prediction.awayStats.points}
                      </td>
                      <td className="p-3 text-right">
                        {prediction.awayStats.goalsFor} / {prediction.awayStats.goalsAgainst}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div>
          <h3 className="text-sm font-bold mb-2.5">Confrontations directes récentes (H2H)</h3>
          {loading && (
            <div className="text-xs text-[#9b9b9b] p-4 border border-[#292929] rounded-[12px]">
              Chargement des confrontations directes…
            </div>
          )}
          {error && (
            <div className="text-xs text-[#ff9999] p-4 border border-[#4a2626] bg-[#241414] rounded-[12px]">
              {error}
            </div>
          )}
          {!loading && !error && detail?.head2head && detail.head2head.recentMatches.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs text-[#9b9b9b] mb-2">
                Sur {detail.head2head.numberOfMatches} matchs récents : {detail.head2head.homeTeam.wins} victoires{' '}
                {activeMatch.homeTeam.shortName}, {detail.head2head.homeTeam.draws} nuls,{' '}
                {detail.head2head.awayTeam.wins} victoires {activeMatch.awayTeam.shortName}.
              </div>
              {detail.head2head.recentMatches.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-[10px] bg-[#181818] border border-[#272727] text-xs"
                >
                  <span className="text-[#9b9b9b] shrink-0">
                    {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' }).format(
                      new Date(h.utcDate),
                    )}
                  </span>
                  <span className="truncate font-medium">
                    {h.homeTeam} vs {h.awayTeam}
                  </span>
                  <span className="font-mono-num font-bold text-[#b7f36b] shrink-0">
                    {h.homeScore ?? '-'} : {h.awayScore ?? '-'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            !loading &&
            !error && (
              <p className="text-xs text-[#9b9b9b]">
                Aucune confrontation directe récente disponible dans l'API pour cette affiche.
              </p>
            )
          )}
        </div>
      </div>
    </div>
  );
}
