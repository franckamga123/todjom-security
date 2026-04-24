/*
 * AGENCY CONTROL LOGIC
 * Manages the internal organization of a specific security agency.
 * Auth: JWT Token verification via backend API.
 */

const API_BASE = window.location.origin;

class AgencySystem {
    constructor() {
        const urlParams = new URLSearchParams(window.location.search);
        this.agencyId = urlParams.get('id');
        this.jwtToken = localStorage.getItem('todjom_jwt');
        this.currentMapMode = 'default';

        // JWT Session Check
        this.session = JSON.parse(localStorage.getItem('todjom_session'));
        const jwtUser = JSON.parse(localStorage.getItem('todjom_jwt_user'));

        if (!this.jwtToken || !this.session) {
            this.redirectToLogin('Accès refusé. Veuillez vous authentifier via le portail sécurisé.');
            return;
        }

        // Verify JWT with backend (async)
        this.verifyToken().then(isValid => {
            if (!isValid) {
                this.redirectToLogin('Session expirée ou token invalide. Reconnectez-vous.');
                return;
            }

            // Merge JWT user data into session if available
            if (jwtUser) {
                this.session.userName = jwtUser.fullName || this.session.userName;
                this.session.userRole = jwtUser.role || this.session.userRole;
                this.session.clearanceLevel = jwtUser.clearanceLevel || 'CONFIDENTIEL';
            }

            this.loadData();
            this.init();
        });
    }

    async verifyToken() {
        try {
            const res = await fetch(`${API_BASE}/api/auth/verify`, {
                headers: { 'Authorization': `Bearer ${this.jwtToken}` }
            });
            if (res.ok) {
                const data = await res.json();
                console.log(`🔐 JWT vérifié: ${data.user.fullName} — Clearance: ${data.user.clearanceLevel}`);
                return true;
            }
            return false;
        } catch (err) {
            // Server offline — allow access with existing session (mode dégradé)
            console.warn('⚠️ Serveur inaccessible. Mode dégradé activé (session locale).');
            return !!this.session;
        }
    }

    redirectToLogin(message) {
        localStorage.removeItem('todjom_jwt');
        localStorage.removeItem('todjom_jwt_user');
        localStorage.removeItem('todjom_session');
        alert(message);
        window.location.href = 'login.html';
    }

