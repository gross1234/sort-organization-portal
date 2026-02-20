// =============================================
// SORT ORGANIZER PORTAL — TICKETS & CHECK-IN
// =============================================
(function() {

    var selectedEventId = null;
    var attendeeData = [];
    var scanner = null;
    var currentFilter = 'all';

    // =============================================
    // EVENT SELECTOR
    // =============================================
    async function loadEventSelector() {
        var select = document.getElementById('ticket-event-select');
        if (!select) return;

        var today = new Date().toISOString().split('T')[0];
        var result = await App.db.from('events')
            .select('id, title, date, time, attendee_count, capacity')
            .eq('organizer_id', App.currentOrg.id)
            .gte('date', today)
            .order('date', { ascending: true });

        var events = result.data || [];
        select.innerHTML = '<option value="">Select an event...</option>' +
            events.map(function(e) {
                return '<option value="' + e.id + '">' +
                    App.escHtml(e.title) + ' (' + App.formatDate(e.date) + ') — ' +
                    (e.attendee_count || 0) + '/' + (e.capacity || '?') +
                    '</option>';
            }).join('');
    }

    async function onEventSelect() {
        var select = document.getElementById('ticket-event-select');
        selectedEventId = select.value;
        if (!selectedEventId) {
            document.getElementById('ticket-attendee-section').style.display = 'none';
            return;
        }
        document.getElementById('ticket-attendee-section').style.display = 'block';
        await loadAttendees();
    }

    // =============================================
    // ATTENDEE LIST
    // =============================================
    async function loadAttendees() {
        if (!selectedEventId) return;
        var tableBody = document.getElementById('ticket-attendees-body');
        tableBody.innerHTML = '<tr><td colspan="5" class="empty-row">Loading...</td></tr>';

        try {
            // Get attendees with user info
            var attendeesResult = await App.db.from('event_attendees')
                .select('user_id, joined_at, users(name, phone, photo_url)')
                .eq('event_id', selectedEventId);

            if (attendeesResult.error) throw attendeesResult.error;
            var attendees = attendeesResult.data || [];

            // Get tickets for this event
            var ticketsResult = await App.db.from('event_tickets')
                .select('*')
                .eq('event_id', selectedEventId);

            var tickets = (ticketsResult.data || []);
            var ticketMap = {};
            tickets.forEach(function(t) { ticketMap[t.user_id] = t; });

            // Merge data
            attendeeData = attendees.map(function(a) {
                var user = a.users || {};
                var ticket = ticketMap[a.user_id];
                return {
                    user_id: a.user_id,
                    name: user.name || 'Unknown',
                    phone: user.phone || '',
                    photo_url: user.photo_url || null,
                    joined_at: a.joined_at,
                    ticket: ticket || null,
                    checked_in: ticket ? ticket.checked_in : false,
                    checked_in_at: ticket ? ticket.checked_in_at : null,
                };
            });

            // Auto-generate tickets for attendees without one
            var needTickets = attendeeData.filter(function(a) { return !a.ticket; });
            if (needTickets.length > 0) {
                var ticketRows = needTickets.map(function(a) {
                    var hex = Math.random().toString(16).substring(2, 10);
                    return {
                        event_id: selectedEventId,
                        user_id: a.user_id,
                        qr_code_data: 'sort_ticket_' + selectedEventId + '_' + a.user_id + '_' + hex,
                    };
                });

                var insertResult = await App.db.from('event_tickets').upsert(ticketRows, { onConflict: 'event_id,user_id' });
                if (!insertResult.error) {
                    // Re-fetch tickets
                    var refetchResult = await App.db.from('event_tickets')
                        .select('*')
                        .eq('event_id', selectedEventId);
                    var newTickets = refetchResult.data || [];
                    var newTicketMap = {};
                    newTickets.forEach(function(t) { newTicketMap[t.user_id] = t; });

                    attendeeData.forEach(function(a) {
                        if (newTicketMap[a.user_id]) {
                            a.ticket = newTicketMap[a.user_id];
                            a.checked_in = newTicketMap[a.user_id].checked_in;
                            a.checked_in_at = newTicketMap[a.user_id].checked_in_at;
                        }
                    });
                }
            }

            updateStats();
            renderAttendees();
        } catch (err) {
            console.error('Load attendees error:', err);
            tableBody.innerHTML = '<tr><td colspan="5" class="empty-row">Error loading attendees: ' + App.escHtml(err.message) + '</td></tr>';
        }
    }

    function updateStats() {
        var total = attendeeData.length;
        var checkedIn = attendeeData.filter(function(a) { return a.checked_in; }).length;
        document.getElementById('ticket-stat-total').textContent = total;
        document.getElementById('ticket-stat-checkedin').textContent = checkedIn;
        document.getElementById('ticket-stat-remaining').textContent = total - checkedIn;
    }

    function renderAttendees() {
        var tableBody = document.getElementById('ticket-attendees-body');
        var filtered = attendeeData;

        if (currentFilter === 'checked_in') {
            filtered = attendeeData.filter(function(a) { return a.checked_in; });
        } else if (currentFilter === 'not_checked_in') {
            filtered = attendeeData.filter(function(a) { return !a.checked_in; });
        }

        if (filtered.length === 0) {
            tableBody.innerHTML = '<tr><td colspan="5" class="empty-row">' +
                (attendeeData.length === 0 ? 'No attendees yet for this event' : 'No matches for this filter') +
                '</td></tr>';
            return;
        }

        tableBody.innerHTML = filtered.map(function(a) {
            var initials = a.name.split(' ').map(function(n) { return n[0]; }).join('').substring(0, 2).toUpperCase();
            var avatarHtml = a.photo_url
                ? '<img src="' + App.escAttr(a.photo_url) + '" style="width:32px;height:32px;border-radius:8px;object-fit:cover">'
                : '<div style="width:32px;height:32px;border-radius:8px;background:var(--blue-light);color:var(--blue);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700">' + initials + '</div>';

            var statusHtml = a.checked_in
                ? '<span class="tag tag-green" style="background:#E8F5E9;color:#4CAF50">Checked In</span>'
                : '<span class="tag" style="background:var(--gray-100);color:var(--gray-500)">Not yet</span>';

            var timeHtml = a.checked_in_at
                ? new Date(a.checked_in_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
                : '-';

            var actionHtml = a.checked_in
                ? '<span style="color:var(--gray-400)">&#10003;</span>'
                : '<button class="btn btn-primary btn-sm" onclick="manualCheckIn(\'' + a.user_id + '\')">Check In</button>';

            return '<tr>' +
                '<td><div style="display:flex;align-items:center;gap:10px">' + avatarHtml +
                '<div><strong>' + App.escHtml(a.name) + '</strong></div></div></td>' +
                '<td>' + statusHtml + '</td>' +
                '<td>' + timeHtml + '</td>' +
                '<td><button class="btn btn-secondary btn-sm" onclick="showQRCode(\'' + a.user_id + '\')" title="View QR">QR</button></td>' +
                '<td>' + actionHtml + '</td>' +
                '</tr>';
        }).join('');
    }

    // =============================================
    // FILTER
    // =============================================
    function setFilter(filter) {
        currentFilter = filter;
        document.querySelectorAll('.ticket-filter-btn').forEach(function(btn) {
            btn.classList.remove('active');
        });
        var activeBtn = document.querySelector('.ticket-filter-btn[data-filter="' + filter + '"]');
        if (activeBtn) activeBtn.classList.add('active');
        renderAttendees();
    }

    // =============================================
    // QR CODE DISPLAY
    // =============================================
    function showQRCode(userId) {
        var attendee = attendeeData.find(function(a) { return a.user_id === userId; });
        if (!attendee || !attendee.ticket) {
            App.showToast('No ticket found for this attendee', 'error');
            return;
        }

        document.getElementById('qr-display-name').textContent = attendee.name;
        var canvas = document.getElementById('qr-display-canvas');
        canvas.innerHTML = '';

        // Use QRCode library
        if (window.QRCode) {
            QRCode.toCanvas(document.createElement('canvas'), attendee.ticket.qr_code_data, {
                width: 200,
                margin: 2,
                color: { dark: '#0F172A', light: '#FFFFFF' }
            }, function(error, canvasEl) {
                if (error) {
                    canvas.innerHTML = '<p style="color:var(--red)">Error generating QR code</p>';
                    return;
                }
                canvas.innerHTML = '';
                canvas.appendChild(canvasEl);
            });
        } else {
            canvas.innerHTML = '<p style="color:var(--gray-500)">QR code library not loaded</p>';
        }

        App.showModal('qr-display-modal');
    }

    // =============================================
    // MANUAL CHECK-IN
    // =============================================
    async function manualCheckIn(userId) {
        var attendee = attendeeData.find(function(a) { return a.user_id === userId; });
        if (!attendee || !attendee.ticket) {
            App.showToast('No ticket found', 'error');
            return;
        }

        try {
            var result = await App.db.from('event_tickets')
                .update({
                    checked_in: true,
                    checked_in_at: new Date().toISOString(),
                    checked_in_by: App.currentUser.id,
                })
                .eq('id', attendee.ticket.id);

            if (result.error) throw result.error;

            attendee.checked_in = true;
            attendee.checked_in_at = new Date().toISOString();
            attendee.ticket.checked_in = true;
            updateStats();
            renderAttendees();
            App.showToast(attendee.name + ' checked in!', 'success');
        } catch (err) {
            App.showToast('Check-in failed: ' + err.message, 'error');
        }
    }

    // =============================================
    // QR SCANNER
    // =============================================
    function openScanner() {
        if (!selectedEventId) {
            App.showToast('Select an event first', 'error');
            return;
        }
        document.getElementById('scanner-result').innerHTML = '';
        App.showModal('scanner-modal');

        setTimeout(function() {
            if (scanner) {
                scanner.clear();
            }
            scanner = new Html5Qrcode('scanner-reader');
            scanner.start(
                { facingMode: 'environment' },
                { fps: 10, qrbox: { width: 250, height: 250 } },
                onScanSuccess,
                function() {} // ignore scan errors
            ).catch(function(err) {
                document.getElementById('scanner-result').innerHTML =
                    '<p style="color:var(--red);margin-top:12px">Camera error: ' + App.escHtml(err.toString()) + '</p>';
            });
        }, 300);
    }

    function closeScanner() {
        if (scanner) {
            scanner.stop().catch(function() {});
            scanner.clear();
            scanner = null;
        }
        App.closeModal('scanner-modal');
    }

    async function onScanSuccess(decodedText) {
        // Stop scanning temporarily
        if (scanner) {
            await scanner.stop().catch(function() {});
        }

        var resultEl = document.getElementById('scanner-result');

        // Validate the QR code
        if (!decodedText.startsWith('sort_ticket_')) {
            resultEl.innerHTML = '<div style="padding:16px;background:var(--red-light);border-radius:8px;margin-top:12px">' +
                '<strong style="color:var(--red)">Invalid QR Code</strong>' +
                '<p style="font-size:13px;color:var(--gray-500);margin-top:4px">This is not a valid Sort ticket.</p>' +
                '</div>';
            resumeScanner();
            return;
        }

        try {
            // Look up the ticket
            var ticketResult = await App.db.from('event_tickets')
                .select('*, users(name)')
                .eq('qr_code_data', decodedText)
                .eq('event_id', selectedEventId)
                .single();

            if (ticketResult.error || !ticketResult.data) {
                resultEl.innerHTML = '<div style="padding:16px;background:var(--orange-light);border-radius:8px;margin-top:12px">' +
                    '<strong style="color:var(--orange)">Ticket Not Found</strong>' +
                    '<p style="font-size:13px;color:var(--gray-500);margin-top:4px">This ticket is not valid for this event.</p>' +
                    '</div>';
                resumeScanner();
                return;
            }

            var ticket = ticketResult.data;
            var userName = (ticket.users && ticket.users.name) || 'Unknown';

            if (ticket.checked_in) {
                resultEl.innerHTML = '<div style="padding:16px;background:var(--orange-light);border-radius:8px;margin-top:12px">' +
                    '<strong style="color:var(--orange)">Already Checked In</strong>' +
                    '<p style="font-size:13px;margin-top:4px"><strong>' + App.escHtml(userName) + '</strong> was already checked in at ' +
                    new Date(ticket.checked_in_at).toLocaleTimeString() + '</p>' +
                    '</div>';
                resumeScanner();
                return;
            }

            // Check in!
            var updateResult = await App.db.from('event_tickets')
                .update({
                    checked_in: true,
                    checked_in_at: new Date().toISOString(),
                    checked_in_by: App.currentUser.id,
                })
                .eq('id', ticket.id);

            if (updateResult.error) throw updateResult.error;

            resultEl.innerHTML = '<div style="padding:16px;background:#E8F5E9;border-radius:8px;margin-top:12px">' +
                '<strong style="color:#4CAF50;font-size:18px">&#10003; Checked In!</strong>' +
                '<p style="font-size:15px;margin-top:4px;font-weight:600">' + App.escHtml(userName) + '</p>' +
                '</div>';

            // Update local data
            var localAttendee = attendeeData.find(function(a) { return a.user_id === ticket.user_id; });
            if (localAttendee) {
                localAttendee.checked_in = true;
                localAttendee.checked_in_at = new Date().toISOString();
                if (localAttendee.ticket) localAttendee.ticket.checked_in = true;
                updateStats();
                renderAttendees();
            }

            // Play success sound
            try {
                var audio = new AudioContext();
                var osc = audio.createOscillator();
                osc.type = 'sine';
                osc.frequency.value = 800;
                osc.connect(audio.destination);
                osc.start();
                setTimeout(function() { osc.stop(); audio.close(); }, 200);
            } catch (e) {}

            resumeScanner();
        } catch (err) {
            resultEl.innerHTML = '<div style="padding:16px;background:var(--red-light);border-radius:8px;margin-top:12px">' +
                '<strong style="color:var(--red)">Error</strong>' +
                '<p style="font-size:13px;margin-top:4px">' + App.escHtml(err.message) + '</p>' +
                '</div>';
            resumeScanner();
        }
    }

    function resumeScanner() {
        setTimeout(function() {
            if (scanner && document.getElementById('scanner-modal').classList.contains('active')) {
                scanner.start(
                    { facingMode: 'environment' },
                    { fps: 10, qrbox: { width: 250, height: 250 } },
                    onScanSuccess,
                    function() {}
                ).catch(function() {});
            }
        }, 2000);
    }

    // =============================================
    // CSV EXPORT
    // =============================================
    function exportCSV() {
        if (attendeeData.length === 0) {
            App.showToast('No attendees to export', 'error');
            return;
        }

        var csv = 'Name,Phone,Joined At,Checked In,Checked In At\n';
        attendeeData.forEach(function(a) {
            csv += '"' + (a.name || '') + '","' + (a.phone || '') + '","' +
                (a.joined_at || '') + '",' + (a.checked_in ? 'Yes' : 'No') + ',"' +
                (a.checked_in_at || '') + '"\n';
        });

        var blob = new Blob([csv], { type: 'text/csv' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'attendees_' + selectedEventId + '.csv';
        a.click();
        URL.revokeObjectURL(url);
        App.showToast('CSV exported!', 'success');
    }

    // Register module
    App.modules.tickets = {
        init: function() {},
        onEnter: function() { loadEventSelector(); },
        onLeave: function() {
            if (scanner) {
                scanner.stop().catch(function() {});
                scanner.clear();
                scanner = null;
            }
        }
    };

    // Global functions
    window.onEventSelect = onEventSelect;
    window.setTicketFilter = setFilter;
    window.showQRCode = showQRCode;
    window.manualCheckIn = manualCheckIn;
    window.openScanner = openScanner;
    window.closeScanner = closeScanner;
    window.exportCSV = exportCSV;

})();
