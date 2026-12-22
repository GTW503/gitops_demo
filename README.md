# Cas pratique GitOps — « Tontine Express »

Une mini application web (un seul fichier Node.js, aucune dépendance) déployée sur
Kubernetes **uniquement par Git**, grâce à **Argo CD**.
À la fin, vous montrez en direct à la classe que :

1. modifier un fichier dans GitHub change la production **sans aucune commande de déploiement** ;
2. une modification « à la main » dans le cluster est **annulée automatiquement** (self-heal) ;
3. un retour arrière (rollback) se fait avec un simple **`git revert`** ;
4. (bonus) un changement de **code** passe par la CI (GitHub Actions) qui construit l'image
   et met à jour Git, puis Argo CD déploie.

**Dépôt GitHub :** https://github.com/GTW503/gitops_demo
**Image :** `ghcr.io/gtw503/tontine-express` (publique)

---

## 0. Rôle de chaque dossier et de chaque fichier

```
gitops-demo/
├── app/                          ← LE CODE de l'application (ce que le développeur modifie)
│   ├── server.js
│   └── Dockerfile
├── k8s/                          ← L'ÉTAT DÉSIRÉ en production (ce qu'Argo CD surveille)
│   ├── deployment.yaml
│   └── service.yaml
├── argocd/
│   └── application.yaml          ← « Argo CD, surveille k8s/ dans ce dépôt »
├── .github/workflows/
│   └── ci.yml                    ← la CI : test, build, push de l'image, mise à jour du tag
├── variante-gitlab/
│   └── .gitlab-ci.yml            ← la même CI, version GitLab (optionnelle)
└── README.md                     ← ce guide
```

### `app/` — le code source

| Fichier | Rôle |
|---|---|
| `server.js` | **L'application elle-même.** Un petit serveur web Node.js (port 3000) qui affiche une page avec la **version**, un **message**, une **couleur de fond** et le **nom du Pod** qui répond. La page se rafraîchit toute seule toutes les 3 s. L'adresse `/health` répond `ok` : Kubernetes et la CI s'en servent pour vérifier que l'app est vivante. |
| `Dockerfile` | **La recette de l'image Docker** : part de `node:20-alpine`, copie `server.js`, grave la version (`APP_VERSION`, fournie par la CI) dans l'image, et lance `node server.js` avec un utilisateur non-root. |

### `k8s/` — l'état désiré (le cœur du GitOps)

| Fichier | Rôle |
|---|---|
| `deployment.yaml` | Décrit **comment faire tourner l'application** : quelle image (`image:`), combien de copies (`replicas:`), quelles variables d'environnement (`APP_COLOR`, `APP_MESSAGE`), le test de santé (`readinessProbe` sur `/health`) et les limites CPU/mémoire. **Modifier ce fichier dans Git = modifier la production.** |
| `service.yaml` | Donne **une adresse réseau stable** aux Pods (type `NodePort`, port `30080` → port `3000` des Pods) et répartit le trafic entre eux. |

### `argocd/` — le branchement Argo CD

| Fichier | Rôle |
|---|---|
| `application.yaml` | Dit à Argo CD : *« surveille le dossier `k8s/` de la branche `main` du dépôt `GTW503/gitops_demo`, déploie-le dans le namespace `tontine`, et garde le cluster **toujours** identique à Git »*. `prune: true` supprime ce qui a disparu de Git, `selfHeal: true` annule toute modification manuelle. C'est appliqué **une seule fois** (`kubectl apply`). |

### `.github/workflows/` — la CI (intégration continue)

| Fichier | Rôle |
|---|---|
| `ci.yml` | Pipeline GitHub Actions, lancé à chaque push qui touche `app/` (ou à la main via **Run workflow**). Étapes : ① calcule la version `vN` (N = numéro du run) ② **teste** que le serveur démarre et répond sur `/health` ③ se connecte à `ghcr.io` ④ **construit et pousse l'image** `ghcr.io/gtw503/tontine-express:vN` ⑤ **met à jour le tag** dans `k8s/deployment.yaml` et le **commite** dans Git (seulement si le tag a changé). **La CI ne touche jamais au cluster** : c'est Argo CD qui déploie. |

### `variante-gitlab/` — optionnel

| Fichier | Rôle |
|---|---|
| `.gitlab-ci.yml` | Même pipeline que `ci.yml`, mais pour **GitLab CI** (registre GitLab, token `CI_PUSH_TOKEN`). Non utilisé dans cette démo : sert à montrer que GitOps ne dépend pas de GitHub. |

---

## 0 bis. Où modifier quoi ?

