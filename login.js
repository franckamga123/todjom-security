/*
 * LOGIN PORTAL LOGIC — JWT Authentication
 * Authenticates users via the backend API and stores JWT tokens.
 */

const API_BASE = window.location.origin;

document.addEventListener('DOMContentLoaded', () => {
    // Check if already authenticated
    checkExistingSession();

    document.getElementById('loginForm').addEventListener('submit', handleLogin);
});

// ============================================
// Auto-fill Demo Credentials
// ============================================
function fillCredentials(email, password) {
    const emailInput = document.getElementById('authEmail');
    const passInput = document.getElementById('authPassword');

    emailInput.value = email;
    passInput.value = password;

    // Visual feedback
    emailInput.style.borderColor = 'var(--primary)';
    passInput.style.borderColor = 'var(--primary)';
    setTimeout(() => {
        emailInput.style.borderColor = '';
        passInput.style.borderColor = '';
    }, 600);
}

// ============================================
// Check if user already has a valid token
// ============================================
async function checkExistingSession() {
    const token = localStorage.getItem('todjom_jwt');
    if (!token) return;

    try {
        const res = await fetch(`${API_BASE}/api/auth/verify`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (res.ok) {
            const data = await res.json();
            // Token still valid — redirect
            showSuccess(`Session active détectée. Redirection vers le poste de commande, ${data.user.fullName}...`);
            setTimeout(() => {
                redirectToDashboard();
            }, 1200);
        } else {
            // Token expired or invalid, clear it
            localStorage.removeItem('todjom_jwt');
            localStorage.removeItem('todjom_jwt_user');
        }
    } catch (err) {
        // Server unreachable — allow fresh login
        console.warn('Serveur inaccessible pour la vérification de session.');
    }
}

// ============================================
// Handle Login Form Submission
// ============================================
async function handleLogin(e) {
    e.preventDefault();

    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;
    const submitBtn = document.getElementById('authSubmitBtn');

    hideMessages();

    // Validate inputs
    if (!email || !password) {
        showError('Veuillez remplir tous les champs.');
        return;
    }

    // Enter loading state
    submitBtn.classList.add('loading');
    submitBtn.disabled = true;

    try {
        const response = await fetch(`${API_BASE}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            showError(data.error || 'Échec de l\'authentification.');
            submitBtn.classList.remove('loading');
            submitBtn.disabled = false;
            shakeCard();
            return;
        }

        // ✅ SUCCESS — Store JWT Token
        localStorage.setItem('todjom_jwt', data.token);
        localStorage.setItem('todjom_jwt_user', JSON.stringify(data.user));

        // Create legacy session for backward compatibility with agency.js
        const legacySession = {
            userId: data.user.id,
            userName: data.user.fullName,
            userRole: data.user.role,
            agencyId: data.user.agencyId,
            loginTime: Date.now()
        };
        localStorage.setItem('todjom_session', JSON.stringify(legacySession));

        // Show success
        showSuccess(data.message);

        // Animate button to success state
        submitBtn.innerHTML = `
            <span style="display: flex; align-items: center; justify-content: center; gap: 0.5rem;">
                <span class="material-symbols-outlined">verified</span>
                ACCÈS AUTORISÉ — ${data.user.clearanceLevel}
            </span>
        `;
        submitBtn.style.background = 'var(--primary)';
        submitBtn.style.color = 'var(--bg-dark)';

        // Log to console
        console.log(`🔓 JWT Token reçu. Expire dans ${data.expiresIn}. Clearance: ${data.user.clearanceLevel}`);

        // Redirect after animation
        setTimeout(() => {
            redirectToDashboard();
        }, 1500);

    } catch (error) {
        console.error('Erreur réseau:', error);
        showError('Serveur inaccessible. Vérifiez que le backend est actif (port 3000).');
        submitBtn.classList.remove('loading');
        submitBtn.disabled = false;
    }
}

// ============================================
// Redirect Logic
// ============================================
function redirectToDashboard() {
    const user = JSON.parse(localStorage.getItem('todjom_jwt_user'));
    if (user && user.agencyId) {
        window.location.href = `agency_dashboard.html?id=${user.agencyId}`;
    } else {
        // No specific agency — redirect to the first available or dashboard
        const agencies = JSON.parse(localStorage.getItem('todjom_agencies')) || [];
        if (agencies.length > 0) {
            window.location.href = `agency_dashboard.html?id=${agencies[0].id}`;
        } else {
            window.location.href = 'agency_dashboard.html';
        }
    }
}

// ============================================
// UI Helpers
// ============================================
function showError(msg) {
    const el = document.getElementById('authError');
    document.getElementById('authErrorText').textContent = msg;
    el.style.display = 'flex';
    document.getElementById('authSuccess').style.display = 'none';
}

function showSuccess(msg) {
    const el = document.getElementById('authSuccess');
    document.getElementById('authSuccessText').textContent = msg;
    el.style.display = 'flex';
    document.getElementById('authError').style.display = 'none';
}

function hideMessages() {
    document.getElementById('authError').style.display = 'none';
    document.getElementById('authSuccess').style.display = 'none';
}

function shakeCard() {
    const card = document.getElementById('loginCard');
    card.classList.add('shake');
    setTimeout(() => card.classList.remove('shake'), 500);
}
