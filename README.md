# Cas pratique GitOps — « Tontine Express »

Une mini application web (un seul fichier Node.js, aucune dépendance) déployée sur
Kubernetes **uniquement par Git**, grâce à **Argo CD**.
À la fin, vous montrez en direct à la classe que :

1. modifier un fichier dans GitHub change la production **sans aucune commande de déploiement** ;
2. une modification « à la main » dans le cluster est **annulée automatiquement** (self-heal) ;
3. un retour arrière (rollback) se fait avec un simple **`git revert`** ;
4. (bonus) un changement de **code** passe par la CI (GitHub Actions) qui construit l'image
   et met à jour Git, puis Argo CD déploie.

---

## 0. Ce que vous avez déjà sur ce PC (vérifié)

| Outil | État sur votre machine | Rôle dans la démo |
|---|---|---|
| **Docker Desktop** | installé (actuellement arrêté) | fait tourner les conteneurs **et** le cluster Kubernetes |
| **kubectl** | installé (fourni par Docker Desktop) | parler au cluster |
| **Git** | installé | versionner, pousser vers GitHub |
| **Node.js 22** | installé | (facultatif) tester l'app en local |

**Ce qui manque** (rien à télécharger à part ça) :

| À faire | Comment |
|---|---|
| Activer Kubernetes | Docker Desktop → *Settings* → *Kubernetes* → cocher **Enable Kubernetes** → *Apply & restart* (≈ 3-5 min, une seule fois). Choisir **kubeadm** (1 nœud) si on vous propose le choix. |
| Compte GitHub | https://github.com (gratuit) |
| Argo CD | s'installe **dans** le cluster avec une commande `kubectl` (étape 3) |

> Pas besoin de minikube, kind ni Helm : Docker Desktop suffit.
> Prévoir une **connexion Internet** pendant la préparation (téléchargement des images).

---

## 1. Créer le dépôt GitHub

1. Sur GitHub : **New repository** → nom : `gitops-demo` → **Public** → *Create*.
2. Dans les fichiers de ce dossier, remplacez `VOTRE_COMPTE` par votre identifiant GitHub
   **en minuscules** dans :
   - `k8s/deployment.yaml` (ligne `image:`)
   - `argocd/application.yaml` (ligne `repoURL:`)
3. Poussez le dossier :

```bash
cd Desktop/GitOps-Expose/gitops-demo
git init -b main
git add .
git commit -m "Initialisation du projet GitOps"
git remote add origin https://github.com/GTW503/gitops_demo.git
git push -u origin main
```

4. Sur GitHub : *Settings* → *Actions* → *General* → **Workflow permissions** →
   cocher **Read and write permissions** → *Save*.

## 2. Construire la première image (v1)

Le premier push déclenche normalement la CI. Si rien ne démarre : onglet **Actions** →
*CI - build & mise à jour du manifeste* → **Run workflow**.

Onglet **Actions** de GitHub : le pipeline construit `ghcr.io/VOTRE_COMPTE/tontine-express:vN`
et **commite lui-même** le nouveau tag dans `k8s/deployment.yaml`.

Ensuite, rendez l'image publique (sinon le cluster ne pourra pas la télécharger) :
GitHub → votre profil → **Packages** → `tontine-express` → *Package settings* →
**Change visibility → Public**.

Récupérez le commit du bot en local : `git pull`.

## 3. Installer Argo CD dans le cluster

```bash
kubectl config use-context docker-desktop
kubectl create namespace argocd
kubectl apply -n argocd --server-side -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl get pods -n argocd -w        # attendre que tout soit Running (2-4 min), puis Ctrl+C
```

Ouvrir l'interface web d'Argo CD (laisser ce terminal ouvert) :

```bash
kubectl port-forward svc/argocd-server -n argocd 8080:443
```

→ https://localhost:8080 (accepter l'avertissement de certificat)
Utilisateur : `admin` — Mot de passe :

```powershell
# PowerShell
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | %{ [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($_)) }
```
```bash
# Git Bash
kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath="{.data.password}" | base64 -d
```

## 4. Brancher Argo CD sur le dépôt (LE moment GitOps)

```bash
kubectl apply -f argocd/application.yaml
```

C'est la **dernière commande de déploiement** de toute la démo. Dans l'interface Argo CD,
l'application `tontine-express` apparaît, passe à **Synced / Healthy**, avec 2 Pods.

Ouvrir l'application : **http://localhost:30080** (la page se rafraîchit toute seule toutes
les 3 s : on voit la version, la couleur et le nom du Pod).

> Argo CD vérifie Git toutes les ~3 minutes. Pendant la démo, cliquez sur **REFRESH**
> dans l'interface pour ne pas attendre (ou réglez `timeout.reconciliation` à `30s`, voir §7).

