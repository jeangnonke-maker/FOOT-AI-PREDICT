import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';
import type {
  FootballMatch,
  PredictionOutcomeStatus,
  SavedPrediction,
  SubscriptionPlan,
  SubscriptionRequestDoc,
  UserProfile,
} from '../types/football.ts';

const UTILISATEURS_COLLECTION = 'utilisateurs';

function toIsoString(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

function mapUtilisateurDoc(
  uid: string,
  data: Record<string, unknown>,
  fallbackUser?: User | null,
): UserProfile {
  const email = String(data['Courriel'] ?? fallbackUser?.email ?? '');
  const isAdminRole = data['rôle'] === 'admin';
  const isActif = data['actif'] === true;
  const displayName = String(
    data['nom'] ??
      fallbackUser?.displayName ??
      (email.includes('@') ? email.split('@')[0] : 'Utilisateur'),
  );
  const rawSub = data['abonnement'] ?? 'none';
  const subscription: SubscriptionPlan =
    rawSub === 'pass_7d' || rawSub === 'pass_30d' ? rawSub : 'none';

  return {
    uid,
    name: displayName,
    email,
    role: isAdminRole ? 'admin' : 'user',
    subscription,
    subscriptionExpiresAt: toIsoString(data['abonnementExpireLe']),
    active: isActif,
    existsInFirestore: true,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

/**
 * Lit uniquement le document existant utilisateurs/{uid} sans jamais le modifier ni l'écraser.
 */
export async function fetchUtilisateurProfile(user: User): Promise<UserProfile> {
  const path = `${UTILISATEURS_COLLECTION}/${user.uid}`;
  const ref = doc(db, UTILISATEURS_COLLECTION, user.uid);

  try {
    let snap;
    try {
      snap = await getDocFromServer(ref);
    } catch (serverErr) {
      const code = (serverErr as { code?: string })?.code || '';
      if (code === 'unavailable') {
        snap = await getDoc(ref);
      } else {
        throw serverErr;
      }
    }
    if (snap.exists()) {
      return mapUtilisateurDoc(user.uid, snap.data() as Record<string, unknown>, user);
    }

    return {
      uid: user.uid,
      name: user.displayName || user.email?.split('@')[0] || 'Utilisateur',
      email: user.email || '',
      role: 'user',
      subscription: 'none',
      subscriptionExpiresAt: null,
      active: false,
      existsInFirestore: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Crée un document dans utilisateurs/{uid} uniquement lors d'une nouvelle inscription
 * et seulement si le document n'existe pas déjà (ne touche jamais un compte existant).
 */
export async function createUtilisateurOnRegister(
  user: User,
  preferredName?: string,
): Promise<UserProfile> {
  const path = `${UTILISATEURS_COLLECTION}/${user.uid}`;
  const ref = doc(db, UTILISATEURS_COLLECTION, user.uid);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return mapUtilisateurDoc(user.uid, existingSnap.data() as Record<string, unknown>, user);
    }

    const displayName = (
      preferredName ||
      user.displayName ||
      user.email?.split('@')[0] ||
      'Utilisateur'
    )
      .trim()
      .slice(0, 100);
    const email = (user.email || '').trim().slice(0, 150);

    await setDoc(ref, {
      Courriel: email,
      rôle: 'user',
      actif: true,
      nom: displayName,
      abonnement: 'none',
      abonnementExpireLe: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      name: displayName,
      email,
      role: 'user',
      subscription: 'none',
      subscriptionExpiresAt: null,
      active: true,
      existsInFirestore: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Vérification stricte : le document utilisateurs/{uid} doit exister,
 * avoir "rôle" === "admin" ET "actif" === true.
 */
export function isActiveAdminProfile(
  user: User | null,
  profile: UserProfile | null,
): boolean {
  if (!user || !profile) return false;
  return (
    profile.existsInFirestore === true &&
    profile.role === 'admin' &&
    profile.active === true
  );
}

export async function updateOwnDisplayName(uid: string, name: string): Promise<void> {
  const trimmed = name.trim().slice(0, 100);
  if (!trimmed) return;
  const path = `${UTILISATEURS_COLLECTION}/${uid}`;
  try {
    await updateDoc(doc(db, UTILISATEURS_COLLECTION, uid), {
      nom: trimmed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function evaluateOutcome(
  predictedHome: number,
  predictedAway: number,
  actualHome: number | null,
  actualAway: number | null,
  status: string,
): PredictionOutcomeStatus {
  if (status !== 'FINISHED' || actualHome === null || actualAway === null) {
    return 'pending';
  }
  if (predictedHome === actualHome && predictedAway === actualAway) {
    return 'exact';
  }
  const predDiff = Math.sign(predictedHome - predictedAway);
  const actDiff = Math.sign(actualHome - actualAway);
  if (predDiff === actDiff) {
    return 'correct_winner';
  }
  return 'missed';
}

function mapPredictionDoc(id: string, data: Record<string, unknown>): SavedPrediction {
  return {
    id,
    matchId: Number(data.matchId || 0),
    competitionCode: String(data.competitionCode || ''),
    competitionName: String(data.competitionName || ''),
    homeTeam: String(data.homeTeam || ''),
    awayTeam: String(data.awayTeam || ''),
    homeCrest: String(data.homeCrest || ''),
    awayCrest: String(data.awayCrest || ''),
    utcDate: String(data.utcDate || ''),
    predictedHome: Number(data.predictedHome ?? 0),
    predictedAway: Number(data.predictedAway ?? 0),
    probHome: Number(data.probHome ?? 0),
    probDraw: Number(data.probDraw ?? 0),
    probAway: Number(data.probAway ?? 0),
    confidence: Number(data.confidence ?? 0),
    recommendedPick: String(data.recommendedPick || ''),
    actualHome: typeof data.actualHome === 'number' ? data.actualHome : null,
    actualAway: typeof data.actualAway === 'number' ? data.actualAway : null,
    matchStatus: String(data.matchStatus || 'SCHEDULED'),
    outcomeStatus: (data.outcomeStatus as PredictionOutcomeStatus) || 'pending',
    authorId: String(data.authorId || ''),
    authorName: String(data.authorName || ''),
    isOfficial: Boolean(data.isOfficial),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function loadPredictions(uid: string | null): Promise<SavedPrediction[]> {
  const results = new Map<string, SavedPrediction>();

  try {
    const officialQuery = query(
      collection(db, 'predictions'),
      where('isOfficial', '==', true),
      orderBy('utcDate', 'desc'),
      limit(40),
    );
    const officialSnap = await getDocs(officialQuery);
    for (const d of officialSnap.docs) {
      results.set(d.id, mapPredictionDoc(d.id, d.data()));
    }
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    if (errMsg.includes('requires an index') || errMsg.includes('failed-precondition')) {
      try {
        const simpleOfficial = query(
          collection(db, 'predictions'),
          where('isOfficial', '==', true),
          limit(40),
        );
        const officialSnap = await getDocs(simpleOfficial);
        for (const d of officialSnap.docs) {
          results.set(d.id, mapPredictionDoc(d.id, d.data()));
        }
      } catch (innerErr) {
        handleFirestoreError(innerErr, OperationType.LIST, 'predictions');
      }
    } else {
      handleFirestoreError(error, OperationType.LIST, 'predictions');
    }
  }

  if (uid) {
    try {
      const ownQuery = query(
        collection(db, 'predictions'),
        where('authorId', '==', uid),
        limit(40),
      );
      const ownSnap = await getDocs(ownQuery);
      for (const d of ownSnap.docs) {
        results.set(d.id, mapPredictionDoc(d.id, d.data()));
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'predictions');
    }
  }

  return Array.from(results.values()).sort(
    (a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime(),
  );
}

export async function savePredictionToFirestore(
  match: FootballMatch,
  user: User,
  profile: UserProfile | null,
  asOfficial: boolean,
): Promise<SavedPrediction> {
  const docId = asOfficial ? `official_${match.id}` : `user_${user.uid}_${match.id}`;
  const path = `predictions/${docId}`;
  const ref = doc(db, 'predictions', docId);

  const actualHome = match.score.fullTime.home;
  const actualAway = match.score.fullTime.away;
  const outcomeStatus = evaluateOutcome(
    match.prediction.predictedHome,
    match.prediction.predictedAway,
    actualHome,
    actualAway,
    match.status,
  );

  const authorName = (profile?.name || user.displayName || user.email || 'Membre')
    .trim()
    .slice(0, 100);

  const payload = {
    matchId: match.id,
    competitionCode: match.competition.code.slice(0, 10),
    competitionName: match.competition.name.slice(0, 100),
    homeTeam: match.homeTeam.shortName.slice(0, 100),
    awayTeam: match.awayTeam.shortName.slice(0, 100),
    homeCrest: match.homeTeam.crest.slice(0, 300),
    awayCrest: match.awayTeam.crest.slice(0, 300),
    utcDate: match.utcDate.slice(0, 40),
    predictedHome: match.prediction.predictedHome,
    predictedAway: match.prediction.predictedAway,
    probHome: match.prediction.probHome,
    probDraw: match.prediction.probDraw,
    probAway: match.prediction.probAway,
    confidence: match.prediction.confidence,
    recommendedPick: match.prediction.recommendedPick.slice(0, 120),
    actualHome,
    actualAway,
    matchStatus: match.status.slice(0, 30),
    outcomeStatus,
    authorId: user.uid,
    authorName,
    isOfficial: asOfficial,
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    }

    return {
      id: docId,
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSavedPrediction(predictionId: string): Promise<void> {
  const path = `predictions/${predictionId}`;
  try {
    await deleteDoc(doc(db, 'predictions', predictionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncPredictionsWithMatches(
  saved: SavedPrediction[],
  liveMatches: FootballMatch[],
  currentUid: string | null,
  isAdmin: boolean,
): Promise<SavedPrediction[]> {
  if (saved.length === 0 || liveMatches.length === 0) return saved;

  const byMatchId = new Map<number, FootballMatch>();
  for (const m of liveMatches) {
    byMatchId.set(m.id, m);
  }

  const batch = writeBatch(db);
  let updatesCount = 0;

  const updatedList = saved.map((item) => {
    const match = byMatchId.get(item.matchId);
    if (!match) return item;

    const actualHome = match.score.fullTime.home;
    const actualAway = match.score.fullTime.away;
    const newOutcome = evaluateOutcome(
      item.predictedHome,
      item.predictedAway,
      actualHome,
      actualAway,
      match.status,
    );

    const changed =
      item.matchStatus !== match.status ||
      item.actualHome !== actualHome ||
      item.actualAway !== actualAway ||
      item.outcomeStatus !== newOutcome;

    if (!changed) return item;

    const canUpdate = isAdmin || (currentUid !== null && item.authorId === currentUid);
    if (canUpdate && updatesCount < 20) {
      batch.update(doc(db, 'predictions', item.id), {
        actualHome,
        actualAway,
        matchStatus: match.status.slice(0, 30),
        outcomeStatus: newOutcome,
        updatedAt: serverTimestamp(),
      });
      updatesCount++;
    }

    return {
      ...item,
      actualHome,
      actualAway,
      matchStatus: match.status,
      outcomeStatus: newOutcome,
    };
  });

  if (updatesCount > 0) {
    try {
      await batch.commit();
    } catch {
      // Non-blocking sync; local view still displays updated scores
    }
  }

  return updatedList;
}

export async function createSubscriptionRequest(params: {
  user: User;
  profile: UserProfile | null;
  planId: 'pass_7d' | 'pass_30d';
  phone: string;
  note: string;
}): Promise<SubscriptionRequestDoc> {
  const { user, profile, planId, phone, note } = params;
  const planLabel = planId === 'pass_7d' ? 'Pass 7 jours' : 'Pass 30 jours';
  const amountFcfa = planId === 'pass_7d' ? 3000 : 5000;
  const userName = (profile?.name || user.displayName || 'Utilisateur').trim().slice(0, 100);
  const userEmail = (profile?.email || user.email || '').trim().slice(0, 150);

  const payload = {
    userId: user.uid,
    userName,
    userEmail,
    planId,
    planLabel,
    amountFcfa,
    phone: phone.trim().slice(0, 40),
    note: note.trim().slice(0, 240),
    status: 'pending' as const,
    reviewedBy: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(db, 'subscriptionRequests'), payload);
    return {
      id: docRef.id,
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'subscriptionRequests');
  }
}

export async function loadMySubscriptionRequests(uid: string): Promise<SubscriptionRequestDoc[]> {
  try {
    const q = query(
      collection(db, 'subscriptionRequests'),
      where('userId', '==', uid),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          userName: String(data.userName || ''),
          userEmail: String(data.userEmail || ''),
          planId: data.planId === 'pass_30d' ? 'pass_30d' : 'pass_7d',
          planLabel: String(data.planLabel || ''),
          amountFcfa: Number(data.amountFcfa || 0),
          phone: String(data.phone || ''),
          note: String(data.note || ''),
          status: (data.status as 'pending' | 'approved' | 'rejected') || 'pending',
          reviewedBy: data.reviewedBy ? String(data.reviewedBy) : null,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        } satisfies SubscriptionRequestDoc;
      })
      .sort(
        (a, b) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'subscriptionRequests');
  }
}

export async function loadAdminDashboardData(): Promise<{
  users: UserProfile[];
  requests: SubscriptionRequestDoc[];
}> {
  try {
    const [usersSnap, reqSnap] = await Promise.all([
      getDocs(query(collection(db, UTILISATEURS_COLLECTION), limit(100))),
      getDocs(query(collection(db, 'subscriptionRequests'), limit(100))),
    ]);

    const users: UserProfile[] = usersSnap.docs.map((d) =>
      mapUtilisateurDoc(d.id, d.data() as Record<string, unknown>),
    );

    const requests: SubscriptionRequestDoc[] = reqSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
          userName: String(data.userName || ''),
          userEmail: String(data.userEmail || ''),
          planId: data.planId === 'pass_30d' ? 'pass_30d' : 'pass_7d',
          planLabel: String(data.planLabel || ''),
          amountFcfa: Number(data.amountFcfa || 0),
          phone: String(data.phone || ''),
          note: String(data.note || ''),
          status: (data.status as 'pending' | 'approved' | 'rejected') || 'pending',
          reviewedBy: data.reviewedBy ? String(data.reviewedBy) : null,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        } satisfies SubscriptionRequestDoc;
      })
      .sort(
        (a, b) =>
          new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
      );

    return { users, requests };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admin_dashboard');
  }
}

export async function reviewSubscriptionRequest(params: {
  request: SubscriptionRequestDoc;
  decision: 'approved' | 'rejected';
  adminUid: string;
}): Promise<void> {
  const { request, decision, adminUid } = params;
  const batch = writeBatch(db);
  const reqRef = doc(db, 'subscriptionRequests', request.id);

  batch.update(reqRef, {
    status: decision,
    reviewedBy: adminUid,
    updatedAt: serverTimestamp(),
  });

  if (decision === 'approved') {
    const days = request.planId === 'pass_30d' ? 30 : 7;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    const userRef = doc(db, UTILISATEURS_COLLECTION, request.userId);
    batch.update(userRef, {
      abonnement: request.planId,
      abonnementExpireLe: expiresAt,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `subscriptionRequests/${request.id}`);
  }
}