    logout() {
        // Notify backend
        if (this.jwtToken) {
            fetch(`${API_BASE}/api/auth/logout`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${this.jwtToken}` }
            }).catch(() => {});
        }
        this.redirectToLogin('Déconnexion réussie.');
    }

    loadData() {
        const allAgencies = JSON.parse(localStorage.getItem('todjom_agencies')) || [];
        this.agency = allAgencies.find(a => a.id === this.agencyId);
        
        if (!this.agency) {
            alert('Agence non trouvée !');
            window.location.href = 'index.html';
            return;
        }

        // Load agency members (admins)
        this.members = JSON.parse(localStorage.getItem(`members_${this.agencyId}`)) || [];
        
        // Load agents (guards, drivers, etc)
        this.agents = JSON.parse(localStorage.getItem(`agents_${this.agencyId}`)) || [
            { id: 'AGT-001', name: 'Sow Amadou', role: 'Agent de Patrouille', status: 'Actif', joinDate: '2026-01-10' },
            { id: 'AGT-002', name: 'Faye Ousmane', role: 'Surveillance Site', status: 'Fin de contrat', joinDate: '2025-11-20' }
        ];

        // Load audit logs
        this.auditLogs = JSON.parse(localStorage.getItem(`auditLogs_${this.agencyId}`)) || [];
    }

    init() {
        this.applyRBAC();
        this.renderUI();
        this.setupForm();
        this.simulateLiveEvents();
        setTimeout(() => this.initCharts(), 500);
        this.initSocket();
    }

    applyRBAC() {
        const role = this.session.userRole;
        
        // Define role to view mappings
        const roleViewMap = {
            'DG': 'dg',
            'DAF': 'daf',
            'DO': 'ops',
            'DEX': 'ops',
            'Controller': 'ops',
            'DRH': 'rh',
            'Logistique': 'logistique',
            'Store': 'logistique',
            'DT': 'overview',
            'Assistant': 'overview'
        };

        const targetView = roleViewMap[role] || 'overview';

        // Hide navigation links that don't belong to this role (except Overview)
        document.querySelectorAll('.nav-link').forEach(link => {
            const viewTarget = link.getAttribute('onclick').match(/'([^']+)'/)[1];
            
            // Logic for visibility: Super admins/DG see all, others see Overview + their specific module
            if (role === 'DG') {
                link.style.display = 'flex'; // DG sees everything
            } else {
                if (viewTarget === 'overview' || viewTarget === targetView) {
                    link.style.display = 'flex';
                } else {
                    link.style.display = 'none';
                }
                
                // Hide administration (team) from non-DG/DRH
                if (viewTarget === 'team' && role !== 'DRH') {
                    link.style.display = 'none';
                }
            }
        });

        // Trigger click on the correct link to open the view
        setTimeout(() => {
            const activeLink = Array.from(document.querySelectorAll('.nav-link')).find(l => {
                return l.getAttribute('onclick').includes(`'${targetView}'`) && l.style.display !== 'none';
            });
            if (activeLink) activeLink.click();
        }, 100);
    }

    renderUI() {
        document.getElementById('agencyNameTitle').innerText = this.agency.name;
        // Update subtitle to show who is logged in
        document.getElementById('viewSubtitle').innerText = `Connecté: ${this.session.userName} (${this.session.userRole})`;
        document.getElementById('viewTitle').innerText = `Contrôle - ${this.agency.name}`;

        // Update JWT Security Badge
        const clearanceEl = document.getElementById('jwtClearance');
        const userDisplayEl = document.getElementById('jwtUserDisplay');
        if (clearanceEl) clearanceEl.innerText = this.session.clearanceLevel || 'SESSION JWT';
        if (userDisplayEl) userDisplayEl.innerText = `${this.session.userName} — ${this.session.userRole}`;
        
        const quotaEl = document.getElementById('quotaLimit');
        if (quotaEl) quotaEl.innerText = this.agency.quota;
        const countEl = document.getElementById('memberCount');
        if (countEl) countEl.innerText = this.members.length;
        
        // Update timer
        const timerSpan = document.querySelector('#agencyTimer span');
        const updateTimer = () => {
            const timeLeft = this.agency.expiryDate - Date.now();
            if (timeLeft <= 0) {
                timerSpan.innerText = 'SYSTÈME SUSPENDU';
                timerSpan.parentElement.style.color = 'var(--emergency-red)';
                timerSpan.parentElement.style.borderColor = 'var(--emergency-red)';
                this.showPaymentOverlay();
            } else {
                timerSpan.innerText = this.formatTime(timeLeft);
            }
        };
        updateTimer();
        setInterval(updateTimer, 60000);

        // Render Modules
        const modulesGrid = document.getElementById('activeModulesGrid');
        modulesGrid.innerHTML = '';
        this.agency.roles.forEach(role => {
            const div = document.createElement('div');
            div.className = 'role-tag';
            div.innerHTML = `<span class="material-symbols-outlined" style="color: var(--primary);">verified</span> ${role}`;
            modulesGrid.appendChild(div);
        });

        this.renderMembers();
        this.renderAgents();
        this.updateCounts();
        this.renderAuditLogs();
        
        // Log connection
        if (!sessionStorage.getItem('session_logged_' + this.session.id)) {
            this.logAction('Connexion Système', `Session ouverte par ${this.session.userName} (${this.session.userRole})`);
            sessionStorage.setItem('session_logged_' + this.session.id, 'true');
        }
    }

    setupForm() {
        const form = document.getElementById('addMemberForm');
        form?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.addMember();
        });

        const agentForm = document.getElementById('addAgentForm');
        agentForm?.addEventListener('submit', (e) => {
            e.preventDefault();
            this.addAgent();
        });
    }

    addMember() {
        if (this.members.length >= this.agency.quota) {
            alert('Erreur : Quota d\'utilisateurs atteint !');
            return;
        }

        const name = document.getElementById('memberName').value;
        const role = document.getElementById('memberRole').value;

        const newMember = {
            id: 'MEM-' + Math.floor(Math.random() * 10000),
            name: name,
            role: role,
            status: 'actif',
            joinedAt: Date.now()
        };

        this.members.push(newMember);
        this.saveMembers();
        
        // Update agency user count in main storage
        this.updateGlobalAgencyUserCount();
        
        this.logAction('Nomination Membre', `${name} a été nommé au poste de ${role}`);
        
        this.renderMembers();
        this.updateCounts();
        closeMemberModal();
        alert(`${name} a été nommé au poste de ${role}.`);
    }

    renderMembers() {
        const tbody = document.getElementById('memberTableBody');
        tbody.innerHTML = '';

        this.members.forEach(member => {
            const tr = document.createElement('tr');
            tr.style.borderBottom = '1px solid rgba(255,255,255,0.05)';
            tr.innerHTML = `
                <td style="padding: 1rem;">
                    <div style="font-weight: 700;">${member.name}</div>
                    <div style="font-size: 0.7rem; color: var(--text-dim);">${member.id}</div>
                </td>
                <td style="padding: 1rem;">
                    <span class="badge" style="background: rgba(255,255,255,0.1);">${member.role}</span>
                </td>
                <td style="padding: 1rem;">
                    <span class="badge badge-active">En ligne</span>
                </td>
                <td style="padding: 1rem; text-align: right;">
                    <button class="btn glass" style="padding: 0.4rem; font-size: 0.7rem;" onclick="agency.removeMember('${member.id}')">Révoquer</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    }

    removeMember(id) {
        if (confirm('Voulez-vous révoquer les accès de ce membre ?')) {
            const member = this.members.find(m => m.id === id);
            this.members = this.members.filter(m => m.id !== id);
            this.saveMembers();
            this.updateGlobalAgencyUserCount();
            if (member) this.logAction('Révocation Membre', `${member.name} (${member.role}) a été révoqué.`);
            this.renderMembers();
            this.updateCounts();
        }
    }

    // --- RH AGENTS LOGIC ---
    updateCounts() {
        const countEl = document.getElementById('memberCount');
        if (countEl) {
            countEl.innerText = this.members.length + (this.agents ? this.agents.length : 0);
        }
    }

    renderAgents() {
        const ul = document.getElementById('agentList');
        if (!ul) return;
        ul.innerHTML = '';

        this.agents.forEach(agent => {
            const isWarning = agent.status === 'Fin de contrat';
            const color = isWarning ? 'var(--emergency-red)' : 'white';
            const badgeColor = isWarning ? 'var(--emergency-red)' : 'var(--text-dim)';
            
            const li = document.createElement('li');
            li.style.cssText = 'display: flex; justify-content: space-between; padding: 1rem; background: rgba(255,255,255,0.05); border-radius: 8px; align-items: center;';
            li.innerHTML = `
                <div>
                    <strong style="color: ${color};">${agent.name} <span style="font-size: 0.6rem; color: #666;">(${agent.id})</span></strong> 
                    <span style="font-size: 0.7rem; color: ${badgeColor}; display:block;">${agent.role} - ${agent.status}</span>
                </div>
                <div>
                    <button class="btn glass" style="font-size: 0.7rem; padding: 0.3rem 0.6rem; border-color: rgba(225,29,72,0.3); color: var(--emergency-red);" onclick="agency.removeAgent('${agent.id}')">Suspendre</button>
                </div>
            `;
            ul.appendChild(li);
        });
        this.updateCounts();
    }

    addAgent() {
        const name = document.getElementById('agentName').value;
        const role = document.getElementById('agentRole').value;
        const id = 'AGT-' + Math.floor(Math.random() * 10000).toString().padStart(4, '0');
        const joinDate = new Date().toISOString().split('T')[0];
        
        this.agents.push({ id, name, role, status: 'Actif', joinDate });
        localStorage.setItem(`agents_${this.agencyId}`, JSON.stringify(this.agents));
        
        this.closeAgentModal();
        this.renderAgents();
        this.showNotification("Nouvelle Recrue", \`\${name} assigné au poste : \${role}\`, "info");
    }

    removeAgent(id) {
        if (!confirm("Voulez-vous vraiment suspendre cet agent ?")) return;
        const agent = this.agents.find(a => a.id === id);
        this.agents = this.agents.filter(a => a.id !== id);
        localStorage.setItem(`agents_${this.agencyId}`, JSON.stringify(this.agents));
        
        if (agent) this.logAction('Suspension Agent', `Agent ${agent.name} (${id}) suspendu`);
        
        this.renderAgents();
        this.showNotification("Agent Suspendu", "Le profil a été archivé.", "warning");
    }

    openAgentModal() {
        document.getElementById('agentModal')?.classList.add('active');
    }

    closeAgentModal() {
        document.getElementById('agentModal')?.classList.remove('active');
        document.getElementById('addAgentForm')?.reset();
    }

    saveMembers() {
        localStorage.setItem(`members_${this.agencyId}`, JSON.stringify(this.members));
    }

    updateGlobalAgencyUserCount() {
        const allAgencies = JSON.parse(localStorage.getItem('todjom_agencies')) || [];
        const index = allAgencies.findIndex(a => a.id === this.agencyId);
        if (index !== -1) {
            allAgencies[index].activeUsers = this.members.length;
            localStorage.setItem('todjom_agencies', JSON.stringify(allAgencies));
        }
    }

    showPaymentOverlay() {
        if (document.getElementById('paymentOverlay')) return;
        
        const overlay = document.createElement('div');
        overlay.id = 'paymentOverlay';
        overlay.className = 'modal-overlay';
        overlay.style.display = 'flex';
        overlay.innerHTML = `
            <div class="modal-content glass" style="text-align: center;">
                <span class="material-symbols-outlined" style="font-size: 4rem; color: var(--emergency-red); margin-bottom: 1rem;">lock</span>
                <h2 style="color: var(--emergency-red);">Accès Suspendu</h2>
                <p style="margin-bottom: 2rem; color: var(--text-dim);">Votre abonnement a expiré. Veuillez effectuer un paiement via My Nita pour réactiver vos modules.</p>
                <button class="btn btn-primary" onclick="agency.payMyNita()">Payer avec My Nita</button>
                <button class="btn glass" style="margin-top: 1rem; display: block; width: 100%;" onclick="window.location.href='index.html'">Retour</button>
            </div>
        `;
        document.body.appendChild(overlay);
    }

    payMyNita() {
        const code = prompt(`Réactivation My Nita\nEntrez le code de transaction :`);
        if (code && code.length >= 6) {
            alert('Paiement Validé ! Réactivation en cours...');
            this.agency.expiryDate = Date.now() + (30 * 24 * 60 * 60 * 1000);
            
            // Sync back to global storage
            const allAgencies = JSON.parse(localStorage.getItem('todjom_agencies')) || [];
            const index = allAgencies.findIndex(a => a.id === this.agencyId);
            if (index !== -1) {
                allAgencies[index].expiryDate = this.agency.expiryDate;
                localStorage.setItem('todjom_agencies', JSON.stringify(allAgencies));
            }
            
            location.reload();
        }
    }

    formatTime(ms) {
        const days = Math.floor(ms / (24 * 60 * 60 * 1000));
        const hours = Math.floor((ms % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
        const mins = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
        return `${days}j ${hours}h ${mins}m`;
    }

    initCharts() {
        if (typeof Chart === 'undefined') return;

        // Chart settings for glassmorphism look
        Chart.defaults.color = 'rgba(255, 255, 255, 0.7)';
        Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.1)';

        // DG Chart (Revenus vs Incidents)
        const dgCtx = document.getElementById('dgChart');
        if (dgCtx) {
            new Chart(dgCtx, {
                type: 'line',
                data: {
                    labels: ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin'],
                    datasets: [{
                        label: 'Revenus (Millions FCFA)',
                        data: [12.5, 12.8, 13.2, 13.5, 14.0, 14.5],
                        borderColor: '#25f459',
                        backgroundColor: 'rgba(37, 244, 89, 0.1)',
                        borderWidth: 2,
                        tension: 0.4,
                        fill: true,
                        yAxisID: 'y'
                    }, {
                        label: 'Incidents Critiques',
                        data: [5, 3, 4, 2, 1, 2],
                        borderColor: '#e11d48',
                        backgroundColor: 'rgba(225, 29, 72, 0.1)',
                        borderWidth: 2,
                        tension: 0.4,
                        fill: true,
                        yAxisID: 'y1'
                    }]
                },
                options: {
                    responsive: true,
                    interaction: { mode: 'index', intersect: false },
                    scales: {
                        y: { type: 'linear', display: true, position: 'left' },
                        y1: { type: 'linear', display: true, position: 'right', grid: { drawOnChartArea: false } }
                    }
                }
            });
        }

        // DAF Chart (Trésorerie)
        const dafCtx = document.getElementById('dafChart');
        if (dafCtx) {
            new Chart(dafCtx, {
                type: 'bar',
                data: {
                    labels: ['Semaine 1', 'Semaine 2', 'Semaine 3', 'Semaine 4'],
                    datasets: [{
                        label: 'Entrées (M FCFA)',
                        data: [4.2, 3.8, 5.1, 4.5],
                        backgroundColor: 'rgba(37, 244, 89, 0.8)',
                        borderRadius: 4
                    }, {
                        label: 'Sorties (M FCFA)',
                        data: [2.1, 3.5, 1.8, 4.0],
                        backgroundColor: 'rgba(247, 198, 0, 0.8)',
                        borderRadius: 4
                    }]
                },
                options: {
                    responsive: true,
                    scales: {
                        y: { beginAtZero: true }
                    }
                }
            });
        }
    }

    generatePDFReport() {
        this.showNotification("Génération en cours...", "Le rapport PDF est en préparation.", "info");
        
        // Populate dynamic data
        document.getElementById('pdfAgencyName').innerText = this.agency.name;
        document.getElementById('pdfDate').innerText = new Date().toLocaleDateString('fr-FR');
        document.getElementById('pdfRef').innerText = Math.floor(Math.random() * 1000000);
        document.getElementById('pdfDirector').innerText = this.session.userName || "Directeur des Opérations";
        
        const element = document.getElementById('pdfContent');
        const parent = document.getElementById('pdfReportTemplate');
        
        // Temporarily move off-screen for rendering
        parent.style.display = 'block';
        parent.style.position = 'absolute';
        parent.style.left = '-9999px';
        
        const opt = {
            margin:       10,
            filename:     `Rapport_Garde_${this.agency.name.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`,
            image:        { type: 'jpeg', quality: 0.98 },
            html2canvas:  { scale: 2, useCORS: true },
            jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
        };
        
        html2pdf().set(opt).from(element).save().then(() => {
            parent.style.display = 'none';
            this.logAction('Génération Rapport', `PDF Rapport de Garde généré (Réf: REP-OP-${document.getElementById('pdfRef').innerText})`);
            this.showNotification("Rapport Terminé", "Le PDF a été généré et téléchargé.", "info");
        });
    }

    logout() {
        this.logAction('Déconnexion', 'Fermeture de session utilisateur');
        localStorage.removeItem('todjom_session');
        window.location.href = 'login.html';
    }

    // --- Live Simulation ---
    simulateLiveEvents() {
        const events = [
            { t: 'info', title: 'Pointage Agent', msg: 'L\'unité Alpha-1 a validé sa position (Secteur Nord).' },
            { t: 'warning', title: 'Alerte Stock', msg: 'Gilets pare-balles sous le seuil critique (8 restants).' },
            { t: 'danger', title: 'SOS Déclenché', msg: 'Signal de détresse reçu du site "Banque Centrale". Déploiement requis.' },
            { t: 'info', title: 'Facturation', msg: 'Le paiement du client SN-Tech a été validé (1.2M FCFA).' },
            { t: 'warning', title: 'Maintenance', msg: 'Le véhicule AA-741-BK doit passer en révision dans 48h.' }
        ];

        // Trigger a random notification every 15 to 35 seconds
        const triggerRandomEvent = () => {
            const delay = Math.floor(Math.random() * 20000) + 15000;
            setTimeout(() => {
                const ev = events[Math.floor(Math.random() * events.length)];
                this.showNotification(ev.title, ev.msg, ev.t);
                triggerRandomEvent(); // Schedule next
            }, delay);
        };

        // Start loop
        triggerRandomEvent();
    }

    showNotification(title, message, type = 'info') {
        const container = document.getElementById('notificationCenter');
        if (!container) return;

        const icons = {
            'info': 'info',
            'warning': 'warning',
            'danger': 'emergency'
        };

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `
            <span class="material-symbols-outlined toast-icon">${icons[type]}</span>
            <div class="toast-content">
                <h4>${title}</h4>
                <p>${message}</p>
            </div>
        `;

        container.appendChild(toast);

        // Animate in
        setTimeout(() => toast.classList.add('show'), 100);

        // Remove after 5 seconds
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 400); // Wait for transition
        }, 5000);
    }

    // --- CHAT WIDGET METHODS ---
    toggleChat() {
        const panel = document.getElementById('chatPanel');
        const btn = document.getElementById('chatToggleBtn');
        if (panel.classList.contains('active')) {
            panel.classList.remove('active');
            btn.style.transform = 'scale(1)';
        } else {
            panel.classList.add('active');
            btn.style.transform = 'scale(1.1)';
            this.addSystemMessage("Connexion sécurisée établie. Canal COM-SEC actif.");
        }
    }

    // --- SOCKET.IO INIT ---
    initSocket() {
        if (typeof io !== 'undefined') {
            this.socket = io('http://localhost:3000');
            
            this.socket.on('connect', () => {
                this.socket.emit('join_agency', this.agencyId);
                console.log("Connecté au serveur en temps réel.");
            });

            this.socket.on('new_chat_message', (data) => {
                if (data.sender !== `Vous (${this.session.userRole})`) {
                    this.receiveChatMessage(data.text, data.sender);
                }
            });

            this.socket.on('lockdown_alert', (data) => {
                const isLockdown = document.body.classList.contains('lockdown-mode');
                if (data.active && !isLockdown) {
                    document.body.classList.add('lockdown-mode');
                    this.showNotification("ALERTE ROUGE", `Confinement déclenché par ${data.sender}.`, "danger");
                    const blip = document.getElementById('incidentBlip');
                    if (blip) blip.style.display = 'block';
                } else if (!data.active && isLockdown) {
                    document.body.classList.remove('lockdown-mode');
                    this.showNotification("Fin d'Alerte", `Confinement levé par ${data.sender}.`, "info");
                    const blip = document.getElementById('incidentBlip');
                    if (blip) blip.style.display = 'none';
                }
            });

            this.socket.on('units_update', (units) => {
                // Si la carte tactique existe, mettre à jour la position des unités ici
                console.log("Mise à jour radar reçue :", units);
            });
        }
    }

    sendChatMessage() {
        const input = document.getElementById('chatInput');
        const text = input.value.trim();
        if (!text) return;

        const messagesContainer = document.getElementById('chatMessages');

        // Add user message
        const msgDiv = document.createElement('div');
        msgDiv.className = 'chat-msg sent';
        msgDiv.innerHTML = `
            <div class="chat-msg-header">Vous (${this.currentRole}) - ${new Date().toLocaleTimeString()}</div>
            <div>${text}</div>
        `;
        messagesContainer.appendChild(msgDiv);
        
        input.value = '';
        messagesContainer.scrollTop = messagesContainer.scrollHeight;

        // Simulate reply after 1.5 seconds
        setTimeout(() => {
            this.receiveChatMessage("Reçu. En cours de traitement.");
        }, 1500);
    }

    receiveChatMessage(text, sender = "Système Central") {
        const messagesContainer = document.getElementById('chatMessages');
        if (!messagesContainer) return;

        const msgDiv = document.createElement('div');
        msgDiv.className = 'chat-msg received';
        msgDiv.innerHTML = `
            <div class="chat-msg-header">${sender} - ${new Date().toLocaleTimeString()}</div>
            <div>${text}</div>
        `;
        messagesContainer.appendChild(msgDiv);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
        
        // Show notification if panel is closed
        const panel = document.getElementById('chatPanel');
        if (!panel.classList.contains('active')) {
            this.showNotification("Nouveau message", "Un message est arrivé sur le canal COM-SEC.", "info");
            document.getElementById('chatToggleBtn').classList.add('pulse');
            setTimeout(() => {
                document.getElementById('chatToggleBtn').classList.remove('pulse');
            }, 6000);
        }
    }

    addSystemMessage(text) {
        const messagesContainer = document.getElementById('chatMessages');
        if (!messagesContainer || messagesContainer.innerHTML.includes(text)) return;
        
        const msgDiv = document.createElement('div');
        msgDiv.style.textAlign = 'center';
        msgDiv.style.fontSize = '0.7rem';
        msgDiv.style.color = 'var(--primary)';
        msgDiv.style.margin = '10px 0';
        msgDiv.innerText = text;
        messagesContainer.appendChild(msgDiv);
    }

    // --- AUDIT LOGS METHODS ---
    logAction(action, details) {
        const timestamp = new Date().toLocaleString('fr-FR');
        const user = this.session.userName;
        const role = this.session.userRole;

        this.auditLogs.unshift({ timestamp, user, role, action, details });
        
        // Keep only last 50 logs to save space
        if (this.auditLogs.length > 50) this.auditLogs.pop();

        localStorage.setItem(`auditLogs_${this.agencyId}`, JSON.stringify(this.auditLogs));
        this.renderAuditLogs();
    }

    renderAuditLogs() {
        const container = document.getElementById('auditLogsContainer');
        if (!container) return;

        if (this.auditLogs.length === 0) {
            container.innerHTML = '<p style="color: var(--text-dim); text-align: center; font-size: 0.8rem; margin: 1rem 0;">Aucun événement enregistré.</p>';
            return;
        }

        container.innerHTML = this.auditLogs.map(log => `
            <div style="display: flex; gap: 1rem; border-bottom: 1px solid rgba(255,255,255,0.05); padding: 0.8rem 0; font-size: 0.75rem;">
                <div style="color: var(--primary); min-width: 140px;">${log.timestamp}</div>
                <div style="flex: 1;">
                    <strong style="color: var(--accent-yellow);">${log.action}</strong><br>
                    <span style="color: var(--text-dim);">${log.details}</span>
                </div>
                <div style="color: #666; font-family: monospace;">[${log.role}] ${log.user}</div>
            </div>
        `).join('');
    }

    clearAuditLogs() {
        if (confirm('ATTENTION : Voulez-vous vraiment purger le journal d\'audit ? Cette action est irréversible.')) {
            this.auditLogs = [];
            localStorage.setItem(`auditLogs_${this.agencyId}`, JSON.stringify(this.auditLogs));
            this.renderAuditLogs();
            this.logAction('Purge Système', 'Le journal d\'audit a été purgé manuellement');
        }
    }

    // --- LOCKDOWN MODE ---
    triggerLockdown() {
        const isLockdown = document.body.classList.contains('lockdown-mode');
        if (isLockdown) {
            // Deactivate
            if (confirm('Voulez-vous DÉSACTIVER l\'Alerte Rouge et lever le confinement ?')) {
                document.body.classList.remove('lockdown-mode');
                this.showNotification("Fin d'Alerte", "Confinement levé. Retour aux opérations normales.", "info");
                this.logAction('Fin Alerte Rouge', 'Levée du confinement par le commandement');
                
                // Remove incident blip
                const blip = document.getElementById('incidentBlip');
                if (blip) blip.style.display = 'none';

                if (this.socket) {
                    this.socket.emit('trigger_lockdown', {
                        agencyId: this.agencyId,
                        active: false,
                        sender: `Vous (${this.session.userRole})`
                    });
                }
            }
        } else {
            // Activate
            if (confirm('⚠️ ALERTE ROUGE : Voulez-vous déclencher le protocole de confinement maximal (Lockdown) ?')) {
                document.body.classList.add('lockdown-mode');
                this.showNotification("ALERTE ROUGE", "Confinement maximal activé. Toutes les unités sont en état d'alerte.", "danger");
                this.logAction('Déclenchement Alerte Rouge', 'Protocole de confinement maximal activé');
                
                // Show incident blip
                const blip = document.getElementById('incidentBlip');
                if (blip) blip.style.display = 'block';
                
                // Auto-message in Chat
                this.receiveChatMessage("⚠️ PROTOCOLE LOCKDOWN ACTIVÉ. VERROUILLAGE DES ACCÈS EN COURS...", "IA COMMANDEMENT");
                if (document.getElementById('chatPanel') && !document.getElementById('chatPanel').classList.contains('active')) {
                    this.toggleChat();
                }

                if (this.socket) {
                    this.socket.emit('trigger_lockdown', {
                        agencyId: this.agencyId,
                        active: true,
                        sender: `Vous (${this.session.userRole})`
                    });
                }
            }
        }
    }

    // --- TACTICAL MAP MODES ---
    toggleMapMode(mode) {
        const map = document.getElementById('tacticalMap');
        if (!map) return;
        
        map.classList.remove('map-night-mode', 'map-thermal-mode');
        
        if (this.currentMapMode === mode) {
            this.currentMapMode = 'default';
            this.showNotification("Radar Tactique", "Filtres désactivés. Retour au spectre standard.", "info");
        } else {
            this.currentMapMode = mode;
            map.classList.add(`map-${mode}-mode`);
            const modeName = mode === 'night' ? 'Vision Nocturne' : 'Vision Thermique';
            this.showNotification("Radar Tactique", `Filtre optique activé : ${modeName}`, "info");
            this.logAction('Modification Radar', `Passage en mode ${modeName}`);
        }
    }

    // --- CCTV IA SCAN ---
    simulateCCTVGlitch() {
        const feeds = document.querySelectorAll('.cctv-content');
        this.showNotification("Analyse IA", "Scan biométrique et détection d'armes en cours sur le flux CCTV...", "warning");
        
        feeds.forEach(feed => {
            if (!feed.classList.contains('noise')) {
                feed.innerText = "SCANNING...";
                feed.style.color = "var(--accent-yellow)";
            }
        });

        setTimeout(() => {
            if (feeds[0]) { feeds[0].innerText = "SÉCURISÉ (99%)"; feeds[0].style.color = "var(--primary)"; }
            if (feeds[1]) { feeds[1].innerText = "MENACE DÉTECTÉE (87%)"; feeds[1].style.color = "var(--emergency-red)"; feeds[1].classList.add('noise'); }
            if (feeds[2]) { feeds[2].innerText = "SÉCURISÉ (100%)"; feeds[2].style.color = "var(--primary)"; }
            this.logAction('Scan CCTV', 'Analyse IA terminée. Menace identifiée sur CAM-02.');
            this.showNotification("Analyse IA Terminée", "Anomalie confirmée sur le secteur Parking Sud (CAM-02).", "danger");
        }, 3000);
    }

    // --- BIOMETRIC SCANNER ---
    simulateBiometricScan() {
        const scanLine = document.getElementById('scanLine');
        const status = document.getElementById('scanStatus');
        
        if (!scanLine || !status) return;

        scanLine.classList.add('active');
        status.innerText = "Analyse des empreintes et de la rétine en cours...";
        status.className = "";
        status.style.color = "var(--accent-yellow)";

        setTimeout(() => {
            scanLine.classList.remove('active');
            
            // Randomly grant or deny access
            const isGranted = Math.random() > 0.3;
            
            if (isGranted) {
                status.innerText = "ACCÈS AUTORISÉ : AGENT IDENTIFIÉ";
                status.className = "access-granted";
                this.logAction('Contrôle Accès', "Validation biométrique réussie. Accès Zone Sécurisée accordé.");
                this.showNotification("Sécurité", "Authentification biométrique réussie.", "info");
            } else {
                status.innerText = "ACCÈS REFUSÉ : EMPREINTE NON RECONNUE";
                status.className = "access-denied";
                this.logAction('Contrôle Accès', "Échec de validation biométrique. Accès refusé.");
                this.showNotification("Alerte Sécurité", "Tentative d'intrusion détectée au sas de sécurité.", "warning");
            }
        }, 4000);
    }
}

// UI Helpers
function showView(viewName, element = null) {
    document.querySelectorAll('.view').forEach(v => v.style.display = 'none');
    
    const targetView = document.getElementById(`view-${viewName}`);
    if (targetView) targetView.style.display = 'block';
    
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    
    if (element) {
        element.classList.add('active');
    } else {
        // Fallback for initial load
        const firstLink = document.querySelector('.nav-link');
        if (firstLink) firstLink.classList.add('active');
    }
}

const modal = document.getElementById('memberModal');
function openMemberModal() { modal.style.display = 'flex'; }
function closeMemberModal() { modal.style.display = 'none'; }

window.onclick = (e) => { if (e.target == modal) closeMemberModal(); }

// Init
const agency = new AgencySystem();
window.agency = agency;
