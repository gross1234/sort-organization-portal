// =============================================
// SORT ORGANIZER PORTAL — ANALYTICS
// =============================================
(function() {

    var charts = {};
    var currentRange = '30';

    async function loadAnalytics() {
        var container = document.getElementById('stats-charts-grid');
        if (!container) return;

        try {
            var rangeDate = getDateRange();

            // Fetch all data in parallel
            var results = await Promise.all([
                // All events for this org
                App.db.from('events')
                    .select('id, title, date, start_time, category, attendee_count, capacity, created_at')
                    .eq('organizer_id', App.currentOrg.id),
                // All attendees for this org's events
                App.db.from('event_attendees')
                    .select('user_id, event_id, joined_at, events!inner(organizer_id)')
                    .eq('events.organizer_id', App.currentOrg.id),
                // Followers
                App.db.from('organization_followers')
                    .select('id, created_at')
                    .eq('organization_id', App.currentOrg.id),
            ]);

            var allEvents = results[0].data || [];
            var allAttendees = results[1].data || [];
            var allFollowers = results[2].data || [];

            // Filter events by date range
            var filteredEvents = rangeDate
                ? allEvents.filter(function(e) { return e.date >= rangeDate; })
                : allEvents;

            var filteredAttendees = rangeDate
                ? allAttendees.filter(function(a) { return a.joined_at >= rangeDate; })
                : allAttendees;

            renderScoreCard(filteredEvents, filteredAttendees, allFollowers);
            renderAttendanceRate(filteredEvents);
            renderRepeatRate(allAttendees, allEvents);
            renderGrowthTrends(allAttendees);
            renderCategoryBreakdown(filteredEvents);
            renderTopEvents(filteredEvents);
            renderFollowerGrowth(allFollowers);
            renderHeatmap(filteredEvents);

        } catch (err) {
            console.error('Analytics error:', err);
            App.showToast('Error loading analytics: ' + err.message, 'error');
        }
    }

    function getDateRange() {
        if (currentRange === 'all') return null;
        var d = new Date();
        d.setDate(d.getDate() - parseInt(currentRange));
        return d.toISOString().split('T')[0];
    }

    function setDateRange(range) {
        currentRange = range;
        document.querySelectorAll('.stats-range-btn').forEach(function(btn) {
            btn.classList.toggle('active', btn.dataset.range === range);
        });
        loadAnalytics();
    }

    // =============================================
    // COMMUNITY ACTIVATION SCORE
    // =============================================
    function renderScoreCard(events, attendees, followers) {
        var totalCapacity = events.reduce(function(s, e) { return s + (e.capacity || 50); }, 0);
        var totalAttendees = events.reduce(function(s, e) { return s + (e.attendee_count || 0); }, 0);
        var attendanceRate = totalCapacity > 0 ? (totalAttendees / totalCapacity * 100) : 0;

        // Repeat rate
        var userEventCounts = {};
        attendees.forEach(function(a) {
            userEventCounts[a.user_id] = (userEventCounts[a.user_id] || 0) + 1;
        });
        var uniqueUsers = Object.keys(userEventCounts).length;
        var repeatUsers = Object.values(userEventCounts).filter(function(c) { return c >= 2; }).length;
        var repeatRate = uniqueUsers > 0 ? (repeatUsers / uniqueUsers * 100) : 0;

        // Composite score (0-100)
        var eventsScore = Math.min(events.length * 5, 30); // Up to 30 points
        var attendanceScore = Math.min(attendanceRate * 0.4, 30); // Up to 30 points
        var repeatScore = Math.min(repeatRate * 0.3, 20); // Up to 20 points
        var followerScore = Math.min(followers.length * 0.5, 20); // Up to 20 points
        var score = Math.round(eventsScore + attendanceScore + repeatScore + followerScore);

        document.getElementById('stat-score').textContent = score;
        document.getElementById('stat-score-label').textContent = score >= 70 ? 'Excellent' : score >= 40 ? 'Growing' : 'Getting Started';
        document.getElementById('stat-score').style.color = score >= 70 ? '#4CAF50' : score >= 40 ? '#F59E0B' : '#EF4444';

        document.getElementById('stat-attendance-rate').textContent = attendanceRate.toFixed(0) + '%';
        document.getElementById('stat-repeat-rate').textContent = repeatRate.toFixed(0) + '%';
        document.getElementById('stat-unique-attendees').textContent = uniqueUsers;
        document.getElementById('stat-total-events-count').textContent = events.length;
    }

    // =============================================
    // ATTENDANCE RATE DOUGHNUT
    // =============================================
    function renderAttendanceRate(events) {
        var totalCap = events.reduce(function(s, e) { return s + (e.capacity || 50); }, 0);
        var totalAtt = events.reduce(function(s, e) { return s + (e.attendee_count || 0); }, 0);
        var filled = totalCap > 0 ? Math.round(totalAtt / totalCap * 100) : 0;

        destroyChart('attendanceChart');
        var ctx = document.getElementById('attendanceChart');
        if (!ctx) return;

        charts.attendanceChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Filled', 'Available'],
                datasets: [{
                    data: [filled, 100 - filled],
                    backgroundColor: ['#2196F3', '#E2E8F0'],
                    borderWidth: 0,
                }]
            },
            options: {
                cutout: '70%',
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: true },
                },
                responsive: true,
                maintainAspectRatio: true,
            }
        });
    }

    // =============================================
    // REPEAT ATTENDEE (stat card — no chart needed)
    // =============================================
    function renderRepeatRate(allAttendees, allEvents) {
        // Already handled in scoreCard
    }

    // =============================================
    // GROWTH TRENDS LINE CHART
    // =============================================
    function renderGrowthTrends(attendees) {
        // Group by week
        var weeks = {};
        var now = new Date();
        for (var i = 11; i >= 0; i--) {
            var d = new Date(now);
            d.setDate(d.getDate() - (i * 7));
            var weekKey = d.toISOString().split('T')[0];
            weeks[weekKey] = 0;
        }

        attendees.forEach(function(a) {
            if (!a.joined_at) return;
            var jDate = new Date(a.joined_at);
            // Find closest week bucket
            var bestKey = null;
            var bestDiff = Infinity;
            Object.keys(weeks).forEach(function(key) {
                var wDate = new Date(key + 'T00:00:00');
                var diff = Math.abs(jDate - wDate);
                if (diff < bestDiff && jDate >= wDate) {
                    bestDiff = diff;
                    bestKey = key;
                }
            });
            if (bestKey) weeks[bestKey]++;
        });

        destroyChart('growthChart');
        var ctx = document.getElementById('growthChart');
        if (!ctx) return;

        var labels = Object.keys(weeks).map(function(k) {
            return new Date(k + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        });

        charts.growthChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: 'New Attendees',
                    data: Object.values(weeks),
                    borderColor: '#2196F3',
                    backgroundColor: 'rgba(33, 150, 243, 0.1)',
                    fill: true,
                    tension: 0.3,
                    pointRadius: 4,
                    pointBackgroundColor: '#2196F3',
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    y: { beginAtZero: true, ticks: { stepSize: 1 } },
                }
            }
        });
    }

    // =============================================
    // CATEGORY BREAKDOWN PIE
    // =============================================
    function renderCategoryBreakdown(events) {
        var catCounts = {};
        events.forEach(function(e) {
            var cat = App.formatCategory(e.category) || 'Other';
            catCounts[cat] = (catCounts[cat] || 0) + (e.attendee_count || 0);
        });

        var labels = Object.keys(catCounts);
        var data = Object.values(catCounts);
        var colors = ['#2196F3', '#E53935', '#F59E0B', '#4CAF50', '#9C27B0', '#FF9800', '#00BCD4', '#795548'];

        destroyChart('categoryChart');
        var ctx = document.getElementById('categoryChart');
        if (!ctx) return;

        charts.categoryChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: colors.slice(0, labels.length),
                    borderWidth: 2,
                    borderColor: '#FFFFFF',
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                plugins: {
                    legend: { position: 'bottom', labels: { padding: 12, font: { size: 12 } } },
                }
            }
        });
    }

    // =============================================
    // TOP EVENTS BAR
    // =============================================
    function renderTopEvents(events) {
        var sorted = events.slice().sort(function(a, b) {
            return (b.attendee_count || 0) - (a.attendee_count || 0);
        }).slice(0, 10);

        destroyChart('topEventsChart');
        var ctx = document.getElementById('topEventsChart');
        if (!ctx) return;

        charts.topEventsChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: sorted.map(function(e) {
                    return e.title.length > 25 ? e.title.substring(0, 25) + '...' : e.title;
                }),
                datasets: [{
                    label: 'Attendees',
                    data: sorted.map(function(e) { return e.attendee_count || 0; }),
                    backgroundColor: '#2196F3',
                    borderRadius: 6,
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    x: { beginAtZero: true, ticks: { stepSize: 1 } },
                }
            }
        });
    }

    // =============================================
    // FOLLOWER GROWTH LINE
    // =============================================
    function renderFollowerGrowth(followers) {
        if (followers.length === 0) {
            destroyChart('followerChart');
            return;
        }

        // Sort by date
        var sorted = followers.slice().sort(function(a, b) {
            return new Date(a.created_at) - new Date(b.created_at);
        });

        // Cumulative count per day
        var dayCounts = {};
        var cumulative = 0;
        sorted.forEach(function(f) {
            var day = f.created_at.split('T')[0];
            cumulative++;
            dayCounts[day] = cumulative;
        });

        var labels = Object.keys(dayCounts);
        var data = Object.values(dayCounts);

        destroyChart('followerChart');
        var ctx = document.getElementById('followerChart');
        if (!ctx) return;

        charts.followerChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels.map(function(d) {
                    return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                }),
                datasets: [{
                    label: 'Followers',
                    data: data,
                    borderColor: '#E53935',
                    backgroundColor: 'rgba(229, 57, 53, 0.1)',
                    fill: true,
                    tension: 0.3,
                    pointRadius: 3,
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    y: { beginAtZero: true },
                }
            }
        });
    }

    // =============================================
    // DAY/TIME HEATMAP
    // =============================================
    function renderHeatmap(events) {
        var grid = document.getElementById('heatmap-grid');
        if (!grid) return;

        // Build a 7x24 heatmap (day x hour)
        var heatData = {};
        var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

        events.forEach(function(e) {
            if (!e.start_time) return;
            var day = new Date(e.date + 'T00:00:00').getDay();
            var hour = parseInt(e.start_time.split(':')[0]);
            var key = day + '_' + hour;
            if (!heatData[key]) heatData[key] = { count: 0, attendees: 0 };
            heatData[key].count++;
            heatData[key].attendees += (e.attendee_count || 0);
        });

        // Find max for color scaling
        var maxAttendees = 0;
        Object.values(heatData).forEach(function(d) {
            if (d.attendees > maxAttendees) maxAttendees = d.attendees;
        });

        // Render as a simple grid (hours 6 AM - 10 PM)
        var html = '<div style="display:grid;grid-template-columns:50px repeat(17,1fr);gap:2px;font-size:11px">';

        // Header
        html += '<div></div>';
        for (var h = 6; h <= 22; h++) {
            html += '<div style="text-align:center;color:var(--gray-400);padding:2px">' +
                (h <= 12 ? h + (h < 12 ? 'a' : 'p') : (h - 12) + 'p') + '</div>';
        }

        // Rows
        for (var d = 0; d < 7; d++) {
            html += '<div style="text-align:right;padding:4px 6px;color:var(--gray-500);font-weight:500">' + days[d] + '</div>';
            for (var h2 = 6; h2 <= 22; h2++) {
                var key2 = d + '_' + h2;
                var cell = heatData[key2];
                var intensity = 0;
                var title = 'No events';
                if (cell && maxAttendees > 0) {
                    intensity = cell.attendees / maxAttendees;
                    title = cell.count + ' event(s), ' + cell.attendees + ' attendees';
                }
                var bg = intensity === 0 ? 'var(--gray-100)' :
                    'rgba(33, 150, 243, ' + (0.15 + intensity * 0.85) + ')';
                var textColor = intensity > 0.5 ? 'white' : 'var(--gray-500)';
                html += '<div style="background:' + bg + ';border-radius:3px;padding:4px;text-align:center;color:' + textColor + ';cursor:default" title="' + title + '">' +
                    (cell ? cell.count : '') + '</div>';
            }
        }
        html += '</div>';
        grid.innerHTML = html;
    }

    // =============================================
    // CHART HELPERS
    // =============================================
    function destroyChart(name) {
        if (charts[name]) {
            charts[name].destroy();
            charts[name] = null;
        }
    }

    // Register module
    App.modules.stats = {
        init: function() {},
        onEnter: function() { loadAnalytics(); },
        onLeave: function() {}
    };

    window.setDateRange = setDateRange;

})();
