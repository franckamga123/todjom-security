const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Servir les fichiers statiques du frontend
app.use(express.static(path.join(__dirname)));

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// ============================================
// CONFIG JWT
// ============================================
const JWT_SECRET = process.env.JWT_SECRET || 'TODJOM_SEC_2026_ULTRA_CLASSIFIED_KEY';
const JWT_EXPIRY = '8h'; // Session de 8 heures

// ============================================
// BASE DE DONNÉES EN MÉMOIRE (Simulation)
// En production : PostgreSQL / MongoDB
// ============================================
const db = {
    // Utilisateurs pré-enregistrés (commandants d'agences)
    users: [],
    agencies: {},
    units: {
        alpha: { id: 'alpha', name: 'Unité Alpha', status: 'patrol', lat: 48.8566, lng: 2.3522 },
        bravo: { id: 'bravo', name: 'Unité Bravo', status: 'standby', lat: 48.8606, lng: 2.3322 },
        charlie: { id: 'charlie', name: 'Unité Charlie', status: 'intervention', lat: 48.8466, lng: 2.3622 }
    },
    chatMessages: [],
    // Journal des connexions
    loginAttempts: []
};

// ============================================
// SEED: Créer des comptes par défaut au démarrage
// ============================================
async function seedDefaultUsers() {
    const defaultUsers = [
        {
            id: 'CMD-001',
            fullName: 'Commandant Alpha',
            email: 'admin@todjom.com',
            password: 'Admin@2026',
            role: 'DG',
            agencyId: null, // Super admin - accès à toutes les agences
            clearanceLevel: 'TOP SECRET',
            status: 'actif',
            createdAt: Date.now()
        },
        {
            id: 'CMD-002',
            fullName: 'Directeur Opérations',
            email: 'ops@todjom.com',
            password: 'Ops@2026',
            role: 'DO',
            agencyId: null,
            clearanceLevel: 'SECRET',
            status: 'actif',
            createdAt: Date.now()
        },
        {
            id: 'CMD-003',
            fullName: 'Agent Terrain',
            email: 'agent@todjom.com',
            password: 'Agent@2026',
            role: 'Controller',
            agencyId: null,
            clearanceLevel: 'CONFIDENTIEL',
            status: 'actif',
            createdAt: Date.now()
        }
    ];

    for (const user of defaultUsers) {
        const salt = await bcrypt.genSalt(12);
        const hashedPassword = await bcrypt.hash(user.password, salt);
        db.users.push({
            ...user,
            password: hashedPassword,
            originalPassword: user.password // Pour l'affichage dans la page de login (démo uniquement)
        });
    }

    console.log(`✅ ${db.users.length} comptes de démonstration initialisés.`);
}

// ============================================
// MIDDLEWARE: Vérification JWT
// ============================================
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (!token) {
        return res.status(401).json({
            success: false,
            error: 'Accès refusé. Aucun jeton d\'authentification fourni.',
            code: 'NO_TOKEN'
        });
    }

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({
                success: false,
                error: 'Session expirée. Veuillez vous reconnecter.',
                code: 'TOKEN_EXPIRED'
            });
        }
        return res.status(403).json({
            success: false,
            error: 'Jeton invalide ou altéré. Accès interdit.',
            code: 'INVALID_TOKEN'
        });
    }
}

// ============================================
// ROUTES API: Authentification
// ============================================

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body;

    // Log de la tentative
    db.loginAttempts.push({
        email,
        timestamp: Date.now(),
        ip: req.ip,
        success: false
    });

    if (!email || !password) {
        return res.status(400).json({
            success: false,
            error: 'Email et mot de passe requis.'
        });
    }

    // Recherche de l'utilisateur
    const user = db.users.find(u => u.email.toLowerCase() === email.toLowerCase());

    if (!user) {
        return res.status(401).json({
            success: false,
            error: 'Identifiants incorrects ou accès révoqué.'
        });
    }

    // Vérifier le statut
    if (user.status !== 'actif') {
        return res.status(403).json({
            success: false,
            error: 'Ce compte a été suspendu. Contactez votre supérieur hiérarchique.'
        });
    }

    // Vérifier le mot de passe
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
        return res.status(401).json({
            success: false,
            error: 'Identifiants incorrects ou accès révoqué.'
        });
    }

    // Marquer la tentative comme réussie
    db.loginAttempts[db.loginAttempts.length - 1].success = true;

    // Générer le token JWT
    const tokenPayload = {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        agencyId: user.agencyId,
        clearanceLevel: user.clearanceLevel
    };

    const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRY });

    // Répondre avec le token et les infos de session
    res.json({
        success: true,
        token,
        user: {
            id: user.id,
            fullName: user.fullName,
            email: user.email,
            role: user.role,
            agencyId: user.agencyId,
            clearanceLevel: user.clearanceLevel,
            status: user.status
        },
        expiresIn: JWT_EXPIRY,
        message: `Bienvenue, ${user.fullName}. Accès niveau ${user.clearanceLevel} autorisé.`
    });

    console.log(`🔓 Connexion réussie: ${user.fullName} (${user.role}) — ${user.clearanceLevel}`);
});

