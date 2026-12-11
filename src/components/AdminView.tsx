import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { RefreshCw, ShieldAlert, UploadCloud } from 'lucide-react';
import { friendlyFirebaseError } from '../firebase.ts';
import {
  loadAdminDashboardData,
  reviewSubscriptionRequest,
  savePredictionToFirestore,
} from '../services/firestoreService.ts';
import type {
  FootballMatch,
  SubscriptionRequestDoc,
  UserProfile,
} from '../types/football.ts';

interface AdminViewProps {
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  matches: FootballMatch[];
  onGoToAccount: () => void;
  onPredictionsPublished: () => Promise<void>;
}

export function AdminView({
  user,
  profile,
  isAdmin,
  matches,
  onGoToAccount,
  onPredictionsPublished,
}: AdminViewProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [requests, setRequests] = useState<SubscriptionRequestDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user || !isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const data = await loadAdminDashboardData();
      setUsers(data.users);
      setRequests(data.requests);
    } catch (err) {
      setError(friendlyFirebaseError(err));
    } finally {
      setLoading(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleDecision(req: SubscriptionRequestDoc, decision: 'approved' | 'rejected') {
    if (!user || !isAdmin) return;
    setError(null);
    setNotice(null);
    try {
      await reviewSubscriptionRequest({
        request: req,
        decision,
        adminUid: user.uid,
      });
      setNotice(
        decision === 'approved'
          ? `Pass activé pour ${req.userName} dans Firestore.`
          : `Demande refusée pour ${req.userName}.`,
      );
      await loadData();
    } catch (err) {
      setError(friendlyFirebaseError(err));
    }
  }

  async function handlePublishTopMatches() {
    if (!user || !isAdmin) return;
    const upcoming = matches
      .filter((m) => m.status === 'SCHEDULED' || m.status === 'TIMED')
      .slice(0, 6);
    if (upcoming.length === 0) {
      setNotice('Aucun match à venir disponible à publier pour le moment.');
      return;
    }

    setPublishing(true);
    setError(null);
    setNotice(null);
    try {
      for (const m of upcoming) {
        await savePredictionToFirestore(m, user, profile, true);
      }
      await onPredictionsPublished();
      setNotice(`${upcoming.length} prédictions officielles publiées dans Firestore.`);
    } catch (err) {
      setError(friendlyFirebaseError(err));
    } finally {
      setPublishing(false);
    }
  }

  if (!user || !isAdmin) {
    return (
      <div>
        <div className="text-[11px] font-bold tracking-[1.7px] text-[#b7f36b]">ZONE PRIVÉE</div>
        <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.15] font-extrabold my-2">
          Accès refusé
        </h1>
        <div className="p-5 rounded-[14px] border border-[#7a3333] bg-[#2a1515] text-[#ffaaaa] text-sm mt-5 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <strong>Espace réservé aux administrateurs actifs</strong>
            <p className="mt-1 mb-3 text-xs opacity-90">
              Seuls les comptes dont le document Firestore <code className="text-white">utilisateurs/UID</code> possède{' '}
              <code className="text-white">rôle = &quot;admin&quot;</code> et{' '}
              <code className="text-white">actif = true</code> peuvent accéder à l&apos;administration.
            </p>
            <button
              type="button"
              onClick={onGoToAccount}
              className="min-h-[44px] px-4 py-2 rounded-[10px] bg-[#b7f36b] text-[#111111] font-extrabold text-xs"
            >
              Aller à Mon compte →
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeSubsCount = users.filter((u) => u.subscription !== 'none').length;
  const pendingRequests = requests.filter((r) => r.status === 'pending');
  const confirmedRevenue = requests
    .filter((r) => r.status === 'approved')
    .reduce((sum, r) => sum + r.amountFcfa, 0);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold tracking-[1.7px] text-[#b7f36b]">ZONE PRIVÉE</div>
          <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.15] font-extrabold my-2">
            Administration
          </h1>
          <p className="text-[#9b9b9b] mt-1">
            Gestion réelle des utilisateurs (<code className="text-[#f5f5f5]">utilisateurs</code>), abonnements et prédictions officielles.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={publishing}
            onClick={handlePublishTopMatches}
            className="min-h-[48px] px-4 py-2.5 rounded-[10px] bg-[#b7f36b] text-[#111111] font-extrabold text-sm inline-flex items-center gap-2 disabled:opacity-60"
          >
            <UploadCloud className="w-4 h-4" />
            <span>{publishing ? 'Publication…' : 'Publier les matchs du jour'}</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={loadData}
            className="min-h-[48px] px-4 py-2.5 rounded-[10px] bg-[#242424] border border-[#373737] text-sm font-bold inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-5 p-4 rounded-[12px] border border-[#7a3333] bg-[#2a1515] text-[#ffaaaa] text-xs">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-5 p-4 rounded-[12px] border border-[#3d5c2b] bg-[#1a2614] text-[#b7f36b] text-xs">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-6">
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Utilisateurs inscrits</div>
          <div className="font-mono-num text-[27px] font-extrabold mt-2">{users.length}</div>
          <div className="text-[11px] text-[#888888]">Collection /utilisateurs</div>
        </div>
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Abonnements actifs</div>
          <div className="font-mono-num text-[27px] font-extrabold mt-2 text-[#b7f36b]">
            {activeSubsCount}
          </div>
          <div className="text-[11px] text-[#888888]">Pass 7j / 30j actifs</div>
        </div>
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Demandes en attente</div>
          <div className="font-mono-num text-[27px] font-extrabold mt-2">
            {pendingRequests.length}
          </div>
          <div className="text-[11px] text-[#888888]">À valider</div>
        </div>
        <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
          <div className="text-xs text-[#9b9b9b]">Revenus validés</div>
          <div className="font-mono-num text-[24px] font-extrabold mt-2">
            {confirmedRevenue.toLocaleString('fr-FR')} FCFA
          </div>
          <div className="text-[11px] text-[#888888]">Demandes approuvées</div>
        </div>
      </div>

      <div className="mt-7 mb-3 flex items-center justify-between">
        <h2 className="text-xl font-bold m-0">Demandes d&apos;abonnement</h2>
        <span className="text-xs text-[#9b9b9b]">{requests.length} au total</span>
      </div>

      <div className="overflow-x-auto border border-[#292929] rounded-[14px] bg-[#121212]">
        <table className="w-full min-w-[680px] border-collapse text-sm">
          <thead>
            <tr className="text-[#888888] text-[11px] uppercase tracking-wider border-b border-[#292929]">
              <th className="text-left p-3.5">Client</th>
              <th className="text-left p-3.5">Formule</th>
              <th className="text-left p-3.5">Montant</th>
              <th className="text-left p-3.5">Statut</th>
              <th className="text-left p-3.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {requests.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-5 text-sm text-[#9b9b9b]">
                  Aucune demande d&apos;abonnement enregistrée dans Firestore pour le moment.
                </td>
              </tr>
            ) : (
              requests.map((req) => (
                <tr key={req.id} className="border-b border-[#222222] last:border-b-0">
                  <td className="p-3.5">
                    <div className="font-bold">{req.userName}</div>
                    <div className="text-xs text-[#9b9b9b]">
                      {req.userEmail}
                      {req.phone ? ` · ${req.phone}` : ''}
                    </div>
                  </td>
                  <td className="p-3.5">{req.planLabel}</td>
                  <td className="p-3.5 font-mono-num">
                    {req.amountFcfa.toLocaleString('fr-FR')} FCFA
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block text-[11px] px-2.5 py-1 rounded-full ${
                        req.status === 'approved'
                          ? 'bg-[#1d2b19] text-[#b7f36b]'
                          : req.status === 'rejected'
                            ? 'bg-[#321d1d] text-[#ff9999]'
                            : 'bg-[#28221a] text-[#e7c77a]'
                      }`}
                    >
                      {req.status === 'approved'
                        ? 'Activé'
                        : req.status === 'rejected'
                          ? 'Refusé'
                          : 'En attente'}
                    </span>
                  </td>
                  <td className="p-3.5">
                    {req.status === 'pending' ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDecision(req, 'approved')}
                          className="min-h-[40px] px-3 py-1.5 rounded-[8px] bg-[#b7f36b] text-[#111111] font-bold text-xs"
                        >
                          Activer
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision(req, 'rejected')}
                          className="min-h-[40px] px-3 py-1.5 rounded-[8px] bg-[#3a1d1d] text-[#ffaaaa] font-bold text-xs"
                        >
                          Refuser
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#888888]">Traité</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-7 mb-3 flex items-center justify-between">
        <h2 className="text-xl font-bold m-0">Utilisateurs enregistrés</h2>
        <span className="text-xs text-[#9b9b9b]">{users.length} comptes</span>
      </div>
      <div className="overflow-x-auto border border-[#292929] rounded-[14px] bg-[#121212]">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="text-[#888888] text-[11px] uppercase tracking-wider border-b border-[#292929]">
              <th className="text-left p-3.5">Nom</th>
              <th className="text-left p-3.5">Courriel</th>
              <th className="text-left p-3.5">rôle</th>
              <th className="text-left p-3.5">actif</th>
              <th className="text-left p-3.5">Abonnement</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.uid} className="border-b border-[#222222] last:border-b-0">
                <td className="p-3.5 font-semibold">{u.name}</td>
                <td className="p-3.5 text-xs text-[#9b9b9b]">{u.email}</td>
                <td className="p-3.5 text-xs">{u.role}</td>
                <td className="p-3.5 text-xs">
                  <span className={u.active ? 'text-[#b7f36b]' : 'text-[#ff9999]'}>
                    {u.active ? 'true' : 'false'}
                  </span>
                </td>
                <td className="p-3.5 text-xs text-[#b7f36b]">
                  {u.subscription === 'pass_30d'
                    ? 'Pass 30 jours'
                    : u.subscription === 'pass_7d'
                      ? 'Pass 7 jours'
                      : 'Gratuit'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
