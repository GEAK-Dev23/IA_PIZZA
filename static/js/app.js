// ─── ÉTAT GLOBAL ────────────────────────────────────────────────────
let panier = [];
let enEcoute = false;
let mediaRecorder = null;
let audioChunks = [];
let streamMicro = null;
let recognition = null; // Web Speech API si dispo
let modeVocal = "aucun"; // 'webspeech' | 'mediarecorder' | 'aucun'

// ─── INITIALISATION ──────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  chargerPanier();
  detecterModeVocal();
});

// ─── DÉTECTION AUTOMATIQUE DU MEILLEUR MODE VOCAL ────────────────────
function detecterModeVocal() {
  const btnMic = document.getElementById("btn-mic");

  const banner = document.getElementById("compat-text");
  const setBanner = (msg, color) => {
    if (banner) {
      banner.textContent = msg;
      banner.style.color = color || "";
    }
  };

  // PRIORITÉ 1 : Web Speech API (Chrome, Edge) – le plus simple et fiable
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    modeVocal = "webspeech";
    initWebSpeech(SpeechRecognition);
    btnMic.title = "Cliquez pour parler";
    btnMic.disabled = false;
    setBanner(
      "✅ Micro prêt – Mode Web Speech API (Chrome/Edge). Cliquez sur 🎤 pour parler.",
      "#4ade80",
    );
    logDiag("Mode vocal : Web Speech API ✅");
    return;
  }

  // PRIORITÉ 2 : MediaRecorder (Firefox, Safari, autres)
  const hasGetUserMedia = !!(
    navigator.mediaDevices && navigator.mediaDevices.getUserMedia
  );
  const hasMediaRecorder = typeof MediaRecorder !== "undefined";

  if (hasGetUserMedia && hasMediaRecorder) {
    modeVocal = "mediarecorder";
    btnMic.title = "Cliquez pour parler";
    btnMic.disabled = false;
    setBanner(
      "✅ Micro prêt – Mode MediaRecorder (Firefox/Safari). Cliquez 🎤, parlez, recliquez pour terminer.",
      "#4ade80",
    );
    logDiag("Mode vocal : MediaRecorder ✅");
    return;
  }

  // AUCUN MODE DISPONIBLE
  modeVocal = "aucun";
  btnMic.disabled = true;
  btnMic.style.opacity = "0.35";
  setBanner(
    "⚠️ Micro non disponible dans ce navigateur. Utilisez la saisie texte ci-dessous.",
    "#f97316",
  );
  logDiag(
    "Mode vocal : aucun ❌ – getUserMedia=" +
      hasGetUserMedia +
      " MediaRecorder=" +
      hasMediaRecorder,
  );
  afficherMessageBot(
    "ℹ️ La reconnaissance vocale n'est pas disponible dans ce navigateur. Utilisez la saisie texte ci-dessous.",
  );
}

function logDiag(msg) {
  console.log("[ENSPD IA PIZZA] " + msg);
}

// ══════════════════════════════════════════════════════════════════════
// MODE 1 : WEB SPEECH API (Chrome / Edge)
// ══════════════════════════════════════════════════════════════════════
function initWebSpeech(SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "fr-FR";
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    logDiag("WebSpeech : écoute démarrée");
  };

  recognition.onresult = (event) => {
    const texte = event.results[0][0].transcript;
    const confiance = Math.round(event.results[0][0].confidence * 100);
    logDiag(`WebSpeech : "${texte}" (confiance ${confiance}%)`);
    document.getElementById("user-input").value = texte;
    arreterEcoute();
    envoyerMessage();
  };

  recognition.onerror = (event) => {
    logDiag("WebSpeech erreur : " + event.error);
    arreterEcoute();
    const messages = {
      "not-allowed":
        "❌ Accès au micro refusé.\n\nPour autoriser :\n1. Cliquez sur l'icône 🔒 dans la barre d'adresse\n2. Cherchez « Microphone »\n3. Sélectionnez « Autoriser »\n4. Rechargez la page",
      "no-speech":
        "🎤 Aucune parole détectée. Parlez plus fort ou rapprochez-vous du micro.",
      "audio-capture":
        "❌ Aucun microphone trouvé. Vérifiez que votre micro est branché.",
      network: "❌ Erreur réseau. Vérifiez votre connexion Internet.",
      aborted: null, // utilisateur a annulé, pas de message
    };
    const msg = messages[event.error];
    if (msg) afficherMessageBot(msg);
  };

  recognition.onend = () => {
    logDiag("WebSpeech : terminé");
    arreterEcoute();
  };
}