// POST /api/auth/register — Créer un nouveau commandant (protégé par JWT DG)
app.post('/api/auth/register', authenticateToken, async (req, res) => {
    // Seul un DG peut enregistrer de nouveaux commandants
    if (req.user.role !== 'DG') {
        return res.status(403).json({
            success: false,
            error: 'Niveau de clearance insuffisant. Seuls les DG peuvent créer des comptes.'
        });
    }

    const { fullName, email, password, role, agencyId, clearanceLevel } = req.body;

    if (!fullName || !email || !password || !role) {
        return res.status(400).json({
            success: false,
            error: 'Données incomplètes. Champs requis : fullName, email, password, role.'
        });
    }

    // Vérifier l'unicité de l'email
    if (db.users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
        return res.status(409).json({
            success: false,
            error: 'Un compte avec cet email existe déjà.'
        });
    }

    // Hasher le mot de passe
    const salt = await bcrypt.genSalt(12);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = {
        id: `CMD-${String(db.users.length + 1).padStart(3, '0')}`,
        fullName,
        email,
        password: hashedPassword,
        role,
        agencyId: agencyId || null,
        clearanceLevel: clearanceLevel || 'CONFIDENTIEL',
        status: 'actif',
        createdAt: Date.now()
    };

    db.users.push(newUser);

    res.status(201).json({
        success: true,
        user: {
            id: newUser.id,
            fullName: newUser.fullName,
            email: newUser.email,
            role: newUser.role,
            clearanceLevel: newUser.clearanceLevel
        },
        message: `Compte ${newUser.fullName} créé avec succès.`
    });

    console.log(`📋 Nouveau compte créé: ${newUser.fullName} par ${req.user.fullName}`);
});

// GET /api/auth/verify — Vérifie la validité d'un token
app.get('/api/auth/verify', authenticateToken, (req, res) => {
    res.json({
        success: true,
        user: req.user,
        message: 'Jeton valide. Session active.'
    });
});

// GET /api/auth/session — Retourne les informations de session détaillées
app.get('/api/auth/session', authenticateToken, (req, res) => {
    const user = db.users.find(u => u.id === req.user.userId);
    if (!user) {
        return res.status(404).json({ success: false, error: 'Utilisateur introuvable.' });
    }

    res.json({
        success: true,
        session: {
            userId: user.id,
            fullName: user.fullName,
            email: user.email,
            role: user.role,
            agencyId: user.agencyId,
            clearanceLevel: user.clearanceLevel,
            status: user.status,
            loginTime: req.user.iat * 1000,
            expiryTime: req.user.exp * 1000
        }
    });
});

// GET /api/auth/logs — Journal des connexions (DG seulement)
app.get('/api/auth/logs', authenticateToken, (req, res) => {
    if (req.user.role !== 'DG') {
        return res.status(403).json({ success: false, error: 'Accès réservé DG.' });
    }
    res.json({ success: true, logs: db.loginAttempts.slice(-50) });
});

// POST /api/auth/logout — Invalider côté client (pour l'audit)
app.post('/api/auth/logout', authenticateToken, (req, res) => {
    console.log(`🔒 Déconnexion: ${req.user.fullName} (${req.user.role})`);
    res.json({ success: true, message: 'Session terminée.' });
});

// ============================================
// SOCKET.IO: Temps Réel (avec auth JWT)
// ============================================

// Fonction pour simuler le mouvement des unités
setInterval(() => {
    Object.values(db.units).forEach(unit => {
        unit.lat += (Math.random() - 0.5) * 0.001;
        unit.lng += (Math.random() - 0.5) * 0.001;
    });
    io.emit('units_update', db.units);
}, 3000);

io.on('connection', (socket) => {
    console.log('🔌 Client connecté:', socket.id);

    // Authentification socket via token JWT
    socket.on('authenticate', (data) => {
        try {
            const decoded = jwt.verify(data.token, JWT_SECRET);
            socket.user = decoded;
            socket.emit('authenticated', { success: true, user: decoded });
            console.log(`✅ Socket authentifié: ${decoded.fullName}`);
        } catch (err) {
            socket.emit('authenticated', { success: false, error: 'Token invalide' });
            socket.disconnect(true);
        }
    });

    socket.on('join_agency', (agencyId) => {
        socket.join(agencyId);
        console.log(`Client ${socket.id} a rejoint l'agence ${agencyId}`);
        socket.emit('units_update', db.units);
    });

    socket.on('send_chat_message', (data) => {
        console.log('Nouveau message:', data);
        db.chatMessages.push(data);
        io.to(data.agencyId).emit('new_chat_message', data);
    });

    socket.on('trigger_lockdown', (data) => {
        console.log(`🚨 LOCKDOWN déclenché par ${data.sender} pour l'agence ${data.agencyId}`);
        io.to(data.agencyId).emit('lockdown_alert', { active: data.active, sender: data.sender });
    });

    socket.on('disconnect', () => {
        console.log('🔌 Client déconnecté:', socket.id);
    });
});

// ============================================
// ROUTES FRONTEND (Catch-all)
// ============================================
app.get('/', (req, res) => {
    res.redirect('/login.html');
});

// ============================================
// DÉMARRAGE SERVEUR
// ============================================
const PORT = process.env.PORT || 3000;

seedDefaultUsers().then(() => {
    server.listen(PORT, () => {
        console.log('');
        console.log('╔══════════════════════════════════════════════╗');
        console.log('║      TODJOM SECURITY — SERVEUR ACTIF        ║');
        console.log('╠══════════════════════════════════════════════╣');
        console.log(`║  🌐 HTTP:   http://localhost:${PORT}             ║`);
        console.log(`║  🔌 Socket: ws://localhost:${PORT}               ║`);
        console.log('║  🔐 JWT:    Authentification activée         ║');
        console.log('╠══════════════════════════════════════════════╣');
        console.log('║  COMPTES DE DÉMONSTRATION:                   ║');
        console.log('║  ─────────────────────────────────────────── ║');
        console.log('║  📧 admin@todjom.com  / Admin@2026  (DG)    ║');
        console.log('║  📧 ops@todjom.com    / Ops@2026    (DO)    ║');
        console.log('║  📧 agent@todjom.com  / Agent@2026  (Agent) ║');
        console.log('╚══════════════════════════════════════════════╝');
        console.log('');
    });
});
