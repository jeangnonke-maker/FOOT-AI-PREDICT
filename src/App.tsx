import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { RefreshCw, Search } from 'lucide-react';
import { AccountAndAuthView } from './components/AccountAndAuthView.tsx';
import { AdminView } from './components/AdminView.tsx';
import { HistoryView } from './components/HistoryView.tsx';
import { MatchCard } from './components/MatchCard.tsx';
import { MatchDetailModal } from './components/MatchDetailModal.tsx';
import { PlansView } from './components/PlansView.tsx';
import {
  auth,
  friendlyFirebaseError,
  testFirestoreConnection,
  type FirebaseDiagnosticResult,
} from './firebase.ts';
import {
  deleteSavedPrediction,
  fetchUtilisateurProfile,
  isActiveAdminProfile,
  loadMySubscriptionRequests,
  loadPredictions,
  savePredictionToFirestore,
  syncPredictionsWithMatches,
} from './services/firestoreService.ts';
import {
  fetchApiHealth,
  fetchCompetitions,
  fetchMatches,
  FootballApiError,
} from './services/footballApi.ts';
import type {
  CompetitionInfo,
  FootballMatch,
  SavedPrediction,
  SubscriptionRequestDoc,
  UserProfile,
} from './types/football.ts';

type PageId = 'home' | 'matches' | 'plans' | 'account' | 'history' | 'admin';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080808] text-[#f5f5f5] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#121212] border border-[#3a1d1d] rounded-[18px] p-6">
            <h2 className="text-lg font-bold text-[#ff9999] mb-2">
              Une erreur inattendue est survenue
            </h2>
            <p className="text-xs text-[#9b9b9b] break-words mb-4">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[46px] px-4 py-2 rounded-[10px] bg-[#b7f36b] text-[#111111] font-bold text-sm"
            >
              Recharger l&apos;application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const DEFAULT_COMPETITIONS: Array<{ code: string; name: string }> = [
  { code: 'FL1', name: 'Ligue 1 (France)' },
  { code: 'PL', name: 'Premier League (Angleterre)' },
  { code: 'PD', name: 'La Liga (Espagne)' },
  { code: 'BL1', name: 'Bundesliga (Allemagne)' },
  { code: 'SA', name: 'Serie A (Italie)' },
  { code: 'CL', name: 'UEFA Champions League' },
  { code: 'PPL', name: 'Primeira Liga (Portugal)' },
  { code: 'DED', name: 'Eredivisie (Pays-Bas)' },
  { code: 'ELC', name: 'Championship (Angleterre)' },
  { code: 'BSA', name: 'Brasileirão Série A' },
  { code: 'WC', name: 'Coupe du Monde FIFA' },
];

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('home');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);

  const isAdmin = isActiveAdminProfile(user, profile);

  const [diagnostic, setDiagnostic] = useState<FirebaseDiagnosticResult>({
    status: 'checking',
    detail: 'Vérification de la connexion Firebase…',
  });
  const [apiConfigured, setApiConfigured] = useState<boolean | null>(null);

  const [competitions, setCompetitions] = useState<CompetitionInfo[]>([]);
  const [matches, setMatches] = useState<FootballMatch[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [matchesError, setMatchesError] = useState<string | null>(null);

  const [searchTeam, setSearchTeam] = useState('');
  const [leagueFilter, setLeagueFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UPCOMING' | 'LIVE' | 'FINISHED'>('ALL');

  const [savedPredictions, setSavedPredictions] = useState<SavedPrediction[]>([]);
  const [predictionsLoading, setPredictionsLoading] = useState(false);
  const [savingMatchId, setSavingMatchId] = useState<number | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  const [myRequests, setMyRequests] = useState<SubscriptionRequestDoc[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<FootballMatch | null>(null);

  const todayFormatted = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const refreshDiagnostic = useCallback(async () => {
    const res = await testFirestoreConnection();
    setDiagnostic(res);
  }, []);

  const loadMatchesData = useCallback(
    async (opts?: { competition?: string; team?: string; status?: string }) => {
      setMatchesLoading(true);
      setMatchesError(null);
      try {
        const res = await fetchMatches({
          competition: opts?.competition ?? leagueFilter,
          team: opts?.team ?? searchTeam,
          status: opts?.status ?? statusFilter,
        });
        setMatches(res.matches);
        setApiConfigured(true);
      } catch (err) {
        if (err instanceof FootballApiError && err.code === 'MISSING_API_KEY') {
          setApiConfigured(false);
          setMatchesError(
            "La clé serveur FOOTBALL_DATA_API_KEY n'est pas encore configurée dans les variables d'environnement (Secrets).",
          );
        } else {
          setMatchesError(
            err instanceof Error ? err.message : 'Erreur lors du chargement des matchs.',
          );
        }
      } finally {
        setMatchesLoading(false);
      }
    },
    [leagueFilter, searchTeam, statusFilter],
  );

  const refreshPredictionsAndSync = useCallback(
    async (currentMatches: FootballMatch[], currentUid: string | null, adminFlag: boolean) => {
      if (!currentUid) {
        setSavedPredictions([]);
        return;
      }
      setPredictionsLoading(true);
      try {
        const list = await loadPredictions(currentUid);
        const synced = await syncPredictionsWithMatches(
          list,
          currentMatches,
          currentUid,
          adminFlag,
        );
        setSavedPredictions(synced);
      } catch {
        // Handled cleanly if Firestore rules block or offline
      } finally {
        setPredictionsLoading(false);
      }
    },
    [],
  );

  // Boot health + Firebase diagnostic + initial matches
  useEffect(() => {
    refreshDiagnostic();
    fetchApiHealth()
      .then((h) => setApiConfigured(h.apiKeyConfigured))
      .catch(() => setApiConfigured(false));

    fetchCompetitions()
      .then((list) => {
        if (list.length > 0) setCompetitions(list);
      })
      .catch(() => {});

    loadMatchesData({ competition: '', team: '', status: 'ALL' });
  }, [refreshDiagnostic, loadMatchesData]);

  // Firebase Auth state observer : lit uniquement utilisateurs/{uid} sans jamais le modifier
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setProfileLoadError(null);
      if (currentUser) {
        try {
          const loadedProfile = await fetchUtilisateurProfile(currentUser);
          setProfile(loadedProfile);
          const reqs = await loadMySubscriptionRequests(currentUser.uid).catch(() => []);
          setMyRequests(reqs);
        } catch (err) {
          setProfile(null);
          setProfileLoadError(friendlyFirebaseError(err));
        }
      } else {
        setProfile(null);
        setMyRequests([]);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // Empêche tout utilisateur non-admin de rester sur la page Administration
  useEffect(() => {
    if (activePage === 'admin' && !isAdmin) {
      setActivePage('home');
    }
  }, [activePage, isAdmin]);

  // Load Firestore predictions only once auth is ready and user is authenticated
  useEffect(() => {
    if (!authReady || !user?.uid) {
      setSavedPredictions([]);
      return;
    }
    refreshPredictionsAndSync(matches, user.uid, isAdmin);
  }, [authReady, user?.uid, isAdmin, matches, refreshPredictionsAndSync]);

  function navigateTo(page: PageId) {
    if (page === 'admin' && !isAdmin) return;
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSavePrediction(match: FootballMatch, asOfficial: boolean) {
    if (!user) {
      navigateTo('account');
      setSaveFeedback({
        text: 'Connecte-toi pour enregistrer tes pronostics dans Firestore.',
        isError: true,
      });
      return;
    }

    setSavingMatchId(match.id);
    setSaveFeedback(null);
    try {
      const saved = await savePredictionToFirestore(match, user, profile, asOfficial);
      setSavedPredictions((prev) => {
        const filtered = prev.filter((item) => item.id !== saved.id);
        return [saved, ...filtered];
      });
      setSaveFeedback({
        text: asOfficial
          ? `Pronostic officiel publié pour ${match.homeTeam.shortName} vs ${match.awayTeam.shortName}.`
          : `Pronostic enregistré dans ton historique Firestore.`,
        isError: false,
      });
    } catch (err) {
      setSaveFeedback({ text: friendlyFirebaseError(err), isError: true });
    } finally {
      setSavingMatchId(null);
    }
  }

  async function handleDeletePrediction(id: string) {
    try {
      await deleteSavedPrediction(id);
      setSavedPredictions((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setSaveFeedback({ text: friendlyFirebaseError(err), isError: true });
    }
  }

  const savedMatchIds = new Set(savedPredictions.map((p) => p.matchId));
  const upcomingMatches = matches.filter(
    (m) => m.status === 'SCHEDULED' || m.status === 'TIMED' || m.status === 'IN_PLAY' || m.status === 'PAUSED',
  );
  const featuredMatches = (upcomingMatches.length > 0 ? upcomingMatches : matches).slice(0, 4);

  const evaluatedPredictions = savedPredictions.filter((p) => p.outcomeStatus !== 'pending');
  const successfulPredictions = evaluatedPredictions.filter(
    (p) => p.outcomeStatus === 'exact' || p.outcomeStatus === 'correct_winner',
  );
  const precisionRate =
    evaluatedPredictions.length > 0
      ? `${Math.round((successfulPredictions.length / evaluatedPredictions.length) * 100)}%`
      : '—';

  const baseNavItems: Array<{ id: PageId; ico: string; label: string; section?: string }> = [
    { id: 'home', ico: '⌂', label: 'Accueil', section: 'MENU PRINCIPAL' },
    { id: 'matches', ico: '▦', label: 'Matchs & prédictions' },
    { id: 'plans', ico: '♛', label: 'Abonnements' },
    { id: 'account', ico: '♙', label: 'Mon compte' },
    { id: 'history', ico: '◷', label: 'Historique' },
  ];

  // L'onglet Administration n'est affiché que si utilisateurs/{uid} a rôle === "admin" et actif === true
  const navItems = isAdmin
    ? [
        ...baseNavItems,
        { id: 'admin' as PageId, ico: '⚙', label: 'Administration', section: 'ESPACE PRIVÉ' },
      ]
    : baseNavItems;

  const competitionOptions =
    competitions.length > 0
      ? competitions.map((c) => ({ code: c.code, name: `${c.name} (${c.area?.name || c.code})` }))
      : DEFAULT_COMPETITIONS;

  return (
    <AppErrorBoundary>
      <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[250px_1fr] bg-[#080808] text-[#f5f5f5]">
        {/* Sidebar */}
        <aside className="border-b lg:border-b-0 lg:border-r border-[#292929] px-3 py-3 lg:px-4 lg:py-6 bg-[#0d0d0d] flex flex-col gap-3 lg:gap-6 sticky top-0 z-20 lg:static">
          <div className="flex items-center gap-3 px-1 lg:px-2">
            <div className="w-[42px] h-[42px] rounded-[13px] bg-[#222222] grid place-items-center text-[22px] shrink-0">
              ⚽
            </div>
            <div>
              <strong className="block tracking-[0.4px] text-[15px]">FOOT AI PREDICT</strong>
              <small className="hidden sm:block text-[#9b9b9b] text-[10px] tracking-[1.2px]">
                FOOTBALL INTELLIGENCE
              </small>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1.5 lg:gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => (
              <div key={item.id} className="shrink-0 lg:w-full">
                {item.section && (
                  <div
                    className={`hidden lg:block text-[10px] text-[#777777] tracking-[1.5px] px-3 mb-1.5 ${
                      item.section === 'ESPACE PRIVÉ' ? 'mt-4' : ''
                    }`}
                  >
                    {item.section}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`min-h-[50px] lg:min-h-[48px] w-auto lg:w-full flex items-center gap-2.5 lg:gap-3 text-left px-3.5 py-2.5 rounded-[10px] text-sm font-medium whitespace-nowrap transition-colors ${
                    activePage === item.id
                      ? 'bg-[#202020] text-white font-semibold'
                      : 'bg-transparent text-[#aaaaaa] hover:bg-[#202020] hover:text-white'
                  }`}
                >
                  <span className="w-5 text-center">{item.ico}</span>
                  <span>{item.label}</span>
                </button>
              </div>
            ))}
          </nav>

          <div className="hidden lg:block mt-auto border border-[#292929] p-3.5 rounded-[13px] text-[#9b9b9b] text-xs space-y-1">
            <div className="text-[#f5f5f5] font-semibold">État des connexions</div>
            <div>
              Firebase :{' '}
              <span className={diagnostic.status === 'connected' ? 'text-[#b7f36b]' : 'text-[#e7c77a]'}>
                {diagnostic.status === 'connected' ? 'Connecté' : 'À vérifier'}
              </span>
            </div>
            <div>
              API Football :{' '}
              <span className={apiConfigured ? 'text-[#b7f36b]' : 'text-[#e7c77a]'}>
                {apiConfigured ? 'Connectée' : apiConfigured === false ? 'Clé serveur requise' : 'Vérification…'}
              </span>
            </div>
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="min-w-0 px-4 sm:px-8 lg:px-12 pt-5 pb-14 max-w-[1500px] w-full mx-auto">
          <div className="flex items-center justify-between gap-3 mb-7">
            <div>
              <div className="text-[#b7f36b] text-[11px] tracking-[1.7px] font-bold">
                PLATEFORME FOOTBALL IA
              </div>
              <div className="text-[#9b9b9b] text-sm mt-1 capitalize">{todayFormatted}</div>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-[#cccccc]">
              <button
                type="button"
                onClick={() => navigateTo('account')}
                className="min-h-[40px] border border-[#292929] rounded-full px-3.5 py-1.5 bg-[#111111] hover:border-[#b7f36b] whitespace-nowrap"
              >
                {user ? profile?.name || user.email : 'Se connecter'}
              </button>
              <span className="hidden sm:inline-block border border-[#292929] rounded-full px-3 py-1.5 bg-[#111111]">
                FR · FCFA
              </span>
            </div>
          </div>

          {saveFeedback && (
            <div
              className={`mb-5 p-3.5 rounded-[12px] text-xs border ${
                saveFeedback.isError
                  ? 'border-[#7a3333] bg-[#2a1515] text-[#ffaaaa]'
                  : 'border-[#3d5c2b] bg-[#1a2614] text-[#b7f36b]'
              }`}
            >
              {saveFeedback.text}
            </div>
          )}

          {/* HOME PAGE */}
          {activePage === 'home' && (
            <section>
              <div
                className="border border-[#292929] rounded-[20px] p-6 sm:p-7 mb-5"
                style={{
                  background:
                    'radial-gradient(ellipse at 90% 0%, #26351b 0, transparent 42%), linear-gradient(135deg, #171717, #0d0d0d)',
                }}
              >
                <div className="flex justify-between items-center gap-5">
                  <div>
                    <div className="text-[#b7f36b] text-[11px] tracking-[1.7px] font-bold">
                      ANALYSE FOOTBALLISTIQUE
                    </div>
                    <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.15] font-extrabold my-2.5 max-w-xl">
                      Les matchs. Les données.
                      <br />
                      Les probabilités.
                    </h1>
                    <p className="text-[#b5b5b5] max-w-[620px] mb-5">
                      Plateforme connectée en direct aux classements et calendriers officiels pour estimer les probabilités et scores les plus plausibles.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateTo('matches')}
                      className="min-h-[52px] px-6 py-3 rounded-[12px] bg-[#b7f36b] text-[#111111] font-extrabold text-[16px] hover:brightness-95"
                    >
                      Voir les prédictions →
                    </button>
                  </div>
                  <div className="hidden sm:block text-[70px] grayscale opacity-80 select-none">
                    ⚽
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 my-5">
                <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
                  <div className="text-xs text-[#9b9b9b]">Matchs disponibles</div>
                  <div className="font-mono-num text-[27px] font-extrabold mt-2">
                    {matchesLoading ? '…' : matches.length}
                  </div>
                  <div className="text-[11px] text-[#888888]">Flux Football-Data.org</div>
                </div>
                <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
                  <div className="text-xs text-[#9b9b9b]">Prédictions publiées</div>
                  <div className="font-mono-num text-[27px] font-extrabold mt-2">
                    {predictionsLoading ? '…' : savedPredictions.length}
                  </div>
                  <div className="text-[11px] text-[#888888]">Enregistrées dans Firestore</div>
                </div>
                <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
                  <div className="text-xs text-[#9b9b9b]">Précision historique</div>
                  <div className="font-mono-num text-[27px] font-extrabold mt-2 text-[#b7f36b]">
                    {precisionRate}
                  </div>
                  <div className="text-[11px] text-[#888888]">
                    {evaluatedPredictions.length > 0
                      ? `${evaluatedPredictions.length} matchs terminés`
                      : 'Calculée après résultats réels'}
                  </div>
                </div>
                <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-4">
                  <div className="text-xs text-[#9b9b9b]">Statut connexion</div>
                  <div className="text-[17px] font-extrabold mt-2 text-[#b7f36b]">
                    {apiConfigured && diagnostic.status === 'connected'
                      ? 'Système actif'
                      : apiConfigured
                        ? 'API prête'
                        : 'Configuration requise'}
                  </div>
                  <div className="text-[11px] text-[#888888]">
                    {user ? `Connecté : ${profile?.name || user.email}` : 'Visiteur (non connecté)'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 mt-7 mb-3.5">
                <h2 className="text-[21px] font-bold m-0">Matchs &amp; estimations en cours</h2>
                <button
                  type="button"
                  onClick={() => navigateTo('matches')}
                  className="text-xs font-bold text-[#b7f36b] hover:underline bg-transparent"
                >
                  Tous les matchs →
                </button>
              </div>

              {matchesError && (
                <div className="p-4 rounded-[12px] border border-[#51451f] bg-[#211d12] text-[#d8c58c] text-xs mb-4">
                  {matchesError}
                </div>
              )}

              {matchesLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {[1, 2].map((n) => (
                    <div
                      key={n}
                      className="h-[220px] rounded-[15px] bg-[#121212] border border-[#292929] animate-pulse"
                    />
                  ))}
                </div>
              ) : featuredMatches.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {featuredMatches.map((match) => (
                    <MatchCard
                      key={match.id}
                      match={match}
                      isAdmin={isAdmin}
                      isSaved={savedMatchIds.has(match.id)}
                      saving={savingMatchId === match.id}
                      onSavePrediction={handleSavePrediction}
                      onOpenDetail={setSelectedMatch}
                    />
                  ))}
                </div>
              ) : (
                <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-6 text-sm text-[#9b9b9b]">
                  Aucun match affiché pour l&apos;instant. Vérifie la configuration de la variable serveur{' '}
                  <code className="text-[#f5f5f5]">FOOTBALL_DATA_API_KEY</code> ou ouvre l&apos;onglet Matchs &amp; prédictions.
                </div>
              )}
            </section>
          )}

          {/* MATCHES PAGE */}
          {activePage === 'matches' && (
            <section>
              <div className="text-[11px] font-bold tracking-[1.7px] text-[#b7f36b]">
                CENTRE D&apos;ANALYSE
              </div>
              <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.15] font-extrabold my-2">
                Matchs &amp; prédictions
              </h1>
              <p className="text-[#9b9b9b] mt-1">
                Rencontres réelles, scores en direct et probabilités statistiques calculées à partir des classements officiels.
              </p>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadMatchesData();
                }}
                className="flex flex-wrap gap-2.5 my-5"
              >
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-[#888888] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTeam}
                    onChange={(e) => setSearchTeam(e.target.value)}
                    placeholder="Nom d'une équipe…"
                    className="w-full min-h-[52px] bg-[#141414] text-[#eeeeee] border border-[#333333] rounded-[10px] pl-10 pr-4 text-[15px]"
                  />
                </div>

                <select
                  value={leagueFilter}
                  onChange={(e) => {
                    setLeagueFilter(e.target.value);
                    loadMatchesData({ competition: e.target.value });
                  }}
                  aria-label="Filtrer par championnat"
                  className="min-h-[52px] bg-[#141414] text-[#eeeeee] border border-[#333333] rounded-[10px] px-3.5 text-[15px] min-w-[200px]"
                >
                  <option value="">Tous les championnats</option>
                  {competitionOptions.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => {
                    const next = e.target.value as 'ALL' | 'UPCOMING' | 'LIVE' | 'FINISHED';
                    setStatusFilter(next);
                    loadMatchesData({ status: next });
                  }}
                  aria-label="Filtrer par statut"
                  className="min-h-[52px] bg-[#141414] text-[#eeeeee] border border-[#333333] rounded-[10px] px-3.5 text-[15px]"
                >
                  <option value="ALL">Tous les statuts</option>
                  <option value="UPCOMING">À venir</option>
                  <option value="LIVE">En direct</option>
                  <option value="FINISHED">Terminés</option>
                </select>

                <button
                  type="submit"
                  disabled={matchesLoading}
                  className="min-h-[52px] px-5 py-3 rounded-[10px] bg-[#b7f36b] text-[#111111] font-extrabold text-[15px] inline-flex items-center gap-2 hover:brightness-95"
                >
                  <RefreshCw className={`w-4 h-4 ${matchesLoading ? 'animate-spin' : ''}`} />
                  <span>Chercher les matchs</span>
                </button>
              </form>

              {matchesError && (
                <div className="p-4 rounded-[12px] border border-[#7a3333] bg-[#2a1515] text-[#ffaaaa] text-xs mb-5">
                  {matchesError}
                </div>
              )}

              {matchesLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-[220px] rounded-[15px] bg-[#121212] border border-[#292929] animate-pulse"
                    />
                  ))}
                </div>
              ) : matches.length === 0 ? (
                <div className="bg-[#121212] border border-[#292929] rounded-[15px] p-6">
                  <h3 className="text-base font-bold mb-1">Aucun match trouvé pour ces filtres</h3>
                  <p className="text-sm text-[#9b9b9b] m-0">
                    Essaie d&apos;élargir ta recherche (tous les championnats ou tous les statuts) sur la fenêtre de 10 jours.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {matches.map((match) => (
                    <MatchCard
                      key={match.id}
                      match={match}
                      isAdmin={isAdmin}
                      isSaved={savedMatchIds.has(match.id)}
                      saving={savingMatchId === match.id}
                      onSavePrediction={handleSavePrediction}
                      onOpenDetail={setSelectedMatch}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* PLANS PAGE */}
          {activePage === 'plans' && (
            <PlansView
              user={user}
              profile={profile}
              myRequests={myRequests}
              onRequestCreated={(req) => setMyRequests((prev) => [req, ...prev])}
              onGoToAccount={() => navigateTo('account')}
            />
          )}

          {/* ACCOUNT PAGE */}
          {activePage === 'account' && (
            <AccountAndAuthView
              user={user}
              profile={profile}
              profileLoadError={profileLoadError}
              isAdmin={isAdmin}
              diagnostic={diagnostic}
              onRefreshDiagnostic={refreshDiagnostic}
              onRefreshProfile={async () => {
                if (!user) return;
                setProfileLoadError(null);
                try {
                  const fresh = await fetchUtilisateurProfile(user);
                  setProfile(fresh);
                } catch (err) {
                  setProfile(null);
                  setProfileLoadError(friendlyFirebaseError(err));
                }
              }}
              onProfileUpdated={(updated) => {
                setProfile(updated);
                setProfileLoadError(null);
              }}
            />
          )}

          {/* HISTORY PAGE */}
          {activePage === 'history' && (
            <HistoryView
              user={user}
              isAdmin={isAdmin}
              predictions={savedPredictions}
              loading={predictionsLoading}
              onRefresh={() =>
                refreshPredictionsAndSync(matches, user?.uid ?? null, isAdmin)
              }
              onDelete={handleDeletePrediction}
              onGoToMatches={() => navigateTo('matches')}
            />
          )}

          {/* ADMIN PAGE : accessible uniquement si utilisateurs/{uid} a rôle === "admin" et actif === true */}
          {activePage === 'admin' && isAdmin && (
            <AdminView
              user={user}
              profile={profile}
              isAdmin={isAdmin}
              matches={matches}
              onGoToAccount={() => navigateTo('account')}
              onPredictionsPublished={() =>
                refreshPredictionsAndSync(matches, user?.uid ?? null, isAdmin)
              }
            />
          )}

          <footer className="mt-10 pt-4 border-t border-[#292929] text-[#777777] text-[11px]">
            FOOT AI PREDICT · Données officielles Football-Data.org &amp; Firebase · Les prédictions statistiques sont probabilistes et ne garantissent aucun résultat.
          </footer>
        </main>

        <MatchDetailModal match={selectedMatch} onClose={() => setSelectedMatch(null)} />
      </div>
    </AppErrorBoundary>
  );
}
