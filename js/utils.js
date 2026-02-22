// =============================================
// SORT ORGANIZER PORTAL — UTILITIES
// =============================================
(function() {

    function escHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function escAttr(str) {
        if (!str) return '';
        return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function formatDate(dateStr) {
        if (!dateStr) return '-';
        return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
            weekday: 'short', month: 'short', day: 'numeric'
        });
    }

    function formatCategory(cat) {
        if (!cat) return '';
        const map = {
            fitness: 'Fitness',
            social: 'Social',
            food: 'Food & Dining',
            education: 'Education',
            entertainment: 'Entertainment',
            wellness: 'Wellness',
            community: 'Community',
            business: 'Business',
            nonprofit: 'Nonprofit',
            other: 'Other',
        };
        return map[cat] || cat.charAt(0).toUpperCase() + cat.slice(1);
    }

    function formatTimeDisplay(time24) {
        if (!time24) return '';
        const [h, m] = time24.split(':');
        const hour = parseInt(h, 10);
        const ampm = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour === 0 ? 12 : (hour > 12 ? hour - 12 : hour);
        return `${displayHour}:${m} ${ampm}`;
    }

    function formatTimeRange(start, end) {
        if (!start && !end) return '';
        return `${formatTimeDisplay(start)} - ${formatTimeDisplay(end)}`;
    }

    async function geocodeLocation(address) {
        if (!address) return null;
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`;
        const resp = await fetch(url, { headers: { 'Accept': 'application/json' } });
        const results = await resp.json();
        if (results && results.length > 0) {
            return {
                lat: parseFloat(results[0].lat).toFixed(6),
                lon: parseFloat(results[0].lon).toFixed(6),
                display_name: results[0].display_name,
            };
        }
        return null;
    }

    // Export to App namespace
    App.escHtml = escHtml;
    App.escAttr = escAttr;
    App.formatDate = formatDate;
    App.formatCategory = formatCategory;
    App.formatTimeDisplay = formatTimeDisplay;
    App.formatTimeRange = formatTimeRange;
    App.geocodeLocation = geocodeLocation;

})();