// ══════════════════════════════════════════════════════════════════════
// MODE 2 : MEDIARECORDER (Firefox / Safari)
// ══════════════════════════════════════════════════════════════════════
function getFormatAudio() {
  const formats = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/ogg",
    "audio/mp4",
  ];
  for (const fmt of formats) {
    if (MediaRecorder.isTypeSupported(fmt)) {
      logDiag("Format audio : " + fmt);
      return fmt;
    }
  }
  logDiag("Format audio : auto (aucun format prioritaire supporté)");
  return "";
}

async function demarrerMediaRecorder() {
  // Vérifier que getUserMedia est accessible
  // (sur HTTP non-localhost, certains navigateurs le bloquent)
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    afficherMessageBot(
      "❌ Accès au microphone impossible.\n\n" +
        "Cause probable : votre navigateur bloque le micro sur HTTP.\n\n" +
        "Solutions :\n" +
        "• Utilisez Chrome ou Edge (ils supportent le micro sur localhost)\n" +
        "• Ou utilisez la saisie texte ci-dessous",
    );
    arreterEcoute();
    return;
  }

  try {
    streamMicro = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    logDiag("MediaRecorder : accès micro obtenu");
  } catch (err) {
    logDiag(
      "MediaRecorder getUserMedia erreur : " + err.name + " – " + err.message,
    );
    arreterEcoute();

    const messages = {
      NotAllowedError:
        "❌ Accès au micro refusé.\n\n" +
        "Pour autoriser dans Firefox :\n" +
        "1. Cliquez sur l'icône 🔒 ou 🎤 dans la barre d'adresse\n" +
        "2. Autorisez le microphone pour ce site\n" +
        "3. Rechargez la page et réessayez",
      NotFoundError: "❌ Aucun microphone détecté sur cet appareil.",
      NotReadableError:
        "❌ Le micro est utilisé par une autre application. Fermez-la et réessayez.",
      SecurityError:
        "❌ Accès bloqué pour des raisons de sécurité (HTTP non autorisé).\nUtilisez Chrome/Edge ou la saisie texte.",
    };
    afficherMessageBot(
      messages[err.name] || "❌ Erreur micro : " + err.message,
    );
    return;
  }

  audioChunks = [];
  const format = getFormatAudio();
  const options = format ? { mimeType: format } : {};

  try {
    mediaRecorder = new MediaRecorder(streamMicro, options);
  } catch (e) {
    logDiag("MediaRecorder constructor fallback : " + e.message);
    mediaRecorder = new MediaRecorder(streamMicro);
  }

  mediaRecorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      audioChunks.push(event.data);
      logDiag("Chunk audio reçu : " + event.data.size + " octets");
    }
  };

  mediaRecorder.onstop = async () => {
    if (streamMicro) {
      streamMicro.getTracks().forEach((t) => t.stop());
      streamMicro = null;
    }
    const mimeType = mediaRecorder.mimeType || "audio/webm";
    logDiag(
      "MediaRecorder arrêté – mimeType=" +
        mimeType +
        " chunks=" +
        audioChunks.length,
    );

    if (audioChunks.length === 0) {
      afficherMessageBot(
        "🎤 Aucun son capturé. Vérifiez que votre micro fonctionne.",
      );
      return;
    }
    const audioBlob = new Blob(audioChunks, { type: mimeType });
    logDiag("Blob audio : " + audioBlob.size + " octets");
    await transcrireAudio(audioBlob, mimeType);
  };

  mediaRecorder.onerror = (event) => {
    logDiag("MediaRecorder erreur : " + event.error);
    arreterEcoute();
    afficherMessageBot("❌ Erreur d'enregistrement : " + event.error);
  };

  mediaRecorder.start(250); // chunk toutes les 250ms
  logDiag("MediaRecorder démarré");
}

async function transcrireAudio(audioBlob, mimeType) {
  const typingId = afficherTyping();
  mettreAJourIndicateur("⏳ Analyse en cours…");

  try {
    const extMap = {
      "audio/webm": "webm",
      "audio/ogg": "ogg",
      "audio/mp4": "mp4",
      "audio/mpeg": "mp3",
      "audio/wav": "wav",
    };
    const ext = extMap[mimeType.split(";")[0]] || "webm";

    const formData = new FormData();
    formData.append("audio", audioBlob, `commande.${ext}`);

    const response = await fetch("/api/transcription", {
      method: "POST",
      body: formData,
    });
    const data = await response.json();
    supprimerTyping(typingId);

    if (data.erreur) {
      afficherMessageBot("❌ Erreur de transcription : " + data.erreur);
      return;
    }

    const texte = data.texte ? data.texte.trim() : "";
    if (!texte) {
      afficherMessageBot(
        "🎤 Aucune parole détectée. Parlez plus fort et réessayez.",
      );
      return;
    }

    logDiag('Transcription : "' + texte + '" (mode=' + data.mode + ")");

    if (data.mode === "demo") {
      // Mode démo : montrer clairement le texte simulé et le traiter quand même
      afficherMessageBot(
        '💡 Mode démo actif (pas de clé OpenAI configurée).\nTexte simulé utilisé : "' +
          texte +
          '"',
      );
    }

    document.getElementById("user-input").value = texte;
    envoyerMessage();
  } catch (error) {
    supprimerTyping(typingId);
    logDiag("Erreur fetch transcription : " + error.message);
    afficherMessageBot(
      "❌ Impossible de joindre le serveur. Vérifiez que Flask tourne et rechargez la page.",
    );
  }
}

