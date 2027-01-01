# main-notifications-worker

Envoie les notifications push de tous les comptes Lumaris, depuis le compte admin. La clé Apple reste ici : aucun compte client ne la reçoit.

## Trajet d'une notification

1. Un worker du compte client appelle `notifications-client-worker` par liaison privée.
2. Celui-ci crée un code de 10 chiffres, l'enregistre avec l'empreinte du message, puis envoie les deux à `https://notifications.lumaris.fr.eu.org/send`.
3. Ce worker demande confirmation à `notifications-client-worker.<compte>-cloudflare-account.workers.dev/confirm`. L'adresse est construite ici : la demande ne peut pas en choisir une autre.
4. Le code est confirmé une seule fois, et seulement pour ce message. La notification part ensuite chez Apple.

La réponse contient `sent`, `failed` et `invalid`, la liste des appareils à oublier.

Limites : 20 appareils par demande, 60 demandes par minute et par compte. Le texte des notifications et les identifiants d'appareils ne sont jamais écrits dans les logs.

## Installation

| Secret Store | Valeur |
| --- | --- |
| `APNS_KEY_ID` | identifiant de la clé Apple (.p8) |
| `APNS_TEAM_ID` | identifiant de l'équipe Apple Developer |
| `APNS_AUTH_KEY` | contenu du fichier .p8 |

Mettre l'identifiant du store dans `wrangler.jsonc`, puis :

```bash
npm install
npm test
npm run check
npm run deploy
```

Android, facultatif : `npx wrangler secret put FCM_SERVICE_ACCOUNT` avec le JSON du compte de service Firebase.

## Code

- `src/index.ts` : route `/send`, confirmation et limites.
- `src/message.ts` : vérification des demandes, testée par `npm test`.
- `src/push.ts` : envoi à Apple et Google.
