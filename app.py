from flask import Flask, render_template, request, jsonify, session
import os
import re
import tempfile
from datetime import datetime
import uuid

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'enspd-ia-pizza-secret-2024')

# ─────────────────────────────────────────────
# DONNÉES DU MENU
# ─────────────────────────────────────────────
MENU = {
    "pizzas": {
        "margherita": {"nom": "Margherita", "prix": 5000, "description": "Tomate, mozzarella, basilic"},
        "pepperoni": {"nom": "Pepperoni", "prix": 6500, "description": "Tomate, mozzarella, pepperoni"},
        "4 fromages": {"nom": "4 Fromages", "prix": 7000, "description": "Mozzarella, cheddar, parmesan, gorgonzola"},
        "chicken bbq": {"nom": "Chicken BBQ", "prix": 7500, "description": "Poulet grillé, sauce BBQ, oignons"},
        "vegetarienne": {"nom": "Végétarienne", "prix": 6000, "description": "Légumes frais, tomate, mozzarella"},
        "africaine": {"nom": "Africaine", "prix": 7000, "description": "Poulet, plantain, épices locales"},
    },
    "tailles": {
        "petite": {"label": "Petite (22cm)", "multiplicateur": 0.8},
        "moyenne": {"label": "Moyenne (30cm)", "multiplicateur": 1.0},
        "grande": {"label": "Grande (40cm)", "multiplicateur": 1.3},
        "familiale": {"label": "Familiale (50cm)", "multiplicateur": 1.6},
    },
    "boissons": {
        "coca": {"nom": "Coca-Cola", "prix": 1000},
        "fanta": {"nom": "Fanta", "prix": 1000},
        "eau": {"nom": "Eau minérale", "prix": 500},
        "jus": {"nom": "Jus de fruits", "prix": 1200},
        "biere": {"nom": "Bière locale", "prix": 1500},
    }
}

# ─────────────────────────────────────────────
# MOTEUR NLP
# ─────────────────────────────────────────────

class PizzaNLP:
    def __init__(self):
        self.pizza_keywords = {
            "margherita": ["margherita", "margarita", "marguerite", "classique", "simple"],
            "pepperoni": ["pepperoni", "pepperoní", "salami", "charcuterie"],
            "4 fromages": ["quatre fromages", "4 fromages", "fromage", "fromagée", "cheesy"],
            "chicken bbq": ["chicken bbq", "poulet bbq", "barbecue", "bbq", "poulet grillé"],
            "vegetarienne": ["végétarienne", "vegetarienne", "veggie", "végétalienne", "sans viande", "légumes"],
            "africaine": ["africaine", "africa", "locale", "camerounaise", "plantain"],
        }
        self.taille_keywords = {
            "petite": ["petite", "petit", "small", "mini"],
            "moyenne": ["moyenne", "moyen", "medium", "normale", "standard"],
            "grande": ["grande", "grand", "large", "big"],
            "familiale": ["familiale", "famille", "family", "xxl", "géante", "géant"],
        }
        self.boisson_keywords = {
            "coca": ["coca", "coca-cola", "cola", "pepsi"],
            "fanta": ["fanta", "orange", "limonade"],
            "eau": ["eau", "water", "minérale"],
            "jus": ["jus", "juice", "fruits"],
            "biere": ["bière", "biere", "beer", "33", "castel"],
        }
        self.commande_intent = [
            "je veux", "je voudrais", "commander", "commande", "j'aimerais",
            "donnez moi", "donnez-moi", "prendre", "avoir", "acheter",
            "une pizza", "des pizzas", "i want", "order", "give me"
        ]
        self.quantite_map = {
            "une": 1, "un": 1, "1": 1,
            "deux": 2, "2": 2,
            "trois": 3, "3": 3,
            "quatre": 4, "4": 4,
            "cinq": 5, "5": 5,
        }

    def normaliser(self, texte):
        return texte.lower().strip()

    def extraire_quantite(self, texte):
        for mot, val in self.quantite_map.items():
            if re.search(r'\b' + mot + r'\b', texte):
                return val
        return 1

    def extraire_pizza(self, texte):
        texte = self.normaliser(texte)
        for pizza_key, keywords in self.pizza_keywords.items():
            for kw in keywords:
                if kw in texte:
                    return pizza_key
        return None

    def extraire_taille(self, texte):
        texte = self.normaliser(texte)
        for taille_key, keywords in self.taille_keywords.items():
            for kw in keywords:
                if re.search(r'\b' + kw + r'\b', texte):
                    return taille_key
        return "moyenne"

    def extraire_boisson(self, texte):
        texte = self.normaliser(texte)
        for boisson_key, keywords in self.boisson_keywords.items():
            for kw in keywords:
                if kw in texte:
                    return boisson_key
        return None

    def detecter_intention(self, texte):
        texte_norm = self.normaliser(texte)
        for intent in self.commande_intent:
            if intent in texte_norm:
                return "commande"
        if self.extraire_pizza(texte_norm):
            return "commande"
        if any(w in texte_norm for w in ["menu", "liste", "disponible", "quoi"]):
            return "menu"
        if any(w in texte_norm for w in ["prix", "combien", "coût", "tarif"]):
            return "prix"
        if any(w in texte_norm for w in ["bonjour", "salut", "hello", "bonsoir"]):
            return "salutation"
        return "inconnu"

    def analyser(self, texte):
        intention = self.detecter_intention(texte)
        pizza = self.extraire_pizza(texte)
        taille = self.extraire_taille(texte)
        boisson = self.extraire_boisson(texte)
        quantite = self.extraire_quantite(texte)
        return {
            "intention": intention,
            "pizza": pizza,
            "taille": taille,
            "boisson": boisson,
            "quantite": quantite,
            "texte_original": texte
        }