// ══════════════════════════════════════════════════════════════════════
// CONTRÔLE UNIFIÉ DU BOUTON MICRO
// ══════════════════════════════════════════════════════════════════════
function toggleVoice() {
  if (enEcoute) {
    arreterEcoute();
  } else {
    demarrerEcoute();
  }
}

function demarrerEcoute() {
  enEcoute = true;
  document.getElementById("btn-mic").classList.add("active");
  document.getElementById("voice-indicator").style.display = "flex";
  mettreAJourIndicateur("🎤 Je vous écoute… cliquez à nouveau pour terminer");

  if (modeVocal === "webspeech") {
    try {
      recognition.start();
    } catch (e) {
      // Si déjà démarré, arrêter puis redémarrer
      logDiag("WebSpeech start erreur (re-start) : " + e.message);
      try {
        recognition.stop();
      } catch (_) {}
      setTimeout(() => {
        try {
          recognition.start();
        } catch (_) {}
      }, 300);
    }
  } else if (modeVocal === "mediarecorder") {
    demarrerMediaRecorder();
  }
}

function arreterEcoute() {
  enEcoute = false;
  document.getElementById("btn-mic").classList.remove("active");
  document.getElementById("voice-indicator").style.display = "none";

  if (modeVocal === "webspeech" && recognition) {
    try {
      recognition.stop();
    } catch (e) {}
  } else if (
    modeVocal === "mediarecorder" &&
    mediaRecorder &&
    mediaRecorder.state !== "inactive"
  ) {
    mediaRecorder.stop();
  }
}

function mettreAJourIndicateur(texte) {
  const span = document.querySelector("#voice-indicator span");
  if (span) span.textContent = texte;
}

// ─── SYNTHÈSE VOCALE ─────────────────────────────────────────────────
function parler(texte) {
  if (!window.speechSynthesis) return;
  const net = texte
    .replace(/[\u{1F300}-\u{1FFFF}]/gu, "")
    .replace(/[✅❌🛒🎤⏳💡ℹ️]/g, "")
    .trim();
  if (!net) return;
  window.speechSynthesis.cancel();
  setTimeout(() => {
    const u = new SpeechSynthesisUtterance(net);
    u.lang = "fr-FR";
    u.rate = 1.0;
    u.pitch = 1.0;
    const voix = window.speechSynthesis.getVoices();
    const fr = voix.find((v) => v.lang.startsWith("fr"));
    if (fr) u.voice = fr;
    window.speechSynthesis.speak(u);
  }, 150);
}

// ─── CHAT ────────────────────────────────────────────────────────────
function handleKeyPress(e) {
  if (e.key === "Enter") envoyerMessage();
}

function suggerer(texte) {
  document.getElementById("user-input").value = texte;
  envoyerMessage();
}

async function envoyerMessage() {
  const input = document.getElementById("user-input");
  const texte = input.value.trim();
  if (!texte) return;
  afficherMessageUtilisateur(texte);
  input.value = "";
  const tid = afficherTyping();
  try {
    const r = await fetch("/api/nlp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texte }),
    });
    const data = await r.json();
    supprimerTyping(tid);
    if (data.erreur) {
      afficherMessageBot("❌ Erreur serveur. Réessayez.");
      return;
    }
    afficherMessageBot(data.reponse);
    parler(data.reponse);
    if (data.panier) {
      panier = data.panier;
      afficherPanier();
    }
  } catch (e) {
    supprimerTyping(tid);
    afficherMessageBot(
      "❌ Impossible de joindre le serveur Flask. Vérifiez qu'il tourne.",
    );
  }
}

function afficherMessageUtilisateur(texte) {
  const cw = document.getElementById("chat-window");
  const m = document.createElement("div");
  m.className = "msg msg-user";
  m.innerHTML = `<div class="msg-avatar">👤</div><div class="msg-bubble">${escapeHtml(texte)}</div>`;
  cw.appendChild(m);
  scrollChat();
}

function afficherMessageBot(texte) {
  const cw = document.getElementById("chat-window");
  const m = document.createElement("div");
  m.className = "msg msg-bot";
  m.innerHTML = `<div class="msg-avatar">🤖</div><div class="msg-bubble">${escapeHtml(texte)}</div>`;
  cw.appendChild(m);
  scrollChat();
}