| Je veux changer… | Fichier | Ligne | Ce qui se passe ensuite |
|---|---|---|---|
| Le **nombre de Pods** | `k8s/deployment.yaml` | `replicas: 2` (l. 10) | Argo CD ajuste le nombre de Pods. Pas de CI. |
| La **couleur de fond** | `k8s/deployment.yaml` | `APP_COLOR` (l. 28) | Argo CD redémarre les Pods avec la nouvelle couleur. Pas de CI. |
| Le **message affiché** (sans CI) | `k8s/deployment.yaml` | `APP_MESSAGE` (l. 30) | Idem : changement de config, pas de nouvelle image. |
| Le **code** de l'app (HTML, style, logique) | `app/server.js` | `page()` l. 12-26, valeurs par défaut l. 7-10 | La CI teste, construit `vN+1`, met à jour `image:` ; puis Argo CD déploie. |
| La **version de Node** / la construction de l'image | `app/Dockerfile` | `FROM` l. 2 | Idem : passe par la CI. |
| Le **port d'accès** | `k8s/service.yaml` | `nodePort: 30080` (l. 13) | Argo CD met à jour le Service. |
| Le **dépôt surveillé** par Argo CD | `argocd/application.yaml` | `repoURL:` (l. 12) | Refaire `kubectl apply -f argocd/application.yaml`. |

> ⚠️ Ne modifiez **pas** la ligne `image:` de `deployment.yaml` à la main : c'est la CI qui la tient à jour.
> Pour changer de version, modifiez `app/` et poussez.
>
> Règle simple : **`k8s/` = configuration (Argo CD seul)** ; **`app/` = code (CI puis Argo CD)**.

---

## 1. Prérequis sur le PC

| Outil | Rôle dans la démo |
|---|---|
| **Docker Desktop** (lancé) | fait tourner les conteneurs **et** le cluster Kubernetes |
| **Kubernetes activé** | Docker Desktop → *Settings* → *Kubernetes* → **Enable Kubernetes** → *Apply & restart*. Doit afficher `docker-desktop` **Running** (ici : *kind, 1 node*). |
| **kubectl** | fourni par Docker Desktop |
| **Git** | versionner, pousser vers GitHub |
| **Node.js** | (facultatif) tester l'app en local : `node app/server.js` puis http://localhost:3000 |

> **Docker Desktop doit être lancé** avant chaque séance (sinon `kubectl` ne répond pas).

---

## 2. Dépôt GitHub et CI (déjà fait ✅)

1. Dépôt créé : `GTW503/gitops_demo` (public).
2. `k8s/deployment.yaml` pointe vers `ghcr.io/gtw503/tontine-express` (identifiant **en minuscules**)
   et `argocd/application.yaml` vers `https://github.com/GTW503/gitops_demo.git`.
3. Le projet a été poussé :

```powershell
cd C:\Users\User\Desktop\GitOps-Expose\gitops-demo
git init
git add .
git commit -m "mon premier commit"
git branch -M main
git remote add origin https://github.com/GTW503/gitops_demo.git
git push -u origin main
```

4. CI lancée (onglet **Actions** → *CI - build & mise à jour du manifeste* → **Run workflow**) :
   elle a construit l'image et commité le tag `v3` dans `k8s/deployment.yaml`.
5. Image rendue publique : https://github.com/users/GTW503/packages/container/tontine-express/settings
   → *Danger Zone* → **Change visibility → Public**.
6. Après chaque run de la CI : **`git pull`** en local (le bot a fait un commit).

---

## 3. Démarrer Argo CD (à chaque séance)

Argo CD est déjà installé dans le cluster (namespace `argocd`). Pour une nouvelle installation :

```powershell
kubectl config use-context docker-desktop
kubectl create namespace argocd
kubectl apply -n argocd --server-side -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl get pods -n argocd -w        # attendre que tout soit Running, puis Ctrl+C
```

**Terminal 1 — interface Argo CD** (laisser ouvert) :

```powershell
kubectl port-forward svc/argocd-server -n argocd 8443:443
```

→ **https://localhost:8443** (avertissement de certificat : *Avancé* → *Continuer*).
Le port 8080 est déjà pris sur ce PC, d'où 8443.
Utilisateur : `admin` — mot de passe :

```powershell
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | %{ [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($_)) }
```

## 4. Brancher Argo CD sur le dépôt (déjà fait ✅)

```powershell
kubectl apply -f argocd/application.yaml
```

C'est la **dernière commande de déploiement** de toute la démo. Dans Argo CD,
`tontine-express` est **Synced / Healthy**, avec 2 Pods dans le namespace `tontine`.

**Terminal 2 — accès à l'application** (laisser ouvert) :

```powershell
kubectl port-forward svc/tontine-express -n tontine 30080:80
```

→ **http://localhost:30080**

> Pourquoi un port-forward ? Le Kubernetes de Docker Desktop tourne ici en mode **kind**
> (dans un conteneur) : le `NodePort` 30080 n'est pas ouvert directement sur `localhost`.
> Conséquence : quand les Pods sont remplacés (nouvelle couleur, nouvelle version, rollback),
> le port-forward se coupe → **relancer la commande du terminal 2**. La page affiche aussi
> toujours le même nom de Pod (le port-forward vise un seul Pod) : c'est normal.

> Argo CD vérifie Git toutes les ~3 minutes. Pendant la démo, cliquez sur **REFRESH**
> pour ne pas attendre (ou réglez `timeout.reconciliation` à `30s`, voir §7).

---

## 5. Le scénario de démo en direct (≈ 8 minutes)