nlp = PizzaNLP()

# ─────────────────────────────────────────────
# GESTION DES COMMANDES
# ─────────────────────────────────────────────

def calculer_prix(pizza_key, taille_key, quantite):
    prix_base = MENU["pizzas"][pizza_key]["prix"]
    multiplicateur = MENU["tailles"][taille_key]["multiplicateur"]
    return int(prix_base * multiplicateur * quantite)

def generer_reponse(analyse, panier):
    intention = analyse["intention"]

    if intention == "salutation":
        return {
            "message": "Bonjour et bienvenue chez IA PIZZA ! Je suis votre assistant vocal IA. Comment puis-je vous aider ? Vous pouvez me dire ce que vous souhaitez commander !",
            "action": "salutation", "panier": panier
        }
    if intention == "menu":
        pizzas_liste = "\n".join([f"• {v['nom']} ({v['prix']:,} FCFA) – {v['description']}"
                                   for v in MENU["pizzas"].values()])
        return {
            "message": f"Voici notre menu 🍕 :\n\n{pizzas_liste}\n\nDisponible en taille petite, moyenne, grande ou familiale. Qu'est-ce qui vous fait envie ?",
            "action": "menu", "panier": panier
        }
    if intention == "prix":
        return {
            "message": "Nos prix vont de 4 000 à 11 200 FCFA selon la pizza et la taille choisie. Quelle pizza souhaitez-vous ?",
            "action": "prix", "panier": panier
        }
    if intention == "commande":
        pizza_key = analyse["pizza"]
        taille_key = analyse["taille"]
        quantite = analyse["quantite"]
        boisson_key = analyse["boisson"]

        if not pizza_key:
            return {
                "message": "Je n'ai pas bien compris quelle pizza vous souhaitez. Pouvez-vous préciser ? Par exemple : 'Je veux une Margherita grande' 🍕",
                "action": "clarification", "panier": panier
            }

        prix_pizza = calculer_prix(pizza_key, taille_key, quantite)
        item_pizza = {
            "id": str(uuid.uuid4())[:8],
            "type": "pizza",
            "nom": MENU["pizzas"][pizza_key]["nom"],
            "taille": MENU["tailles"][taille_key]["label"],
            "quantite": quantite,
            "prix": prix_pizza
        }
        panier.append(item_pizza)
        message = f"✅ Ajouté : {quantite}x {MENU['pizzas'][pizza_key]['nom']} {MENU['tailles'][taille_key]['label']} – {prix_pizza:,} FCFA"

        if boisson_key:
            prix_boisson = MENU["boissons"][boisson_key]["prix"]
            item_boisson = {
                "id": str(uuid.uuid4())[:8],
                "type": "boisson",
                "nom": MENU["boissons"][boisson_key]["nom"],
                "quantite": 1,
                "prix": prix_boisson
            }
            panier.append(item_boisson)
            message += f"\n✅ Ajouté : 1x {MENU['boissons'][boisson_key]['nom']} – {prix_boisson:,} FCFA"

        total = sum(item["prix"] for item in panier)
        message += f"\n\n🛒 Total provisoire : {total:,} FCFA\n\nVoulez-vous autre chose ou confirmer votre commande ?"
        return {"message": message, "action": "ajout_panier", "panier": panier}

    return {
        "message": "Désolé, je n'ai pas compris. Essayez : 'Je veux une pizza Margherita grande' ou dites 'Menu' pour voir nos pizzas 🍕",
        "action": "inconnu", "panier": panier
    }


