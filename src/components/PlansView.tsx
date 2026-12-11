import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Clock } from 'lucide-react';
import { friendlyFirebaseError } from '../firebase.ts';
import { createSubscriptionRequest } from '../services/firestoreService.ts';
import type { SubscriptionRequestDoc, UserProfile } from '../types/football.ts';

interface PlansViewProps {
  user: User | null;
  profile: UserProfile | null;
  myRequests: SubscriptionRequestDoc[];
  onRequestCreated: (req: SubscriptionRequestDoc) => void;
  onGoToAccount: () => void;
}

export function PlansView({
  user,
  profile,
  myRequests,
  onRequestCreated,
  onGoToAccount,
}: PlansViewProps) {
  const [selectedPlan, setSelectedPlan] = useState<'pass_7d' | 'pass_30d' | null>(null);
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  async function handleSubmitRequest(planId: 'pass_7d' | 'pass_30d') {
    if (!user) {
      onGoToAccount();
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const created = await createSubscriptionRequest({
        user,
        profile,
        planId,
        phone,
        note,
      });
      onRequestCreated(created);
      setSelectedPlan(null);
      setPhone('');
      setNote('');
      setFeedback({
        text: 'Ta demande d’abonnement a bien été enregistrée dans Firestore. Elle apparaîtra dans le panneau Administration pour validation.',
        isError: false,
      });
    } catch (err) {
      setFeedback({ text: friendlyFirebaseError(err), isError: true });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="text-[11px] font-bold tracking-[1.7px] text-[#b7f36b]">OFFRES &amp; ACCÈS</div>
      <h1 className="text-[clamp(25px,4vw,36px)] leading-[1.15] font-extrabold my-2">
        Choisir un abonnement
      </h1>
      <p className="text-[#9b9b9b] mt-1">
        Les demandes d&apos;abonnement sont enregistrées dans Firestore et activées après vérification.
      </p>

      {profile && profile.subscription !== 'none' && (
        <div className="mt-5 p-4 rounded-[14px] bg-[#1a2614] border border-[#3d5c2b] text-[#b7f36b] text-sm flex items-center gap-3">
          <Check className="w-5 h-5 shrink-0" />
          <div>
            <strong>
              Abonnement actif :{' '}
              {profile.subscription === 'pass_30d' ? 'Pass 30 jours' : 'Pass 7 jours'}
            </strong>
            {profile.subscriptionExpiresAt && (
              <span className="text-xs block opacity-90 mt-0.5">
                Valable jusqu&apos;au{' '}
                {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long' }).format(
                  new Date(profile.subscriptionExpiresAt),
                )}
              </span>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`mt-5 p-4 rounded-[12px] text-xs border ${
            feedback.isError
              ? 'border-[#7a3333] bg-[#2a1515] text-[#ffaaaa]'
              : 'border-[#3d5c2b] bg-[#1a2614] text-[#b7f36b]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
        <div className="bg-[#121212] border border-[#292929] rounded-[17px] p-6 flex flex-col justify-between">
          <div>
            <span className="inline-block text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#202020] text-[#cccccc]">
              PASS 7 JOURS
            </span>
            <div className="font-mono-num text-[32px] font-black my-3">
              3 000 <small className="text-[13px] font-sans font-normal text-[#9b9b9b]">FCFA</small>
            </div>
            <ul className="pl-5 text-[#aaaaaa] leading-[2] text-sm list-disc mb-6">
              <li>Accès aux prédictions Premium</li>
              <li>Scores exacts estimés</li>
              <li>Analyses de matchs</li>
              <li>Valable 7 jours</li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!user) onGoToAccount();
              else setSelectedPlan('pass_7d');
            }}
            className="min-h-[54px] w-full px-5 py-3 rounded-[12px] bg-[#b7f36b] text-[#111111] font-extrabold text-[16px] hover:brightness-95"
          >
            {user ? 'Demander le Pass 7 jours' : 'Se connecter pour demander'}
          </button>
        </div>

        <div className="bg-[#121212] border border-[#708f46] rounded-[17px] p-6 flex flex-col justify-between">
          <div>
            <span className="inline-block text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#26351b] text-[#b7f36b]">
              PASS 30 JOURS
            </span>
            <div className="font-mono-num text-[32px] font-black my-3">
              5 000 <small className="text-[13px] font-sans font-normal text-[#9b9b9b]">FCFA</small>
            </div>
            <ul className="pl-5 text-[#aaaaaa] leading-[2] text-sm list-disc mb-6">
              <li>Toutes les fonctionnalités Premium</li>
              <li>Analyses approfondies</li>
              <li>Prédictions quotidiennes</li>
              <li>Valable 30 jours</li>
            </ul>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!user) onGoToAccount();
              else setSelectedPlan('pass_30d');
            }}
            className="min-h-[54px] w-full px-5 py-3 rounded-[12px] bg-[#b7f36b] text-[#111111] font-extrabold text-[16px] hover:brightness-95"
          >
            {user ? 'Demander le Pass 30 jours' : 'Se connecter pour demander'}
          </button>
        </div>
      </div>

      {selectedPlan && user && (
        <div className="mt-6 bg-[#121212] border border-[#708f46] rounded-[16px] p-6">
          <h3 className="text-base font-bold mb-1">
            Confirmer la demande :{' '}
            {selectedPlan === 'pass_30d' ? 'Pass 30 jours (5 000 FCFA)' : 'Pass 7 jours (3 000 FCFA)'}
          </h3>
          <p className="text-xs text-[#9b9b9b] mb-4">
            Cette demande sera enregistrée dans Firestore pour le compte {user.email}.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
            <div>
              <label htmlFor="subPhone" className="block text-xs text-[#9b9b9b] mb-1">
                Numéro de contact (optionnel)
              </label>
              <input
                id="subPhone"
                type="tel"
                placeholder="Ex. +225 07 00 00 00 00"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[48px] bg-[#141414] border border-[#333333] rounded-[9px] px-3.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="subNote" className="block text-xs text-[#9b9b9b] mb-1">
                Référence ou message (optionnel)
              </label>
              <input
                id="subNote"
                type="text"
                placeholder="Ex. Demande d'activation"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full min-h-[48px] bg-[#141414] border border-[#333333] rounded-[9px] px-3.5 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitRequest(selectedPlan)}
              className="min-h-[48px] px-5 py-2.5 rounded-[10px] bg-[#b7f36b] text-[#111111] font-extrabold text-sm disabled:opacity-60"
            >
              {submitting ? 'Envoi en cours…' : 'Envoyer ma demande'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setSelectedPlan(null)}
              className="min-h-[48px] px-5 py-2.5 rounded-[10px] bg-[#242424] border border-[#373737] text-sm font-bold"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {user && myRequests.length > 0 && (
        <div className="mt-7">
          <h3 className="text-base font-bold mb-3">Mes demandes enregistrées</h3>
          <div className="overflow-x-auto border border-[#292929] rounded-[14px] bg-[#121212]">
            <table className="w-full min-w-[540px] border-collapse text-sm">
              <thead>
                <tr className="text-[#888888] text-[11px] uppercase tracking-wider border-b border-[#292929]">
                  <th className="text-left p-3.5">Formule</th>
                  <th className="text-left p-3.5">Montant</th>
                  <th className="text-left p-3.5">Date</th>
                  <th className="text-left p-3.5">Statut</th>
                </tr>
              </thead>
              <tbody>
                {myRequests.map((req) => (
                  <tr key={req.id} className="border-b border-[#222222] last:border-b-0">
                    <td className="p-3.5 font-semibold">{req.planLabel}</td>
                    <td className="p-3.5 font-mono-num">
                      {req.amountFcfa.toLocaleString('fr-FR')} FCFA
                    </td>
                    <td className="p-3.5 text-xs text-[#9b9b9b]">
                      {req.createdAt
                        ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' }).format(
                            new Date(req.createdAt),
                          )
                        : '—'}
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full ${
                          req.status === 'approved'
                            ? 'bg-[#1d2b19] text-[#b7f36b]'
                            : req.status === 'rejected'
                              ? 'bg-[#321d1d] text-[#ff9999]'
                              : 'bg-[#28221a] text-[#e7c77a]'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {req.status === 'approved'
                          ? 'Activé'
                          : req.status === 'rejected'
                            ? 'Refusé'
                            : 'En attente'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="p-4 rounded-[12px] border border-[#51451f] bg-[#211d12] text-[#d8c58c] text-xs mt-5">
        Note : Le paiement automatique Wave n&apos;est pas encore relié. Chaque demande est validée manuellement par l&apos;administrateur avant l&apos;activation du pass.
      </div>
    </div>
  );
}