Disposition conseillée : **GitHub** (gauche), **Argo CD** (droite), **l'application** `localhost:30080`
(en bas / autre écran), et un **terminal 3** libre pour les commandes.

### Démo 1 — « Git pilote la prod » (2 min)
1. Sur GitHub, ouvrir `k8s/deployment.yaml` → crayon ✏️.
2. Changer `APP_COLOR` : `"#1FC8A9"` → `"#EF7B4D"` et `replicas: 2` → `replicas: 4`.
3. **Commit changes** avec le message « Passage à 4 replicas, nouvelle couleur ».
4. Argo CD → **REFRESH** : **OutOfSync** → synchronisation automatique → 4 Pods.
5. Relancer le port-forward du terminal 2, actualiser : la page devient orange.
   **Personne n'a tapé `kubectl apply`.**

> Phrase clé : *« Je n'ai pas touché au serveur. J'ai seulement modifié un fichier texte dans Git. »*

### Démo 2 — « Le cluster se répare tout seul » (2 min)
Jouer le « collègue pressé » qui modifie la prod à la main à 3 h du matin :

```powershell
kubectl scale deployment tontine-express -n tontine --replicas=1
kubectl get pods -n tontine -w
```

Quelques secondes plus tard, Argo CD remet **4** Pods : c'est le **self-heal**.
On peut aussi supprimer un Pod : `kubectl delete pod -n tontine <nom>` → recréé.

> Phrase clé : *« La vérité est dans Git, pas dans la tête de l'admin. »*

### Démo 3 — « Rollback en une commande » (2 min)
Supposons que la couleur orange soit un « bug » :

```powershell
git pull
git revert HEAD --no-edit
git push
```

Argo CD → **REFRESH** : retour à l'état précédent (vert, 2 replicas). Relancer le port-forward.
L'historique Git montre **qui** a changé **quoi**, **quand** et **pourquoi** : c'est l'audit gratuit.

### Démo 4 (bonus) — « CI + GitOps » (2 min, pipeline ≈ 40 s)
1. Modifier `APP_MESSAGE` par défaut dans `app/server.js` (l. 9), puis :
   ```powershell
   git add app/server.js
   git commit -m "Nouveau message"
   git push
   ```
2. Onglet **Actions** : test → build → push de l'image → **commit automatique** du nouveau tag.
3. `git pull` en local, Argo CD → **REFRESH** → **rolling update** ; relancer le port-forward :
   la version (`v4`, `v5`…) change sur la page.

> Remarque : dans `deployment.yaml`, `APP_MESSAGE` est aussi défini (l. 30) et **prend le dessus**
> sur la valeur par défaut de `server.js`. Pour voir le nouveau texte, modifiez plutôt le HTML de
> `page()` dans `server.js`, ou retirez `APP_MESSAGE` du `deployment.yaml`. Le numéro de version,
> lui, change dans tous les cas.

> Phrase clé : *« La CI fabrique et range le colis ; Argo CD le livre. La CI n'a aucune clé du cluster. »*

---

## 6. Plan B (si Internet ou le PC lâche pendant l'exposé)
- Faire la démo **la veille** et l'enregistrer (Xbox Game Bar : `Win + Alt + R`).
- Faire des captures d'écran de chaque étape et les ajouter à la fin du PowerPoint.

## 7. Dépannage rapide

| Symptôme | Solution |
|---|---|
| `kubectl` ne répond pas | lancer **Docker Desktop** et attendre *Kubernetes Running* |
| `Unable to listen on port 8080` | port déjà pris : utiliser `8443:443` (voir §3) |
| `localhost:30080` refuse la connexion | lancer / relancer le port-forward du terminal 2 (§4) ; vérifier `kubectl get svc,pods -n tontine` |
| `ImagePullBackOff` | l'image GHCR n'est pas publique, ou le nom dans `image:` n'est pas en minuscules |
| Argo CD reste `OutOfSync` longtemps | cliquer **REFRESH** ; vérifier `repoURL` (`gitops_demo`, avec tiret bas) et `path: k8s` |
| La CI échoue au `git push` (403) | GitHub → *Settings* → *Actions* → *General* → **Read and write permissions** |
| `git push` refusé en local (*rejected / fetch first*) | le bot de la CI a commité : faire `git pull` puis `git push` |
| `kubectl apply -f` → *flag needs an argument* | la commande a été coupée au collage : recoller la ligne entière |
| Accélérer la détection Git (30 s) | `kubectl -n argocd patch cm argocd-cm --type merge -p '{"data":{"timeout.reconciliation":"30s"}}'` puis `kubectl -n argocd rollout restart statefulset argocd-application-controller` |
| Tout nettoyer après l'exposé | `kubectl delete -f argocd/application.yaml` puis `kubectl delete ns argocd tontine` |

## 8. Variante GitLab
Le fichier `variante-gitlab/.gitlab-ci.yml` fait la même chose que le workflow GitHub
(test → build → push vers le registre GitLab → mise à jour du manifeste).
Argo CD fonctionne à l'identique : il suffit de mettre l'URL GitLab dans `repoURL`.
GitLab propose aussi son propre agent GitOps (basé sur **Flux CD**).
