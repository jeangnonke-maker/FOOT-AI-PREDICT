import { useState } from 'react';
import type { User } from 'firebase/auth';
import { RefreshCw, Trash2 } from 'lucide-react';
import type { SavedPrediction } from '../types/football.ts';
import { formatFrenchDateTime } from './MatchCard.tsx';

interface HistoryViewProps {
  user: User | null;
  isAdmin: boolean;
  predictions: SavedPrediction[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onGoToMatches: () => void;
}

export function HistoryView({
  user,
  isAdmin,
  predictions,
  loading,
  onRefresh,
  onDelete,
  onGoToMatches,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<'all' | 'official' | 'mine'>('all');
  const [syncing, setSyncing] = useState(false);

  const visible = predictions.filter((p) => {
    if (filter === 'official') return p.isOfficial;
    if (filter === 'mine') return user && p.authorId === user.uid;
    return true;
  });

  const evaluated = predictions.filter((p) => p.outcomeStatus !== 'pending');
  const exactCount = evaluated.filter((p) => p.outcomeStatus === 'exact').length;
  const correctWinnerCount = evaluated.filter(
    (p) => p.outcomeStatus === 'exact' || p.outcomeStatus === 'correct_winner',
  ).length;
  const accuracy =
    evaluated.length > 0 ? Math.round((correctWinnerCount / evaluated.length) * 100) : null;

  async function handleSync() {
    setSyncing(true);
    try {
      await onRefresh();
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold tracking-[1.7px] text-[#b7f36b]">
            SUIVI DES RÉSULTATS
          </div>
          <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.15] font-extrabold my-2">
            Historique des prédictions
          </h1>
          <p className="text-[#9b9b9b] mt-1">
            Performances calculées en comparant les prédictions Firestore aux scores officiels Football-Data.org.
          </p>
        </div>

        <button
          type="button"
          disabled={syncing || loading}
          onClick={handleSync}
          className="min-h-[48px] px-4 py-2.5 rounded-[10px] bg-[#242424] border border-[#373737] text-sm font-bold inline-flex items-center gap-2 hover:bg-[#2d2d2d]"
        >
          <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
          <span>Actualiser les scores</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-6">
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Total enregistré</div>
          <div className="font-mono-num text-[27px] font-extrabold mt-2">{predictions.length}</div>
          <div className="text-[11px] text-[#888888]">Firestore /predictions</div>
        </div>
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Matchs terminés</div>
          <div className="font-mono-num text-[27px] font-extrabold mt-2">{evaluated.length}</div>
          <div className="text-[11px] text-[#888888]">Scores officiels vérifiés</div>
        </div>
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Scores exacts</div>
          <div className="font-mono-num text-[27px] font-extrabold mt-2 text-[#b7f36b]">
            {exactCount}
          </div>
          <div className="text-[11px] text-[#888888]">Prédiction exacte</div>
        </div>
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Précision 1X2</div>
          <div className="font-mono-num text-[27px] font-extrabold mt-2 text-[#b7f36b]">
            {accuracy !== null ? `${accuracy}%` : '—'}
          </div>
          <div className="text-[11px] text-[#888888]">
            {evaluated.length > 0 ? `${correctWinnerCount}/${evaluated.length} réussis` : 'En attente de résultats'}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {(
          [
            { id: 'all', label: 'Toutes' },
            { id: 'official', label: 'Officielles' },
            { id: 'mine', label: 'Mes pronostics' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`min-h-[44px] px-4 py-2 rounded-[10px] text-xs font-bold border transition-colors ${
              filter === tab.id
                ? 'bg-[#26351b] text-[#b7f36b] border-[#4f7036]'
                : 'bg-[#141414] text-[#bbbbbb] border-[#292929] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-6">
          <h3 className="text-base font-bold mb-1">Aucune prédiction enregistrée dans cette vue</h3>
          <p className="text-sm text-[#9b9b9b] mb-4">
            Ouvre l&apos;onglet Matchs &amp; prédictions et clique sur &laquo; Sauvegarder &raquo; ou &laquo; Publier &raquo; pour suivre un match réel dans Firestore.
          </p>
          <button
            type="button"
            onClick={onGoToMatches}
            className="min-h-[48px] px-5 py-2.5 rounded-[10px] bg-[#b7f36b] text-[#111111] font-extrabold text-sm"
          >
            Explorer les matchs →
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto border border-[#292929] rounded-[14px] bg-[#121212]">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="text-[#888888] text-[11px] uppercase tracking-wider border-b border-[#292929]">
                <th className="text-left p-3.5">Match</th>
                <th className="text-left p-3.5">Date</th>
                <th className="text-left p-3.5">Score prévu</th>
                <th className="text-left p-3.5">Score réel</th>
                <th className="text-left p-3.5">Statut</th>
                <th className="text-right p-3.5">Action</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => {
                const canDelete =
                  isAdmin || (user && item.authorId === user.uid && !item.isOfficial);
                return (
                  <tr key={item.id} className="border-b border-[#222222] last:border-b-0">
                    <td className="p-3.5">
                      <div className="font-bold">
                        {item.homeTeam} vs {item.awayTeam}
                      </div>
                      <div className="text-xs text-[#9b9b9b]">
                        {item.competitionName}
                        {item.isOfficial ? ' · Officiel' : ' · Personnel'}
                      </div>
                    </td>
                    <td className="p-3.5 text-xs text-[#9b9b9b] whitespace-nowrap">
                      {formatFrenchDateTime(item.utcDate)}
                    </td>
                    <td className="p-3.5 font-mono-num font-bold">
                      {item.predictedHome} - {item.predictedAway}{' '}
                      <span className="text-xs text-[#9b9b9b] font-normal">
                        ({item.confidence}%)
                      </span>
                    </td>
                    <td className="p-3.5 font-mono-num font-bold">
                      {item.actualHome !== null && item.actualAway !== null
                        ? `${item.actualHome} - ${item.actualAway}`
                        : '—'}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`inline-block text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                          item.outcomeStatus === 'exact' ||
                          item.outcomeStatus === 'correct_winner'
                            ? 'bg-[#1d2b19] text-[#b7f36b]'
                            : item.outcomeStatus === 'missed'
                              ? 'bg-[#321d1d] text-[#ff9999]'
                              : 'bg-[#28221a] text-[#e7c77a]'
                        }`}
                      >
                        {item.outcomeStatus === 'exact'
                          ? 'Score exact'
                          : item.outcomeStatus === 'correct_winner'
                            ? 'Bon vainqueur'
                            : item.outcomeStatus === 'missed'
                              ? 'Manqué'
                              : 'En attente'}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => onDelete(item.id)}
                          aria-label="Supprimer cette prédiction"
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-[8px] bg-[#2a1818] text-[#ff9999] hover:bg-[#3a2020]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
