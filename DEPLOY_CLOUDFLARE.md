# Déploiement crusthylia.com sur Cloudflare Pages

État au 2026-10-18 : Vercel répond `402 DEPLOYMENT_DISABLED` → le site est mort.
Tout le code est prêt et testé en local (`npx wrangler pages dev dist`). Il reste
les étapes ci-dessous, **à faire à la main, dans l'ordre**. Rien n'est commité ni déployé.

Ce qui est dans le repo :

| Fichier | Rôle |
|---|---|
| `functions/api/send.js` | Pages Function `POST /api/send` → envoie le formulaire par email via Resend |
| `contact.html`, `reservation.html` | le submit envoie l'email **et** ouvre WhatsApp (comme avant) |
| `_redirects` | `/` → contenu de `homepage.html` (rewrite 200) |
| `_headers` | cache (assets 1 an) + en-têtes de sécurité (port de `vercel.json`) |
| `404.html` | page 404 (sans elle, Pages renvoie `index.html` en 200 pour toute URL inconnue) |
| `scripts/build.mjs` | `npm run build` → copie **uniquement** le site dans `dist/` |
| `.dev.vars` | clé Resend locale pour `wrangler pages dev` — **ignoré par git, ne jamais commiter** |
| `tests/forms-dev-server.mjs` | test Playwright : submit → `/api/send` + popup wa.me (serveur dev requis) |

Commandes npm : `npm run build` · `npm run dev` (serveur local http://127.0.0.1:8788) · `npm run deploy`.

---

## 1. Se connecter à Cloudflare avec Wrangler

Dans le terminal du repo (dans Claude Code, préfixer avec `!`) :

```
npx wrangler login
```

Un navigateur s'ouvre → autoriser Wrangler. Vérifier : `npx wrangler whoami`.

Pas encore de compte Cloudflare ? Créer un compte gratuit sur https://dash.cloudflare.com/sign-up
avec **crusthylia@gmail.com** (ou hamzaziouine.23@gmail.com) avant de lancer `login`.

## 2. Premier déploiement (crée le projet Pages)

```
npm run build && npx wrangler pages deploy dist --project-name crusthylia
```

À la première exécution Wrangler demande de créer le projet → oui, branche de production `main`.
Il affiche une URL du type `https://<hash>.crusthylia.pages.dev` et le projet répond sur
`https://crusthylia.pages.dev`. Ouvrir cette URL : la page d'accueil doit s'afficher.

(Wrangler détecte tout seul le dossier `functions/` à la racine du repo : il faut lancer la
commande depuis la racine, pas depuis `dist/`.)

## 3. Secrets / variables du projet

La clé Resend est dans `C:\Users\ultra pc\.secrets\resend-key.txt`. Pour chaque commande,
coller la valeur quand Wrangler la demande :

```
npx wrangler pages secret put RESEND_API_KEY --project-name crusthylia
npx wrangler pages secret put MAIL_TO        --project-name crusthylia
npx wrangler pages secret put MAIL_FROM      --project-name crusthylia
```

Valeurs **pour l'instant** (tant que le domaine n'est pas vérifié dans Resend, étape 7) :

- `RESEND_API_KEY` = contenu de `resend-key.txt` (commence par `re_`)
- `MAIL_TO` = `hamzaziouine.23@gmail.com`  ← `onboarding@resend.dev` ne peut livrer qu'à cette adresse
- `MAIL_FROM` = `Crusthy'lia Site <onboarding@resend.dev>`

Puis **redéployer** pour que les secrets soient pris en compte :

```
npm run deploy
```

Test : sur `https://crusthylia.pages.dev/reservation.html`, envoyer une réservation bidon →
WhatsApp s'ouvre **et** un email « Réservation — … » arrive sur hamzaziouine.23@gmail.com.
Si l'email n'arrive pas : Cloudflare dash → Workers & Pages → crusthylia → Deployments →
View details → Functions → **Real-time logs** (les erreurs sont loguées : `send_not_configured`,
`resend_error …`).

## 4. Ajouter crusthylia.com à Cloudflare (plan Free)

Dash Cloudflare → **Add a domain** → `crusthylia.com` → plan **Free** → Cloudflare scanne et
importe les enregistrements DNS actuels. Vérifier qu'il a bien importé ceux-ci (relevé du
2026-10-18 sur les DNS Namecheap) et les corriger :

| Type | Nom | Valeur actuelle (Namecheap) | À faire dans Cloudflare |
|---|---|---|---|
| NS | @ | dns1/dns2.registrar-servers.com | remplacé par les 2 NS Cloudflare (étape 5) |
| A | @ | 216.150.1.1 (Vercel, mort) | **supprimer** (remplacé par le CNAME Pages, étape 6) |
| AAAA | @ | — | rien |
| MX ×5 | @ | eforward1/2/3 (prio 10), eforward4 (15), eforward5 (20) `.registrar-servers.com` | ⚠️ voir note email ci-dessous |
| TXT | @ | `v=spf1 include:spf.efwd.registrar-servers.com ~all` | ⚠️ voir note email |
| TXT | @ | `apple-domain-verification=euaKc1dl29EhAdsT` | **garder** tel quel |
| www | — | aucun enregistrement | créé automatiquement à l'étape 6 |
| _dmarc | — | aucun | optionnel : `TXT _dmarc "v=DMARC1; p=none"` |

