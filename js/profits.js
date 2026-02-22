// =============================================
// SORT ORGANIZER PORTAL — REVENUE / PROFITS
// =============================================
(function() {

    var revenueByEventChart = null;
    var revenueTrendChart = null;

    function destroyCharts() {
        if (revenueByEventChart) { revenueByEventChart.destroy(); revenueByEventChart = null; }
        if (revenueTrendChart) { revenueTrendChart.destroy(); revenueTrendChart = null; }
    }

    async function loadRevenue() {
        var container = document.getElementById('profits-content');
        if (!container) return;

        // Check if Stripe is connected
        if (!App.currentOrg.stripe_account_id || !App.currentOrg.stripe_onboarding_complete) {
            showStripeSetup();
            return;
        }

        showRevenueDashboard();
    }

    // =============================================
    // STRIPE SETUP (NOT YET CONNECTED)
    // =============================================
    function showStripeSetup() {
        var content = document.getElementById('profits-content');
        content.innerHTML =
            '<div style="text-align:center;padding:60px 20px;max-width:500px;margin:0 auto">' +
            '<div style="width:80px;height:80px;border-radius:20px;background:var(--blue-light);display:flex;align-items:center;justify-content:center;margin:0 auto 24px">' +
            '<svg width="40" height="40" fill="none" stroke="var(--blue)" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/></svg>' +
            '</div>' +
            '<h2 style="font-size:22px;font-weight:700;margin-bottom:8px">Connect Stripe to Accept Payments</h2>' +
            '<p style="color:var(--gray-500);font-size:14px;line-height:1.6;margin-bottom:32px">' +
            'Set up Stripe to accept payments for your events, track revenue, and receive payouts directly to your bank account.' +
            '</p>' +
            '<button class="btn btn-primary" onclick="startStripeOnboarding()" id="stripe-connect-btn" style="padding:14px 28px;font-size:15px">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" style="margin-right:8px"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>' +
            'Connect Stripe Account' +
            '</button>' +
            '<div style="margin-top:20px;display:flex;gap:24px;justify-content:center;font-size:13px;color:var(--gray-400)">' +
            '<span>🔒 Secure</span>' +
            '<span>💳 Accept Cards</span>' +
            '<span>🏦 Direct Payouts</span>' +
            '</div>' +

            // If partially connected
            (App.currentOrg.stripe_account_id && !App.currentOrg.stripe_onboarding_complete ?
                '<div style="margin-top:24px;padding:12px 16px;background:var(--orange-light);border-radius:8px;font-size:13px;color:var(--orange)">' +
                '⚠️ Stripe account created but onboarding incomplete. Click above to continue setup.' +
                '</div>' : '') +
            '</div>';
    }

    async function startStripeOnboarding() {
        var btn = document.getElementById('stripe-connect-btn');
        btn.disabled = true;
        btn.innerHTML = 'Setting up...';

        try {
            // Call Supabase Edge Function
            var result = await App.db.functions.invoke('stripe-connect-onboard', {
                body: {
                    organization_id: App.currentOrg.id,
                    organization_name: App.currentOrg.name,
                    organization_email: App.currentOrg.email || App.currentUser.email,
                    return_url: window.location.href,
                }
            });

            if (result.error) throw result.error;

            var data = result.data;
            if (data && data.url) {
                // Open Stripe onboarding in new tab
                window.open(data.url, '_blank');
                App.showToast('Complete Stripe setup in the new tab, then refresh this page', 'success');

                // Update local state
                if (data.stripe_account_id) {
                    App.currentOrg.stripe_account_id = data.stripe_account_id;
                }
            } else {
                throw new Error('No onboarding URL returned');
            }
        } catch (err) {
            console.error('Stripe onboarding error:', err);
            App.showToast('Error: ' + err.message + '. Make sure the Stripe edge function is deployed.', 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = 'Connect Stripe Account';
        }
    }

    // =============================================
    // REVENUE DASHBOARD (STRIPE CONNECTED)
    // =============================================
    async function showRevenueDashboard() {
        var content = document.getElementById('profits-content');

        try {
            // Fetch payment data
            var result = await App.db.from('payments')
                .select('id, event_id, amount, status, created_at, events!inner(title)')
                .eq('organization_id', App.currentOrg.id)
                .order('created_at', { ascending: false });

            if (result.error) throw result.error;
            var payments = result.data || [];

            var succeeded = payments.filter(function(p) { return p.status === 'succeeded'; });
            var totalRevenue = succeeded.reduce(function(sum, p) { return sum + parseFloat(p.amount); }, 0);

            // This month vs last month
            var now = new Date();
            var thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
            var lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
            var lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0).toISOString();

            var thisMonthRevenue = succeeded
                .filter(function(p) { return p.created_at >= thisMonthStart; })
                .reduce(function(s, p) { return s + parseFloat(p.amount); }, 0);

            var lastMonthRevenue = succeeded
                .filter(function(p) { return p.created_at >= lastMonthStart && p.created_at <= lastMonthEnd; })
                .reduce(function(s, p) { return s + parseFloat(p.amount); }, 0);

            var changePercent = lastMonthRevenue > 0
                ? Math.round((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue * 100)
                : (thisMonthRevenue > 0 ? 100 : 0);

            // Revenue by event
            var eventRevenue = {};
            succeeded.forEach(function(p) {
                var eventTitle = (p.events && p.events.title) || 'Unknown';
                eventRevenue[eventTitle] = (eventRevenue[eventTitle] || 0) + parseFloat(p.amount);
            });

            content.innerHTML =
                // Stats row
                '<div class="stats" style="grid-template-columns:repeat(3,1fr);margin-bottom:24px">' +
                '<div class="stat-card">' +
                '<div class="icon green"><svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg></div>' +
                '<div class="number" style="color:var(--green)">$' + totalRevenue.toFixed(2) + '</div>' +
                '<div class="label">Total Revenue</div>' +
                '</div>' +
                '<div class="stat-card">' +
                '<div class="icon blue"><svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6"/></svg></div>' +
                '<div class="number">$' + thisMonthRevenue.toFixed(2) + '</div>' +
                '<div class="label">This Month ' +
                (changePercent !== 0 ? '<span style="color:' + (changePercent > 0 ? '#4CAF50' : '#EF4444') + ';font-size:12px">' + (changePercent > 0 ? '+' : '') + changePercent + '%</span>' : '') +
                '</div>' +
                '</div>' +
                '<div class="stat-card">' +
                '<div class="icon orange"><svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg></div>' +
                '<div class="number">' + succeeded.length + '</div>' +
                '<div class="label">Transactions</div>' +
                '</div>' +
                '</div>' +

                // Charts row
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:24px">' +
                '<div class="card"><div class="card-header"><h3>Revenue by Event</h3></div>' +
                '<div class="card-body" style="height:250px"><canvas id="revenueByEventChart"></canvas></div></div>' +
                '<div class="card"><div class="card-header"><h3>Revenue Trend</h3></div>' +
                '<div class="card-body" style="height:250px"><canvas id="revenueTrendChart"></canvas></div></div>' +
                '</div>' +

                // Payment History table
                '<div class="card">' +
                '<div class="card-header"><h3>Payment History</h3></div>' +
                '<table>' +
                '<thead><tr><th>Date</th><th>Event</th><th>Amount</th><th>Status</th></tr></thead>' +
                '<tbody id="payments-table-body">' +
                (payments.length === 0 ? '<tr><td colspan="4" class="empty-row">No payments yet</td></tr>' :
                    payments.slice(0, 50).map(function(p) {
                        var statusColor = p.status === 'succeeded' ? '#4CAF50' : p.status === 'pending' ? '#F59E0B' : '#EF4444';
                        var statusBg = p.status === 'succeeded' ? '#E8F5E9' : p.status === 'pending' ? '#FFFBEB' : '#FEF2F2';
                        return '<tr>' +
                            '<td>' + new Date(p.created_at).toLocaleDateString() + '</td>' +
                            '<td>' + App.escHtml((p.events && p.events.title) || 'Unknown') + '</td>' +
                            '<td style="font-weight:600">$' + parseFloat(p.amount).toFixed(2) + '</td>' +
                            '<td><span class="tag" style="background:' + statusBg + ';color:' + statusColor + '">' + p.status + '</span></td>' +
                            '</tr>';
                    }).join('')) +
                '</tbody></table></div>';

            // Render charts
            renderRevenueByEventChart(eventRevenue);
            renderRevenueTrendChart(succeeded);

        } catch (err) {
            console.error('Revenue dashboard error:', err);
            content.innerHTML = '<div style="text-align:center;padding:40px;color:var(--red)">Error loading revenue data: ' + App.escHtml(err.message) + '</div>';
        }
    }

    function renderRevenueByEventChart(eventRevenue) {
        var ctx = document.getElementById('revenueByEventChart');
        if (!ctx) return;

        var labels = Object.keys(eventRevenue).map(function(l) {
            return l.length > 20 ? l.substring(0, 20) + '...' : l;
        });
        var data = Object.values(eventRevenue);
        var colors = ['#2196F3', '#E53935', '#F59E0B', '#4CAF50', '#9C27B0', '#FF9800', '#00BCD4', '#795548'];

        destroyCharts();

        revenueByEventChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Revenue ($)',
                    data: data,
                    backgroundColor: colors.slice(0, labels.length),
                    borderRadius: 6,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: { y: { beginAtZero: true, ticks: { callback: function(v) { return '$' + v; } } } }
            }
        });
    }

    function renderRevenueTrendChart(payments) {
        var ctx = document.getElementById('revenueTrendChart');
        if (!ctx) return;

        // Group by week
        var weeklyRevenue = {};
        payments.forEach(function(p) {
            var d = new Date(p.created_at);
            var weekStart = new Date(d);
            weekStart.setDate(weekStart.getDate() - weekStart.getDay());
            var key = weekStart.toISOString().split('T')[0];
            weeklyRevenue[key] = (weeklyRevenue[key] || 0) + parseFloat(p.amount);
        });

        var sorted = Object.entries(weeklyRevenue).sort(function(a, b) { return a[0].localeCompare(b[0]); });
        var labels = sorted.map(function(e) {
            return new Date(e[0] + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        });

        revenueTrendChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Revenue ($)',
                    data: sorted.map(function(e) { return e[1]; }),
                    borderColor: '#4CAF50',
                    backgroundColor: 'rgba(76, 175, 80, 0.1)',
                    fill: true,
                    tension: 0.3,
                    pointRadius: 4,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: { y: { beginAtZero: true, ticks: { callback: function(v) { return '$' + v; } } } }
            }
        });
    }

    // Register module
    App.modules.profits = {
        init: function() {},
        onEnter: function() { loadRevenue(); },
        onLeave: function() { destroyCharts(); }
    };

    window.startStripeOnboarding = startStripeOnboarding;

})();
