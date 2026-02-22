// =============================================
// SORT ORGANIZER PORTAL — EVENTS
// =============================================
(function() {

    var eventAmenities = [];
    var agendaItems = [];
    var pendingImageFile = null;
    var currentImageUrl = null;

    // =============================================
    // EVENTS LIST
    // =============================================
    async function loadEvents() {
        var result = await App.db.from('events')
            .select('*')
            .eq('organizer_id', App.currentOrg.id)
            .order('date', { ascending: true });

        App.orgEvents = result.data || [];
        var tbody = document.getElementById('events-table');
        if (!result.data || !result.data.length) {
            tbody.innerHTML = '<tr><td colspan="7" class="empty-row">No events yet. Click "+ Create Event" to get started.</td></tr>';
            return;
        }

        tbody.innerHTML = result.data.map(function(e) {
            var isPast = new Date(e.date) < new Date().setHours(0,0,0,0);
            return '<tr style="' + (isPast ? 'opacity:0.5' : '') + '">' +
                '<td><strong>' + App.escHtml(e.title) + '</strong>' +
                (e.is_recurring ? '<br><span style="font-size:11px;color:var(--blue)">Recurring (' + App.escHtml(e.recurrence_rule || '') + ')</span>' : '') +
                '</td>' +
                '<td>' + App.formatDate(e.date) +
                '<br><span style="font-size:12px;color:var(--gray-500)">' + App.escHtml(e.time || App.formatTimeRange(e.start_time, e.end_time)) + '</span></td>' +
                '<td>' + App.escHtml(e.location || '-') + '</td>' +
                '<td><span class="tag tag-blue">' + App.escHtml(App.formatCategory(e.category) || '-') + '</span></td>' +
                '<td>' + (e.price > 0 ? '$' + parseFloat(e.price).toFixed(2) : '<span class="tag tag-green">Free</span>') + '</td>' +
                '<td><span class="tag tag-orange">' + (e.attendee_count || 0) + ' / ' + (e.capacity || '-') + '</span></td>' +
                '<td>' +
                '<button class="btn btn-secondary btn-sm" onclick="editEvent(\'' + e.id + '\')">Edit</button> ' +
                '<button class="btn btn-danger btn-sm" onclick="deleteEvent(\'' + e.id + '\', \'' + App.escAttr(e.title) + '\')">Delete</button>' +
                '</td></tr>';
        }).join('');
    }

    // =============================================
    // GEOCODING
    // =============================================
    async function doGeocode() {
        var address = document.getElementById('evt-location').value.trim();
        var status = document.getElementById('geocode-status');
        if (!address) { status.textContent = 'Enter an address first.'; status.style.color = 'var(--red)'; return; }

        status.textContent = 'Looking up coordinates...';
        status.style.color = 'var(--gray-500)';
        document.getElementById('btn-geocode').disabled = true;

        try {
            var result = await App.geocodeLocation(address);
            if (result) {
                document.getElementById('evt-latitude').value = result.lat;
                document.getElementById('evt-longitude').value = result.lon;
                status.textContent = 'Found: ' + result.display_name;
                status.style.color = 'var(--green)';
            } else {
                status.textContent = 'No results found. Try a more specific address.';
                status.style.color = 'var(--orange)';
            }
        } catch (err) {
            status.textContent = 'Geocoding failed: ' + err.message;
            status.style.color = 'var(--red)';
        } finally {
            document.getElementById('btn-geocode').disabled = false;
        }
    }

    // =============================================
    // EVENT MODAL
    // =============================================
    function openEventModal(evt) {
        document.getElementById('event-form').reset();
        eventAmenities = (evt && evt.amenities) ? evt.amenities.slice() : [];
        agendaItems = (evt && evt.agenda) ? evt.agenda.map(function(a) { return Object.assign({}, a); }) : [];

        document.getElementById('event-modal-title').textContent = evt ? 'Edit Event' : 'Create Event';
        document.getElementById('evt-submit-btn').textContent = evt ? 'Save Changes' : 'Create Event';
        document.getElementById('evt-id').value = (evt && evt.id) || '';
        document.getElementById('evt-title').value = (evt && evt.title) || '';
        document.getElementById('evt-description').value = (evt && evt.description) || '';
        document.getElementById('evt-category').value = (evt && evt.category) || '';
        document.getElementById('evt-date').value = (evt && evt.date) || '';
        document.getElementById('evt-start-time').value = (evt && evt.start_time) || '';
        document.getElementById('evt-end-time').value = (evt && evt.end_time) || '';
        document.getElementById('evt-location').value = (evt && evt.location) || '';
        document.getElementById('evt-latitude').value = (evt && evt.latitude) || '';
        document.getElementById('evt-longitude').value = (evt && evt.longitude) || '';
        document.getElementById('evt-price').value = (evt && evt.price != null) ? evt.price : 0;
        document.getElementById('evt-capacity').value = (evt && evt.capacity != null) ? evt.capacity : 50;
        document.getElementById('evt-recurring').checked = (evt && evt.is_recurring) || false;
        document.getElementById('evt-recurrence-rule').value = (evt && evt.recurrence_rule) || 'weekly';

        // Initialize image upload state
        pendingImageFile = null;
        currentImageUrl = (evt && evt.image_url) || null;
        document.getElementById('evt-image').value = currentImageUrl || '';
        document.getElementById('evt-image-file').value = '';
        if (currentImageUrl) {
            showImagePreview(currentImageUrl);
            showUploadStatus('', '');
        } else {
            clearImageUpload();
        }

        toggleRecurrence();
        renderAmenityTags();
        renderAgendaRows();

        var existingLocAmenities = (evt && evt.location_amenities) || [];
        document.querySelectorAll('.loc-amenity-cb').forEach(function(cb) {
            cb.checked = existingLocAmenities.includes(cb.value);
        });

        App.showModal('event-modal');
    }

    // Prefill from calendar selection
    function openEventModalWithDate(dateStr, startTime, endTime) {
        openEventModal(null);
        document.getElementById('evt-date').value = dateStr || '';
        if (startTime) document.getElementById('evt-start-time').value = startTime;
        if (endTime) document.getElementById('evt-end-time').value = endTime;
    }

    async function editEvent(eventId) {
        var evt = App.orgEvents.find(function(e) { return e.id === eventId; });
        if (!evt) {
            try {
                var result = await App.db.from('events').select('*').eq('id', eventId).single();
                if (result.error) throw result.error;
                evt = result.data;
            } catch (err) {
                App.showToast('Error loading event: ' + err.message, 'error');
                return;
            }
        }
        openEventModal(evt);
    }

    function toggleRecurrence() {
        var checked = document.getElementById('evt-recurring').checked;
        document.getElementById('recurrence-options').classList.toggle('visible', checked);
    }

    function generateRecurringDates(baseData) {
        var rows = [];
        var startDate = new Date(baseData.date + 'T00:00:00');
        var oneYearLater = new Date(startDate);
        oneYearLater.setFullYear(oneYearLater.getFullYear() + 1);

        var current = new Date(startDate);
        while (current <= oneYearLater) {
            var dateStr = current.toISOString().split('T')[0];
            rows.push(Object.assign({}, baseData, { date: dateStr }));

            switch (baseData.recurrence_rule) {
                case 'daily': current.setDate(current.getDate() + 1); break;
                case 'weekly': current.setDate(current.getDate() + 7); break;
                case 'biweekly': current.setDate(current.getDate() + 14); break;
                case 'monthly': current.setMonth(current.getMonth() + 1); break;
                default: current.setDate(current.getDate() + 7); break;
            }
        }
        return rows;
    }

    async function saveEvent(e) {
        e.preventDefault();
        var btn = document.getElementById('evt-submit-btn');
        var id = document.getElementById('evt-id').value;
        var isEdit = !!id;
        btn.disabled = true;
        btn.textContent = isEdit ? 'Saving...' : 'Creating...';

        try {
            var startTime = document.getElementById('evt-start-time').value;
            var endTime = document.getElementById('evt-end-time').value;
            var timeStr = App.formatTimeDisplay(startTime) + ' - ' + App.formatTimeDisplay(endTime);

            var locationAmenities = [];
            document.querySelectorAll('.loc-amenity-cb:checked').forEach(function(cb) {
                locationAmenities.push(cb.value);
            });

            syncAgendaFromDOM();
            var cleanAgenda = agendaItems.filter(function(a) { return a.title && a.title.trim(); });

            // Handle image upload if a file is pending
            var imageUrl = document.getElementById('evt-image').value.trim() || null;
            if (pendingImageFile) {
                try {
                    imageUrl = await uploadImageToStorage(pendingImageFile);
                    document.getElementById('evt-image').value = imageUrl;
                    pendingImageFile = null;
                } catch (uploadErr) {
                    showUploadStatus(uploadErr.message, 'error');
                    throw uploadErr;
                }
            }

            var data = {
                title: document.getElementById('evt-title').value.trim(),
                description: document.getElementById('evt-description').value.trim() || null,
                image_url: imageUrl,
                category: document.getElementById('evt-category').value || null,
                date: document.getElementById('evt-date').value,
                time: timeStr,
                start_time: startTime,
                end_time: endTime,
                location: document.getElementById('evt-location').value.trim(),
                latitude: parseFloat(document.getElementById('evt-latitude').value) || null,
                longitude: parseFloat(document.getElementById('evt-longitude').value) || null,
                price: parseFloat(document.getElementById('evt-price').value) || 0,
                capacity: parseInt(document.getElementById('evt-capacity').value) || 50,
                is_recurring: document.getElementById('evt-recurring').checked,
                recurrence_rule: document.getElementById('evt-recurring').checked ? document.getElementById('evt-recurrence-rule').value : null,
                amenities: eventAmenities.length > 0 ? eventAmenities : null,
                location_amenities: locationAmenities.length > 0 ? locationAmenities : null,
                agenda: cleanAgenda.length > 0 ? cleanAgenda : null,
                organizer_id: App.currentOrg.id,
                organizer_name: App.currentOrg.name,
            };

            if (isEdit) {
                var result = await App.db.from('events').update(data).eq('id', id);
                if (result.error) throw result.error;
                App.showToast('Event updated!', 'success');
            } else {
                data.attendee_count = 0;
                if (data.is_recurring && data.recurrence_rule) {
                    var rows = generateRecurringDates(data);
                    var result2 = await App.db.from('events').insert(rows);
                    if (result2.error) throw result2.error;
                    App.showToast('Created ' + rows.length + ' recurring events!', 'success');
                } else {
                    var result3 = await App.db.from('events').insert(data);
                    if (result3.error) throw result3.error;
                    App.showToast('Event created!', 'success');
                }
            }

            App.closeModal('event-modal');
            document.getElementById('event-form').reset();
            loadEvents();
            if (App.loadDashboard) App.loadDashboard();
            if (App.refreshCalendar) App.refreshCalendar();
        } catch (err) {
            App.showToast('Error: ' + err.message, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = isEdit ? 'Save Changes' : 'Create Event';
        }
    }

    async function deleteEvent(id, title) {
        if (!confirm('Delete "' + title + '"? This cannot be undone.')) return;
        try {
            var result = await App.db.from('events').delete().eq('id', id);
            if (result.error) throw result.error;
            App.showToast('Event deleted', 'success');
            loadEvents();
            if (App.loadDashboard) App.loadDashboard();
            if (App.refreshCalendar) App.refreshCalendar();
        } catch (err) {
            App.showToast('Error: ' + err.message, 'error');
        }
    }

    // =============================================
    // AMENITY TAGS
    // =============================================
    function addEventAmenity() {
        var input = document.getElementById('evt-amenity-input');
        var val = input.value.trim();
        if (val && !eventAmenities.includes(val)) {
            eventAmenities.push(val);
            renderAmenityTags();
        }
        input.value = '';
        input.focus();
    }

    function removeAmenity(index) {
        eventAmenities.splice(index, 1);
        renderAmenityTags();
    }

    function renderAmenityTags() {
        var container = document.getElementById('evt-amenity-tags');
        if (!container) return;
        container.innerHTML = eventAmenities.map(function(a, i) {
            return '<span class="amenity-tag">' + App.escHtml(a) + ' <span class="remove" onclick="removeAmenity(' + i + ')">&#215;</span></span>';
        }).join('');
    }

    // =============================================
    // AGENDA BUILDER
    // =============================================
    function addAgendaRow(time, title, description) {
        agendaItems.push({ time: time || '', title: title || '', description: description || '' });
        renderAgendaRows();
    }

    function removeAgendaRow(index) {
        syncAgendaFromDOM();
        agendaItems.splice(index, 1);
        renderAgendaRows();
    }

    function syncAgendaFromDOM() {
        var rows = document.querySelectorAll('#agenda-rows .agenda-row');
        rows.forEach(function(row, i) {
            if (agendaItems[i]) {
                var timeInput = row.querySelector('.agenda-time');
                var titleInput = row.querySelector('.agenda-title');
                var descInput = row.querySelector('.agenda-desc');
                if (timeInput) agendaItems[i].time = timeInput.value;
                if (titleInput) agendaItems[i].title = titleInput.value;
                if (descInput) agendaItems[i].description = descInput.value;
            }
        });
    }

    function renderAgendaRows() {
        var container = document.getElementById('agenda-rows');
        if (!agendaItems.length) { container.innerHTML = ''; return; }
        container.innerHTML = agendaItems.map(function(item, i) {
            return '<div class="agenda-row">' +
                '<input type="text" class="agenda-time" placeholder="9:00 AM" value="' + App.escAttr(item.time || '') + '">' +
                '<div class="agenda-row-fields">' +
                '<input type="text" class="agenda-title" placeholder="Activity title" value="' + App.escAttr(item.title || '') + '">' +
                '<textarea class="agenda-desc" placeholder="Description (optional)">' + App.escHtml(item.description || '') + '</textarea>' +
                '</div>' +
                '<button type="button" class="btn-remove" onclick="removeAgendaRow(' + i + ')">&#215;</button>' +
                '</div>';
        }).join('');
    }

    // =============================================
    // IMAGE UPLOAD
    // =============================================
    function initImageUpload() {
        var uploadArea = document.getElementById('evt-upload-area');
        var fileInput = document.getElementById('evt-image-file');
        var removeBtn = document.getElementById('evt-upload-remove');

        if (!uploadArea || !fileInput) return;

        // Click to upload
        uploadArea.addEventListener('click', function(e) {
            if (e.target === removeBtn || e.target.closest('.upload-remove-btn')) return;
            if (uploadArea.classList.contains('has-image')) return;
            fileInput.click();
        });

        // File selected
        fileInput.addEventListener('change', function() {
            if (fileInput.files && fileInput.files[0]) {
                handleFileSelected(fileInput.files[0]);
            }
        });

        // Drag & drop
        uploadArea.addEventListener('dragover', function(e) {
            e.preventDefault();
            uploadArea.classList.add('dragging');
        });
        uploadArea.addEventListener('dragleave', function(e) {
            e.preventDefault();
            uploadArea.classList.remove('dragging');
        });
        uploadArea.addEventListener('drop', function(e) {
            e.preventDefault();
            uploadArea.classList.remove('dragging');
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                handleFileSelected(e.dataTransfer.files[0]);
            }
        });

        // Remove button
        removeBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            clearImageUpload();
        });
    }

    function handleFileSelected(file) {
        var allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
        if (allowedTypes.indexOf(file.type) === -1) {
            showUploadStatus('Please select a PNG, JPG, WebP, or GIF image.', 'error');
            return;
        }

        if (file.size > 5 * 1024 * 1024) {
            showUploadStatus('Image must be under 5MB.', 'error');
            return;
        }

        pendingImageFile = file;
        currentImageUrl = null;
        document.getElementById('evt-image').value = '';

        // Show local preview immediately
        var reader = new FileReader();
        reader.onload = function(e) {
            showImagePreview(e.target.result);
        };
        reader.readAsDataURL(file);

        showUploadStatus('Image selected. It will be uploaded when you save.', 'success');
    }

    function showImagePreview(url) {
        var preview = document.getElementById('evt-image-preview');
        var placeholder = document.getElementById('evt-upload-placeholder');
        var removeBtn = document.getElementById('evt-upload-remove');
        var uploadArea = document.getElementById('evt-upload-area');

        preview.src = url;
        preview.classList.add('visible');
        placeholder.style.display = 'none';
        removeBtn.style.display = 'flex';
        uploadArea.classList.add('has-image');
    }

    function clearImageUpload() {
        var preview = document.getElementById('evt-image-preview');
        var placeholder = document.getElementById('evt-upload-placeholder');
        var removeBtn = document.getElementById('evt-upload-remove');
        var uploadArea = document.getElementById('evt-upload-area');
        var fileInput = document.getElementById('evt-image-file');
        var hiddenInput = document.getElementById('evt-image');

        preview.src = '';
        preview.classList.remove('visible');
        placeholder.style.display = '';
        removeBtn.style.display = 'none';
        uploadArea.classList.remove('has-image');
        if (fileInput) fileInput.value = '';
        if (hiddenInput) hiddenInput.value = '';
        pendingImageFile = null;
        currentImageUrl = null;

        showUploadStatus('', '');
    }

    function showUploadStatus(msg, type) {
        var status = document.getElementById('evt-upload-status');
        if (!status) return;
        status.textContent = msg;
        status.className = 'upload-status' + (type ? ' ' + type : '');
    }

    async function uploadImageToStorage(file) {
        var ext = file.name.split('.').pop().toLowerCase();
        var timestamp = Date.now();
        var orgId = App.currentOrg.id;
        var storagePath = orgId + '/' + timestamp + '.' + ext;

        showUploadStatus('Uploading image...', 'uploading');

        var result = await App.db.storage.from('event-images').upload(storagePath, file, {
            upsert: true,
            contentType: file.type,
        });

        if (result.error) {
            throw new Error('Image upload failed: ' + result.error.message);
        }

        var urlResult = App.db.storage.from('event-images').getPublicUrl(storagePath);
        showUploadStatus('Image uploaded!', 'success');
        return urlResult.data.publicUrl;
    }

    // Initialize upload listeners
    initImageUpload();

    // Auto-geocode on blur
    var evtLocationInput = document.getElementById('evt-location');
    if (evtLocationInput) {
        evtLocationInput.addEventListener('blur', function() {
            var lat = document.getElementById('evt-latitude').value;
            var lng = document.getElementById('evt-longitude').value;
            if (!lat && !lng && this.value.trim()) {
                doGeocode();
            }
        });
    }

    // Amenity input Enter key
    var amenityInput = document.getElementById('evt-amenity-input');
    if (amenityInput) {
        amenityInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') { e.preventDefault(); addEventAmenity(); }
        });
    }

    // Register module
    App.modules.events = {
        init: function() {},
        onEnter: function() { loadEvents(); },
        onLeave: function() {}
    };

    // Export globals for onclick handlers
    window.openEventModal = function(evt) { openEventModal(evt); };
    window.openEventModalWithDate = openEventModalWithDate;
    window.editEvent = editEvent;
    window.deleteEvent = deleteEvent;
    window.saveEvent = saveEvent;
    window.toggleRecurrence = toggleRecurrence;
    window.addEventAmenity = addEventAmenity;
    window.removeAmenity = removeAmenity;
    window.addAgendaRow = addAgendaRow;
    window.removeAgendaRow = removeAgendaRow;
    window.geocodeLocation = doGeocode;

    App.loadEvents = loadEvents;
    App.openEventModalWithDate = openEventModalWithDate;

})();
