// =============================================
// SORT ORGANIZER PORTAL — PROFILE
// =============================================
(function() {

    function loadProfileForm() {
        if (!App.currentOrg) return;
        document.getElementById('prof-name').value = App.currentOrg.name || '';
        document.getElementById('prof-category').value = App.currentOrg.category || '';
        document.getElementById('prof-description').value = App.currentOrg.description || '';
        document.getElementById('prof-image').value = App.currentOrg.image_url || '';
        document.getElementById('prof-website').value = App.currentOrg.website || '';
        document.getElementById('prof-email').value = App.currentOrg.email || '';
        document.getElementById('prof-phone').value = App.currentOrg.phone || '';
        document.getElementById('prof-location').value = App.currentOrg.location || '';

        updateProfileHeader();
        updateImagePreview('prof-image', 'prof-image-preview');
    }

    function updateProfileHeader() {
        var avatar = document.getElementById('profile-avatar');
        if (App.currentOrg.image_url) {
            avatar.innerHTML = '<img src="' + App.escHtml(App.currentOrg.image_url) + '" alt="' + App.escHtml(App.currentOrg.name) + '">';
        } else {
            avatar.textContent = App.currentOrg.name.charAt(0).toUpperCase();
        }
        document.getElementById('profile-display-name').textContent = App.currentOrg.name;
        document.getElementById('profile-display-category').textContent = App.formatCategory(App.currentOrg.category) || 'Organization';
    }

    async function saveProfile(e) {
        e.preventDefault();
        var btn = document.getElementById('prof-save-btn');
        btn.disabled = true;
        btn.textContent = 'Saving...';

        try {
            // Don't let the organizer change the email field — it's tied to auth
            var data = {
                name: document.getElementById('prof-name').value.trim(),
                category: document.getElementById('prof-category').value || null,
                description: document.getElementById('prof-description').value.trim() || null,
                image_url: document.getElementById('prof-image').value.trim() || null,
                website: document.getElementById('prof-website').value.trim() || null,
                phone: document.getElementById('prof-phone').value.trim() || null,
                location: document.getElementById('prof-location').value.trim() || null,
            };

            console.log('[Profile] Saving profile for org:', App.currentOrg.id, data);

            var result = await App.db.from('organizations')
                .update(data)
                .eq('id', App.currentOrg.id)
                .select()
                .single();

            console.log('[Profile] Save result:', result);

            if (result.error) throw result.error;

            if (!result.data) {
                throw new Error('Update returned no data. This may be an RLS permission issue — make sure you are signed in with the email that owns this organization.');
            }

            App.currentOrg = result.data;
            App.updateSidebar();
            updateProfileHeader();
            App.showToast('Profile updated!', 'success');
        } catch (err) {
            console.error('[Profile] Save error:', err);
            App.showToast('Error: ' + err.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = 'Save Changes';
        }
    }

    function updateImagePreview(inputId, previewId) {
        var input = document.getElementById(inputId);
        var preview = document.getElementById(previewId);
        if (!input || !preview) return;

        var url = input.value.trim();
        if (url) {
            preview.src = url;
            preview.classList.add('visible');
            preview.onerror = function() { preview.classList.remove('visible'); };
        } else {
            preview.classList.remove('visible');
        }
    }

    // Image preview listener
    var profImageInput = document.getElementById('prof-image');
    if (profImageInput) {
        profImageInput.addEventListener('input', function() {
            updateImagePreview('prof-image', 'prof-image-preview');
        });
    }

    // Register module
    App.modules.profile = {
        init: function() {},
        onEnter: function() { loadProfileForm(); },
        onLeave: function() {}
    };

    // Global for form submit
    window.saveProfile = saveProfile;

})();
