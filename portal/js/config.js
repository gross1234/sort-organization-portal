// =============================================
// SORT ORGANIZER PORTAL — CONFIG
// =============================================
const SUPABASE_URL = 'https://tjnlzdrxhivnbgssvqqy.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRqbmx6ZHJ4aGl2bmJnc3N2cXF5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAyNjY5NjAsImV4cCI6MjA4NTg0Mjk2MH0.x4Lm3OhGnN5syi-0TuVf1HYPSemD7tgtBqxa3VnLu-w';
const STRIPE_PUBLISHABLE_KEY = ''; // Set when Stripe is configured

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
        flowType: 'implicit',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
    }
});

// =============================================
// APP NAMESPACE
// =============================================
window.App = {
    db: db,
    currentUser: null,
    currentOrg: null,
    orgEvents: [],
    modules: {},

    // Will be set by app.js
    navigate: null,
    showToast: null,
    showView: null,
    showModal: null,
    closeModal: null,
};