---

## 5. Le scénario de démo en direct (≈ 8 minutes)

Disposition conseillée à l'écran : **3 fenêtres** — GitHub (gauche), Argo CD (droite),
l'application `localhost:30080` (en bas / autre écran).

### Démo 1 — « Git pilote la prod » (2 min)
1. Sur GitHub, ouvrir `k8s/deployment.yaml` → crayon ✏️ (éditer dans le navigateur).
2. Changer `APP_COLOR` : `"#1FC8A9"` → `"#EF7B4D"` et `replicas: 2` → `replicas: 4`.
3. **Commit changes** avec le message « Passage à 4 replicas, nouvelle couleur ».
4. Argo CD → **REFRESH** : statut **OutOfSync** → synchronisation automatique → 4 Pods.
5. La page `localhost:30080` devient orange. **Personne n'a tapé `kubectl`.**

> Phrase clé : *« Je n'ai pas touché au serveur. J'ai seulement modifié un fichier texte dans Git. »*

### Démo 2 — « Le cluster se répare tout seul » (2 min)
Jouer le « collègue pressé » qui modifie la prod à la main à 3 h du matin :

```bash
kubectl scale deployment tontine-express -n tontine --replicas=1
kubectl get pods -n tontine -w
```

Quelques secondes plus tard, Argo CD remet **4** Pods : c'est le **self-heal**.
On peut aussi supprimer un Pod : `kubectl delete pod -n tontine <nom>` → recréé.

> Phrase clé : *« La vérité est dans Git, pas dans la tête de l'admin. »*

### Démo 3 — « Rollback en une commande » (2 min)
Supposons que la couleur orange soit un « bug » :

```bash
git pull
git revert HEAD --no-edit
git push
```

Argo CD revient à l'état précédent (vert, 2 replicas). L'historique Git montre
**qui** a changé **quoi**, **quand** et **pourquoi** : c'est l'audit gratuit.

### Démo 4 (bonus) — « CI + GitOps » (2 min, pipeline ≈ 1 min)
1. Modifier `APP_MESSAGE` par défaut dans `app/server.js` (ou n'importe quel code) → commit → push.
2. Onglet **Actions** : test → build → push de l'image → **commit automatique** du nouveau tag.
3. Argo CD voit le nouveau commit et fait un **rolling update** : la version (`v2`, `v3`…)
   change sur la page **sans coupure**.

> Phrase clé : *« La CI fabrique et range le colis ; Argo CD le livre. La CI n'a aucune clé du cluster. »*

---

## 6. Plan B (si Internet ou le PC lâche pendant l'exposé)
- Faire la démo **la veille** et l'enregistrer (Xbox Game Bar : `Win + Alt + R`).
- Faire des captures d'écran de chaque étape et les ajouter à la fin du PowerPoint.

## 7. Dépannage rapide

| Symptôme | Solution |
|---|---|
| `ImagePullBackOff` | l'image GHCR n'est pas publique, ou `VOTRE_COMPTE` n'est pas en minuscules |
| Argo CD reste `OutOfSync` longtemps | cliquer **REFRESH** ; vérifier `repoURL` et `path: k8s` |
| La CI échoue au `git push` | activer **Read and write permissions** (étape 1.4) |
| `localhost:30080` ne répond pas | `kubectl get svc,pods -n tontine` ; attendre que les Pods soient `Running` |
| Accélérer la détection Git (30 s) | `kubectl -n argocd patch cm argocd-cm --type merge -p '{"data":{"timeout.reconciliation":"30s"}}'` puis `kubectl -n argocd rollout restart statefulset argocd-application-controller` |
| Tout nettoyer après l'exposé | `kubectl delete -f argocd/application.yaml` puis `kubectl delete ns argocd tontine` |

## 8. Variante GitLab
Le fichier `variante-gitlab/.gitlab-ci.yml` fait la même chose que le workflow GitHub
(test → build → push vers le registre GitLab → mise à jour du manifeste).
Argo CD fonctionne à l'identique : il suffit de mettre l'URL GitLab dans `repoURL`.
GitLab propose aussi son propre agent GitOps (basé sur **Flux CD**).

## Arborescence

```
gitops-demo/
├── app/                      ← code source (ce que le développeur modifie)
│   ├── server.js
│   └── Dockerfile
├── k8s/                      ← ÉTAT DÉSIRÉ (ce que Argo CD surveille)
│   ├── deployment.yaml
│   └── service.yaml
├── argocd/
│   └── application.yaml      ← « Argo, surveille k8s/ dans ce dépôt »
├── .github/workflows/ci.yml  ← CI : test, build, push image, mise à jour du tag
└── variante-gitlab/.gitlab-ci.yml
```