**⚠️ Email forwarding Namecheap.** Les MX `eforward*.registrar-servers.com` + le SPF `efwd`
sont la redirection d'emails Namecheap (ex. `contact@crusthylia.com` → Gmail). Elle **cesse de
fonctionner** dès que les nameservers quittent Namecheap, même si on recopie les MX.
Avant l'étape 5 : Namecheap → Domain List → Manage → **Redirect Email** → noter quelles
adresses sont redirigées et vers où. Puis dans Cloudflare : **Email → Email Routing → Enable**
→ recréer ces adresses (destination `crusthylia@gmail.com`, qui devra confirmer un email de
vérification). Email Routing remplace lui-même les MX et le TXT SPF (laisser Cloudflare
supprimer les anciens). Si aucune redirection n'existe dans Namecheap : supprimer simplement
les 5 MX et le TXT spf `efwd`.

## 5. Changer les nameservers dans Namecheap

Cloudflare affiche 2 nameservers (ex. `xxx.ns.cloudflare.com`, `yyy.ns.cloudflare.com`).
Namecheap → **Domain List → Manage → Nameservers → Custom DNS** → coller les deux → ✔.
Propagation : quelques minutes à 24 h. Cloudflare envoie un email « crusthylia.com is now
active on Cloudflare » quand c'est fait (ou bouton « Check nameservers »).

## 6. Rattacher le domaine au projet Pages

Dash → Workers & Pages → **crusthylia** → onglet **Custom domains** → **Set up a custom domain** :

1. `crusthylia.com` → Cloudflare propose de créer/remplacer l'enregistrement DNS (CNAME vers
   `crusthylia.pages.dev`) → **Activate domain**. S'il reste l'A `216.150.1.1`, accepter son
   remplacement ou le supprimer dans DNS → Records.
2. Recommencer pour `www.crusthylia.com`.

Attendre le statut **Active** (certificat TLS auto). Vérifier : https://crusthylia.com,
https://www.crusthylia.com, https://crusthylia.com/reservation.html.
Optionnel SEO : Rules → Redirect Rules → `www.crusthylia.com/*` → `https://crusthylia.com/${1}` (301).

## 7. Vérifier le domaine dans Resend → emails vers crusthylia@gmail.com

1. https://resend.com → **Domains → Add Domain** → `crusthylia.com` (région EU/Ireland de
   préférence). Resend affiche 3 enregistrements, typiquement :
   - `MX  send.crusthylia.com → feedback-smtp.<région>.amazonses.com` (prio 10)
   - `TXT send.crusthylia.com → v=spf1 include:amazonses.com ~all`
   - `TXT resend._domainkey.crusthylia.com → p=MIGf…` (DKIM)
2. Les recopier **exactement** dans Cloudflare → DNS → Records (ils sont sur le sous-domaine
   `send.`, donc aucun conflit avec Email Routing sur `@`). Bouton **Verify** dans Resend →
   statut *Verified* (quelques minutes).
3. Mettre à jour les secrets Pages puis redéployer :
   ```
   npx wrangler pages secret put MAIL_TO   --project-name crusthylia   → crusthylia@gmail.com
   npx wrangler pages secret put MAIL_FROM --project-name crusthylia   → Crusthy'lia <site@crusthylia.com>
   npm run deploy
   ```
   (`MAIL_TO` accepte plusieurs adresses séparées par des virgules, ex.
   `crusthylia@gmail.com,hamzaziouine.23@gmail.com`.)
4. Re-tester un formulaire sur https://crusthylia.com/contact.html → email reçu sur
   crusthylia@gmail.com, le « Répondre » part vers l'adresse du client.

## 8. Vérifier la fiche Google Business Profile

https://business.google.com → fiche Crusthy'lia → **Modifier le profil → Site Web** →
doit être exactement `https://crusthylia.com` (12 clics/mois en sept. 2026 arrivaient sur
l'erreur Vercel). Au passage : Search Console (https://search.google.com/search-console) →
demander une réindexation de `https://crusthylia.com/sitemap.xml`.

## 9. Après la mise en ligne

- Commiter + pousser (`git add -A && git commit && git push`) — `dist/` et `.dev.vars` sont ignorés.
- Vercel : supprimer le projet / détacher le domaine pour éviter toute confusion.
- Les anciens tests (`npm test`) tournent sur `npx serve .` et ne couvrent pas `/api/send`.

## Notes techniques

- Cloudflare Pages redirige en 308 `/<page>.html` → `/<page>` (URLs « propres »). Les liens
  internes `href="menu.html"` fonctionnent (via redirection). Le sitemap liste les `.html`;
  Google suivra les 308. Pour aller plus loin : remplacer les liens/sitemap par les URLs sans
  `.html` (pas bloquant).
- `assets/` est vide dans le repo (le site utilise Tailwind CDN) ; `blog/*.html` référence
  `assets/css/main.css` et `assets/images/logo-crusthylia.png` qui n'existent pas (déjà cassé
  avant la migration).
- Anti-spam : champ caché `website` (honeypot) → si rempli, `/api/send` répond 200 sans envoyer.
- Si les emails tombent en spam chez Gmail : ajouter l'expéditeur aux contacts / créer un filtre
  « Ne jamais envoyer dans le spam » pour `site@crusthylia.com`.
