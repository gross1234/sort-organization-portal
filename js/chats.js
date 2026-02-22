// =============================================
// SORT ORGANIZER PORTAL — CHATS
// =============================================
(function() {

    var chatChannel = null;
    var activeChatRoomId = null;
    var chatView = 'inbox'; // 'inbox' or 'moderation'

    // Profanity word list
    var PROFANITY_LIST = [
        'ass','asshole','bastard','bitch','bullshit','crap','cunt','damn','dick',
        'dumbass','fag','fuck','fucking','goddamn','hell','idiot','jackass',
        'motherfucker','nigger','piss','pussy','retard','shit','slut','whore'
    ];

    function containsProfanity(text) {
        if (!text) return false;
        var words = text.toLowerCase().split(/\s+/);
        return words.some(function(w) {
            var clean = w.replace(/[^a-z]/g, '');
            return PROFANITY_LIST.includes(clean);
        });
    }

    function censorText(text) {
        if (!text) return '';
        return text.split(/\s+/).map(function(word) {
            var clean = word.toLowerCase().replace(/[^a-z]/g, '');
            return PROFANITY_LIST.includes(clean) ? '*'.repeat(word.length) : word;
        }).join(' ');
    }

    // =============================================
    // VIEW SWITCHING
    // =============================================
    function switchChatView(view) {
        chatView = view;
        document.querySelectorAll('.chat-tab-btn').forEach(function(btn) {
            btn.classList.toggle('active', btn.dataset.view === view);
        });

        document.getElementById('chat-inbox-section').style.display = view === 'inbox' ? 'flex' : 'none';
        document.getElementById('chat-moderation-section').style.display = view === 'moderation' ? 'flex' : 'none';

        if (view === 'inbox') {
            loadInboxChats();
        } else {
            loadModerationChats();
        }
    }

    // =============================================
    // SUPPORT INBOX
    // =============================================
    async function loadInboxChats() {
        var listEl = document.getElementById('chat-inbox-list');
        listEl.innerHTML = '<div style="padding:20px;text-align:center;color:var(--gray-400)">Loading chats...</div>';

        try {
            // Get chat rooms where the org user is a participant
            var participantResult = await App.db.from('chat_participants')
                .select('chat_room_id')
                .eq('user_id', App.currentUser.id);

            if (participantResult.error) throw participantResult.error;

            var roomIds = (participantResult.data || []).map(function(p) { return p.chat_room_id; });

            if (roomIds.length === 0) {
                listEl.innerHTML = '<div style="padding:40px 20px;text-align:center">' +
                    '<div style="font-size:36px;margin-bottom:12px">💬</div>' +
                    '<div style="color:var(--gray-500);font-size:14px">No support chats yet</div>' +
                    '<div style="color:var(--gray-400);font-size:13px;margin-top:4px">When attendees message you, conversations will appear here</div>' +
                    '</div>';
                return;
            }

            // Get rooms (only direct/support type)
            var roomsResult = await App.db.from('chat_rooms')
                .select('*')
                .in('id', roomIds)
                .in('type', ['direct', 'support']);

            if (roomsResult.error) throw roomsResult.error;
            var rooms = roomsResult.data || [];

            if (rooms.length === 0) {
                listEl.innerHTML = '<div style="padding:40px 20px;text-align:center">' +
                    '<div style="font-size:36px;margin-bottom:12px">💬</div>' +
                    '<div style="color:var(--gray-500);font-size:14px">No support chats yet</div>' +
                    '</div>';
                return;
            }

            // Get last message for each room
            var messagesPromises = rooms.map(function(room) {
                return App.db.from('chat_messages')
                    .select('content, created_at, sender_id')
                    .eq('chat_room_id', room.id)
                    .order('created_at', { ascending: false })
                    .limit(1);
            });

            var messageResults = await Promise.all(messagesPromises);

            listEl.innerHTML = rooms.map(function(room, i) {
                var lastMsg = messageResults[i].data && messageResults[i].data[0];
                var preview = lastMsg ? lastMsg.content : 'No messages yet';
                if (preview.length > 50) preview = preview.substring(0, 50) + '...';
                var time = lastMsg ? timeAgo(lastMsg.created_at) : '';
                var roomName = room.name || 'Chat';

                return '<div class="chat-list-item' + (room.id === activeChatRoomId ? ' active' : '') + '" onclick="openChat(\'' + room.id + '\', \'' + App.escAttr(roomName) + '\')">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center">' +
                    '<strong style="font-size:14px">' + App.escHtml(roomName) + '</strong>' +
                    '<span style="font-size:11px;color:var(--gray-400)">' + time + '</span>' +
                    '</div>' +
                    '<div style="font-size:13px;color:var(--gray-500);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
                    App.escHtml(preview) + '</div>' +
                    '</div>';
            }).join('');

        } catch (err) {
            console.error('Load inbox error:', err);
            listEl.innerHTML = '<div style="padding:20px;text-align:center;color:var(--red)">Error loading chats</div>';
        }
    }

    // =============================================
    // OPEN CHAT (INBOX)
    // =============================================
    async function openChat(roomId, roomName) {
        activeChatRoomId = roomId;

        // Update active state in list
        document.querySelectorAll('#chat-inbox-list .chat-list-item').forEach(function(el) {
            el.classList.remove('active');
        });
        // Find and highlight the clicked item by matching roomId in onclick
        document.querySelectorAll('#chat-inbox-list .chat-list-item').forEach(function(el) {
            var onclick = el.getAttribute('onclick') || '';
            if (onclick.indexOf(roomId) !== -1) el.classList.add('active');
        });

        // Show chat panel
        var panel = document.getElementById('chat-message-panel');
        panel.style.display = 'flex';
        document.getElementById('chat-panel-title').textContent = roomName;
        document.getElementById('chat-messages-container').innerHTML = '<div style="text-align:center;padding:20px;color:var(--gray-400)">Loading...</div>';

        // Load messages
        try {
            var result = await App.db.from('chat_messages')
                .select('id, content, sender_id, created_at, is_system_message')
                .eq('chat_room_id', roomId)
                .order('created_at', { ascending: true })
                .limit(100);

            if (result.error) throw result.error;
            renderMessages(result.data || []);

            // Subscribe to new messages
            subscribeToChat(roomId);

        } catch (err) {
            document.getElementById('chat-messages-container').innerHTML =
                '<div style="text-align:center;padding:20px;color:var(--red)">Error loading messages</div>';
        }
    }

    function renderMessages(messages) {
        var container = document.getElementById('chat-messages-container');
        if (messages.length === 0) {
            container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--gray-400)">No messages yet</div>';
            return;
        }

        container.innerHTML = messages.map(function(msg) {
            var isOwn = msg.sender_id === App.currentUser.id;
            var isSystem = msg.is_system_message;

            if (isSystem) {
                return '<div style="text-align:center;padding:8px;margin:4px 0">' +
                    '<span style="font-size:12px;color:var(--gray-400);font-style:italic">' + App.escHtml(msg.content) + '</span>' +
                    '</div>';
            }

            var align = isOwn ? 'flex-end' : 'flex-start';
            var bg = isOwn ? 'var(--blue)' : 'var(--gray-100)';
            var color = isOwn ? 'white' : 'var(--gray-900)';
            var time = new Date(msg.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

            return '<div style="display:flex;justify-content:' + align + ';margin:4px 0">' +
                '<div style="max-width:70%;padding:10px 14px;border-radius:12px;background:' + bg + ';color:' + color + '">' +
                '<div style="font-size:14px;line-height:1.4">' + App.escHtml(msg.content) + '</div>' +
                '<div style="font-size:11px;opacity:0.7;margin-top:2px;text-align:right">' + time + '</div>' +
                '</div></div>';
        }).join('');

        container.scrollTop = container.scrollHeight;
    }

    // =============================================
    // REALTIME SUBSCRIPTION
    // =============================================
    function subscribeToChat(roomId) {
        unsubscribeChat();

        chatChannel = App.db
            .channel('chat_' + roomId)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'chat_messages',
                filter: 'chat_room_id=eq.' + roomId,
            }, function(payload) {
                var msg = payload.new;
                appendMessage(msg);
            })
            .subscribe();
    }

    function unsubscribeChat() {
        if (chatChannel) {
            App.db.removeChannel(chatChannel);
            chatChannel = null;
        }
    }

    function appendMessage(msg) {
        var container = document.getElementById('chat-messages-container');
        var isOwn = msg.sender_id === App.currentUser.id;
        var isSystem = msg.is_system_message;

        if (isSystem) {
            container.insertAdjacentHTML('beforeend',
                '<div style="text-align:center;padding:8px;margin:4px 0">' +
                '<span style="font-size:12px;color:var(--gray-400);font-style:italic">' + App.escHtml(msg.content) + '</span>' +
                '</div>');
        } else {
            var align = isOwn ? 'flex-end' : 'flex-start';
            var bg = isOwn ? 'var(--blue)' : 'var(--gray-100)';
            var color = isOwn ? 'white' : 'var(--gray-900)';
            var time = new Date(msg.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

            container.insertAdjacentHTML('beforeend',
                '<div style="display:flex;justify-content:' + align + ';margin:4px 0">' +
                '<div style="max-width:70%;padding:10px 14px;border-radius:12px;background:' + bg + ';color:' + color + '">' +
                '<div style="font-size:14px;line-height:1.4">' + App.escHtml(msg.content) + '</div>' +
                '<div style="font-size:11px;opacity:0.7;margin-top:2px;text-align:right">' + time + '</div>' +
                '</div></div>');
        }

        container.scrollTop = container.scrollHeight;
    }

    // =============================================
    // SEND MESSAGE
    // =============================================
    async function sendMessage() {
        var input = document.getElementById('chat-message-input');
        var content = input.value.trim();
        if (!content || !activeChatRoomId) return;

        input.value = '';
        input.focus();

        try {
            var result = await App.db.from('chat_messages').insert({
                chat_room_id: activeChatRoomId,
                sender_id: App.currentUser.id,
                content: content,
                is_system_message: false,
            });

            if (result.error) throw result.error;
        } catch (err) {
            App.showToast('Failed to send: ' + err.message, 'error');
        }
    }

    // =============================================
    // GROUP CHAT MODERATION
    // =============================================
    async function loadModerationChats() {
        var listEl = document.getElementById('chat-moderation-list');
        listEl.innerHTML = '<div style="padding:20px;text-align:center;color:var(--gray-400)">Loading event chats...</div>';

        try {
            // Get event chat rooms for organizer's events
            var eventsResult = await App.db.from('events')
                .select('id, title')
                .eq('organizer_id', App.currentOrg.id);

            if (eventsResult.error) throw eventsResult.error;
            var eventIds = (eventsResult.data || []).map(function(e) { return e.id; });

            if (eventIds.length === 0) {
                listEl.innerHTML = '<div style="padding:40px 20px;text-align:center">' +
                    '<div style="font-size:36px;margin-bottom:12px">🛡️</div>' +
                    '<div style="color:var(--gray-500)">No event chats to moderate</div>' +
                    '</div>';
                return;
            }

            var roomsResult = await App.db.from('chat_rooms')
                .select('id, name, event_id')
                .eq('type', 'event')
                .in('event_id', eventIds);

            if (roomsResult.error) throw roomsResult.error;
            var rooms = roomsResult.data || [];

            // Map event names
            var eventMap = {};
            (eventsResult.data || []).forEach(function(e) { eventMap[e.id] = e.title; });

            if (rooms.length === 0) {
                listEl.innerHTML = '<div style="padding:40px 20px;text-align:center">' +
                    '<div style="font-size:36px;margin-bottom:12px">🛡️</div>' +
                    '<div style="color:var(--gray-500)">No event chats found</div>' +
                    '</div>';
                return;
            }

            listEl.innerHTML = rooms.map(function(room) {
                var eventName = eventMap[room.event_id] || 'Event Chat';
                return '<div class="chat-list-item" onclick="openModChat(\'' + room.id + '\', \'' + App.escAttr(eventName) + '\')">' +
                    '<strong style="font-size:14px">' + App.escHtml(eventName) + '</strong>' +
                    '<div style="font-size:12px;color:var(--gray-400);margin-top:2px">Event Group Chat</div>' +
                    '</div>';
            }).join('');

        } catch (err) {
            console.error('Load moderation chats error:', err);
            listEl.innerHTML = '<div style="padding:20px;color:var(--red);text-align:center">Error loading chats</div>';
        }
    }

    async function openModChat(roomId, chatName) {
        var panel = document.getElementById('chat-mod-panel');
        panel.style.display = 'flex';
        document.getElementById('chat-mod-title').textContent = chatName + ' — Moderation';
        var container = document.getElementById('chat-mod-messages');
        container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--gray-400)">Loading...</div>';

        // Highlight active item
        document.querySelectorAll('#chat-moderation-list .chat-list-item').forEach(function(el) {
            el.classList.remove('active');
            var onclick = el.getAttribute('onclick') || '';
            if (onclick.indexOf(roomId) !== -1) el.classList.add('active');
        });

        try {
            var result = await App.db.from('chat_messages')
                .select('id, content, sender_id, created_at, is_system_message')
                .eq('chat_room_id', roomId)
                .order('created_at', { ascending: false })
                .limit(50);

            if (result.error) throw result.error;
            var messages = (result.data || []).reverse();

            container.innerHTML = messages.map(function(msg) {
                if (msg.is_system_message) {
                    return '<div style="text-align:center;padding:6px;margin:2px 0">' +
                        '<span style="font-size:11px;color:var(--gray-400);font-style:italic">' + App.escHtml(msg.content) + '</span>' +
                        '</div>';
                }

                var hasProfanity = containsProfanity(msg.content);
                var borderStyle = hasProfanity ? 'border-left:3px solid var(--red);' : '';
                var time = new Date(msg.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

                return '<div style="padding:8px 12px;margin:2px 0;background:var(--gray-50);border-radius:8px;' + borderStyle + '">' +
                    '<div style="display:flex;justify-content:space-between;align-items:center">' +
                    '<span style="font-size:12px;color:var(--gray-500)">' + time + '</span>' +
                    (hasProfanity ? '<span style="font-size:11px;color:var(--red);font-weight:600">⚠️ Flagged</span>' : '') +
                    '<button class="btn btn-danger btn-sm" style="padding:2px 8px;font-size:11px" onclick="deleteMessage(\'' + msg.id + '\', \'' + roomId + '\', \'' + App.escAttr(msg.content.substring(0, 100)) + '\')">Delete</button>' +
                    '</div>' +
                    '<div style="font-size:14px;margin-top:4px">' + App.escHtml(msg.content) + '</div>' +
                    '</div>';
            }).join('');

            if (messages.length === 0) {
                container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--gray-400)">No messages in this chat yet</div>';
            }

        } catch (err) {
            container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--red)">Error loading messages</div>';
        }
    }

    async function deleteMessage(messageId, roomId, originalContent) {
        if (!confirm('Delete this message? This action will be logged.')) return;

        try {
            // Log moderation action
            await App.db.from('moderation_actions').insert({
                chat_room_id: roomId,
                message_id: messageId,
                moderator_org_id: App.currentOrg.id,
                action_type: 'delete_message',
                original_content: originalContent,
            });

            // Delete the message
            var result = await App.db.from('chat_messages').delete().eq('id', messageId);
            if (result.error) throw result.error;

            App.showToast('Message deleted', 'success');

            // Refresh the moderation view
            var title = document.getElementById('chat-mod-title').textContent.replace(' — Moderation', '');
            openModChat(roomId, title);

        } catch (err) {
            App.showToast('Error: ' + err.message, 'error');
        }
    }

    // =============================================
    // HELPERS
    // =============================================
    function timeAgo(dateStr) {
        var now = new Date();
        var then = new Date(dateStr);
        var diff = Math.floor((now - then) / 1000);
        if (diff < 60) return 'now';
        if (diff < 3600) return Math.floor(diff / 60) + 'm';
        if (diff < 86400) return Math.floor(diff / 3600) + 'h';
        return Math.floor(diff / 86400) + 'd';
    }

    // Register module
    App.modules.chats = {
        init: function() {},
        onEnter: function() {
            switchChatView('inbox');
        },
        onLeave: function() {
            unsubscribeChat();
            activeChatRoomId = null;
        }
    };

    // Globals
    window.switchChatView = switchChatView;
    window.openChat = openChat;
    window.sendMessage = sendMessage;
    window.openModChat = openModChat;
    window.deleteMessage = deleteMessage;

    // Enter key to send — attach directly since scripts load at bottom of body (DOM is ready)
    var chatInput = document.getElementById('chat-message-input');
    if (chatInput) {
        chatInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });
    }

})();
