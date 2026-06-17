# ENSPY IA PIZZA – Commande Vocale IA

Application web Flask permettant de passer des commandes de pizza en langage naturel (voix ou texte) grâce au NLP et à OpenAI Whisper.

**Projet – ENSPY | Intelligence Artificielle**

---

## Fonctionnalités

- **Commande vocale universelle** via MediaRecorder API (Chrome, Firefox, Safari, Edge)
- **Transcription Whisper** – audio envoyé au backend Flask, transcrit par OpenAI Whisper
- **Synthèse vocale** – l'IA vous répond oralement (Web Speech API)
- **Panier dynamique** – ajout, suppression, confirmation de commande
- **Menu interactif** – 6 pizzas, 4 tailles, 5 boissons

## Compatibilité Navigateurs

| Navigateur   | Reconnaissance vocale | Synthèse vocale |
| ------------ | --------------------- | --------------- |
| Chrome 47+   | OK                    | OK              |
| Firefox 25+  | OK                    | OK              |
| Safari 14.1+ | OK                    | OK              |
| Edge 79+     | OK                    | OK              |
| Opera        | OK                    | OK              |

> **Sans clé OpenAI** : l'application fonctionne en mode démo avec du texte simulé. Toutes les fonctionnalités NLP et panier restent pleinement opérationnelles.

##Installation locale

```bash
# 1. Cloner le dépôt
git clone https://github.com/GEAK-Dev23/enspd-ia-pizza.git
cd enspd-ia-pizza

# 2. Créer l'environnement virtuel
python -m venv venv
source venv/bin/activate   # Windows : venv\Scripts\activate

# 3. Installer les dépendances
pip install -r requirements.txt

# 4. Configurer la clé API (optionnel)
cp .env.example .env
# Éditez .env et ajoutez votre OPENAI_API_KEY

# 5. Lancer l'application
python app.py
```

Ouvrir dans n'importe quel navigateur : **http://localhost:5000**

## Configuration OpenAI Whisper

La transcription vocale utilise OpenAI Whisper via l'API. Sans clé :

- L'application fonctionne en **mode démo** (texte simulé)
- Toutes les autres fonctionnalités (NLP, panier) sont entièrement opérationnelles

Pour activer la vraie transcription :

1. Créez un compte sur [platform.openai.com](https://platform.openai.com)
2. Générez une clé API dans Settings > API Keys
3. Ajoutez-la dans votre fichier `.env` : `OPENAI_API_KEY=sk-...`

## Structure du projet

```
enspd-ia-pizza/
├── app.py                 # Flask + NLP + endpoint Whisper
├── requirements.txt       # Flask, Gunicorn, OpenAI
├── Procfile               # Déploiement Render/Heroku
├── .env.example           # Template de configuration
├── templates/
│   └── index.html         # Interface utilisateur
└── static/
    ├── css/style.css      # Styles
    └── js/app.js          # MediaRecorder + logique frontend
```

##Architecture Technique

**Flux de reconnaissance vocale (universel) :**

```
Navigateur → MediaRecorder → Blob audio → POST /api/transcription
→ Flask → OpenAI Whisper → texte → POST /api/nlp → NLP → réponse
```

##Déploiement Render

Sur [render.com](https://render.com) (gratuit) :

- Build Command : `pip install -r requirements.txt`
- Start Command : `gunicorn app:app`
- Variables d'environnement : `OPENAI_API_KEY` et `SECRET_KEY`

## Auteur

GOUFAN A ETONG ARMEL KEVIN
AIA-4
22P015  
Dataset : CODAIT Clothing Dataset
