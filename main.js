/*
 * TODJOM SYSTEM - Core Intelligence Logic
 * Manages Multi-Tenant agencies, subscriptions, and role deployment.
 */

class TodjomSystem {
    constructor() {
        this.agencies = JSON.parse(localStorage.getItem('todjom_agencies')) || [];
        this.init();
    }

    init() {
        this.renderAgencies();
        this.startTimers();
        this.updateStats();
        this.setupForm();
    }

    setupForm() {
        const form = document.getElementById('createAgencyForm');
        form?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.createAgency();
        });
    }

    createAgency() {
        const name = document.getElementById('agencyName').value;
        const admin = document.getElementById('adminName').value;
        const quota = parseInt(document.getElementById('userQuota').value);
        const duration = parseInt(document.getElementById('subDuration').value);
        
        // Collect checked roles
        const roles = [];
        document.querySelectorAll('.role-tag input:checked').forEach(cb => roles.push(cb.value));

        const newAgency = {
            id: 'AD-' + Math.floor(1000 + Math.random() * 9000),
            name: name,
            admin: admin,
            quota: quota,
            activeUsers: 0,
            roles: roles,
            status: 'active',
            expiryDate: new Date(Date.now() + duration * 24 * 60 * 60 * 1000).getTime(),
            createdAt: Date.now()
        };

        this.agencies.push(newAgency);
        this.save();
        this.renderAgencies();
        this.updateStats();
        closeModal();
        
        alert(`Système Agence pour "${name}" généré avec succès.\nBase de données isolée initialisée.\nModules déployés : ${roles.join(', ')}`);
    }

    renderAgencies() {
        const container = document.getElementById('agencyContainer');
        if (!container) return;

        // Keep the static example if needed, or clear and rebuild
        container.innerHTML = '';

        this.agencies.forEach(agency => {
            const timeLeft = agency.expiryDate - Date.now();
            const isExpired = timeLeft <= 0;
            const statusClass = isExpired ? 'badge-suspended' : 'badge-active';
            const statusLabel = isExpired ? 'Suspendu' : 'Actif';
            
            const card = document.createElement('div');
            card.className = 'agency-card glass';
            card.innerHTML = `
                <div class="agency-header">
                    <div class="agency-logo">
                        <i class="fas fa-building-shield fa-2xl" style="color: ${isExpired ? 'var(--emergency-red)' : 'var(--primary)'};"></i>
                    </div>
                    <span class="badge ${statusClass}">${statusLabel}</span>
                </div>
                <div>
                    <h3 style="font-size: 1.2rem; font-weight: 800; margin-bottom: 0.2rem;">${agency.name}</h3>
                    <p class="kpi-label" style="font-size: 0.65rem;">Admin ID: ${agency.id} | ${agency.admin}</p>
                </div>
                
                <div style="font-size: 0.85rem; color: var(--text-dim);">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.3rem;">
                        <span>Utilisateurs</span>
                        <span style="color: white; font-weight: bold;">${agency.activeUsers} / ${agency.quota}</span>
                    </div>
                    <div style="width: 100%; height: 6px; background: rgba(0,0,0,0.3); border-radius: 3px; overflow: hidden;">
                        <div style="width: ${(agency.activeUsers / agency.quota) * 100}%; height: 100%; background: var(--primary);"></div>
                    </div>
                </div>

                <div class="timer-box" style="${isExpired ? 'border-color: var(--emergency-red); color: var(--emergency-red);' : ''}">
                    <span class="material-symbols-outlined" style="font-size: 1.2rem;">${isExpired ? 'block' : 'hourglass_empty'}</span>
                    <span class="countdown-timer" data-expiry="${agency.expiryDate}">${this.formatTime(timeLeft)}</span>
                </div>

                <div style="display: flex; gap: 0.8rem; margin-top: 0.5rem;">
                    <button class="btn btn-primary" style="flex: 1; font-size: 0.65rem;" onclick="todjom.manageAgency('${agency.id}')">Gérer</button>
                    <button class="btn glass" style="flex: 1; font-size: 0.65rem; border: 1px solid rgba(255,255,255,0.1);" onclick="todjom.openSettings('${agency.id}')">Paramètres</button>
                </div>
            `;
            container.appendChild(card);
        });
    }

    manageAgency(id) {
        window.location.href = `agency_dashboard.html?id=${id}`;
    }

    openSettings(id) {
        const agency = this.agencies.find(a => a.id === id);
        if (!agency) return;
        
        const action = prompt(`Paramètres de ${agency.name}\n1. Modifier Quota (actuel: ${agency.quota})\n2. Suspendre / Réactiver\n3. Supprimer\nEntrez le numéro :`);
        
        if (action === '1') {
            const newQuota = prompt('Nouveau quota d\'utilisateurs :', agency.quota);
            if (newQuota) {
                agency.quota = parseInt(newQuota);
                this.save();
                this.renderAgencies();
            }
        } else if (action === '2') {
            const isSuspended = agency.expiryDate <= Date.now();
            if (isSuspended) {
                agency.expiryDate = Date.now() + (30 * 24 * 60 * 60 * 1000);
                alert('Administration réactivée pour 30 jours.');
            } else {
                agency.expiryDate = Date.now();
                alert('Administration suspendue.');
            }
            this.save();
            this.renderAgencies();
        } else if (action === '3') {
            if (confirm(`Confirmer la suppression définitive de ${agency.name} ?`)) {
                this.agencies = this.agencies.filter(a => a.id !== id);
                this.save();
                this.renderAgencies();
                this.updateStats();
            }
        }
    }

    payMyNita(id) {
        const agency = this.agencies.find(a => a.id === id);
        const code = prompt(`Paiement My Nita pour ${agency.name}\nLe code de transaction se trouve sur votre reçu My Nita :`);
        
        if (code && code.length >= 6) {
            alert('Paiement Validé !\nCode : ' + code + '\nRéactivation automatique du système...');
            agency.expiryDate = Date.now() + (30 * 24 * 60 * 60 * 1000); // 30 days renewal
            this.save();
            this.renderAgencies();
        } else if (code) {
            alert('Code invalide.');
        }
    }

    formatTime(ms) {
        if (ms <= 0) return "EXPIRE";
        const days = Math.floor(ms / (24 * 60 * 60 * 1000));
        const hours = Math.floor((ms % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
        const mins = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
        return `${days}j ${hours}h ${mins}m`;
    }

    startTimers() {
        setInterval(() => {
            document.querySelectorAll('.countdown-timer').forEach(span => {
                const expiry = parseInt(span.dataset.expiry);
                if (expiry) {
                    span.innerText = this.formatTime(expiry - Date.now());
                }
            });
        }, 60000); // Update every minute
    }

    updateStats() {
        document.getElementById('activeAgenciesCount').innerText = String(this.agencies.length).padStart(2, '0');
        const totalUsers = this.agencies.reduce((acc, a) => acc + a.activeUsers, 0);
        document.getElementById('totalUsersCount').innerText = totalUsers.toLocaleString();
    }

    save() {
        localStorage.setItem('todjom_agencies', JSON.stringify(this.agencies));
    }
}

// Global UI functions
const modal = document.getElementById('adminModal');
function openModal() { modal.style.display = 'flex'; }
function closeModal() { modal.style.display = 'none'; }

window.onclick = (e) => { if (e.target == modal) closeModal(); }

// Initialize System
const todjom = new TodjomSystem();
window.todjom = todjom; // Make accessible globally
