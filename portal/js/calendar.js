// =============================================
// SORT ORGANIZER PORTAL — CALENDAR
// =============================================
(function() {

    var calendar = null;

    function getEventColor(event) {
        var now = new Date();
        now.setHours(0,0,0,0);
        var eventDate = new Date(event.date + 'T00:00:00');

        // Past events
        if (eventDate < now) {
            return { backgroundColor: '#E2E8F0', borderColor: '#94A3B8', textColor: '#64748B' };
        }

        var capacity = event.capacity || 50;
        var attendees = event.attendee_count || 0;
        var ratio = attendees / capacity;

        if (ratio >= 0.75) {
            // Green — filling up
            return { backgroundColor: '#4CAF50', borderColor: '#388E3C', textColor: '#FFFFFF' };
        } else if (ratio >= 0.3) {
            // Orange — moderate
            return { backgroundColor: '#F59E0B', borderColor: '#D97706', textColor: '#FFFFFF' };
        } else {
            // Red — low attendance
            return { backgroundColor: '#EF4444', borderColor: '#DC2626', textColor: '#FFFFFF' };
        }
    }

    async function fetchEvents(info, successCallback, failureCallback) {
        try {
            var result = await App.db.from('events')
                .select('id, title, date, start_time, end_time, attendee_count, capacity, category')
                .eq('organizer_id', App.currentOrg.id)
                .gte('date', info.startStr.split('T')[0])
                .lte('date', info.endStr.split('T')[0]);

            if (result.error) throw result.error;

            var events = (result.data || []).map(function(e) {
                var colors = getEventColor(e);
                var startDT = e.date;
                var endDT = e.date;
                if (e.start_time) startDT = e.date + 'T' + e.start_time;
                if (e.end_time) endDT = e.date + 'T' + e.end_time;

                return {
                    id: e.id,
                    title: e.title,
                    start: startDT,
                    end: endDT,
                    backgroundColor: colors.backgroundColor,
                    borderColor: colors.borderColor,
                    textColor: colors.textColor,
                    extendedProps: {
                        attendee_count: e.attendee_count,
                        capacity: e.capacity,
                        category: e.category,
                    }
                };
            });

            successCallback(events);
        } catch (err) {
            console.error('Calendar fetch error:', err);
            failureCallback(err);
        }
    }

    function handleDateSelect(info) {
        // Drag-to-create: open event modal with pre-filled date
        var dateStr = info.startStr.split('T')[0];
        var startTime = '';
        var endTime = '';
        if (info.startStr.includes('T')) {
            startTime = info.startStr.split('T')[1].substring(0, 5);
        }
        if (info.endStr && info.endStr.includes('T')) {
            endTime = info.endStr.split('T')[1].substring(0, 5);
        }
        if (App.openEventModalWithDate) {
            App.openEventModalWithDate(dateStr, startTime, endTime);
        }
        calendar.unselect();
    }

    function handleEventClick(info) {
        // Click to edit event
        if (window.editEvent) {
            window.editEvent(info.event.id);
        }
    }

    function initCalendar() {
        var containerEl = document.getElementById('calendar-container');
        if (!containerEl || calendar) return;

        calendar = new FullCalendar.Calendar(containerEl, {
            initialView: 'dayGridMonth',
            headerToolbar: {
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,listWeek'
            },
            selectable: true,
            editable: false,
            selectMirror: true,
            dayMaxEvents: 3,
            select: handleDateSelect,
            eventClick: handleEventClick,
            events: fetchEvents,
            height: 'auto',
            eventDisplay: 'block',
            eventTimeFormat: {
                hour: 'numeric',
                minute: '2-digit',
                meridiem: 'short'
            },
        });
    }

    // Register module
    App.modules.calendar = {
        init: function() {},
        onEnter: function() {
            if (!calendar) initCalendar();
            // Must render after container is visible
            setTimeout(function() {
                if (calendar) {
                    calendar.render();
                    calendar.refetchEvents();
                }
            }, 50);
        },
        onLeave: function() {}
    };

    // Export for refresh after event changes
    App.refreshCalendar = function() {
        if (calendar) calendar.refetchEvents();
    };

})();
