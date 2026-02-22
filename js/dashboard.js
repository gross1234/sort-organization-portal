// =============================================
// SORT ORGANIZER PORTAL — DASHBOARD
// =============================================
(function() {

    async function loadDashboard() {
        await Promise.all([loadStats(), loadDashboardEvents()]);
    }

    async function loadStats() {
        try {
            var today = new Date().toISOString().split('T')[0];

            var results = await Promise.all([
                App.db.from('events').select('id, attendee_count').eq('organizer_id', App.currentOrg.id),
                App.db.from('events').select('id').eq('organizer_id', App.currentOrg.id).gte('date', today),
            ]);

            var allEvents = results[0].data;
            var upcomingEvents = results[1].data;

            var totalAttendees = (allEvents || []).reduce(function(sum, e) {
                return sum + (e.attendee_count || 0);
            }, 0);

            document.getElementById('stat-total-events').textContent = allEvents ? allEvents.length : 0;
            document.getElementById('stat-upcoming').textContent = upcomingEvents ? upcomingEvents.length : 0;
            document.getElementById('stat-attendees').textContent = totalAttendees;
            document.getElementById('stat-followers').textContent = App.currentOrg.follower_count || 0;
        } catch (err) {
            console.error('Stats error:', err);
        }
    }

    async function loadDashboardEvents() {
        try {
            var result = await App.db.from('events')
                .select('*')
                .eq('organizer_id', App.currentOrg.id)
                .order('date', { ascending: false })
                .limit(5);

            var data = result.data;
            var tbody = document.getElementById('dashboard-events');
            if (!data || !data.length) {
                tbody.innerHTML = '<tr><td colspan="5" class="empty-row">No events yet. Create your first event to get started!</td></tr>';
                return;
            }

            tbody.innerHTML = data.map(function(e) {
                var isPast = new Date(e.date) < new Date().setHours(0,0,0,0);
                return '<tr style="' + (isPast ? 'opacity:0.5' : '') + '">' +
                    '<td><strong>' + App.escHtml(e.title) + '</strong>' +
                    (e.category ? '<br><span class="tag tag-blue" style="margin-top:2px">' + App.escHtml(App.formatCategory(e.category)) + '</span>' : '') +
                    '</td>' +
                    '<td>' + App.formatDate(e.date) + '<br><span style="font-size:12px;color:var(--gray-500)">' + App.escHtml(e.time || '') + '</span></td>' +
                    '<td>' + App.escHtml(e.location || '-') + '</td>' +
                    '<td><span class="tag tag-orange">' + (e.attendee_count || 0) + ' / ' + (e.capacity || '-') + '</span></td>' +
                    '<td>' +
                    '<button class="btn btn-secondary btn-sm" onclick="editEvent(\'' + e.id + '\')">Edit</button> ' +
                    '<button class="btn btn-danger btn-sm" onclick="deleteEvent(\'' + e.id + '\', \'' + App.escAttr(e.title) + '\')">Delete</button>' +
                    '</td></tr>';
            }).join('');
        } catch (err) {
            console.error('Dashboard events error:', err);
        }
    }

    // Register module
    App.modules.dashboard = {
        init: function() {},
        onEnter: function() { loadDashboard(); },
        onLeave: function() {}
    };

    // Export for use by other modules
    App.loadDashboard = loadDashboard;

})();
