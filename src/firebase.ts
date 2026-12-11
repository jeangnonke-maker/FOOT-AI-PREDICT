import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';

// Configuration Firebase du projet existant FOOT AI PREDICT (foot-ai-predict-6fdf3)
export const firebaseConfig = {
  apiKey: 'AIzaSyCMQRiSC3xkTUcsnpNe69nVR6vaJmEMCCw',
  authDomain: 'foot-ai-predict-6fdf3.firebaseapp.com',
  projectId: 'foot-ai-predict-6fdf3',
  storageBucket: 'foot-ai-predict-6fdf3.firebasestorage.app',
  messagingSenderId: '318464597712',
  appId: '1:318464597712:web:99524425ff164ede2848d5',
};

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export type FirebaseConnectionStatus =
  | 'checking'
  | 'connected'
  | 'permission-denied'
  | 'offline'
  | 'error';

export interface FirebaseDiagnosticResult {
  status: FirebaseConnectionStatus;
  detail: string;
}

export async function testFirestoreConnection(): Promise<FirebaseDiagnosticResult> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return {
      status: 'connected',
      detail: `Connecté au projet Firebase ${firebaseConfig.projectId}`,
    };
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    const message = error instanceof Error ? error.message : String(error);

    if (code === 'permission-denied' || message.includes('Missing or insufficient permissions')) {
      return {
        status: 'permission-denied',
        detail:
          'Serveur Firebase joint, mais les règles Firestore actuelles bloquent la lecture/écriture.',
      };
    }

    if (
      code === 'unavailable' ||
      message.includes('the client is offline') ||
      message.includes('Failed to get document because the client is offline')
    ) {
      return {
        status: 'offline',
        detail: 'Impossible de joindre Firestore (hors ligne ou base non initialisée).',
      };
    }

    return {
      status: 'error',
      detail: message,
    };
  }
}

export function friendlyFirebaseError(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  let code = (error as { code?: string })?.code || '';

  if (!code && rawMessage.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as { error?: string };
      if (parsed.error?.includes('Missing or insufficient permissions')) {
        code = 'permission-denied';
      }
    } catch {
      // ignore JSON parse errors
    }
  }

  if (!code && rawMessage.includes('Missing or insufficient permissions')) {
    code = 'permission-denied';
  }

  const messages: Record<string, string> = {
    'auth/email-already-in-use':
      'Cette adresse e-mail possède déjà un compte. Essaie de te connecter.',
    'auth/invalid-email': 'Cette adresse e-mail ne semble pas valide.',
    'auth/weak-password': 'Choisis un mot de passe d’au moins 6 caractères.',
    'auth/user-not-found': 'Aucun compte trouvé avec cette adresse e-mail.',
    'auth/wrong-password': 'Mot de passe incorrect.',
    'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
    'auth/too-many-requests': 'Trop de tentatives. Réessaie plus tard.',
    'auth/network-request-failed': 'Connexion Internet indisponible. Vérifie ton réseau.',
    'auth/operation-not-allowed':
      "La connexion E-mail/Mot de passe n'est pas activée dans Firebase Console > Authentication > Sign-in method.",
    'auth/unauthorized-domain':
      "Ce domaine n'est pas encore autorisé dans Firebase Console > Authentication > Settings > Authorized domains.",
    'auth/operation-not-supported-in-this-environment':
      "L'authentification nécessite un serveur http(s):// ou localhost (évite file:// dans l'APK).",
    'permission-denied':
      'Firestore bloque cette opération (règles de sécurité). Publie les règles firestore.rules dans Firebase Console.',
    unavailable: 'Service Firestore temporairement indisponible. Vérifie ta connexion.',
  };

  return messages[code] || `Erreur Firebase : ${rawMessage}`;
}