# ─────────────────────────────────────────────
# ROUTES FLASK
# ─────────────────────────────────────────────

@app.route('/')
def index():
    session['panier'] = session.get('panier', [])
    session['commande_id'] = session.get('commande_id', str(uuid.uuid4())[:8].upper())
    return render_template('index.html', menu=MENU)

@app.route('/api/nlp', methods=['POST'])
def traiter_nlp():
    data = request.get_json()
    texte = data.get('texte', '').strip()
    if not texte:
        return jsonify({"erreur": "Texte vide"}), 400
    panier = session.get('panier', [])
    analyse = nlp.analyser(texte)
    reponse = generer_reponse(analyse, panier)
    session['panier'] = reponse['panier']
    session.modified = True
    return jsonify({
        "reponse": reponse["message"],
        "action": reponse["action"],
        "panier": reponse["panier"],
        "analyse": analyse
    })

@app.route('/api/transcription', methods=['POST'])
def transcription_vocale():
    """
    Reçoit un fichier audio (webm/ogg/wav) depuis n'importe quel navigateur,
    le transcrit avec OpenAI Whisper, et retourne le texte reconnu.
    Compatible : Chrome, Firefox, Safari, Edge.
    """
    if 'audio' not in request.files:
        return jsonify({"erreur": "Aucun fichier audio reçu"}), 400

    audio_file = request.files['audio']
    api_key = os.environ.get('OPENAI_API_KEY', '')

    # ── Mode DEMO (sans clé API) : retour d'un texte simulé ──────────────
    if not api_key:
        return jsonify({
            "texte": "Je veux une pizza Margherita grande",
            "mode": "demo",
            "message": "Mode démo – configurez OPENAI_API_KEY pour la vraie transcription"
        })

    # ── Mode PRODUCTION : transcription Whisper réelle ───────────────────
    try:
        from openai import OpenAI
        client = OpenAI(api_key=api_key)

        # Détecter le format audio envoyé par le navigateur
        content_type = audio_file.content_type or 'audio/webm'
        extension_map = {
            'audio/webm': '.webm',
            'audio/ogg': '.ogg',
            'audio/wav': '.wav',
            'audio/mp4': '.mp4',
            'audio/mpeg': '.mp3',
        }
        ext = extension_map.get(content_type, '.webm')

        # Sauvegarder temporairement et envoyer à Whisper
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            audio_file.save(tmp.name)
            tmp_path = tmp.name

        with open(tmp_path, 'rb') as f:
            transcription = client.audio.transcriptions.create(
                model="whisper-1",
                file=f,
                language="fr"
            )

        os.unlink(tmp_path)
        return jsonify({"texte": transcription.text, "mode": "whisper"})

    except Exception as e:
        return jsonify({"erreur": f"Erreur de transcription : {str(e)}"}), 500

@app.route('/api/confirmer', methods=['POST'])
def confirmer_commande():
    panier = session.get('panier', [])
    if not panier:
        return jsonify({"erreur": "Panier vide"}), 400
    total = sum(item["prix"] for item in panier)
    commande_id = session.get('commande_id', 'N/A')
    heure = datetime.now().strftime("%H:%M")
    commande = {
        "id": commande_id, "heure": heure,
        "items": panier, "total": total, "statut": "Confirmée ✅"
    }
    session['panier'] = []
    session['commande_id'] = str(uuid.uuid4())[:8].upper()
    session.modified = True
    return jsonify(commande)

@app.route('/api/panier', methods=['GET'])
def get_panier():
    panier = session.get('panier', [])
    total = sum(item["prix"] for item in panier)
    return jsonify({"panier": panier, "total": total})

@app.route('/api/panier/vider', methods=['POST'])
def vider_panier():
    session['panier'] = []
    session.modified = True
    return jsonify({"message": "Panier vidé"})

@app.route('/api/menu', methods=['GET'])
def get_menu():
    return jsonify(MENU)

@app.route('/api/panier/supprimer/<item_id>', methods=['DELETE'])
def supprimer_item(item_id):
    panier = session.get('panier', [])
    panier = [item for item in panier if item.get('id') != item_id]
    session['panier'] = panier
    session.modified = True
    total = sum(item["prix"] for item in panier)
    return jsonify({"panier": panier, "total": total})


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    debug = os.environ.get('FLASK_ENV', 'development') == 'development'
    app.run(host='0.0.0.0', port=port, debug=debug)