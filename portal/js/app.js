// =============================================
// SORT ORGANIZER PORTAL — APP (Auth, Nav, Core)
// =============================================
(function() {

    // =============================================
    // VIEW MANAGEMENT
    // =============================================
    function showView(viewId) {
        ['view-loading', 'view-login', 'view-onboarding', 'view-app'].forEach(id => {
            document.getElementById(id).classList.remove('active');
        });
        document.getElementById(viewId).classList.add('active');
    }

    // =============================================
    // TOAST
    // =============================================
    function showToast(msg, type) {
        type = type || '';
        const toast = document.getElementById('toast');
        toast.textContent = msg;
        toast.className = 'toast show ' + type;
        setTimeout(function() { toast.className = 'toast'; }, 3500);
    }

    // =============================================
    // MODAL HELPERS
    // =============================================
    function showModal(id) {
        document.getElementById(id).classList.add('active');
    }

    function closeModal(id) {
        document.getElementById(id).classList.remove('active');
    }

    document.querySelectorAll('.modal-overlay').forEach(function(m) {
        m.addEventListener('click', function(e) {
            if (e.target === m) closeModal(m.id);
        });
    });

    // =============================================
    // SPA NAVIGATION WITH MODULE LIFECYCLE
    // =============================================
    let currentPage = 'dashboard';

    function navigate(page) {
        // Call onLeave on current module
        if (App.modules[currentPage] && App.modules[currentPage].onLeave) {
            App.modules[currentPage].onLeave();
        }

        // Update nav + page visibility
        document.querySelectorAll('.nav-item[data-page]').forEach(function(n) {
            n.classList.remove('active');
        });
        document.querySelectorAll('.page').forEach(function(p) {
            p.classList.remove('active');
        });

        var navItem = document.querySelector('.nav-item[data-page="' + page + '"]');
        if (navItem) navItem.classList.add('active');

        var pageEl = document.getElementById('page-' + page);
        if (pageEl) pageEl.classList.add('active');

        currentPage = page;

        // Call onEnter on new module
        if (App.modules[page] && App.modules[page].onEnter) {
            App.modules[page].onEnter();
        }
    }

    // Sidebar nav click handlers
    document.querySelectorAll('.nav-item[data-page]').forEach(function(item) {
        item.addEventListener('click', function() {
            navigate(item.dataset.page);
        });
    });

    // =============================================
    // AUTH
    // =============================================
    async function signInWithGoogle() {
        var result = await App.db.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.href.split('#')[0].split('?')[0]
            }
        });
        if (result.error) {
            showToast('Sign-in failed: ' + result.error.message, 'error');
        }
    }

    async function signOut() {
        // Call onLeave on all modules
        Object.keys(App.modules).forEach(function(key) {
            if (App.modules[key].onLeave) App.modules[key].onLeave();
        });

        await App.db.auth.signOut();
        App.currentUser = null;
        App.currentOrg = null;
        showView('view-login');
        showToast('Signed out successfully');
    }

    async function checkAuth() {
        var result = await App.db.auth.getSession();
        var session = result.data.session;
        if (session && session.user) {
            App.currentUser = session.user;
            await checkOrganization();
        } else {
            showView('view-login');
        }
    }

    async function checkOrganization() {
        console.log('checkOrganization called for:', App.currentUser.email);
        showView('view-loading');
        await new Promise(function(r) { setTimeout(r, 500); });

        try {
            var queryPromise = App.db.from('organizations')
                .select('*')
                .eq('email', App.currentUser.email)
                .limit(1);

            var timeoutPromise = new Promise(function(_, reject) {
                setTimeout(function() { reject(new Error('Query timed out after 8s')); }, 8000);
            });

            var result = await Promise.race([queryPromise, timeoutPromise]);
            var orgs = result.data;
            var error = result.error;

            if (!error && orgs && orgs.length > 0) {
                App.currentOrg = orgs[0];
                console.log('Found org:', App.currentOrg.name);
                enterApp();
                return;
            }

            if (error) {
                console.warn('Org lookup error:', error.message);
            }
        } catch (err) {
            console.warn('Org lookup exception:', err.message);
        }

        console.log('No org found, showing onboarding');
        showView('view-onboarding');
    }

    // =============================================
    // ONBOARDING
    // =============================================
    async function createOrganization(e) {
        e.preventDefault();
        var btn = document.getElementById('setup-submit-btn');
        btn.disabled = true;
        btn.textContent = 'Creating...';

        try {
            var data = {
                name: document.getElementById('setup-org-name').value.trim(),
                description: document.getElementById('setup-org-desc').value.trim() || null,
                category: document.getElementById('setup-org-category').value || null,
                phone: document.getElementById('setup-org-phone').value.trim() || null,
                website: document.getElementById('setup-org-website').value.trim() || null,
                location: document.getElementById('setup-org-location').value.trim() || null,
                image_url: document.getElementById('setup-org-image').value.trim() || null,
                email: App.currentUser.email,
                follower_count: 0,
            };

            var insertResult = await App.db.from('organizations').insert(data);
            if (insertResult.error) throw insertResult.error;

            var fetchResult = await App.db.from('organizations')
                .select('*')
                .eq('email', App.currentUser.email);

            if (fetchResult.error) throw fetchResult.error;
            if (!fetchResult.data || fetchResult.data.length === 0) throw new Error('Organization created but could not be retrieved');

            App.currentOrg = fetchResult.data[0];
            showToast('Organization created!', 'success');
            enterApp();
        } catch (err) {
            console.error('Create org error:', err);
            showToast('Error creating organization: ' + err.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Create Organization';
        }
    }

    // =============================================
    // ENTER APP
    // =============================================
    function enterApp() {
        showView('view-app');
        updateSidebar();

        // Initialize all registered modules
        Object.keys(App.modules).forEach(function(key) {
            if (App.modules[key].init) App.modules[key].init();
        });

        // Activate dashboard
        navigate('dashboard');
    }

    function updateSidebar() {
        if (!App.currentOrg) return;
        var avatar = document.getElementById('sidebar-avatar');
        if (App.currentOrg.image_url) {
            avatar.innerHTML = '<img src="' + App.escHtml(App.currentOrg.image_url) + '" alt="' + App.escHtml(App.currentOrg.name) + '">';
        } else {
            avatar.textContent = App.currentOrg.name.charAt(0).toUpperCase();
        }
        document.getElementById('sidebar-org-name').textContent = App.currentOrg.name;
        document.getElementById('sidebar-user-email').textContent = App.currentUser.email || '';
        document.getElementById('dashboard-welcome').textContent = 'Welcome back, ' + App.currentOrg.name;
    }

    // =============================================
    // AUTH STATE LISTENER
    // =============================================
    var authResolved = false;

    App.db.auth.onAuthStateChange(async function(event, session) {
        console.log('Auth event:', event);
        if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
            if (session && session.user && !App.currentOrg) {
                App.currentUser = session.user;
                authResolved = true;
                await checkOrganization();
            } else if (!session) {
                authResolved = true;
                showView('view-login');
            }
        } else if (event === 'SIGNED_OUT') {
            App.currentUser = null;
            App.currentOrg = null;
            showView('view-login');
        }
    });

    // Fallback: if auth doesn't resolve in 3 seconds, show login
    setTimeout(function() {
        if (!authResolved) {
            showView('view-login');
        }
    }, 3000);

    // =============================================
    // EXPORT TO APP NAMESPACE
    // =============================================
    App.showView = showView;
    App.showToast = showToast;
    App.showModal = showModal;
    App.closeModal = closeModal;
    App.navigate = navigate;
    App.updateSidebar = updateSidebar;

    // Global functions needed by onclick handlers in HTML
    window.signInWithGoogle = signInWithGoogle;
    window.signOut = signOut;
    window.createOrganization = createOrganization;
    window.closeModal = closeModal;

})();