function afficherTyping() {
  const cw = document.getElementById("chat-window");
  const id = "typing-" + Date.now();
  const m = document.createElement("div");
  m.className = "msg msg-bot";
  m.id = id;
  m.innerHTML = `<div class="msg-avatar">🤖</div><div class="msg-bubble"><div class="typing-dots"><span></span><span></span><span></span></div></div>`;
  cw.appendChild(m);
  scrollChat();
  return id;
}

function supprimerTyping(id) {
  const e = document.getElementById(id);
  if (e) e.remove();
}
function scrollChat() {
  const cw = document.getElementById("chat-window");
  cw.scrollTop = cw.scrollHeight;
}

// ─── PANIER ──────────────────────────────────────────────────────────
async function chargerPanier() {
  try {
    const r = await fetch("/api/panier");
    const d = await r.json();
    panier = d.panier || [];
    afficherPanier();
  } catch (e) {}
}

function afficherPanier() {
  const content = document.getElementById("panier-content");
  const totalDiv = document.getElementById("panier-total");
  const badge = document.getElementById("badge-count");
  badge.textContent = panier.length;
  if (panier.length === 0) {
    content.innerHTML = '<p class="empty-msg">Votre panier est vide.</p>';
    totalDiv.style.display = "none";
    return;
  }
  content.innerHTML = panier
    .map(
      (item) => `
        <div class="panier-item" id="item-${item.id}">
            <div class="panier-item-info">
                <div class="panier-item-nom">${escapeHtml(item.nom)}</div>
                <div class="panier-item-detail">${item.type === "pizza" ? item.taille + " × " + item.quantite : "× " + item.quantite}</div>
            </div>
            <span class="panier-item-prix">${item.prix.toLocaleString("fr-FR")} FCFA</span>
            <button class="btn-del-item" onclick="supprimerItem('${item.id}')" title="Supprimer">✕</button>
        </div>`,
    )
    .join("");
  const total = panier.reduce((s, i) => s + i.prix, 0);
  document.getElementById("total-montant").textContent =
    total.toLocaleString("fr-FR") + " FCFA";
  totalDiv.style.display = "block";
}

async function supprimerItem(id) {
  try {
    const r = await fetch(`/api/panier/supprimer/${id}`, { method: "DELETE" });
    const d = await r.json();
    panier = d.panier;
    afficherPanier();
  } catch (e) {}
}

async function viderPanier() {
  if (!confirm("Vider votre panier ?")) return;
  await fetch("/api/panier/vider", { method: "POST" });
  panier = [];
  afficherPanier();
  afficherMessageBot("🗑️ Panier vidé. Que puis-je faire pour vous ?");
}

async function confirmerCommande() {
  if (!panier.length) {
    afficherMessageBot("Votre panier est vide ! 🍕");
    return;
  }
  try {
    const r = await fetch("/api/confirmer", { method: "POST" });
    const c = await r.json();
    if (c.erreur) {
      afficherMessageBot("❌ " + c.erreur);
      return;
    }
    afficherModalConfirmation(c);
    panier = [];
    afficherPanier();
  } catch (e) {
    afficherMessageBot("❌ Erreur. Réessayez.");
  }
}

function afficherModalConfirmation(c) {
  const modal = document.getElementById("modal-confirmation");
  let html = `<div style="margin-bottom:.5rem;color:rgba(255,255,255,.5);font-size:.8rem;">Commande #${c.id} • ${c.heure}</div>`;
  c.items.forEach((i) => {
    html += `<div class="modal-detail-row"><span>${i.nom}${i.taille ? " – " + i.taille : ""} × ${i.quantite}</span><span>${i.prix.toLocaleString("fr-FR")} FCFA</span></div>`;
  });
  html += `<div class="modal-detail-row modal-total" style="margin-top:.5rem;padding-top:.5rem;border-top:1px solid rgba(255,255,255,.2)"><span>TOTAL</span><span>${c.total.toLocaleString("fr-FR")} FCFA</span></div>`;
  document.getElementById("modal-details").innerHTML = html;
  modal.style.display = "flex";
  parler(
    `Commande confirmée pour un total de ${c.total.toLocaleString("fr-FR")} francs CFA. Merci et bon appétit !`,
  );
  afficherMessageBot(
    `🎉 Commande #${c.id} confirmée ! Total : ${c.total.toLocaleString("fr-FR")} FCFA. Bon appétit !`,
  );
}

function fermerModal() {
  document.getElementById("modal-confirmation").style.display = "none";
  afficherMessageBot("Nouvelle commande ? Je suis là ! 🍕");
}

function togglePanier() {
  document.getElementById("panier-card").scrollIntoView({ behavior: "smooth" });
}

function escapeHtml(t) {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "<br>");
}
