import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { CheckCircle2, Copy, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  auth,
  firebaseConfig,
  friendlyFirebaseError,
  testFirestoreConnection,
  type FirebaseDiagnosticResult,
} from '../firebase.ts';
import {
  createUtilisateurOnRegister,
  updateOwnDisplayName,
} from '../services/firestoreService.ts';
import type { UserProfile } from '../types/football.ts';

interface AccountAndAuthViewProps {
  user: User | null;
  profile: UserProfile | null;
  profileLoadError: string | null;
  isAdmin: boolean;
  diagnostic: FirebaseDiagnosticResult;
  onRefreshDiagnostic: () => Promise<void>;
  onRefreshProfile: () => Promise<void>;
  onProfileUpdated: (profile: UserProfile) => void;
}

const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if false;
    }

    function isValidId(id) {
      return id is string && id.size() > 0 && id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$');
    }
    function incoming() { return request.resource.data; }
    function existing() { return resource.data; }
    function isSignedIn() { return request.auth != null; }

    function isAdmin() {
      return isSignedIn()
        && exists(/databases/$(database)/documents/utilisateurs/$(request.auth.uid))
        && get(/databases/$(database)/documents/utilisateurs/$(request.auth.uid)).data['rôle'] == 'admin'
        && get(/databases/$(database)/documents/utilisateurs/$(request.auth.uid)).data['actif'] == true;
    }

    match /test/{docId} {
      allow get: if docId == 'connection';
    }

    function isValidUtilisateurCreate(data) {
      return data.keys().hasAll(['Courriel', 'rôle', 'actif'])
        && data.keys().hasOnly(['Courriel', 'rôle', 'actif', 'nom', 'abonnement', 'abonnementExpireLe', 'createdAt', 'updatedAt'])
        && data['Courriel'] is string && data['Courriel'].size() >= 3 && data['Courriel'].size() <= 150
        && data['rôle'] == 'user'
        && data['actif'] == true
        && (!('nom' in data) || (data['nom'] is string && data['nom'].size() >= 1 && data['nom'].size() <= 100))
        && (!('abonnement' in data) || data['abonnement'] == 'none')
        && (!('abonnementExpireLe' in data) || data['abonnementExpireLe'] == null)
        && (!('createdAt' in data) || data.createdAt == request.time)
        && (!('updatedAt' in data) || data.updatedAt == request.time);
    }

    function isValidUtilisateurUpdate(data, prev) {
      return data.keys().hasAll(['Courriel', 'rôle', 'actif'])
        && data['Courriel'] == prev['Courriel']
        && data['Courriel'] is string && data['Courriel'].size() >= 3 && data['Courriel'].size() <= 150
        && data['rôle'] in ['user', 'admin']
        && data['actif'] is bool
        && (!('createdAt' in prev) || data.createdAt == prev.createdAt)
        && (!('nom' in data) || (data['nom'] is string && data['nom'].size() >= 1 && data['nom'].size() <= 100))
        && (!('abonnement' in data) || data['abonnement'] in ['none', 'pass_7d', 'pass_30d'])
        && (!('abonnementExpireLe' in data) || data['abonnementExpireLe'] == null || (data['abonnementExpireLe'] is string && data['abonnementExpireLe'].size() <= 40))
        && (!('updatedAt' in data) || data.updatedAt == request.time);
    }

    match /utilisateurs/{userId} {
      allow get: if isSignedIn() && isValidId(userId) && (request.auth.uid == userId || isAdmin());
      allow list: if isAdmin();
      allow create: if isSignedIn()
        && isValidId(userId)
        && request.auth.uid == userId
        && isValidUtilisateurCreate(incoming());
      allow update: if isSignedIn()
        && isValidId(userId)
        && isValidUtilisateurUpdate(incoming(), existing())
        && (
          (request.auth.uid == userId
            && !incoming().diff(existing()).affectedKeys().hasAny(['rôle', 'actif', 'Courriel', 'abonnement', 'abonnementExpireLe', 'createdAt'])
            && incoming().diff(existing()).affectedKeys().hasOnly(['nom', 'updatedAt']))
          ||
          (isAdmin()
            && incoming().diff(existing()).affectedKeys().hasOnly(['nom', 'abonnement', 'abonnementExpireLe', 'actif', 'rôle', 'updatedAt'])
            && (request.auth.uid != userId || (incoming()['rôle'] == existing()['rôle'] && incoming()['actif'] == existing()['actif'])))
        );
      allow delete: if false;
    }

    function isValidPrediction(data) {
      return data.keys().hasAll([
          'matchId', 'competitionCode', 'competitionName', 'homeTeam', 'awayTeam',
          'utcDate', 'predictedHome', 'predictedAway', 'confidence', 'matchStatus',
          'outcomeStatus', 'authorId', 'authorName', 'isOfficial', 'createdAt', 'updatedAt'
        ])
        && data.keys().hasOnly([
          'matchId', 'competitionCode', 'competitionName', 'homeTeam', 'awayTeam',
          'homeCrest', 'awayCrest', 'utcDate', 'predictedHome', 'predictedAway',
          'probHome', 'probDraw', 'probAway', 'confidence', 'recommendedPick',
          'actualHome', 'actualAway', 'matchStatus', 'outcomeStatus',
          'authorId', 'authorName', 'isOfficial', 'createdAt', 'updatedAt'
        ])
        && data.matchId is number && data.matchId > 0
        && data.competitionCode is string && data.competitionCode.size() >= 2 && data.competitionCode.size() <= 10
        && data.competitionName is string && data.competitionName.size() >= 1 && data.competitionName.size() <= 100
        && data.homeTeam is string && data.homeTeam.size() >= 1 && data.homeTeam.size() <= 100
        && data.awayTeam is string && data.awayTeam.size() >= 1 && data.awayTeam.size() <= 100
        && (!('homeCrest' in data) || (data.homeCrest is string && data.homeCrest.size() <= 300))
        && (!('awayCrest' in data) || (data.awayCrest is string && data.awayCrest.size() <= 300))
        && data.utcDate is string && data.utcDate.size() >= 10 && data.utcDate.size() <= 40
        && data.predictedHome is number && data.predictedHome >= 0 && data.predictedHome <= 20
        && data.predictedAway is number && data.predictedAway >= 0 && data.predictedAway <= 20
        && (!('probHome' in data) || (data.probHome is number && data.probHome >= 0 && data.probHome <= 100))
        && (!('probDraw' in data) || (data.probDraw is number && data.probDraw >= 0 && data.probDraw <= 100))
        && (!('probAway' in data) || (data.probAway is number && data.probAway >= 0 && data.probAway <= 100))
        && data.confidence is number && data.confidence >= 0 && data.confidence <= 100
        && (!('recommendedPick' in data) || (data.recommendedPick is string && data.recommendedPick.size() <= 120))
        && (!('actualHome' in data) || data.actualHome == null || (data.actualHome is number && data.actualHome >= 0 && data.actualHome <= 30))
        && (!('actualAway' in data) || data.actualAway == null || (data.actualAway is number && data.actualAway >= 0 && data.actualAway <= 30))
        && data.matchStatus is string && data.matchStatus.size() >= 2 && data.matchStatus.size() <= 30
        && data.outcomeStatus in ['pending', 'exact', 'correct_winner', 'missed']
        && data.authorId is string && data.authorId.size() >= 1 && data.authorId.size() <= 128
        && data.authorName is string && data.authorName.size() >= 1 && data.authorName.size() <= 100
        && data.isOfficial is bool;
    }

    match /predictions/{predictionId} {
      allow get: if resource.data.isOfficial == true || (isSignedIn() && resource.data.authorId == request.auth.uid) || isAdmin();
      allow list: if resource.data.isOfficial == true || (isSignedIn() && resource.data.authorId == request.auth.uid) || isAdmin();
      allow create: if isSignedIn()
        && isValidId(predictionId)
        && isValidPrediction(incoming())
        && incoming().authorId == request.auth.uid
        && incoming().createdAt == request.time
        && incoming().updatedAt == request.time
        && (isAdmin() || incoming().isOfficial == false);
      allow update: if isSignedIn()
        && isValidId(predictionId)
        && isValidPrediction(incoming())
        && incoming().createdAt == existing().createdAt
        && incoming().authorId == existing().authorId
        && incoming().matchId == existing().matchId
        && incoming().updatedAt == request.time
        && (
          isAdmin() ||
          (existing().authorId == request.auth.uid && incoming().diff(existing()).affectedKeys().hasOnly(['actualHome', 'actualAway', 'matchStatus', 'outcomeStatus', 'updatedAt']))
        );
      allow delete: if isAdmin() || (isSignedIn() && resource.data.authorId == request.auth.uid && resource.data.isOfficial == false);
    }

    function isValidSubscriptionRequestCreate(data) {
      return data.keys().hasAll(['userId', 'userName', 'userEmail', 'planId', 'planLabel', 'amountFcfa', 'phone', 'note', 'status', 'reviewedBy', 'createdAt', 'updatedAt'])
        && data.keys().hasOnly(['userId', 'userName', 'userEmail', 'planId', 'planLabel', 'amountFcfa', 'phone', 'note', 'status', 'reviewedBy', 'createdAt', 'updatedAt'])
        && data.userId == request.auth.uid
        && data.userName is string && data.userName.size() >= 1 && data.userName.size() <= 100
        && data.userEmail is string && data.userEmail.size() >= 3 && data.userEmail.size() <= 150
        && data.planId in ['pass_7d', 'pass_30d']
        && data.planLabel is string && data.planLabel.size() >= 1 && data.planLabel.size() <= 60
        && ((data.planId == 'pass_7d' && data.amountFcfa == 3000) || (data.planId == 'pass_30d' && data.amountFcfa == 5000))
        && data.phone is string && data.phone.size() <= 40
        && data.note is string && data.note.size() <= 240
        && data.status == 'pending'
        && data.reviewedBy == null
        && data.createdAt == request.time
        && data.updatedAt == request.time;
    }

    function isValidSubscriptionRequestUpdate(data, prev) {
      return data.keys().hasAll(['userId', 'userName', 'userEmail', 'planId', 'planLabel', 'amountFcfa', 'phone', 'note', 'status', 'reviewedBy', 'createdAt', 'updatedAt'])
        && data.keys().hasOnly(['userId', 'userName', 'userEmail', 'planId', 'planLabel', 'amountFcfa', 'phone', 'note', 'status', 'reviewedBy', 'createdAt', 'updatedAt'])
        && data.userId == prev.userId
        && data.planId == prev.planId
        && data.amountFcfa == prev.amountFcfa
        && data.createdAt == prev.createdAt
        && data.updatedAt == request.time
        && prev.status == 'pending'
        && data.status in ['approved', 'rejected']
        && data.reviewedBy is string && data.reviewedBy.size() >= 1 && data.reviewedBy.size() <= 128;
    }

    match /subscriptionRequests/{requestId} {
      allow get: if isSignedIn() && isValidId(requestId) && (resource.data.userId == request.auth.uid || isAdmin());
      allow list: if isSignedIn() && (resource.data.userId == request.auth.uid || isAdmin());
      allow create: if isSignedIn() && isValidId(requestId) && isValidSubscriptionRequestCreate(incoming());
      allow update: if isAdmin() && isValidId(requestId) && isValidSubscriptionRequestUpdate(incoming(), existing()) && incoming().diff(existing()).affectedKeys().hasOnly(['status', 'reviewedBy', 'updatedAt']);
      allow delete: if false;
    }
  }
}`;

export function AccountAndAuthView({
  user,
  profile,
  profileLoadError,
  isAdmin,
  diagnostic,
  onRefreshDiagnostic,
  onRefreshProfile,
  onProfileUpdated,
}: AccountAndAuthViewProps) {
  const [nameInput, setNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [editName, setEditName] = useState(profile?.name || '');
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    isError: boolean;
  }>({
    text: user ? 'Tu es connecté à FOOT AI PREDICT.' : "Tu n'es pas encore connecté.",
    isError: false,
  });
  const [busy, setBusy] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [refreshingProfile, setRefreshingProfile] = useState(false);

  useEffect(() => {
    setEditName(profile?.name || '');
  }, [profile?.name]);

  useEffect(() => {
    if (!user) return;
    if (!profile) {
      setStatusMessage({
        text: `Vérification du document utilisateurs/${user.uid} en cours…`,
        isError: false,
      });
    } else if (!profile.existsInFirestore) {
      setStatusMessage({
        text: `Connecté, mais aucun document utilisateurs/${user.uid} n'a été trouvé dans Firestore.`,
        isError: true,
      });
    } else if (isAdmin) {
      setStatusMessage({
        text: "Connecté en tant qu'administrateur actif (rôle: admin, actif: true).",
        isError: false,
      });
    } else {
      setStatusMessage({
        text: 'Connexion réussie et document utilisateurs vérifié !',
        isError: false,
      });
    }
  }, [user, profile, isAdmin]);

  async function handleRegister() {
    const name = nameInput.trim();
    const email = emailInput.trim();
    const password = passwordInput;

    if (!name || !email || !password) {
      setStatusMessage({
        text: 'Remplis ton nom, ton e-mail et ton mot de passe.',
        isError: true,
      });
      return;
    }
    if (password.length < 6) {
      setStatusMessage({
        text: 'Le mot de passe doit contenir au moins 6 caractères.',
        isError: true,
      });
      return;
    }

    setBusy(true);
    setStatusMessage({
      text: 'Création du compte et enregistrement dans utilisateurs…',
      isError: false,
    });

    try {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(result.user, { displayName: name });
      const createdProfile = await createUtilisateurOnRegister(result.user, name);
      onProfileUpdated(createdProfile);
      setStatusMessage({
        text: 'Ton compte a été créé et enregistré dans la collection utilisateurs !',
        isError: false,
      });
      setPasswordInput('');
    } catch (error) {
      setStatusMessage({ text: friendlyFirebaseError(error), isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin() {
    const email = emailInput.trim();
    const password = passwordInput;
    if (!email || !password) {
      setStatusMessage({
        text: 'Entre ton adresse e-mail et ton mot de passe.',
        isError: true,
      });
      return;
    }

    setBusy(true);
    setStatusMessage({
      text: 'Connexion Firebase Authentication et lecture de utilisateurs/{uid}…',
      isError: false,
    });

    try {
      await signInWithEmailAndPassword(auth, email, password);
      setPasswordInput('');
    } catch (error) {
      setStatusMessage({ text: friendlyFirebaseError(error), isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword() {
    const email = emailInput.trim();
    if (!email) {
      setStatusMessage({
        text: 'Entre d’abord ton adresse e-mail pour recevoir un lien de réinitialisation.',
        isError: true,
      });
      return;
    }

    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setStatusMessage({
        text: 'E-mail de réinitialisation envoyé ! Vérifie ta boîte de réception (et les spams).',
        isError: false,
      });
    } catch (error) {
      setStatusMessage({ text: friendlyFirebaseError(error), isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    try {
      await signOut(auth);
      setStatusMessage({ text: 'Tu es déconnecté.', isError: false });
    } catch (error) {
      setStatusMessage({ text: friendlyFirebaseError(error), isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleSendVerification() {
    if (!user) return;
    setBusy(true);
    try {
      await sendEmailVerification(user);
      setStatusMessage({
        text: 'E-mail de vérification envoyé ! Clique sur le lien reçu puis reconnecte-toi.',
        isError: false,
      });
    } catch (error) {
      setStatusMessage({ text: friendlyFirebaseError(error), isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateName() {
    if (!user || !editName.trim() || !profile?.existsInFirestore) return;
    setBusy(true);
    try {
      await updateProfile(user, { displayName: editName.trim() });
      await updateOwnDisplayName(user.uid, editName.trim());
      onProfileUpdated({ ...profile, name: editName.trim() });
      setStatusMessage({ text: 'Nom mis à jour dans Firestore.', isError: false });
    } catch (error) {
      setStatusMessage({ text: friendlyFirebaseError(error), isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleTestConnection() {
    setTestingConn(true);
    try {
      await testFirestoreConnection();
      await onRefreshDiagnostic();
    } finally {
      setTestingConn(false);
    }
  }

  async function copyRules() {
    try {
      await navigator.clipboard.writeText(FIRESTORE_RULES_SNIPPET);
      setCopiedRules(true);
      setTimeout(() => setCopiedRules(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  const subLabel =
    profile?.subscription === 'pass_30d'
      ? 'Pass 30 jours actif'
      : profile?.subscription === 'pass_7d'
        ? 'Pass 7 jours actif'
        : 'Aucun abonnement actif';

  return (
    <div>
      <div className="text-[11px] font-bold tracking-[1.7px] text-[#b7f36b]">
        ESPACE UTILISATEUR
      </div>
      <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.15] font-extrabold my-2">
        Mon compte
      </h1>
      <p className="text-[#9b9b9b] mt-1">
        Connexion Firebase Authentication et vérification du profil dans la collection Firestore{' '}
        <code className="text-[#f5f5f5]">utilisateurs</code>.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6 items-start">
        <div className="bg-[#121212] border border-[#292929] p-6 rounded-[18px]">
          <div
            role="status"
            className={`p-3.5 rounded-[12px] text-xs mb-5 border ${
              statusMessage.isError || profileLoadError
                ? 'border-[#7a3333] bg-[#2a1515] text-[#ffaaaa]'
                : 'border-[#51451f] bg-[#211d12] text-[#d8c58c]'
            }`}
          >
            {profileLoadError || statusMessage.text}
          </div>

          {!user ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="registerName" className="block text-sm font-medium mb-1.5">
                  Ton nom
                </label>
                <input
                  id="registerName"
                  type="text"
                  autoComplete="name"
                  placeholder="Ex. Jean"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full min-h-[54px] bg-[#141414] text-[#eeeeee] border border-[#333333] rounded-[9px] px-4 py-3 text-[16px]"
                />
              </div>

              <div>
                <label htmlFor="authEmail" className="block text-sm font-medium mb-1.5">
                  Adresse e-mail
                </label>
                <input
                  id="authEmail"
                  type="email"
                  autoComplete="email"
                  placeholder="exemple@email.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full min-h-[54px] bg-[#141414] text-[#eeeeee] border border-[#333333] rounded-[9px] px-4 py-3 text-[16px]"
                />
              </div>

              <div>
                <label htmlFor="authPassword" className="block text-sm font-medium mb-1.5">
                  Mot de passe (6 caractères minimum)
                </label>
                <input
                  id="authPassword"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Ton mot de passe"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full min-h-[54px] bg-[#141414] text-[#eeeeee] border border-[#333333] rounded-[9px] px-4 py-3 text-[16px]"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRegister}
                  className="min-h-[54px] px-5 py-3 rounded-[11px] bg-[#b7f36b] text-[#111111] font-extrabold text-[16px] hover:brightness-95 disabled:opacity-60"
                >
                  Créer mon compte
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleLogin}
                  className="min-h-[54px] px-5 py-3 rounded-[11px] bg-[#242424] text-[#eeeeee] border border-[#373737] font-bold text-[16px] hover:bg-[#2c2c2c] disabled:opacity-60"
                >
                  Me connecter
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleResetPassword}
                className="text-xs text-[#9b9b9b] hover:text-[#b7f36b] underline mt-2 inline-block bg-transparent"
              >
                Mot de passe oublié ?
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">
                    Bonjour {profile?.name || user.displayName || 'utilisateur'} !
                  </h3>
                  <p className="text-sm text-[#9b9b9b] mt-0.5">
                    {profile?.email || user.email}
                  </p>
                  <p className="text-[11px] text-[#777777] font-mono-num mt-1">
                    UID : {user.uid}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={refreshingProfile || busy}
                  onClick={async () => {
                    setRefreshingProfile(true);
                    try {
                      await onRefreshProfile();
                    } finally {
                      setRefreshingProfile(false);
                    }
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-[9px] bg-[#1e1e1e] border border-[#333333] text-xs font-bold text-[#f5f5f5] inline-flex items-center gap-1.5 hover:border-[#b7f36b] disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingProfile ? 'animate-spin' : ''}`} />
                  <span>Actualiser mon profil</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#191919] border border-[#292929] rounded-[12px] p-3">
                  <div className="text-[#9b9b9b]">Document Firestore</div>
                  <div
                    className={`font-bold mt-1 ${
                      profile?.existsInFirestore ? 'text-[#b7f36b]' : 'text-[#ff9999]'
                    }`}
                  >
                    {profile?.existsInFirestore ? 'Trouvé dans utilisateurs' : 'Absent / inaccessible'}
                  </div>
                </div>
                <div className="bg-[#191919] border border-[#292929] rounded-[12px] p-3">
                  <div className="text-[#9b9b9b]">rôle / actif</div>
                  <div className="font-bold text-[#f5f5f5] mt-1">
                    {isAdmin
                      ? 'admin · actif (true)'
                      : `${profile?.role || 'user'} · ${profile?.active ? 'actif (true)' : 'inactif (false)'}`}
                  </div>
                </div>
                <div className="bg-[#191919] border border-[#292929] rounded-[12px] p-3 col-span-2">
                  <div className="text-[#9b9b9b]">Abonnement</div>
                  <div className="font-bold text-[#b7f36b] mt-1">{subLabel}</div>
                </div>
              </div>

              {!user.emailVerified && (
                <div className="p-3.5 rounded-[12px] border border-[#51451f] bg-[#211d12] text-xs text-[#d8c58c] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span>Ton adresse e-mail n&apos;est pas encore vérifiée.</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSendVerification}
                    className="min-h-[42px] px-3.5 py-2 rounded-[8px] bg-[#b7f36b] text-[#111111] font-bold whitespace-nowrap"
                  >
                    Envoyer le lien
                  </button>
                </div>
              )}

              {profile?.existsInFirestore && (
                <div className="pt-2 border-t border-[#262626]">
                  <label htmlFor="editDisplayName" className="block text-xs text-[#9b9b9b] mb-1.5">
                    Modifier ton nom affiché
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="editDisplayName"
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder={profile?.name || 'Ton nom'}
                      className="flex-1 min-h-[48px] bg-[#141414] text-[#eeeeee] border border-[#333333] rounded-[9px] px-3.5 text-sm"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleUpdateName}
                      className="min-h-[48px] px-4 rounded-[9px] bg-[#242424] border border-[#373737] text-sm font-bold hover:bg-[#2d2d2d]"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleLogout}
                className="w-full min-h-[54px] px-5 py-3 rounded-[11px] bg-[#242424] text-[#eeeeee] border border-[#373737] font-bold hover:bg-[#2e2e2e]"
              >
                Me déconnecter
              </button>
            </div>
          )}
        </div>

        {/* Diagnostic Firebase en direct */}
        <div className="bg-[#121212] border border-[#292929] p-6 rounded-[18px] space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold">Diagnostic Firebase</h3>
              <p className="text-xs text-[#9b9b9b] mt-0.5">
                Projet configuré :{' '}
                <span className="font-mono-num text-[#f5f5f5]">{firebaseConfig.projectId}</span>
              </p>
            </div>
            <button
              type="button"
              disabled={testingConn}
              onClick={handleTestConnection}
              className="min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#242424] border border-[#373737] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#2d2d2d]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingConn ? 'animate-spin' : ''}`} />
              <span>Tester</span>
            </button>
          </div>

          <div
            className={`p-4 rounded-[12px] border text-xs flex items-start gap-3 ${
              diagnostic.status === 'connected'
                ? 'bg-[#1a2614] border-[#3d5c2b] text-[#b7f36b]'
                : 'bg-[#251a14] border-[#6b4423] text-[#f3c68f]'
            }`}
          >
            {diagnostic.status === 'connected' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-bold">
                {diagnostic.status === 'connected'
                  ? 'Connexion Firestore active'
                  : diagnostic.status === 'permission-denied'
                    ? 'Règles Firestore à publier dans Firebase Console'
                    : diagnostic.status === 'checking'
                      ? 'Vérification en cours…'
                      : 'Connexion Firestore à vérifier'}
              </div>
              <div className="mt-1 opacity-90">{diagnostic.detail}</div>
            </div>
          </div>

          <div className="text-xs text-[#9b9b9b] space-y-2">
            <p className="m-0">
              Les règles du fichier <code className="text-[#f5f5f5]">firestore.rules</code> sont adaptées à la collection{' '}
              <code className="text-[#f5f5f5]">utilisateurs</code> (<code className="text-[#f5f5f5]">Courriel</code>,{' '}
              <code className="text-[#f5f5f5]">rôle</code>, <code className="text-[#f5f5f5]">actif</code>). Publiez-les dans{' '}
              <strong className="text-[#f5f5f5]">Firebase Console → Firestore Database → Règles</strong> :
            </p>
            <button
              type="button"
              onClick={copyRules}
              className="min-h-[44px] px-3.5 py-2 rounded-[9px] bg-[#1e1e1e] border border-[#333333] text-xs font-bold text-[#f5f5f5] inline-flex items-center gap-2 hover:border-[#b7f36b]"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copiedRules ? 'Règles copiées !' : 'Copier les règles Firestore'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 rounded-[12px] border border-[#51451f] bg-[#211d12] text-[#d8c58c] text-xs mt-5">
        Important : la création du compte enregistre ton profil dans Firestore mais ne confirme aucun paiement automatique. Ne partage jamais ton mot de passe.
      </div>
    </div>
  );
}
